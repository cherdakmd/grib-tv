import { getSession } from "@/lib/auth";
import { apiError, json, readBody, str } from "@/lib/server";
import { clearTelegramConfig, saveTelegramConfig, sendTelegramMessage, telegramStatus } from "@/lib/telegram";

export const dynamic = "force-dynamic";

// ===========================================================================
// GET    /api/integrations/telegram — маскированный статус бота.
// PUT    /api/integrations/telegram — сохранить токен, chat id и переключатели.
// POST   /api/integrations/telegram — { action: "test" } → тестовое сообщение.
// DELETE /api/integrations/telegram — забыть настройки бота.
// ===========================================================================

export async function GET() {
  return json({ telegram: await telegramStatus() });
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы включить уведомления.");

  const body = await readBody(req);
  const token = str(body.token).trim();
  const chatId = body.chatId === undefined ? undefined : str(body.chatId).trim();

  if (token && !/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    return apiError(
      400,
      "Токен выглядит не так: он приходит от @BotFather и выглядит как 123456789:AA… (цифры, двоеточие, буквы).",
    );
  }
  if (chatId !== undefined && chatId && !/^-?\d{3,}$/.test(chatId) && !chatId.startsWith("@")) {
    return apiError(400, "chat id — это число (например -1001234567890) или @канал.");
  }

  const status = await saveTelegramConfig({
    token,
    chatId,
    enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    onStage: typeof body.onStage === "boolean" ? body.onStage : undefined,
    onHatch: typeof body.onHatch === "boolean" ? body.onHatch : undefined,
    onIllness: typeof body.onIllness === "boolean" ? body.onIllness : undefined,
  });
  return json({ ok: true, telegram: status });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы проверить бота.");

  const body = await readBody(req);
  if (str(body.action) !== "test") return apiError(400, 'Неизвестное действие. Ожидается action: "test".');

  const status = await telegramStatus();
  if (!status.configured) return apiError(400, "Сначала сохраните токен и chat id.");

  const result = await sendTelegramMessage(
    "🍄 Grib TV на связи. Это тестовое сообщение: бот настроен, уведомления о стадиях, вылуплении и болезнях придут сюда.",
  );
  const after = await telegramStatus();
  if (!result.ok) return json({ ok: false, error: result.error, telegram: after }, { status: 502 });
  return json({ ok: true, telegram: after });
}

export async function DELETE() {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы отключить уведомления.");
  await clearTelegramConfig();
  return json({ ok: true, telegram: await telegramStatus() });
}
