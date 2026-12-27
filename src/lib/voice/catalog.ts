// ===========================================================================
// voice/catalog.ts — каталог голосов движка eSpeak-NG.
//
// Скачивать нечего: движок и русские словари лежат в приложении. Голос — это
// набор параметров eSpeak (язык, пол, вариант +m/+f, скорость, высота,
// диапазон интонации), поэтому характеры получаются разными без единого mp3.
// ===========================================================================

import type { EngineVoice } from "./engine";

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
  params: Omit<EngineVoice, "volume">;
};

/** Подстройка голоса ползунками (0 — как в каталоге). */
export type Tune = { pitch: number; rate: number; range: number };

export const VOICE_GROUPS: VoiceGroup[] = ["Ведущие", "Персонажи", "Сказки", "Мемы"];

export const VOICE_CATALOG: VoiceMeta[] = [
  {
    id: "scoby",
    label: "Скоби",
    group: "Ведущие",
    tagline: "Фирменный голос гриба: спокойный мужской, чуть ниже среднего",
    tags: ["по умолчанию", "гриб"],
    sample: "Привет, я Скоби. Налей чаю — и я расскажу, как прошёл эфир.",
    params: { lang: "ru", gender: 1, variant: 4, rate: 165, pitch: 48, range: 55 },
  },
  {
    id: "baritone",
    label: "Баритон",
    group: "Ведущие",
    tagline: "Низкий и ровный — подкаст, итоги, серьёзные донаты",
    tags: ["низкий", "подкаст"],
    sample: "Добрый вечер. Сегодня в банке тихо, но донаты уже капают.",
    params: { lang: "ru", gender: 1, variant: 2, rate: 155, pitch: 30, range: 40 },
  },
  {
    id: "announcer",
    label: "Диктор",
    group: "Ведущие",
    tagline: "Чёткая дикция и ровный темп — как новости по радио",
    tags: ["чёткий", "новости"],
    sample: "Внимание. Гриб вырос до третьей стадии. Уровень сахара в норме.",
    params: { lang: "ru", gender: 1, variant: 0, rate: 170, pitch: 45, range: 30 },
  },
  {
    id: "radio",
    label: "Радио-хит",
    group: "Ведущие",
    tagline: "Бодрый ведущий утреннего шоу",
    tags: ["бодрый", "шоу"],
    sample: "Утро, чай, сахар — и мы в эфире! Зрители, погнали!",
    params: { lang: "ru", gender: 1, variant: 6, rate: 185, pitch: 56, range: 75 },
  },
  {
    id: "hostess",
    label: "Ведущая",
    group: "Ведущие",
    tagline: "Женский голос: мягко, но с характером",
    tags: ["женский", "мягкий"],
    sample: "Ну что, дорогие, кто сегодня побалует нашего гриба сахарком?",
    params: { lang: "ru", gender: 2, variant: 0, rate: 165, pitch: 52, range: 60 },
  },
  {
    id: "mentor",
    label: "Наставник",
    group: "Ведущие",
    tagline: "Неспешный разбор: что было, что будет, что пить",
    tags: ["спокойный", "разбор"],
    sample: "Смотрите: чай остыл, пузырей мало. Это не беда — дадим тепла.",
    params: { lang: "ru", gender: 1, variant: 7, rate: 150, pitch: 42, range: 42 },
  },
  {
    id: "pirate",
    label: "Пират",
    group: "Персонажи",
    tagline: "Хрипловатый морской волк: «сахар в трюм!»",
    tags: ["хриплый", "персонаж"],
    sample: "Йо-хо-хо! Сахар в трюм, донаты в журнал!",
    params: { lang: "ru", gender: 1, variant: 5, rate: 150, pitch: 28, range: 75 },
  },
  {
    id: "robot",
    label: "Робот",
    group: "Мемы",
    tagline: "Ровная интонация, железная дикция",
    tags: ["робот", "без эмоций"],
    sample: "Гриб. Стадия. Три. Сахар. Ноль. Требуется. Подпитка.",
    params: { lang: "ru", gender: 1, variant: 1, rate: 175, pitch: 50, range: 0 },
  },
  {
    id: "alien",
    label: "Инопланетянин",
    group: "Персонажи",
    tagline: "Высокий и «неправильный»: «мы пришли за чаем»",
    tags: ["странный", "фантастика"],
    sample: "Земляне. Ваш чай. Наш чай. Мы наблюдаем за банкой.",
    params: { lang: "ru", gender: 1, variant: 3, rate: 160, pitch: 78, range: 95 },
  },
  {
    id: "whisper",
    label: "Шёпот",
    group: "Персонажи",
    tagline: "Тихо и близко к микрофону — для ночных эфиров",
    tags: ["тихий", "ночь"],
    sample: "Тс-с. Гриб спит. Разбудишь — прокиснет.",
    params: { lang: "ru", gender: 2, variant: 3, rate: 150, pitch: 40, range: 25 },
  },
  {
    id: "cat",
    label: "Кот",
    group: "Сказки",
    tagline: "Мурлыкающий персонаж, высоко и мягко",
    tags: ["мур", "персонаж"],
    sample: "Мрр. Гриб умыт, чай налит, можно и поспать.",
    params: { lang: "ru", gender: 2, variant: 5, rate: 160, pitch: 70, range: 80 },
  },
  {
    id: "dragon",
    label: "Дракон",
    group: "Персонажи",
    tagline: "Глубокий рык: «кто трогал мой чай?»",
    tags: ["рык", "низкий"],
    sample: "Кто посмел вылить мой чай? А, это зрители. Ладно, наливай ещё.",
    params: { lang: "ru", gender: 1, variant: 3, rate: 145, pitch: 20, range: 65 },
  },
  {
    id: "ghost",
    label: "Призрак",
    group: "Персонажи",
    tagline: "Дрожащий голос из-за стекла банки",
    tags: ["мистика", "дрожь"],
    sample: "Я здесь. Я всегда здесь. В каждой капле этого чая.",
    params: { lang: "ru-cl", gender: 1, variant: 7, rate: 145, pitch: 38, range: 90 },
  },
  {
    id: "skazitel",
    label: "Сказочник",
    group: "Сказки",
    tagline: "Медленно, с паузами — «в некотором царстве…»",
    tags: ["сказка", "медленно"],
    sample: "В некотором царстве, в стеклянном государстве жил да был один гриб.",
    params: { lang: "ru-cl", gender: 1, variant: 0, rate: 140, pitch: 44, range: 60 },
  },
  {
    id: "grandma",
    label: "Бабушка",
    group: "Сказки",
    tagline: "Тёплая, ласковая, чуть дребезжащая",
    tags: ["тепло", "забота"],
    sample: "Внучок, а сахарку-то добавил? Вот и славно, пей на здоровье.",
    params: { lang: "ru", gender: 2, variant: 3, rate: 155, pitch: 58, range: 70 },
  },
  {
    id: "kid",
    label: "Малыш",
    group: "Сказки",
    tagline: "Высокий детский голос — для мультяшных реакций",
    tags: ["детский", "высокий"],
    sample: "Ух ты! Гриб пузырится! Дай я поглажу!",
    params: { lang: "ru", gender: 2, variant: 4, rate: 180, pitch: 85, range: 85 },
  },
  {
    id: "bogatyr",
    label: "Богатырь",
    group: "Сказки",
    tagline: "Мощно и широко: «налью — так налью»",
    tags: ["мощный", "эпос"],
    sample: "Налью так налью! Полную банку, да с сахаром, да с поклоном!",
    params: { lang: "ru", gender: 1, variant: 0, rate: 150, pitch: 24, range: 50 },
  },
  {
    id: "mosquito",
    label: "Комар",
    group: "Мемы",
    tagline: "Писклявый и быстрый — шутки на грани слуха",
    tags: ["писк", "мем"],
    sample: "Дз-з-з! Я прилетел на запах сахара! Дай ложку!",
    params: { lang: "ru", gender: 2, variant: 1, rate: 195, pitch: 95, range: 95 },
  },
  {
    id: "professor",
    label: "Профессор",
    group: "Мемы",
    tagline: "Заумный лектор: «симбиоз культур SCOBY»",
    tags: ["умный", "лекция"],
    sample: "Итак, коллеги, перед нами классический симбиоз дрожжей и бактерий.",
    params: { lang: "ru-cl", gender: 1, variant: 2, rate: 165, pitch: 46, range: 28 },
  },
  {
    id: "streamer",
    label: "Стример",
    group: "Мемы",
    tagline: "Быстро, эмоционально, с донатом на «спасибо»",
    tags: ["динамика", "эфир"],
    sample: "Спасибо за донат! Гриб в восторге, смотрите, как забулькал!",
    params: { lang: "ru", gender: 1, variant: 6, rate: 185, pitch: 60, range: 85 },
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
  return VOICE_CATALOG.find((v) => v.id === id) ?? VOICE_CATALOG[0];
}

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

/** Итоговый голос: каталог + подстройка ползунками (0 — не трогаем). */
export function resolveVoiceParams(id: string | undefined | null, tune?: Partial<Tune> | null): EngineVoice {
  const meta = catalogVoice(id);
  const t = tune ?? {};
  return {
    ...meta.params,
    pitch: t.pitch && t.pitch > 0 ? Math.round(clamp(t.pitch, 0, 99)) : meta.params.pitch,
    rate: t.rate && t.rate > 0 ? Math.round(clamp(t.rate, 80, 300)) : meta.params.rate,
    range: typeof t.range === "number" && t.range > 0 ? Math.round(clamp(t.range, 1, 100)) : meta.params.range,
    volume: 130,
  };
}

/** Группировка для интерфейса: «Ведущие» → свои голоса. */
export function voicesByGroup(): Array<{ group: VoiceGroup; voices: VoiceMeta[] }> {
  return VOICE_GROUPS.map((group) => ({ group, voices: VOICE_CATALOG.filter((v) => v.group === group) })).filter(
    (g) => g.voices.length > 0,
  );
}
