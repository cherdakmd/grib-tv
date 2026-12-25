import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { normalizeOrigin } from "@/lib/integrations/apps";
import { getSetupSnapshot } from "@/lib/setup";
import SetupWizard from "@/components/SetupWizard";

export const metadata: Metadata = { title: "Мастер настройки" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const session = await getSession();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  const base = normalizeOrigin(`${proto}://${host}`);

  const snapshot = await getSetupSnapshot(session, base);
  return <SetupWizard initial={snapshot} base={base} />;
}
