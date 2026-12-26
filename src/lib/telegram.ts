import { eq } from "drizzle-orm";
import { db } from "@/db";
import { integrationTokens } from "@/db/schema";

// ===========================================================================
// Telegram-уведомления.
//
// Владелец банки хочет знать, когда гриб вылупился, дорос до новой стадии или
// заболел — но не сидеть в дашборде. Бот в Telegram решает это без внешних
// сервисов и без OAuth: токен от @BotFather + chat id.
//
// Настройки лежат в `integration_tokens` (provider = "telegram"), токен — как
// access_token: локальная база, наружу отдаётся только маска. Ошибки отправки
// складываются в meta.lastError, чтобы интерфейс не врал «отправлено».
// ===========================================================================

const PROVIDER = "telegram";
const TIMEOUT_MS = 8000;

export type TelegramMeta = {
  chatId: string;
  enabled: boolean;
  onStage: boolean;
  onHatch: boolean;
  onIllness: boolean;
  lastSentAt: string | null;
  lastError: string | null;
};

export type TelegramKind = "stage" | "hatch" | "illness";

export type TelegramStatus = {
  configured: boolean;
  enabled: boolean;
  chatId: string;
  tokenMask: string;
  onStage: boolean;
  onHatch: boolean;
  onIllness: boolean;
  lastSentAt: string | null;
  lastError: string | null;
};

const DEFAULTS: TelegramMeta = {
  chatId: "",
  enabled: false,
  onStage: true,
  onHatch: true,
  onIllness: true,
  lastSentAt: null,
  lastError: null,
};

function maskToken(token: string): string {
  if (!token) return "";
  if (token.length <= 8) return "•".repeat(token.length);
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

function readMeta(raw: unknown): TelegramMeta {
  const meta = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, fb: string) => (typeof v === "string" ? v : fb);
  const bool = (v: unknown, fb: boolean) => (typeof v === "boolean" ? v : fb);
  return {
    chatId: str(meta.chatId, DEFAULTS.chatId),
    enabled: bool(meta.enabled, DEFAULTS.enabled),
    onStage: bool(meta.onStage, DEFAULTS.onStage),
    onHatch: bool(meta.onHatch, DEFAULTS.onHatch),
    onIllness: bool(meta.onIllness, DEFAULTS.onIllness),
    lastSentAt: typeof meta.lastSentAt === "string" ? meta.lastSentAt : null,
    lastError: typeof meta.lastError === "string" ? meta.lastError : null,
  };
}

async function readRow() {
  try {
    return (await db.query.integrationTokens.findFirst({ where: eq(integrationTokens.provider, PROVIDER) })) ?? null;
  } catch {
    return null;
  }
}

export async function telegramStatus(): Promise<TelegramStatus> {
  const row = await readRow();
  const meta = readMeta(row?.meta);
  return {
    configured: Boolean(row?.accessToken && meta.chatId),
    enabled: Boolean(row?.accessToken && meta.chatId && meta.enabled),
    chatId: meta.chatId,
    tokenMask: maskToken(row?.accessToken ?? ""),
    onStage: meta.onStage,
    onHatch: meta.onHatch,
    onIllness: meta.onIllness,
    lastSentAt: meta.lastSentAt,
    lastError: meta.lastError,
  };
}

/** Сохраняет настройки. Пустой токен — «оставить прежний». */
export async function saveTelegramConfig(input: {
  token?: string;
  chatId?: string;
  enabled?: boolean;
  onStage?: boolean;
  onHatch?: boolean;
  onIllness?: boolean;
}): Promise<TelegramStatus> {
  const row = await readRow();
  const prevMeta = readMeta(row?.meta);
  const token = (input.token ?? "").trim() || row?.accessToken || "";
  const meta: TelegramMeta = {
    ...prevMeta,
    chatId: (input.chatId ?? prevMeta.chatId).trim(),
    enabled: input.enabled ?? prevMeta.enabled,
    onStage: input.onStage ?? prevMeta.onStage,
    onHatch: input.onHatch ?? prevMeta.onHatch,
    onIllness: input.onIllness ?? prevMeta.onIllness,
    lastError: null,
  };

  if (row) {
    await db
      .update(integrationTokens)
      .set({ accessToken: token, meta: meta as never, updatedAt: new Date() })
      .where(eq(integrationTokens.id, row.id));
  } else {
    await db.insert(integrationTokens).values({ provider: PROVIDER, accessToken: token, meta: meta as never });
  }
  return telegramStatus();
}

export async function clearTelegramConfig(): Promise<void> {
  await db.delete(integrationTokens).where(eq(integrationTokens.provider, PROVIDER));
}

async function rememberSend(result: { ok: boolean; error?: string }): Promise<void> {
  const row = await readRow();
  if (!row) return;
  const meta = readMeta(row.meta);
  const next: TelegramMeta = {
    ...meta,
    lastSentAt: result.ok ? new Date().toISOString() : meta.lastSentAt,
    lastError: result.ok ? null : (result.error ?? "не удалось отправить"),
  };
  try {
    await db
      .update(integrationTokens)
      .set({ meta: next as never, updatedAt: new Date() })
      .where(eq(integrationTokens.id, row.id));
  } catch {
    /* журнал отправки не должен ломать тик */
  }
}

/** Низкоуровневая отправка сообщения. Никогда не бросает исключение. */
export async function sendTelegramMessage(text: string): Promise<{ ok: boolean; error?: string }> {
  const row = await readRow();
  const meta = readMeta(row?.meta);
  const token = row?.accessToken ?? "";
  if (!token || !meta.chatId) return { ok: false, error: "Бот не настроен: нет токена или chat id." };

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: meta.chatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
    if (!res.ok || !data?.ok) {
      const error = data?.description ?? `Telegram ответил HTTP ${res.status}`;
      await rememberSend({ ok: false, error });
      return { ok: false, error };
    }
    await rememberSend({ ok: true });
    return { ok: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : "";
    const offline = /fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|network/i.test(raw);
    const error =
      err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")
        ? "Telegram не ответил за 8 секунд — проверьте интернет."
        : offline
          ? "Не удалось связаться с api.telegram.org: проверьте интернет или доступ к Telegram."
          : raw || "Не удалось отправить сообщение.";
    await rememberSend({ ok: false, error });
    return { ok: false, error };
  }
}

/**
 * Уведомление о важном событии. Тихо выходит, если бот выключен или этот тип
 * событий отключён; ошибки не пробрасываются — тик игры не должен страдать.
 */
export async function notifyTelegram(kind: TelegramKind, text: string): Promise<void> {
  try {
    const status = await telegramStatus();
    if (!status.enabled) return;
    const allowed =
      (kind === "stage" && status.onStage) ||
      (kind === "hatch" && status.onHatch) ||
      (kind === "illness" && status.onIllness);
    if (!allowed) return;
    await sendTelegramMessage(text);
  } catch {
    /* уведомления не должны ломать игру */
  }
}
