import { describe, expect, it } from "vitest";
import { detectPodcast, episodeQueries } from "@/lib/rules/podcast";

const base = { fromName: "Example Show", fromEmail: "show@example.com", text: "", links: [], category: "newsletter" };

describe("detectPodcast", () => {
  it("takes a mic-emoji subject as an episode and cleans the title", () => {
    const p = detectPodcast({ ...base, subject: "🎙️ Example Talk: tools vs. habits + a case study" });
    expect(p?.episode).toBe("Example Talk: tools vs. habits + a case study");
    expect(p?.show).toBe("Example Show");
    expect(p?.query.startsWith("Example Show ")).toBe(true);
  });

  it("finds an episode from a podcast-app link backed by the text", () => {
    const p = detectPodcast({
      ...base,
      subject: "Weekly notes",
      text: "This week on the show we talk about running. Listen now on your favourite app.",
      links: [{ text: "Listen", href: "https://open.spotify.com/episode/abc123" }],
    });
    expect(p?.url).toBe("https://open.spotify.com/episode/abc123");
  });

  it("recognises Hungarian wording", () => {
    expect(detectPodcast({ ...base, subject: "Új epizód: beszélgetés a futásról" })?.episode).toBe("beszélgetés a futásról");
  });

  it("ignores school, money and promo mail, and plain newsletters", () => {
    expect(detectPodcast({ ...base, category: "school", subject: "Podcast a 3.c-nek" })).toBeNull();
    expect(detectPodcast({ ...base, category: "finance", subject: "Podcast előfizetés számla" })).toBeNull();
    expect(detectPodcast({ ...base, subject: "Black Friday: 50% kedvezmény a podcast előfizetésre" })).toBeNull();
    expect(detectPodcast({ ...base, subject: "Heti hírek", text: "Semmi hallgatnivaló." })).toBeNull();
    expect(detectPodcast({ ...base, subject: "Heti hírek", links: [{ text: "x", href: "https://open.spotify.com/episode/1" }], text: "Szép hetet!" })).toBeNull();
  });
});

describe("episodeQueries", () => {
  it("tries the full query, the title, the part after the colon and the first words", () => {
    const q = episodeQueries("Show How I Talk: alpha beta gamma delta epsilon zeta eta", "How I Talk: alpha beta gamma delta epsilon zeta eta");
    expect(q[0]).toBe("Show How I Talk: alpha beta gamma delta epsilon zeta eta");
    expect(q).toContain("alpha beta gamma delta epsilon zeta eta");
    expect(q).toContain("How I Talk: alpha beta gamma");
  });
});
