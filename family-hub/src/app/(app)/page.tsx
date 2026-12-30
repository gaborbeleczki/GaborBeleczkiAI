import Link from "next/link";
import { after } from "next/server";
import { ArrowRight, CalendarDays, MessagesSquare, NotebookPen, PiggyBank, Sparkles, TriangleAlert } from "lucide-react";
import { Banner, Card, SectionTitle, AssessmentChip } from "@/components/ui/primitives";
import { ItemRow } from "@/components/items/ItemRow";
import { DayHero, type AgendaEntry, type KidLane } from "@/components/home/DayHero";
import { DeckLauncher } from "@/components/home/DeckLauncher";
import { toCard } from "@/components/home/deck-cards";
import { selectFresh, selectTop } from "@/lib/attention";
import { spotifyStatus } from "@/lib/spotify";
import { NewItemButton, QuickAdd, SyncButton } from "@/components/items/client";
import { pageContext } from "@/lib/page-context";
import { listItems, payLinksFor } from "@/lib/items/repo";
import { getDigest, isStale, lastSyncInfo, latestDigest, runMailSync } from "@/lib/sync/run";
import { calendarsToRead, probeCalendar, type GEvent } from "@/lib/google/calendar";
import { listCalendarEvents } from "@/lib/events/sources";
import { listICloudAccounts } from "@/lib/icloud/store";
import { adultAgenda, eventWhen, readCalendarEvent } from "@/lib/events/agenda";
import { canonicalEmail, ownerTags, parentShort } from "@/lib/events/classify";
import { mailParticipants, recentGroupPosts } from "@/lib/queries";
import { GroupPosts } from "@/components/items/GroupPosts";
import { AdultAgenda } from "@/components/home/AdultAgenda";
import { getForecast } from "@/lib/weather/forecast";
import { getTraining } from "@/lib/training/store";
import { TrainingToday } from "@/components/training/TrainingToday";
import { addDaysISO, formatHuf, huDate, huGreeting, huRelative, localToDate, mondayOf, todayISO, toLocal, weekdayISO } from "@/lib/time";
import { KID_STYLES, cx } from "@/lib/ui";

export const metadata = { title: "Ma" };

/** The coming week from every calendar we read (one request per calendar, shared by the whole page). */
async function weekEvents(ids: string[], from: string, days: number): Promise<GEvent[]> {
  const { events } = await listCalendarEvents(ids, localToDate(from), localToDate(addDaysISO(from, days)));
  return events;
}

/** Today's calendar entries that are not ours – our own events are already shown as items. */
function todaysEvents(events: GEvent[], date: string): GEvent[] {
  const seen = new Set<string>();
  return events.filter((e) => {
    if (e.extendedProperties?.private?.familyHub) return false;
    const w = eventWhen(e);
    if (!(w.date <= date && (w.endDate ?? w.date) >= date)) return false;
    // the same meeting often sits in two shared calendars under different ids
    const k = `${e.summary}|${e.start.dateTime ?? e.start.date}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export default async function TodayPage() {
  const ctx = await pageContext();
  const { kids, prefs, google, user } = ctx;
  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  // from 21:00 the top of the page is about tomorrow: that's what you plan for in the evening
  const evening = toLocal().time >= "21:00";
  const day = evening ? tomorrow : today;
  // on Friday–Sunday the next backpack that matters is Monday's
  const bagDay = weekdayISO(tomorrow) >= 6 ? addDaysISO(mondayOf(today), 7) : tomorrow;

  // One round of parallel work: the items, sync state, digest and Google Calendar all load at once.
  const family = ctx.family;
  const selfEmail = google.account;
  const AGENDA_DAYS = 7;
  const [allOpen, sync, digestToday, digestLatest, doneToday, week, forecast, training, teacherPosts] = await Promise.all([
    listItems({ statuses: ["open", "waiting"], types: ["task", "event", "reminder", "assessment", "payment", "bill"] }),
    lastSyncInfo(),
    getDigest(today),
    latestDigest(),
    listItems({ statuses: ["done"], completedFrom: localToDate(today), order: "recent", limit: 200 }),
    (google.hasCalendar ? calendarsToRead(prefs, family.parents.map((p) => p.email)) : Promise.resolve([] as string[]))
      .then((ids) => weekEvents(ids, today, AGENDA_DAYS))
      .catch(() => [] as GEvent[]),
    getForecast(),
    getTraining(),
    recentGroupPosts(7, { teachersOnly: true, limit: 4 }),
  ]);
  const events = todaysEvents(week, day);
  const readCtx = { family, selfEmail };
  const digest = digestToday ?? digestLatest;
  // the next three weeks back / two weeks ahead – same rows, filtered here instead of another query
  const windowFrom = addDaysISO(today, -21);
  const windowTo = addDaysISO(today, 14);
  const open = allOpen.filter((i) => i.date && (i.endDate ?? i.date) >= windowFrom && i.date <= windowTo);
  // the same set the money page lists as still to pay (open or waiting), most urgent first
  const unpaid = allOpen
    .filter((i) => i.type === "payment" || i.type === "bill")
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  const payLinks = await payLinksFor(unpaid);
  const moneyHref = (id?: string) => (id ? `/szamlak?scope=all&open=${id}` : "/szamlak?scope=all");

  // Opportunistic background sync when the data is older than 30 minutes.
  if (google.hasGmail && isStale(sync?.at, 30)) {
    after(() => runMailSync({ trigger: "visit" }).then(() => undefined));
  }

  const dueToday = open.filter((i) => i.date === today && i.datePrecision === "exact");
  const dueOnDay = evening ? open.filter((i) => i.date === day && i.datePrecision === "exact") : dueToday;
  const overdue = open.filter((i) => i.date && i.date < today && i.datePrecision === "exact" && i.type !== "event" && i.type !== "assessment");
  const bringTomorrow = open.filter(
    (i) => i.type === "task" && i.category === "bring" && i.date && (i.date === bagDay || (i.endDate && i.date <= bagDay && i.endDate >= bagDay)),
  );
  const assessments = open.filter((i) => i.type === "assessment" && i.date && (i.endDate ?? i.date) >= today).slice(0, 5);
  const nextDays = Array.from({ length: 7 }, (_, n) => addDaysISO(today, n + 1)).map((d) => ({
    date: d,
    items: open.filter((i) => i.date === d && i.datePrecision === "exact"),
  }));
  const unpaidTotal = unpaid.filter((i) => (i.currency ?? "HUF") === "HUF").reduce((s, i) => s + (i.amount ?? 0), 0);
  const exams7 = open.filter((i) => i.type === "assessment" && i.date && (i.endDate ?? i.date) >= today && i.date <= addDaysISO(today, 7)).length;

  // whose is each event: calendar entries and kid-less event items get parent tags
  const adultCandidates = allOpen.filter((i) => i.type === "event" && !i.kidIds.length && i.sourceEmailId);
  const mails = await mailParticipants(adultCandidates.map((i) => i.sourceEmailId!));
  const adult = adultAgenda({ events: week, items: allOpen, mails, from: today, days: AGENDA_DAYS, ctx: readCtx });
  const adultOwners = new Map(adult.filter((a) => a.source === "item").map((a) => [a.key.slice(5), a.owners]));
  const parentTags = ownerTags(
    family.parents.map((p) => canonicalEmail(p.email)),
    family.parents,
  );
  let agendaHint: string | null = null;
  if (google.hasCalendar) {
    const self = canonicalEmail(selfEmail);
    // a parent whose iCloud calendar is connected is already covered
    const viaICloud = new Set((await listICloudAccounts()).map((a) => a.owner));
    const others = family.parents.filter((p) => p.email && canonicalEmail(p.email) !== self && !viaICloud.has(canonicalEmail(p.email)));
    const missing = (await Promise.all(others.map(async (p) => ((await probeCalendar(p.email)).ok ? null : parentShort(p))))).filter(Boolean);
    if (missing.length)
      agendaHint = `${missing.join(" és ")} naptára még nincs megosztva veled – amint megosztja (Google Naptár → Beállítások → Megosztás konkrét személyekkel), az ő eseményei is itt jelennek meg. Addig a meghívókból, a közös naptárból és a levelekből ismerem fel.`;
  }

  const agenda: AgendaEntry[] = [
    ...events.map((e) => {
      const r = readCalendarEvent(e, readCtx);
      return {
        key: `ev-${e.calendarId}-${e.id}`,
        time: e.start.dateTime ? toLocal(new Date(e.start.dateTime)).time : null,
        endTime: e.end.dateTime ? toLocal(new Date(e.end.dateTime)).time : null,
        title: e.summary ?? "(esemény)",
        sub: e.location ?? null,
        kind: "calendar" as const,
        kidIds: r.kidIds,
        owners: r.kidRelated ? [] : ownerTags(r.owners, family.parents),
        event: e,
      };
    }),
    ...dueOnDay.map((i) => ({
      key: i.id,
      time: i.time,
      endTime: i.endTime,
      title: i.title,
      sub: i.type === "assessment" ? (i.subject ?? null) : i.amount != null ? formatHuf(i.amount, i.currency ?? "HUF") : null,
      kind: "item" as const,
      type: i.type,
      kidIds: i.kidIds,
      owners: adultOwners.get(i.id) ?? [],
      item: i,
    })),
  ].sort((a, b) => (a.time ?? "00:00").localeCompare(b.time ?? "00:00"));

  // homework and school to-dos stay on the kid's card until done or dismissed, whatever their date:
  // overdue first, then by due day, undated last; today's and tomorrow's bag items are shown elsewhere
  const shownElsewhere = new Set([...dueToday, ...bringTomorrow].map((i) => i.id));
  const schoolTodos = allOpen
    .filter((i) => (i.type === "task" || i.type === "reminder") && i.area === "school" && i.kidIds.length && !shownElsewhere.has(i.id))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  const lanes: KidLane[] = kids.map((kid) => ({
    kid,
    today: dueToday.filter((i) => i.kidIds.includes(kid.id)),
    doneToday: doneToday.filter((i) => i.kidIds.includes(kid.id)).length,
    bag: bringTomorrow.filter((i) => i.kidIds.includes(kid.id)),
    todo: schoolTodos.filter((i) => i.kidIds.includes(kid.id)),
    nextExam:
      open
        .filter((i) => i.type === "assessment" && i.kidIds.includes(kid.id) && i.date && (i.endDate ?? i.date) >= today)
        .sort((a, b) => a.date!.localeCompare(b.date!))[0] ?? null,
  }));

  // podcast episodes from mail join the decider, to go onto the Spotify listening list
  const [podcasts, spotify] = await Promise.all([listItems({ types: ["podcast"], statuses: ["open"] }), spotifyStatus().catch(() => null)]);
  const fresh = selectFresh([...allOpen, ...podcasts], today);
  const cards = fresh.slice(0, 150).map((i) => toCard(i, today, ctx.account, ctx.calendarEnabled, Boolean(spotify?.connected)));
  // events already sit on the timeline; the priority list is about things to do
  const top = selectTop(allOpen.filter((i) => i.type !== "event"), today, 5);

  const firstName = user.name.split(" ").slice(-1)[0] || user.name;
  const headline =
    !evening && digest?.date === today && digest.headline
      ? digest.headline
      : [
          evening
            ? agenda.length
              ? `Holnap ${agenda.length} dolog van napirenden${agenda.find((a) => a.time) ? `, az első ${agenda.find((a) => a.time)!.time}-kor` : ""}`
              : "Holnapra nincs rögzített program"
            : agenda.length
              ? `Ma ${agenda.length} dolog van napirenden`
              : "Ma nincs rögzített program",
          exams7 ? `${exams7} számonkérés a következő 7 napban` : null,
          unpaid.length ? `${unpaid.length} fizetendő tétel` : null,
        ]
          .filter(Boolean)
          .join(", ") + ".";

  return (
    <div className="rise">
      <div className="mb-4 flex items-center justify-end gap-2">
        {google.hasGmail && <SyncButton />}
        <NewItemButton kids={kids} />
      </div>

      {!google.connected && (
        <Banner tone="warn">
          A Gmail és a Naptár még nincs összekapcsolva. <Link href="/beallitasok" className="font-semibold underline">Beállítások → Kapcsolatok</Link>
        </Banner>
      )}
      {sync?.error && <Banner tone="error">Legutóbbi szinkron hibája: {sync.error}</Banner>}

      <DayHero
        today={today}
        day={day}
        now={toLocal().time}
        greeting={`${huGreeting()}, ${firstName}!`}
        headline={headline}
        agenda={agenda}
        top={top}
        lanes={lanes}
        stats={{ events: agenda.length, exams: exams7, unpaidTotal, unpaidCount: unpaid.length, toDecide: cards.length, unpaidHref: moneyHref(unpaid[0]?.id) }}
        bagLabel={bagDay === tomorrow ? "Holnapra a táskába" : "Hétfőre a táskába"}
        kids={kids}
        forecast={forecast}
        account={ctx.account}
        calendarEnabled={ctx.calendarEnabled}
        payLinks={payLinks}
        training={
          training.plan ? (
            <TrainingToday plan={training.plan} activities={training.activities} done={training.done} today={day} nowHH={evening ? "00:00" : `${toLocal().time.slice(0, 2)}:00`} forecast={forecast} />
          ) : null
        }
      />

      <AdultAgenda events={adult} parents={parentTags} today={today} days={AGENDA_DAYS} hint={agendaHint} />

      <DeckLauncher cards={cards} kids={kids} calendarEnabled={ctx.calendarEnabled} />

      {teacherPosts.length > 0 && (
        <Card className="mb-6 p-5">
          <SectionTitle icon={<MessagesSquare className="h-4 w-4" />} action={<Link href="/iskola#tanitoi-posztok" className="text-xs font-medium text-muted hover:text-ink">Mind →</Link>}>
            Tanítói posztok
          </SectionTitle>
          <GroupPosts posts={teacherPosts} kids={kids} showKids />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {overdue.length > 0 && (
            <Card className="border-red-200 p-5 dark:border-red-900">
              <SectionTitle icon={<TriangleAlert className="h-4 w-4 text-red-600" />}>Lejárt, még nyitott</SectionTitle>
              <ul className="-mx-3">
                {overdue.map((i) => (
                  <ItemRow key={i.id} item={i} kids={kids} account={ctx.account} calendarEnabled={ctx.calendarEnabled} />
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-5">
            <SectionTitle icon={<CalendarDays className="h-4 w-4" />} action={<Link href="/naptar" className="text-xs font-medium text-muted hover:text-ink">Heti nézet →</Link>}>
              Következő 7 nap
            </SectionTitle>
            <div className="space-y-4">
              {nextDays.map((d) => (
                <div key={d.date} className="grid gap-2 sm:grid-cols-[110px_1fr]">
                  <div className="pt-2.5">
                    <p className="text-sm font-semibold text-ink first-letter:uppercase">{huRelative(d.date, today)}</p>
                    <p className="text-xs text-muted">{huDate(d.date)}</p>
                  </div>
                  {d.items.length ? (
                    <ul className="-mx-3">
                      {d.items.map((i) => (
                        <ItemRow key={i.id} item={i} kids={kids} account={ctx.account} calendarEnabled={ctx.calendarEnabled} compact />
                      ))}
                    </ul>
                  ) : (
                    <p className="pt-2.5 text-sm text-muted/70">—</p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <QuickAdd />

          <Card className="overflow-hidden">
            <div className="bg-gradient-to-br from-accent-soft to-transparent p-5">
              <SectionTitle icon={<Sparkles className="h-4 w-4 text-accent" />}>Napi összefoglaló</SectionTitle>
              {digest ? (
                <>
                  <ul className="space-y-1.5 text-sm text-ink-2">
                    {digest.focus.slice(0, 5).map((f, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                        {f}
                      </li>
                    ))}
                  </ul>
                  {digest.date !== today && <p className="mt-2 text-xs text-muted">({huDate(digest.date)} összefoglalója)</p>}
                </>
              ) : (
                <p className="text-sm text-muted">Az első összefoglaló reggel készül el.</p>
              )}
              <Link href="/napi" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
                Javaslatok, olvasnivaló, podcastok <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Card>

          <Card className="p-5">
            <SectionTitle icon={<NotebookPen className="h-4 w-4" />} action={<Link href="/szamonkeresek" className="text-xs font-medium text-muted hover:text-ink">Mind →</Link>}>
              Számonkérések
            </SectionTitle>
            {assessments.length ? (
              <ul className="space-y-2.5">
                {assessments.map((a) => {
                  const kid = kids.find((k) => k.id === a.kidIds[0]);
                  return (
                    <li key={a.id} className="flex items-center gap-3">
                      <div className={cx("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white", kid ? KID_STYLES[kid.color].band : "bg-stone-500")}>
                        <span className="text-[15px] font-bold leading-none">{a.date!.slice(8)}</span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <AssessmentChip kind={a.assessmentKind} />
                          <span className="truncate text-sm font-medium">{a.subject ?? a.title}</span>
                        </div>
                        <p className="text-xs text-muted">
                          {kid?.name} · {a.datePrecision === "week" ? "a héten (nap még nem ismert)" : a.datePrecision === "month" ? "a hónapban (nap még nem ismert)" : huRelative(a.date!, today)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nincs közelgő dolgozat vagy témazáró.</p>
            )}
          </Card>

          <Card className="p-5">
            <SectionTitle icon={<PiggyBank className="h-4 w-4" />} action={<Link href={moneyHref()} className="text-xs font-medium text-muted hover:text-ink">Részletek →</Link>}>
              Fizetendő
            </SectionTitle>
            {unpaid.length ? (
              <ul className="space-y-2 text-sm">
                {unpaid.slice(0, 6).map((p) => (
                  <li key={p.id}>
                    <Link href={moneyHref(p.id)} className="-mx-2 flex items-center justify-between gap-2 rounded-xl px-2 py-1 hover:bg-surface-2">
                      <span className="min-w-0 truncate">
                        {p.title}
                        {p.date && <span className="text-xs text-muted"> · {huRelative(p.date, today)}</span>}
                      </span>
                      <span className="shrink-0 font-semibold">{formatHuf(p.amount, p.currency ?? "HUF")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Minden kifizetve.</p>
            )}
          </Card>

          {sync && (
            <p className="px-1 text-xs text-muted">
              Utolsó szinkron: {new Date(sync.at).toLocaleString("hu-HU", { timeZone: "Europe/Budapest", dateStyle: "short", timeStyle: "short" })} · {sync.stats.created} új, {sync.stats.updated} frissített
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
