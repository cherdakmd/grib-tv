// ===========================================================================
// voice-check.ts — самопроверка своего движка речи.
//
// Проверяем не «звучит красиво», а измеримые вещи: фонетика русских правил,
// форманты гласных, шум шипящих, длительности, темп, высоту, детерминизм и
// скорость синтеза. Запуск: npm run voice:check
// ===========================================================================

import { phonemizeWord, textToPhonemes } from "../src/lib/voice/ru";
import { synthesize, toWav, VOICE_SAMPLE_RATE } from "../src/lib/voice/synth";
import { resolveVoiceParams, VOICE_CATALOG, voicesByGroup } from "../src/lib/voice/catalog";

let failures = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ""}`);
  } else {
    failures += 1;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** Энергия на частоте f (окно Ханна, 40 мс). */
function magnitude(pcm: Float32Array, sr: number, startSec: number, f: number, winSec = 0.04): number {
  const n = Math.round(winSec * sr);
  const start = Math.max(0, Math.min(pcm.length - n - 1, Math.round(startSec * sr)));
  let re = 0;
  let im = 0;
  for (let i = 0; i < n; i += 1) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    const x = (pcm[start + i] ?? 0) * w;
    const a = (-2 * Math.PI * f * i) / sr;
    re += x * Math.cos(a);
    im += x * Math.sin(a);
  }
  return Math.hypot(re, im);
}

/** Где в спектре максимум в диапазоне — для проверки формант. */
function spectralPeak(
  pcm: Float32Array,
  sr: number,
  startSec: number,
  from: number,
  to: number,
  step = 25,
): { freq: number; mag: number } {
  let best = { freq: from, mag: -1 };
  for (let f = from; f <= to; f += step) {
    const m = magnitude(pcm, sr, startSec, f);
    if (m > best.mag) best = { freq: f, mag: m };
  }
  return best;
}

/** Оценка высоты через автокорреляцию. */
function estimateF0(pcm: Float32Array, sr: number, startSec: number, winSec = 0.05): number {
  const n = Math.round(winSec * sr);
  const start = Math.max(0, Math.round(startSec * sr));
  let bestLag = 0;
  let best = 0;
  for (let lag = Math.round(sr / 420); lag < Math.round(sr / 60); lag += 1) {
    let sum = 0;
    for (let i = 0; i < n - lag; i += 1) sum += (pcm[start + i] ?? 0) * (pcm[start + i + lag] ?? 0);
    if (sum > best) {
      best = sum;
      bestLag = lag;
    }
  }
  return bestLag ? sr / bestLag : 0;
}

function rms(pcm: Float32Array): number {
  let sum = 0;
  for (const v of pcm) sum += v * v;
  return Math.sqrt(sum / Math.max(1, pcm.length));
}

console.log("\n▸ Фонетика");

const donat = phonemizeWord("донат");
check("донат: оглушение в конце слова", donat[donat.length - 1].sym === "T", donat.map((p) => p.sym).join(""));

const grib = phonemizeWord("гриб");
check("гриб: б → п на конце", grib[grib.length - 1].sym === "P", grib.map((p) => p.sym).join(""));

const moloko = phonemizeWord("молоко");
const reduced = moloko.filter((p) => p.vowel && p.reduce !== 0).map((p) => p.sym);
check("молоко: аканье в безударных (о → а/и)", reduced.every((s) => s === "A" || s === "I"), reduced.join(""));

const ego = phonemizeWord("его");
check("его: г → в и ударение на о", ego.some((p) => p.sym === "V") && ego[ego.length - 1].sym === "O", ego.map((p) => p.sym).join(""));

const chto = phonemizeWord("что");
check("что читается «што»", chto[0].sym === "Q" && chto[1].sym === "T", chto.map((p) => p.sym).join(""));

const naley = phonemizeWord("налей");
const stressed = naley.find((p) => p.stress);
check("налей: ударение в конце", stressed?.sym === "E", naley.map((p) => `${p.sym}${p.stress ? "+" : ""}`).join(""));

const elka = phonemizeWord("ёлка");
check("ёлка: ё → йо", elka[0].sym === "J" && elka[1].sym === "O", elka.map((p) => p.sym).join(""));

const study = phonemizeWord("учиться");
check("учиться → ца на конце", study[study.length - 2]?.sym === "C" && study[study.length - 1]?.sym === "A", study.map((p) => p.sym).join(""));

const softWord = phonemizeWord("лес");
check("лес: мягкость перед е", softWord[0].soft === true, JSON.stringify(softWord[0]));

const phrases = textToPhonemes("Да. Нет!");
const pause = phrases.find((p) => p.pause && p.dur >= 300);
check("точка и восклицание дают паузу 300 мс", Boolean(pause), `пауз: ${phrases.filter((p) => p.pause).length}`);

const digits = textToPhonemes("42");
check("цифры читаются словами", digits.filter((p) => p.vowel).length >= 4, `${digits.length} фонем`);

console.log("\n▸ Синтез");

const scoby = resolveVoiceParams("scoby");
const hello = synthesize("Привет, я гриб Скоби. Налей чаю.", scoby, {});
check("фраза синтезируется", hello.pcm.length > 22050, `${hello.durationMs} мс`);
check("пик нормализован к 0.9", Math.abs(Math.max(...Array.from(hello.pcm).map(Math.abs)) - 0.9) < 0.02);
check("нет тишины в середине", rms(hello.pcm.subarray(Math.floor(hello.pcm.length * 0.3), Math.floor(hello.pcm.length * 0.7))) > 0.05);

const again = synthesize("Привет, я гриб Скоби. Налей чаю.", scoby, {});
check("синтез детерминирован", again.pcm.length === hello.pcm.length && again.pcm[1000] === hello.pcm[1000]);

const slow = synthesize("Привет, я гриб Скоби.", scoby, { rate: 0.8 });
const fast = synthesize("Привет, я гриб Скоби.", scoby, { rate: 1.4 });
check("темп речи меняет длительность", slow.durationMs > fast.durationMs * 1.3, `${slow.durationMs} vs ${fast.durationMs}`);

const low = synthesize("Аааа, чай.", scoby, { pitch: 0.7 });
const high = synthesize("Аааа, чай.", scoby, { pitch: 1.4 });
const f0Low = estimateF0(low.pcm, low.sampleRate, (low.durationMs / 1000) * 0.25);
const f0High = estimateF0(high.pcm, high.sampleRate, (high.durationMs / 1000) * 0.25);
check("высота голоса меняет тон", f0High > f0Low * 1.5, `${f0Low.toFixed(0)} → ${f0High.toFixed(0)} Гц`);

const wav = toWav(hello.pcm, VOICE_SAMPLE_RATE);
check(
  "WAV: RIFF-заголовок и размер",
  wav.subarray(0, 4).toString("ascii") === "RIFF" &&
    wav.subarray(8, 12).toString("ascii") === "WAVE" &&
    wav.length === 44 + hello.pcm.length * 2,
  `${wav.length} байт`,
);

console.log("\n▸ Форманты и согласные");

// Гласные: F1 у «а» около 700 Гц, у «и» F2 выше 1.8 кГц.
const vowelA = synthesize("ааа", scoby, {});
const peakA = spectralPeak(vowelA.pcm, vowelA.sampleRate, (vowelA.durationMs / 1000) * 0.6, 200, 1500);
check("«а»: F1 около 700 Гц", Math.abs(peakA.freq - 700) < 220, `${peakA.freq} Гц`);

const vowelI = synthesize("иии", scoby, {});
const peakI = spectralPeak(vowelI.pcm, vowelI.sampleRate, (vowelI.durationMs / 1000) * 0.6, 1600, 3000);
const peakILow = magnitude(vowelI.pcm, vowelI.sampleRate, (vowelI.durationMs / 1000) * 0.6, 900);
check("«и»: F2 выше 1.8 кГц и сильнее 900 Гц", peakI.freq > 1800 && peakI.mag > peakILow, `${peakI.freq} Гц`);

// «ы» должна отличаться от «и» — иначе движок не различает гласные.
const vowelY = synthesize("ыыы", scoby, {});
const peakY = spectralPeak(vowelY.pcm, vowelY.sampleRate, (vowelY.durationMs / 1000) * 0.6, 1000, 2200);
check("«ы»: F2 между «а» и «и»", peakY.freq > 1100 && peakY.freq < 1900, `${peakY.freq} Гц`);

// Шипящая «с» шумит наверху, гласная — нет.
const sib = synthesize("сссс", scoby, {});
const sHigh = magnitude(sib.pcm, sib.sampleRate, (sib.durationMs / 1000) * 0.5, 5500);
const aHigh = magnitude(vowelA.pcm, vowelA.sampleRate, (vowelA.durationMs / 1000) * 0.5, 5500);
check("«с» шумит выше гласной", sHigh > aHigh * 3, `${sHigh.toFixed(1)} vs ${aHigh.toFixed(1)}`);

// Смычка «п»: короткий провал перед взрывом.
const pa = synthesize("па", scoby, {});
const tail = Math.floor(pa.pcm.length * 0.12);
let quiet = 0;
for (let i = 0; i < tail; i += 1) if (Math.abs(pa.pcm[i]) < 0.01) quiet += 1;
check("«п»: смычка в начале", quiet > tail * 0.5, `${quiet}/${tail} тихих сэмплов`);

console.log("\n▸ Каталог голосов");
check("каталог не меньше 20 голосов", VOICE_CATALOG.length >= 20, `${VOICE_CATALOG.length}`);
check("id голосов уникальны", new Set(VOICE_CATALOG.map((v) => v.id)).size === VOICE_CATALOG.length);
check("все группы заполнены", voicesByGroup().every((g) => g.voices.length > 0), voicesByGroup().map((g) => `${g.group}:${g.voices.length}`).join(", "));
check("у каждого голоса есть образец фразы", VOICE_CATALOG.every((v) => v.sample.length > 20 && v.tagline.length > 5));

const baritone = resolveVoiceParams("baritone");
const kid = resolveVoiceParams("kid");
const f0Baritone = estimateF0(...voiceF0("baritone"));
const f0Kid = estimateF0(...voiceF0("kid"));
check("баритон ниже малыша", f0Baritone < f0Kid * 0.6, `${f0Baritone.toFixed(0)} vs ${f0Kid.toFixed(0)} Гц`);
check("параметры тембра не выходят за пределы", baritone.formant > 0.9 && kid.formant > 1.1 && kid.f0 > 250);

function voiceF0(id: string): [Float32Array, number, number] {
  const res = synthesize("Аааа, чай и сахар.", resolveVoiceParams(id), {});
  return [res.pcm, res.sampleRate, (res.durationMs / 1000) * 0.15];
}

console.log("\n▸ Скорость работы");
const longText =
  "Сегодня у нас в банке тихо, но зрители уже несут сахар и донаты, а гриб Скоби обещает рассказать, как прошёл эфир и почему чай остыл.";
const t0 = Date.now();
const long = synthesize(longText, scoby, {});
const took = Date.now() - t0;
check("длинная фраза считается быстро", took < 2000, `${took} мс на ${long.durationMs} мс речи`);

const overlong = textToPhonemes("а".repeat(5000));
check("текст обрезается до безопасной длины", overlong.length < 900, `${overlong.length} фонем`);

console.log(
  failures === 0
    ? "\n✓ Голос в порядке: фонетика, форманты, согласные, каталог и скорость работают.\n"
    : `\n✗ Провалено проверок: ${failures}\n`,
);
if (failures > 0) process.exit(1);
