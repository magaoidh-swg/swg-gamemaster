// The web gift lists' request ids (#392): a promise awaiting a grant's result shows the request it was sent as, whether
// the grant was one by hand (its claim) or an owed reward's try (its ledger row, drivers/swg-source/earned.ts).
import { describe, expect, it } from "vitest";
import { giftsWithRequests } from "./gifts.ts";
import { openStore } from "./store.ts";

describe("giftsWithRequests", () => {
  it("names the request of a grant by hand's claim and of an owed reward's try marked sent, and of nothing else", async () => {
    const store = await openStore({});
    try {
      const ts = "2026-12-16T12:00:00.000Z";
      const gift = { ts, role: "service", client: "", player: "kira", kind: "credits", amount: 100, value: 100, source: "quest" as const, state: "promised" as const, text: "" };
      const byHand = await store.addGift(gift);
      const sent = await store.addGift(gift);
      const unsent = await store.addGift(gift);
      const paid = await store.addGift({ ...gift, state: "given" });
      await store.kvSet("grant:unsettled:kira:credits::100", JSON.stringify({ id: "hand-1", promise: byHand }));
      await store.kvSet("earned:kira:chronicle:700:0", JSON.stringify({ state: "paying", attempt: { id: "owed-1", sent: ts }, from: { promise: sent } }));
      await store.kvSet("earned:kira:chronicle:700:1", JSON.stringify({ state: "paying", attempt: { id: "owed-2" }, from: { promise: unsent } }));
      await store.kvSet("earned:kira:chronicle:700:2", JSON.stringify({ state: "paid", attempt: { id: "owed-3", sent: ts }, from: { promise: paid } }));
      const shown = await giftsWithRequests(store, await store.gifts({ player: "kira", states: ["promised", "given"] }));
      expect(Object.fromEntries(shown.map((g) => [g.n, g.unsettledRequest ?? null]))).toEqual({ [byHand]: "hand-1", [sent]: "owed-1", [unsent]: null, [paid]: null });
    } finally {
      await store.close();
    }
  });
});
