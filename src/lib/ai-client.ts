// ===========================================================================
// ai-client.ts — браузерная сторона ИИ-реплик.
//
// Клиент не знает ни ключа, ни адреса модели: он просто просит у своего же
// сервера одну фразу (/api/ai/line) и всегда получает текст — либо от модели,
// либо заготовку, которую прислал сам. Поэтому в пульте и оверлее нет ветки
// «а если модель не ответит»: тишины не будет ни при каком раскладе.
// ===========================================================================

export type AiLineRequest = {
  kind: "event" | "chatter";
  /** id события из журнала: по нему пульт и оверлей говорят одну и ту же фразу. */
  eventId?: string;
  code?: string;
  label?: string;
  name?: string;
  amount?: number;
  money?: string;
  mood?: string;
  stage?: string;
  illnesses?: string[];
  recent?: string[];
  /** Что сказать, если модель промолчит: обычная заготовка. */
  fallback: string;
};

export type AiLineResult = {
  text: string;
  source: "ai" | "fallback";
  /** Причина, по которой сказали заготовку (для логов и подсказок). */
  error?: string;
};

const recent: string[] = [];

/** Последние фразы гриба — чтобы модель не повторялась. */
export function rememberAiLine(text: string): void {
  const line = text.trim();
  if (!line) return;
  recent.unshift(line);
  if (recent.length > 6) recent.length = 6;
}

/**
 * Одна фраза от модели. Не ждём дольше `timeoutMs`: в эфире двухсекундная
 * задержка уже заметна, поэтому по таймауту говорим заготовку.
 */
export async function requestAiLine(request: AiLineRequest, timeoutMs = 6000): Promise<AiLineResult> {
  const fallback = request.fallback?.trim() || "";
  try {
    const res = await fetch("/api/ai/line", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ ...request, recent }),
    });
    const body = (await res.json().catch(() => ({}))) as { text?: unknown; source?: unknown; error?: unknown };
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!res.ok) return { text: fallback, source: "fallback", error: typeof body.error === "string" ? body.error : `HTTP ${res.status}` };
    if (!text) return { text: fallback, source: "fallback", error: "Пустой ответ модели." };
    if (body.source === "ai") rememberAiLine(text);
    return { text, source: body.source === "ai" ? "ai" : "fallback", error: typeof body.error === "string" ? body.error : undefined };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { text: fallback, source: "fallback", error: reason };
  }
}
