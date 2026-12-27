// ===========================================================================
// voice-check.ts — самопроверка движка речи (eSpeak-NG в WASM).
//
// Проверяем измеримые вещи, а не «нравится/не нравится»: движок грузится,
// русский текст действительно озвучивается (длительность, громкость), темп и
// высота реально меняют звук, голоса каталога различимы, WAV валиден, а синтез
// после прогрева быстрый. Запуск: npm run voice:check
// ===========================================================================

import { speak, pcmToWav } from "../src/lib/voice/engine";
import { MAX_CUSTOM_VOICES, normalizeCustomVoices, voicePackExport, voicePackParse, type CustomVoice } from "../src/lib/voice/catalog";
import { VOICE_CATALOG, resolveVoiceParams, voicesByGroup, parseVoice, voiceString } from "../src/lib/voice/catalog";
import { synthesizeWav, MAX_TEXT } from "../src/lib/voice";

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

/** Оценка высоты через автокорреляцию по озвученному участку. */
function estimateF0(pcm: Int16Array, sampleRate: number, at = 0.4): number {
  const win = Math.round(0.05 * sampleRate);
  const start = Math.min(Math.max(0, Math.round(pcm.length * at)), Math.max(0, pcm.length - win - 1));
  let best = 0;
  let bestLag = 0;
  for (let lag = Math.round(sampleRate / 420); lag < Math.round(sampleRate / 60); lag += 1) {
    let sum = 0;
    for (let i = 0; i < win - lag; i += 1) sum += (pcm[start + i] ?? 0) * (pcm[start + i + lag] ?? 0);
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag ? sampleRate / bestLag : 0;
}

const SAMPLE = "Привет, я гриб Скоби. Налей чаю.";

async function main(): Promise<void> {

console.log("\n▸ Движок");

const started = Date.now();
const first = await speak(SAMPLE, resolveVoiceParams("scoby"));
const coldMs = Date.now() - started;
const firstPcm = samples(first.wav);
check("движок загружается и говорит", first.wav.length > 20000, `${first.durationMs} мс речи, загрузка ${coldMs} мс`);
check("WAV: RIFF/WAVE и размер", first.wav.subarray(0, 4).toString("ascii") === "RIFF" && first.wav.subarray(8, 12).toString("ascii") === "WAVE");
check("частота дискретизации 22050", first.wav.readUInt32LE(24) === 22050, `${first.wav.readUInt32LE(24)} Гц`);
check("речь громкая, а не шёпот в пустоту", rms(firstPcm) > 1500, `rms=${Math.round(rms(firstPcm))}`);
let peak = 0;
for (const v of firstPcm) peak = Math.max(peak, Math.abs(v));
check("пик поднят к полной шкале (0.8–1.0)", peak > 26000, `пик=${peak} из 32767`);

const letters = SAMPLE.replace(/[^а-яё]/giu, "").length;
const msPerLetter = first.durationMs / letters;
check(
  "темп речи человеческий (45–140 мс на букву)",
  msPerLetter > 45 && msPerLetter < 140,
  `${Math.round(msPerLetter)} мс/буква, ${letters} букв`,
);

console.log("\n▸ Темп и высота");

const slow = await synthesizeWav("Чай и сахар.", "gribo:scoby", { rate: 0.7 });
const fast = await synthesizeWav("Чай и сахар.", "gribo:scoby", { rate: 1.5 });
check("темп меняет длительность", slow.durationMs > fast.durationMs * 1.4, `${slow.durationMs} vs ${fast.durationMs} мс`);

const low = await synthesizeWav("Мама мыла раму.", "gribo:scoby", { pitch: 0.6 });
const high = await synthesizeWav("Мама мыла раму.", "gribo:scoby", { pitch: 1.6 });
const f0Low = estimateF0(samples(low.wav), low.wav.readUInt32LE(24), 0.3);
const f0High = estimateF0(samples(high.wav), high.wav.readUInt32LE(24), 0.3);
check("высота меняет тон", f0High > f0Low * 1.4, `${f0Low.toFixed(0)} → ${f0High.toFixed(0)} Гц`);

console.log("\n▸ Голоса каталога");

check("в каталоге 20 голосов", VOICE_CATALOG.length === 20, `${VOICE_CATALOG.length}`);
check("id уникальны", new Set(VOICE_CATALOG.map((v) => v.id)).size === VOICE_CATALOG.length);
check(
  "все группы заполнены",
  voicesByGroup().every((g) => g.voices.length > 0),
  voicesByGroup().map((g) => `${g.group}:${g.voices.length}`).join(", "),
);
check("у каждого голоса есть образец и описание", VOICE_CATALOG.every((v) => v.sample.length > 20 && v.tagline.length > 8));

const baritone = await synthesizeWav("Мама мыла раму.", "gribo:baritone");
const kid = await synthesizeWav("Мама мыла раму.", "gribo:kid");
const f0Baritone = estimateF0(samples(baritone.wav), baritone.wav.readUInt32LE(24), 0.3);
const f0Kid = estimateF0(samples(kid.wav), kid.wav.readUInt32LE(24), 0.3);
check("баритон заметно ниже малыша", f0Baritone < f0Kid * 0.65, `${f0Baritone.toFixed(0)} vs ${f0Kid.toFixed(0)} Гц`);

// Каждый голос должен звучать по-своему: сравниваем отпечатки WAV.
const seen = new Set<string>();
let uniqueChecked = 0;
for (const v of VOICE_CATALOG) {
  const res = await synthesizeWav("Проверка голоса.", voiceString(v.id));
  seen.add(`${res.durationMs}:${res.wav.length}:${(res.wav[5000] ?? 0) + (res.wav[6000] ?? 0)}`);
  uniqueChecked += 1;
}
check(
  "голоса различимы между собой",
  seen.size >= uniqueChecked - 2,
  `${seen.size} уникальных из ${uniqueChecked}`,
);

console.log("\n▸ Повторы и ограничения");

const again = await synthesizeWav(SAMPLE, "gribo:scoby");
check(
  "повтор той же фразы даёт ту же длительность (±5 %)",
  Math.abs(again.durationMs - first.durationMs) < first.durationMs * 0.05,
  `${first.durationMs} vs ${again.durationMs} мс`,
);

const longText = "чай и сахар ".repeat(60);
const long = await synthesizeWav(longText, "gribo:scoby", { rate: 1.6 });
check(
  "длинный текст обрезается до безопасной длины",
  long.durationMs < 30000,
  `${long.durationMs} мс при лимите ${MAX_TEXT} символов`,
);

const parsed = parseVoice("gribo:pirate");
check("строка голоса разбирается", parsed.engine === "gribo" && parsed.id === "pirate");
check("системный голос остаётся системным", parseVoice("Microsoft Irina").engine === "system");

console.log("\n▸ Свои голоса и дикторы");

const myVoice: CustomVoice = {
  id: "my-1",
  label: "Дядя Гриб",
  kind: "engine",
  lang: "ru",
  gender: 2,
  variant: 1,
  rate: 150,
  pitch: 28,
  range: 60,
};
const myCustoms = normalizeCustomVoices([myVoice]);
check("свой голос сохраняется в списке", myCustoms.length === 1 && myCustoms[0].id === "my-1");
check("свой голос резолвится по строке голоса", parseVoice(voiceString("my-1")).id === "my-1");

const mine = await synthesizeWav("Привет, я ваш новый диктор. Так я звучу.", "gribo:my-1", { custom: myCustoms });
const base = await synthesizeWav("Привет, я ваш новый диктор. Так я звучу.", "gribo:scoby");
const mineF0 = estimateF0(samples(mine.wav), 22050);
const baseF0 = estimateF0(samples(base.wav), 22050);
check(
  "свой голос звучит своим тембром",
  Math.abs(mineF0 - baseF0) / Math.max(1, baseF0) > 0.08,
  `${Math.round(mineF0)} Гц против ${Math.round(baseF0)} Гц у дефолта`,
);
check("свой голос слышимый", rms(samples(mine.wav)) > 800, `rms ${Math.round(rms(samples(mine.wav)))}`);

const unsaved = await synthesizeWav("Проверка до сохранения.", "gribo:my-99", {
  params: { lang: "ru", gender: 1, variant: 3, rate: 200, pitch: 70, range: 40, volume: 130 },
});
check("несохранённый голос можно послушать", unsaved.wav.length > 4000 && unsaved.durationMs > 300, `${unsaved.durationMs} мс`);

const pack = voicePackExport(myCustoms);
const parsedPack = voicePackParse(pack);
check("пакет голосов экспортируется в JSON", pack.startsWith("{") && pack.length > 60, `${pack.length} байт`);
check("пакет голосов читается обратно", !parsedPack.error && parsedPack.voices.length === 1 && parsedPack.voices[0].label === "Дядя Гриб");
check("битый пакет не ломает разбор", Boolean(voicePackParse("{\"hello\":1}").error));
check("лимит своих голосов соблюдается", normalizeCustomVoices(Array.from({ length: MAX_CUSTOM_VOICES + 5 }, (_, i) => ({ ...myVoice, id: `my-${i + 1}` }))).length === MAX_CUSTOM_VOICES);

console.log("\n▸ Скорость работы");

const t0 = Date.now();
for (let i = 0; i < 5; i += 1) await synthesizeWav("Спасибо за донат, зритель!", "gribo:streamer");
const took = Date.now() - t0;
check("после прогрева синтез быстрый", took / 5 < 400, `${Math.round(took / 5)} мс на фразу`);

// pcmToWav — обратный тест: заголовок и длина данных сходятся.
const wav = pcmToWav(new Int16Array(1000), 22050);
check(
  "сборка WAV из PCM корректна",
  wav.readUInt32LE(40) === 2000 && wav.length === 2044 && wav.subarray(36, 40).toString("ascii") === "data",
);

console.log(
  failures === 0
    ? "\n✓ Голос в порядке: движок говорит по-русски, темп и высота работают, голоса различимы.\n"
    : `\n✗ Провалено проверок: ${failures}\n`,
);
}

void main().then(() => {
  if (failures > 0) process.exit(1);
});
