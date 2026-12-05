import { NextResponse, type NextRequest } from "next/server";
import { isAllowed, parseAllowlist } from "@/lib/auth/allowlist";
import { buildCsp, newNonce } from "@/lib/auth/csp";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/token";

/**
 * Every route is private. Only signed-in, allow-listed accounts get through.
 * Public exceptions: the login and privacy pages, the OAuth endpoints, cron endpoints
 * (they check their own Bearer secret), the health check and static assets.
 * Pages, Server Actions and API routes also check the session themselves, so this is
 * the first of two locks, not the only one.
 */
const PUBLIC_PATHS = ["/login", "/adatvedelem", "/api/health"];
const PUBLIC_PREFIXES = ["/api/auth/", "/api/cron/"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

/** Pass the request on with a CSP nonce Next.js puts on its own scripts. */
function pass(request: NextRequest) {
  const nonce = newNonce();
  const csp = buildCsp(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("content-security-policy", csp);
  return res;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublic(pathname)) return pass(request);

  const user = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const allowed = user && isAllowed(user.email, parseAllowlist(process.env.ALLOWED_EMAILS));
  if (allowed) return pass(request);

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  const res = NextResponse.redirect(url);
  if (user && !allowed) res.cookies.delete(SESSION_COOKIE);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|icons/|manifest.webmanifest|robots.txt).*)"],
};
