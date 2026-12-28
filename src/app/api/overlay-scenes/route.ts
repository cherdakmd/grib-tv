import { getSession } from "@/lib/auth";
import { normalizeOverlayConfig } from "@/lib/overlay";
import { activateScene, deleteScene, getActiveScene, listScenes, renameScene, saveScene } from "@/lib/overlay-scene";
import { apiError, isUuid, json, readBody, str } from "@/lib/server";

export const dynamic = "force-dynamic";

// ===========================================================================
// /api/overlay-scenes — сцены оверлея.
//
//   GET                      → { scenes, active: { id, name, config } }
//   POST   { id?, name, config } → сохранить сцену (без id — новая и активная)
//   PATCH  { id, active?, name? } → переключить активную / переименовать
//   DELETE ?id=<uuid>        → удалить (последнюю нельзя)
//
// Чтение открыто: редактор и превью живут в том же приложении, а секретов здесь
// нет. Всё, что пишет, требует сессии.
// ===========================================================================

export async function GET() {
  const active = await getActiveScene();
  return json({
    scenes: await listScenes(),
    active: { id: active.id, name: active.name, config: active.config },
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы сохранять сцены оверлея.");

  const body = await readBody(req);
  const idRaw = body.id === null || body.id === undefined || body.id === "" ? null : str(body.id);
  if (idRaw && !isUuid(idRaw)) return apiError(404, "Сцена не найдена.");

  const config = normalizeOverlayConfig(body.config);
  try {
    const scene = await saveScene({ id: idRaw, name: str(body.name, "Основная сцена"), config });
    return json({ scene, scenes: await listScenes() });
  } catch (error) {
    return apiError(500, error instanceof Error ? error.message : "Не удалось сохранить сцену.");
  }
}

export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы менять сцены оверлея.");

  const body = await readBody(req);
  const id = str(body.id);
  if (!id) return apiError(400, "Не указан id сцены.");
  if (!isUuid(id)) return apiError(404, "Сцена не найдена.");

  if (body.active === true && !(await activateScene(id))) return apiError(404, "Сцена не найдена.");
  if (typeof body.name === "string" && !(await renameScene(id, body.name))) return apiError(404, "Сцена не найдена.");

  const active = await getActiveScene();
  return json({ scenes: await listScenes(), active: { id: active.id, name: active.name, config: active.config } });
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return apiError(401, "Войдите, чтобы удалять сцены оверлея.");

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return apiError(400, "Не указан id сцены.");
  if (!isUuid(id)) return apiError(404, "Сцена не найдена.");

  const result = await deleteScene(id);
  if (!result.ok) return apiError(400, result.reason ?? "Не удалось удалить сцену.");

  const active = await getActiveScene();
  return json({ scenes: await listScenes(), active: { id: active.id, name: active.name, config: active.config } });
}
