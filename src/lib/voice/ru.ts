// ===========================================================================
// voice/ru.ts — русская фонетика для своего движка речи.
//
// Задача: превратить текст в последовательность фонем с длительностями и
// ударением, чтобы синтезатор (voice/synth.ts) знал, что и сколько тянуть.
// Это не словарь МФА, а компактная модель: 6 гласных + 20 согласных, мягкость
// флагом, редукция гласных тремя ступенями.
//
// Правила: ё→о, «-ого/-его»→«-ово/-ево», «тся/ться»→«ца», оглушение в конце
// слова и в кластерах, аканье/иканье в безударных, йотация после гласных и
// разделительных знаков. Ударение — из словарика частых слов, знака «+» или
// эвристики по длине слова.
// ===========================================================================

export type Phoneme = {
  /** Символ фонемы: A O U I E Y — гласные; P B T D K G F V S Z X(h) M N L R J C(ц) H(ч) Q(ш) W(ж). */
  sym: string;
  /** Палатализация (мягкость). */
  soft?: boolean;
  /** Гласный: тянется и озвучивается. */
  vowel?: boolean;
  /** 0 — ударный, 1 — первый предударный / начало слова, 2 — прочие безударные. */
  reduce?: 0 | 1 | 2;
  /** Длительность в миллисекундах до учёта темпа речи. */
  dur: number;
  /** Ударный гласный — для интонации. */
  stress?: boolean;
  /** Пауза, а не звук. */
  pause?: boolean;
  /** Мягкая догадка: слово начинается слогом (для «+» разметки). */
  wordStart?: boolean;
};

const VOWEL_LETTERS = "аеёиоуыэюя";

/** Гласные буквы → фонема (после палатализации). */
const VOWEL_MAP: Record<string, string> = {
  а: "A",
  о: "O",
  у: "U",
  ы: "Y",
  э: "E",
  и: "I",
  е: "E",
  ё: "O",
  ю: "U",
  я: "A",
};

/** Твёрдые согласные буквы → фонема. */
const HARD_CONS: Record<string, string> = {
  б: "B",
  в: "V",
  г: "G",
  д: "D",
  ж: "W",
  з: "Z",
  к: "K",
  л: "L",
  м: "M",
  н: "N",
  п: "P",
  р: "R",
  с: "S",
  т: "T",
  ф: "F",
  х: "X",
  ц: "C",
  ч: "H",
  ш: "Q",
  щ: "Q",
};

/** Звонкие и глухие согласные — для ассимиляции по звонкости. */
const VOICED = new Set(["B", "V", "G", "D", "W", "Z"]);
const DEAF = new Set(["P", "F", "K", "T", "Q", "S", "X", "C", "H"]);
const PAIRS: Record<string, string> = {
  B: "P",
  V: "F",
  G: "K",
  D: "T",
  W: "Q",
  Z: "S",
  P: "B",
  F: "V",
  K: "G",
  T: "D",
  Q: "W",
  S: "Z",
};

/** Всегда мягкие / всегда твёрдые: палатализация к ним не применяется. */
const ALWAYS_SOFT = new Set(["H", "Q"]);
const ALWAYS_HARD = new Set(["W", "C"]);

/** Базовые длительности фонем, мс. */
const BASE_DUR: Record<string, number> = {
  A: 128,
  O: 128,
  U: 132,
  I: 118,
  E: 122,
  Y: 120,
  P: 66,
  B: 62,
  T: 64,
  D: 60,
  K: 68,
  G: 64,
  F: 88,
  V: 70,
  S: 92,
  Z: 74,
  Q: 96,
  W: 78,
  X: 82,
  C: 104,
  H: 104,
  M: 72,
  N: 70,
  L: 62,
  R: 58,
  J: 46,
};

/**
 * Ударение для частых слов. Без словаря русский текст читается с угадыванием,
 * а гриб говорит короткими фразами из этого списка — поэтому словарь важнее
 * общего правила. Цифра — номер гласной (с нуля).
 */
const STRESS: Record<string, number> = {
  чай: 0,
  чая: 0,
  чаю: 0,
  чаем: 0,
  чае: 0,
  сахар: 0,
  сахара: 0,
  гриб: 0,
  гриба: 1,
  грибы: 1,
  скоби: 0,
  привет: 1,
  налей: 1,
  налейте: 1,
  чего: 1,
  ничего: 2,
  кого: 1,
  того: 1,
  всего: 1,
  ещё: 1,
  еще: 1,
  его: 1,
  него: 1,
  моего: 2,
  своего: 3,
  приветик: 1,
  спасибо: 1,
  пожалуйста: 1,
  донат: 1,
  донаты: 1,
  донатер: 1,
  зритель: 0,
  зрители: 0,
  хозяин: 1,
  хозяйка: 1,
  настроение: 3,
  вкусно: 0,
  вкусный: 0,
  вкусная: 0,
  сладкий: 0,
  сладкая: 0,
  тепло: 0,
  теплый: 0,
  тёплый: 0,
  холодно: 0,
  хорошо: 2,
  плохо: 0,
  скучно: 0,
  весело: 0,
  страшно: 0,
  спокойно: 1,
  сон: 0,
  спать: 0,
  проснулся: 2,
  проснулась: 2,
  уснул: 1,
  мыться: 0,
  помылся: 1,
  чистый: 0,
  грязный: 0,
  лечить: 1,
  лечение: 2,
  болит: 1,
  болею: 1,
  здоровье: 1,
  растение: 1,
  бактерия: 1,
  бактерии: 1,
  комбуча: 1,
  банка: 0,
  банке: 0,
  банку: 0,
  вода: 1,
  воды: 1,
  воду: 0,
  настой: 1,
  настойка: 1,
  пузырь: 1,
  пузыри: 2,
  пузырьки: 2,
  сахарок: 2,
  ложка: 0,
  ложку: 0,
  монетка: 1,
  монетки: 1,
  деньги: 0,
  рубль: 0,
  рублей: 0,
  рубля: 1,
  тысяча: 0,
  минут: 1,
  минута: 1,
  минутку: 1,
  секунду: 1,
  сегодня: 1,
  завтра: 0,
  вчера: 1,
  утро: 0,
  утром: 0,
  вечер: 0,
  вечером: 0,
  ночь: 0,
  ночью: 0,
  день: 0,
  днём: 0,
  стрим: 0,
  стриме: 0,
  эфир: 1,
  эфире: 1,
  чат: 0,
  чате: 0,
  чата: 0,
  зрителям: 0,
  подписчик: 1,
  подписчики: 1,
  друг: 0,
  друзья: 1,
  друзьям: 1,
  люблю: 1,
  любовь: 1,
  обожаю: 1,
  скучаю: 1,
  жду: 0,
  ждем: 0,
  ждём: 0,
  давай: 1,
  давайте: 1,
  хватит: 0,
  довольно: 1,
  много: 0,
  мало: 0,
  очень: 0,
  сильно: 0,
  немножко: 1,
  немного: 1,
  снова: 0,
  опять: 1,
  скоро: 0,
  рядом: 0,
  здесь: 0,
  тут: 0,
  там: 0,
  смотри: 1,
  смотрите: 1,
  слушай: 0,
  слушайте: 0,
  знаешь: 0,
  знаете: 0,
  конечно: 1,
  правда: 0,
  честно: 0,
  серьёзно: 3,
  серьезно: 3,
  ура: 1,
  ой: 0,
  ах: 0,
  эх: 0,
  ну: 0,
  да: 0,
  нет: 0,
  всё: 0,
  все: 0,
  это: 0,
  этот: 0,
  эта: 0,
  моя: 1,
  мой: 0,
  наш: 0,
  ваш: 0,
  я: 0,
  ты: 0,
  он: 0,
  она: 1,
  они: 1,
  мы: 0,
  вы: 0,
  самый: 0,
  лучший: 0,
  новый: 1,
  новая: 0,
  стадия: 0,
  стадию: 0,
  рост: 0,
  расти: 1,
  вырос: 0,
  выросла: 0,
  мутация: 1,
  мутировал: 1,
  симбиоз: 2,
  легенда: 1,
  мифический: 1,
  редкий: 0,
  зараза: 1,
  плесень: 0,
  токсичный: 1,
  кислый: 0,
  кисло: 0,
  прокис: 1,
  перелил: 2,
  перелив: 2,
  испарился: 1,
  пустой: 1,
  полный: 0,
  живой: 1,
  жива: 1,
  живы: 0,
  умер: 0,
  сдох: 0,
  реанимация: 2,
  скорая: 0,
  помощь: 0,
  помоги: 1,
  помогите: 1,
  вместе: 0,
  всегда: 1,
  никогда: 2,
  больше: 0,
  меньше: 0,
};

/** Исключения чтения — небольшой список частых «не по правилам». */
const EXCEPTIONS: Array<[RegExp, string]> = [
  [/^что$/u, "што"],
  [/^чтобы$/u, "штобы"],
  [/^что-то$/u, "штото"],
  [/^конечно$/u, "канешно"],
  [/^скучно$/u, "скушно"],
  [/^сегодня$/u, "севодня"],
  [/^яичница$/u, "яишница"],
  [/^его$/u, "ево"],
  [/^него$/u, "нево"],
];

export const MAX_TEXT = 320;

/** Служебная нормализация: только кириллица, цифры раскрываем словами. */
const DIGITS = ["ноль", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];

function digitsToWords(text: string): string {
  return text.replace(/\d+/g, (m) => {
    if (m.length <= 4) {
      const words = Array.from(m).map((d) => DIGITS[Number(d)]);
      return ` ${words.join(" ")} `;
    }
    return " много ";
  });
}

function prepare(text: string): { words: string[] } {
  let s = text.slice(0, MAX_TEXT).toLowerCase();
  s = digitsToWords(s);
  // ё читаем как «о» с ударением — это уже учтено в карте гласных.
  s = s.replace(/\u0301/g, "+"); // знак ударения → «+» перед гласной
  const words = s
    .split(/[^а-яё+]+/u)
    .map((w) => w.trim())
    .filter(Boolean);
  return { words };
}

/** Ударная гласная слова: номер гласной (с нуля) и флаг «ударение задано вручную». */
function findStress(word: string): number {
  const vowels: number[] = [];
  for (let i = 0; i < word.length; i += 1) {
    if (VOWEL_LETTERS.includes(word[i]) || word[i] === "ё") vowels.push(i);
  }
  if (vowels.length === 0) return -1;
  // «+» перед гласной — ручное ударение.
  for (let i = 0; i < word.length; i += 1) {
    if (word[i] === "+") {
      const next = vowels.findIndex((v) => v > i);
      if (next >= 0) return next;
    }
  }
  const clean = word.replace(/\+/g, "");
  const byDict = STRESS[clean];
  if (byDict !== undefined && byDict < vowels.length) return byDict;
  if (vowels.length === 1) return 0;
  // Эвристика: слово на гласную — ударение на предпоследнюю, иначе на последнюю.
  const lastChar = clean[clean.length - 1];
  // Слова на -й и на согласную почти всегда с ударением в конце.
  if (lastChar === "й") return vowels.length - 1;
  if (lastChar === "ь") return Math.max(0, vowels.length - 2);
  if (VOWEL_LETTERS.includes(lastChar)) return Math.max(0, vowels.length - 2);
  return vowels.length - 1;
}

/** Простейшие орфоэпические замены на уровне слова. */
function spell(word: string): string {
  const clean = word.replace(/\+/g, "");
  for (const [re, to] of EXCEPTIONS) if (re.test(clean)) return to;
  let w = clean;
  if (w.length >= 4) {
    // «-ого / -его» в прилагательных и местоимениях: г → в.
    if (/[ое]го$/u.test(w)) w = `${w.slice(0, -2)}во`;
    // «-ться / -тся» → «ца».
    w = w.replace(/ться$/u, "ца").replace(/тся$/u, "ца");
  }
  return w;
}

type RawPhoneme = { sym: string; soft: boolean; vowel: boolean; letter: string };

/** Слово → фонемы до обработки ударения/редукции. */
function wordToRaw(word: string): RawPhoneme[] {
  const out: RawPhoneme[] = [];
  const w = word;
  for (let i = 0; i < w.length; i += 1) {
    const ch = w[i];
    if (ch === "+" || ch === "ь" || ch === "ъ") {
      // ь палатализует предыдущий согласный (ставим позже), ъ — разделитель.
      if (ch === "ь" && out.length) {
        const prev = out[out.length - 1];
        if (!prev.vowel && !ALWAYS_HARD.has(prev.sym)) prev.soft = true;
      }
      continue;
    }
    if (VOWEL_LETTERS.includes(ch)) {
      const softVowel = "еёиюя".includes(ch);
      const prev = out[out.length - 1];
      const prevIsVowel = Boolean(prev?.vowel);
      const prevIsSign = i > 0 && (w[i - 1] === "ь" || w[i - 1] === "ъ");
      // Йотация: начало слова, после гласной или после разделительного знака.
      if (!prev || prevIsVowel || prevIsSign) {
        out.push({ sym: "J", soft: false, vowel: false, letter: "й" });
      } else if (softVowel && prev && !prev.vowel && !ALWAYS_HARD.has(prev.sym)) {
        prev.soft = true;
      }
      out.push({ sym: VOWEL_MAP[ch] ?? "A", soft: false, vowel: true, letter: ch });
      continue;
    }
    if (ch === "й") {
      out.push({ sym: "J", soft: false, vowel: false, letter: ch });
      continue;
    }
    const cons = HARD_CONS[ch];
    if (!cons) continue;
    const next = w[i + 1] ?? "";
    let soft = false;
    if (next && "ьеёиюя".includes(next)) soft = true;
    if (ALWAYS_SOFT.has(cons)) soft = true;
    if (ALWAYS_HARD.has(cons)) soft = false;
    out.push({ sym: cons, soft, vowel: false, letter: ch });
  }
  return out;
}

/** Регрессивная ассимиляция по звонкости + оглушение в конце слова. */
function assimilate(ph: RawPhoneme[]): RawPhoneme[] {
  const out = ph.map((p) => ({ ...p }));
  for (let i = out.length - 2; i >= 0; i -= 1) {
    const cur = out[i];
    if (cur.vowel) continue;
    // Ищем следующий согласный, пропуская гласные (они рвут кластер).
    const next = out[i + 1];
    if (!next || next.vowel) continue;
    const a = cur.sym;
    const b = next.sym;
    if (!PAIRS[a] || !PAIRS[b]) continue;
    if (VOICED.has(b) && DEAF.has(a)) cur.sym = PAIRS[a];
    else if (DEAF.has(b) && VOICED.has(a)) cur.sym = PAIRS[a];
  }
  const last = out[out.length - 1];
  if (last && !last.vowel && DEAF.has(PAIRS[last.sym])) last.sym = PAIRS[last.sym];
  return out;
}

/** Слово → фонемы с ударением и редукцией. */
export function phonemizeWord(word: string): Phoneme[] {
  const stressIdx = findStress(word);
  const spelled = spell(word);
  const raw = assimilate(wordToRaw(spelled));
  const vowelPositions = raw.map((p, i) => (p.vowel ? i : -1)).filter((i) => i >= 0);
  const stressedVowel = stressIdx >= 0 ? vowelPositions[stressIdx] : -1;

  const out: Phoneme[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const p = raw[i];
    if (p.vowel) {
      const vIdx = vowelPositions.indexOf(i);
      const reduce: 0 | 1 | 2 = i === stressedVowel ? 0 : vIdx === 0 || vIdx === stressIdx - 1 ? 1 : 2;
      let sym = p.sym;
      if (reduce > 0) {
        // Редукция: о→а (аканье), е/э→и (иканье); а, у, ы сохраняют тембр,
        // но звучат короче и тише — это делает reduce в синтезаторе.
        if (sym === "O") sym = "A";
        else if (sym === "E") sym = "I";
      }
      const base = BASE_DUR[sym] ?? 120;
      out.push({
        sym,
        vowel: true,
        reduce,
        stress: reduce === 0,
        dur: base * (reduce === 0 ? 1.36 : reduce === 1 ? 0.92 : 0.68),
        wordStart: vIdx === 0,
      });
      continue;
    }
    const base = BASE_DUR[p.sym] ?? 70;
    out.push({ sym: p.sym, soft: p.soft, reduce: 0, dur: base * (p.soft ? 1.08 : 1) });
  }
  // Удлинение последнего слога слова — так речь не «обрубается».
  const tail = out[out.length - 1];
  if (tail) tail.dur *= 1.12;
  return out;
}

const PAUSE_COMMA = 170;
const PAUSE_SENTENCE = 300;

/**
 * Текст → фонемы. Пунктуация даёт паузы, слова — фонемы, между словами
 * короткая пауза 45 мс (иначе слова слипаются в одно).
 */
export function textToPhonemes(text: string): Phoneme[] {
  const out: Phoneme[] = [];
  const raw = String(text ?? "").slice(0, MAX_TEXT);
  // Режем на куски вместе с пунктуацией, чтобы понимать паузы.
  const parts = raw.split(/([.!?…,;:—\n]+)/u);
  for (let i = 0; i < parts.length; i += 1) {
    const chunk = parts[i];
    const isPunct = /^[.!?…,;:—\n]+$/u.test(chunk);
    if (isPunct) {
      const sentence = /[.!?…]/u.test(chunk);
      out.push({ sym: "_", dur: sentence ? PAUSE_SENTENCE : PAUSE_COMMA, pause: true, reduce: 0 });
      continue;
    }
    const { words } = prepare(chunk);
    for (let w = 0; w < words.length; w += 1) {
      const ph = phonemizeWord(words[w]);
      if (ph.length === 0) continue;
      if (out.length && !out[out.length - 1].pause) {
        out.push({ sym: "_", dur: 45, pause: true, reduce: 0 });
      }
      out.push(...ph);
    }
  }
  return out;
}

/** Без знаков, лишних пробелов — ключ для кэша и проверок. */
export function normalizeText(text: string): string {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[^а-яё0-9]+/gu, " ")
    .trim()
    .slice(0, MAX_TEXT);
}
