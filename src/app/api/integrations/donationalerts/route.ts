import { json } from "@/lib/server";
import { daStatus } from "@/lib/donationalerts";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await daStatus();
  return json({ donationalerts: status });
}
