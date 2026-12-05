import { afterEach, describe, expect, it, vi } from "vitest";
import { expandIcs } from "@/lib/icloud/ics";
import { calendarsFrom, discoverCalendars, fetchObjects, parseMultistatus } from "@/lib/icloud/caldav";

const VTZ = `BEGIN:VTIMEZONE
TZID:Europe/Budapest
BEGIN:DAYLIGHT
TZOFFSETFROM:+0100
TZOFFSETTO:+0200
TZNAME:CEST
DTSTART:19810329T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:+0200
TZOFFSETTO:+0100
TZNAME:CET
DTSTART:19961027T030000
RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU
END:STANDARD
END:VTIMEZONE`;

const cal = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\n${VTZ}\r\n${body}\r\nEND:VCALENDAR`;
const dec = { from: new Date("2026-12-01T00:00:00Z"), to: new Date("2027-01-01T00:00:00Z") };

describe("expandIcs", () => {
  it("reads a timed event in Budapest time as the right instant", () => {
    const [e] = expandIcs(
      cal(`BEGIN:VEVENT
UID:dentist-1
DTSTART;TZID=Europe/Budapest:20261209T150000
DTEND;TZID=Europe/Budapest:20261209T160000
SUMMARY:Fogorvos
LOCATION:Rendelő
END:VEVENT`),
      dec,
    );
    expect(e.summary).toBe("Fogorvos");
    expect(e.location).toBe("Rendelő");
    expect(e.start.dateTime).toBe("2026-12-09T14:00:00.000Z");
    expect(e.end.dateTime).toBe("2026-12-09T15:00:00.000Z");
  });

  it("keeps all-day events as dates with an exclusive end", () => {
    const [e] = expandIcs(
      cal(`BEGIN:VEVENT
UID:trip-1
DTSTART;VALUE=DATE:20261219
DTEND;VALUE=DATE:20261222
SUMMARY:Síelés
END:VEVENT`),
      dec,
    );
    expect(e.start).toEqual({ date: "2026-12-19" });
    expect(e.end).toEqual({ date: "2026-12-22" });
  });

  it("reads times without a zone as Budapest time", () => {
    const [e] = expandIcs(cal(`BEGIN:VEVENT\nUID:f-1\nDTSTART:20261210T080000\nDTEND:20261210T083000\nSUMMARY:Futás\nEND:VEVENT`), dec);
    expect(e.start.dateTime).toBe("2026-12-10T07:00:00.000Z");
  });

  it("expands a weekly series, skipping excluded dates and applying a moved occurrence", () => {
    const evs = expandIcs(
      cal(`BEGIN:VEVENT
UID:swim
DTSTART;TZID=Europe/Budapest:20261102T170000
DTEND;TZID=Europe/Budapest:20261102T180000
RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20261231T230000Z
EXDATE;TZID=Europe/Budapest:20261214T170000
SUMMARY:Úszás
END:VEVENT
BEGIN:VEVENT
UID:swim
RECURRENCE-ID;TZID=Europe/Budapest:20261221T170000
DTSTART;TZID=Europe/Budapest:20261222T180000
DTEND;TZID=Europe/Budapest:20261222T190000
SUMMARY:Úszás (kedden)
END:VEVENT`),
      dec,
    );
    const starts = evs.map((e) => e.start.dateTime);
    expect(starts).toEqual(["2026-12-07T16:00:00.000Z", "2026-12-22T17:00:00.000Z", "2026-12-28T16:00:00.000Z"]);
    expect(evs[1].summary).toBe("Úszás (kedden)");
    expect(new Set(evs.map((e) => e.id)).size).toBe(3);
  });

  it("drops cancelled events, keeps attendees and organizer, ignores broken input", () => {
    expect(expandIcs(cal(`BEGIN:VEVENT\nUID:c\nDTSTART:20261210T080000\nSTATUS:CANCELLED\nSUMMARY:X\nEND:VEVENT`), dec)).toEqual([]);
    const [e] = expandIcs(
      cal(`BEGIN:VEVENT
UID:m
DTSTART:20261211T090000Z
DTEND:20261211T100000Z
SUMMARY:Szülői
ORGANIZER;CN=Tanár:mailto:teacher@example.com
ATTENDEE;PARTSTAT=ACCEPTED:mailto:Parent@Example.com
END:VEVENT`),
      dec,
    );
    expect(e.organizer?.email).toBe("teacher@example.com");
    expect(e.attendees?.[0]).toMatchObject({ email: "parent@example.com", responseStatus: "accepted" });
    expect(expandIcs("not an ics", dec)).toEqual([]);
  });

  it("leaves out events outside the window", () => {
    expect(expandIcs(cal(`BEGIN:VEVENT\nUID:o\nDTSTART:20261110T080000Z\nDTEND:20261110T090000Z\nSUMMARY:Old\nEND:VEVENT`), dec)).toEqual([]);
  });
});

const HOME = `<?xml version="1.0" encoding="UTF-8"?>
<multistatus xmlns="DAV:">
  <response><href>/1234567/calendars/</href><propstat><prop><resourcetype><collection/></resourcetype><displayname>home</displayname></prop><status>HTTP/1.1 200 OK</status></propstat></response>
  <response><href>/1234567/calendars/home/</href><propstat><prop><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype><displayname>Otthon</displayname><calendar-color xmlns="http://apple.com/ns/ical/">#34AADCFF</calendar-color><supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VEVENT"/></supported-calendar-component-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>
  <response><href>/1234567/calendars/tasks/</href><propstat><prop><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/></resourcetype><displayname>Emlékeztetők</displayname><supported-calendar-component-set xmlns="urn:ietf:params:xml:ns:caldav"><comp name="VTODO"/></supported-calendar-component-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>
  <response><href>/1234567/calendars/shared-family/</href><propstat><prop><resourcetype><collection/><calendar xmlns="urn:ietf:params:xml:ns:caldav"/><shared-owner xmlns="http://calendarserver.org/ns/"/></resourcetype><displayname>Család &amp; barátok</displayname></prop><status>HTTP/1.1 200 OK</status></propstat><propstat><prop><calendar-color xmlns="http://apple.com/ns/ical/"/></prop><status>HTTP/1.1 404 Not Found</status></propstat></response>
</multistatus>`;

describe("CalDAV responses", () => {
  it("lists event calendars only, with names and colours", () => {
    const cals = calendarsFrom(parseMultistatus(HOME), "https://p42-caldav.icloud.com/1234567/calendars/");
    expect(cals).toEqual([
      { url: "https://p42-caldav.icloud.com/1234567/calendars/home/", name: "Otthon", color: "#34AADC" },
      { url: "https://p42-caldav.icloud.com/1234567/calendars/shared-family/", name: "Család & barátok", color: null },
    ]);
  });
});

describe("CalDAV client", () => {
  afterEach(() => vi.unstubAllGlobals());
  const creds = { appleId: "parent@example.com", password: "abcd-efgh-ijkl-mnop" };
  const ms = (inner: string) => new Response(`<?xml version="1.0"?><multistatus xmlns="DAV:">${inner}</multistatus>`, { status: 207 });

  it("discovers principal, home and calendars, sending credentials only to iCloud", async () => {
    const calls: { url: string; method: string; auth: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, method: String(init.method), auth: new Headers(init.headers).get("authorization") });
      if (url === "https://caldav.icloud.com/")
        return ms(`<response><href>/</href><propstat><prop><current-user-principal><href>/1234567/principal/</href></current-user-principal></prop><status>HTTP/1.1 200 OK</status></propstat></response>`);
      if (url === "https://caldav.icloud.com/1234567/principal/")
        return ms(`<response><href>/1234567/principal/</href><propstat><prop><calendar-home-set xmlns="urn:ietf:params:xml:ns:caldav"><href xmlns="DAV:">https://p42-caldav.icloud.com:443/1234567/calendars/</href></calendar-home-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>`);
      return new Response(HOME, { status: 207 });
    });
    const r = await discoverCalendars(creds);
    expect(r.calendars.map((c) => c.name)).toEqual(["Otthon", "Család & barátok"]);
    expect(calls.map((c) => c.method)).toEqual(["PROPFIND", "PROPFIND", "PROPFIND"]);
    expect(calls.every((c) => new URL(c.url).hostname.endsWith("icloud.com") && c.auth?.startsWith("Basic "))).toBe(true);
  });

  it("refuses to follow a calendar home outside iCloud", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === "https://caldav.icloud.com/")
        return ms(`<response><href>/</href><propstat><prop><current-user-principal><href>https://evil.example.com/p/</href></current-user-principal></prop><status>HTTP/1.1 200 OK</status></propstat></response>`);
      throw new Error(`must not be called: ${url}`);
    });
    await expect(discoverCalendars(creds)).rejects.toThrow(/Váratlan szervercím/);
  });

  it("reports a wrong password clearly", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 401 }));
    await expect(discoverCalendars(creds)).rejects.toMatchObject({ code: "auth" });
  });

  it("fetches calendar objects of a window", async () => {
    let body = "";
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      body = String(init.body);
      return ms(`<response><href>/1234567/calendars/home/a.ics</href><propstat><prop><getetag>"1"</getetag><calendar-data xmlns="urn:ietf:params:xml:ns:caldav">BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:a
DTSTART:20261209T150000Z
SUMMARY:Edzés &amp; mosás
END:VEVENT
END:VCALENDAR</calendar-data></prop><status>HTTP/1.1 200 OK</status></propstat></response>`);
    });
    const objs = await fetchObjects("https://p42-caldav.icloud.com/1234567/calendars/home/", dec.from, dec.to, creds);
    expect(body).toContain('time-range start="20261201T000000Z" end="20270101T000000Z"');
    expect(objs).toHaveLength(1);
    expect(expandIcs(objs[0].ics, dec)[0].summary).toBe("Edzés & mosás");
  });
});
