import { SignJWT, jwtVerify } from "jose";
import { deriveKey } from "../crypto";

export const SESSION_COOKIE = "fh_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type SessionUser = { email: string; name: string; picture?: string | null; via?: "password" | "google" | "dev" };

/** A short fingerprint of APP_PASSWORD; never the password itself. */
async function passwordFingerprint(): Promise<string> {
  const pw = process.env.APP_PASSWORD ?? "";
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`family-hub/pw/${pw}`));
  return Array.from(new Uint8Array(d).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signSession(user: SessionUser): Promise<string> {
  const claims: Record<string, unknown> = { name: user.name, picture: user.picture ?? null, via: user.via ?? "google" };
  if (user.via === "password") claims.pwf = await passwordFingerprint();
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.email)
    .setIssuedAt()
    .setIssuer("family-hub")
    .setAudience("family-hub")
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(deriveKey("session"));
}

export async function verifySession(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, deriveKey("session"), {
      issuer: "family-hub",
      audience: "family-hub",
      algorithms: ["HS256"],
    });
    // sessions issued before sign-in methods were recorded are retired (one fresh sign-in)
    if (!payload.sub || typeof payload.via !== "string") return null;
    // a password session dies when the password is changed or turned off
    if (payload.via === "password" && (!process.env.APP_PASSWORD || payload.pwf !== (await passwordFingerprint()))) return null;
    return {
      email: payload.sub,
      name: typeof payload.name === "string" ? payload.name : payload.sub,
      picture: typeof payload.picture === "string" ? payload.picture : null,
      via: payload.via === "password" || payload.via === "dev" ? payload.via : "google",
    };
  } catch {
    return null;
  }
}
