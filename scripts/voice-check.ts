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

import { engineModuleUrl, phonemize, pcmToWav, VOICE_SAMPLE_RATE } from "../src/lib/voice/engine";
import {
  defaultVoiceId,
  effectiveVoice,
  installVoice,
  listPiperVoices,
  removeVoice,
  piperSpeak,
  speechPlan,
  splitForSpeech,
  SENTENCE_SILENCE_SEC,
} from "../src/lib/voice/piper";
import { MAX_TEXT, NoVoiceError, synthesizeWav } from "../src/lib/voice";
import {
  parseVoice,
  piperVoiceString,
  presetSources,
  presetUrls,
  PIPER_PRESETS,
  isRussianVoice,
  SYSTEM_VOICE,
} from "../src/lib/voice/catalog";
import { extractVoiceFromZip, listZip } from "../src/lib/voice/zip";
import { probe, sourceLabel } from "../src/lib/voice/net";
import http from "node:http";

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

/** Самая длинная тишина в PCM, мс: по ней видно паузы между предложениями. */
function longestSilenceMs(pcm: Int16Array, sampleRate: number): number {
  const window = Math.max(1, Math.round(sampleRate * 0.01));
  const threshold = 200;
  let best = 0;
  let run = 0;
  for (let i = 0; i + window <= pcm.length; i += window) {
    let peak = 0;
    for (let j = i; j < i + window; j += 1) peak = Math.max(peak, Math.abs(pcm[j]));
    run = peak < threshold ? run + window : 0;
    if (run > best) best = run;
  }
  return Math.round((best / sampleRate) * 1000);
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

  // --- Паузы и знаки: без них фразы слипаются в одну -------------------------
  const split = splitForSpeech("Привет, как дела? Сегодня хорошая погода.");
  check(
    "текст режется на предложения, знаки вынимаются отдельно",
    split.length === 2 &&
      split[0].terminator === "?" &&
      split[0].clauses.length === 2 &&
      split[0].clauses[0].sep === "," &&
      split[1].terminator === ".",
    split.map((s) => `${s.clauses.length} клауз, знак «${s.terminator}»`).join("; "),
  );
  check(
    "десятичная точка не рвёт предложение",
    splitForSpeech("Гриб 2.5 кг, а не 3.").length === 1,
    `${splitForSpeech("Гриб 2.5 кг, а не 3.").length} предложение(й)`,
  );
  check(
    "короткие «Да. Нет.» — это фразы, а не сокращения",
    splitForSpeech("Да. Нет. Не знаю.").length === 3,
    `${splitForSpeech("Да. Нет. Не знаю.").length} предложения`,
  );
  check(
    "точка в сокращении и адресе фразу не рвёт",
    splitForSpeech("Это т.е. не гриб.").length === 1 && splitForSpeech("Заходите на grib.tv и смотрите. Хорошо!").length === 2,
    `«т.е.» → ${splitForSpeech("Это т.е. не гриб.").length}, адрес → ${splitForSpeech("Заходите на grib.tv и смотрите. Хорошо!").length}`,
  );
  const toyMap = (JSON.parse(toyConfig.toString("utf8")) as { phoneme_id_map: Record<string, number[]> }).phoneme_id_map;
  const plan = await speechPlan("Привет, как дела? Сегодня хорошая погода.", "piper-toy");
  check(
    "вопрос и запятая доходят до модели знаками",
    plan[0].ids.includes(toyMap["?"][0]) && plan[0].ids.includes(toyMap[","][0]) && plan[1].ids.includes(toyMap["."][0]),
    `«?»=${plan[0].ids.includes(toyMap["?"][0])}, «,»=${plan[0].ids.includes(toyMap[","][0])}, «.»=${plan[1].ids.includes(toyMap["."][0])}`,
  );
  check(
    "символ «|» из eSpeak не попадает в модель",
    !plan.some((sentence) => sentence.ipa.includes("|")) && plan.every((sentence) => !sentence.missing.includes("|")),
    `фонемы: ${plan.map((sentence) => sentence.ipa).join(" | ")}`,
  );
  check(
    "пауза между предложениями — 0.2 с, как у piper",
    SENTENCE_SILENCE_SEC === 0.2,
    `${SENTENCE_SILENCE_SEC} с`,
  );
  const twoSentences = await piperSpeak("Привет, как дела? Сегодня хорошая погода.", "piper-toy");
  const pauseMs = longestSilenceMs(samples(twoSentences.wav), twoSentences.sampleRate);
  check(
    "между предложениями в звуке остаётся пауза",
    pauseMs >= 150,
    `самая длинная тишина ${pauseMs} мс, всего ${twoSentences.durationMs} мс`,
  );

  const slowConfig = {
    ...(JSON.parse(toyConfig.toString("utf8")) as Record<string, unknown>),
    inference: { noise_scale: 0.667, length_scale: 1.5, noise_w: 0.8 },
  };
  await installVoice("piper-toy-slow", toyOnnx, Buffer.from(JSON.stringify(slowConfig)), { label: "Медленный голос" });
  const byConfig = await piperSpeak(phrase, "piper-toy-slow");
  await removeVoice("piper-toy-slow");
  check(
    "темп и шум берутся из конфига голоса, а не из констант",
    byConfig.durationMs > toy.durationMs * 1.25,
    `${byConfig.durationMs} мс против ${toy.durationMs} мс`,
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

  // Windows-путь нельзя отдавать в import() напрямую: ESM принимает «D:» за
  // протокол и падает («Received protocol 'd:'»). Проверяем, что путь всегда
  // превращается в file://-адрес.
  const engineUrl = engineModuleUrl(path.join(path.sep, "grib", "espeak-ng.js"));
  check(
    "модуль eSpeak подключается по file://-адресу (важно для Windows)",
    engineUrl.startsWith("file://") && !/^[a-z]:/i.test(engineUrl),
    engineUrl,
  );

  // Воспроизводим саму ошибку Windows-сборки: путь «D:\…» в import() — это
  // якобы протокол `d:`. Проверка работает на любой ОС, так что регрессия
  // «голос не работает в установщике» больше не пройдёт незамеченной.
  const winPath = ["D:", "GribTV", "espeak-ng.js"].join(String.fromCharCode(92));
  let rawCode = "";
  let urlCode = "";
  try {
    await import(winPath);
  } catch (error) {
    rawCode = (error as NodeJS.ErrnoException).code ?? "";
  }
  try {
    await import(engineModuleUrl(winPath));
  } catch (error) {
    urlCode = (error as NodeJS.ErrnoException).code ?? "";
  }
  check(
    "путь Windows в import() падает на протоколе, а file://-адрес — нет",
    rawCode === "ERR_UNSUPPORTED_ESM_URL_SCHEME" && urlCode !== rawCode,
    `путь → ${rawCode || "ок"}, file:// → ${urlCode || "ок"}`,
  );

  // --- источники скачивания: архив, проверка доступности, подписи ---
  const packBuffer = fs.readFileSync(path.join(here, "fixtures", "piper-pack.zip"));
  const packEntries = listZip(packBuffer).map((entry) => entry.name);
  const packVoice = extractVoiceFromZip(packBuffer);
  check(
    "архив с голосом читается: модель и конфиг на месте",
    packVoice.onnx.length > 1024 * 1024 &&
      JSON.parse(packVoice.json.toString("utf8")).phoneme_id_map !== undefined &&
      packEntries.some((name) => name.endsWith(".onnx")),
    `${packVoice.onnxName} + ${packVoice.jsonName}`,
  );

  const mirror = http.createServer((req, res) => {
    if (req.url?.startsWith("/ok")) {
      res.writeHead(200, { "content-type": "application/octet-stream", "content-length": "4" }).end("data");
      return;
    }
    if (req.url?.startsWith("/html")) {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<html>blocked</html>");
      return;
    }
    res.writeHead(404).end("no");
  });
  await new Promise<void>((resolve) => mirror.listen(0, "127.0.0.1", resolve));
  const port = (mirror.address() as { port: number }).port;
  const local = `http://127.0.0.1:${port}`;

  const okProbe = await probe(`${local}/ok`, 4000);
  const missingProbe = await probe(`${local}/missing`, 4000);
  const htmlProbe = await probe(`${local}/html`, 4000);
  const deadProbe = await probe("http://no-such-host.grib.invalid/voice.onnx", 4000);
  mirror.close();

  check(
    "проверка источника отличает живой адрес, 404 и заглушку",
    okProbe.ok && !missingProbe.ok && !htmlProbe.ok && /404/.test(missingProbe.error ?? "") && /страница/.test(htmlProbe.error ?? ""),
    `ok=${okProbe.ms} мс, 404=«${missingProbe.error}», html=«${htmlProbe.error}»`,
  );
  check(
    "недоступный домен объясняется по-русски, а не «fetch failed»",
    !deadProbe.ok && !/fetch failed/i.test(deadProbe.error ?? "") && /адрес|DNS|не/i.test(deadProbe.error ?? ""),
    deadProbe.error ?? "",
  );
  check(
    "подписи источников человеческие",
    sourceLabel("https://huggingface.co/rhasspy/piper-voices/resolve/main") === "Hugging Face" &&
      sourceLabel("https://hf-mirror.com/x") === "hf-mirror" &&
      sourceLabel("https://github.com/a/b/releases/download/x/y.zip") === "GitHub",
  );
  const irina = PIPER_PRESETS.find((preset) => preset.id === "ru_RU-irina-medium")!;
  const irinaSources = presetSources(irina, ["https://huggingface.co/rhasspy/piper-voices/resolve/main"]);
  check(
    "у русского голоса есть запасной источник-архив",
    irinaSources.some((source) => source.kind === "zip" && (source.pack ?? "").endsWith("ru_RU-irina-medium.zip")) &&
      irinaSources.some((source) => source.kind === "onnx" && (source.onnx ?? "").endsWith(".onnx")),
    irinaSources.map((source) => `${source.label}:${source.kind}`).join(", "),
  );

  // --- Язык голоса: пустая строка — это Piper, а не системный голос -------
  check(
    "«голос не выбран» = нейросеть по умолчанию, а не голос системы",
    parseVoice("").engine === "piper" && parseVoice("").id === "",
    `engine=${parseVoice("").engine}`,
  );
  check(
    "системный голос включается только явно",
    parseVoice(SYSTEM_VOICE).engine === "system" && parseVoice("Microsoft Irina").engine === "system",
  );
  check(
    "русскость голоса определяется по локали",
    isRussianVoice({ lang: "ru_RU" }) && !isRussianVoice({ lang: "uk_UA" }) && !isRussianVoice(null),
  );

  // Два «голоса» на диске: русский и украинский. По умолчанию обязан звучать русский,
  // иначе гриб с русскими фразами заговорит украинским — это и была жалоба.
  const langOnnx = fs.readFileSync(path.join(here, "fixtures", "piper-toy.onnx"));
  const langConfigBase = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "piper-toy.onnx.json"), "utf8")) as Record<string, unknown>;
  const withLang = (code: string, espeak: string) => ({
    ...langConfigBase,
    language: { code, family: code.slice(0, 2), region: code.slice(3), name_english: code, name_native: code },
    espeak: { voice: espeak, language: espeak },
  });
  await installVoice("uk_UA-lada-x_low", langOnnx, Buffer.from(JSON.stringify(withLang("uk_UA", "uk"))), { label: "Лада" });
  await installVoice("ru_RU-irina-medium", langOnnx, Buffer.from(JSON.stringify(withLang("ru_RU", "ru"))), { label: "Ирина" });
  const listed = await listPiperVoices();
  const fallback = await defaultVoiceId();
  check(
    "по умолчанию выбирается русский голос, даже если украинский установлен раньше",
    listed[0]?.id === "ru_RU-irina-medium" && fallback === "ru_RU-irina-medium",
    `первый=${listed[0]?.id}, по умолчанию=${fallback}`,
  );
  const eff = await effectiveVoice("uk_UA-lada-x_low");
  check(
    "явно выбранный нерусский голос уважается, но виден как нерусский",
    eff?.id === "uk_UA-lada-x_low" && !isRussianVoice(eff),
    `id=${eff?.id}, lang=${eff?.lang}`,
  );
  const missingEff = await effectiveVoice("ru_RU-нет-такого");
  check(
    "если выбранный голос удалён — берётся русский по умолчанию",
    missingEff?.id === "ru_RU-irina-medium",
    `id=${missingEff?.id}`,
  );
  await removeVoice("uk_UA-lada-x_low");
  await removeVoice("ru_RU-irina-medium");

  // --- Защита синтеза: без входа в аккаунт нельзя положить эфир ----------
  const { takeTtsSlot, ttsStats } = await import("../src/lib/voice/guard");
  const req = (ip: string) => new Request("http://local/api/voice/tts", { headers: { "x-forwarded-for": ip } });
  const first = takeTtsSlot(req("203.0.113.7"));
  const second = takeTtsSlot(req("203.0.113.7"));
  const third = takeTtsSlot(req("203.0.113.7"));
  check(
    "одновременных синтезов не больше двух, третий получает 429",
    first.ok && second.ok && !third.ok && third.status === 429 && third.retryAfter >= 1,
    `active=${ttsStats().active}, max=${ttsStats().maxConcurrent}`,
  );
  if (first.ok) first.release();
  if (second.ok) second.release();
  check(
    "после ответа слоты освобождаются — очередь не залипает",
    ttsStats().active === 0 && takeTtsSlot(req("203.0.113.8")).ok,
  );

  // Лимит на адрес: 90 запросов в минуту, дальше — понятный отказ.
  let blocked = false;
  let retryAfter = 0;
  for (let i = 0; i < 120; i += 1) {
    const slot = takeTtsSlot(req("198.51.100.9"));
    if (slot.ok) slot.release();
    else {
      blocked = true;
      retryAfter = slot.retryAfter;
      break;
    }
  }
  check("один адрес не может бесконечно дёргать синтез", blocked && retryAfter >= 1, `Retry-After ${retryAfter} с`);
  check("другой адрес при этом не страдает", takeTtsSlot(req("198.51.100.10")).ok);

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
