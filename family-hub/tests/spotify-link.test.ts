import { afterEach, describe, expect, it, vi } from "vitest";
import { episodesFromEmbed, findEpisodeInShow, parseSpotifyUrl, resolveSpotifyLink, spotifyLinksIn, titleScore } from "@/lib/spotify-link";

afterEach(() => vi.unstubAllGlobals());

const embed = (eps: { uri: string; title: string }[]) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity: { trackList: eps } } } } } })}</script></html>`;

describe("spotify links without the API", () => {
  it("reads episode and show pages, with or without the intl prefix", () => {
    expect(parseSpotifyUrl("https://open.spotify.com/intl-hu/episode/4rOoJ6Egrf8K2IrywzwOMk?si=x")).toEqual({ kind: "episode", id: "4rOoJ6Egrf8K2IrywzwOMk", url: "https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk" });
    expect(parseSpotifyUrl("https://open.spotify.com/show/5eodRZd3qR9VT1ip1wI7xQ")?.kind).toBe("show");
    expect(parseSpotifyUrl("https://evil.example.com/episode/4rOoJ6Egrf8K2IrywzwOMk")).toBeNull();
  });

  it("follows a newsletter redirect to the episode", async () => {
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (u: URL) => {
      seen.push(String(u));
      return new Response(null, { status: 302, headers: { location: "https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk?si=abc" } });
    });
    expect((await resolveSpotifyLink("https://substack.com/redirect/abc?j=x"))?.url).toBe("https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk");
    expect(seen).toEqual(["https://substack.com/redirect/abc?j=x"]);
  });

  it("never calls a host outside the list", async () => {
    vi.stubGlobal("fetch", async (u: URL) => {
      if (String(u).startsWith("https://substack.com")) return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } });
      throw new Error(`must not be called: ${u}`);
    });
    expect(await resolveSpotifyLink("https://substack.com/redirect/abc")).toBeNull();
    expect(await resolveSpotifyLink("https://internal.example/redirect")).toBeNull();
  });

  it("picks the episode of a show by its title", async () => {
    const html = embed([
      { uri: "spotify:episode:AAAAAAAAAAAAAAAAAAAAAA", title: "Building a bare metal cloud provider with Jake Cooper" },
      { uri: "spotify:episode:BBBBBBBBBBBBBBBBBBBBBB", title: "Building AI agents with Angie Jones" },
    ]);
    expect(episodesFromEmbed(html)).toHaveLength(2);
    vi.stubGlobal("fetch", async () => new Response(html));
    expect((await findEpisodeInShow("5eodRZd3qR9VT1ip1wI7xQ", ["Pragmatic Engineer Building AI agents with Angie Jones"]))?.id).toBe("BBBBBBBBBBBBBBBBBBBBBB");
    expect(await findEpisodeInShow("5eodRZd3qR9VT1ip1wI7xQ", ["Something unrelated entirely"])).toBeNull();
  });

  it("finds Spotify links in a mail and scores titles", () => {
    expect(spotifyLinksIn([{ text: "YouTube", href: "https://substack.com/redirect/1" }, { text: "Spotify", href: "https://substack.com/redirect/2" }])).toEqual(["https://substack.com/redirect/2"]);
    expect(titleScore("building ai agents with angie jones", "Building AI agents with Angie Jones (Goose, MCP)")).toBe(1);
  });
});
