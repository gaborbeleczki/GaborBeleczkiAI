import { describe, expect, it, beforeEach } from "vitest";
import { buildCsp } from "@/lib/auth/csp";
import { safeHref } from "@/lib/ui";

describe("safeHref", () => {
  it("keeps web links and drops script or data links", () => {
    expect(safeHref("https://example.com/a")).toBe("https://example.com/a");
    expect(safeHref(" http://example.com ")).toBe("http://example.com");
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("JaVaScRiPt:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,<script>")).toBeUndefined();
    expect(safeHref(null)).toBeUndefined();
  });
});

describe("buildCsp", () => {
  it("allows only nonced scripts and no framing in production", () => {
    const csp = buildCsp("abc123", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });
});

describe("password sessions", () => {
  beforeEach(() => {
    process.env.APP_SECRET = "test-secret-0123456789-abcdefghijklmnopqrstuvwxyz";
    process.env.APP_PASSWORD = "first-password-123";
  });

  it("stop working once the family password changes", async () => {
    const { signSession, verifySession } = await import("@/lib/auth/token");
    const token = await signSession({ email: "parent@example.com", name: "Család", via: "password" });
    expect((await verifySession(token))?.email).toBe("parent@example.com");
    process.env.APP_PASSWORD = "second-password-456";
    expect(await verifySession(token)).toBeNull();
  });

  it("google sessions do not depend on the password", async () => {
    const { signSession, verifySession } = await import("@/lib/auth/token");
    const token = await signSession({ email: "parent@example.com", name: "Szülő", via: "google" });
    process.env.APP_PASSWORD = "another-password-789";
    expect((await verifySession(token))?.via).toBe("google");
  });
});
