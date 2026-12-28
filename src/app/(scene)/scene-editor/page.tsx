import type { Metadata } from "next";
import { getSession } from "@/lib/auth";
import OverlayStudio from "@/components/OverlayStudio";

export const metadata: Metadata = {
  title: "Редактор сцены",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

// Полноформатный редактор сцены: то же, что вкладка «Сцены» в студии, но на всё
// окно. Сюда приходят кнопкой «В отдельном окне» из /overlay-studio.
export default async function SceneEditorPage() {
  const session = await getSession();
  return <OverlayStudio authed={Boolean(session)} variant="window" />;
}
