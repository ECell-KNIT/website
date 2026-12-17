import { cookies } from "next/headers";
import { serve } from "../../../lib/media";
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  return serve(req, (await params).name, (await cookies()).get("sid")?.value || "");
}
