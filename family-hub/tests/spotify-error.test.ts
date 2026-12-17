import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { spotifyFailure } from "@/lib/spotify";

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("spotifyFailure", () => {
  it("passes on Spotify's reason and explains the premium rule", async () => {
    const e = await spotifyFailure(res(403, { error: { status: 403, message: "Active premium subscription required for the owner of the app." } }), "A Spotify elutasította a keresést");
    expect(e.message).toMatch(/^A Spotify elutasította a keresést \(403: Active premium/);
    expect(e.message).toMatch(/Premium-előfizetése/);
  });
  it("points to User Management for a bare 403", async () => {
    const e = await spotifyFailure(new Response("", { status: 403 }), "A Spotify elutasította a keresést");
    expect(e.message).toMatch(/User Management/);
  });
});
