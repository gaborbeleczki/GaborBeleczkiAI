"use client";

import { useState, useTransition } from "react";
import { Apple, Loader2, RefreshCw, Unplug } from "lucide-react";
import { connectICloudAccount, disconnectICloudAccount, refreshICloudAccount, toggleICloudCalendar } from "@/lib/actions";
import { useFeedback } from "@/components/feedback/Feedback";
import { cx } from "@/lib/ui";

export type ICloudParentView = {
  owner: string;
  label: string;
  color: string;
  account: {
    appleId: string;
    connectedAt: string;
    lastError: string | null;
    calendars: { url: string; name: string; color: string | null; enabled: boolean }[];
  } | null;
};

const field = "w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink outline-none focus:border-ink-2/40";

/** One parent's iCloud calendar: connect with an app-specific password, pick calendars, disconnect. */
export function ICloudParent({ p }: { p: ICloudParentView }) {
  const fb = useFeedback();
  const [pending, start] = useTransition();
  const [appleId, setAppleId] = useState("");
  const [password, setPassword] = useState("");
  const a = p.account;

  return (
    <div className="rounded-2xl p-4 ring-1 ring-line ring-inset">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.color }} />
          {p.label} iCloud-naptára
        </p>
        {a && (
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={pending}
              onClick={() => start(async () => fb.show(await refreshICloudAccount(p.owner)))}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-line ring-inset hover:bg-surface-2"
              title="Naptárlista frissítése"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Lista
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm(`Leválasztod ${p.label} iCloud-naptárát? A tárolt jelszót töröljük.`)) start(async () => fb.show(await disconnectICloudAccount(p.owner)));
              }}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-red-200 ring-inset hover:bg-red-50 dark:text-red-300 dark:ring-red-900"
            >
              <Unplug className="h-3.5 w-3.5" /> Leválasztás
            </button>
          </div>
        )}
      </div>

      {a ? (
        <>
          <p className="mb-2 text-xs text-muted">
            Apple ID: <b className="text-ink-2">{a.appleId}</b> · csak olvasás
          </p>
          {a.lastError && <p className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-200">Legutóbbi hiba: {a.lastError}</p>}
          <ul className="space-y-1.5">
            {a.calendars.map((c) => (
              <li key={c.url}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    defaultChecked={c.enabled}
                    disabled={pending}
                    onChange={(e) => {
                      const on = e.target.checked;
                      start(async () => fb.show(await toggleICloudCalendar(p.owner, c.url, on)));
                    }}
                    className="h-4 w-4 accent-current"
                  />
                  <span className="h-2 w-2 rounded-full" style={{ background: c.color ?? "#a8a29e" }} />
                  {c.name}
                </label>
              </li>
            ))}
            {!a.calendars.length && <li className="text-sm text-muted">Nincs eseményeket tartalmazó naptár ebben a fiókban.</li>}
          </ul>
        </>
      ) : (
        <form
          className="space-y-2"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await connectICloudAccount(p.owner, appleId, password);
              fb.show(r);
              if (r.ok) setPassword("");
            });
          }}
        >
          <input className={field} type="email" inputMode="email" placeholder="Apple ID (e-mail)" value={appleId} onChange={(e) => setAppleId(e.target.value)} required autoComplete="off" />
          <input
            className={cx(field, "font-mono tracking-wider")}
            type="password"
            placeholder="abcd-efgh-ijkl-mnop"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            aria-label="Alkalmazásspecifikus jelszó"
          />
          <button type="submit" disabled={pending} className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-surface">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Apple className="h-4 w-4" />} Összekapcsolás
          </button>
        </form>
      )}
    </div>
  );
}
