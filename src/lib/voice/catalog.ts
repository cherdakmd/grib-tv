// ===========================================================================
// voice/catalog.ts — каталог голосов своего движка.
//
// Скачивать нечего: каждый голос — набор параметров формантного синтезатора
// (высота, масштаб тракта, дыхание, хрипотца, вибрато, носовой призвук).
// Поэтому каталог работает офлайн, весит килобайты и не ломается, когда у
// Windows меняются системные голоса.
// ===========================================================================

import type { Tune, VoiceParams } from "./synth";

export type VoiceGroup = "Ведущие" | "Персонажи" | "Сказки" | "Мемы";

export type VoiceMeta = {
  id: string;
  label: string;
  group: VoiceGroup;
  /** Одна строка: для кого голос. */
  tagline: string;
  tags: string[];
  /** Фраза для прослушивания. */
  sample: string;
  params: Omit<VoiceParams, "id">;
};

export const VOICE_GROUPS: VoiceGroup[] = ["Ведущие", "Персонажи", "Сказки", "Мемы"];

export const VOICE_CATALOG: VoiceMeta[] = [
  {
    id: "scoby",
    label: "Скоби",
    group: "Ведущие",
    tagline: "Фирменный голос гриба: тёплый, чуть хриплый, домашний",
    tags: ["по умолчанию", "гриб"],
    sample: "Привет, я Скоби. Налей чаю — и я расскажу, как прошёл эфир.",
    params: {
      f0: 138,
      formant: 1.04,
      breath: 0.24,
      rough: 0.14,
      speed: 1,
      vibrato: 4.4,
      vibratoDepth: 0.004,
      nasal: 0.04,
      intonation: 1.1,
      bright: 0.3,
    },
  },
  {
    id: "baritone",
    label: "Баритон",
    group: "Ведущие",
    tagline: "Низкий и спокойный — подкаст, итоги, серьёзные донаты",
    tags: ["низкий", "подкаст"],
    sample: "Добрый вечер. Сегодня в банке тихо, но донаты уже капают.",
    params: {
      f0: 92,
      formant: 0.97,
      breath: 0.12,
      rough: 0.05,
      speed: 1,
      vibrato: 4.2,
      vibratoDepth: 0.003,
      nasal: 0.03,
      intonation: 1,
      bright: 0.3,
    },
  },
  {
    id: "announcer",
    label: "Диктор",
    group: "Ведущие",
    tagline: "Чёткая артикуляция, ровный темп — как новости по радио",
    tags: ["чёткий", "новости"],
    sample: "Внимание. Гриб вырос до третьей стадии. Уровень сахара в норме.",
    params: {
      f0: 118,
      formant: 1,
      breath: 0.05,
      rough: 0.02,
      speed: 0.96,
      vibrato: 3.8,
      vibratoDepth: 0.002,
      nasal: 0.02,
      intonation: 0.95,
      bright: 0.55,
    },
  },
  {
    id: "radio",
    label: "Радио-хит",
    group: "Ведущие",
    tagline: "Бодрый ведущий утреннего шоу",
    tags: ["бодрый", "шоу"],
    sample: "Утро, чай, сахар — и мы в эфире! Зрители, погнали!",
    params: {
      f0: 128,
      formant: 1.02,
      breath: 0.1,
      rough: 0.08,
      speed: 1.05,
      vibrato: 5.2,
      vibratoDepth: 0.006,
      nasal: 0.03,
      intonation: 1.2,
      bright: 0.8,
    },
  },
  {
    id: "hostess",
    label: "Ведущая",
    group: "Ведущие",
    tagline: "Женский голос: мягко, но с характером",
    tags: ["женский", "мягкий"],
    sample: "Ну что, дорогие, кто сегодня побалует нашего гриба сахарком?",
    params: {
      f0: 205,
      formant: 1.14,
      breath: 0.18,
      rough: 0.04,
      speed: 1,
      vibrato: 5,
      vibratoDepth: 0.004,
      nasal: 0.03,
      intonation: 1.1,
      bright: 0.35,
    },
  },
  {
    id: "mentor",
    label: "Наставник",
    group: "Ведущие",
    tagline: "Неспешный разбор: что было, что будет, что пить",
    tags: ["спокойный", "разбор"],
    sample: "Смотрите: чай остыл, пузырей мало. Это не беда — дадим тепла.",
    params: {
      f0: 104,
      formant: 1,
      breath: 0.14,
      rough: 0.06,
      speed: 0.9,
      vibrato: 4,
      vibratoDepth: 0.003,
      nasal: 0.03,
      intonation: 0.9,
      bright: 0.28,
    },
  },
  {
    id: "pirate",
    label: "Пират",
    group: "Персонажи",
    tagline: "Хриплый морской волк: «сахар в трюм!»",
    tags: ["хриплый", "мем"],
    sample: "Йо-хо-хо! Сахар в трюм, ром в банку, донаты в журнал!",
    params: {
      f0: 94,
      formant: 0.97,
      breath: 0.26,
      rough: 0.55,
      speed: 0.92,
      vibrato: 5.4,
      vibratoDepth: 0.012,
      nasal: 0.06,
      intonation: 1.15,
      bright: 0.4,
    },
  },
  {
    id: "robot",
    label: "Робот",
    group: "Мемы",
    tagline: "Плоская интонация, железная дикция",
    tags: ["робот", "без эмоций"],
    sample: "Гриб. Стадия. Три. Сахар. Ноль. Требуется. Подпитка.",
    params: {
      f0: 120,
      formant: 1,
      breath: 0,
      rough: 0,
      speed: 1,
      vibrato: 0,
      vibratoDepth: 0,
      nasal: 0.1,
      intonation: 0,
      bright: 0.65,
    },
  },
  {
    id: "alien",
    label: "Инопланетянин",
    group: "Персонажи",
    tagline: "Вибрато и носовой призвук: «мы пришли за чаем»",
    tags: ["странный", "фантастика"],
    sample: "Земляне. Ваш чай. Наш чай. Мы наблюдаем за банкой.",
    params: {
      f0: 172,
      formant: 1.1,
      breath: 0.2,
      rough: 0.1,
      speed: 1,
      vibrato: 12,
      vibratoDepth: 0.02,
      nasal: 0.35,
      intonation: 0.7,
      bright: 0.5,
    },
  },
  {
    id: "whisper",
    label: "Шёпот",
    group: "Персонажи",
    tagline: "Тихий шёпот у микрофона — для ночных эфиров",
    tags: ["тихий", "ночь"],
    sample: "Тс-с. Гриб спит. Разбудишь — прокиснет.",
    params: {
      f0: 132,
      formant: 1.02,
      breath: 0.85,
      rough: 0.1,
      speed: 0.95,
      vibrato: 3.6,
      vibratoDepth: 0.004,
      nasal: 0.05,
      intonation: 0.65,
      bright: 0.45,
    },
  },
  {
    id: "cat",
    label: "Кот",
    group: "Сказки",
    tagline: "Мурчащий персонаж с носовым призвуком",
    tags: ["мур", "персонаж"],
    sample: "Мрр. Гриб умыт, чай налит, можно и поспать.",
    params: {
      f0: 248,
      formant: 1.2,
      breath: 0.2,
      rough: 0.12,
      speed: 0.95,
      vibrato: 6,
      vibratoDepth: 0.01,
      nasal: 0.55,
      intonation: 1.05,
      bright: 0.35,
    },
  },
  {
    id: "dragon",
    label: "Дракон",
    group: "Персонажи",
    tagline: "Глубокий рык: «кто тут трогал мой чай?»",
    tags: ["рык", "низкий"],
    sample: "Кто посмел вылить мой чай? А, это зрители. Ладно, наливай ещё.",
    params: {
      f0: 66,
      formant: 0.94,
      breath: 0.3,
      rough: 0.62,
      speed: 0.86,
      vibrato: 4.8,
      vibratoDepth: 0.014,
      nasal: 0.08,
      intonation: 1.15,
      bright: 0.45,
    },
  },
  {
    id: "ghost",
    label: "Призрак",
    group: "Персонажи",
    tagline: "Дрожащий голос из-за стекла банки",
    tags: ["мистика", "дрожь"],
    sample: "Я здесь. Я всегда здесь. В каждой капле этого чая.",
    params: {
      f0: 152,
      formant: 1.06,
      breath: 0.5,
      rough: 0.18,
      speed: 0.9,
      vibrato: 4.6,
      vibratoDepth: 0.03,
      nasal: 0.06,
      intonation: 0.8,
      bright: 0.3,
    },
  },
  {
    id: "skazitel",
    label: "Сказочник",
    group: "Сказки",
    tagline: "Медленно, с паузами — «в некотором царстве…»",
    tags: ["сказка", "медленно"],
    sample: "В некотором царстве, в стеклянном государстве жил да был один гриб.",
    params: {
      f0: 90,
      formant: 0.99,
      breath: 0.2,
      rough: 0.08,
      speed: 0.82,
      vibrato: 4,
      vibratoDepth: 0.005,
      nasal: 0.04,
      intonation: 1.18,
      bright: 0.22,
    },
  },
  {
    id: "grandma",
    label: "Бабушка",
    group: "Сказки",
    tagline: "Тёплая, ласковая, чуть дребезжащая",
    tags: ["тепло", "забота"],
    sample: "Внучок, а сахарку-то добавил? Вот и славно, пей на здоровье.",
    params: {
      f0: 208,
      formant: 1.12,
      breath: 0.24,
      rough: 0.16,
      speed: 0.92,
      vibrato: 5.6,
      vibratoDepth: 0.008,
      nasal: 0.06,
      intonation: 1.15,
      bright: 0.25,
    },
  },
  {
    id: "kid",
    label: "Малыш",
    group: "Сказки",
    tagline: "Высокий детский голос — для мультяшных реакций",
    tags: ["детский", "высокий"],
    sample: "Ух ты! Гриб пузырится! Дай я поглажу!",
    params: {
      f0: 300,
      formant: 1.25,
      breath: 0.14,
      rough: 0.05,
      speed: 1.02,
      vibrato: 6.4,
      vibratoDepth: 0.008,
      nasal: 0.05,
      intonation: 1.25,
      bright: 0.45,
    },
  },
  {
    id: "bogatyr",
    label: "Богатырь",
    group: "Сказки",
    tagline: "Мощно и широко: «налью — так налью»",
    tags: ["мощный", "эпос"],
    sample: "Налью так налью! Полную банку, да с сахаром, да с поклоном!",
    params: {
      f0: 82,
      formant: 0.95,
      breath: 0.16,
      rough: 0.2,
      speed: 0.9,
      vibrato: 4.4,
      vibratoDepth: 0.006,
      nasal: 0.05,
      intonation: 1.2,
      bright: 0.35,
    },
  },
  {
    id: "mosquito",
    label: "Комар",
    group: "Мемы",
    tagline: "Писклявый и быстрый — шутки на грани слуха",
    tags: ["писк", "мем"],
    sample: "Дз-з-з! Я прилетел на запах сахара! Дай ложку!",
    params: {
      f0: 340,
      formant: 1.3,
      breath: 0.1,
      rough: 0.22,
      speed: 1.2,
      vibrato: 14,
      vibratoDepth: 0.02,
      nasal: 0.12,
      intonation: 1.3,
      bright: 0.5,
    },
  },
  {
    id: "professor",
    label: "Профессор",
    group: "Мемы",
    tagline: "Заумный лектор: «симбиоз культур SCOBY»",
    tags: ["умный", "лекция"],
    sample: "Итак, коллеги, перед нами классический симбиоз дрожжей и бактерий.",
    params: {
      f0: 112,
      formant: 1,
      breath: 0.12,
      rough: 0.04,
      speed: 1.04,
      vibrato: 4,
      vibratoDepth: 0.003,
      nasal: 0.22,
      intonation: 0.85,
      bright: 0.4,
    },
  },
  {
    id: "streamer",
    label: "Стример",
    group: "Мемы",
    tagline: "Быстро, эмоционально, с донатом на «спасибо»",
    tags: ["динамика", "эфир"],
    sample: "Спасибо за донат! Гриб в восторге, смотрите, как забулькал!",
    params: {
      f0: 126,
      formant: 1.03,
      breath: 0.12,
      rough: 0.1,
      speed: 1.08,
      vibrato: 5.8,
      vibratoDepth: 0.01,
      nasal: 0.03,
      intonation: 1.25,
      bright: 0.55,
    },
  },
];

export const DEFAULT_VOICE_ID = "scoby";
export const VOICE_PREFIX = "gribo:";

export function voiceString(id: string): string {
  return `${VOICE_PREFIX}${id}`;
}

/** Разбор строки голоса: свой движок (`gribo:pirate`) или системный голос. */
export function parseVoice(voice: string | undefined | null): { engine: "gribo" | "system"; id: string } {
  const value = String(voice ?? "");
  if (value.startsWith(VOICE_PREFIX)) return { engine: "gribo", id: value.slice(VOICE_PREFIX.length) || DEFAULT_VOICE_ID };
  return { engine: "system", id: value };
}

export function isGriboVoice(voice: string | undefined | null): boolean {
  return parseVoice(voice).engine === "gribo";
}

export function catalogVoice(id: string | undefined | null): VoiceMeta {
  const found = VOICE_CATALOG.find((v) => v.id === id);
  return found ?? VOICE_CATALOG[0];
}

/** Итоговые параметры: голос каталога + ручная подстройка (0 = не трогаем). */
export function resolveVoiceParams(id: string | undefined | null, tune?: Partial<Tune> | null): VoiceParams {
  const meta = catalogVoice(id);
  const t = tune ?? {};
  return {
    id: meta.id,
    ...meta.params,
    f0: t.f0 && t.f0 > 0 ? t.f0 : meta.params.f0,
    formant: t.formant && t.formant > 0 ? t.formant : meta.params.formant,
    breath: typeof t.breath === "number" && t.breath > 0 ? Math.min(1, t.breath / 100) : meta.params.breath,
    rough: typeof t.rough === "number" && t.rough > 0 ? Math.min(1, t.rough / 100) : meta.params.rough,
  };
}

/** Группировка для интерфейса: «Ведущие» → свои голоса. */
export function voicesByGroup(): Array<{ group: VoiceGroup; voices: VoiceMeta[] }> {
  return VOICE_GROUPS.map((group) => ({ group, voices: VOICE_CATALOG.filter((v) => v.group === group) })).filter(
    (g) => g.voices.length > 0,
  );
}
