import { NextResponse, type NextRequest } from "next/server";
import { getAppUrl } from "@/lib/app-url";
import { parseAllowlist } from "@/lib/auth/allowlist";
import { setSessionCookie } from "@/lib/auth/cookie";
import { isLockedOut, passwordMatches, recordFailure } from "@/lib/auth/password";
import { env } from "@/lib/env";

/**
 * The caller's address as Vercel's edge saw it. Vercel sets x-real-ip and
 * x-vercel-forwarded-for itself, so a client cannot pick its own and dodge the lockout;
 * the first x-forwarded-for entry is only a fallback for local runs.
 */
function clientIp(req: NextRequest): string {
  return (
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
    "unknown"
  );
}

/** Family-password sign-in. Disabled unless APP_PASSWORD (≥ 12 chars) is set. */
export async function POST(req: NextRequest) {
  const base = await getAppUrl();
  const back = (code: string) => NextResponse.redirect(`${base}/login?error=${code}`, { status: 303 });
  if (!env.appPassword) return back("password_disabled");

  const owner = env.mailboxOwner || parseAllowlist(process.env.ALLOWED_EMAILS)[0];
  if (!owner) return back("no_allowlist");

  const ip = clientIp(req);
  if (await isLockedOut(ip)) return back("locked");

  // only this site's own login form may post here
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(base).origin && origin !== req.nextUrl.origin) return back("bad_origin");

  const form = await req.formData();
  const submitted = String(form.get("password") ?? "");
  if (!passwordMatches(submitted, env.appPassword)) {
    await recordFailure(ip);
    await new Promise((r) => setTimeout(r, 600));
    return back("bad_password");
  }
  await setSessionCookie({ email: owner, name: "Család", via: "password" });
  return NextResponse.redirect(`${base}/`, { status: 303 });
}
