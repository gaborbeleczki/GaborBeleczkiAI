import { describe, expect, it } from "vitest";
import { pickPayLink, scorePayLink } from "@/lib/items/pay-links";

describe("pickPayLink", () => {
  it("picks the provider's billing link over info and legal pages", () => {
    const p = pickPayLink([
      { text: "Tovább a számlákhoz", href: "https://provider.go.link/billing/123?x=1" },
      { text: "Részletek", href: "https://www.provider.hu/kedvezmenyek" },
      { text: "Általános szerződési feltételek", href: "https://www.provider.hu/aszf" },
    ]);
    expect(p?.href).toBe("https://provider.go.link/billing/123?x=1");
    expect(p?.label).toBe("Tovább a számlákhoz");
    expect(p?.host).toBe("provider.go.link");
  });

  it("takes a ticket or club-fee portal and names a bare URL generically", () => {
    const p = pickPayLink([
      { text: "https://oneticket.hu/events/example", href: "https://oneticket.hu/events/example" },
      { text: "https://groups.google.com/d/msgid/x", href: "https://groups.google.com/d/msgid/x" },
    ]);
    expect(p?.host).toBe("oneticket.hu");
    expect(p?.label).toBe("Fizetés online");
    expect(pickPayLink([{ text: "Bejelentkezés a rendszerbe »", href: "https://egyesuletonline.hu/email-login?c=1" }])?.label).toBe("Bejelentkezés a rendszerbe");
  });

  it("ignores a processor's logo link, invoice downloads, ads, surveys and trackers", () => {
    expect(pickPayLink([{ text: "Simple", href: "https://www.simplepay.hu/" }])).toBeNull();
    expect(pickPayLink([{ text: "Letöltöm a számlát", href: "https://www.szamlazz.hu/szamla/fiok/abc" }])).toBeNull();
    expect(pickPayLink([{ text: "Vállalkozó vagy? Használd te is!", href: "https://www.szamlazz.hu/szamla/?x" }])).toBeNull();
    expect(pickPayLink([{ text: "Tell us your opinion", href: "https://www.research.net/r/abc" }])).toBeNull();
    expect(pickPayLink([{ text: "provider.hu", href: "https://click.site.provider.hu/?qs=abc" }])).toBeNull();
    expect(pickPayLink(null)).toBeNull();
  });

  it("accepts a deep link to a card payment page and rejects non-web links", () => {
    expect(pickPayLink([{ text: "Fizetés bankkártyával", href: "https://secure.simplepay.hu/pay/abc" }])?.host).toBe("secure.simplepay.hu");
    expect(scorePayLink({ text: "Fizess", href: "mailto:a@b.hu" })).toBe(-1);
    expect(scorePayLink({ text: "Fizess", href: "javascript:alert(1)" })).toBe(-1);
  });
});
