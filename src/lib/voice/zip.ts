// ===========================================================================
// voice/zip.ts — минимальное чтение ZIP без зависимостей.
//
// Готовые наборы голосов на GitHub лежат архивами (`.zip`): внутри модель
// `.onnx`, её конфиг `.onnx.json` и лицензия. Полноценный распаковщик нам не
// нужен — достаточно центрального каталога и `inflateRaw` из `zlib`.
// ===========================================================================

import { inflateRawSync } from "node:zlib";

export type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  /** Смещение локального заголовка в архиве. */
  offset: number;
};

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

function findEndOfCentralDirectory(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 66_000);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD) return i;
  }
  throw new Error("Это не ZIP-архив — не нашёл оглавление.");
}

/** Список файлов архива. */
export function listZip(buffer: Buffer): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(buffer);
  const count = buffer.readUInt16LE(eocd + 10);
  let pointer = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];

  for (let i = 0; i < count; i += 1) {
    if (pointer + 46 > buffer.length || buffer.readUInt32LE(pointer) !== CENTRAL) break;
    const method = buffer.readUInt16LE(pointer + 10);
    const compressedSize = buffer.readUInt32LE(pointer + 20);
    const size = buffer.readUInt32LE(pointer + 24);
    const nameLength = buffer.readUInt16LE(pointer + 28);
    const extraLength = buffer.readUInt16LE(pointer + 30);
    const commentLength = buffer.readUInt16LE(pointer + 32);
    const offset = buffer.readUInt32LE(pointer + 42);
    const name = buffer.subarray(pointer + 46, pointer + 46 + nameLength).toString("utf8");
    entries.push({ name, method, compressedSize, size, offset });
    pointer += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Содержимое одного файла архива. */
export function readZipEntry(buffer: Buffer, entry: ZipEntry): Buffer {
  if (buffer.readUInt32LE(entry.offset) !== LOCAL) throw new Error("Битый ZIP: не нашёл заголовок файла.");
  const nameLength = buffer.readUInt16LE(entry.offset + 26);
  const extraLength = buffer.readUInt16LE(entry.offset + 28);
  const start = entry.offset + 30 + nameLength + extraLength;
  const raw = buffer.subarray(start, start + entry.compressedSize);
  if (entry.method === 0) return Buffer.from(raw);
  if (entry.method === 8) return inflateRawSync(raw);
  throw new Error(`Файл в архиве сжат методом ${entry.method} — так не умею.`);
}

export type VoiceFromZip = {
  onnx: Buffer;
  json: Buffer;
  /** Имя модели внутри архива (без пути). */
  onnxName: string;
  jsonName: string;
};

/**
 * Достать из архива пару «модель + конфиг». Раскладка папок упаковщиков
 * разная (`voice/model.onnx`, `./model.onnx`), поэтому ищем по расширению,
 * а конфиг — рядом с моделью или по имени `<модель>.onnx.json`.
 */
export function extractVoiceFromZip(buffer: Buffer): VoiceFromZip {
  const entries = listZip(buffer).filter((entry) => !entry.name.endsWith("/") && entry.size > 0);
  const baseName = (name: string) => name.split("/").pop() ?? name;

  const configs = entries.filter((entry) => /\.onnx\.json$/i.test(entry.name));
  if (configs.length === 0) {
    throw new Error("В архиве нет конфига `.onnx.json` — это не набор голоса Piper.");
  }

  const config = configs.find((entry) => /\.onnx\.json$/i.test(entry.name))!;
  const configStem = config.name.replace(/\.onnx\.json$/i, "");

  const model =
    entries.find((entry) => entry.name === `${configStem}.onnx`) ??
    entries.find((entry) => /\.onnx$/i.test(entry.name) && !/\.onnx\.json$/i.test(entry.name));

  if (!model) throw new Error("В архиве нет модели `.onnx` — это не набор голоса Piper.");

  return {
    onnx: readZipEntry(buffer, model),
    json: readZipEntry(buffer, config),
    onnxName: baseName(model.name),
    jsonName: baseName(config.name),
  };
}
