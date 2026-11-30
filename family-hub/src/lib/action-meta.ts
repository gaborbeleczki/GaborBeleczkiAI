import type { IconName } from "@/components/icons/pastel";

/** Visual identity of each kind of action – shared by Előzmények and the home page. Pastel by design. */
export type ActionKind =
  | "done"
  | "paid"
  | "calendar"
  | "reschedule"
  | "later"
  | "waiting"
  | "star"
  | "ack"
  | "dismiss"
  | "delete"
  | "create"
  | "edit"
  | "reopen"
  | "undo"
  | "auto";

export const ACTION_META: Record<ActionKind, { label: string; icon: IconName; tile: string; text: string }> = {
  done: { label: "Kész", icon: "check", tile: "bg-emerald-100", text: "text-emerald-700" },
  paid: { label: "Fizetve", icon: "card", tile: "bg-teal-100", text: "text-teal-700" },
  calendar: { label: "Naptárba", icon: "calendar", tile: "bg-sky-100", text: "text-sky-700" },
  reschedule: { label: "Áthelyezve", icon: "reschedule", tile: "bg-indigo-100", text: "text-indigo-700" },
  later: { label: "Később", icon: "clock", tile: "bg-violet-100", text: "text-violet-700" },
  waiting: { label: "Várakozik", icon: "hourglass", tile: "bg-amber-100", text: "text-amber-700" },
  star: { label: "Fontos", icon: "star", tile: "bg-yellow-100", text: "text-yellow-700" },
  ack: { label: "Jóváhagyva", icon: "badge", tile: "bg-lime-100", text: "text-lime-700" },
  dismiss: { label: "Elvetve", icon: "cross", tile: "bg-rose-100", text: "text-rose-700" },
  delete: { label: "Törölve", icon: "trash", tile: "bg-rose-100", text: "text-rose-700" },
  create: { label: "Létrehozva", icon: "plus", tile: "bg-fuchsia-100", text: "text-fuchsia-700" },
  edit: { label: "Szerkesztve", icon: "edit", tile: "bg-slate-100", text: "text-slate-700" },
  reopen: { label: "Újranyitva", icon: "reopen", tile: "bg-orange-100", text: "text-orange-700" },
  undo: { label: "Visszavonás", icon: "undo", tile: "bg-stone-100", text: "text-stone-600" },
  auto: { label: "Levélből", icon: "mail", tile: "bg-purple-100", text: "text-purple-700" },
};

export function actionMeta(a: string) {
  return ACTION_META[(a in ACTION_META ? a : "edit") as ActionKind];
}

export const HISTORY_FILTERS: { key: string; label: string; actions: string[] }[] = [
  { key: "", label: "Mind", actions: [] },
  { key: "kesz", label: "Kész", actions: ["done"] },
  { key: "fizetve", label: "Fizetve", actions: ["paid"] },
  { key: "naptar", label: "Naptár", actions: ["calendar"] },
  { key: "idozites", label: "Időzítés", actions: ["reschedule", "later", "waiting"] },
  { key: "elvetve", label: "Elvetve", actions: ["dismiss", "delete"] },
  { key: "uj", label: "Új tételek", actions: ["create", "auto"] },
  { key: "egyeb", label: "Egyéb", actions: ["star", "ack", "edit", "reopen", "undo"] },
];
