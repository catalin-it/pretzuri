import { SITE_URL } from "@/lib/app-version";
import { buildSecurityTxt, getLegalOperator } from "@/lib/legal/operator";

// RFC 9116 security contact. 404 until the operator email is configured on the NAS (operator.env).
export const dynamic = "force-dynamic";

export function GET() {
  const body = buildSecurityTxt(getLegalOperator(), SITE_URL);
  if (!body) return new Response("Not found\n", { status: 404 });
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" },
  });
}
