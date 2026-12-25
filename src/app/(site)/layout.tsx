import type { ReactNode } from "react";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import { getSession } from "@/lib/auth";

// Layout for the streamer's control room (regular pages with chrome).
export default async function SiteLayout({ children }: { children: ReactNode }) {
  const session = await getSession();

  return (
    <>
      <SiteHeader
        session={
          session
            ? { id: session.id, username: session.username, displayName: session.displayName, role: session.role }
            : null
        }
      />
      <main className="min-h-[55vh]">{children}</main>
      <SiteFooter />
    </>
  );
}
