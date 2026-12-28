/**
 * voice/guard.ts — защита синтеза речи от перегрузки.
 *
 * Piper считает моделью на CPU: один запрос на 2 секунды фразы занимает ядро
 * на доли секунды, но двадцать одновременных запросов положат эфир — сервер
 * начнёт отставать, а OBS получит обрывки. Синтез доступен без входа в аккаунт
 * (так его использует оверлей в OBS), поэтому держим простые рамки:
 *   • не больше N одновременных синтезов — остальные получают 429 с Retry-After;
 *   • не больше M запросов в минуту с одного адреса;
 *   • очередь короткая: лучше честно сказать «занято», чем копить задержку.
 */

const MAX_CONCURRENT = 2;
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 90;

let active = 0;
const hits = new Map<string, number[]>();

export type TtsGuard =
  | { ok: true; release: () => void }
  | { ok: false; status: 429; error: string; retryAfter: number };

function clientKey(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

/** Занять слот синтеза. Вызывать `release()` после ответа. */
export function takeTtsSlot(req: Request): TtsGuard {
  const key = clientKey(req);
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);

  if (recent.length >= MAX_PER_WINDOW) {
    const oldest = recent[0] ?? now;
    hits.set(key, recent);
    return {
      ok: false,
      status: 429,
      error: `Голос получает больше ${MAX_PER_WINDOW} запросов в минуту. Подождите немного — заодно отдохнут уши зрителей.`,
      retryAfter: Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)),
    };
  }

  if (active >= MAX_CONCURRENT) {
    hits.set(key, recent);
    return {
      ok: false,
      status: 429,
      error: "Голос занят другой фразой. Попробуйте через секунду — длинные реплики Piper считает по очереди.",
      retryAfter: 1,
    };
  }

  active += 1;
  hits.set(key, [...recent, now]);

  // Чистим старые адреса, чтобы карта не росла бесконечно.
  if (hits.size > 500) {
    for (const [k, v] of hits) {
      if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
    }
  }

  let released = false;
  return {
    ok: true,
    release: () => {
      if (released) return;
      released = true;
      active = Math.max(0, active - 1);
    },
  };
}

/** Только для проверок: сколько синтезов идёт прямо сейчас. */
export function ttsStats(): { active: number; clients: number; maxConcurrent: number } {
  return { active, clients: hits.size, maxConcurrent: MAX_CONCURRENT };
}
