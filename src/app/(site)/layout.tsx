import type { ReactNode } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { getSession } from "@/lib/auth";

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
      <main className="relative z-[2] min-h-[55vh]">{children}</main>
      <SiteFooter />
    </>
  );
}
