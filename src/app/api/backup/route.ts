import { getSession } from "@/lib/auth";
import { apiError, json, readBody, str } from "@/lib/server";
import { createBackup, restoreBackup } from "@/lib/backup";

export const dynamic = "force-dynamic";

// GET /api/backup — скачать JSON-копию локальной базы (без секретов).
export async function GET() {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы скачать резервную копию.");

  const payload = await createBackup();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="grib-tv-backup-${stamp}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

// POST /api/backup { confirm: "ВОССТАНОВИТЬ", data } — полная замена данных.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите в аккаунт, чтобы восстановить базу.");

  const body = await readBody(req);
  if (str(body.confirm).trim().toUpperCase() !== "ВОССТАНОВИТЬ") {
    return apiError(400, "Подтвердите восстановление: введите слово ВОССТАНОВИТЬ.");
  }
  if (!body.data || typeof body.data !== "object") {
    return apiError(400, "Не передан файл резервной копии.");
  }

  const result = await restoreBackup(body.data);
  if (!result.ok) return apiError(400, result.error ?? "Не удалось восстановить базу.");
  return json(result);
}
