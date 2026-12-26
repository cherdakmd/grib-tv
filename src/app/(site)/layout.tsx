import type { ReactNode } from "react";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { getSession } from "@/lib/auth";
import { getSettingsRow, toSettingsDTO } from "@/lib/server";
import { DEFAULT_SOUND } from "@/lib/sound";

// Layout for the streamer's control room (regular pages with chrome).
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  // Звук в шапке: настройки из базы, но без базы страницы не должны падать.
  let sound = DEFAULT_SOUND;
  try {
    sound = toSettingsDTO(await getSettingsRow()).sound;
  } catch {
    /* дефолты звука */
  }

  return (
    <>
      <SiteHeader
        session={
          session
            ? { id: session.id, username: session.username, displayName: session.displayName, role: session.role }
            : null
        }
        sound={sound}
      />
      <main className="min-h-[55vh]">{children}</main>
      <SiteFooter />
    </>
  );
}
