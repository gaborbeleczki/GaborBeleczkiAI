import { beforeEach, describe as suite, expect, it, vi } from "vitest";
import type { Item } from "@/lib/db/schema";

const g = vi.hoisted(() => ({ deleteEvent: vi.fn(), insertEvent: vi.fn(), listEvents: vi.fn(), moveEvent: vi.fn(), patchEvent: vi.fn() }));
const repo = vi.hoisted(() => ({ updateItem: vi.fn() }));
vi.mock("@/lib/google/calendar", () => g);
vi.mock("@/lib/items/repo", () => repo);

import { describe, hideBookingNumbers, syncItemCalendar, type CalendarContext } from "@/lib/sync/calendar-sync";
import { DEFAULT_PREFERENCES } from "@/lib/family/types";

const SHARED = "family-test@group.calendar.google.com";
const ctx = (calendarId: string) =>
  ({ prefs: { ...DEFAULT_PREFERENCES, calendarId }, family: { kids: [] }, busy: [], appUrl: "https://hub.example", account: null }) as unknown as CalendarContext;

let row: Item;
beforeEach(() => {
  vi.resetAllMocks();
  row = {
    id: "i1", type: "event", title: "Vacsora", date: "2099-01-03", time: "12:00", datePrecision: "exact", status: "open", source: "manual",
    kidIds: [], details: "Foglalási szám: ABCD-12345X. Ablak mellett.", calendarEventId: "e1", calendarPrepIds: ["p1"], meta: {},
  } as unknown as Item;
  repo.updateItem.mockImplementation(async (_id: string, patch: Partial<Item>) => (row = { ...row, ...patch }));
  g.moveEvent.mockResolvedValue(true);
  g.insertEvent.mockResolvedValue({ id: "new" });
});

suite("changing the target calendar", () => {
  it("moves the existing event instead of creating a copy", async () => {
    const after = await syncItemCalendar(row, ctx(SHARED));
    expect(g.moveEvent).toHaveBeenCalledWith("primary", "e1", SHARED);
    expect(g.deleteEvent).toHaveBeenCalledWith("primary", "p1");
    expect(g.patchEvent.mock.calls[0].slice(0, 2)).toEqual([SHARED, "e1"]);
    expect(g.insertEvent).not.toHaveBeenCalled();
    expect(after.calendarEventId).toBe("e1");
    expect(after.meta?.calendarHome).toBe(SHARED);
  });

  it("does not move twice, and remembers the move even if the update after it fails", async () => {
    g.patchEvent.mockRejectedValueOnce(Object.assign(new Error("boom"), { status: 500 }));
    await syncItemCalendar(row, ctx(SHARED));
    expect(row.meta?.calendarHome).toBe(SHARED);
    await syncItemCalendar(row, ctx(SHARED));
    expect(g.moveEvent).toHaveBeenCalledTimes(1);
    expect(g.insertEvent).not.toHaveBeenCalled();
  });

  it("leaves the event where it is when Google refuses the move", async () => {
    g.moveEvent.mockRejectedValue(Object.assign(new Error("forbidden"), { status: 403 }));
    const after = await syncItemCalendar(row, ctx(SHARED));
    expect(after.calendarError).toContain("forbidden");
    expect(after.meta?.calendarHome).toBeUndefined();
    expect(g.insertEvent).not.toHaveBeenCalled();
  });

  it("removes a dismissed item from the calendar it is in", async () => {
    row = { ...row, status: "dismissed" };
    await syncItemCalendar(row, ctx(SHARED));
    expect(g.deleteEvent).toHaveBeenCalledWith("primary", "e1");
  });
});

suite("booking numbers in shared calendars", () => {
  it("hides them in the common spellings and leaves the rest alone", () => {
    expect(hideBookingNumbers("Foglalási szám: ABCD-12345X. Ablak mellett.")).toBe("Foglalási szám: (az appban). Ablak mellett.");
    expect(hideBookingNumbers("Booking 1234567890. Check-in szo 14:00")).toBe("Booking (az appban). Check-in szo 14:00");
    expect(hideBookingNumbers("Foglalás #12345678. Részletek")).toBe("Foglalás #(az appban). Részletek");
    for (const s of ["A foglalás dec. 24-ig szólt.", "Foglalás 2027-01-03 délre", "Booking.com, 100 €", "Tel.: +36 1 234 5678"]) expect(hideBookingNumbers(s)).toBe(s);
  });

  it("keeps the mail link, and keeps everything in the own calendar", () => {
    const item = { ...row, sourceEmailId: "m1", paymentInfo: { reference: "ABCD-12345X" } } as Item;
    const shared = describe(item, ctx(SHARED));
    expect(shared).not.toContain("12345X");
    expect(shared).toContain("Levél: https://mail.google.com");
    expect(describe(item, ctx("primary"))).toContain("ABCD-12345X");
  });
});
