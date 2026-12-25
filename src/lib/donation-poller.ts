import { syncDonationAlerts } from "./donationalerts";

// ===========================================================================
// donation-poller.ts — донаты приходят сами, без кнопки «Синхронизировать».
//
// DonationAlerts не умеет стучаться вебхуком в десктопное приложение на
// localhost, поэтому единственный рабочий путь для локального ПК — опрос API.
// Раньше его приходилось нажимать руками (легко забыть в середине эфира).
// Теперь тикер живёт в процессе сервера: раз в 30 секунд он забирает новые
// алерты, а повторная вставка невозможна — дедупликация по `da-<id>`.
//
// Тикер создаётся лениво, при первом запросе страницы или бандла: сборка
// (next build) не поднимает ни таймеров, ни обращений в сеть.
// ===========================================================================

const INTERVAL_MS = 30_000;
const GLOBAL_KEY = "__gribDonationPoller";

export type DonationPollerState = {
  /** Тикер запущен в этом процессе. */
  enabled: boolean;
  /** Начало последнего успешного опроса. */
  lastRun: string | null;
  /** Сколько донатов применил последний успешный опрос. */
  lastApplied: number;
  /** Последняя ошибка (не «не подключён»): сеть, токен, лимиты. */
  lastError: string | null;
};

type Store = {
  timer: ReturnType<typeof setInterval> | null;
  running: boolean;
  state: DonationPollerState;
};

function fallbackState(): DonationPollerState {
  return { enabled: false, lastRun: null, lastApplied: 0, lastError: null };
}

function freshState(): DonationPollerState {
  return { enabled: true, lastRun: null, lastApplied: 0, lastError: null };
}

function store(): Store | null {
  if (typeof window !== "undefined") return null;
  if (process.env.NEXT_PHASE === "phase-production-build") return null;
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Store };
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = { timer: null, running: false, state: fallbackState() };
  }
  return g[GLOBAL_KEY] ?? null;
}

async function tick(s: Store): Promise<void> {
  if (s.running) return;
  s.running = true;
  try {
    const result = await syncDonationAlerts();
    if (result.ok) {
      s.state.lastRun = new Date().toISOString();
      s.state.lastApplied = result.applied;
      s.state.lastError = null;
    } else if (!/не подключ/i.test(result.error ?? "")) {
      s.state.lastError = result.error ?? "Не удалось получить донаты";
    } else {
      // Нет токена — это нормальное состояние, шума в интерфейсе не нужно.
      s.state.lastError = null;
    }
  } catch (err) {
    s.state.lastError = err instanceof Error ? err.message : "Ошибка опроса донатов";
  } finally {
    s.running = false;
  }
}

/** Запускает фоновый опрос донатов один раз на процесс. */
export function ensureDonationPoller(): void {
  const s = store();
  if (!s || s.timer) return;
  s.state = freshState();
  s.timer = setInterval(() => void tick(s), INTERVAL_MS);
  // Таймер не должен держать процесс живым при остановке сервера.
  (s.timer as unknown as { unref?: () => void }).unref?.();
  // Первый опрос сразу: донаты, пришедшие пока приложение было закрыто, тоже.
  void tick(s);
}

/** Состояние тикера для карточек интерфейса. */
export function donationPollerState(): DonationPollerState {
  const s = store();
  return s ? s.state : fallbackState();
}

export const DONATION_POLL_INTERVAL_MS = INTERVAL_MS;
