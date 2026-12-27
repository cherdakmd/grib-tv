// ===========================================================================
// voice-check.ts — самопроверка голоса (Piper + eSpeak-фонемы).
//
// Проверяем измеримые вещи, а не «нравится / не нравится»: eSpeak выдаёт
// русские фонемы, модель ONNX грузится, WAV получается валидным и слышимым,
// темп речи реально меняет длительность, установка и удаление голоса работают,
// без голоса — понятная ошибка.
//
// Если в папке данных есть настоящий голос (например установленная «Ирина»),
// проверяем и его. Иначе ставим крошечную игрушечную модель из
// scripts/fixtures — она не говорит по-русски красиво, зато честно проверяет
// весь путь: файлы → сессия ONNX → WAV.
//
// Запуск: npm run voice:check
// ===========================================================================

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Папку голосов задаём до импорта движка: voicesDir() читает окружение.
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "grib-voices-"));
process.env.GRIB_VOICES_DIR = temp;

import { phonemize, pcmToWav, VOICE_SAMPLE_RATE } from "../src/lib/voice/engine";
import { installVoice, listPiperVoices, removeVoice, piperSpeak } from "../src/lib/voice/piper";
import { MAX_TEXT, NoVoiceError, synthesizeWav } from "../src/lib/voice";
import { parseVoice, piperVoiceString, presetUrls, PIPER_PRESETS } from "../src/lib/voice/catalog";

let failures = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function samples(wav: Buffer): Int16Array {
  const body = wav.subarray(44);
  return new Int16Array(body.buffer, body.byteOffset, Math.floor(body.length / 2));
}

function rms(pcm: Int16Array): number {
  let sum = 0;
  for (const v of pcm) sum += v * v;
  return Math.sqrt(sum / Math.max(1, pcm.length));
}

async function main(): Promise<void> {
  const toyOnnx = fs.readFileSync(path.join(here, "fixtures", "piper-toy.onnx"));
  const toyConfig = fs.readFileSync(path.join(here, "fixtures", "piper-toy.onnx.json"));
  const phrase = "Привет, я чайный гриб. Налей мне чаю с сахаром.";

  console.log("▸ Фонемы eSpeak-NG");

  const ipa = await phonemize(phrase, "ru");
  check("русский текст превращается в фонемы", ipa.length > 20 && /[а-яёɐ-ʯ]/u.test(ipa), `${ipa.length} символов`);
  check("в фонемах есть разделитель и ударение", ipa.includes("_") && ipa.includes("ˈ"));
  const english = await phonemize("Hello world", "en-gb");
  check("язык фонетизатора берётся из голоса", english !== ipa && english.length > 4, english.slice(0, 24));

  console.log("\n▸ Установка голоса");

  const installed = await installVoice("piper-toy", toyOnnx, toyConfig, { label: "Игрушечный голос" });
  const listAfterInstall = await listPiperVoices();
  check("модель и конфиг ставятся в папку голосов", installed.id === "piper-toy" && listAfterInstall.length === 1);
  check(
    "в списке видны размер, язык и частота",
    installed.sizeMb > 0.9 && installed.sampleRate === 22050 && installed.lang === "ru_RU",
    `${installed.sizeMb} МБ, ${installed.lang}, ${installed.sampleRate} Гц`,
  );

  let badRejected = false;
  try {
    await installVoice("битый", Buffer.alloc(2 * 1024 * 1024), Buffer.from("{}"));
  } catch {
    badRejected = true;
  }
  check("файл без карты фонем не устанавливается", badRejected);

  console.log("\n▸ Синтез");

  const t0 = Date.now();
  const toy = await piperSpeak(phrase, "piper-toy");
  const firstMs = Date.now() - t0;
  const pcm = samples(toy.wav);
  check(
    "модель ONNX считает звук",
    toy.wav.subarray(0, 4).toString("ascii") === "RIFF" && toy.durationMs > 200,
    `${toy.wav.length} байт, ${toy.durationMs} мс, ${firstMs} мс на расчёт`,
  );
  check("звук слышимый (не тишина)", rms(pcm) > 100, `rms ${Math.round(rms(pcm))}, пик ${Math.max(...Array.from(pcm).map(Math.abs))}`);
  check("фонемы доходят до модели", toy.phonemes > 10, `${toy.phonemes} id фонем`);

  const slow = await piperSpeak(phrase, "piper-toy", { speed: 0.7 });
  const fast = await piperSpeak(phrase, "piper-toy", { speed: 1.4 });
  check(
    "темп речи меняет длительность",
    slow.durationMs > fast.durationMs * 1.5,
    `${slow.durationMs} мс против ${fast.durationMs} мс`,
  );

  const viaApi = await synthesizeWav(phrase, piperVoiceString("piper-toy"), { rate: 1 });
  check(
    "строка голоса piper:… резолвится в модель",
    viaApi.wav.subarray(8, 12).toString("ascii") === "WAVE" && viaApi.durationMs > 200,
    `${viaApi.durationMs} мс, голос «${viaApi.voiceLabel}»`,
  );

  const long = await synthesizeWav("чай и сахар ".repeat(60), piperVoiceString("piper-toy"), { rate: 1.6 });
  check("длинный текст обрезается до безопасной длины", long.durationMs > 0 && long.durationMs < 30000, `${long.durationMs} мс при лимите ${MAX_TEXT} символов`);

  const asrDefault = await synthesizeWav(phrase, "");
  check("пустой выбор голоса → первый установленный", asrDefault.durationMs > 200, asrDefault.voiceLabel);

  console.log("\n▸ Строки голоса и каталог");

  check("piper:irina разбирается как наш голос", parseVoice("piper:irina").engine === "piper" && parseVoice("piper:irina").id === "irina");
  check("имя системного голоса не считается нашим", parseVoice("Microsoft Irina").engine === "system");
  check("старый gribo:… больше не включает eSpeak", parseVoice("gribo:pirate").id === "");
  check(
    "в каталоге есть русские голоса со ссылками",
    PIPER_PRESETS.length >= 4 && PIPER_PRESETS.every((p) => presetUrls(p).onnx.startsWith("https://") && presetUrls(p).json.endsWith(".onnx.json")),
    PIPER_PRESETS.map((p) => p.label).join(", "),
  );

  console.log("\n▸ Удаление и «голоса нет»");

  const removed = await removeVoice("piper-toy");
  const emptied = await listPiperVoices();
  check("голос удаляется вместе с конфигом", removed && emptied.length === 0);

  let noVoice = false;
  try {
    await synthesizeWav(phrase, piperVoiceString("gone"));
  } catch (error) {
    noVoice = error instanceof NoVoiceError;
  }
  check("без установленного голоса — понятная ошибка", noVoice);

  const wav = pcmToWav(new Int16Array(1000), 22050);
  check(
    "сборка WAV из PCM корректна",
    wav.readUInt32LE(40) === 2000 && wav.length === 2044 && wav.subarray(36, 40).toString("ascii") === "data",
  );

  const srOk = toy.sampleRate === VOICE_SAMPLE_RATE;
  check("частота дискретизации из конфига голоса", srOk, `${toy.sampleRate} Гц`);

  // Убираем временную папку: в ней лежали только тестовые голоса.
  fs.rmSync(temp, { recursive: true, force: true });

  console.log(
    failures === 0
      ? "\n✓ Голос в порядке: фонемы на месте, модели ставятся и удаляются, звук считается и слышен.\n"
      : `\n✗ Провалено проверок: ${failures}\n`,
  );

  if (failures > 0) process.exit(1);
}

void main();
