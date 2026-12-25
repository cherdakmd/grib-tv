import { desc } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { normalizeLook, stageForGrowth, TEA_TYPES } from "@/lib/game";
import { apiError, intClamp, json, readBody, str, toMushroomDTO } from "@/lib/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db.select().from(mushrooms).orderBy(desc(mushrooms.isActive), desc(mushrooms.createdAt));
  return json({ mushrooms: rows.map(toMushroomDTO) });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы создать гриба.");

  const body = await readBody(req);
  const name = str(body.name).trim();
  if (name.length < 2) return apiError(400, "Имя гриба должно быть не короче 2 символов.");

  const teaType = str(body.teaType, "black");
  const growth = intClamp(body.growth, 0, 100, 35);
  const isActive = Boolean(body.isActive);
  const liquidColor = str(body.liquidColor, TEA_TYPES[teaType]?.liquid ?? "#c07a2c");
  const look = normalizeLook({
    tagline: str(body.tagline),
    jarShape: str(body.jarShape),
    scobyTone: str(body.scobyTone),
    eyeStyle: str(body.eyeStyle),
    accessory: str(body.accessory),
    pattern: str(body.pattern),
    fizz: Number(body.fizz ?? 5),
  });

  if (isActive) await db.update(mushrooms).set({ isActive: false });

  const [created] = await db
    .insert(mushrooms)
    .values({
      ownerId: session.id,
      name: name.slice(0, 60),
      teaType: TEA_TYPES[teaType] ? teaType : "black",
      liquidColor: /^#[0-9a-fA-F]{6}$/.test(liquidColor) ? liquidColor : (TEA_TYPES[teaType]?.liquid ?? "#c07a2c"),
      volumeMl: intClamp(body.volumeMl, 100, 5000, 1200),
      sugarGrams: intClamp(body.sugarGrams, 0, 500, 90),
      ageDays: intClamp(body.ageDays, 0, 3650, 10),
      health: intClamp(body.health, 0, 100, 82),
      growth,
      happiness: intClamp(body.happiness, 0, 100, 70),
      fermentation: intClamp(body.fermentation, 0, 100, 45),
      stage: stageForGrowth(growth),
      isActive,
      isPublic: body.isPublic === undefined ? true : Boolean(body.isPublic),
      tagline: look.tagline,
      jarShape: look.jarShape,
      scobyTone: look.scobyTone,
      eyeStyle: look.eyeStyle,
      accessory: look.accessory,
      pattern: look.pattern,
      fizz: look.fizz,
      notes: body.notes ? str(body.notes).slice(0, 500) : null,
    })
    .returning();

  if (!created) return apiError(500, "Не удалось создать гриба.");
  return json({ mushroom: toMushroomDTO(created) }, { status: 201 });
}
