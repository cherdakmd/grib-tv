import { JAR_CAPACITY_ML } from "@/lib/jar";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { mushrooms } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { HATCH_MINUTES, normalizeLook, TEA_TYPES } from "@/lib/game";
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
  // Новорождённый питомец начинает с нуля и растёт уже после вылупления.
  const growth = Math.min(intClamp(body.growth, 0, 100, 35), 1);
  const isActive = Boolean(body.isActive);
  const liquidColor = str(body.liquidColor, TEA_TYPES[teaType]?.liquid ?? "#c07a2c");
  const look = normalizeLook({
    tagline: str(body.tagline),
    art: str(body.art, "real"),
    jarShape: str(body.jarShape),
    scobyTone: str(body.scobyTone),
    eyeStyle: str(body.eyeStyle),
    accessory: str(body.accessory),
    pattern: str(body.pattern),
    hat: str(body.hat),
    clothes: str(body.clothes),
    jarSkin: str(body.jarSkin),
    replica: str(body.replica),
    fizz: Number(body.fizz ?? 5),
    neonAccent: str(body.neonAccent, "cyan"),
    neonScan: body.neonScan === undefined ? true : Boolean(body.neonScan),
    pixelPalette: str(body.pixelPalette, "modern"),
  });

  if (isActive) await db.update(mushrooms).set({ isActive: false });

  const [created] = await db
    .insert(mushrooms)
    .values({
      ownerId: session.id,
      name: name.slice(0, 60),
      teaType: TEA_TYPES[teaType] ? teaType : "black",
      liquidColor: /^#[0-9a-fA-F]{6}$/.test(liquidColor) ? liquidColor : (TEA_TYPES[teaType]?.liquid ?? "#c07a2c"),
      volumeMl: intClamp(body.volumeMl, 200, JAR_CAPACITY_ML, 1200),
      sugarGrams: intClamp(body.sugarGrams, 0, 500, 90),
      ageDays: 0,
      health: intClamp(body.health, 0, 100, 82),
      growth,
      happiness: intClamp(body.happiness, 0, 100, 70),
      fermentation: intClamp(body.fermentation, 0, 100, 45),
      // Новый питомец рождается спорой и вылупляется через заботу.
      stage: "spore",
      hatchAt: new Date(Date.now() + HATCH_MINUTES * 60_000),
      isActive,
      isPublic: body.isPublic === undefined ? true : Boolean(body.isPublic),
      tagline: look.tagline,
      jarShape: look.jarShape,
      scobyTone: look.scobyTone,
      eyeStyle: look.eyeStyle,
      accessory: look.accessory,
      pattern: look.pattern,
      hat: look.hat,
      clothes: look.clothes,
      jarSkin: look.jarSkin,
      replica: look.replica,
      fizz: look.fizz,
      art: look.art,
      neonAccent: look.neonAccent,
      neonScan: look.neonScan,
      pixelPalette: look.pixelPalette,
      notes: body.notes ? str(body.notes).slice(0, 500) : null,
    })
    .returning();

  if (!created) return apiError(500, "Не удалось создать гриба.");
  return json({ mushroom: toMushroomDTO(created) }, { status: 201 });
}
