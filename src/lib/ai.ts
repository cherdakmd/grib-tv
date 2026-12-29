// ===========================================================================
// ai.ts — ИИ-реплики гриба: одну фразу придумывает языковая модель.
//
// Раньше гриб говорил только заготовками (`speech.ts`). Теперь можно включить
// «ИИ-реплики»: на каждое событие (донат, награда, лечение) или на болтовню
// модель пишет короткую фразу своим голосом, а озвучивает её тот же Piper.
//
// Никаких SDK: все провайдеры, которые нам интересны, говорят на одном
// OpenAI-совместимом языке `/chat/completions` — локальная Ollama, бесплатные
// тарифы Google AI Studio, Groq, OpenRouter, DeepSeek и любой свой адрес.
// Поэтому в настройках всего четыре поля: адрес, модель, ключ и характер.
//
// Модуль серверный: ключ живёт в настройках на сервере и никогда не уходит в
// браузер (см. publicSpeechSettings в speech.ts). Если модель недоступна,
// отвечает не вовремя или несёт чушь — гриб говорит обычную заготовку: тишины
// в эфире не бывает.
// ===========================================================================

import { clamp } from "./game";

export type AiProvider = "ollama" | "gemini" | "groq" | "openrouter" | "deepseek" | "custom";

export type AiSettings = {
  /** Включить ИИ-реплики вместо заготовок. */
  enabled: boolean;
  provider: AiProvider;
  /** Адрес OpenAI-совместимого API. Пусто — берём из пресета провайдера. */
  baseUrl: string;
  /** Имя модели. Пусто — берём из пресета. */
  model: string;
  /** Ключ доступа. Пустое у локальной Ollama. В браузер не отдаётся. */
  key: string;
  /** Только в ответе API: ключ сохранён (сам ключ не показываем). */
  hasKey?: boolean;
  /** 0 — предсказуемо, 1.2 — фантазия. */
  temperature: number;
  /** Максимальная длина реплики в символах. */
  maxChars: number;
  /** Свой характер гриба. Пусто — встроенный. */
  style: string;
  /** Сколько запросов в минуту разрешаем с одного адреса. */
  perMinute: number;
};

export type AiProviderInfo = {
  id: AiProvider;
  label: string;
  baseUrl: string;
  model: string;
  /** Нужен ли ключ, чтобы провайдер вообще заработал. */
  keyNeeded: boolean;
  note: string;
};

/** Пресеты: адрес и модель по умолчанию. Модель можно вписать любую. */
export const AI_PROVIDERS: AiProviderInfo[] = [
  {
    id: "ollama",
    label: "Ollama (на этом компьютере)",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5:3b",
    keyNeeded: false,
    note: "Бесплатно и без интернета: модель крутится локально. Хватит 3–4 млрд параметров — реплики короткие.",
  },
  {
    id: "gemini",
    label: "Google AI Studio (Gemini)",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    keyNeeded: true,
    note: "У Gemini есть бесплатный тариф с лимитом запросов в минуту — ключ берётся в AI Studio.",
  },
  {
    id: "groq",
    label: "Groq (Llama)",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile",
    keyNeeded: true,
    note: "Бесплатный тариф Groq: быстро и без карты, но с суточным лимитом запросов.",
  },
  {
    id: "openrouter",
    label: "OpenRouter (есть бесплатные модели)",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "google/gemma-4-26b-a4b-it:free",
    keyNeeded: true,
    note: "У моделей с суффиксом «:free» цена нулевая: 20 запросов в минуту и 50 в сутки (1000, если куплено 10 кредитов). Модели «с размышлениями» для короткой реплики не годятся.",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    model: "deepseek-chat",
    keyNeeded: true,
    note: "Не бесплатный, но очень дешёвый: сотни реплик в месяц стоят копейки.",
  },
  {
    id: "custom",
    label: "Свой адрес (OpenAI-совместимый)",
    baseUrl: "",
    model: "",
    keyNeeded: false,
    note: "LM Studio, llama.cpp, vLLM, свой сервер — подойдёт всё, что отвечает как OpenAI.",
  },
];

export function aiProviderInfo(provider: AiProvider): AiProviderInfo {
  return AI_PROVIDERS.find((item) => item.id === provider) ?? AI_PROVIDERS[0];
}

export const DEFAULT_AI: AiSettings = {
  enabled: false,
  provider: "ollama",
  baseUrl: "",
  model: "",
  key: "",
  temperature: 0.9,
  maxChars: 140,
  style: "",
  perMinute: 6,
};

/** Сколько символов в своей подсказке характера держим (защита от простыней). */
export const MAX_AI_STYLE = 600;
/** Жёсткий потолок длины реплики: длинную фразу гриб не выговорит в эфире. */
export const MAX_AI_CHARS = 240;

export function normalizeAiSettings(input: unknown): AiSettings {
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const provider = AI_PROVIDERS.some((item) => item.id === raw.provider) ? (raw.provider as AiProvider) : DEFAULT_AI.provider;
  const text = (value: unknown, limit: number): string => (typeof value === "string" ? value.trim().slice(0, limit) : "");
  const num = (value: unknown, fallback: number, min: number, max: number): number => {
    const n = Number(value);
    return Number.isFinite(n) ? clamp(Math.round(n * 100) / 100, min, max) : fallback;
  };
  return {
    enabled: raw.enabled === undefined ? DEFAULT_AI.enabled : Boolean(raw.enabled),
    provider,
    // Адрес без схемы бессмысленен: пусть лучше подставится пресет.
    baseUrl: /^https?:\/\//i.test(String(raw.baseUrl ?? "")) ? text(cleanAiBaseUrl(raw.baseUrl), 200) : "",
    model: text(raw.model, 80),
    key: text(raw.key, 200),
    temperature: num(raw.temperature, DEFAULT_AI.temperature, 0, 1.2),
    maxChars: Math.round(num(raw.maxChars, DEFAULT_AI.maxChars, 40, MAX_AI_CHARS)),
    style: typeof raw.style === "string" ? raw.style.trim().slice(0, MAX_AI_STYLE) : "",
    perMinute: Math.round(num(raw.perMinute, DEFAULT_AI.perMinute, 1, 60)),
  };
}

/**
 * Приводим адрес к базе API. Люди копируют адреса откуда придётся: из терминала
 * (`curl http://127.0.0.1:11434/v1/models`), из документации провайдера
 * (`…/v1/chat/completions`), со слэшем на конце. Всё это одно и то же, и
 * склеивать такой адрес с `/chat/completions` — прямой путь к 404.
 */
export function cleanAiBaseUrl(raw: unknown): string {
  let url = String(raw ?? "").trim();
  if (!url) return "";
  url = url.replace(/\s+/g, "");
  // Хвосты, которые не являются частью базы, — снимаем (можно несколько подряд).
  for (let i = 0; i < 2; i += 1) {
    const before = url;
    url = url.replace(/\/(chat\/completions|completions|models|embeddings|responses)$/i, "");
    if (url === before) break;
  }
  return url.replace(/\/+$/, "");
}

/** Что реально пойдёт в запрос: адрес и модель с учётом пресета. */
export function aiEndpoint(ai: AiSettings): { url: string; model: string; label: string } {
  const preset = aiProviderInfo(ai.provider);
  let base = cleanAiBaseUrl(ai.baseUrl) || preset.baseUrl;
  // «http://127.0.0.1:11434» без пути — почти всегда Ollama: у неё API живёт под /v1.
  if (ai.provider === "ollama" && /^https?:\/\/[^/]+$/i.test(base)) base = `${base}/v1`;
  const model = ai.model || preset.model;
  return { url: `${base}/chat/completions`, model, label: preset.label };
}

/** Готов ли провайдер отвечать. Возвращаем причину, чтобы честно сказать её в UI. */
export function aiReadiness(ai: AiSettings): { ok: boolean; reason?: string; hint?: string } {
  if (!ai.enabled) {
    return { ok: false, reason: "ИИ-реплики выключены.", hint: "Включите «ИИ-реплики» в «Настройки → Голос и реплики → ИИ»." };
  }
  const preset = aiProviderInfo(ai.provider);
  const { url, model } = aiEndpoint(ai);
  if (!/^https?:\/\/[^/\s]+/i.test(url)) {
    return { ok: false, reason: "Не задан адрес API.", hint: "Впишите адрес вида http://127.0.0.1:11434/v1 или выберите провайдера." };
  }
  if (!model) {
    return { ok: false, reason: "Не задана модель.", hint: "Впишите имя модели, например qwen2.5:3b или gemini-2.5-flash." };
  }
  if (preset.keyNeeded && !ai.key) {
    return { ok: false, reason: `Для «${preset.label}» нужен ключ доступа.`, hint: "Вставьте ключ в поле «Ключ доступа»." };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Подсказка для модели
// ---------------------------------------------------------------------------

export type AiContext = {
  /** `event` — отклик на событие, `chatter` — болтовня сама по себе. */
  kind: "event" | "chatter";
  /** Код эффекта (feed_tea, donation_boost, …). */
  code?: string;
  /** Человеческое название события: «Донат», «Подлили чая». */
  label?: string;
  name?: string;
  amount?: number;
  money?: string;
  mood?: string;
  stage?: string;
  illnesses?: string[];
  /** Последние фразы гриба — просим не повторяться. */
  recent?: string[];
  // --- память о зрителе (считает сервер, а не клиент: см. /api/ai/line) ------
  /** Кто этот зритель для гриба: новичок, вернувшийся, друг, главный любимец или обидчик. */
  viewerKind?: "new" | "returning" | "friend" | "top" | "enemy" | "";
  /** Сколько раз зритель заботился о грибе. */
  viewerKindness?: number;
  /** Сколько раз зритель делал грибу неприятно. */
  viewerHarm?: number;
  /** Сколько часов зрителя не было. */
  hoursAway?: number;
  /** Имя главного любимца (топ-1 по заботе) — можно тепло упомянуть. */
  topFriend?: string;
};

const BUILTIN_STYLE =
  "самоуверенный, чуть ворчливый, но добрый гриб; любишь сладкий чай, тепло и внимание зрителей; " +
  "шутишь коротко и по-доброму, иногда ворчишь на холодный чай";

/** Системная подсказка: правила игры и характер. */
export function aiSystemPrompt(ai: AiSettings): string {
  return [
    "Ты — Гриб: живой чайный гриб (комбуча) в банке на Twitch-стриме. Твою реплику произнесут вслух.",
    `Правила: только по-русски; ровно одна короткая фраза до ${ai.maxChars} символов; живая разговорная речь.`,
    "Никаких кавычек, эмодзи, звёздочек, списков, подписей вроде «Гриб:» и пояснений — только сама фраза.",
    "Без мата, грубостей и политики. Не упоминай, что ты нейросеть или язык программирования.",
    `Характер: ${ai.style || BUILTIN_STYLE}.`,
  ].join("\n");
}

/** Подсказка пользователя: что произошло и чего не повторять. */
export function aiUserPrompt(ctx: AiContext): string {
  const lines: string[] = [];
  if (ctx.kind === "event") {
    lines.push(`Событие: ${ctx.label || ctx.code || "что-то приятное"}.`);
    if (ctx.name) lines.push(`Зритель: ${ctx.name}.`);
    if (Number(ctx.amount ?? 0) > 0) lines.push(`Сумма: ${Math.round(Number(ctx.amount))}.`);
    if (ctx.money) lines.push(`Это ${ctx.money}.`);
    // Память о зрителе: модель должна обращаться к нему лично, а не «в воздух».
    const cares = Math.max(0, Math.round(Number(ctx.viewerKindness ?? 0)));
    if (ctx.viewerKind === "top" && ctx.name) {
      lines.push(
        `Ты помнишь ${ctx.name}: это твой самый преданный зритель, он заботился о тебе ${cares} раз(а) и ни разу не обижал. ` +
          "Обязательно назови его по имени, обрадуйся ему и поблагодари за заботу.",
      );
    } else if (ctx.viewerKind === "returning" && ctx.name) {
      const away = ctx.hoursAway && ctx.hoursAway >= 1 ? `Его не было примерно ${Math.round(ctx.hoursAway)} ч. ` : "";
      lines.push(
        `Ты помнишь ${ctx.name}: он уже заботился о тебе (${cares} раз(а)). ${away}` +
          "Обязательно обратись по имени и порадуйся, что он вернулся.",
      );
    } else if (ctx.viewerKind === "friend" && ctx.name) {
      lines.push(
        `Ты помнишь ${ctx.name}: он уже заботился о тебе ${cares} раз(а). Обратись к нему по имени по-дружески, как к знакомому.`,
      );
    } else if (ctx.viewerKind === "new" && ctx.name) {
      lines.push(
        `Этот зритель у тебя впервые. Обязательно поздоровайся и назови его по имени — познакомьтесь.`,
      );
    } else if (ctx.viewerKind === "enemy" && ctx.name) {
      const harm = Math.max(1, Math.round(Number(ctx.viewerHarm ?? 0)));
      lines.push(
        `Ты помнишь ${ctx.name}: он делал тебе неприятно ${harm} раз(а). Обратись по имени, можешь быть подозрительным и немного поворчать, но без грубости и мата.`,
      );
    }
    lines.push("Ответь одной фразой — реакцией на событие.");
  } else {
    lines.push("Ты просто болтаешь сам с собой в банке, зрители молчат.");
    if (ctx.mood) lines.push(`Настроение: ${ctx.mood}.`);
    if (ctx.stage) lines.push(`Стадия: ${ctx.stage}.`);
    if (ctx.illnesses && ctx.illnesses.length > 0) lines.push(`Болячки: ${ctx.illnesses.join(", ")}.`);
    if (ctx.topFriend) {
      lines.push(`Ты помнишь своего самого преданного зрителя — ${ctx.topFriend}. Можешь тепло упомянуть его по имени.`);
    }
    lines.push("Ответь одной фразой — мыслью вслух.");
  }
  const recent = (ctx.recent ?? []).filter(Boolean).slice(0, 6);
  if (recent.length > 0) lines.push(`Не повторяй эти свои фразы: ${recent.join(" / ")}.`);
  return lines.join(" ");
}

/**
 * Причёсываем ответ модели: одна строка, без кавычек и звёздочек, не длиннее
 * maxChars, с точкой на конце. Пустая строка — «не получилось».
 */
export function cleanAiLine(raw: unknown, maxChars = DEFAULT_AI.maxChars): string {
  let text = String(raw ?? "")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.length > 0) ?? "";
  if (!text) return "";
  // «Гриб: …», «**…**», «„…“» — модель любит оформление, а в эфире оно лишнее.
  text = text.replace(/^\s*(гриб|комбуча|scoby)\s*:\s*/i, "");
  text = text.replace(/^[*_«"'„“(\[]+/, "").replace(/[*_»"'“”)\]]+$/, "");
  text = text.replace(/\*+/g, "");
  // Кавычки в речи не звучат — выкидываем их совсем, иначе TTS читает «ёжик
  // закрывающая кавычка молодец» с паузами не там.
  text = text.replace(/[«»„“”‟"“]+/g, "").replace(/\s+/g, " ").trim();
  // Одни эмодзи или знаки — озвучивать нечего, честнее сказать заготовку.
  if (!/\p{L}/u.test(text)) return "";
  if (text.length > maxChars) {
    // Режем по границе слова, чтобы фраза не обрывалась на полуслове.
    const cut = text.slice(0, maxChars);
    const space = cut.lastIndexOf(" ");
    text = (space > maxChars * 0.5 ? cut.slice(0, space) : cut).replace(/[,;:—–-]+$/, "").trim();
  }
  if (!text) return "";
  if (!/[.!?…]$/.test(text)) text = `${text}.`;
  return text;
}

// ---------------------------------------------------------------------------
// Запрос к модели
// ---------------------------------------------------------------------------

export type AiGeneration = {
  text: string;
  /** `ai` — ответила модель, `fallback` — сказали заготовку. */
  source: "ai" | "fallback";
  /** Почему не вышло, если не вышло. */
  error?: string;
  ms: number;
};

type CallOptions = {
  /** Сколько ждём модель, мс. Дольше — в эфире уже неактуально. */
  timeoutMs?: number;
};

/**
 * Просим у модели одну фразу. Любая беда (нет сети, таймаут, «нет ключа»,
 * странный ответ) — это не ошибка в эфире, а повод сказать заготовку.
 */
export async function generateAiLine(
  ctx: AiContext,
  ai: AiSettings,
  fallback: string,
  options: CallOptions = {},
): Promise<AiGeneration> {
  const started = Date.now();
  const done = (source: "ai" | "fallback", text: string, error?: string): AiGeneration => ({
    text,
    source,
    error,
    ms: Date.now() - started,
  });

  const ready = aiReadiness(ai);
  if (!ready.ok) return done("fallback", fallback, ready.reason);

  const { url, model } = aiEndpoint(ai);
  const timeoutMs = clamp(options.timeoutMs ?? 6000, 1000, 30_000);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (ai.key) headers.Authorization = `Bearer ${ai.key}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model,
        temperature: ai.temperature,
        max_tokens: 120,
        stream: false,
        messages: [
          { role: "system", content: aiSystemPrompt(ai) },
          { role: "user", content: aiUserPrompt(ctx) },
        ],
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return done("fallback", fallback, `HTTP ${res.status}${detail ? `: ${detail.slice(0, 160)}` : ""}`);
    }
    const body = (await res.json().catch(() => null)) as {
      choices?: Array<{
        message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown };
        text?: unknown;
        finish_reason?: unknown;
      }>;
    } | null;
    const choice = body?.choices?.[0];
    const raw = choice?.message?.content ?? choice?.text;
    const text = cleanAiLine(raw, ai.maxChars);
    if (!text) {
      // Бесплатные модели всё чаще «думают» перед ответом: на размышления уходит
      // весь max_tokens, а content приходит пустым. Сказать «пустота» — значит
      // отправить человека гадать; называем причину.
      const thinking = choice?.message?.reasoning ?? choice?.message?.reasoning_content;
      const spentThinking = typeof thinking === "string" && thinking.trim().length > 0;
      const truncated = choice?.finish_reason === "length";
      if (spentThinking || truncated) {
        return done("fallback", fallback, "модель ушла в размышления и не оставила места на реплику — возьмите модель без размышлений (reasoning)");
      }
      return done("fallback", fallback, "Модель ответила пустотой.");
    }
    return done("ai", text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const nice = /abort|timeout/i.test(reason) ? `модель не ответила за ${Math.round(timeoutMs / 100) / 10} с` : reason;
    return done("fallback", fallback, nice);
  }
}

// ---------------------------------------------------------------------------
// Одна фраза на событие: пульт и оверлей говорят одно и то же.
//
// Стример держит открытыми и пульт, и оверлей в OBS. Оба слышат одно событие и
// оба позвали бы модель — два запроса из квоты и две разные фразы про один и
// тот же донат. Поэтому фраза запоминается по id события: второй клиент
// получает её из кэша, а модель спрашиваем один раз.
// ---------------------------------------------------------------------------

const EVENT_CACHE_LIMIT = 200;
const EVENT_CACHE_TTL_MS = 10 * 60_000;
const eventLines = new Map<string, { text: string; at: number }>();

/** Запомнить фразу события (id из журнала влияний). */
export function rememberEventLine(eventId: string, text: string, now = Date.now()): void {
  const key = String(eventId ?? "").trim();
  if (!key || !text) return;
  eventLines.set(key, { text, at: now });
  // Просроченные — вон, лишние старые — тоже: журнал короткий, память не течёт.
  for (const [id, entry] of eventLines) {
    if (now - entry.at > EVENT_CACHE_TTL_MS) eventLines.delete(id);
  }
  while (eventLines.size > EVENT_CACHE_LIMIT) {
    const oldest = eventLines.keys().next().value;
    if (oldest === undefined) break;
    eventLines.delete(oldest);
  }
}

/** Фраза, которую уже сказали про это событие (или null). */
export function eventLine(eventId: string, now = Date.now()): string | null {
  const key = String(eventId ?? "").trim();
  if (!key) return null;
  const entry = eventLines.get(key);
  if (!entry) return null;
  if (now - entry.at > EVENT_CACHE_TTL_MS) {
    eventLines.delete(key);
    return null;
  }
  return entry.text;
}

/** Для тестов: забыть все запомненные фразы. */
export function resetEventLines(): void {
  eventLines.clear();
}

// ---------------------------------------------------------------------------
// Ограничитель запросов: чужой человек с ссылкой на оверлей не должен жечь ключ
// ---------------------------------------------------------------------------

/** Жёсткий потолок на весь сервер: дальше гриб говорит заготовками. */
export const AI_HOURLY_CAP = 240;

const hits = new Map<string, number[]>();

/** Можно ли сейчас спросить модель с этого адреса (и записываем попытку). */
export function takeAiSlot(ip: string, perMinute: number, now = Date.now()): { ok: boolean; retryAfter: number } {
  const minuteAgo = now - 60_000;
  const hourAgo = now - 3_600_000;
  let total = 0;
  for (const [key, list] of hits) {
    const fresh = list.filter((at) => at > hourAgo);
    if (fresh.length === 0) hits.delete(key);
    else {
      hits.set(key, fresh);
      total += fresh.length;
    }
  }
  if (total >= AI_HOURLY_CAP) return { ok: false, retryAfter: 600 };

  const mine = (hits.get(ip) ?? []).filter((at) => at > minuteAgo);
  if (mine.length >= Math.max(1, perMinute)) {
    const wait = Math.max(1, Math.ceil((mine[0] + 60_000 - now) / 1000));
    return { ok: false, retryAfter: wait };
  }
  mine.push(now);
  hits.set(ip, mine);
  return { ok: true, retryAfter: 0 };
}

/** Для тестов: обнулить счётчики. */
export function resetAiSlots(): void {
  hits.clear();
}
