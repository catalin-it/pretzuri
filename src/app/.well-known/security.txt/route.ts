import { SITE_URL } from "@/lib/app-version";
import { buildSecurityTxt } from "@/lib/legal/operator";

// RFC 9116 security contact (points to the contact form; no personal email is published).
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(buildSecurityTxt(SITE_URL), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=86400" },
  });
}
