import { pollRewardRedemptions } from "./twitch-rewards";

// ===========================================================================
// reward-poller.ts — баллы канала работают без кнопки «Опросить».
//
// Награды за баллы канала живут в Helix: зритель жмёт «Использовать» в Twitch,
// а приложение должно спросить `/channel_points/custom_rewards/redemptions`.
// Раньше это происходило только по клику в карточке на /integrations — на
// стриме про это забывают, и гриб «не реагирует на баллы».
//
// Теперь тикер раз в 10 секунд снимает очередь UNFULFILLED и превращает её в
// эффекты (дедупликация: external id = twitch-redemption:<id>).
// ===========================================================================

const INTERVAL_MS = 10_000;
const GLOBAL_KEY = "__gribRewardPoller";

export type RewardPollerState = {
  enabled: boolean;
  lastRun: string | null;
  lastProcessed: number;
  lastError: string | null;
};

type Store = {
  timer: ReturnType<typeof setInterval> | null;
  running: boolean;
  state: RewardPollerState;
};

function blank(enabled: boolean): RewardPollerState {
  return { enabled, lastRun: null, lastProcessed: 0, lastError: null };
}

function store(): Store | null {
  if (typeof window !== "undefined") return null;
  if (process.env.NEXT_PHASE === "phase-production-build") return null;
  const g = globalThis as typeof globalThis & { [GLOBAL_KEY]?: Store };
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = { timer: null, running: false, state: blank(false) };
  return g[GLOBAL_KEY] ?? null;
}

async function tick(s: Store): Promise<void> {
  if (s.running) return;
  s.running = true;
  try {
    const result = await pollRewardRedemptions();
    if (result.ok) {
      s.state.lastRun = new Date().toISOString();
      s.state.lastProcessed = result.processed;
      s.state.lastError = null;
    } else if (!/не подключ|нет права|client id/i.test(result.error ?? "")) {
      s.state.lastError = result.error ?? "Не удалось опросить награды";
    } else {
      s.state.lastError = null;
    }
  } catch (err) {
    s.state.lastError = err instanceof Error ? err.message : "Ошибка опроса наград";
  } finally {
    s.running = false;
  }
}

/** Запускает фоновый опрос наград за баллы один раз на процесс. */
export function ensureRewardPoller(): void {
  const s = store();
  if (!s || s.timer) return;
  s.state = blank(true);
  s.timer = setInterval(() => void tick(s), INTERVAL_MS);
  (s.timer as unknown as { unref?: () => void }).unref?.();
  void tick(s);
}

export function rewardPollerState(): RewardPollerState {
  const s = store();
  return s ? s.state : blank(false);
}

export const REWARD_POLL_INTERVAL_MS = INTERVAL_MS;
