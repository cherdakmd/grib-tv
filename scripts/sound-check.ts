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
  setValueAtTime: (v: number) => FakeParam;
  exponentialRampToValueAtTime: (v: number) => FakeParam;
  linearRampToValueAtTime: (v: number) => FakeParam;
};

function fakeParam(): FakeParam {
  const values: number[] = [];
  const api: FakeParam = {
    values,
    setValueAtTime: (v) => (values.push(v), api),
    exponentialRampToValueAtTime: (v) => (values.push(v), api),
    linearRampToValueAtTime: (v) => (values.push(v), api),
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
  gain = fakeParam();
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
  created = { osc: 0, gain: 0, filter: 0, buffer: 0 };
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
  createBuffer(_channels: number, length: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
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
        playCue(cue.id, { pack, volume: 50 });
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
  playCue("stage", { pack: "pixel", volume: 0 });
  if (ctx.created.osc !== quiet) {
    failures += 1;
    console.log("✗ при громкости 0 звук всё равно планируется");
  }

  // Спящий контекст (вкладка была свёрнута) — сначала resume, потом звук.
  ctx.state = "suspended";
  const suspended = ctx.created.osc;
  playCue("donate", { pack: "neon", volume: 60 });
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
