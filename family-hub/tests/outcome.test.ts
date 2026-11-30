import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/db/schema";
import { calendarLines, describeItem, hrefFor } from "@/lib/outcome";
import { addDaysISO, todayISO } from "@/lib/time";
import { family } from "./fixtures";

const today = todayISO();
const due = addDaysISO(today, 1);
const now = new Date();

function item(p: Partial<Item>): Item {
  return {
    id: "i1",
    type: "task",
    area: "school",
    title: "Teszt",
    details: null,
    kidIds: ["bence"],
    category: null,
    subject: null,
    assessmentKind: null,
    topics: null,
    date: due,
    time: null,
    endDate: null,
    endTime: null,
    datePrecision: "exact",
    status: "open",
    priority: "normal",
    needsReview: false,
    confidence: 0.95,
    estimateMinutes: null,
    amount: null,
    currency: null,
    payee: null,
    paymentInfo: null,
    paidAt: null,
    url: null,
    source: "email",
    sourceEmailId: null,
    sourceContact: null,
    sourceQuote: null,
    meta: {},
    calendarEventId: null,
    calendarPrepIds: [],
    calendarSyncedAt: null,
    calendarError: null,
    createdBy: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    ...p,
  };
}

describe("describeItem", () => {
  it("names type, kid, relative day and amount", () => {
    const kid = family.kids[0];
    const d = describeItem(item({ type: "payment", kidIds: [kid.id], date: due, amount: 7137, currency: "HUF" }), family);
    expect(d).toContain("Befizetés");
    expect(d).toContain(kid.name);
    expect(d).toContain("holnap");
    expect(d).toMatch(/7\s?137/);
  });
  it("describes week-precision exams as a range", () => {
    const d = describeItem(item({ type: "assessment", assessmentKind: "temazaro", date: due, endDate: addDaysISO(due, 4), datePrecision: "week" }), family);
    expect(d).toContain("Témazáró");
    expect(d).toContain("között");
  });
});

describe("calendarLines", () => {
  it("lists the main event and every practice slot with times", () => {
    const i = item({
      calendarEventId: "ev1",
      meta: { calendarPlan: { main: { date: due }, prep: [{ date: today, start: "17:00", end: "17:30" }, { date: today, start: "18:00", end: "18:30" }] } },
    });
    const lines = calendarLines(i, true);
    expect(lines[0]).toContain("egész napos");
    expect(lines[1]).toContain("2 gyakorló idősáv");
    expect(lines[1]).toContain("17:00–17:30");
  });
  it("reports calendar errors and stays silent without a calendar connection", () => {
    expect(calendarLines(item({ calendarError: "quota" }), true)[0]).toContain("nem sikerült");
    expect(calendarLines(item({ calendarEventId: "x" }), false)).toEqual([]);
  });
  it("links to the right page", () => {
    expect(hrefFor(item({ type: "assessment" }))).toBe("/szamonkeresek");
    expect(hrefFor(item({ type: "bill" }))).toBe("/szamlak");
  });
});

describe("friendlyCalendarError", async () => {
  const { friendlyCalendarError } = await import("@/lib/outcome");
  it("never shows raw Google JSON", () => {
    const raw = 'Google API 400: { "error": { "errors": [ { "domain": "global", "reason": "invalid", "message": "Invalid start time." } ], "code": 400 } }';
    const t = friendlyCalendarError(raw);
    expect(t).toContain("érvénytelen kezdési időpont");
    expect(t).not.toContain("{");
    expect(friendlyCalendarError('Google API 400: {"message": "Something odd."}')).toContain("Something odd.");
  });
});
