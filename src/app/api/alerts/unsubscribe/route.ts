import { NextResponse, type NextRequest } from "next/server";
import { SITE_URL } from "@/lib/app-version";
import { catalogClient } from "@/lib/catalog/queries";
import { isOneClickBody, parseUnsubscribeToken } from "@/lib/alerts/unsubscribe";

// RFC 8058 one-click unsubscribe target of the List-Unsubscribe header in alert emails.
const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };

/** Mail clients POST `List-Unsubscribe=One-Click`; the token is in the URL. Turns that one alert off. */
export async function POST(request: NextRequest) {
  const token = parseUnsubscribeToken(request.nextUrl.searchParams.get("t"));
  // The RFC 8058 body is one short form field; refuse anything big before reading it.
  if (Number(request.headers.get("content-length") ?? 0) > 1024) {
    return new NextResponse("Payload too large", { status: 413, headers: HEADERS });
  }
  const body = (await request.text().catch(() => "")).slice(0, 1024);
  if (!token || !isOneClickBody(body)) return new NextResponse("Bad request", { status: 400, headers: HEADERS });
  const { data, error } = await catalogClient().rpc("alert_unsubscribe", { p_token: token });
  if (error) {
    console.error("alert_unsubscribe failed", error.code ?? "");
    return new NextResponse("Service unavailable", { status: 503, headers: { ...HEADERS, "Retry-After": "60" } });
  }
  return new NextResponse(data ? "Unsubscribed" : "Not found", { status: data ? 200 : 404, headers: HEADERS });
}

/** A plain visit (someone opened the header link) never changes anything: show the confirmation page instead. */
export async function GET(request: NextRequest) {
  const token = parseUnsubscribeToken(request.nextUrl.searchParams.get("t"));
  const locale = request.nextUrl.searchParams.get("l") === "en" ? "en" : "ro";
  const url = new URL(`/${locale}/alerte/dezabonare${token ? `?t=${token}` : ""}`, SITE_URL);
  return NextResponse.redirect(url, { status: 303, headers: HEADERS });
}
