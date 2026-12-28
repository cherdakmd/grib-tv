import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { memoryBoard } from "@/lib/memory";
import { apiError, isUuid, json } from "@/lib/server";

export const dynamic = "force-dynamic";

// GET /api/memory?mushroomId=… — кого питомец любит, а кого помнит по-плохому.
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы посмотреть память питомца.");

  const url = new URL(req.url);
  const id = url.searchParams.get("mushroomId");
  if (id && !isUuid(id)) return apiError(404, "Гриб не найден.");
  const mushroom = id
    ? await db.query.mushrooms.findFirst({ where: eq(mushrooms.id, id) })
    : await db.query.mushrooms.findFirst({ where: eq(mushrooms.isActive, true) });
  if (!mushroom) return apiError(404, "Гриб не найден.");

  const board = await memoryBoard(mushroom.id);
  return json({ mushroomId: mushroom.id, name: mushroom.name, ...board });
}
