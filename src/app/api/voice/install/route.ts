import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import {
  PIPER_PRESETS,
  PIPER_VOICE_MIRRORS,
  installVoice,
  listPiperVoices,
  presetUrls,
  removeVoice,
  voicesDir,
  type PiperVoiceInfo,
} from "@/lib/voice";
import { getSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// ===========================================================================
// /api/voice/install — установка голосов Piper.
//
//   POST  { preset: "ru_RU-irina-medium" }  → 202 { job }  — скачать из каталога
//   POST  { url: "https://…/voice.onnx" }   → 202 { job }  — скачать по ссылке
//   POST  multipart/form-data { onnx, json } → 200 { voice } — из файлов
//   GET   ?job=<id>                          → { state, received, total, … }
//   DELETE ?id=<voice id>                    → удалить голос вместе с файлами
//
// Скачивание идёт в фоне: браузер получает id задачи и опрашивает прогресс.
// Модели на Hugging Face бывают недоступны (например, из РФ), поэтому
// пробуем несколько зеркал, а прямые ссылки возвращаем в задаче — их можно
// скачать браузером и поставить из файла.
// ===========================================================================

const MAX_MODEL_BYTES = 512 * 1024 * 1024;
const MAX_CONFIG_BYTES = 4 * 1024 * 1024;
/** Сколько задача живёт в памяти: 30 минут, потом забываем. */
const JOB_TTL_MS = 30 * 60 * 1000;

type JobState = "downloading" | "installing" | "done" | "error";

type InstallJob = {
  /** id задачи — по нему браузер спрашивает прогресс. */
  jobId: string;
  /** id голоса = имя файла модели. */
  voiceId: string;
  state: JobState;
  label: string;
  /** Что качаем сейчас: «модель» или «конфиг». */
  step: string;
  /** Откуда качаем (зеркало). */
  source: string;
  received: number;
  total: number;
  error?: string;
  hint?: string;
  links: { onnx: string; json: string };
  voice?: PiperVoiceInfo;
  startedAt: number;
};

const jobs = new Map<string, InstallJob>();
/** Одновременно качаем один голос: иначе 3 модели съедят канал. */
let activeJob: string | null = null;

function sweep(): void {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (now - job.startedAt > JOB_TTL_MS) {
      jobs.delete(id);
      if (activeJob === id) activeJob = null;
    }
  }
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function fail(status: number, error: string, hint?: string, extra: Record<string, unknown> = {}) {
  return json(hint ? { error, hint, ...extra } : { error, ...extra }, status);
}

async function requireSession() {
  const session = await getSession();
  if (!session) return fail(401, "Войдите в аккаунт, чтобы устанавливать голоса.");
  return null;
}

/** Скачивание с прогрессом: пишем на диск потоком, счётчик — в задачу. */
async function downloadTo(
  url: string,
  dest: string,
  limit: number,
  onProgress: (received: number, total: number) => void,
): Promise<number> {
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(10 * 60 * 1000),
    headers: { "user-agent": "GribTV/1.22 (piper voice installer)" },
  });
  if (!res.ok) throw new Error(`сервер ответил HTTP ${res.status}`);
  if (!res.body) throw new Error("пустой ответ");

  // Зеркала иногда отдают HTML-страницу ошибки с кодом 200 — это не модель.
  const kind = (res.headers.get("content-type") ?? "").toLowerCase();
  if (kind.includes("text/html") || kind.startsWith("text/plain")) {
    throw new Error("по ссылке страница вместо файла модели");
  }

  const declared = Number(res.headers.get("content-length") ?? 0);
  if (declared > limit) throw new Error("файл больше ожидаемого");

  const handle = await fs.open(dest, "w");
  let received = 0;
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      received += chunk.length;
      if (received > limit) throw new Error("файл больше ожидаемого");
      await handle.write(chunk);
      onProgress(received, declared);
    }
  } finally {
    await handle.close();
  }
  return received;
}

async function runJob(job: InstallJob, bases: string[]): Promise<void> {
  const dir = voicesDir();
  await fs.mkdir(dir, { recursive: true });
  const base = `${job.voiceId}`;
  const onnxTmp = path.join(dir, `.${base}.onnx.part`);
  const jsonTmp = path.join(dir, `.${base}.json.part`);
  const errors: string[] = [];

  for (const mirror of bases) {
    const preset = PIPER_PRESETS.find((p) => p.id === job.voiceId);
    const urls = mirror === "__custom__" || !preset ? job.links : presetUrls(preset, mirror);
    try {
      job.source = mirror === "__custom__" ? job.links.onnx : mirror;
      job.step = "модель";
      job.received = 0;
      job.total = 0;
      await downloadTo(urls.onnx, onnxTmp, MAX_MODEL_BYTES, (received, total) => {
        job.received = received;
        job.total = total;
      });
      job.step = "конфиг";
      job.received = 0;
      job.total = 0;
      await downloadTo(urls.json, jsonTmp, MAX_CONFIG_BYTES, (received, total) => {
        job.received = received;
        job.total = total;
      });
      job.state = "installing";
      const [onnx, config] = await Promise.all([fs.readFile(onnxTmp), fs.readFile(jsonTmp)]);
      job.voice = await installVoice(job.voiceId, onnx, config, {
        label: preset ? `${preset.label} · ${preset.note}` : undefined,
        source: preset ? preset.id : "url",
      });
      job.state = "done";
      job.step = "";
      return;
    } catch (error) {
      errors.push(`${mirror === "__custom__" ? "ссылка" : new URL(mirror).host}: ${error instanceof Error ? error.message : "ошибка"}`);
      await fs.rm(onnxTmp, { force: true });
      await fs.rm(jsonTmp, { force: true });
    }
  }

  job.state = "error";
  job.error = `Не удалось скачать голос. ${errors.join("; ")}`;
  job.hint =
    "Проверьте интернет или скачайте файлы вручную по ссылкам ниже и нажмите «Из файла»: нужны .onnx и .onnx.json.";
}

function startJob(input: {
  voiceId: string;
  label: string;
  links: { onnx: string; json: string };
  bases: string[];
}): InstallJob {
  sweep();
  const jobId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const job: InstallJob = {
    jobId,
    voiceId: input.voiceId,
    state: "downloading",
    label: input.label,
    step: "модель",
    source: input.bases[0] === "__custom__" ? input.links.onnx : input.bases[0],
    received: 0,
    total: 0,
    links: input.links,
    startedAt: Date.now(),
  };
  jobs.set(jobId, job);
  activeJob = jobId;
  void runJob(job, input.bases)
    .catch((error) => {
      job.state = "error";
      job.error = error instanceof Error ? error.message : "Не удалось установить голос.";
    })
    .finally(() => {
      if (activeJob === jobId) activeJob = null;
    });
  return job;
}

function presetBases(): string[] {
  const custom = (process.env.GRIB_VOICE_PRESET_BASE ?? "").trim();
  return custom ? [custom] : PIPER_VOICE_MIRRORS;
}

export async function POST(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const type = request.headers.get("content-type") ?? "";

  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as { preset?: unknown; url?: unknown };

    // --- по прямой ссылке на .onnx ---
    if (typeof body.url === "string" && body.url.trim()) {
      const url = body.url.trim();
      if (!/^https:\/\/\S+\.onnx$/i.test(url)) {
        return fail(400, "Нужна прямая ссылка на файл .onnx (https). Конфиг .onnx.json скачается рядом.");
      }
      const links = { onnx: url, json: `${url}.json` };
      const name = decodeURIComponent(url.split("/").pop() ?? "voice.onnx").replace(/\.onnx$/i, "");
      const job = startJob({ voiceId: name.replace(/[^\w.-]+/g, "-").slice(0, 80), label: name, links, bases: ["__custom__"] });
      return json({ job }, 202);
    }

    // --- из каталога ---
    const presetId = typeof body.preset === "string" ? body.preset : "";
    if (!presetId) return fail(400, "Нужен id голоса из каталога или ссылка на .onnx.");
    const preset = PIPER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return fail(404, `Нет такого голоса в каталоге: ${presetId}.`);
    sweep();
    const running = activeJob ? jobs.get(activeJob) : undefined;
    if (activeJob && running && (running.state === "downloading" || running.state === "installing")) {
      return json({ job: running, busy: true }, 202);
    }
    const bases = presetBases();
    const job = startJob({ voiceId: preset.id, label: preset.label, links: presetUrls(preset, PIPER_VOICE_MIRRORS[0]), bases });
    return json({ job }, 202);
  }

  if (!type.includes("multipart/form-data")) {
    return fail(415, "Нужны файлы модели (.onnx и .onnx.json), id голоса из каталога или ссылка на .onnx.");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "Не удалось прочитать файлы.");
  }
  const onnxFile = form.get("onnx");
  const jsonFile = form.get("json");
  const label = typeof form.get("label") === "string" ? String(form.get("label")).slice(0, 60) : "";
  if (!(onnxFile instanceof File) || !(jsonFile instanceof File)) {
    return fail(400, "Приложите два файла: модель `.onnx` и её конфиг `.onnx.json`.");
  }
  if (onnxFile.size > MAX_MODEL_BYTES) return fail(413, "Модель больше 512 МБ — столько не поддерживается.");
  if (jsonFile.size > MAX_CONFIG_BYTES) return fail(413, "Конфиг голоса слишком большой.");
  try {
    const info = await installVoice(
      onnxFile.name,
      Buffer.from(await onnxFile.arrayBuffer()),
      Buffer.from(await jsonFile.arrayBuffer()),
      { label: label || undefined, source: "file" },
    );
    return json({ ok: true, voice: info, installed: await listPiperVoices() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось установить голос.";
    return fail(400, message);
  }
}

export async function GET(request: Request) {
  sweep();
  const params = new URL(request.url).searchParams;
  const jobId = params.get("job");
  if (jobId) {
    const job = jobs.get(jobId);
    if (!job) return fail(404, "Задача не найдена — возможно, сервер перезапускался. Проверьте список голосов.");
    const body: Record<string, unknown> = { job };
    if (job.state === "done") body.installed = await listPiperVoices();
    return json(body);
  }
  return json({ installed: await listPiperVoices(), active: activeJob ? jobs.get(activeJob) ?? null : null });
}

export async function DELETE(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return fail(400, "Нужен id голоса.");
  const removed = await removeVoice(id);
  if (!removed) return fail(404, "Такого голоса нет.");
  return json({ ok: true, installed: await listPiperVoices() });
}
