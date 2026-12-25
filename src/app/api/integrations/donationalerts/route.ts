import { json } from "@/lib/server";
import { daStatus } from "@/lib/donationalerts";
import { requestOrigin } from "@/lib/integrations/apps";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const status = await daStatus(requestOrigin(req));
  return json({ donationalerts: status });
}
