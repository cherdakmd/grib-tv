import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { NetFailure } from "@/lib/voice/net";
import {
  PIPER_PRESETS,
  PIPER_VOICE_MIRRORS,
  installVoice,
  listPiperVoices,
  mirrorLabel,
  presetSources,
  presetUrls,
  removeVoice,
  verifyVoice,
  voicesDir,
  type PiperVoiceInfo,
  type PiperPreset,
  type VoiceSource,
} from "@/lib/voice";
import { describeNetError, downloadTo, probe } from "@/lib/voice/net";
import { extractVoiceFromZip } from "@/lib/voice/zip";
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
//   GET   ?probe=<id голоса>                 → проверка источников без скачивания
//   DELETE ?id=<voice id>                    → удалить голос вместе с файлами
//
// Скачивание идёт в фоне: браузер получает id задачи и опрашивает прогресс.
// Перед загрузкой источники (Hugging Face, hf-mirror, GitHub-набор, свой
// адрес) проверяются параллельно — берём тот, что реально отвечает, а в
// задаче видно, кто отвалился и почему.
// ===========================================================================

const MAX_MODEL_BYTES = 512 * 1024 * 1024;
const MAX_CONFIG_BYTES = 4 * 1024 * 1024;
/** Сколько задача живёт в памяти: 30 минут, потом забываем. */
const JOB_TTL_MS = 30 * 60 * 1000;
/** Проверка источника не должна держать человека дольше этого. */
const PROBE_TIMEOUT_MS = 7000;

type JobState = "downloading" | "installing" | "done" | "error";

/** Состояние одного источника в задаче — его видно в интерфейсе. */
type SourceState = {
  id: string;
  label: string;
  kind: "onnx" | "zip";
  url: string;
  state: "waiting" | "checking" | "ready" | "downloading" | "ok" | "failed";
  ms?: number;
  error?: string;
};

type InstallJob = {
  /** id задачи — по нему браузер спрашивает прогресс. */
  jobId: string;
  /** id голоса = имя файла модели. */
  voiceId: string;
  state: JobState;
  label: string;
  /** Что делаем сейчас: «проверяем источники», «модель», «архив», «конфиг». */
  step: string;
  /** Откуда качаем (адрес источника). */
  source: string;
  received: number;
  total: number;
  error?: string;
  hint?: string;
  links: { onnx: string; json: string };
  sources: SourceState[];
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

function describe(error: unknown): string {
  const text = describeNetError(error);
  const hint = error instanceof NetFailure ? error.hint : "";
  return hint && !text.includes(hint) ? `${text} — ${hint}` : text;
}

/** Проверить все источники параллельно и расставить их по скорости ответа. */
async function checkSources(job: InstallJob, sources: VoiceSource[]): Promise<SourceState[]> {
  const states: SourceState[] = sources.map((source) => ({
    id: source.id,
    label: source.label,
    kind: source.kind,
    url: source.kind === "zip" ? source.pack ?? source.base : source.onnx ?? source.base,
    state: "checking",
  }));
  job.sources = states;

  await Promise.all(
    sources.map(async (source, index) => {
      const state = states[index];
      const target = source.kind === "zip" ? source.pack : source.onnx;
      if (!target) {
        state.state = "failed";
        state.error = "нет адреса";
        return;
      }
      const result = await probe(target, PROBE_TIMEOUT_MS);
      state.ms = result.ms;
      if (result.ok) {
        state.state = "ready";
      } else {
        state.state = "failed";
        state.error = result.error ?? "не отвечает";
      }
    }),
  );

  return states.filter((state) => state.state === "ready").sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0));
}

/** Скачать голос из одного источника в файлы `.part`. */
async function fetchFromSource(
  job: InstallJob,
  state: SourceState,
  source: VoiceSource,
  paths: { onnx: string; json: string; pack: string },
  onnxLimit: number,
  configLimit: number,
): Promise<void> {
  state.state = "downloading";
  job.source = source.base;
  job.received = 0;
  job.total = 0;

  if (source.kind === "zip") {
    job.step = "архив";
    const result = await downloadTo(source.pack ?? "", paths.pack, {
      limit: onnxLimit + configLimit,
      onProgress: (received, total) => {
        job.received = received;
        job.total = total;
      },
    });
    job.step = "распаковка";
    const archive = await fs.readFile(paths.pack);
    const voice = extractVoiceFromZip(archive);
    await fs.writeFile(paths.onnx, voice.onnx);
    await fs.writeFile(paths.json, voice.json);
    await fs.rm(paths.pack, { force: true });
    job.received = result.bytes;
    return;
  }

  job.step = "модель";
  await downloadTo(source.onnx ?? "", paths.onnx, {
    limit: onnxLimit,
    onProgress: (received, total) => {
      job.received = received;
      job.total = total;
    },
  });
  job.step = "конфиг";
  job.received = 0;
  job.total = 0;
  await downloadTo(source.json ?? "", paths.json, {
    limit: configLimit,
    onProgress: (received, total) => {
      job.received = received;
      job.total = total;
    },
  });
}

async function runJob(job: InstallJob, sources: VoiceSource[]): Promise<void> {
  const dir = voicesDir();
  await fs.mkdir(dir, { recursive: true });
  const base = `${job.voiceId}`;
  const paths = {
    onnx: path.join(dir, `.${base}.onnx.part`),
    json: path.join(dir, `.${base}.json.part`),
    pack: path.join(dir, `.${base}.zip.part`),
  };
  const clean = async () => {
    await Promise.all([
      fs.rm(paths.onnx, { force: true }),
      fs.rm(paths.json, { force: true }),
      fs.rm(paths.pack, { force: true }),
    ]);
  };

  job.step = "проверяем источники";
  const ready = await checkSources(job, sources);

  if (ready.length === 0) {
    job.state = "error";
    job.step = "";
    job.error = "Ни один источник не ответил.";
    job.hint =
      "Похоже, доступ к Hugging Face и GitHub закрыт провайдером. Включите VPN или укажите прокси, либо скачайте файлы вручную по ссылкам ниже и нажмите «Из файла»: нужны .onnx и .onnx.json.";
    return;
  }

  const preset = PIPER_PRESETS.find((p) => p.id === job.voiceId);
  job.step = "модель";

  for (const state of ready) {
    const source = sources.find((s) => s.id === state.id);
    if (!source) continue;
    let installed = false;
    try {
      await clean();
      await fetchFromSource(job, state, source, paths, MAX_MODEL_BYTES, MAX_CONFIG_BYTES);
      job.step = "проверка модели";
      job.state = "installing";
      const [onnx, config] = await Promise.all([fs.readFile(paths.onnx), fs.readFile(paths.json)]);
      job.voice = await installVoice(job.voiceId, onnx, config, {
        label: preset ? `${preset.label} · ${preset.note}` : undefined,
        source: source.id,
      });
      installed = true;
      await verifyVoice(job.voiceId);
      state.state = "ok";
      job.state = "done";
      job.step = "";
      job.received = onnx.length;
      job.total = onnx.length;
      job.source = source.base;
      await clean();
      return;
    } catch (error) {
      state.state = "failed";
      state.error = describe(error);
      job.step = "модель";
      // Недопроверенный голос не оставляем в списке: пусть лучше будет
      // понятная ошибка, чем «модель есть, а не говорит».
      if (installed) {
        await removeVoice(job.voiceId).catch(() => false);
        job.voice = undefined;
      }
      await clean();
    }
  }

  job.state = "error";
  job.step = "";
  const reasons = job.sources
    .filter((state) => state.state === "failed" && state.error)
    .map((state) => `${state.label}: ${state.error}`)
    .join("; ");
  job.error = reasons ? `Не удалось скачать голос. ${reasons}` : "Не удалось скачать голос.";
  job.hint =
    "Попробуйте ещё раз, включите VPN или скачайте файлы вручную по ссылкам ниже и нажмите «Из файла»: нужны .onnx и .onnx.json.";
}

function startJob(input: {
  voiceId: string;
  label: string;
  links: { onnx: string; json: string };
  sources: VoiceSource[];
}): InstallJob {
  sweep();
  const jobId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const first = input.sources[0];
  const job: InstallJob = {
    jobId,
    voiceId: input.voiceId,
    state: "downloading",
    label: input.label,
    step: "проверяем источники",
    source: first?.base ?? "",
    received: 0,
    total: 0,
    links: input.links,
    sources: input.sources.map((source) => ({
      id: source.id,
      label: source.label,
      kind: source.kind,
      url: source.kind === "zip" ? source.pack ?? source.base : source.onnx ?? source.base,
      state: "waiting",
    })),
    startedAt: Date.now(),
  };
  jobs.set(jobId, job);
  activeJob = jobId;
  void runJob(job, input.sources)
    .catch((error) => {
      job.state = "error";
      job.step = "";
      job.error = describe(error);
      job.hint = "Попробуйте скачать голос ещё раз или поставьте его из файла.";
    })
    .finally(() => {
      if (activeJob === jobId) activeJob = null;
    });
  return job;
}

/** Адреса, откуда берём модели: свой адрес, если задан, иначе зеркала. */
function mirrors(): string[] {
  const custom = (process.env.GRIB_VOICE_PRESET_BASE ?? "").trim();
  return custom ? [custom, ...PIPER_VOICE_MIRRORS] : PIPER_VOICE_MIRRORS;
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
      const source: VoiceSource = {
        id: "custom-url",
        label: mirrorLabel(url),
        kind: "onnx",
        base: url,
        ...links,
      };
      const job = startJob({
        voiceId: name.replace(/[^\w.-]+/g, "-").slice(0, 80),
        label: name,
        links,
        sources: [source],
      });
      return json({ job }, 202);
    }

    // --- из каталога ---
    const presetId = typeof body.preset === "string" ? body.preset : "";
    if (!presetId) return fail(400, "Нужен id голоса из каталога или ссылка на .onnx.");
    const preset: PiperPreset | undefined = PIPER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return fail(404, `Нет такого голоса в каталоге: ${presetId}.`);
    sweep();
    const running = activeJob ? jobs.get(activeJob) : undefined;
    if (activeJob && running && (running.state === "downloading" || running.state === "installing")) {
      // Уже что-то качаем — отдаём ту же задачу, чтобы не плодить загрузки.
      return json({ job: running, busy: true }, 202);
    }
    const sources = presetSources(preset, mirrors());
    const job = startJob({
      voiceId: preset.id,
      label: preset.label,
      links: presetUrls(preset, PIPER_VOICE_MIRRORS[0]),
      sources,
    });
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

  // --- проверка источников без скачивания: «а откуда вообще можно взять?» ---
  const probeId = params.get("probe");
  if (probeId) {
    const preset = PIPER_PRESETS.find((p) => p.id === probeId);
    if (!preset) return fail(404, `Нет такого голоса в каталоге: ${probeId}.`);
    const sources = presetSources(preset, mirrors());
    const results = await Promise.all(
      sources.map(async (source) => {
        const target = source.kind === "zip" ? source.pack ?? "" : source.onnx ?? "";
        const result = await probe(target, PROBE_TIMEOUT_MS);
        return {
          id: source.id,
          label: source.label,
          kind: source.kind,
          url: target,
          ok: result.ok,
          ms: result.ms,
          error: result.error,
        };
      }),
    );
    return json({ preset: preset.id, sources: results, proxy: Boolean(process.env.GRIB_HTTP_PROXY || process.env.HTTPS_PROXY) });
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
