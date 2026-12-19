// The store behind stories and the activity log: the same behaviour on SQLite (a file, and
// memory) and on PostgreSQL. The PostgreSQL run needs TEST_DATABASE_URL; CI provides one.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { checkDraft } from "./content-check.ts";
import { checkContent } from "./content.ts";
import { describeUrl, MIGRATION_IDS, numbered, openStore, RETIRED_KINDS, SCHEMA_VERSION, sharedStore, storyId, waitForStore, STORY_ID, type Content, type ContentKind, type ContentState, type Store } from "./store.ts";
import { laneOf, TURN_LIMITS_DEFAULT } from "./turns.ts";
import type { TellName } from "./route.ts";
import { OFFICIAL, rulesetFrom, TESTING } from "./ruleset.ts";

const BRIEF = "For: kira, smuggler 34. Here: Mos Eisley. Premise: a farmer is being bled by raiders.";
const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

it.each(["57P03", "ENOTFOUND"])("retries PostgreSQL startup error %s and fails immediately on permanent errors", async (code) => {
  const store = await openStore({});
  try {
    let attempts = 0;
    const opened = waitForStore(async () => {
      if (++attempts === 1) throw Object.assign(new Error("database is starting up"), { code });
      return store;
    });
    expect(attempts).toBe(1);
    await expect(opened).resolves.toBe(store);
    expect(attempts).toBe(2);
    await expect(waitForStore(async () => {
      throw Object.assign(new Error("password authentication failed"), { code: "28P01" });
    })).rejects.toThrow("password authentication failed");
  } finally {
    await store.close();
  }
});

function behaves(name: string, open: () => Promise<Store>, reopen?: () => Promise<Store>) {
  describe(name, () => {
    const stores: Store[] = [];
    const get = async () => {
      const s = await open();
      stores.push(s);
      return s;
    };
    afterAll(async () => {
      for (const s of stores) await s.close().catch(() => undefined);
    });
    // ids and players are unique to this run, so a shared database can be reused
    const id = `the-well-${run}`;
    const player = `kira${run}`;

    it("targets story starts by player and plan, and current arc phases by the story they name", async () => {
      const s = await get();
      const now = "2026-12-17T09:00:00.000Z";
      const arc = `names-${run}`;
      const start = { player, plan: id, ts: now, version: 1, role: "gamemaster", client: `story-test-${run}`, caller: "{}", value: 2000 };
      expect(await s.reserveStoryStart(start)).toBe(true);
      expect(await s.reserveStoryStart(start)).toBe(false);
      expect(await s.budgetGiftSum({ player }, start, now)).toBe(0);
      expect(await s.budgetGiftSum({ player, since: "2026-12-18T00:00:00.000Z" }, undefined, "2026-12-18T12:00:00.000Z")).toBe(2000);
      expect(await s.budgetGiftSum({ player }, undefined, "2026-12-24T09:00:00.000Z")).toBe(0);
      const rehearsal = { story: `rh-${run}`, content: id, player, state: "running" };
      await s.saveStoryRun(rehearsal, "{}");
      expect(await s.queuedStoryStarts(player)).toMatchObject([{ plan: id, value: 2000 }]);
      await s.saveStoryRun({ ...rehearsal, state: "done" }, "{}");
      expect(await s.queuedStoryStarts(player)).toHaveLength(1);
      const story = { story: `run-${run}`, content: id, player, state: "running" };
      await s.saveStoryRun(story, "{}");
      expect(await s.activeStoryRuns(player, id)).toEqual([story.story]);
      expect(await s.activeStoryRuns(player, "another-plan")).toEqual([]);
      expect(await s.queuedStoryStarts(player)).toEqual([]);
      await s.useStoryReservation(story.story, 1500);
      expect(await s.budgetGiftSum({ role: start.role, client: start.client, agent: null })).toBe(500);
      await s.saveStoryRun({ ...story, state: "done" }, '{"state":"done"}');
      await s.saveStoryRun(story, '{"state":"running"}');
      expect(await s.storyRunData(story.story)).toBe('{"state":"done"}');
      expect(await s.activeStoryRuns(player, id)).toEqual([]);
      expect(await s.budgetGiftSum({ player })).toBe(0);

      const entry = { id: arc, kind: "arc" as const, title: "Names", summary: "Arc.", text: "Arc.", author: "human" as const };
      await s.saveContent({ ...entry, data: JSON.stringify({ phases: [{ stories: [id] }, { stories: ["another-plan"] }] }) }, "operator", now);
      await s.startArcRun(arc, now);
      expect((await s.arcRunsNamingStory(id)).map((r) => r.arc)).toEqual([arc]);
      await s.updateArcRun(arc, { phase: 1, state: "suspended" }, now);
      expect(await s.arcRunsNamingStory(id)).toEqual([]);
      await s.saveContent({ ...entry, data: JSON.stringify({ phases: [{}, { stories: [id] }] }) }, "operator", now);
      expect(await s.arcRunsNamingStory(id)).toMatchObject([{ arc, phase: 1, state: "suspended" }]);
      for (const phases of [null, "bad", { stories: [id] }, [null, "bad", { stories: id }, { stories: { plan: id } }]]) {
        await s.saveContent({ ...entry, data: JSON.stringify({ phases }) }, "operator", now);
        expect(await s.arcRunsNamingStory(id)).toEqual([]);
      }
      await s.saveContent({ ...entry, data: JSON.stringify({ phases: [{ stories: [id, 549, {}] }] }) }, "operator", now);
      await s.updateArcRun(arc, { phase: 0 }, now);
      expect(await s.arcRunsNamingStory(id)).toMatchObject([{ arc, phase: 0 }]);
      expect(await s.arcRunsNamingStory("549")).toEqual([]);
    });

    if (reopen) it.each(["character", "agent", "arc"] as const)("admits one concurrent %s budget reservation across connections", async (scope) => {
      const first = await get();
      const second = await reopen();
      stores.push(second);
      const ts = "2026-12-17T09:00:00.000Z";
      const start = { player: player + scope, plan: id + scope, ts, version: 1, role: "gamemaster", client: "", caller: "{}", value: 2000 };
      const challenger = { ...start, plan: start.plan + "-two", player: scope === "character" ? start.player : start.player + "two" };
      const arc = "race-" + run;
      const agent = "race-" + run;
      const shared = scope === "arc" ? { arc } : scope === "agent" ? { agent } : {};
      const limits = scope === "arc" ? { arc: 3000 } : scope === "agent" ? { agentDay: 3000 } : { characterDay: 3000 };
      const results = await Promise.all([
        first.reserveStoryStart({ ...start, ...shared }, limits),
        second.reserveStoryStart({ ...challenger, ...shared }, limits),
      ]);
      expect(results.sort()).toEqual([false, true]);
    });

    // #392: what is owed is written in one store step. Two services on one store (two connections) check a budget and
    // reserve in it: one of two that each fit alone, and not both, is written (S4). A step that fails writes nothing.
    if (reopen) it("runs one store step at a time across connections, and a failed step writes nothing (#392)", async () => {
      const first = await get();
      const second = await reopen();
      stores.push(second);
      const arc = "atomic-" + run;
      const ts = "2026-12-17T09:00:00.000Z";
      const gift = (value: number) => ({ ts, role: "service", client: "", player: player + "atomic", kind: "credits", amount: value, value, source: "arc" as const, arc, ref: `payout:${run}`, state: "promised" as const, text: "" });
      const reserve = (s: Store) =>
        s.atomically([`arc:${arc}`], async (tx) => {
          const spent = await tx.budgetGiftSum({ arc }, undefined, ts);
          // the other connection's step gets every chance to run between the check and the write
          await new Promise((r) => setTimeout(r, 50));
          if (spent + 2000 > 3000) return false;
          await tx.addGift(gift(2000));
          return true;
        });
      expect((await Promise.all([reserve(first), reserve(second)])).sort()).toEqual([false, true]);
      expect(await first.budgetGiftSum({ arc }, undefined, ts)).toBe(2000);
      // a step that fails part way: its gift and its row are not written
      await expect(first.atomically([`arc:${arc}`], async (tx) => {
        await tx.addGift(gift(500));
        await tx.kvSet(`atomic:${run}`, "x");
        throw new Error("the store failed");
      })).rejects.toThrow("the store failed");
      expect(await first.budgetGiftSum({ arc }, undefined, ts)).toBe(2000);
      expect(await second.kvGet(`atomic:${run}`)).toBeUndefined();
      // the store outside a step goes on as before after it
      await second.kvSet(`atomic:${run}`, "y");
      expect(await first.kvGet(`atomic:${run}`)).toBe("y");
    });

    it("closes a pending payout once, and raises a promise only within the day of whoever it was promised for (#392)", async () => {
      const s = await get();
      const ts = "2026-12-17T09:00:00.000Z";
      const since = "2026-12-17T00:00:00.000Z";
      const arc = "close-" + run;
      expect(await s.addPayout({ player: player + "close", arc, phase: 0, rewards: "[]" }, ts)).toBe(true);
      const [due] = await s.payouts({ arc, pending: true });
      expect(await s.closePayout(due!.n, "written as owed", ts)).toBe(true);
      expect(await s.closePayout(due!.n, "written as owed", ts)).toBe(false);
      expect(await s.payouts({ arc, pending: true })).toEqual([]);
      // the agent's day: 2,500 given already, a promise of 100 made for it; raised to 900 it would be 3,400 of 3,000 (S6)
      const agent = "raise-" + run;
      const who = player + "raise";
      const row = (value: number, state: "given" | "promised") => ({ ts, role: "gamemaster", client: "", agent, player: who, kind: "credits", amount: value, value, source: "quest" as const, state, text: "" });
      await s.addGift(row(2500, "given"));
      const n = await s.addGift(row(100, "promised"));
      expect(await s.raisePromise(n, 900, { agentDay: { since, most: 3000 } }, ts)).toBe(false);
      expect(await s.raisePromise(n, 400, { agentDay: { since, most: 3000 } }, ts)).toBe(true);
      expect((await s.gifts({ player: who, states: ["promised"] }))[0]?.value).toBe(400);
      // a person's own grant counts in no agent's day: its promise is held only by the other limits
      const own = await s.addGift({ ...row(100, "promised"), agent: undefined, person: "operator" });
      expect(await s.raisePromise(own, 900, { agentDay: { since, most: 3000 } }, ts)).toBe(true);
    });

    it("counts an offer's whole reservation until quests take it over, or it expires or is refused", async () => {
      const s = await get();
      const now = "2026-12-17T09:00:00.000Z";
      const expires = "2026-12-17T09:10:00.000Z";
      const arc = "offers-" + run;
      const start = { player, plan: id, offer: "qo-" + run, arc, ts: now, expires, version: 1, role: "service", client: "", caller: "{}", value: 2400 };
      const spent = (at = now) => s.budgetGiftSum({ arc }, undefined, at);
      expect(await s.reserveStoryStart(start, { arc: 3000 })).toBe(true);
      expect(await s.reserveStoryStart({ ...start, player: player + "two", offer: start.offer + "two" }, { arc: 3000 })).toBe(false);
      expect(await s.queuedStoryStarts(player)).toEqual([]);
      expect(await s.dropStoryStart(player, id)).toBe(false);
      expect(await spent()).toBe(2400);
      expect(await spent(expires)).toBe(0);
      expect(await s.reserveStoryStart(start, { arc: 3000 })).toBe(true); // resumed by the same question
      expect(await s.dropStoryStart(player, id, start.offer)).toBe(true); // refused before admission
      expect(await spent()).toBe(0);

      expect(await s.reserveStoryStart(start, { arc: 3000 })).toBe(true);
      const story = { story: "offered-" + run, content: id, player, state: "running" };
      await s.saveStoryRun(story, JSON.stringify({ offer: start.offer }));
      expect(await spent(expires)).toBe(2400); // an admitted run outlives the Yes
      expect(await s.dropStoryStart(player, id, start.offer)).toBe(false);
      await s.useStoryReservation(story.story, 700);
      expect(await spent()).toBe(1700);
      await s.saveStoryRun({ ...story, state: "abandoned" }, "{}");
      expect(await spent()).toBe(0);
    });

    it("lists every character of a phase's ledger once, past the 2000 newest lines (#396's countdown bar)", async () => {
      const s = await get();
      const arc = `crowd-${run}`;
      const ts = "2026-12-17T09:00:00.000Z";
      // the oldest line is the only one of its character; 2100 newer lines of one busy character bury it
      await s.addParticipation({ ts, arc, phase: 0, player: `first${run}`, what: "count", amount: 1, text: "" });
      await s.addParticipation({ ts, arc, phase: 1, player: `later${run}`, what: "count", amount: 1, text: "" });
      for (let i = 0; i < 2100; i++) await s.addParticipation({ ts, arc, phase: 0, player: `busy${run}`, what: "count", amount: 1, text: "" });
      expect((await s.participation({ arc, phase: 0, limit: 5000 })).some((p) => p.player === `first${run}`)).toBe(false);
      expect((await s.ledgerPlayers(arc, 0)).sort()).toEqual([`busy${run}`, `first${run}`].sort());
      expect(await s.ledgerPlayers(arc, 1)).toEqual([`later${run}`]);
      expect(await s.ledgerPlayers(arc, 2)).toEqual([]);
    }, 60_000);

    it("pages an arc's ledger in the service (#489): a row for each character and phase, its payout's state, notes found by the text", async () => {
      const s = await get();
      const arc = `ledger-${run}`;
      const ts = "2026-12-17T09:00:00.000Z";
      // twelve characters, one line each, and a second line with a note for one of them: one row each all the same
      for (let i = 0; i < 12; i++) await s.addParticipation({ ts, arc, phase: i % 2, player: `hero${i}${run}`, what: "count", amount: 2, text: "" });
      await s.addParticipation({ ts, arc, phase: 1, player: `hero5${run}`, what: "count", amount: 3, text: "Held the PASS" });
      await s.addPayout({ player: `hero0${run}`, arc, phase: 0, rewards: "[]" }, ts);
      await s.addPayout({ player: `hero2${run}`, arc, phase: 0, rewards: "[]" }, ts);
      await s.markPayoutPaid((await s.payouts({ arc, player: `hero2${run}` }))[0]!.n, "NOT paid: the arc's budget is spent", ts);
      // a cut payout says "not paid" in lower case, which SQLite's `like` would take for a problem's "NOT paid"
      await s.addPayout({ player: `hero3${run}`, arc, phase: 1, rewards: "[]" }, ts);
      await s.markPayoutPaid((await s.payouts({ arc, player: `hero3${run}` }))[0]!.n, "1335 credits paid, cut to the reward table for level 5: 18,665 of 20,000 credits not paid: the reward table allows 1,335 at level 5", ts);
      await s.addPayout({ player: `hero4${run}`, arc, phase: 0, rewards: "[]" }, ts);
      await s.markPayoutPaid((await s.payouts({ arc, player: `hero4${run}` }))[0]!.n, "item_stimpack_a_02_01 NOT paid (the game refused it)", ts);
      const seen = [];
      for (let offset = 0; offset < 12; offset += 5) seen.push(...(await s.ledgerPage({ arc }, {}, { offset, limit: 5, sort: { by: "counted", dir: "desc" } })).rows);
      expect(new Set(seen.map((r) => r.n)).size).toBe(12);
      expect(seen[0]).toMatchObject({ player: `hero5${run}`, amount: 5, entries: 2 });
      expect(seen.slice(1).every((r) => r.amount === 2 && r.entries === 1)).toBe(true);
      expect(await s.ledgerPage({ arc }, { phase: 1 }, { offset: 0, limit: 25 })).toMatchObject({ matched: 6, total: 12 });
      expect(await s.ledgerPage({ arc }, {}, { offset: 0, limit: 25, q: "pass" })).toMatchObject({ matched: 1, rows: [{ player: `hero5${run}`, phase: 1, notes: ["Held the PASS"] }] });
      expect((await s.ledgerPage({ arc }, { paid: "over" }, { offset: 0, limit: 25 })).rows.map((r) => r.player)).toEqual([`hero2${run}`]);
      expect((await s.ledgerPage({ arc }, { paid: "cut" }, { offset: 0, limit: 25 })).rows.map((r) => r.player)).toEqual([`hero3${run}`]);
      expect((await s.ledgerPage({ arc }, { paid: "problem" }, { offset: 0, limit: 25 })).rows.map((r) => r.player)).toEqual([`hero4${run}`]);
      expect((await s.ledgerPage({ arc, player: `HERO0${run}` }, {}, { offset: 0, limit: 25 })).rows).toMatchObject([{ paid: "owed", payout: { rewards: "[]" } }]);
      expect(await s.ledgerChoices({ arc })).toEqual({
        phase: [
          { value: "1", count: 6 },
          { value: "2", count: 6 },
        ],
        paid: [
          { value: "none", count: 8 },
          { value: "cut", count: 1 },
          { value: "over", count: 1 },
          { value: "owed", count: 1 },
          { value: "problem", count: 1 },
        ],
      });
    });

    it("pages the calls in the service (#455): rows of one moment are neither repeated nor skipped, and the filters and sorts reach the whole record", async () => {
      const s = await get();
      const who = `page${run}`;
      const scope = { player: who };
      const ts = "2026-12-17T09:00:00.000Z";
      const agent = `a-${run.slice(-8).padStart(8, "0")}`;
      await s.addAgent({ id: agent, name: `Scribe ${run}`, role: "support", tokenHash: `none:${agent}` }, ts);
      expect(await s.callsPage(scope, {}, { offset: 0, limit: 25 })).toEqual({ rows: [], offset: 0, matched: 0, total: 0 });
      // 53 calls of one moment: the time ties, the number does not
      for (let i = 0; i < 53; i++) {
        await s.recordCall({
          ts,
          role: i % 2 ? "support" : "operator",
          client: "c",
          tool: i % 5 === 0 ? "grant" : "status",
          args: JSON.stringify({ item: `item_${i}`, note: i === 7 ? "50%_off" : i === 8 ? "50 percent off" : "plain" }),
          result: "ok",
          isError: i % 10 === 3,
          ms: i % 4 === 0 ? 0 : 100 - i,
          player: who,
          ...(i % 3 === 0 ? { story: `tale-${i}` } : {}),
          ...(i === 1 || i === 2 ? { agent } : {}),
        });
      }
      const walk = async (limit: number, sort?: { by: string; dir: "asc" | "desc" }) => {
        const rows = [];
        for (let offset = 0; offset < 53; offset += limit) {
          const page = await s.callsPage(scope, {}, { offset, limit, ...(sort ? { sort } : {}) });
          expect(page).toMatchObject({ offset, matched: 53, total: 53 });
          rows.push(...page.rows);
        }
        return rows;
      };
      // newest first, every call once
      const newest = await walk(20);
      expect(new Set(newest.map((c) => c.n)).size).toBe(53);
      expect(newest.map((c) => c.n)).toEqual([...newest.map((c) => c.n as number)].sort((a, b) => b - a));
      // a sort whose values tie (14 calls took 0 ms): still every call once, in the order asked
      for (const dir of ["asc", "desc"] as const) {
        const took = await walk(10, { by: "took", dir });
        expect(new Set(took.map((c) => c.n)).size).toBe(53);
        expect(took.map((c) => c.ms)).toEqual([...took.map((c) => c.ms)].sort((a, b) => (dir === "asc" ? a - b : b - a)));
      }
      // past the end: the last page, and where it starts
      expect(await s.callsPage(scope, {}, { offset: 1000, limit: 20 })).toMatchObject({ offset: 40, matched: 53, rows: { length: 13 } });
      // the text is looked for in the whole record, whatever its case, every word of it
      expect(await s.callsPage(scope, {}, { offset: 0, limit: 5, q: "GRANT" })).toMatchObject({ matched: 11, total: 53, rows: { length: 5 } });
      expect((await s.callsPage(scope, {}, { offset: 0, limit: 25, q: "grant  tale" })).rows.map((c) => c.story).sort()).toEqual(["tale-0", "tale-15", "tale-30", "tale-45"]);
      // a % or _ typed is itself, never a pattern
      expect((await s.callsPage(scope, {}, { offset: 0, limit: 25, q: "50%_off" })).rows.map((c) => c.args)).toEqual([JSON.stringify({ item: "item_7", note: "50%_off" })]);
      expect(await s.callsPage(scope, {}, { offset: 0, limit: 25, q: "item_5 status" })).toMatchObject({ matched: 2 });
      // an agent's name is looked in too
      expect(await s.callsPage(scope, {}, { offset: 0, limit: 25, q: `scribe ${run}` })).toMatchObject({ matched: 2 });
      // the selects: who (an agent, or the role of a call with no agent's key), the tool, how it ended
      expect(await s.callsPage(scope, { tool: "grant" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 11, total: 53 });
      expect(await s.callsPage(scope, { result: "failed" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 5 });
      expect(await s.callsPage(scope, { result: "ok", tool: "grant" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 11 });
      expect(await s.callsPage(scope, { who: agent }, { offset: 0, limit: 25 })).toMatchObject({ matched: 2 });
      expect(await s.callsPage(scope, { who: "operator" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 26 });
      expect(await s.callsPage(scope, { who: "support" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 25 });
      // their choices, counted over every call of the scope
      expect(await s.callChoices(scope)).toEqual({
        who: [
          { value: "operator", count: 26 },
          { value: "support", count: 25 },
          { value: agent, count: 2, word: `Scribe ${run}` },
        ],
        tool: [
          { value: "status", count: 42 },
          { value: "grant", count: 11 },
        ],
        result: [
          { value: "ok", count: 48 },
          { value: "failed", count: 5 },
        ],
      });
      // what the tools read is as it was: the newest, by `limit`
      expect((await s.calls({ player: who, limit: 3 })).map((c) => c.n)).toEqual(newest.slice(0, 3).map((c) => c.n));
      expect(await s.calls({ player: who, turns: [] })).toEqual([]);
    });

    it("pages what was decided and what ran without asking (#465): each to its first row, filtered and counted over all of it", async () => {
      const s = await get();
      const at = (m: number) => new Date(Date.parse("2026-12-18T10:00:00.000Z") + m * 60_000).toISOString();
      // a role of this run's own: the store is shared with the other tests, and on PostgreSQL with earlier runs
      const role = `r${run}`;
      const agent = await s.addAgent({ id: `a-${[...run.padStart(8, "0").slice(-8)].reverse().join("")}`, name: `Helper ${run}`, role, tokenHash: `h${run}`.padEnd(64, "0") }, at(0));
      const ask = { role, client: "", expires: at(600), reason: "over the reward table for the character's level" };
      // 40 a person decided (30 ran, 6 failed, 4 refused), 33 that ran by a mode's autonomy, 3 still waiting
      const ids: number[] = [];
      for (let i = 0; i < 40; i++) {
        const base = { ...ask, ...(i % 4 === 1 ? { agent: agent.id } : {}), tool: i % 5 ? "grant" : "world", args: JSON.stringify({ player: i === 7 ? "tobin" : "kira", amount: 100 + i }) };
        if (i < 36) ids.push((await s.addApproval(base, at(i), { state: i % 6 === 5 ? "failed" : "done", by: "operator", result: i % 6 === 5 ? "error: the game did not answer" : "ok" })).id);
        else {
          const a = await s.addApproval(base, at(i));
          expect(await s.decideApproval(a.id, "refused", "operator", at(i), "not this week")).toBe(true);
          ids.push(a.id);
        }
      }
      for (let i = 0; i < 33; i++) await s.addApproval({ ...ask, tool: "world", args: "{}" }, at(100 + i), { state: "done", by: role, result: "ok", how: "autonomy" });
      const waiting: number[] = [];
      for (let i = 0; i < 3; i++) waiting.push((await s.addApproval({ ...ask, tool: "grant", args: "{}" }, at(200 + i))).id);
      const decided = { states: ["approved", "refused", "expired", "done", "failed"] as const, unasked: false, role };
      const first = await s.approvalsPage(decided, {}, { offset: 0, limit: 25 });
      expect(first).toMatchObject({ offset: 0, matched: 40, total: 40 });
      const second = await s.approvalsPage(decided, {}, { offset: 25, limit: 25 });
      // the newest first, to the first one ever decided, none twice and none left out
      expect([...first.rows, ...second.rows].map((a) => a.id)).toEqual([...ids].reverse());
      expect(first.rows[0]?.state).toBe("refused");
      expect(second.rows.at(-1)).toMatchObject({ id: ids[0], state: "done", decidedBy: "operator" });
      // the oldest decision first: by the time it was decided
      expect((await s.approvalsPage(decided, {}, { offset: 0, limit: 3, sort: { by: "when", dir: "asc" } })).rows.map((a) => a.id)).toEqual(ids.slice(0, 3));
      // the selects and the text reach all of it
      expect(await s.approvalsPage(decided, { ended: "failed" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 6, total: 40 });
      expect(await s.approvalsPage(decided, { ended: "refused", tool: "grant" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 4, total: 40 });
      expect(await s.approvalsPage(decided, { who: agent.id }, { offset: 0, limit: 25 })).toMatchObject({ matched: 10, total: 40 });
      expect(await s.approvalsPage(decided, { who: role }, { offset: 0, limit: 25 })).toMatchObject({ matched: 30, total: 40 });
      expect(await s.approvalsPage(decided, {}, { offset: 0, limit: 25, q: "TOBIN" })).toMatchObject({ matched: 1, total: 40 });
      expect(await s.approvalsPage(decided, {}, { offset: 0, limit: 25, q: `helper ${run} world` })).toMatchObject({ matched: 2, total: 40 });
      expect(await s.approvalChoices(decided)).toEqual({
        who: [
          { value: role, count: 30 },
          { value: agent.id, count: 10, word: `Helper ${run}` },
        ],
        tool: [
          { value: "grant", count: 32 },
          { value: "world", count: 8 },
        ],
        ended: [
          { value: "done", count: 30 },
          { value: "failed", count: 6 },
          { value: "refused", count: 4 },
        ],
      });
      // what ran without asking is a list of its own
      const unasked = await s.approvalsPage({ unasked: true, role }, {}, { offset: 25, limit: 25 });
      expect(unasked).toMatchObject({ offset: 25, matched: 33, total: 33 });
      expect(unasked.rows).toHaveLength(8);
      expect(unasked.rows.every((a) => a.how === "autonomy")).toBe(true);
      // and the list the tools and the page's "waiting" read is as it was
      expect((await s.approvals({ states: ["waiting"], role })).map((a) => a.id)).toEqual([...waiting].reverse());
      expect(await s.approvals({ role, limit: 500 })).toHaveLength(76);
    });

    it("pages events, turns, tells and gifts in the service (#455): no value sorts last, a row is found by its number, and each list counts its own choices", async () => {
      const s = await get();
      const ts = "2026-12-17T10:00:00.000Z";
      // events: one scene's, some with no character
      const scene = `yard${run}`.slice(0, 32);
      await s.addEvents(Array.from({ length: 12 }, (_, i) => ({ ts, type: i % 3 === 0 ? "login" : "scene", scene, ...(i % 4 === 0 ? {} : { player: `p${String(i).padStart(2, "0")}` }), raw: JSON.stringify({ text: i === 5 ? "Who Sent You" : "nothing" }) })));
      for (const dir of ["asc", "desc"] as const) {
        const first = await s.eventsPage({ scene }, {}, { offset: 0, limit: 9, sort: { by: "character", dir } });
        const last = await s.eventsPage({ scene }, {}, { offset: 9, limit: 9, sort: { by: "character", dir } });
        const players = [...first.rows, ...last.rows].map((e) => e.player);
        // the three with no character are last in either direction
        expect(players.slice(9)).toEqual([undefined, undefined, undefined]);
        expect(players.slice(0, 9)).toEqual([...(players.slice(0, 9) as string[])].sort((a, b) => (dir === "asc" ? a.localeCompare(b) : b.localeCompare(a))));
        expect(new Set([...first.rows, ...last.rows].map((e) => e.n)).size).toBe(12);
      }
      expect(await s.eventsPage({ scene }, { type: "login" }, { offset: 0, limit: 25, q: "who sent" })).toMatchObject({ matched: 0, total: 12 });
      expect(await s.eventsPage({ scene }, { type: "scene" }, { offset: 0, limit: 25, q: "who sent" })).toMatchObject({ matched: 1, total: 12 });
      expect(await s.eventChoices({ scene })).toEqual({
        type: [
          { value: "scene", count: 8 },
          { value: "login", count: 4 },
        ],
      });

      // turns: 23 of one name; the page a turn is on, newest first and oldest first
      const name = `Pager${run}`;
      const turns = [];
      for (let i = 0; i < 23; i++) turns.push((await s.queueTurn({ kind: i % 2 ? ("tell" as const) : ("scene" as const), name, mode: "support", player: `asker${i}`, lane: laneOf(name, `asker${i}`), text: i === 4 ? "Where is my Speeder" : "hello", ...(i % 2 ? { tell: i } : { source: `scene:${run}:${i}`, merge: false }) }, ts)).turn.n);
      const oldest = turns[0] as number;
      expect(await s.turnsPage({ name }, {}, { offset: 0, limit: 10, at: oldest })).toMatchObject({ offset: 20, matched: 23, rows: { length: 3 } });
      expect(await s.turnsPage({ name }, {}, { offset: 0, limit: 10, at: oldest, sort: { by: "when", dir: "asc" } })).toMatchObject({ offset: 0, rows: { length: 10 } });
      expect(await s.turnsPage({ name }, {}, { offset: 0, limit: 10, at: turns[12] as number })).toMatchObject({ offset: 10 });
      // a turn the filters leave out is on no page: the page asked for is given
      expect(await s.turnsPage({ name }, { kind: "tell" }, { offset: 0, limit: 10, at: oldest })).toMatchObject({ offset: 0, matched: 11, total: 23 });
      expect((await s.turnsPage({ name }, {}, { offset: 0, limit: 10, q: "speeder" })).rows.map((t) => t.n)).toEqual([turns[4]]);
      // a turn is found by its number as well
      expect((await s.turnsPage({ name }, {}, { offset: 0, limit: 50, q: String(oldest) })).rows.map((t) => t.n)).toContain(oldest);
      expect(await s.turnChoices({ name })).toEqual({
        kind: [
          { value: "scene", count: 12 },
          { value: "tell", count: 11 },
        ],
      });
      // the calls of a page's turns, however old
      await s.recordCall({ ts, role: "support", client: "c", tool: "story", args: '{"action":"rehearsal"}', result: "ok", isError: false, ms: 1, turn: oldest });
      expect((await s.calls({ tool: "story", turns: [oldest, turns[1] as number] })).map((c) => c.turn)).toEqual([oldest]);

      // tells: sorted by who wrote, found by their words
      const told = `Teller${run}`;
      for (let i = 0; i < 7; i++) await s.addTell({ key: `page-${run}-${i}`, ts, from: `writer${6 - i}`, to: told, name: told, mode: "support", text: i === 2 ? "I am STUCK in a wall" : "hi", decision: i % 2 ? ("refused" as const) : ("routed" as const), reason: i % 2 ? ("no_name" as const) : ("" as const), note: "" });
      expect((await s.tellsPage({ name: told }, { offset: 0, limit: 4, sort: { by: "from", dir: "asc" } })).rows.map((t) => t.from)).toEqual(["writer0", "writer1", "writer2", "writer3"]);
      expect((await s.tellsPage({ name: told }, { offset: 4, limit: 4, sort: { by: "from", dir: "asc" } })).rows.map((t) => t.from)).toEqual(["writer4", "writer5", "writer6"]);
      expect(await s.tellsPage({ name: told, decision: "routed" }, { offset: 0, limit: 25, q: "stuck wall" })).toMatchObject({ matched: 1, total: 4 });

      // gifts: twelve of one worth and one moment, read five at a time by worth
      const to = `gifted${run}`;
      for (let i = 0; i < 12; i++) await s.addGift({ ts, role: "service", client: "", player: to, kind: i === 3 ? "static_item" : "credits", ...(i === 3 ? { name: "item_medal_s01" } : {}), amount: 500, value: 500, source: i % 2 ? ("quest" as const) : ("tool" as const), state: i % 3 === 0 ? ("promised" as const) : ("given" as const), text: `gift ${i}` });
      const worth = [];
      for (let offset = 0; offset < 12; offset += 5) worth.push(...(await s.giftsPage({ player: to }, {}, { offset, limit: 5, sort: { by: "worth", dir: "desc" } })).rows);
      expect(new Set(worth.map((g) => g.n)).size).toBe(12);
      // newest first when no sort is chosen: the time, then the number
      const plain = (await s.giftsPage({ player: to }, {}, { offset: 0, limit: 12 })).rows.map((g) => g.n);
      expect(plain).toEqual([...plain].sort((a, b) => b - a));
      expect(await s.giftsPage({ player: to }, { source: "quest", state: "given" }, { offset: 0, limit: 25 })).toMatchObject({ matched: 4, total: 12 });
      expect((await s.giftsPage({ player: to }, {}, { offset: 0, limit: 25, q: "medal" })).rows.map((g) => g.text)).toEqual(["gift 3"]);
      expect(await s.giftChoices({ player: to })).toEqual({
        source: [
          { value: "quest", count: 6 },
          { value: "tool", count: 6 },
        ],
        state: [
          { value: "given", count: 8 },
          { value: "promised", count: 4 },
        ],
      });
    });

    it("keeps the runner's turns: queued in lanes, claimed once, counted, ended once, and read back as a session", async () => {
      const s = await get();
      const name = `Support${run}`;
      const at = (m: number) => `2026-12-16T12:${String(m).padStart(2, "0")}:00.000Z`;
      const kira = laneOf(name, "kira");
      const one = await s.queueTurn({ kind: "tell", name, mode: "support", player: "Kira", lane: kira, tell: 1, text: "first" }, at(0));
      expect(one).toMatchObject({ added: true, turn: { name, mode: "support", player: "kira", lane: kira, state: "queued", tells: [1], text: "first", calls: 0 } });
      // what she writes while it waits joins it
      const again = await s.queueTurn({ kind: "tell", name, mode: "support", player: "kira", lane: kira, tell: 2, text: "second" }, at(1));
      expect(again).toMatchObject({ added: false, turn: { n: one.turn.n, tells: [1, 2], text: "first\n\nsecond" } });
      const tobin = await s.queueTurn({ kind: "tell", name, mode: "support", player: "tobin", lane: laneOf(name, "tobin"), tell: 3, text: "hello" }, at(2));
      const mine = (t: { name: string }) => t.name === name;
      // claimed oldest first, one lane at a time, and only what `may` allows
      const claim = (hash: string, may = mine) => s.claimTurn({ now: at(3), running: 100, tokenHash: hash, expires: () => at(9), agent: () => "a-support", may });
      const first = await claim(`hash-a-${run}`);
      expect(first).toMatchObject({ n: one.turn.n, state: "running", started: at(3), expires: at(9), agent: "a-support" });
      await s.queueTurn({ kind: "tell", name, mode: "support", player: "kira", lane: kira, tell: 4, text: "third" }, at(3));
      const second = await claim(`hash-b-${run}`);
      expect(second?.n).toBe(tobin.turn.n);
      expect(await claim(`hash-c-${run}`)).toBeUndefined();
      expect(await claim(`hash-c-${run}`, () => false)).toBeUndefined();
      expect((await s.turnByToken(`hash-a-${run}`))?.n).toBe(one.turn.n);
      // what it was given for this turn (#436): kept with it, read one turn at a time, not in a list
      expect(await s.turnGiven(one.turn.n)).toBeUndefined();
      await s.keepTurnGiven(one.turn.n, "THIS TURN\nkira's open tickets: 1 raised");
      expect(await s.turnGiven(one.turn.n)).toBe("THIS TURN\nkira's open tickets: 1 raised");
      expect(JSON.stringify(await s.turns({ name }))).not.toContain("open tickets");
      // calls are counted while it runs
      expect(await s.countTurnCall(one.turn.n)).toBe(1);
      expect(await s.countTurnCall(one.turn.n)).toBe(2);
      // an end is written once, and the token dies with it
      expect(await s.endTurn(one.turn.n, { state: "done", now: at(4), reply: "answered", tokensIn: 100, tokensOut: 20, tokensCached: 4000, model: "m" })).toBe(true);
      expect(await s.endTurn(one.turn.n, { state: "stopped", now: at(5), stoppedBy: "operator" })).toBe(false);
      expect(await s.turnByToken(`hash-a-${run}`)).toBeUndefined();
      expect(await s.countTurnCall(one.turn.n)).toBeUndefined();
      expect(await s.getTurn(one.turn.n)).toMatchObject({ state: "done", reply: "answered", calls: 2, tokensIn: 100, tokensOut: 20, tokensCached: 4000, model: "m", ended: at(4) });
      // a reply that could not be sent
      await s.endTurn(tobin.turn.n, { state: "done", now: at(5), reply: "hi" });
      await s.turnUndelivered(tobin.turn.n, "offline", at(5));
      expect(await s.getTurn(tobin.turn.n)).toMatchObject({ state: "undelivered", why: "offline", reply: "hi" });
      // the lane's next turn, and what the session reads
      const third = await claim(`hash-d-${run}`);
      expect(third).toMatchObject({ lane: kira, text: "third" });
      expect((await s.laneHistory(kira, 12)).map((t) => t.text)).toEqual(["first\n\nsecond"]);
      expect(await s.laneTurnsSince(kira, at(0))).toBe(2);
      expect(await s.nameTokensSince(name, at(0))).toBe(120);
      expect((await s.turns({ name: name.toUpperCase(), state: "running" })).map((t) => t.n)).toEqual([third?.n]);
      expect((await s.counts(at(0))).turnsRunning).toBeGreaterThanOrEqual(1);
      expect((await s.heads()).turn).not.toBe("");
      await s.endTurn(third?.n as number, { state: "interrupted", now: at(6) });
      expect(await s.forgetTurns(at(0))).toBe(0);
      expect(await s.forgetTurns("2099-01-01T00:00:00.000Z")).toBeGreaterThanOrEqual(3);
      expect(await s.getTurn(one.turn.n)).toBeUndefined();
      // and what it was given goes with it
      expect(await s.turnGiven(one.turn.n)).toBeUndefined();
    });

    it("keeps a turn an event started once, merges only a scene's moments, and counts a name's event turns and cost; an approval keeps its turn", async () => {
      const s = await get();
      const name = `Keeper${run}`;
      const at = (m: number) => `2026-12-16T13:${String(m).padStart(2, "0")}:00.000Z`;
      const lane = laneOf(name, "kira");
      const scene = { kind: "scene" as const, name, mode: "gamemaster", player: "Kira", lane, text: "heard: hello", source: `scene:a-${run}`, about: "scene sc-1", quiet: true, merge: true };
      const one = await s.queueTurn(scene, at(0));
      expect(one).toMatchObject({ added: true, turn: { kind: "scene", source: `scene:a-${run}`, about: "scene sc-1", quiet: true, tells: [], player: "kira" } });
      // the same event read again: the same turn, nothing new
      expect(await s.queueTurn({ ...scene, text: "again" }, at(1))).toMatchObject({ added: false, turn: { n: one.turn.n, text: "heard: hello" } });
      // the next read's moments join the waiting scene turn; a tell of the lane does not
      expect(await s.queueTurn({ ...scene, source: `scene:b-${run}`, text: "attacked" }, at(2))).toMatchObject({ added: false, turn: { n: one.turn.n, text: "heard: hello\n\nattacked" } });
      const told = await s.queueTurn({ kind: "tell", name, mode: "gamemaster", player: "kira", lane, tell: 9, text: "hi" }, at(3));
      expect(told).toMatchObject({ added: true, turn: { kind: "tell", quiet: false } });
      expect(told.turn.n).not.toBe(one.turn.n);
      // a quest's turn is one of its own
      const quest = await s.queueTurn({ kind: "quest", name, mode: "gamemaster", player: "kira", lane, text: "complete", source: `quest:700-${run}:complete`, quiet: true }, at(4));
      expect(quest.added).toBe(true);
      expect(await s.nameEventTurnsSince(name, at(0))).toBe(2);
      expect(await s.laneTurnsSince(lane, at(0))).toBe(1);
      await s.endTurn(one.turn.n, { state: "done", now: at(5), reply: "staged", cost: 0.0125 });
      await s.endTurn(quest.turn.n, { state: "failed", now: at(6), cost: 0.0025 });
      expect((await s.getTurn(one.turn.n))?.cost).toBe(0.0125);
      expect(await s.nameCostSince(name, at(0))).toBeCloseTo(0.015, 6);
      // an approval asked in a turn keeps it
      const a = await s.addApproval({ role: "support", client: "test", tool: "grant", args: "{}", reason: "x", expires: at(30), turn: told.turn.n }, at(7));
      expect((await s.getApproval(a.id))?.turn).toBe(told.turn.n);
      expect((await s.addApproval({ role: "support", client: "test", tool: "grant", args: "{}", reason: "y", expires: at(30) }, at(8))).turn).toBeUndefined();
    });

    it("keeps a tell once, with what was decided about it, and the names players can tell", async () => {
      const s = await get();
      const who = `Teller${run}`;
      const name = `Support${run}`;
      const tell = { key: `k1-${run}`, ts: "2026-12-16T12:00:00.000Z", from: who, to: name, text: "my quest item is gone", where: "tatooine 3470 -4850", name, mode: "support", decision: "routed" as const, reason: "" as const, note: `would go to ${name} (support)` };
      const before = await s.heads();
      const n = await s.addTell(tell);
      expect(n).toBeGreaterThan(0);
      // the same line read again is the same tell
      expect(await s.addTell({ ...tell, text: "something else" })).toBeUndefined();
      const refused = await s.addTell({ key: `k2-${run}`, ts: "2026-12-16T12:01:00.000Z", from: who, to: "Nobody", text: "hi", decision: "refused", reason: "no_name", note: "no name Nobody" });
      expect((await s.heads()).tell).toBeGreaterThan(before.tell);
      const mine = await s.tells({ from: who });
      expect(mine.map((t) => t.decision)).toEqual(["refused", "routed"]);
      expect(mine[1]).toEqual({ ...tell, n, from: who.toLowerCase() });
      expect(mine[0]?.name).toBeUndefined();
      expect((await s.tells({ name: name.toUpperCase() })).map((t) => t.n)).toEqual([n]);
      expect((await s.tells({ from: who, decision: "refused" })).map((t) => t.n)).toEqual([refused]);
      expect((await s.counts("2026-12-16T00:00:00.000Z")).tells).toBeGreaterThanOrEqual(2);
      // whether a refused sender was told, and when: what holds "once in ten minutes" across a restart
      expect(await s.lastTellAnswer(who)).toBeUndefined();
      const told = await s.heads();
      await s.markTellAnswered(refused as number, "2026-12-16T12:01:05.000Z");
      expect(await s.lastTellAnswer(who.toUpperCase())).toBe("2026-12-16T12:01:05.000Z");
      expect((await s.tells({ from: who }))[0]?.answered).toBe("2026-12-16T12:01:05.000Z");
      expect((await s.heads()).tell).not.toBe(told.tell);

      const saved = await s.saveTellName({ name, mode: "support", access: "list", characters: ["kira", "tobin"], on: true, greeting: "Hello.", answers: true, limits: { ...TURN_LIMITS_DEFAULT, calls: 9 } }, "operator", "2026-12-16T12:02:00.000Z");
      expect(saved).toMatchObject({ updated: "2026-12-16T12:02:00.000Z", updatedBy: "operator" });
      expect((await s.tellNames()).find((x) => x.name === name)).toEqual(saved);
      expect((await s.heads()).name).not.toBe(told.name);
      // a name that differs only in case is the same name, changed
      await s.saveTellName({ name: name.toUpperCase(), mode: "author", access: "staff", characters: [], on: false, greeting: "", answers: false, limits: TURN_LIMITS_DEFAULT, level: 25 }, "operator", "2026-12-16T12:03:00.000Z");
      const all = (await s.tellNames()).filter((x) => x.name.toLowerCase() === name.toLowerCase());
      expect(all).toEqual([{ name: name.toUpperCase(), mode: "author", access: "staff", characters: [], on: false, greeting: "", answers: false, limits: TURN_LIMITS_DEFAULT, level: 25, updated: "2026-12-16T12:03:00.000Z", updatedBy: "operator" }]);
      expect(await s.removeTellName(name)).toBe(true);
      expect(await s.removeTellName(name)).toBe(false);
      expect((await s.tellNames()).some((x) => x.name.toLowerCase() === name.toLowerCase())).toBe(false);
    });

    it("records what was given, counts what a budget has used, and keeps or drops a quest's promise", async () => {
      const s = await get();
      const who = `gift${run}`;
      const arc = `arc-${run}`;
      const base = { role: "gm", client: `c${run}`, player: who, source: "tool" as const, state: "given" as const, text: "" };
      await s.addGift({ ...base, ts: "2026-12-15T23:00:00.000Z", kind: "credits", amount: 4000, value: 4000 });
      const n = await s.addGift({ ...base, ts: "2026-12-16T10:00:00.000Z", kind: "credits", amount: 3000, value: 3000, approval: 7, person: "operator" });
      const ref = `chronicle:${run}`;
      const promised = await s.addGift({ ...base, ts: "2026-12-16T11:00:00.000Z", kind: "xp", name: "quest_combat", amount: 2000, value: 200, source: "quest", story: "the-well", arc, phase: 1, ref, state: "promised", text: "The Well" });
      const other = await s.addGift({ ...base, ts: "2026-12-16T11:00:00.000Z", kind: "static_item", name: "item_x", amount: 2, value: 2000, source: "quest", ref: `${ref}-b`, state: "promised", text: "Other" });
      expect(n).toBeGreaterThan(0);
      const today = "2026-12-16T00:00:00.000Z";
      // a promise counts, so ten quests cannot each be inside the budget
      expect(await s.giftSum({ player: who, since: today })).toBe(5200);
      expect(await s.giftSum({ player: who })).toBe(9200);
      expect(await s.giftSum({ role: "gm", client: `c${run}`, since: today })).toBe(5200);
      expect(await s.giftSum({ arc })).toBe(200);
      expect(await s.giftSum({ player: `nobody${run}` })).toBe(0);
      expect((await s.gifts({ player: who, since: today })).map((g) => g.kind)).toEqual(["static_item", "xp", "credits"]);
      expect((await s.gifts({ player: who })).find((g) => g.n === n)).toMatchObject({ approval: 7, person: "operator", amount: 3000, value: 3000, source: "tool", state: "given" });
      expect((await s.gifts({ ref }))[0]).toMatchObject({ story: "the-well", arc, phase: 1, name: "quest_combat", state: "promised", text: "The Well" });
      // paid a day later: it counts on the day it was paid
      await s.settleGift(promised, "given", "2026-12-17T09:00:00.000Z");
      expect(await s.giftSum({ player: who, since: "2026-12-17T00:00:00.000Z" })).toBe(200);
      // abandoned: it counts no more, and stays on record
      expect(await s.dropPromises(`${ref}-b`, "2026-12-17T09:05:00.000Z")).toBe(1);
      expect(await s.giftSum({ player: who })).toBe(7200);
      expect((await s.gifts({ player: who, states: ["dropped"] })).map((g) => g.n)).toEqual([other]);
      expect((await s.heads()).gift).not.toBe("");
    });

    it("keeps readings of the game's resources: the newest whole, prices and changes by time, and nothing older than it is told to keep", async () => {
      const s = await get();
      const type = `Oxaxis${run}`;
      const price = (ts: string, low: number | undefined, lots: number | null) => ({ ts, resource: type, class: "iron_kammris", lots, ...(low !== undefined ? { low, median: low + 1.25, high: low + 5.5 } : {}) });
      const change = (ts: string, kind: string) => ({ ts, kind, resource: type, class: "iron_kammris", planets: "naboo,tatooine", data: JSON.stringify({ kind, name: type }) });
      // readings far in the future, so that another run's rows in a shared database are older and never the newest
      const at = (minutes: number) => new Date(Date.parse("2090-01-01T00:00:00.000Z") + Date.now() + minutes * 60_000).toISOString();
      const [first, second, third] = [at(0), at(15), at(30)];
      await s.addResourceReading({ ts: first, gameTime: 400_000_000, saveAge: 240, types: 3, data: '{"n":1}' }, { prices: [price(first, 4, 6)], changes: [], keepSince: "2000-01-01T00:00:00.000Z" });
      await s.addResourceReading({ ts: second, gameTime: 400_000_900, types: 2, data: '{"n":2}' }, { prices: [price(second, undefined, null)], changes: [change(second, "arrived"), change(second, "ended")], keepSince: "2000-01-01T00:00:00.000Z" });
      expect(await s.lastResourceReading()).toMatchObject({ ts: second, gameTime: 400_000_900, types: 2, data: '{"n":2}' });
      expect((await s.lastResourceReading())?.saveAge).toBeUndefined();
      // the reading before gave up its data and kept its line
      const lines = (await s.resourceReadings(5000)).filter((r) => r.ts === first || r.ts === second);
      expect(lines).toMatchObject([{ ts: second, types: 2 }, { ts: first, gameTime: 400_000_000, saveAge: 240, types: 3 }]);
      expect(lines.every((r) => !("data" in r))).toBe(true);
      expect(await s.resourcePrices({ resource: type })).toEqual([
        { ts: first, resource: type, class: "iron_kammris", lots: 6, low: 4, median: 5.25, high: 9.5 },
        { ts: second, resource: type, class: "iron_kammris", lots: null },
      ]);
      expect((await s.resourcePrices({ resource: type, limit: 1 })).map((p) => p.ts)).toEqual([second]);
      expect((await s.resourceChanges({ since: second })).filter((c) => c.resource === type).map((c) => c.kind)).toEqual(["ended", "arrived"]);
      expect((await s.resourceChanges({ since: at(20) })).filter((c) => c.resource === type)).toEqual([]);
      // a later reading that keeps only what is newer than the second: the first reading, its price are gone
      await s.addResourceReading({ ts: third, gameTime: 400_001_800, saveAge: 30, types: 2, data: '{"n":3}' }, { prices: [], changes: [], keepSince: second });
      expect((await s.resourceReadings(5000)).filter((r) => r.ts === first)).toEqual([]);
      expect((await s.resourcePrices({ resource: type })).map((p) => p.ts)).toEqual([second]);
      expect((await s.resourceChanges({ since: first })).filter((c) => c.resource === type)).toHaveLength(2);
      expect((await s.lastResourceReading())?.data).toBe('{"n":3}');
    });

    it("keeps a support ticket: its head, its timeline, the calls that belong to it and the approval of its plan", async () => {
      const s = await get();
      const who = `tick${run}`;
      await s.recordCall({ ts: "2026-12-16T11:59:00.000Z", role: "support", client: "c", tool: "inspect", args: `{"player":"${who}"}`, result: "before the ticket", isError: false, ms: 1, player: who });
      const t = await s.addTicket({ player: who, words: "I lost my quest datapad", role: "support", client: "c" }, "2026-12-16T12:00:00.000Z");
      expect(t).toMatchObject({ player: who, words: "I lost my quest datapad", state: "raised", role: "support", client: "c", verified: "no", step: 0, opened: "2026-12-16T12:00:00.000Z" });
      expect(t.id).toBeGreaterThan(0);
      // the mark is the newest call when it was opened: what is read from here on belongs to its first verification
      const before = (await s.calls({ player: who, limit: 1 }))[0];
      expect(t.mark).toBeGreaterThanOrEqual(before?.n ?? Infinity);
      expect([t.closedAs, t.plan, t.approval, t.asked, t.fixed, t.summary]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
      await s.recordCall({ ts: "2026-12-16T12:01:00.000Z", role: "support", client: "c", tool: "inventory", args: `{"player":"${who}"}`, result: "no datapad", isError: false, ms: 1, player: who });
      const read = await s.calls({ role: "support", afterN: t.mark, player: who });
      expect(read.map((c) => [c.tool, c.ticket])).toEqual([["inventory", undefined]]);
      await s.tagCalls([read[0]?.n ?? 0], t.id);
      await s.tagCalls([], t.id);
      await s.recordCall({ ts: "2026-12-16T12:02:00.000Z", role: "support", client: "c", tool: "ticket", args: "{}", result: "ok", isError: false, ms: 1, ticket: t.id });
      expect((await s.calls({ ticket: t.id })).map((c) => c.tool)).toEqual(["ticket", "inventory"]);
      // a call made in a turn is read back with its turn: the Turns page marks a turn by its calls (#357)
      await s.recordCall({ ts: "2026-12-16T12:02:30.000Z", role: "staff", client: "c", tool: "story", args: `{"action":"rehearsal","player":"${who}","move":"again"}`, result: "set up", isError: false, ms: 1, player: who, turn: 95 });
      expect((await s.calls({ player: who, tool: "story", limit: 1 }))[0]?.turn).toBe(95);
      expect((await s.calls({ player: who, tool: "inventory", limit: 1 }))[0]?.turn).toBeUndefined();
      await s.addTicketEntry(t.id, { kind: "raised", who: "support", text: "I lost my quest datapad" }, "2026-12-16T12:00:00.000Z");
      await s.addTicketEntry(t.id, { kind: "verified", who: "support", text: "No datapad.", data: '{"calls":[]}' }, "2026-12-16T12:03:00.000Z");
      const plan = '[{"tool":"grant","args":{"player":"x"}}]';
      // the approval of a plan names its ticket in what it keeps: that is what makes it a plan's
      const a = await s.addApproval({ role: "support", client: "c", tool: "ticket", args: `{"ticket":${t.id},"calls":${plan}}`, reason: "the plan", expires: "2026-12-17T12:00:00.000Z" }, "2026-12-16T12:04:00.000Z");
      expect(a).toMatchObject({ ticket: t.id, state: "waiting", tool: "ticket" });
      expect((await s.addApproval({ role: "support", client: "c", tool: "grant", args: "{}", reason: "one call", expires: "2026-12-17T12:00:00.000Z" }, "2026-12-16T12:04:00.000Z")).ticket).toBeUndefined();
      await s.updateTicket(t.id, { state: "planned", verified: "yes", plan, approval: a.id, mark: 12345 }, "2026-12-16T12:04:00.000Z");
      expect(await s.getTicket(t.id)).toMatchObject({ state: "planned", verified: "yes", plan, approval: a.id, mark: 12345, updated: "2026-12-16T12:04:00.000Z" });
      await s.updateTicket(t.id, { state: "done", step: 1, asked: "2026-12-16T12:10:00.000Z", fixed: false }, "2026-12-16T12:10:00.000Z");
      expect(await s.getTicket(t.id)).toMatchObject({ state: "done", step: 1, asked: "2026-12-16T12:10:00.000Z", fixed: false, plan });
      // null takes a value away
      await s.updateTicket(t.id, { state: "verified", plan: null, approval: null, asked: null, fixed: null }, "2026-12-16T12:11:00.000Z");
      const cleared = await s.getTicket(t.id);
      expect([cleared?.plan, cleared?.approval, cleared?.asked, cleared?.fixed]).toEqual([undefined, undefined, undefined, undefined]);
      expect((await s.ticketEntries(t.id)).map((e) => [e.kind, e.who, e.text, e.data])).toEqual([["raised", "support", "I lost my quest datapad", undefined], ["verified", "support", "No datapad.", '{"calls":[]}']]);
      const other = await s.addTicket({ player: who, words: "Stuck.", role: "developer", client: "" }, "2026-12-16T12:12:00.000Z");
      await s.updateTicket(other.id, { state: "closed", closedAs: "not_a_fault", summary: "Nothing was wrong." }, "2026-12-16T12:13:00.000Z");
      expect(await s.getTicket(other.id)).toMatchObject({ state: "closed", closedAs: "not_a_fault", summary: "Nothing was wrong." });
      expect((await s.tickets({ player: who })).map((x) => x.id)).toEqual([other.id, t.id]);
      expect((await s.tickets({ player: who, open: true })).map((x) => x.id)).toEqual([t.id]);
      expect((await s.tickets({ player: who, open: false })).map((x) => x.id)).toEqual([other.id]);
      expect((await s.tickets({ player: who, states: ["verified", "planned"] })).map((x) => x.id)).toEqual([t.id]);
      expect(await s.getTicket(0)).toBeUndefined();
      expect(await s.getTicket(1.5)).toBeUndefined();
      expect((await s.heads()).ticket >= "2026-12-16T12:13:00.000Z").toBe(true);
    });

    it("keeps a prompt's versions, numbered one after another, newest first", async () => {
      const s = await get();
      const slot = `job:story-${run}`;
      const one = await s.addPromptVersion({ slot, text: "First.", baseHash: "0123456789abcdef", by: "operator", why: "shorter" }, "2026-12-16T12:00:00.000Z");
      const two = await s.addPromptVersion({ slot, text: "Second.", baseHash: "0123456789abcdef", by: "operator" }, "2026-12-16T12:01:00.000Z");
      expect([one.version, two.version]).toEqual([1, 2]);
      expect(one).toMatchObject({ slot, text: "First.", baseHash: "0123456789abcdef", by: "operator", why: "shorter", created: "2026-12-16T12:00:00.000Z" });
      expect((await s.promptVersions(slot)).map((v) => v.text)).toEqual(["Second.", "First."]);
      expect(await s.getPromptVersion(slot, 2)).toMatchObject({ text: "Second." });
      expect(await s.getPromptVersion(slot, 3)).toBeUndefined();
      expect(await s.promptVersions(`job:arc-${run}`)).toEqual([]);
    });

    it("keeps one person's feedback on one subject: written again, it keeps its number and its state", async () => {
      const s = await get();
      const subject = `the-well-${run}`.slice(0, 48);
      const first = await s.saveFeedback({ kind: "story", subject, verdict: "not_good", text: "Too long.", context: "STORY", by: "operator" }, "2026-12-16T12:00:00.000Z");
      expect(first).toMatchObject({ kind: "story", subject, verdict: "not_good", text: "Too long.", state: "open", ts: "2026-12-16T12:00:00.000Z" });
      await s.setFeedbackState(first.n, "dismissed", "2026-12-16T12:01:00.000Z");
      const again = await s.saveFeedback({ kind: "story", subject, verdict: "good", text: "", context: "STORY", by: "operator" }, "2026-12-16T12:02:00.000Z");
      expect(again).toMatchObject({ n: first.n, verdict: "good", state: "dismissed", ts: "2026-12-16T12:00:00.000Z", updated: "2026-12-16T12:02:00.000Z" });
      const other = await s.saveFeedback({ kind: "story", subject, verdict: "good", text: "", context: "STORY", by: "another person" }, "2026-12-16T12:03:00.000Z");
      expect(other.n).not.toBe(first.n);
      expect((await s.listFeedback({ subject, kind: "story" })).map((f) => f.by)).toEqual(["another person", "operator"]);
      expect((await s.listFeedback({ subject, states: ["dismissed"] })).map((f) => f.n)).toEqual([first.n]);
      expect(await s.deleteFeedback(other.n)).toBe(true);
      expect(await s.deleteFeedback(other.n)).toBe(false);
    });

    it("keeps the review job's runs and drafts (#144, slice 7): one claimed at a time, its token dead at its end, each draft decided once", async () => {
      const s = await get();
      const at = "2026-12-16T12:00:00.000Z";
      // a shared test database may hold another test's runs: they are ended first
      for (const r of await s.listReviewRuns({ states: ["queued", "running"], limit: 500 })) await s.endReviewRun(r.n, "failed", at);
      const r0 = await s.addReviewRun({ scope: { name: `Support-${run}` }, by: "operator" }, at);
      expect(r0).toMatchObject({ state: "queued", scope: { name: `Support-${run}` }, by: "operator", created: at });
      const hash = `hash-${run}`;
      const claimed = await s.claimReviewRun(hash, "2026-12-16T12:20:00.000Z", "2026-12-16T12:00:05.000Z", { prompt: "v2", lessons: [3, 4] });
      expect(claimed).toMatchObject({ n: r0.n, state: "running", started: "2026-12-16T12:00:05.000Z", prompt: "v2", lessons: [3, 4] });
      expect(await s.claimReviewRun("other", "x", at, {})).toBeUndefined();
      expect(await s.reviewRunByToken(hash)).toMatchObject({ n: r0.n, expires: "2026-12-16T12:20:00.000Z" });
      const draft = await s.addProposal({ kind: "issue", scope: "product", title: "A title", text: "A body.", why: "Why.", feedback: [1, 2], run: r0.n, by: "Reviewer" }, at);
      expect(draft).toMatchObject({ kind: "issue", state: "draft", title: "A title", text: "A body.", feedback: [1, 2], run: r0.n });
      expect((await s.listProposals({ run: r0.n })).map((p) => p.n)).toEqual([draft.n]);
      expect(await s.decideProposal(draft.n, "approved", "operator", "2026-12-16T12:10:00.000Z", { result: "approved: file it from your browser" })).toBe(true);
      expect(await s.decideProposal(draft.n, "dismissed", "operator", "2026-12-16T12:11:00.000Z", { why: "x" })).toBe(false);
      await s.setProposalResult(draft.n, "https://github.com/o/r/issues/1");
      expect(await s.getProposal(draft.n)).toMatchObject({ state: "approved", decidedBy: "operator", result: "https://github.com/o/r/issues/1" });
      expect(await s.endReviewRun(r0.n, "done", "2026-12-16T12:15:00.000Z", { summary: "One issue.", tokensIn: 10, tokensOut: 5, model: "m", cost: 0.01 })).toBe(true);
      expect(await s.endReviewRun(r0.n, "failed", "2026-12-16T12:16:00.000Z")).toBe(false);
      expect(await s.reviewRunByToken(hash)).toBeUndefined();
      expect(await s.getReviewRun(r0.n)).toMatchObject({ state: "done", summary: "One issue.", tokensIn: 10, tokensOut: 5, cost: 0.01 });
    });

    it("keeps lessons: active or retired, by scope, oldest first, with how many runs each was given to", async () => {
      const s = await get();
      const scope = `job:story-${run}`;
      const one = await s.addLesson({ text: "Keep scenes short.", scope, source: "person", feedback: [3, 4], by: "operator" }, "2026-12-16T12:00:00.000Z");
      const two = await s.addLesson({ text: "Name the starport.", scope, source: "person", feedback: [], by: "operator" }, "2026-12-16T12:01:00.000Z");
      expect(one).toMatchObject({ text: "Keep scenes short.", scope, state: "active", source: "person", feedback: [3, 4], given: 0 });
      await s.countGiven([one.n, two.n]);
      await s.countGiven([one.n]);
      await s.setLessonState(two.n, "retired", "operator", "2026-12-16T12:02:00.000Z");
      expect((await s.listLessons({ scopes: [scope] })).map((l) => [l.text, l.state, l.given, l.retiredBy])).toEqual([
        ["Keep scenes short.", "active", 2, undefined],
        ["Name the starport.", "retired", 1, "operator"],
      ]);
      expect((await s.listLessons({ scopes: [scope], states: ["active"] })).map((l) => l.n)).toEqual([one.n]);
      await s.setLessonState(two.n, "active", "operator", "2026-12-16T12:03:00.000Z");
      expect((await s.getLesson(two.n))?.retiredBy).toBeUndefined();
    });

    it("keeps notes about a player (#217): one character's, for one name or every name, changed and deleted", async () => {
      const s = await get();
      // a character of its own for each run: the PostgreSQL database is shared by the test files
      const who = `kira${run.replace(/[^a-z]/g, "")}`.slice(0, 30);
      const one = await s.addPlayerNote({ player: who, name: "support", text: "Prefers to be called Captain.", source: "agent", by: "Support", turn: 7 }, "2026-12-16T12:00:00.000Z");
      const two = await s.addPlayerNote({ player: who, name: "gm", text: "Asked for a teleport twice.", source: "person", by: "operator" }, "2026-12-16T12:01:00.000Z");
      expect(one).toMatchObject({ player: who, name: "support", text: "Prefers to be called Captain.", source: "agent", by: "Support", turn: 7 });
      expect(two.turn).toBeUndefined();
      expect((await s.playerNotes({ player: who })).map((x) => x.n)).toEqual([one.n, two.n]);
      expect((await s.playerNotes({ player: who, name: "gm" })).map((x) => x.text)).toEqual(["Asked for a teleport twice."]);
      expect(await s.editPlayerNote(one.n, "Call them Captain.", "operator", "person", "2026-12-16T12:02:00.000Z")).toMatchObject({ text: "Call them Captain.", by: "operator", source: "person", updated: "2026-12-16T12:02:00.000Z", created: "2026-12-16T12:00:00.000Z" });
      expect(await s.deletePlayerNote(two.n)).toBe(true);
      expect(await s.deletePlayerNote(two.n)).toBe(false);
      expect(await s.getPlayerNote(two.n)).toBeUndefined();
      expect(await s.editPlayerNote(two.n, "x", "operator", "person", "2026-12-16T12:03:00.000Z")).toBeUndefined();
    });

    it("keeps a player's conversations (#217): the bytes under a key, listed by prefix, and forgotten by session, character, name or age", async () => {
      const s = await get();
      const who = `kira${run.replace(/[^a-z]/g, "")}`.slice(0, 30);
      const key = (name: string, agent = name) => `session/${name}.${who}/scopes/agent/${agent}/snapshots/snapshot_latest.json`;
      const put = (name: string, data: string, now: string, agent = name) => s.putSessionBlob({ key: key(name, agent), session: `${name}.${who}`, name, player: who, agent, data }, now);
      await put("support", '{"one":"é"}', "2026-12-01T00:00:00.000Z");
      await put("support", '{"two":"é"}', "2026-12-16T00:00:00.000Z");
      await put("gm", "{}", "2026-12-10T00:00:00.000Z", "staff");
      expect(await s.getSessionBlob(key("support"))).toBe('{"two":"é"}');
      expect(await s.getSessionBlob(key("nobody"))).toBeUndefined();
      expect(await s.sessionKeys(`session/support.${who}/`)).toEqual([key("support")]);
      // a prefix is text: _ and % match only themselves
      expect(await s.sessionKeys(`session/%`)).toEqual([]);
      expect((await s.sessions({ player: who })).map((r) => [r.name, r.agent, r.size, r.updated])).toEqual([
        ["support", "support", 12, "2026-12-16T00:00:00.000Z"],
        ["gm", "staff", 2, "2026-12-10T00:00:00.000Z"],
      ]);
      expect(await s.forgetSessions({})).toBe(0);
      expect(await s.forgetSessions({ player: who, before: "2026-12-12T00:00:00.000Z" })).toBe(1);
      expect((await s.sessions({ player: who })).map((r) => r.name)).toEqual(["support"]);
      await s.deleteSessionBlob(key("support"));
      expect(await s.sessions({ player: who, name: "support" })).toEqual([]);
      await put("support", "{}", "2026-12-16T00:00:00.000Z");
      expect(await s.forgetSessions({ session: `support.${who}` })).toBe(1);
    });

    it("keeps where a lore entry applies (#197): null for everywhere, read back as planets, and a change of it in the history", async () => {
      const s = await get();
      const cid = `spice-${run}`;
      const base = { id: cid, kind: "theme" as const, title: "Spice", summary: "Short.", text: "Prices up.", data: "{}", author: "human" };
      const made = await s.saveContent(base, "operator", "2026-12-17T10:00:00.000Z");
      expect(made.scope).toBeUndefined();
      const scoped = await s.saveContent({ ...base, scope: { planets: ["rori", "tatooine"] } }, "operator", "2026-12-17T10:01:00.000Z");
      expect(scoped).toMatchObject({ version: 2, scope: { planets: ["rori", "tatooine"] } });
      expect((await s.listContent({ kind: "theme" })).find((c) => c.id === cid)?.scope).toEqual({ planets: ["rori", "tatooine"] });
      await s.saveContent({ ...base, scope: { planets: ["rori", "tatooine"] }, text: "Prices way up." }, "operator", "2026-12-17T10:02:00.000Z");
      const back = await s.saveContent(base, "operator", "2026-12-17T10:03:00.000Z");
      expect(back.scope).toBeUndefined();
      expect((await s.contentHistory(cid)).map((h) => h.what)).toEqual(["edited (where: rori, tatooine to everywhere)", "edited", "edited (where: everywhere to rori, tatooine)", "created"]);
    });

    it("moves an entry's state only from the state it was read in, once, and says whether it moved (#495)", async () => {
      const s = await get();
      const eid = `fete-${run}`;
      await s.saveContent({ id: eid, kind: "event", title: "The fete", summary: "Short.", text: "Lanterns.", data: "{}", author: "human", starts: "2026-12-17T10:00:00.000Z", ends: "2026-12-17T11:00:00.000Z" }, "operator", "2026-12-17T09:00:00.000Z");
      // it is a draft: a move from approved finds nothing to move
      expect(await s.moveContentState(eid, "approved", "ended", "clock", "2026-12-17T11:01:00.000Z")).toBe(false);
      await s.setContentState(eid, "approved", "operator", "2026-12-17T09:30:00.000Z");
      // two clocks that read it approved in the same minute: one moves it, and one line is in its history
      expect(await Promise.all([s.moveContentState(eid, "approved", "ended", "clock", "2026-12-17T11:01:00.000Z"), s.moveContentState(eid, "approved", "ended", "clock", "2026-12-17T11:01:00.000Z")])).toContain(true);
      expect(await s.moveContentState(eid, "approved", "ended", "clock", "2026-12-17T11:02:00.000Z")).toBe(false);
      expect(await s.getContent(eid)).toMatchObject({ state: "ended", updated: "2026-12-17T11:01:00.000Z", version: 1 });
      expect((await s.contentHistory(eid)).map((h) => `${h.who}: ${h.what}`)).toEqual(["clock: approved -> ended", "operator: draft -> approved", "operator: created"]);
      // an entry that is not there
      expect(await s.moveContentState(`nobody-${run}`, "approved", "ended", "clock", "2026-12-17T11:01:00.000Z")).toBe(false);
    });

    it("setting a state to the one an entry already has changes nothing and writes no history line (#529)", async () => {
      const s = await get();
      const eid = `still-${run}`;
      const made = await s.saveContent({ id: eid, kind: "cast", title: "Vess Tarkin", summary: "A moisture farmer.", text: "Quiet.", data: "{}", author: "human" }, "operator", "2026-12-17T09:00:00.000Z");
      await s.setContentState(eid, "draft", "operator", "2026-12-17T09:01:00.000Z");
      expect(await s.getContent(eid)).toEqual(made);
      expect((await s.contentHistory(eid)).map((h) => h.what)).toEqual(["created"]);
      await s.setContentState(eid, "archived", "operator", "2026-12-17T09:02:00.000Z");
      const archived = await s.getContent(eid);
      const history = await s.contentHistory(eid);
      await s.setContentState(eid, "archived", "someone", "2026-12-17T09:03:00.000Z");
      expect(await s.getContent(eid)).toEqual(archived);
      expect(await s.contentHistory(eid)).toEqual(history);
      expect(history.map((h) => h.what)).toEqual(["draft -> archived", "created"]);
    });

    it("an entry kept from before with a field its kind does not have is read back whole, and is refused at its next save by name (#494)", async () => {
      const s = await get();
      // as an earlier version saved them: a save took any field then. No migration touches them
      const cast = { id: `vess-${run}`, kind: "cast" as const, title: "Vess Tarkin", summary: "A moisture farmer.", text: "Nervous. Talks fast.", data: JSON.stringify({ mobile: "commoner", creature: "noble", owes: "a smuggler" }), author: "human" };
      const theme = { id: `drought-${run}`, kind: "theme" as const, title: `The long drought ${run}`, summary: "Water is short.", text: "Every well is guarded.", data: JSON.stringify({ tone: "grim" }), author: "ai" };
      for (const entry of [cast, theme]) await s.saveContent(entry, "operator", "2026-12-10T10:00:00.000Z");
      await s.setContentState(theme.id, "approved", "operator", "2026-12-10T10:05:00.000Z");
      expect(JSON.parse((await s.getContent(cast.id))?.data ?? "{}")).toEqual({ mobile: "commoner", creature: "noble", owes: "a smuggler" });
      expect((await s.listContent({ kind: "theme", states: ["approved"] })).find((c) => c.id === theme.id)).toMatchObject({ data: '{"tone":"grim"}', state: "approved", version: 1 });
      // the next save of each: the check a page and a tool ask, on this store
      const again = (entry: typeof cast | typeof theme, data: unknown) => checkDraft({ store: s }, { kind: entry.kind, title: entry.title, summary: entry.summary, text: entry.text, data }, entry.id);
      expect(await again(cast, JSON.parse(cast.data))).toMatchObject({ ok: false, refusal: "data.creature and data.owes are not fields of a cast entry. The data of a cast entry has mobile, mood and knows: take them out, and put what they say in one of those or in the entry's text" });
      expect(await again(theme, JSON.parse(theme.data))).toMatchObject({ ok: false, refusal: "data.tone is not a field of a theme. The data of a theme has schedule and headlines: take it out, and put what it says in one of those or in the entry's text" });
      // nothing was written by being refused
      expect((await s.getContent(cast.id))?.version).toBe(1);
      expect((await s.getContent(theme.id))?.data).toBe('{"tone":"grim"}');
      // with the fields taken out it is saved as a new version, and the version it was is in its history
      const taken = await again(cast, { mobile: "commoner" });
      expect(taken.ok).toBe(true);
      if (!taken.ok) return;
      expect(await s.saveContent({ ...taken.input, author: "human" }, "operator", "2026-12-18T10:00:00.000Z")).toMatchObject({ version: 2, data: '{"mobile":"commoner"}' });
      expect((await s.contentHistory(cast.id)).map((h) => h.what)).toEqual(["edited", "created"]);
    });

    it("keeps a story, its notes and its state", async () => {
      const s = await get();
      const made = await s.openStory({ id, player, title: "The Well", brief: BRIEF }, "2026-12-16T12:00:00.000Z");
      expect(made).toMatchObject({ id, player, status: "open", brief: BRIEF });
      await s.addNote(id, "note", "She spared the raider.", "2026-12-16T12:05:00.000Z");
      await s.addNote(id, "scene", "cast 3 x tusken_raider", "2026-12-16T12:06:00.000Z");
      expect(await s.notes(id, 10)).toEqual([
        { ts: "2026-12-16T12:05:00.000Z", kind: "note", text: "She spared the raider." },
        { ts: "2026-12-16T12:06:00.000Z", kind: "scene", text: "cast 3 x tusken_raider" },
      ]);
      expect(await s.notes(id, 1)).toHaveLength(1);
      expect(await s.countOpen(player)).toBe(1);
      const listed = (await s.listStories({ player, status: "open" }))[0];
      expect(listed).toMatchObject({ id, notes: 2, lastNote: "2026-12-16T12:06:00.000Z", updated: "2026-12-16T12:06:00.000Z" });
      await s.setBrief(id, "A new plan.", "2026-12-16T12:07:00.000Z");
      expect((await s.getStory(id))?.brief).toBe("A new plan.");
      await s.closeStory(id, "2026-12-16T12:08:00.000Z");
      expect(await s.countOpen(player)).toBe(0);
      expect(await s.listStories({ player, status: "open" })).toEqual([]);
      expect((await s.listStories({ player }))[0]).toMatchObject({ status: "closed", result: "done", archived: false });
      expect(await s.getStory(`missing-${run}`)).toBeUndefined();
    });

    it("keeps how a story ended, and leaves archived stories out of lists unless asked", async () => {
      const s = await get();
      const other = `ended-${run}`;
      await s.openStory({ id: other, player, title: "Ended", brief: BRIEF }, "2026-12-16T12:10:00.000Z");
      expect(await s.getStory(other)).toMatchObject({ status: "open", archived: false });
      expect((await s.getStory(other))?.result).toBeUndefined();
      await s.closeStory(other, "2026-12-16T12:11:00.000Z", "failed");
      expect(await s.getStory(other)).toMatchObject({ status: "closed", result: "failed" });
      await s.archiveStory(other, true, "2026-12-16T12:12:00.000Z");
      expect((await s.listStories({ player })).map((x) => x.id)).not.toContain(other);
      expect((await s.listStories({ player, archived: "with" })).map((x) => x.id)).toContain(other);
      expect((await s.listStories({ player, archived: "only" })).map((x) => x.id)).toEqual([other]);
      await s.archiveStory(other, false, "2026-12-16T12:13:00.000Z");
      expect((await s.listStories({ player, status: "closed" })).map((x) => x.id)).toContain(other);
    });

    it("refuses a second story with the same id", async () => {
      const s = await get();
      await expect(s.openStory({ id, player, title: "Again", brief: BRIEF }, "2026-12-16T13:00:00.000Z")).rejects.toThrow();
    });

    it("records tool calls and finds them again", async () => {
      const s = await get();
      const base = { role: "stage", client: "test", ms: 12.4, story: id, player };
      await s.recordCall({ ...base, ts: "2026-12-16T12:00:01.000Z", tool: `actor_${run}`, args: '{"do":"say"}', result: "said", isError: false });
      await s.recordCall({ ...base, ts: "2026-12-16T12:00:02.000Z", tool: `grant_${run}`, args: "{}", result: "error: unknown tool", isError: true, role: "companion", story: undefined });
      await s.recordCall({ ...base, ts: "2026-12-16T12:00:03.000Z", tool: `actor_${run}`, args: "{}", result: "x".repeat(9000), isError: false });
      const mine = await s.calls({ player });
      expect(mine.map((c) => c.ts)).toEqual(["2026-12-16T12:00:03.000Z", "2026-12-16T12:00:02.000Z", "2026-12-16T12:00:01.000Z"]);
      expect(mine[0]?.result.length).toBe(4001);
      expect(mine[2]).toEqual({ n: expect.any(Number), ts: "2026-12-16T12:00:01.000Z", role: "stage", client: "test", tool: `actor_${run}`, args: '{"do":"say"}', result: "said", isError: false, ms: 12, story: id, player });
      expect((await s.calls({ player, errorsOnly: true })).map((c) => c.role)).toEqual(["companion"]);
      expect(await s.calls({ tool: `actor_${run}`, story: id, limit: 1 })).toHaveLength(1);
      expect(await s.calls({ player, since: "2026-12-16T12:00:02.500Z" })).toHaveLength(1);
      expect(await s.calls({ player, role: "stage" })).toHaveLength(2);
    });

    it("keeps an event's run and its attendance (#325), each written whole and read back", async () => {
      const s = await get();
      const event = `gathering-${run}`;
      const at = "2026-12-17T10:00:00.000Z";
      expect(await s.getEventRun(event)).toBeUndefined();
      await s.putEventRun({ event, state: "waiting", reward: '{"kind":"badge"}', rule: '{"minutes":10}', result: "no database" }, at);
      await s.putEventRun({ event, state: "open", herald: "wh-abcdefgh", reward: '{"kind":"badge"}', rule: '{"minutes":10}', opened: at, boot: "b1", alive: at }, "2026-12-17T10:01:00.000Z");
      expect(await s.getEventRun(event)).toEqual({ event, state: "open", herald: "wh-abcdefgh", reward: '{"kind":"badge"}', rule: '{"minutes":10}', opened: at, boot: "b1", alive: at, updated: "2026-12-17T10:01:00.000Z" });
      expect((await s.eventRuns({ states: ["open"] })).map((r) => r.event)).toContain(event);
      expect((await s.eventRuns({ states: ["closed"] })).map((r) => r.event)).not.toContain(event);
      const kira = `kira${run}`;
      await s.putAttendance({ event, player: kira, oid: "101", seconds: 0, said: false, first: at, last: at, since: at, paid: false });
      await s.putAttendance({ event, player: `tobin${run}`, seconds: 0, said: true, first: "2026-12-17T10:00:05.000Z", last: at, paid: false });
      expect((await s.openPresences(kira)).map((a) => a.event)).toEqual([event]);
      await s.putAttendance({ event, player: kira, oid: "101", account: "hash", seconds: 660, said: false, first: at, last: "2026-12-17T10:11:00.000Z", paid: true });
      expect(await s.openPresences(kira)).toEqual([]);
      expect(await s.attendance(event)).toEqual([
        { event, player: kira, oid: "101", account: "hash", seconds: 660, said: false, first: at, last: "2026-12-17T10:11:00.000Z", paid: true },
        { event, player: `tobin${run}`, seconds: 0, said: true, first: "2026-12-17T10:00:05.000Z", last: at, paid: false },
      ]);
    });

    if (reopen) {
      it("still has it all after being opened again", async () => {
        const s = await reopen();
        stores.push(s);
        expect((await s.getStory(id))?.status).toBe("closed");
        expect(await s.notes(id, 10)).toHaveLength(2);
        expect(await s.calls({ player })).toHaveLength(3);
        // feedback survives a restart, with its copy of the subject
        expect((await s.listFeedback({ kind: "story", subject: `the-well-${run}`.slice(0, 48) })).map((f) => [f.by, f.verdict, f.context])).toEqual([["operator", "good", "STORY"]]);
      });
    }
  });
}

const file = join(mkdtempSync(join(tmpdir(), "swg-store-")), "state", "stories.db");
behaves("store on a SQLite file", () => openStore({ file }), () => openStore({ file }));

let memory: Promise<Store> | undefined;
behaves("store in memory", () => (memory ??= openStore({})));

const url = process.env.TEST_DATABASE_URL;
if (url) {
  describe("migrations on PostgreSQL", () => {
    it("are applied once when several processes start on an empty database together", async () => {
      const { default: pg } = await import("pg");
      const schema = `race_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      await admin.query(`create schema ${schema}`);
      try {
        const there = new URL(url);
        there.searchParams.set("options", `-c search_path=${schema}`);
        const stores = await Promise.all(Array.from({ length: 6 }, () => openStore({ databaseUrl: there.toString() })));
        const applied = await admin.query(`select id from ${schema}.schema_migration order by id`);
        expect(applied.rows.map((r: { id: number }) => Number(r.id))).toEqual([...MIGRATION_IDS]);
        await Promise.all(stores.map((s) => s.close()));
      } finally {
        await admin.query(`drop schema ${schema} cascade`);
        await admin.end();
      }
    });
  });
}
if (url) {
  describe("migrations 35, 36 and 37 on PostgreSQL", () => {
    it("gives a store that holds something the ruleset Custom as it behaved, and a fresh store none", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const schemas = ["fresh", "used"].map((k) => `rs_${k}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
      const at = (schema: string) => {
        const there = new URL(url);
        there.searchParams.set("options", `-c search_path=${schema}`);
        return there.toString();
      };
      try {
        for (const schema of schemas) await admin.query(`create schema ${schema}`);
        const [fresh = "", used = ""] = schemas;
        const f = await openStore({ databaseUrl: at(fresh) });
        expect((await f.settings()).ruleset).toBeUndefined();
        await f.close();
        await (await openStore({ databaseUrl: at(used) })).close();
        await admin.query(`delete from ${used}.schema_migration where id = 35`);
        await admin.query(`insert into ${used}.tool_call (ts, role, client, tool, args, result, is_error, ms) values ('t', 'developer', '', 'status', '{}', 'ok', 0, 1)`);
        const s = await openStore({ databaseUrl: at(used) });
        const saved = await s.settings();
        expect(saved.ruleset).toMatchObject({ value: "custom", by: "upgrade" });
        expect(saved["ruleset.sandbox"]?.value).toBe("team");
        expect(saved["ruleset.testList"]?.value).toBe("free");
        expect(saved.ruleset?.updated).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
        await s.close();
        // migration 36 (#326): a narrator name is the Game Master's, words only; the others are as they were
        await admin.query(`alter table ${used}.name drop column starts`);
        await admin.query(`delete from ${used}.schema_migration where id = 36`);
        await admin.query(`insert into ${used}.name (key, name, mode, access, characters, is_on, greeting, updated, updated_by, answers, limits, level) values ('chronicler', 'Chronicler', 'narrator', 'everyone', '[]', 1, '', 't', 'kira', 1, null, 0), ('holocron', 'Holocron', 'gamemaster', 'everyone', '[]', 1, '', 't', 'kira', 1, null, 0)`);
        const n = await openStore({ databaseUrl: at(used) });
        expect((await n.tellNames()).map((x) => `${x.name} ${x.mode} ${x.starts ?? "stories"}`)).toEqual(["Chronicler gamemaster words", "Holocron gamemaster stories"]);
        await n.close();
        // migration 37 (#327): a Writer name is switched off by the upgrade and kept
        await admin.query(`delete from ${used}.schema_migration where id = 37`);
        await admin.query(`insert into ${used}.name (key, name, mode, access, characters, is_on, greeting, updated, updated_by, answers, limits, level) values ('writer', 'Writer', 'author', 'staff', '[]', 1, '', 't', 'kira', 1, null, 0)`);
        const w = await openStore({ databaseUrl: at(used) });
        expect((await w.tellNames()).find((x) => x.name === "Writer")).toMatchObject({ on: false, updatedBy: "upgrade" });
        await w.close();
      } finally {
        for (const schema of schemas) await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });

  describe("migration 43 on PostgreSQL", () => {
    it("leaves saved rulesets alone, including removed profiles", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const values = ["relaxed", "developer", "official", "custom", undefined];
      const schemas = values.map((n) => `rn_${n ?? "none"}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
      const at = (schema: string) => {
        const there = new URL(url);
        there.searchParams.set("options", `-c search_path=${schema}`);
        return there.toString();
      };
      try {
        for (const [i, schema] of schemas.entries()) {
          await admin.query(`create schema ${schema}`);
          const s0 = await openStore({ databaseUrl: at(schema) });
          const value = values[i];
          if (value) await s0.setSetting("ruleset", value, "operator", "2026-12-01T10:00:00.000Z");
          await s0.close();
          await admin.query(`delete from ${schema}.schema_migration where id = 43`);
          // 43 arrives after 44 (#441 was released first): a store that has applied 44 and not 43 still applies 43
          expect((await admin.query(`select id from ${schema}.schema_migration where id in (43, 44)`)).rows.map((r) => Number(r.id))).toEqual([44]);
          const s = await openStore({ databaseUrl: at(schema) });
          expect((await admin.query(`select id from ${schema}.schema_migration where id in (43, 44) order by id`)).rows.map((r) => Number(r.id))).toEqual([43, 44]);
          await expectUnchangedRuleset(s, value);
          await s.close();
        }
      } finally {
        for (const schema of schemas) await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });

  describe("migration 47 on PostgreSQL", () => {
    it("merges the Sandbox into the Game Master: every name and access list kept, the switch written out, nothing looser (#510)", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const cases = [{}, { sandboxOff: true }, { core3: true }] as const;
      const schemas = cases.map((_, i) => `sb_${i}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
      const at = (schema: string) => {
        const there = new URL(url);
        there.searchParams.set("options", `-c search_path=${schema}`);
        return there.toString();
      };
      try {
        for (const [i, o] of cases.entries()) {
          const schema = schemas[i] as string;
          await admin.query(`create schema ${schema}`);
          const s0 = await openStore({ databaseUrl: at(schema) });
          await sandboxBefore(s0, o);
          await s0.close();
          await admin.query(`delete from ${schema}.schema_migration where id = 47`);
          await admin.query(`alter table ${schema}.turn drop column asked`);
          const s = await openStore({ databaseUrl: at(schema) });
          await expectSandboxMerged(s, o);
          await s.close();
        }
      } finally {
        for (const schema of schemas) await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });

  describe("migration 45 on PostgreSQL", () => {
    it("gives a store with more than three themes told the number it tells at once, and a store with three none", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const cases = [[5, "5"], [3, undefined]] as const;
      const schemas = cases.map(([n]) => `th_${n}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
      const at = (schema: string) => {
        const there = new URL(url);
        there.searchParams.set("options", `-c search_path=${schema}`);
        return there.toString();
      };
      try {
        for (const [i, [told, row]] of cases.entries()) {
          const schema = schemas[i] as string;
          await admin.query(`create schema ${schema}`);
          const s0 = await openStore({ databaseUrl: at(schema) });
          await themesBefore(s0, told);
          expect((await s0.settings()).themesAtOnce).toBeUndefined();
          await s0.close();
          await admin.query(`drop table ${schema}.theme_turn`);
          await admin.query(`delete from ${schema}.schema_migration where id = 45`);
          const s = await openStore({ databaseUrl: at(schema) });
          const saved = (await s.settings()).themesAtOnce;
          if (row) {
            expect(saved).toMatchObject({ value: row, by: "upgrade" });
            expect(saved?.updated).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
          } else expect(saved).toBeUndefined();
          expect(await s.themeTurns()).toEqual([]);
          await s.close();
        }
      } finally {
        for (const schema of schemas) await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });

  describe("migration 46 on PostgreSQL", () => {
    it("archives every entry of the three template kinds with a line in its history, and changes nothing else", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const schema = `kinds_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
      const there = new URL(url);
      there.searchParams.set("options", `-c search_path=${schema}`);
      try {
        await admin.query(`create schema ${schema}`);
        const s0 = await openStore({ databaseUrl: there.toString() });
        const before = await kindsBefore(s0);
        await s0.close();
        await admin.query(`delete from ${schema}.schema_migration where id = 46`);
        const s = await openStore({ databaseUrl: there.toString() });
        await expectTemplatesArchived(s, before);
        await s.close();
      } finally {
        await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });

  describe("migration 51 on PostgreSQL", () => {
    it("drops what was earned and not paid in the old shape, and keeps the rest (#392)", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const schema = `owed_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
      const there = new URL(url);
      there.searchParams.set("options", `-c search_path=${schema}`);
      try {
        await admin.query(`create schema ${schema}`);
        const s0 = await openStore({ databaseUrl: there.toString() });
        const before = await owedBefore(s0);
        await s0.close();
        // as the release before #392 left it: 51 not applied
        await admin.query(`delete from ${schema}.schema_migration where id = 51`);
        const s = await openStore({ databaseUrl: there.toString() });
        await expectOwedDropped(s, before);
        await s.close();
      } finally {
        await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });

  describe("migration 42 on PostgreSQL", () => {
    it("closes again a ticket a change beside its close wrote over, and leaves every other ticket as it was", async () => {
      const { default: pg } = await import("pg");
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      const schema = `tk_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
      const there = new URL(url);
      there.searchParams.set("options", `-c search_path=${schema}`);
      try {
        await admin.query(`create schema ${schema}`);
        const s0 = await openStore({ databaseUrl: there.toString() });
        const raced = await raceLeftTickets(s0);
        await s0.close();
        await admin.query(`alter table ${schema}.ticket drop column version`);
        await admin.query(`delete from ${schema}.schema_migration where id = 42`);
        const s = await openStore({ databaseUrl: there.toString() });
        await expectRaceMended(s, raced);
        await s.close();
      } finally {
        await admin.query(`drop schema if exists ${schema} cascade`);
        await admin.end();
      }
    }, 30_000);
  });
}

/**
 * Migration 51 (#392): a store with rows in each old shape of what was earned and not paid: an unsettled grant's claim,
 * a reward choice's row, a chronicle's record, an owed row, a promise and a given gift, and three payouts (waiting, one
 * claimed and being paid, one paid), beside rows the migration leaves (a story run, the news edition).
 */
async function owedBefore(s0: Store) {
  const ts = "2026-12-17T09:00:00.000Z";
  const gift = (state: "promised" | "given") => ({ ts, role: "service", client: "", player: "kira", kind: "credits", amount: 100, value: 100, source: "quest" as const, state, text: "" });
  const promised = await s0.addGift(gift("promised"));
  const given = await s0.addGift(gift("given"));
  for (const k of ["grant:unsettled:kira:abc", "earned:kira:chronicle:700:0", "reward-choice:700", "chronicle:700", "runof:700", "news:edition"]) await s0.kvSet(k, "{}");
  await s0.addPayout({ player: "kira", arc: "a", phase: 0, rewards: "[]" }, ts);
  await s0.addPayout({ player: "kira", arc: "a", phase: 1, rewards: "[]" }, ts);
  await s0.addPayout({ player: "kira", arc: "a", phase: 2, rewards: "[]" }, ts);
  const [waiting, claimed, done] = await s0.payouts({ arc: "a" });
  await s0.markPayoutPaid(claimed!.n, "being paid x1y2", ts);
  await s0.markPayoutPaid(done!.n, "100 credits paid", ts);
  return { promised, given, waiting: waiting!.n, claimed: claimed!.n, done: done!.n };
}

/** What migration 51 leaves of `owedBefore`'s rows: the old shapes dropped, every other row as it was. */
async function expectOwedDropped(s: Store, b: Awaited<ReturnType<typeof owedBefore>>) {
  expect((await s.kvPrefix("")).map((r) => r.k).sort()).toEqual(["news:edition", "runof:700"]);
  expect((await s.gifts({ player: "kira", states: ["promised", "given", "dropped"] })).map((g) => `${g.n} ${g.state}`).sort()).toEqual([`${b.given} given`, `${b.promised} dropped`].sort());
  const after = await s.payouts({ arc: "a" });
  expect(after.find((p) => p.n === b.waiting)?.result).toBe("NOT paid: dropped when the store moved to the owed-rewards ledger (#392)");
  expect(after.find((p) => p.n === b.claimed)?.result).toBe("NOT paid: dropped when the store moved to the owed-rewards ledger (#392)");
  expect(after.find((p) => p.n === b.done)?.result).toBe("100 credits paid");
  expect(await s.payouts({ arc: "a", pending: true })).toEqual([]);
}

/**
 * Migration 45 (#486): themes as a store held them before a theme had a time. `told`: approved or switched on (one of
 * them active); `others`: a draft and an archived one each, which are not told and do not count.
 */
async function themesBefore(s: Store, told: number, others = 1): Promise<void> {
  const at = "2026-12-01T10:00:00.000Z";
  const save = async (id: string) => s.saveContent({ ...checkContent({ kind: "theme", title: `The ${id}`, summary: "S", text: "X" }, id), author: "human" }, "operator", at);
  for (let i = 0; i < told; i++) {
    await save(`told-${i}`);
    await s.setContentState(`told-${i}`, "approved", "operator", at);
    if (i === 0) await s.setContentState(`told-${i}`, "active", "operator", at);
  }
  for (let i = 0; i < others; i++) {
    await save(`draft-${i}`);
    await save(`gone-${i}`);
    await s.setContentState(`gone-${i}`, "approved", "operator", at);
    await s.setContentState(`gone-${i}`, "archived", "operator", at);
  }
}

/**
 * Migration 46 (#482): a store as the release before it left it, with an entry of every kind, the three template kinds
 * in every state they could be in, one saved twice and one written for some planets. Returns how each read before.
 */
async function kindsBefore(s: Store): Promise<Map<string, Content>> {
  const at = "2026-12-01T10:00:00.000Z";
  const rows: Array<[id: string, kind: ContentKind, states: ContentState[], data?: string]> = [
    ["a-setting", "setting", ["approved"]],
    ["a-theme", "theme", ["approved", "active"]],
    ["an-event", "event", ["approved"]],
    ["a-cast", "cast", ["approved"], '{"mobile":"commoner"}'],
    ["a-place", "place", ["approved"], '{"planet":"tatooine","x":10,"z":20}'],
    ["a-story", "story", ["approved"], '{"quests":[{"title":"Q","text":"T","steps":[{"kind":"message","title":"Go","text":"Go."}],"rewards":[]}]}'],
    ["an-arc", "arc", [], '{"phases":[{"title":"P","text":"T"}]}'],
    ["st-approved", "story_template", ["approved"]],
    ["st-active", "story_template", ["approved", "active"]],
    ["sc-draft", "scene_template", []],
    ["sc-ended", "scene_template", ["approved", "active", "ended"]],
    ["ch-archived", "chronicle_template", ["approved", "archived"]],
    ["ch-approved", "chronicle_template", ["approved"]],
  ];
  for (const [id, kind, states, data] of rows) {
    await s.saveContent({ id, kind, title: `The ${id}`, summary: `S ${id}.`, text: `Text of ${id}.`, data: data ?? "{}", author: "human", ...(kind === "event" ? { starts: "2026-12-20T10:00:00.000Z" } : {}) }, "operator", at);
    for (const state of states) await s.setContentState(id, state, "operator", at);
  }
  // a template saved twice (its versions are kept), and one written for some planets (its scope is kept)
  await s.saveContent({ id: "st-approved", kind: "story_template", title: "The st-approved", summary: "S st-approved.", text: "Second words.", data: "{}", author: "both", scope: { planets: ["naboo"] } }, "operator", "2026-12-02T10:00:00.000Z");
  return new Map((await s.listContent({})).map((c) => [c.id, c]));
}

/** After migration 46: every template entry archived with its words, versions and a history line; nothing else moved. */
async function expectTemplatesArchived(s: Store, before: Map<string, Content>): Promise<void> {
  const after = new Map((await s.listContent({})).map((c) => [c.id, c]));
  expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
  for (const [id, was] of before) {
    const now = after.get(id) as Content;
    const retired = (RETIRED_KINDS as readonly string[]).includes(was.kind);
    // the words, the data, where it applies, who wrote it and the version are kept for every entry
    expect({ ...now, state: was.state, updated: was.updated }, id).toEqual(was);
    const history = await s.contentHistory(id);
    if (!retired || was.state === "archived") {
      // nothing else moved, and no line was written
      expect(now.state, id).toBe(was.state);
      expect(now.updated, id).toBe(was.updated);
      expect(history.some((h) => h.who === "upgrade"), id).toBe(false);
      continue;
    }
    expect(now.state, id).toBe("archived");
    expect(now.updated, id).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(history[0], id).toMatchObject({ who: "upgrade", what: `${was.state} -> archived (store migration 46: the template kinds are retired)`, title: was.title, text: "" });
    // the lines before it are as they were: the versions a person saved are still read
    expect(history.slice(1).map((h) => h.who), id).not.toContain("upgrade");
  }
  expect((await s.contentHistory("st-approved")).filter((h) => h.what.startsWith("edited")).map((h) => h.text)).toEqual(["Second words."]);
  expect(after.get("st-approved")).toMatchObject({ version: 2, text: "Second words.", scope: { planets: ["naboo"] } });
}

/** Migration 43 keeps the saved row and adds no switches. Removed names fall back to the configuration or Official. */
async function expectUnchangedRuleset(s: Store, value: string | undefined): Promise<void> {
  const saved = await s.settings();
  expect(saved).toEqual(value ? { ruleset: { value, by: "operator", updated: "2026-12-01T10:00:00.000Z" } } : {});
  if (value === "relaxed" || value === "developer") {
    expect(rulesetFrom(saved)).toEqual({ ruleset: "official", switches: OFFICIAL, from: "unset" });
    expect(rulesetFrom(saved, { ruleset: "testing" })).toEqual({ ruleset: "testing", switches: TESTING, from: "configuration", configured: "testing" });
  }
}

/** Rows as the release before #510 left them: the Sandbox's agent, its names, its switch, its policy, its tools switched off, a turn. */
const T47 = "2026-12-10T09:00:00.000Z";
const tellName = (name: string, mode: string, access: TellName["access"], characters: string[] = [], level?: number): TellName => ({ name, mode, access, characters, on: true, greeting: "", answers: true, limits: { ...TURN_LIMITS_DEFAULT }, ...(level !== undefined ? { level } : {}) });
async function sandboxBefore(s: Store, o: { core3?: boolean; sandboxOff?: boolean } = {}): Promise<void> {
  if (!o.core3) await s.addAgent({ id: "a-gm", name: "Game master", role: "gamemaster", defined: "gamemaster", tokenHash: "h-gm" }, T47);
  await s.addAgent({ id: "a-staff", name: "Sandbox", role: "staff", defined: "staff", tokenHash: "h-staff" }, T47);
  await s.addAgent({ id: "a-mine", name: "Sandbox", role: "staff", tokenHash: "h-mine" }, T47);
  if (o.sandboxOff) await s.setAgentOff("a-staff", T47, "operator", T47);
  await s.setSetting("ruleset", "custom", "operator", T47);
  await s.setSetting("ruleset.sandbox", o.core3 ? "everyone" : "team", "operator", T47);
  await s.setSetting("ruleset.caps", "held", "operator", T47);
  await s.setSetting("mode.policy.staff", "all", "operator", T47);
  await s.setSetting("agent.tools.off.staff", JSON.stringify(["grant", "spawn"]), "operator", T47);
  if (!o.core3) await s.setSetting("agent.tools.off.gamemaster", JSON.stringify(["chronicle"]), "operator", T47);
  await s.saveTellName(tellName("GM", "staff", "staff", [], 10), "operator", T47);
  await s.saveTellName(tellName("Crew", "staff", "list", ["kira", "mira"]), "operator", T47);
  await s.saveTellName(tellName("Support", "support", "everyone"), "operator", T47);
  await s.queueTurn({ kind: "tell", name: "GM", mode: "staff", player: "kira", lane: "gm:kira", tell: 1, text: "heal me" }, T47);
}

/** Migration 47 (#510): every name and access list kept, bound to the Game Master; the switch written out as three; nothing looser. */
async function expectSandboxMerged(s: Store, o: { core3?: boolean; sandboxOff?: boolean } = {}): Promise<void> {
  const saved = await s.settings();
  const kept = { by: "operator", updated: T47 };
  // what a player may ask for themselves is the old switch's value, who chose it and when kept; the two new ones are as the server behaved
  expect(saved["ruleset.sandbox"]).toBeUndefined();
  expect(saved["ruleset.forSelf"]).toEqual({ value: o.core3 ? "everyone" : "team", ...kept });
  expect(saved["ruleset.forOthers"]).toEqual({ value: "nobody", ...kept });
  expect(saved["ruleset.forWorld"]).toEqual({ value: "everyone", ...kept });
  expect(saved.ruleset).toEqual({ value: "custom", ...kept });
  expect(rulesetFrom(saved).switches).toMatchObject({ forSelf: o.core3 ? "everyone" : "team", forOthers: "nobody", forWorld: "everyone", caps: "held" });
  const names = Object.fromEntries((await s.tellNames()).map((n) => [n.name, n]));
  const mode = o.core3 ? "staff" : "gamemaster";
  // every name kept, with who may use it: the Game Master's now (Core3's has the id staff)
  expect(names.GM).toMatchObject({ mode, access: "staff", characters: [], level: 10, on: !o.sandboxOff, answers: true });
  expect(names.Crew).toMatchObject({ mode, access: "list", characters: ["kira", "mira"], on: !o.sandboxOff });
  expect(names.Support).toMatchObject({ mode: "support", access: "everyone", on: true });
  const agents = Object.fromEntries((await s.agents()).map((a) => [a.id, a]));
  if (o.core3) {
    // Core3's agent of the staff mode is its Game Master; one made by hand keeps its name, and the mode its settings
    expect([agents["a-staff"]?.name, agents["a-mine"]?.name]).toEqual(["Game master", "Sandbox"]);
    expect(saved["mode.policy.gamemaster"]).toBeUndefined();
    expect(saved["agent.tools.off.gamemaster"]).toBeUndefined();
    expect(saved["mode.policy.staff"]?.value).toBe("all");
  } else {
    // no backwards compatibility: the Sandbox's agents and settings are gone with its mode, and the Game Master's are its own
    expect(agents["a-staff"]).toBeUndefined();
    expect(agents["a-mine"]).toBeUndefined();
    expect(agents["a-gm"]).toMatchObject({ name: "Game master" });
    expect(saved["mode.policy.staff"]).toBeUndefined();
    expect(saved["agent.tools.off.staff"]).toBeUndefined();
    expect(saved["mode.policy.gamemaster"]).toBeUndefined();
    expect(JSON.parse(saved["agent.tools.off.gamemaster"]?.value ?? "[]")).toEqual(["chronicle"]);
  }
  // a turn says whether a player asked for it; one from before is taken for one nobody asked for
  expect((await s.turns({ player: "kira", limit: 5 })).map((t) => t.asked)).toEqual([false]);
  const { turn } = await s.queueTurn({ kind: "tell", name: "GM", mode: "gamemaster", player: "mira", lane: "gm:mira", tell: 2, text: "heal me", asked: true }, T47);
  expect((await s.getTurn(turn.n))?.asked).toBe(true);
}

/**
 * Tickets as a store from before #410 may hold them: one closed, one whose close a verify beside it wrote over (closed_as
 * and the close's summary, state verified), and one open.
 */
async function raceLeftTickets(s: Store): Promise<{ closed: number; raced: number; open: number }> {
  const at = "2026-12-17T12:11:29.000Z";
  const add = (words: string) => s.addTicket({ player: "kira", words, role: "support", client: "test" }, at);
  const closed = await add("closed as it should be");
  await s.updateTicket(closed.id, { state: "closed", closedAs: "not_a_fault", summary: "Nothing was wrong." }, at);
  const raced = await add("a close and a verify side by side");
  await s.updateTicket(raced.id, { state: "closed", closedAs: "cannot_fix", summary: "It cannot be put right here." }, at);
  await s.updateTicket(raced.id, { state: "verified", verified: "yes" }, at);
  const open = await add("still open");
  return { closed: closed.id, raced: raced.id, open: open.id };
}

async function expectRaceMended(s: Store, t: { closed: number; raced: number; open: number }): Promise<void> {
  expect(await s.getTicket(t.raced)).toMatchObject({ state: "closed", closedAs: "cannot_fix", summary: "It cannot be put right here.", version: 0 });
  expect((await s.getTicket(t.raced))?.updated).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const said = (await s.ticketEntries(t.raced)).at(-1);
  expect(said).toMatchObject({ kind: "note", who: "the service", text: "Closed again by the update (store migration 42): it was closed as cannot fix, and a change that ran beside the close wrote the state verified over it. A closed ticket stays closed." });
  expect(await s.getTicket(t.closed)).toMatchObject({ state: "closed", closedAs: "not_a_fault", updated: "2026-12-17T12:11:29.000Z" });
  expect(await s.getTicket(t.open)).toMatchObject({ state: "raised", updated: "2026-12-17T12:11:29.000Z" });
  expect(await s.ticketEntries(t.closed)).toEqual([]);
  expect((await s.tickets({ open: true, player: "kira" })).map((x) => x.id)).toEqual([t.open]);
}
if (url) behaves("store on PostgreSQL", () => openStore({ databaseUrl: url }), () => openStore({ databaseUrl: url }));
else describe.skip("store on PostgreSQL (set TEST_DATABASE_URL)", () => it("is skipped", () => undefined));

describe("store helpers", () => {
  it("turns ? placeholders into PostgreSQL's", () => {
    expect(numbered("insert into t (a, b) values (?, ?) where c = ?")).toBe("insert into t (a, b) values ($1, $2) where c = $3");
  });

  it("describes a database without its password", () => {
    expect(describeUrl("postgres://gm:secret@db.internal:5432/gamemaster")).toBe("db.internal:5432/gamemaster");
    expect(describeUrl("not a url")).toBe("postgres");
  });

  it("makes ids from titles", () => {
    expect(storyId("The Well at Dusk!", 0)).toBe("the-well-at-dusk-0000");
    expect(storyId("???", 0.5)).toMatch(/^story-[a-z0-9]{4}$/);
  });

  it("a story id is 3 to 60 characters, the length the bridge accepts (#533)", () => {
    expect(STORY_ID.test("ab")).toBe(false);
    expect(STORY_ID.test("abc")).toBe(true);
    expect(STORY_ID.test("a".repeat(60))).toBe(true);
    expect(STORY_ID.test("a".repeat(61))).toBe(false);
    expect(STORY_ID.test("The-Well")).toBe(false);
  });

  it("shares one store per file, and one memory store per owner", async () => {
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "s.db");
    const a = {};
    const b = {};
    expect(await sharedStore({ file: f }, a)).toBe(await sharedStore({ file: f }, b));
    expect(await sharedStore({}, a)).toBe(await sharedStore({}, a));
    expect(await sharedStore({}, a)).not.toBe(await sharedStore({}, b));
    expect(SCHEMA_VERSION).toBeGreaterThanOrEqual(2);
  });

  it("opens a file made by the first schema and brings it up to date", async () => {
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "old.db");
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const old = new sqlite.DatabaseSync(f);
    old.exec("create table story (id text primary key, player text not null, title text not null, status text not null, brief text not null, created text not null, updated text not null)");
    old.exec("create table story_note (n integer primary key autoincrement, story text not null references story (id), ts text not null, kind text not null, text text not null)");
    old.exec("insert into story values ('old-0000', 'kira', 'Old', 'open', 'b', 't', 't')");
    old.close();
    const s = await openStore({ file: f });
    expect((await s.getStory("old-0000"))?.title).toBe("Old");
    await s.recordCall({ ts: "t", role: "gm", client: "", tool: "status", args: "{}", result: "ok", isError: false, ms: 1 });
    expect(await s.calls({})).toHaveLength(1);
    await s.close();
  });

  it("gives a store that holds something the ruleset Custom as it behaved, and a fresh store none (migration 35)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const fresh = join(mkdtempSync(join(tmpdir(), "swg-store-")), "fresh.db");
    const f = await openStore({ file: fresh });
    expect((await f.settings()).ruleset).toBeUndefined();
    await f.close();
    // As if made by the release before rulesets: everything but 35 applied, and a call in it.
    const used = join(mkdtempSync(join(tmpdir(), "swg-store-")), "used.db");
    await (await openStore({ file: used })).close();
    const db = new sqlite.DatabaseSync(used);
    db.exec("delete from schema_migration where id = 35");
    db.exec("insert into tool_call (ts, role, client, tool, args, result, is_error, ms) values ('t', 'developer', '', 'status', '{}', 'ok', 0, 1)");
    db.close();
    const s = await openStore({ file: used });
    const saved = await s.settings();
    expect(Object.fromEntries(Object.entries(saved).filter(([k]) => k.startsWith("ruleset")).map(([k, v]) => [k, v.value]))).toEqual({
      ruleset: "custom",
      "ruleset.sandbox": "team",
      "ruleset.askedGifts": "yes",
      "ruleset.byHand": "free",
      "ruleset.adminLevel": "yes",
      "ruleset.agentGives": "anything",
      "ruleset.code": "on",
      "ruleset.rehearsals": "off",
      "ruleset.testList": "free",
    });
    expect(saved.ruleset).toMatchObject({ by: "upgrade" });
    expect(saved.ruleset?.updated).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    await s.close();
  }, 30_000);

  it("drops what was earned and not paid in the old shape, and keeps the rest (migration 51, #392)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "owed.db");
    const s0 = await openStore({ file: f });
    const before = await owedBefore(s0);
    await s0.close();
    // as the release before #392 left it: 51 not applied
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 51");
    db.close();
    const s = await openStore({ file: f });
    await expectOwedDropped(s, before);
    await s.close();
  }, 30_000);

  it("switches a Writer name off and keeps it, and shows the author's agent as the Writer (migration 37)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "writer.db");
    const s0 = await openStore({ file: f });
    await s0.addAgent({ id: "a-author", name: "Studio author", role: "author", defined: "author", tokenHash: "h1" }, "2026-12-01T00:00:00.000Z");
    await s0.close();
    // as the release before #327 made it: 37 not applied, a Writer in game switched on, and a Writer kept off
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 37");
    db.exec("update agent set name = 'Studio author' where defined = 'author'");
    const row = (name: string, mode: string, on: number) =>
      db.prepare("insert into name (key, name, mode, access, characters, is_on, greeting, updated, updated_by, answers, limits, level, starts) values (?, ?, ?, 'staff', '[]', ?, 'What shall I draft?', 't', 'kira', 1, null, 0, 'stories')").run(name.toLowerCase(), name, mode, on);
    row("Writer", "author", 1);
    row("Quill", "author", 0);
    row("GM", "staff", 1);
    db.close();
    const s = await openStore({ file: f });
    const names = Object.fromEntries((await s.tellNames()).map((n) => [n.name, n]));
    // switched off by the upgrade and kept, everything else of it as it was
    expect(names.Writer).toMatchObject({ mode: "author", on: false, greeting: "What shall I draft?", updatedBy: "upgrade" });
    expect(names.Writer?.updated).toMatch(/^\d{4}-\d\d-\d\dT/);
    // one that was off already is left as a person saved it
    expect(names.Quill).toMatchObject({ on: false, updatedBy: "kira" });
    expect(names.GM).toMatchObject({ mode: "staff", on: true, updatedBy: "kira" });
    expect((await s.agents()).find((a) => a.defined === "author")?.name).toBe("Writer");
    await s.close();
  }, 30_000);

  it("binds a narrator name to the Game Master, words only, and leaves every other name as it was (migration 36)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "names.db");
    await (await openStore({ file: f })).close();
    // as the release before #326 made it: no column starts, 36 not applied, a narrator name among others
    const db = new sqlite.DatabaseSync(f);
    db.exec("alter table name drop column starts");
    db.exec("delete from schema_migration where id = 36");
    const row = (name: string, mode: string, access: string) =>
      db.prepare("insert into name (key, name, mode, access, characters, is_on, greeting, updated, updated_by, answers, limits, level) values (?, ?, ?, ?, '[]', 1, 'Hello.', 't', 'kira', 1, '{\"perDay\":7}', 0)").run(name.toLowerCase(), name, mode, access);
    row("Chronicler", "narrator", "everyone");
    row("Holocron", "gamemaster", "everyone");
    row("Support", "support", "everyone");
    db.close();
    const s = await openStore({ file: f });
    const names = Object.fromEntries((await s.tellNames()).map((n) => [n.name, n]));
    // the same tools as before (the narrator's), its greeting, limits and who saved it kept
    expect(names.Chronicler).toMatchObject({ mode: "gamemaster", starts: "words", access: "everyone", on: true, greeting: "Hello.", updatedBy: "kira", limits: expect.objectContaining({ perDay: 7 }) });
    // a Game Master name starts stories as before: nothing starts answering more than it did
    expect(names.Holocron?.starts).toBeUndefined();
    expect(names.Support).toMatchObject({ mode: "support" });
    expect(names.Support?.starts).toBeUndefined();
    // saved again, a name keeps what it starts
    await s.saveTellName({ ...(names.Holocron as TellName), starts: "words" }, "operator", "t2");
    expect((await s.tellNames()).find((n) => n.name === "Holocron")?.starts).toBe("words");
    await s.close();
  }, 30_000);

  it("closes again a ticket a change beside its close wrote over, and leaves every other ticket as it was (migration 42)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "tickets.db");
    const s0 = await openStore({ file: f });
    const raced = await raceLeftTickets(s0);
    await s0.close();
    // as the release before #410 made it: no column version, 42 not applied
    const db = new sqlite.DatabaseSync(f);
    db.exec("alter table ticket drop column version");
    db.exec("delete from schema_migration where id = 42");
    db.close();
    const s = await openStore({ file: f });
    await expectRaceMended(s, raced);
    await s.close();
  }, 30_000);

  it("leaves saved rulesets alone, including removed profiles (migration 43)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    for (const value of ["relaxed", "developer", "official", "custom", undefined]) {
      const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "ruleset.db");
      const s0 = await openStore({ file: f });
      if (value) await s0.setSetting("ruleset", value, "operator", "2026-12-01T10:00:00.000Z");
      await s0.close();
      const db = new sqlite.DatabaseSync(f);
      db.exec("delete from schema_migration where id = 43");
      // 43 arrives after 44 (#441 was released first): a store that has applied 44 and not 43 still applies 43
      expect(db.prepare("select id from schema_migration where id in (43, 44)").all().map((r) => Number(r.id))).toEqual([44]);
      db.close();
      const s = await openStore({ file: f });
      const after = new sqlite.DatabaseSync(f);
      expect(after.prepare("select id from schema_migration where id in (43, 44) order by id").all().map((r) => Number(r.id))).toEqual([43, 44]);
      after.close();
      await expectUnchangedRuleset(s, value);
      await s.close();
    }
  }, 30_000);

  it("merges the Sandbox into the Game Master: every name and access list kept, the switch written out, nothing looser (migration 47, #510)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    for (const o of [{}, { sandboxOff: true }, { core3: true }] as const) {
      const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "sandbox.db");
      const s0 = await openStore({ file: f });
      await sandboxBefore(s0, o);
      await s0.close();
      const db = new sqlite.DatabaseSync(f);
      db.exec("delete from schema_migration where id = 47");
      db.exec("alter table turn drop column asked");
      db.close();
      const s = await openStore({ file: f });
      await expectSandboxMerged(s, o);
      await s.close();
      // a second start changes nothing
      const again = await openStore({ file: f });
      await expectSandboxMerged(again, o);
      await again.close();
    }
  }, 30_000);

  it("shows the product's agent of the staff mode as the Sandbox, and leaves every other agent's name (migration 38)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "agents.db");
    const s = await openStore({ file: f });
    // as the release before #324 made them
    await s.addAgent({ id: "a-staff", name: "Staff", role: "staff", defined: "staff", tokenHash: "h1" }, "2026-12-01T00:00:00.000Z");
    await s.addAgent({ id: "a-mine", name: "Staff", role: "staff", tokenHash: "h2" }, "2026-12-01T00:00:00.000Z");
    await s.close();
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 38");
    db.close();
    const again = await openStore({ file: f });
    expect((await again.agents()).map((a) => [a.id, a.name, a.role])).toEqual(expect.arrayContaining([["a-staff", "Sandbox", "staff"], ["a-mine", "Staff", "staff"]]));
    await again.close();
  }, 30_000);

  it("shows the product's agent of the qa mode as the Tester, and leaves every other agent's name (migration 39)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "agents.db");
    const s = await openStore({ file: f });
    // as the release before #332 made them
    await s.addAgent({ id: "a-qa", name: "QA", role: "qa", defined: "qa", tokenHash: "h1" }, "2026-12-01T00:00:00.000Z");
    await s.addAgent({ id: "a-mine", name: "QA", role: "qa", tokenHash: "h2" }, "2026-12-01T00:00:00.000Z");
    await s.addAgent({ id: "a-dev", name: "Developer", role: "developer", defined: "developer", tokenHash: "h3" }, "2026-12-01T00:00:00.000Z");
    await s.close();
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 39");
    db.close();
    const again = await openStore({ file: f });
    expect((await again.agents()).map((a) => [a.id, a.name, a.role])).toEqual(expect.arrayContaining([["a-qa", "Tester", "qa"], ["a-mine", "QA", "qa"], ["a-dev", "Developer", "developer"]]));
    await again.close();
  }, 30_000);

  it("gives a store with more than three themes told the number it tells at once, and leaves the rest without the setting (migration 45)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    for (const [told, row] of [[5, "5"], [3, undefined], [0, undefined]] as const) {
      const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), `themes-${told}.db`);
      const s0 = await openStore({ file: f });
      await themesBefore(s0, told);
      // a fresh store is migrated empty: no row, whatever it holds later
      expect((await s0.settings()).themesAtOnce).toBeUndefined();
      await s0.close();
      // as the release before #486 left it
      const db = new sqlite.DatabaseSync(f);
      db.exec("drop table theme_turn");
      db.exec("delete from schema_migration where id = 45");
      db.close();
      const s = await openStore({ file: f });
      const saved = (await s.settings()).themesAtOnce;
      if (row) {
        expect(saved).toMatchObject({ value: row, by: "upgrade" });
        expect(saved?.updated).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
      } else expect(saved, `${told} themes told`).toBeUndefined();
      // every theme is on: no record is written by the upgrade
      expect(await s.themeTurns()).toEqual([]);
      await s.close();
    }
  }, 30_000);

  it("archives every entry of the three template kinds with a line in its history, and changes nothing else (migration 46)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "kinds.db");
    const s0 = await openStore({ file: f });
    const before = await kindsBefore(s0);
    await s0.close();
    // as the release before #482 left it: 46 not applied
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 46");
    db.close();
    const s = await openStore({ file: f });
    await expectTemplatesArchived(s, before);
    await s.close();
    // applied once: a second start writes nothing more
    const again = await openStore({ file: f });
    expect((await again.contentHistory("st-active")).filter((h) => h.who === "upgrade")).toHaveLength(1);
    await again.close();
  }, 30_000);

  it("scopes a lesson for a name's use of canon to lore, and leaves every other scope (migration 40)", async () => {
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "lessons.db");
    const s = await openStore({ file: f });
    // as the release before #331 kept them
    for (const scope of ["name:holocron:canon", "name:canon:story", "name:holocron", "all"]) await s.addLesson({ text: `For ${scope}.`, scope, source: "person", feedback: [], by: "operator" }, "2026-12-01T00:00:00.000Z");
    await s.close();
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 40");
    db.close();
    const again = await openStore({ file: f });
    expect((await again.listLessons({})).map((l) => l.scope).sort()).toEqual(["all", "name:canon:story", "name:holocron", "name:holocron:lore"]);
    await again.close();
  }, 30_000);

  it("applies a migration whose number is below one already applied: two branches can merge in either order", async () => {
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "order.db");
    await (await openStore({ file: f })).close();
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const db = new sqlite.DatabaseSync(f);
    // As if this store had been made by code that had 11 and not yet 10: the two were written on two
    // branches. (Not 9 any more: migration 14 adds a column to its table, and no store has 14 without 9.)
    db.exec("drop table news");
    db.exec("delete from schema_migration where id = 10");
    db.close();
    const s = await openStore({ file: f });
    expect(await s.listNews({})).toEqual([]);
    expect(await s.approvals({})).toEqual([]);
    expect(await s.giftSum({})).toBe(0);
    await s.close();
    const after = new sqlite.DatabaseSync(f);
    expect((after.prepare("select id from schema_migration order by id").all() as Array<{ id: number }>).map((r) => Number(r.id))).toEqual([...MIGRATION_IDS].sort((a, b) => a - b));
    after.close();
    expect(new Set(MIGRATION_IDS).size).toBe(MIGRATION_IDS.length);
    expect(SCHEMA_VERSION).toBe(Math.max(...MIGRATION_IDS));
  });

  it("migration 15 gives what was recorded with a prefixed tool name the name of today", async () => {
    const f = join(mkdtempSync(join(tmpdir(), "swg-store-")), "names.db");
    const s = await openStore({ file: f });
    const call = { ts: "2026-12-16T12:00:00.000Z", role: "gm", client: "", args: "{}", result: "ok", isError: false, ms: 1 };
    await s.recordCall({ ...call, tool: "nge_grant", args: '{"note":"as nge_grant was called"}' });
    await s.recordCall({ ...call, tool: "nge_scene_events" });
    await s.recordCall({ ...call, tool: "nge_nope", result: "error: unknown tool nge_nope", isError: true });
    await s.recordCall({ ...call, tool: "status" });
    const calls = [{ tool: "nge_quest", args: { player: "kira", action: "grant", name: 'a "tool":"nge_x" in words' } }, { tool: "nge_tell", args: { to: "kira", text: "done" } }];
    const now = [{ tool: "quest", args: calls[0]?.args }, { tool: "tell", args: calls[1]?.args }];
    const t = await s.addTicket({ player: "kira", words: "my quest is stuck", role: "support", client: "" }, "t");
    const plan = await s.addApproval({ role: "support", client: "", tool: "nge_ticket", args: JSON.stringify({ ticket: t.id, calls }), reason: "a plan", expires: "2099-01-01T00:00:00.000Z" }, "t");
    const one = await s.addApproval({ role: "gamemaster", client: "", tool: "nge_restart", args: '{"action":"restart"}', reason: "risky", expires: "2099-01-01T00:00:00.000Z" }, "t");
    await s.updateTicket(t.id, { plan: JSON.stringify(calls), approval: plan.id }, "t");
    await s.addTicketEntry(t.id, { kind: "plan", who: "support", text: "the plan", data: JSON.stringify({ calls, approval: plan.id }) }, "t");
    await s.close();
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const db = new sqlite.DatabaseSync(f);
    db.exec("delete from schema_migration where id = 15");
    db.close();

    const after = await openStore({ file: f });
    expect((await after.calls({})).map((c) => c.tool).sort()).toEqual(["grant", "nge_nope", "scene_events", "status"]);
    // what a call said is history and keeps its words
    expect((await after.calls({ tool: "grant" }))[0]?.args).toBe('{"note":"as nge_grant was called"}');
    const kept = await after.approvals({});
    expect(kept.find((a) => a.id === one.id)).toMatchObject({ tool: "restart", args: '{"action":"restart"}' });
    // the plan's approval and the ticket's plan still hold the same calls, letter for letter: that is what act compares
    expect(kept.find((a) => a.id === plan.id)).toMatchObject({ tool: "ticket", ticket: t.id, args: JSON.stringify({ ticket: t.id, calls: now }) });
    expect((await after.getTicket(t.id))?.plan).toBe(JSON.stringify(now));
    expect((await after.ticketEntries(t.id))[0]?.data).toBe(JSON.stringify({ calls: now, approval: plan.id }));
    await after.close();
  });
});

describe("moving a store", () => {
  it("copies stories, notes and calls, and leaves stories that are already there", async () => {
    const from = await openStore({});
    const to = await openStore({});
    await from.openStory({ id: "a-0000", player: "kira", title: "A", brief: "plan a" }, "t1");
    await from.addNote("a-0000", "note", "one", "t2");
    await from.closeStory("a-0000", "t3");
    await from.openStory({ id: "b-0000", player: "kira", title: "B", brief: "plan b" }, "t4");
    await from.recordCall({ ts: "t5", role: "gm", client: "c", tool: "status", args: "{}", result: "ok", isError: false, ms: 3 });
    await to.openStory({ id: "b-0000", player: "kira", title: "B here", brief: "kept" }, "t0");
    expect(await to.importAll(await from.exportAll())).toEqual({ stories: 1, notes: 1, calls: 1, skipped: 1 });
    expect(await to.getStory("a-0000")).toMatchObject({ status: "closed", created: "t1", updated: "t3" });
    expect(await to.notes("a-0000", 5)).toEqual([{ ts: "t2", kind: "note", text: "one" }]);
    expect((await to.getStory("b-0000"))?.title).toBe("B here");
    expect((await to.calls({}))[0]).toMatchObject({ tool: "status", ms: 3 });
  });
});

describe("events, positions and summaries", () => {
  const cases: Array<[string, () => Promise<Store>]> = [["memory", () => openStore({})]];
  if (url) cases.push(["PostgreSQL", () => openStore({ databaseUrl: url })]);
  for (const [name, open] of cases) {
    it(`${name}: stores events in order, filters them, and keeps values by key`, async () => {
      const s = await open();
      const scene = `gate-${run}`;
      const player = `tobin${run}`;
      await s.addEvents([
        { ts: "2026-12-16T12:00:01.000Z", type: "scene", player, scene, actor: "501", kind: "near", raw: '{"kind":"near"}' },
        { ts: "2026-12-16T12:00:02.000Z", type: "scene", player, scene, actor: "501", kind: "heard", raw: '{"kind":"heard"}' },
        { ts: "2026-12-16T12:00:03.000Z", type: "login", player, raw: "{}" },
      ]);
      const mine = await s.events({ player, ascending: true });
      expect(mine.map((e) => e.kind ?? e.type)).toEqual(["near", "heard", "login"]);
      expect((mine[1]?.n ?? 0) > (mine[0]?.n ?? 0)).toBe(true);
      expect((await s.events({ scene, afterN: mine[0]?.n, ascending: true })).map((e) => e.kind)).toEqual(["heard"]);
      expect((await s.events({ player }))[0]?.type).toBe("login");
      expect(await s.events({ type: "scene", scene, since: "2026-12-16T12:00:01.500Z" })).toHaveLength(1);
      expect(await s.kvGet(`k-${run}`)).toBeUndefined();
      await s.kvSet(`k-${run}`, "1");
      await s.kvSet(`k-${run}`, "2");
      expect(await s.kvGet(`k-${run}`)).toBe("2");
      // a swap writes only over the value it was given, once: two that read "2" and swap it, one wins (#402)
      const swaps = await Promise.all([s.kvSwap(`k-${run}`, "2", "3a"), s.kvSwap(`k-${run}`, "2", "3b")]);
      expect(swaps.filter(Boolean)).toHaveLength(1);
      expect(await s.kvGet(`k-${run}`)).toBe(swaps[0] ? "3a" : "3b");
      expect(await s.kvSwap(`k-${run}`, "2", "4")).toBe(false);
      expect(await s.kvSwap(`none-${run}`, "", "4")).toBe(false);
      expect(await s.kvGet(`none-${run}`)).toBeUndefined();
      await s.kvSet(`p_${run}:1`, "a");
      await s.kvSet(`p_${run}:2`, "b");
      await s.kvSet(`p_${run}`, "not under the prefix");
      await s.kvSet(`pX${run}:1`, "an _ is not a wildcard");
      expect(await s.kvPrefix(`p_${run}:`)).toEqual([{ k: `p_${run}:1`, v: "a" }, { k: `p_${run}:2`, v: "b" }]);
      await s.kvDelete(`p_${run}:1`);
      await s.kvDelete(`p_${run}:9`);
      expect(await s.kvPrefix(`p_${run}:`)).toEqual([{ k: `p_${run}:2`, v: "b" }]);
      await s.openStory({ id: `sum-${run}`, player, title: "S", brief: "b" }, "2026-12-16T12:10:00.000Z");
      await s.recordCall({ ts: "2026-12-16T12:11:00.000Z", role: "gm", client: "", tool: "situation", args: "{}", result: "ok", isError: false, ms: 9, player });
      const me = (await s.characters()).find((c) => c.player === player);
      expect(me).toEqual({ player, stories: 1, openStories: 1, calls: 1, events: 3, lastSeen: "2026-12-16T12:11:00.000Z" });
      const heads = await s.heads();
      expect(heads.call).toBeGreaterThan(0);
      expect(heads.event).toBeGreaterThanOrEqual(mine[2]?.n ?? 0);
      const counts = await s.counts("2026-12-16T00:00:00.000Z");
      expect(counts.openStories).toBeGreaterThanOrEqual(1);
      expect(counts.events).toBeGreaterThanOrEqual(3);
      await s.close();
    });
  }
});
