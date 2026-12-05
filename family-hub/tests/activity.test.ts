import { describe, expect, it } from "vitest";

process.env.PGLITE_DIR = "memory://";

describe("activity log + undo", async () => {
  const { insertItem, updateItem, getItem, deleteItem } = await import("@/lib/items/repo");
  const { snapshot, logActivity, restoreBefore, markUndone, getActivity, listActivity } = await import("@/lib/activity");

  it("restores an edited item to its exact previous state", async () => {
    const item = await insertItem({ type: "payment", area: "school", title: "Menza", amount: 7137, currency: "HUF", status: "open" });
    const before = await snapshot([item.id]);
    await updateItem(item.id, { status: "done", paidAt: new Date(), completedAt: new Date(), priority: "high" });

    const id = await logActivity({ action: "paid", itemIds: [item.id], outcome: { ok: true, tone: "ok", title: "Fizetve: Menza", lines: [] }, before });
    const a = await getActivity(id);
    expect(a?.undoable).toBe(true);

    const { restored, removed } = await restoreBefore(a!.before as Record<string, Record<string, unknown> | null>);
    expect(restored).toEqual([item.id]);
    expect(removed).toEqual([]);
    const back = await getItem(item.id);
    expect(back?.status).toBe("open");
    expect(back?.paidAt).toBeNull();
    expect(back?.priority).toBe("normal");
    expect(back?.amount).toBe(7137);

    await markUndone(id);
    expect((await getActivity(id))?.undoneAt).toBeInstanceOf(Date);
  });

  it("undo of a creation reports the new item for removal; undo of a deletion brings it back", async () => {
    const created = await insertItem({ type: "task", area: "home", title: "Új teendő" });
    const r1 = await restoreBefore({ [created.id]: null });
    expect(r1.removed.map((i) => i.id)).toEqual([created.id]);

    const doomed = await insertItem({ type: "task", area: "home", title: "Törlendő", kidIds: ["lili"] });
    const before = await snapshot([doomed.id]);
    await deleteItem(doomed.id);
    expect(await getItem(doomed.id)).toBeNull();
    const r2 = await restoreBefore(before);
    expect(r2.restored).toEqual([doomed.id]);
    const again = await getItem(doomed.id);
    expect(again?.title).toBe("Törlendő");
    expect(again?.kidIds).toEqual(["lili"]);
    expect(again?.createdAt).toBeInstanceOf(Date);
  });

  it("is not undoable without a before-state and lists newest first", async () => {
    const id = await logActivity({ action: "undo", itemIds: [], outcome: { ok: true, tone: "info", title: "Visszavonva", lines: [] }, before: null });
    expect((await getActivity(id))?.undoable).toBe(false);
    const list = await listActivity({ limit: 10 });
    expect(list[0].id).toBe(id);
  });
});
