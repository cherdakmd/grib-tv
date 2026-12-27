import { NextResponse } from "next/server";
import { PIPER_PRESETS, installVoice, listPiperVoices, presetUrls, removeVoice } from "@/lib/voice";
import { getSession } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Скачивание 60-мегабайтной модели не должно упираться в короткий лимит. */
export const maxDuration = 300;

// ===========================================================================
// /api/voice/install — установка своих голосов.
//
//   POST  multipart/form-data { onnx, json, label? } — из файлов
//   POST  application/json     { preset: "irina" }    — скачать из каталога
//   DELETE ?id=irina                                  — удалить голос
//
// Голос — это модель Piper: `<id>.onnx` + `<id>.onnx.json`. Кладём в папку
// данных приложения (GRIB_DATA_DIR/voices), туда же смотрит список голосов.
// ===========================================================================

const MAX_MODEL_BYTES = 512 * 1024 * 1024;
const MAX_CONFIG_BYTES = 4 * 1024 * 1024;

function fail(status: number, error: string, hint?: string) {
  return NextResponse.json(hint ? { error, hint } : { error }, { status });
}

async function requireSession() {
  const session = await getSession();
  if (!session) return fail(401, "Войдите в аккаунт, чтобы устанавливать голоса.");
  return null;
}

/** Скачивание модели из каталога: два файла, имена — из preset.file. */
async function installPreset(presetId: string) {
  const preset = PIPER_PRESETS.find((p) => p.id === presetId);
  if (!preset) return fail(404, `Нет такого голоса в каталоге: ${presetId}.`);
  const base = process.env.GRIB_VOICE_PRESET_BASE || undefined;
  const urls = presetUrls(preset, base);
  const download = async (url: string, limit: number): Promise<Buffer> => {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(240_000) });
    if (!res.ok) throw new Error(`Не удалось скачать ${url.split("/").pop()} (HTTP ${res.status}).`);
    const length = Number(res.headers.get("content-length") ?? 0);
    if (length > limit) throw new Error("Файл больше ожидаемого — скачивание отменено.");
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length > limit) throw new Error("Файл больше ожидаемого — скачивание отменено.");
    return buffer;
  };
  try {
    const onnx = await download(urls.onnx, MAX_MODEL_BYTES);
    const config = await download(urls.json, MAX_CONFIG_BYTES);
    const info = await installVoice(preset.id, onnx, config, { label: `${preset.label} · ${preset.note.split("—")[0].trim()}`, source: preset.id });
    return NextResponse.json({ ok: true, voice: info, installed: await listPiperVoices() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось скачать голос.";
    return fail(502, message, "Проверьте интернет или установите голос из файла: нужны .onnx и .onnx.json.");
  }
}

export async function POST(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;

  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await request.json().catch(() => ({}))) as { preset?: unknown };
    const presetId = typeof body.preset === "string" ? body.preset : "";
    if (!presetId) return fail(400, "Нужен id голоса из каталога.");
    return installPreset(presetId);
  }

  if (!type.includes("multipart/form-data")) {
    return fail(415, "Нужны файлы модели (.onnx и .onnx.json) или id голоса из каталога.");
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
    return NextResponse.json({ ok: true, voice: info, installed: await listPiperVoices() });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось установить голос.";
    return fail(400, message);
  }
}

export async function DELETE(request: Request) {
  const denied = await requireSession();
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return fail(400, "Нужен id голоса.");
  const removed = await removeVoice(id);
  if (!removed) return fail(404, "Такого голоса нет.");
  return NextResponse.json({ ok: true, installed: await listPiperVoices() });
}
