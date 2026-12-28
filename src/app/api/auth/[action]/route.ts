import { or, eq } from "drizzle-orm";
import { db } from "@/db";
import { ensureSchema } from "@/db/bootstrap";
import { users } from "@/db/schema";
import { clearSessionCookie, hashPassword, publicUser, setSessionCookie, verifyPassword } from "@/lib/auth";
import { apiError, json, readBody, str } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  const body = await readBody(req);

  // Первый запуск на чистом компьютере: таблиц ещё нет, а вход — самое первое,
  // что делает человек (мастер настройки). Без этого ожидания запрос к users
  // падает с 500, и «первый вход» приходится повторять.
  await ensureSchema();

  if (action === "logout") {
    await clearSessionCookie();
    return json({ ok: true });
  }

  if (action === "register") {
    const username = str(body.username).trim();
    const email = str(body.email).trim().toLowerCase();
    const password = str(body.password);

    if (username.length < 3 || username.length > 24) return apiError(400, "Ник должен быть 3–24 символа.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiError(400, "Некорректный email.");
    if (password.length < 6) return apiError(400, "Пароль должен быть не короче 6 символов.");

    const existing = await db.query.users.findFirst({
      where: or(eq(users.email, email), eq(users.username, username)),
    });
    if (existing) return apiError(409, "Такой email или ник уже зарегистрирован.");

    const passwordHash = await hashPassword(password);
    const [created] = await db
      .insert(users)
      .values({ username, email, passwordHash, displayName: username, role: "streamer" })
      .returning();
    if (!created) return apiError(500, "Не удалось создать аккаунт.");

    const user = publicUser(created);
    await setSessionCookie(user);
    return json({ ok: true, user }, { status: 201 });
  }

  if (action === "login") {
    const account = str(body.account).trim();
    const password = str(body.password);
    if (!account || !password) return apiError(400, "Введи логин и пароль.");

    const userRow = await db.query.users.findFirst({
      where: or(eq(users.email, account.toLowerCase()), eq(users.username, account)),
    });
    if (!userRow) return apiError(401, "Пользователь не найден. Проверь логин или зарегистрируйся.");

    const valid = await verifyPassword(password, userRow.passwordHash);
    if (!valid) return apiError(401, "Неверный пароль. Для демо-входа используй demo / demo1234.");

    const user = publicUser(userRow);
    await setSessionCookie(user);
    return json({ ok: true, user });
  }

  return apiError(404, "Неизвестное auth-действие");
}
