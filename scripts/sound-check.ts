/**
 * sound-check.ts — проверка звукового движка без браузера.
 *
 * Web Audio подменяется заглушкой: считаем, что движок реально планирует
 * (осцилляторы, гейны, фильтры), а не падает и не молчит. Гоняется в CI перед
 * сборкой, потому что «звук на слух» в конвейере не проверить.
 *
 *   npm run sound:check
 */

type FakeParam = {
  values: number[];
  value: number;
  setValueAtTime: (v: number) => FakeParam;
  exponentialRampToValueAtTime: (v: number) => FakeParam;
  linearRampToValueAtTime: (v: number) => FakeParam;
  setTargetAtTime: (v: number) => FakeParam;
};

function fakeParam(initial = 0): FakeParam {
  const values: number[] = [];
  const api: FakeParam = {
    values,
    value: initial,
    setValueAtTime: (v) => (values.push(v), (api.value = v), api),
    exponentialRampToValueAtTime: (v) => (values.push(v), api),
    linearRampToValueAtTime: (v) => (values.push(v), api),
    setTargetAtTime: (v) => (values.push(v), (api.value = v), api),
  };
  return api;
}

class Node {
  connect<T>(next: T): T {
    return next;
  }
  disconnect(): void {}
}

class Gain extends Node {
  gain = fakeParam(1);
}

class Osc extends Node {
  type = "sine";
  frequency = fakeParam();
  detune = fakeParam();
  start(): void {}
  stop(): void {}
}

class Filter extends Node {
  type = "lowpass";
  frequency = fakeParam();
  Q = fakeParam();
}

class Panner extends Node {
  pan = fakeParam();
}

class Convolver extends Node {
  buffer: unknown = null;
}

class Compressor extends Node {
  threshold = fakeParam();
  knee = fakeParam();
  ratio = fakeParam();
  attack = fakeParam();
  release = fakeParam();
}

class Analyser extends Node {
  fftSize = 1024;
  getByteTimeDomainData(target: Uint8Array): void {
    for (let i = 0; i < target.length; i += 1) target[i] = 128 + Math.round(60 * Math.sin(i / 6));
  }
}

class BufferSource extends Node {
  buffer: unknown = null;
  start(): void {}
  stop(): void {}
}

class Ctx {
  state: "running" | "suspended" = "running";
  currentTime = 0;
  sampleRate = 48_000;
  destination = new Node();
  created = { osc: 0, gain: 0, filter: 0, buffer: 0, panner: 0, convolver: 0, compressor: 0 };
  createOscillator() {
    this.created.osc += 1;
    return new Osc();
  }
  createGain() {
    this.created.gain += 1;
    return new Gain();
  }
  createBiquadFilter() {
    this.created.filter += 1;
    return new Filter();
  }
  createBufferSource() {
    this.created.buffer += 1;
    return new BufferSource();
  }
  createStereoPanner() {
    this.created.panner += 1;
    return new Panner();
  }
  createConvolver() {
    this.created.convolver += 1;
    return new Convolver();
  }
  createDynamicsCompressor() {
    this.created.compressor += 1;
    return new Compressor();
  }
  createAnalyser() {
    return new Analyser();
  }
  createBuffer(channels: number, length: number) {
    const data = new Float32Array(length);
    return {
      length,
      numberOfChannels: channels,
      getChannelData: () => data,
    } as unknown as AudioBuffer;
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
}

const ctx = new Ctx();
const pendingTimers: Array<() => void> = [];
(globalThis as unknown as { window: unknown }).window = {
  AudioContext: function AudioContextStub() {
    return ctx;
  },
  setTimeout: (fn: () => void) => {
    pendingTimers.push(fn);
    return 0;
  },
};

async function main(): Promise<void> {
  const { SOUND_CUES, SOUND_PACKS, cueForEvent, cueToPlay, resolveCue, bindingOptions, normalizeSoundSettings } = await import(
    "../src/lib/sound"
  );
  const { playCue } = await import("../src/lib/sound-engine");

  const packs: Array<"auto" | keyof typeof SOUND_PACKS> = ["auto", ...(Object.keys(SOUND_PACKS) as Array<keyof typeof SOUND_PACKS>)];
  let failures = 0;

  for (const pack of packs) {
    for (const cue of SOUND_CUES) {
      const before = { ...ctx.created };
      try {
        playCue(cue.id, { pack, volume: 50, reverb: 35, force: true });
      } catch (err) {
        failures += 1;
        console.log(`✗ ${pack}/${cue.id}: ${(err as Error).message}`);
        continue;
      }
      const osc = ctx.created.osc - before.osc;
      const gain = ctx.created.gain - before.gain;
      if (osc < 1 || gain < 1) {
        failures += 1;
        console.log(`✗ ${pack}/${cue.id}: пусто (осцилляторов ${osc}, гейнов ${gain})`);
      }
    }
  }

  const combos = packs.length * SOUND_CUES.length;
  console.log(`связок «тембр × сигнал»: ${combos}, ошибок: ${failures}`);
  console.log(`осцилляторов: ${ctx.created.osc}, гейнов: ${ctx.created.gain}, фильтров: ${ctx.created.filter}`);

  // Громкость 0 — тишина: ни одного нового узла.
  const quiet = ctx.created.osc;
  playCue("stage", { pack: "pixel", volume: 0, force: true });
  if (ctx.created.osc !== quiet) {
    failures += 1;
    console.log("✗ при громкости 0 звук всё равно планируется");
  }

  // Спящий контекст (вкладка была свёрнута) — сначала resume, потом звук.
  ctx.state = "suspended";
  const suspended = ctx.created.osc;
  playCue("donate", { pack: "neon", volume: 60, force: true });
  await new Promise((resolve) => setImmediate(resolve));
  if (ctx.created.osc <= suspended || (ctx.state as string) !== "running") {
    failures += 1;
    console.log("✗ после resume сигнал не запланирован");
  }

  // События журнала: каждый эффект из каталога обязан звучать — иначе часть
  // пульта будет молчать, а это ровно тот баг, который ловится только списком.
  const { DEFAULT_EFFECTS } = await import("../src/lib/game");
  const silent = DEFAULT_EFFECTS.map((effect) => effect.code).filter(
    (code) => cueForEvent({ effectCode: code, source: "web" }) === null,
  );
  if (silent.length > 0) {
    failures += 1;
    console.log(`✗ без звука остались эффекты: ${silent.join(", ")}`);
  } else {
    console.log(`все ${DEFAULT_EFFECTS.length} эффектов пульта озвучены`);
  }

  // Доступ к донатам по сумме: мелочь, обычный, крупный, царский.
  const tiers: Array<[number, string]> = [
    [50, "coin"],
    [150, "donate"],
    [600, "bigDonate"],
    [1500, "mythicDonate"],
  ];
  for (const [amount, expected] of tiers) {
    const got = cueForEvent({ source: "donation_alerts", amount });
    if (got !== expected) {
      failures += 1;
      console.log(`✗ донат ${amount} ₽ → ${got}, ожидался ${expected}`);
    }
  }
  if (failures === 0) console.log("донаты озвучены по ступеням: 50 / 150 / 600 / 1500 ₽");

  // Своя раскладка: любое событие можно переозвучить или заглушить, и привязка
  // не должна «протекать» мимо групп.
  const base = normalizeSoundSettings({});
  const replaced = normalizeSoundSettings({ bindings: { tea: "coin", pet: "off", nothing: "coin" } });
  if (resolveCue(replaced, "tea") !== "coin") {
    failures += 1;
    console.log("✗ привязка tea → coin не применилась");
  }
  if (cueToPlay(replaced, "tea") !== "coin") {
    failures += 1;
    console.log("✗ cueToPlay не отдал выбранный для чая сигнал");
  }
  if (resolveCue(replaced, "pet") !== null) {
    failures += 1;
    console.log("✗ «без звука» для pet не сработало");
  }
  if (cueToPlay(replaced, "pet") !== null) {
    failures += 1;
    console.log("✗ cueToPlay вернул сигнал для заглушённого события");
  }
  if (resolveCue(base, "tea") !== "tea") {
    failures += 1;
    console.log("✗ без привязок событие должно играть родной сигнал");
  }
  if (cueToPlay({ ...base, groups: { ...base.groups, care: false } }, "tea") !== null) {
    failures += 1;
    console.log("✗ выключенная группа «уход» не заглушила чай");
  }
  if (Object.prototype.hasOwnProperty.call(replaced.bindings, "nothing")) {
    failures += 1;
    console.log("✗ нормализация пропустила несуществующее событие в привязки");
  }
  if (bindingOptions().length !== SOUND_CUES.length + 2) {
    failures += 1;
    console.log("✗ список выбора должен содержать родной звук, тишину и все сигналы");
  }
  // --- микшер: зал, стерео, даккинг, лимитер ---
  const engine = await import("../src/lib/sound-engine");
  engine.resetAudio();
  const beforeBus = { ...ctx.created };
  engine.playCue("donate", { pack: "glass", volume: 70, reverb: 80, force: true });
  const bus = {
    panner: ctx.created.panner - beforeBus.panner,
    convolver: ctx.created.convolver - beforeBus.convolver,
    compressor: ctx.created.compressor - beforeBus.compressor,
  };
  if (bus.convolver < 1 || bus.compressor < 1) {
    failures += 1;
    console.log(`✗ в шине нет реверба/лимитера (convolver ${bus.convolver}, compressor ${bus.compressor})`);
  }
  if (bus.panner < 1) {
    failures += 1;
    console.log("✗ стерео-панорама не планируется при включённом стерео");
  }

  engine.applyMix({ stereo: false });
  const beforeMono = ctx.created.panner;
  engine.playCue("donate", { pack: "glass", volume: 70, reverb: 80, force: true });
  if (ctx.created.panner !== beforeMono) {
    failures += 1;
    console.log("✗ в режиме «моно» панорама всё равно создаётся");
  }
  engine.applyMix({ stereo: true });
  if (failures === 0) console.log("микшер: зал, панорама и лимитер на месте, «моно» их отключает");

  // Даккинг под голос: глубина уходит вниз, ноль — не приглушает.
  engine.applyMix({ duckLevel: 60 });
  const levelValue = engine.audioLevel();
  if (typeof levelValue !== "number" || levelValue < 0 || levelValue > 1) {
    failures += 1;
    console.log(`✗ индикатор уровня вернул ${levelValue}`);
  }
  engine.duckSfx(300);
  engine.duckSfx(0);
  engine.applyMix({ duckLevel: 0 });

  // Троттлинг: частый сигнал не играет дважды подряд, а донат — играет.
  engine.resetThrottle();
  const chatFirst = engine.playCue("chat", { pack: "pixel", volume: 50 });
  const chatSecond = engine.playCue("chat", { pack: "pixel", volume: 50 });
  if (!chatFirst || chatSecond) {
    failures += 1;
    console.log(`✗ троттлинг чата: первый ${chatFirst}, второй ${chatSecond} (ожидалось true/false)`);
  }
  engine.resetThrottle();
  const firstDonate = engine.playCue("donate", { pack: "pixel", volume: 50 });
  const secondDonate = engine.playCue("donate", { pack: "pixel", volume: 50 });
  if (!firstDonate || !secondDonate) {
    failures += 1;
    console.log("✗ донаты не должны глушиться троттлингом");
  }
  if (!engine.playCue("chat", { pack: "pixel", volume: 50, force: true })) {
    failures += 1;
    console.log("✗ force не пробивает троттлинг");
  }
  if (failures === 0) console.log("троттлинг: чат не тараторит, донаты и кнопки «послушать» не глушатся");

  // Новые настройки микшера читаются из базы и переживают мусор.
  const mixed = normalizeSoundSettings({ reverb: 140, stereo: "моно", duckVoice: "нет", duckLevel: -20 });
  if (mixed.reverb !== 100 || mixed.duckLevel !== 0 || mixed.stereo !== false || mixed.duckVoice !== false) {
    failures += 1;
    console.log(
      `✗ нормализация микшера: reverb=${mixed.reverb}, duckLevel=${mixed.duckLevel}, stereo=${mixed.stereo}, duckVoice=${mixed.duckVoice}`,
    );
  }
  const { SOUND_PRESETS: presets, soundSummary } = await import("../src/lib/sound");
  const podcast = presets.find((preset) => preset.id === "podcast");
  if (!podcast || podcast.patch.stereo !== false || (podcast.patch.duckLevel ?? 0) < 50) {
    failures += 1;
    console.log("✗ пресет «Подкаст» должен давать моно и сильный даккинг");
  }
  const summary = soundSummary(normalizeSoundSettings({ volume: 40, pack: "pixel", reverb: 0, stereo: false }));
  if (!summary.includes("40%") || !summary.includes("8-бит") || !summary.includes("моно")) {
    failures += 1;
    console.log(`✗ описание настроек потеряло важное: «${summary}»`);
  }
  if (failures === 0) console.log("настройки микшера: мусор не ломает, пресеты и описание на месте");

  // Оверлей в OBS: зал, стерео и приглушение можно переопределить в ссылке.
  const { parseOverlayConfig, overlayQuery } = await import("../src/lib/overlay");
  const overlaySound = parseOverlayConfig({ sound: "1", vol: "70", pack: "glass", rev: "60", stereo: "off", duck: "on" });
  const overlayQueryString = overlayQuery(overlaySound);
  if (
    overlaySound.soundReverb !== 60 ||
    overlaySound.soundStereo !== "off" ||
    overlaySound.soundDuck !== "on" ||
    overlaySound.soundPack !== "glass" ||
    !overlayQueryString.includes("rev=60") ||
    !overlayQueryString.includes("stereo=off") ||
    !overlayQueryString.includes("duck=on")
  ) {
    failures += 1;
    console.log(`✗ оверлей не понял микшер: ${overlayQueryString}`);
  }
  // Мусор в ссылке не должен менять настройки: «rev=много» и чужие слова
  // откатываются к «как в приложении». Числа при этом просто клампятся.
  const overlayJunkSound = parseOverlayConfig({ rev: "много", stereo: "может", duck: "абв", pack: "нетакого" });
  const overlayClamp = parseOverlayConfig({ rev: "999" });
  if (overlayClamp.soundReverb !== 100) {
    failures += 1;
    console.log(`✗ реверб в ссылке не клампится: ${overlayClamp.soundReverb}`);
  }
  if (
    overlayJunkSound.soundReverb !== -1 ||
    overlayJunkSound.soundStereo !== "auto" ||
    overlayJunkSound.soundDuck !== "auto" ||
    overlayJunkSound.soundPack !== "auto"
  ) {
    failures += 1;
    console.log(
      `✗ мусор в ссылке оверлея не откатился к настройкам приложения: rev=${overlayJunkSound.soundReverb}, stereo=${overlayJunkSound.soundStereo}, duck=${overlayJunkSound.soundDuck}, pack=${overlayJunkSound.soundPack}`,
    );
  }
  if (failures === 0) console.log("оверлей: зал, стерео и приглушение читаются из ссылки и переживают мусор");

  if (failures === 0) console.log(`своя раскладка работает: ${SOUND_CUES.length} слотов, «без звука» и группы учтены`);

  if (failures > 0) {
    console.log(`\n✗ Проверка звука провалена: ${failures} проблем.`);
    process.exit(1);
  }
  console.log("\n✓ Звук в порядке: все сигналы синтезируются, тишина и resume работают.");
  process.exit(0);
}

void main();

// Файл — модуль, иначе его классы утекают в глобальную область и конфликтуют с DOM-типами.
export {};
