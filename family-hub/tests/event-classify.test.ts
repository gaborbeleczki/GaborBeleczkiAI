import { describe, expect, it } from "vitest";
import { canonicalEmail, categorize, classifyEvent, ownerTags, parentShort } from "@/lib/events/classify";
import type { Kid, Parent } from "@/lib/family/types";

// fictional family – never real data in this public repo
const dad: Parent = { name: "Minta Péter", email: "minta.peter@gmail.com", short: "Péter", aliases: ["apa", "apu"] };
const mum: Parent = { name: "Anna Példa", email: "anna.pelda@example.com", short: "Anna", aliases: ["anya", "anyu", "anyuka"] };
const kid = (id: string, name: string): Kid => ({ id, name, color: "sky", classGroupEmails: id === "bori" ? ["3b@lists.example.com"] : [] });
const ctx = { parents: [dad, mum], kids: [kid("bori", "Bori"), kid("ede", "Ede")], selfEmail: "minta.peter@gmail.com" };

describe("categorize", () => {
  it.each([
    ["Fogorvos – kontroll", "egeszseg"],
    ["Szállás: hotel a Balatonon", "utazas"],
    ["Futóedzés a Margitszigeten", "sport"],
    ["Edzés – crossfit", "sport"],
    ["Síoktatás 10:00", "sport"],
    ["Projekt megbeszélés", "munka"],
    ["Claude Meetup Budapest", "munka"],
    ["Szülői értekezlet", "iskola"],
    ["Születésnapi vacsora", "unnep"],
    ["Elemcsere: ajtó szenzor", "otthon"],
    ["Okmányiroda – útlevél", "ugyintezes"],
    ["Színház: Hamlet", "program"],
    ["Előfizetés megújítása", "penz"],
    ["Valami egészen más", "egyeb"],
  ])("%s → %s", (title, cat) => {
    expect(categorize(title)).toBe(cat);
  });

  it("holiday calendar entries without keywords are holidays", () => {
    expect(categorize("Nemzeti emléknap", { holiday: true })).toBe("unnep");
  });

  it("does not take ordinary words for names or stems", () => {
    expect(categorize("Anyagbeszerzés")).toBe("egyeb");
  });
});

describe("owners", () => {
  it("canonicalises gmail addresses like Gmail does", () => {
    expect(canonicalEmail("Minta.Peter+family@googlemail.com")).toBe("mintapeter@gmail.com");
    expect(canonicalEmail("anna.pelda@example.com")).toBe("anna.pelda@example.com");
  });

  it("an event in my own calendar with no other signal is mine", () => {
    const r = classifyEvent({ title: "Fogorvos", calendarId: "primary" }, ctx);
    expect(r.owners).toEqual([canonicalEmail(dad.email)]);
  });

  it("an event in the other parent's shared calendar is theirs", () => {
    const r = classifyEvent({ title: "Jóga", calendarId: "anna.pelda@example.com" }, ctx);
    expect(r.owners).toEqual(["anna.pelda@example.com"]);
    expect(r.category).toBe("sport");
  });

  it("an invite from the other parent to both of us is shared", () => {
    const r = classifyEvent({ title: "Vacsora a szülőkkel", organizer: "anna.pelda@example.com", attendees: ["anna.pelda@example.com", "minta.peter@gmail.com"] }, ctx);
    expect(r.owners.sort()).toEqual([canonicalEmail(dad.email), "anna.pelda@example.com"].sort());
  });

  it("names in the text win – with Hungarian case endings", () => {
    expect(classifyEvent({ title: "Fodrász időpont Annának" }, ctx).owners).toEqual(["anna.pelda@example.com"]);
    expect(classifyEvent({ title: "Péterrel a szervizbe" }, ctx).owners).toEqual([canonicalEmail(dad.email)]);
    expect(classifyEvent({ title: "Síoktatás", text: "7 éves lány + anyukája, kezdők" }, ctx).owners).toEqual(["anna.pelda@example.com"]);
  });

  it("\"with\" the other parent in my own entry means together", () => {
    expect(classifyEvent({ title: "Vacsora Annával" }, ctx).owners).toHaveLength(2);
    expect(classifyEvent({ title: "Fogorvos – Anna" }, ctx).owners).toEqual(["anna.pelda@example.com"]);
  });

  it("a mail sent to both parents makes the event shared", () => {
    const r = classifyEvent({ title: "Mikulás ünnepség", participants: ["club@example.org", "minta.peter@gmail.com", "anna.pelda@example.com"] }, ctx);
    expect(r.owners).toHaveLength(2);
  });

  it("holiday calendar entries belong to the whole family", () => {
    expect(classifyEvent({ title: "Karácsony", holiday: true, calendarId: "hu.hungarian#holiday@group.v.calendar.google.com" }, ctx).owners).toHaveLength(2);
  });

  it("builds display tags in family order", () => {
    const tags = ownerTags(["anna.pelda@example.com", canonicalEmail(dad.email)], ctx.parents);
    expect(tags.map((t) => t.label)).toEqual(["Péter", "Anna"]);
    expect(tags[1].initial).toBe("A");
    expect(parentShort({ name: "Minta Péter", email: "x@y.z" })).toBe("Péter");
  });
});

describe("kids", () => {
  it("spots a kid by name (with endings) and keeps them out of the grown-up list", () => {
    const r = classifyEvent({ title: "Borival fogorvoshoz" }, ctx);
    expect(r.kidIds).toEqual(["bori"]);
    expect(r.kidRelated).toBe(true);
  });

  it("a word that merely starts like a kid's name is not the kid", () => {
    expect(classifyEvent({ title: "Edénycsere a konyhában" }, ctx).kidRelated).toBe(false);
  });

  it("school events are kid events even without a name", () => {
    expect(classifyEvent({ title: "Szülői értekezlet" }, ctx).kidRelated).toBe(true);
  });

  it("club mails about children are kid events even without a name", () => {
    expect(classifyEvent({ title: "Klub Mikulás – sportcsarnok", text: "Ha nem tudtok maradni a gyerekkel, jelezzétek az edzőknek." }, ctx).kidRelated).toBe(true);
  });

  it("family trips with kids and grown-ups stay in the grown-up list", () => {
    expect(classifyEvent({ title: "Síbérlés", text: "4 szett (2 gyerek, 2 felnőtt)" }, ctx).kidRelated).toBe(false);
    expect(classifyEvent({ title: "Síoktatás", text: "7 éves kislány + anyukája" }, ctx).kidRelated).toBe(false);
  });

  it("deliveries are household errands", () => {
    expect(categorize("Bolt szállítás ma 6:15–6:30")).toBe("otthon");
  });

  it("the class mailing list among the guests means that kid", () => {
    expect(classifyEvent({ title: "Osztálybuli", attendees: ["3b@lists.example.com"] }, ctx).kidIds).toEqual(["bori"]);
  });
});
