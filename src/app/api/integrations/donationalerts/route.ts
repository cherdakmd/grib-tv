import { json } from "@/lib/server";
import { daStatus } from "@/lib/donationalerts";
import { requestOrigin } from "@/lib/integrations/apps";
import { donationPollerState, ensureDonationPoller } from "@/lib/donation-poller";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  ensureDonationPoller();
  const status = await daStatus(requestOrigin(req));
  return json({ donationalerts: status, autoSync: donationPollerState() });
}
