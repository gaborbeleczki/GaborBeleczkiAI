import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import {
  BookOpen,
  CalendarRange,
  CircleDollarSign,
  ExternalLink,
  Headphones,
  Lightbulb,
  Mail,
  MailX,
  MessageSquareReply,
  NotebookPen,
  Phone,
  Scale,
  ShoppingBag,
  Sparkles,
  Telescope,
} from "lucide-react";
import { Card, EmptyState, Pill, SectionTitle } from "@/components/ui/primitives";
import { getItems } from "@/lib/items/repo";
import { SpotifyButton, StatusButton, SyncButton } from "@/components/items/client";
import { pageContext } from "@/lib/page-context";
import { getDb, schema } from "@/lib/db";
import { recentMedia } from "@/lib/queries";
import { getDigest, latestDigest, unsubscribeSuggestions } from "@/lib/sync/run";
import { gmailUrl } from "@/lib/google/gmail";
import { spotifySearchUrl, spotifyStatus } from "@/lib/spotify";
import { aiConfigured } from "@/lib/ai/client";
import { addDaysISO, formatHuf, huDate, huWeekday, isISODate, todayISO, toLocal } from "@/lib/time";
import { listItems } from "@/lib/items/repo";
import { recentEmails } from "@/lib/queries";
import { getForecast } from "@/lib/weather/forecast";
import { describeWeather, weatherIconName } from "@/lib/weather/codes";
import { getTraining } from "@/lib/training/store";
import { workoutOn } from "@/lib/training/plan";
import { TrainingToday } from "@/components/training/TrainingToday";
import { WeekLoadChart, type LoadDay } from "@/components/digest/charts";
import { AmountBars, SegmentedBar } from "@/components/digest/figures";
import { Icon, type IconName } from "@/components/icons/pastel";
import { KID_STYLES, cx, safeHref } from "@/lib/ui";
import type { Kid } from "@/lib/family/types";
import type { Item } from "@/lib/db/schema";

function rankGroup(key: string, kids: Kid[]): number {
  if (key === "csalad") return 1000;
  const i = kids.findIndex((k) => k.id === key);
  return i >= 0 ? i : 500;
}

export const metadata = { title: "Napi összefoglaló" };

const ACTION_ICON: Record<string, React.ReactNode> = {
  reply: <MessageSquareReply className="h-4 w-4" />,
  pay: <CircleDollarSign className="h-4 w-4" />,
  schedule: <CalendarRange className="h-4 w-4" />,
  buy: <ShoppingBag className="h-4 w-4" />,
  read: <BookOpen className="h-4 w-4" />,
  unsubscribe: <MailX className="h-4 w-4" />,
  prepare: <NotebookPen className="h-4 w-4" />,
  call: <Phone className="h-4 w-4" />,
  decide: <Scale className="h-4 w-4" />,
};

const URGENCY = { today: { label: "ma", tone: "red" as const }, this_week: { label: "a héten", tone: "amber" as const }, later: { label: "később", tone: "stone" as const } };

export default async function DigestPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const sp = await searchParams;
  const ctx = await pageContext();
  const today = todayISO();
  const date = isISODate(sp.date) ? sp.date : today;
  const db = await getDb();
  const weekTo = addDaysISO(today, 6);
  const [exact, fallback, media, pastDigests, spotify, unsub, anyDone, forecast, training, weekItems, unpaidAll, mails] = await Promise.all([
    getDigest(date),
    date === today ? latestDigest() : null,
    recentMedia(10),
    db.select({ date: schema.digests.date }).from(schema.digests).orderBy(desc(schema.digests.date)).limit(10),
    spotifyStatus(),
    unsubscribeSuggestions(),
    db.select({ id: schema.items.id }).from(schema.items).where(eq(schema.items.status, "done")).limit(1),
    getForecast(),
    getTraining(),
    listItems({ statuses: ["open", "waiting"], from: today, to: weekTo, types: ["task", "event", "reminder", "assessment", "payment", "bill"] }),
    listItems({ statuses: ["open"], types: ["payment", "bill"] }),
    recentEmails(1, { limit: 400 }),
  ]);
  const digest = exact ?? fallback;

  const pickOrder = (ids: string[] | undefined, type: string) => {
    const pool = media.filter((m) => m.type === type && m.status === "open");
    const picked = (ids ?? []).map((id) => pool.find((m) => m.id === id)).filter(Boolean) as Item[];
    const rest = pool.filter((m) => !picked.includes(m) && (m.confidence ?? 0) >= 0.5);
    return [...picked, ...rest].slice(0, 8);
  };
  const reading = pickOrder(digest?.reading_pick_ids, "reading");
  const podcasts = pickOrder(digest?.podcast_pick_ids, "podcast");
  const itemIds = (digest?.suggested_actions ?? []).map((a) => a.item_id).filter(Boolean) as string[];
  const linked = await getItems(itemIds);

  // ── the day in numbers ──
  const loadDays: LoadDay[] = Array.from({ length: 7 }, (_, n) => {
    const d = addDaysISO(today, n);
    const its = weekItems.filter((i) => i.date && i.datePrecision === "exact" && i.date <= d && (i.endDate ?? i.date) >= d && (i.date === d || i.type === "event"));
    const counts = { kids: 0, adult: 0, money: 0, training: 0 };
    for (const i of its) {
      if (i.type === "payment" || i.type === "bill") counts.money++;
      else if (i.kidIds.length || i.area === "school" || i.type === "assessment") counts.kids++;
      else counts.adult++;
    }
    if (training.plan && workoutOn(training.plan, d)) counts.training = 1;
    return { date: d, label: n === 0 ? "ma" : n === 1 ? "holnap" : huWeekday(d).slice(0, 3), counts, today: n === 0 };
  });
  const dueToday = loadDays[0] ? Object.values(loadDays[0].counts).reduce((a, b) => a + b, 0) : 0;
  const soon = unpaidAll
    .filter((i) => (i.currency ?? "HUF") === "HUF" && i.amount && (!i.date || i.date <= addDaysISO(today, 21)))
    .sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"))
    .slice(0, 6);
  const soonTotal = soon.reduce((s, i) => s + (i.amount ?? 0), 0);
  const important = mails.filter((m) => ["school", "kreta", "szmk", "school_money", "finance"].includes(m.category ?? "")).length;
  const bulk = mails.filter((m) => ["newsletter", "promo", "social"].includes(m.category ?? "")).length;
  const otherMail = mails.length - important - bulk;
  const now = forecast?.now;
  const nowW = now ? describeWeather(now.code) : null;
  const tomorrowW = forecast?.days[1];

  return (
    <div className="rise">
      {/* hero: the day's headline, weather and the four numbers that matter */}
      <section className="glass-pane relative mb-6 overflow-hidden rounded-[32px] bg-gradient-to-br from-sky-100/70 via-violet-50/50 to-amber-50/70 p-5 sm:p-8">
        <div aria-hidden className="float-a pointer-events-none absolute -left-20 -top-24 h-72 w-72 rounded-full bg-sky-200/60 blur-3xl" />
        <div aria-hidden className="float-b pointer-events-none absolute -right-16 bottom-0 h-64 w-64 rounded-full bg-amber-200/50 blur-3xl" />
        <div className="relative grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-accent">Napi összefoglaló · {huDate(digest?.date ?? date, { long: true, weekday: true })}</p>
            <h1 className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight text-balance text-stone-900 sm:text-4xl">{digest?.headline ?? "Még nincs mai összefoglaló"}</h1>
            <p className="mt-2 text-sm text-stone-500">
              {digest ? `Készült ${new Date(digest.generatedAt).toLocaleTimeString("hu-HU", { timeZone: "Europe/Budapest", hour: "2-digit", minute: "2-digit" })}-kor` : "Minden reggel automatikusan elkészül; most is legenerálhatod."}
              {!aiConfigured() && " · szabályalapú (AI nélkül)"}
            </p>
            <div className="mt-3">
              <SyncButton label="Újragenerálás" endpoint="/api/digest" />
            </div>
          </div>
          {now && nowW && (
            <div className="flex items-center gap-3 rounded-3xl bg-white/60 px-4 py-3 ring-1 ring-white backdrop-blur">
              <Icon name={weatherIconName(nowW.kind, now.isDay)} className="float-a h-14 w-14" />
              <div className="leading-tight">
                <p className="font-display text-4xl font-semibold tabular-nums">{Math.round(now.temp)}°</p>
                <p className="text-xs text-stone-600">
                  {nowW.label} · érzésre {Math.round(now.feels)}°
                </p>
                {tomorrowW && (
                  <p className="text-[11px] text-stone-500">
                    holnap {describeWeather(tomorrowW.code).label.toLowerCase()}, {Math.round(tomorrowW.max)}° / {Math.round(tomorrowW.min)}° · eső {tomorrowW.precipProb}%
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Tile icon="target" tint="bg-rose-50" value={String(digest?.focus.length ?? 0)} label="fókuszpont" />
          <Tile icon="calendar" tint="bg-sky-50" value={String(dueToday)} label="ma esedékes" />
          <Tile icon="card" tint="bg-emerald-50" value={soonTotal ? formatHuf(soonTotal) : "0"} label={`fizetnivaló · ${soon.length} tétel`} />
          <Tile icon="mail" tint="bg-violet-50" value={String(mails.length)} label={`levél 24 óra · ${important} fontos`} />
        </div>
      </section>

      {digest ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <Card className="p-5">
              <SectionTitle icon={<Sparkles className="h-4 w-4 text-accent" />}>Fókusz</SectionTitle>
              <ol className="grid gap-2 sm:grid-cols-2">
                {digest.focus.map((f, i) => (
                  <li key={i} className="stagger flex gap-3 rounded-2xl glass-strong p-3 text-[15px] leading-snug" style={{ animationDelay: `${i * 60}ms` }}>
                    <span className={cx("grid h-9 w-9 shrink-0 place-items-center rounded-2xl font-display text-lg font-semibold", ["bg-rose-100 text-rose-600", "bg-amber-100 text-amber-700", "bg-sky-100 text-sky-700", "bg-violet-100 text-violet-700", "bg-emerald-100 text-emerald-700"][i % 5])}>
                      {i + 1}
                    </span>
                    <span className="pt-1">{f}</span>
                  </li>
                ))}
              </ol>
            </Card>

            <Card className="p-5">
              <SectionTitle icon={<Icon name="calendar" className="h-5 w-5" />} action={<Link href="/naptar" className="text-xs font-medium text-muted hover:text-ink">Naptár →</Link>}>
                A hét terhelése
              </SectionTitle>
              <WeekLoadChart days={loadDays} />
            </Card>

            <Card className="p-5">
              <SectionTitle icon={<Lightbulb className="h-4 w-4" />}>Javasolt lépések</SectionTitle>
              {digest.suggested_actions.length ? (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {digest.suggested_actions.map((a, i) => {
                    const item = linked.find((l) => l.id === a.item_id);
                    return (
                      <li key={i} className={cx("stagger flex flex-col gap-2 rounded-2xl glass-strong p-4", item?.status === "done" && "opacity-60")} style={{ animationDelay: `${i * 60}ms` }}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex items-center gap-2.5 font-medium text-ink">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft/70 text-accent">{ACTION_ICON[a.kind] ?? <Sparkles className="h-4 w-4" />}</span>
                            {a.title}
                          </span>
                          <Pill tone={URGENCY[a.urgency].tone}>{URGENCY[a.urgency].label}</Pill>
                        </div>
                        <p className="text-sm leading-snug text-muted">{a.why}</p>
                        <div className="mt-auto flex flex-wrap gap-3 text-xs">
                          {a.email_id && (
                            <a href={gmailUrl(a.email_id, ctx.account)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-ink-2 hover:text-ink">
                              <Mail className="h-3.5 w-3.5" /> Levél megnyitása
                            </a>
                          )}
                          {item && item.status !== "done" && (
                            <StatusButton id={item.id} status="done" className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300">
                              Kész
                            </StatusButton>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted">Ma nincs külön javaslat.</p>
              )}
            </Card>

            <Card className="p-5">
              <SectionTitle icon={<BookOpen className="h-4 w-4" />}>Olvasnivaló</SectionTitle>
              {reading.length ? (
                <ul className="divide-y divide-line">
                  {reading.map((r) => (
                    <li key={r.id} className="flex gap-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted">
                          {r.sourceContact ?? r.meta?.readingSource ?? "hírlevél"}
                          {r.meta?.minutes ? ` · ${r.meta.minutes} perc` : ""}
                        </p>
                        <a href={safeHref(r.url) ?? (r.sourceEmailId ? gmailUrl(r.sourceEmailId, ctx.account) : "#")} target="_blank" rel="noreferrer" className="mt-0.5 block font-display text-lg font-semibold leading-snug hover:text-accent">
                          {r.title}
                        </a>
                        {r.meta?.why && <p className="mt-1 text-sm leading-snug text-ink-2">{String(r.meta.why)}</p>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-2">
                        {safeHref(r.url) && (
                          <a href={safeHref(r.url)} target="_blank" rel="noreferrer" className="rounded-full p-2 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Megnyitás">
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                        {r.status === "open" ? (
                          <StatusButton id={r.id} status="done" className="rounded-full px-2.5 py-1 text-xs font-medium text-ink-2 ring-1 ring-line ring-inset hover:bg-surface-2">
                            Elolvastam
                          </StatusButton>
                        ) : (
                          <Pill tone="emerald">olvasva</Pill>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">A hírlevelekből még nem került ki olvasnivaló.</p>
              )}
            </Card>
          </div>

          <div className="space-y-6">
            {training.plan && (
              <Card className="p-4">
                <SectionTitle icon={<Icon name="runner" className="h-5 w-5" />}>Edzés</SectionTitle>
                <TrainingToday plan={training.plan} activities={training.activities} done={training.done} today={today} nowHH={`${toLocal().time.slice(0, 2)}:00`} forecast={forecast} className="mb-0" />
              </Card>
            )}

            {soon.length > 0 && (
              <Card className="p-5">
                <SectionTitle icon={<Icon name="card" className="h-5 w-5" />} action={<Link href="/befizetesek" className="text-xs font-medium text-muted hover:text-ink">Mind →</Link>}>
                  Fizetnivaló 3 héten belül
                </SectionTitle>
                <AmountBars
                  rows={soon.map((i) => ({
                    key: i.id,
                    label: i.title,
                    sub: i.date ? (i.date < today ? "lejárt" : huDate(i.date)) : "nincs határidő",
                    value: i.amount ?? 0,
                    display: formatHuf(i.amount ?? 0, i.currency ?? "HUF"),
                  }))}
                />
              </Card>
            )}

            {mails.length > 0 && (
              <Card className="p-5">
                <SectionTitle icon={<Icon name="mail" className="h-5 w-5" />} action={<Link href="/atnezendo" className="text-xs font-medium text-muted hover:text-ink">Levelek →</Link>}>
                  Postaláda, 24 óra
                </SectionTitle>
                <SegmentedBar
                  label="Levelek az elmúlt 24 órában"
                  parts={[
                    { label: "Fontos (iskola, pénz)", value: important, color: "#257de0", dark: true },
                    { label: "Hírlevél, reklám", value: bulk, color: "#f2a600" },
                    { label: "Egyéb", value: otherMail, color: "#d6d3d1" },
                  ]}
                />
              </Card>
            )}

            <Card className="p-5">
              <SectionTitle icon={<Telescope className="h-4 w-4" />}>Előre tekintve</SectionTitle>
              {digest.week_ahead_groups?.length ? (
                <div className="space-y-4">
                  {[...digest.week_ahead_groups]
                    // family order first, then anything else, "csalad" (whole family) last
                    .sort((a, b) => rankGroup(a.key, ctx.kids) - rankGroup(b.key, ctx.kids))
                    .map((g) => {
                      const kid = ctx.kids.find((k) => k.id === g.key);
                      return (
                        <div key={g.key}>
                          <p className="mb-1.5 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted">
                            <span className={cx("h-2 w-2 rounded-full", kid ? KID_STYLES[kid.color].dot : "bg-stone-400")} />
                            {kid?.name ?? (g.key === "csalad" ? "Család" : g.key.charAt(0).toUpperCase() + g.key.slice(1))}
                          </p>
                          <ul className="space-y-1 text-sm leading-snug text-ink-2">
                            {g.lines.map((l, i) => (
                              <li key={i} className="flex gap-2">
                                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-line" />
                                {l}
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                </div>
              ) : (
                <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{digest.week_ahead}</p>
              )}
            </Card>

            {digest.family_tip && (
              <Card className="bg-gradient-to-br from-amber-50 to-transparent p-5 dark:from-amber-950/30">
                <SectionTitle icon={<Lightbulb className="h-4 w-4 text-amber-600" />}>Családi tipp</SectionTitle>
                <p className="text-[15px] leading-relaxed text-ink-2">{digest.family_tip}</p>
              </Card>
            )}

            <Card className="p-5">
              <SectionTitle icon={<Headphones className="h-4 w-4" />}>Podcastok</SectionTitle>
              {!spotify.connected && (
                <p className="mb-3 text-xs text-muted">
                  {spotify.configured ? (
                    <>
                      Kösd össze a Spotify-t a <Link href="/beallitasok" className="underline">Beállításokban</Link>, és egy kattintással a listádra kerülnek.
                    </>
                  ) : (
                    "Spotify-kapcsolat nélkül is megnyithatod az epizódot."
                  )}
                </p>
              )}
              {podcasts.length ? (
                <ul className="space-y-4">
                  {podcasts.map((p) => (
                    <li key={p.id} className="rounded-2xl glass-strong p-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-700 dark:text-fuchsia-300">{p.meta?.show ?? p.sourceContact}</p>
                      <p className="mt-0.5 font-medium leading-snug">{p.title}</p>
                      {p.meta?.why && <p className="mt-1 text-sm leading-snug text-muted">{String(p.meta.why)}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {p.meta?.worthy && <Pill tone="violet">ajánlott</Pill>}
                        <SpotifyButton
                          id={p.id}
                          added={Boolean(p.meta?.spotifyAddedAt)}
                          enabled={spotify.connected}
                          fallbackUrl={String(p.meta?.spotifyUrl ?? "") || spotifySearchUrl(String(p.meta?.spotifyQuery ?? p.meta?.spotify_query ?? p.title))}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">Nincs új podcast-ajánló.</p>
              )}
            </Card>

            {unsub.length > 0 && (
              <Card className="p-5">
                <SectionTitle icon={<MailX className="h-4 w-4" />}>Postafiók-higiénia</SectionTitle>
                <p className="mb-2 text-xs text-muted">Ezektől sok levél jön, de szinte sosem nyitod meg – érdemes lehet leiratkozni.</p>
                <ul className="space-y-1.5 text-sm">
                  {unsub.map((u) => (
                    <li key={u.email} className="flex justify-between gap-2">
                      <span className="truncate">{u.name}</span>
                      <span className="shrink-0 text-xs text-muted">
                        {u.unread}/{u.total} olvasatlan
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {pastDigests.length > 1 && (
              <Card className="p-5">
                <SectionTitle>Korábbi napok</SectionTitle>
                <div className="flex flex-wrap gap-2">
                  {pastDigests.map((d) => (
                    <Link key={d.date} href={`/napi?date=${d.date}`} className={cx("rounded-full px-3 py-1 text-xs ring-1 ring-inset", d.date === (digest?.date ?? date) ? "bg-ink text-surface ring-ink" : "ring-line text-ink-2")}>
                      {huDate(d.date)}
                    </Link>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      ) : (
        <EmptyState icon={<Sparkles className="h-7 w-7" />} title="Nincs összefoglaló erre a napra">
          {anyDone.length ? "Nyomd meg az Újragenerálás gombot." : "Az első szinkron után reggelente automatikusan elkészül."}
        </EmptyState>
      )}
    </div>
  );
}

function Tile({ icon, tint, value, label }: { icon: IconName; tint: string; value: string; label: string }) {
  return (
    <div className="stagger glass rounded-3xl p-3.5">
      <span className={cx("grid h-10 w-10 place-items-center rounded-2xl", tint)}>
        <Icon name={icon} className="icon-float h-6 w-6" />
      </span>
      <p className="mt-2 truncate font-display text-2xl font-semibold leading-none tabular-nums text-stone-900">{value}</p>
      <p className="mt-1 truncate text-xs text-stone-500">{label}</p>
    </div>
  );
}
