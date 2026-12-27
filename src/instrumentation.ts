// ===========================================================================
// instrumentation.ts — прогрев тяжёлых вещей на старте сервера.
//
// Голос: eSpeak-NG (WASM) тянет 24 МБ словарей, а модель Piper — 60 МБ с диска.
// Грузим всё сразу после старта, в фоне: первая реплика гриба не должна ждать
// полсекунды посреди эфира.
// ===========================================================================

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { warmup } = await import("@/lib/voice/engine");
    const { defaultVoiceId, warmupPiper } = await import("@/lib/voice/piper");
    // Не блокируем старт: ошибка прогрева не должна валить сервер.
    void warmup().catch(() => undefined);
    void defaultVoiceId()
      .then((id) => (id ? warmupPiper(id) : undefined))
      .catch(() => undefined);
  } catch {
    /* движок недоступен — /api/voice/tts отдаст ошибку и клиент уйдёт на системный голос */
  }
}
