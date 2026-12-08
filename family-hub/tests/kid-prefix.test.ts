import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { kidPrefix } from "@/lib/sync/calendar-sync";

const family = { kids: [{ id: "a", name: "Anna" }, { id: "b", name: "Bori" }] } as never;

describe("kidPrefix", () => {
  it("prefixes the kid's name", () => expect(kidPrefix({ kidIds: ["a"], title: "Úszás" }, family)).toBe("Anna: "));
  it("skips a name the title already has", () => expect(kidPrefix({ kidIds: ["a"], title: "Anna: Cserebere" }, family)).toBe(""));
  it("is case-insensitive and keeps the missing ones", () => expect(kidPrefix({ kidIds: ["a", "b"], title: "anna fogorvos" }, family)).toBe("Bori: "));
  it("does not match inside another word", () => expect(kidPrefix({ kidIds: ["a"], title: "Annamária szülinapja" }, family)).toBe("Anna: "));
});
