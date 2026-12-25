import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { effects } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { apiError, intClamp, json, readBody, str, toEffectDTO } from "@/lib/server";

export const dynamic = "force-dynamic";

export function sanitizeDeltas(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (raw && typeof raw === "object") {
    for (const key of ["health", "happiness", "fermentation", "growth", "sugarGrams", "volumeMl", "toxicity"]) {
      const v = Number((raw as Record<string, unknown>)[key]);
      if (Number.isFinite(v)) out[key] = Math.round(v);
    }
  }
  return out;
}

export async function GET() {
  const rows = await db.select().from(effects).orderBy(asc(effects.sortOrder), asc(effects.code));
  return json({ effects: rows.map(toEffectDTO) });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы создать эффект.");

  const body = await readBody(req);
  const code = str(body.code).trim().toLowerCase();
  const label = str(body.label).trim();

  if (!/^[a-z0-9_]{3,40}$/.test(code)) return apiError(400, "Код: 3–40 символов латиницы, цифр или underscore.");
  if (label.length < 2) return apiError(400, "Название эффекта должно быть не короче 2 символов.");

  const existing = await db.query.effects.findFirst({ where: eq(effects.code, code) });
  if (existing) return apiError(409, "Эффект с таким кодом уже существует.");

  const [created] = await db
    .insert(effects)
    .values({
      code,
      label: label.slice(0, 60),
      description: str(body.description).slice(0, 220),
      icon: str(body.icon, "Sparkles"),
      source: str(body.source, "free") === "donation" ? "donation" : "free",
      minAmount: intClamp(body.minAmount, 0, 10_000_000, 0),
      cooldownSeconds: intClamp(body.cooldownSeconds, 0, 3600, 3),
      globalCooldownSeconds: intClamp(body.globalCooldownSeconds, 0, 3600, 0),
      sortOrder: intClamp(body.sortOrder, 0, 10000, 100),
      deltas: sanitizeDeltas(body.deltas),
      special: body.special ? str(body.special).slice(0, 24) : null,
      enabled: body.enabled === undefined ? true : Boolean(body.enabled),
    })
    .returning();

  if (!created) return apiError(500, "Не удалось создать эффект.");
  return json({ effect: toEffectDTO(created) }, { status: 201 });
}
