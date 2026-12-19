// Arcs: phases checked with the content, a run that moves by the clock and by count, on both stores.
import { afterAll, describe, expect, it } from "vitest";
import { openArcTestDatabase } from "./arc-db.fixture.ts";
import { advanceArc, audienceOf, checkAudience, checkOutcomes, checkPhases, correctOutcome, followersStarted, outcomeByRule, OutcomeProblem, phaseOver, phasesOf, queuePayouts, standing, tickArcs } from "./arc.ts";
import { checkContent, ContentProblem } from "./content.ts";
import { openStore, type Store } from "./store.ts";

const T0 = Date.parse("2026-12-16T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();
const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

const PHASES = [
  { title: "Rumours", text: "Smugglers whisper that raiders are being paid.", days: 3 },
  { title: "The raids", text: "Raider camps appear around Anchorhead.", days: 7, count: 30, counts: "raiders defeated by anyone" },
  { title: "Aftermath", text: "The paymaster is named. Prices fall." },
];

async function approvedArc(store: Store, id: string, phases: unknown = PHASES) {
  const input = checkContent({ kind: "arc", title: "The Smuggler War", summary: "Someone is paying raiders.", text: "A rival smuggler bleeds the farms.", data: { phases } }, id);
  await store.saveContent({ ...input, author: "human" }, "operator", iso(T0));
  await store.setContentState(id, "approved", "operator", iso(T0));
  return (await store.getContent(id))!;
}

describe("an arc's phases", () => {
  it("a count reached before a phase's least days ends it only when they are over (pacing, #191 slice 4)", () => {
    const phases = [{ title: "The raids", text: "x", days: 14, count: 30, counts: "raiders defeated", atLeastDays: 3 }];
    const run = { arc: "a", state: "running" as const, phase: 0, count: 30, started: iso(T0), phaseStarted: iso(T0), updated: iso(T0) };
    expect(phaseOver(run, phases, T0 + DAY)).toBeUndefined();
    expect(standing(run, phases, T0 + DAY)).toContain("30 of 30 raiders defeated, reached: it ends when its 3 least day(s) are over");
    expect(phaseOver(run, phases, T0 + 3 * DAY)).toBe("count");
    // without least days, the count ends it at once, as before
    expect(phaseOver(run, [{ ...phases[0]!, atLeastDays: undefined }], T0 + DAY)).toBe("count");
  });

  it("an arc is for everyone, or for those it names in one line", () => {
    const arc = (audience: unknown) => checkContent({ kind: "arc", title: "T", summary: "S", text: "X", data: { audience, phases: PHASES } }, "an-arc-0000");
    expect(checkAudience({ phases: PHASES })).toBeUndefined();
    expect(checkAudience({ audience: "  Rebel characters on Tatooine " })).toBe("Rebel characters on Tatooine");
    expect(JSON.parse(arc("the guild Black Sun").data).audience).toBe("the guild Black Sun");
    expect(audienceOf({ ...arc("anyone on Naboo or Rori"), state: "approved", author: "human", version: 1, created: "", updated: "" })).toBe("anyone on Naboo or Rori");
    expect(() => arc("x".repeat(201))).toThrow(/data.audience: who the arc is for, in one line/);
    expect(() => arc(["rebel"])).toThrow(ContentProblem);
    expect(() => arc("two\nlines")).toThrow(ContentProblem);
  });

  it("an arc may name 2 to 6 outcomes, and its last phase the one it gives on its count and on time", () => {
    const LAST = { title: "The raids", text: "x", days: 7, count: 30, counts: "raiders defeated" };
    const OUT = [
      { id: "held", label: "Anchorhead held" },
      { id: "fell", label: " Anchorhead fell " },
    ];
    const arc = (data: Record<string, unknown>) => checkContent({ kind: "arc", title: "T", summary: "S", text: "X", data }, "an-arc-0000");
    const ok = arc({ outcomes: OUT, phases: [{ title: "A", text: "x" }, { ...LAST, onCount: "held", onTime: "fell" }] });
    expect(checkOutcomes(JSON.parse(ok.data), checkPhases(JSON.parse(ok.data)))).toEqual([
      { id: "held", label: "Anchorhead held" },
      { id: "fell", label: "Anchorhead fell" },
    ]);
    expect(outcomeByRule(checkPhases(JSON.parse(ok.data)), "count")).toBe("held");
    expect(outcomeByRule(checkPhases(JSON.parse(ok.data)), "time")).toBe("fell");
    expect(outcomeByRule(checkPhases(JSON.parse(ok.data)), undefined)).toBeUndefined();
    expect(checkOutcomes({ phases: PHASES }, checkPhases({ phases: PHASES }))).toEqual([]);
    expect(checkOutcomes({ outcomes: [], phases: PHASES }, checkPhases({ phases: PHASES }))).toEqual([]);
    const refused = (data: Record<string, unknown>) => {
      try {
        arc(data);
        return "";
      } catch (e) {
        return e instanceof ContentProblem ? e.message : String(e);
      }
    };
    expect(refused({ outcomes: [OUT[0]], phases: [LAST] })).toContain("data.outcomes: 2 to 6 ways the arc can end");
    expect(refused({ outcomes: [OUT[0], OUT[0]], phases: [LAST] })).toBe("outcome held is named twice: each outcome needs its own id");
    expect(refused({ outcomes: [{ id: "Held!", label: "x" }, OUT[1]], phases: [LAST] })).toContain("outcome 1 id: lower-case letters, digits and - only");
    expect(refused({ outcomes: [{ id: "held", label: "two\nlines" }, OUT[1]], phases: [LAST] })).toContain("outcome 1 label");
    expect(refused({ outcomes: OUT, phases: [{ ...LAST, onCount: "won" }] })).toBe("phase 1 onCount: won is not one of the arc's outcomes (held, fell)");
    expect(refused({ outcomes: OUT, phases: [{ ...LAST, onTime: "held" }, LAST] })).toBe("phase 1 onTime: only the last phase gives an outcome");
    expect(refused({ phases: [{ ...LAST, onTime: "held" }] })).toBe("phase 1 onTime: the arc names no outcomes (data.outcomes)");
    expect(refused({ outcomes: OUT, phases: [{ title: "A", text: "x", days: 3, onCount: "held" }] })).toBe("phase 1 onCount: the phase counts nothing, so it cannot end on its count");
    expect(refused({ outcomes: OUT, phases: [{ title: "A", text: "x", count: 3, counts: "c", onTime: "held" }] })).toBe("phase 1 onTime: the phase has no days, so it cannot end on time");
  });

  it("are checked when the arc is written", () => {
    expect(checkPhases({ phases: PHASES })).toHaveLength(3);
    const bad = (phases: unknown) => () => checkContent({ kind: "arc", title: "T", summary: "S", text: "X", data: { phases } }, "an-arc-0000");
    expect(bad(undefined)).toThrow(ContentProblem);
    expect(bad([])).toThrow(/1 to 12 phases/);
    expect(bad([{ title: "A" }])).toThrow(/phase 1 text/);
    expect(bad([{ title: "A", text: "x", days: 0 }])).toThrow(/phase 1 days/);
    expect(bad([{ title: "A", text: "x", count: 5 }])).toThrow(/phase 1 counts/);
    expect(bad([{ title: "A", text: "x", count: 1.5, counts: "things" }])).toThrow(/phase 1 count/);
    // a number sent as text is taken as the number
    expect(checkPhases({ phases: [{ title: "A", text: "x", days: "2", count: "40", counts: "crates" }] })).toEqual([{ title: "A", text: "x", days: 2, count: 40, counts: "crates" }]);
    // what a phase pays those who took part
    expect(checkPhases({ phases: [{ title: "A", text: "x", rewards: [{ kind: "credits", count: "500" }, { kind: "static_item", name: "item_stimpack_a_02_01" }, { kind: "buff", name: "burstRun", count: 3 }] }] })[0]?.rewards).toEqual([
      { kind: "credits", count: 500 },
      { kind: "static_item", name: "item_stimpack_a_02_01" },
      { kind: "buff", name: "burstRun" },
    ]);
    expect(checkPhases({ phases: [{ title: "A", text: "x", rewards: [] }] })[0]?.rewards).toBeUndefined();
    expect(bad([{ title: "A", text: "x", rewards: [{ kind: "gold", count: 5 }] }])).toThrow(/phase 1 reward 1 kind must be one of/);
    expect(bad([{ title: "A", text: "x", rewards: [{ kind: "credits" }] }])).toThrow(/credits need count/);
    expect(bad([{ title: "A", text: "x", rewards: [{ kind: "xp", name: "quest_combat" }] }])).toThrow(/xp needs count/);
    expect(bad([{ title: "A", text: "x", rewards: [{ kind: "static_item" }] }])).toThrow(/reward 1 name/);
    expect(bad([{ title: "A", text: "x", rewards: new Array(6).fill({ kind: "credits", count: 1 }) }])).toThrow(/up to 5 rewards/);
    // what a phase puts into the world while it runs
    expect(checkPhases({ phases: [{ title: "A", text: "x", world: [{ kind: "npc", mobile: "tusken_raider", planet: "tatooine", x: 60, z: -5100, count: 3 }] }] })[0]?.world).toEqual([{ kind: "npc", mobile: "tusken_raider", planet: "tatooine", x: 60, z: -5100, count: 3 }]);
    expect(checkPhases({ phases: [{ title: "A", text: "x", world: [] }] })[0]?.world).toBeUndefined();
    expect(bad([{ title: "A", text: "x", world: [{ kind: "npc", planet: "tatooine", x: 1, z: 2 }] }])).toThrow(/phase 1 world 1: give mobile/);
    // other kinds are not asked for phases
    expect(checkContent({ kind: "theme", title: "T", summary: "S", text: "X" }, "a-theme-0000").data).toBe("{}");
  });
});

function behaves(name: string, open: () => Promise<Store>) {
  describe(name, () => {
    let store: Store | undefined;
    const get = async () => (store ??= await open());
    afterAll(async () => store?.close());
    const id = `smuggler-war-${run}`;

    it("runs a phase until its days are over, then the next until its count is reached, then ends", async () => {
      const s = await get();
      const arc = await approvedArc(s, id);
      const phases = phasesOf(arc);
      const started = await s.startArcRun(id, iso(T0));
      expect(started).toMatchObject({ arc: id, state: "running", phase: 0, count: 0, phaseStarted: iso(T0) });
      await expect(s.startArcRun(id, iso(T0))).rejects.toThrow();
      expect(standing(started, phases, T0)).toBe('phase 1 of 3 "Rumours": 3 d left');
      expect(standing(started, phases, T0 + 3 * DAY - 5 * 3_600_000)).toBe('phase 1 of 3 "Rumours": 5 h left');
      expect(standing(started, phases, T0 + 3 * DAY - 12 * 60_000)).toBe('phase 1 of 3 "Rumours": 12 min left');
      expect(standing(started, phases, T0 + 3 * DAY - 5_000)).toBe('phase 1 of 3 "Rumours": 1 min left');
      expect(phaseOver(started, phases, T0 + 2 * DAY)).toBeUndefined();

      expect((await tickArcs(s, T0 + 2 * DAY)).filter((m) => m.arc === id)).toEqual([]);
      const first = (await tickArcs(s, T0 + 3 * DAY + 1000)).filter((m) => m.arc === id);
      expect(first).toMatchObject([{ what: "phase" }]);
      expect(first[0]?.text).toContain('phase 2 of 3 "The raids" began (its 3 day(s) were over)');
      let now = (await s.getArcRun(id))!;
      expect(now).toMatchObject({ phase: 1, count: 0, phaseStarted: iso(T0 + 3 * DAY + 1000) });

      await s.updateArcRun(id, { count: 29 }, iso(T0 + 4 * DAY));
      expect((await tickArcs(s, T0 + 4 * DAY)).filter((m) => m.arc === id)).toEqual([]);
      expect(standing((await s.getArcRun(id))!, phases, T0 + 4 * DAY)).toContain("29 of 30 raiders defeated by anyone, 6 d left");
      await s.updateArcRun(id, { count: 31 }, iso(T0 + 4 * DAY));
      expect((await tickArcs(s, T0 + 4 * DAY + 5)).filter((m) => m.arc === id)[0]?.text).toContain('"Aftermath" began (31 of 30 raiders defeated by anyone)');

      // the last phase has no days and no count: only an outcome ends it
      now = (await s.getArcRun(id))!;
      expect(standing(now, phases, T0 + 5 * DAY)).toBe('phase 3 of 3 "Aftermath": ends when it is advanced');
      expect((await tickArcs(s, T0 + 90 * DAY)).filter((m) => m.arc === id)).toEqual([]);
      const end = await advanceArc(s, (await s.getContent(id))!, now, phases, "the paymaster fled", iso(T0 + 6 * DAY));
      expect(end).toMatchObject({ what: "ended" });
      expect(await s.getArcRun(id)).toMatchObject({ state: "ended", ended: iso(T0 + 6 * DAY) });
      expect((await s.getContent(id))?.state).toBe("ended");
      expect((await s.arcLog(id, 10)).map((l) => l.kind)).toEqual(["phase", "phase", "ended"]);
      expect((await s.listArcRuns(["running"])).map((r) => r.arc)).not.toContain(id);
      expect((await s.listArcRuns()).map((r) => r.arc)).toContain(id);
      expect((await s.heads()).arc).not.toBe("");
    });

    it("after a long gap, passes every phase whose time is over, and stops at one that is not", async () => {
      const s = await get();
      const other = `long-gap-${run}`;
      await approvedArc(s, other, [
        { title: "One", text: "x", days: 1 },
        { title: "Two", text: "x", days: 1 },
        { title: "Three", text: "x", days: 1 },
      ]);
      await s.startArcRun(other, iso(T0));
      // down for ten days: phase one is over; phase two starts at the tick, so it is not over yet
      const moves = (await tickArcs(s, T0 + 10 * DAY)).filter((m) => m.arc === other);
      expect(moves.map((m) => m.what)).toEqual(["phase"]);
      expect(await s.getArcRun(other)).toMatchObject({ phase: 1, phaseStarted: iso(T0 + 10 * DAY) });
    });

    it("ends a run whose arc a person took out of the lore", async () => {
      const s = await get();
      const gone = `taken-out-${run}`;
      await approvedArc(s, gone);
      await s.startArcRun(gone, iso(T0));
      await s.setContentState(gone, "archived", "operator", iso(T0 + 1000));
      const moves = (await tickArcs(s, T0 + 2000)).filter((m) => m.arc === gone);
      expect(moves).toMatchObject([{ what: "ended" }]);
      expect((await s.getArcRun(gone))?.state).toBe("ended");
    });

    it("keeps a ledger of who took part, and owes each of them the phase's rewards once when it ends", async () => {
      const s = await get();
      const paid = `paid-${run}`;
      const arc = await approvedArc(s, paid, [
        { title: "The raids", text: "x", count: 6, counts: "raiders defeated", rewards: [{ kind: "credits", count: 500 }] },
        { title: "Aftermath", text: "x" },
      ]);
      const phases = phasesOf(arc);
      const started = await s.startArcRun(paid, iso(T0));
      await s.addParticipation({ ts: iso(T0 + 1000), player: "kira", arc: paid, phase: 0, what: "counted", amount: 4, text: "the north camp" });
      await s.addParticipation({ ts: iso(T0 + 2000), player: "tobin", arc: paid, phase: 0, what: "credit", amount: 0, text: "carried the warning" });
      await s.addParticipation({ ts: iso(T0 + 3000), player: "kira", arc: paid, phase: 0, what: "counted", amount: 2, text: "" });
      expect((await s.participation({ arc: paid, phase: 0 })).map((p) => `${p.player} ${p.what} ${p.amount}`)).toEqual(["kira counted 2", "tobin credit 0", "kira counted 4"]);
      expect(await s.participation({ arc: paid, phase: 1 })).toEqual([]);
      expect((await s.participation({ player: "tobin" })).filter((p) => p.arc === paid)).toMatchObject([{ text: "carried the warning" }]);

      await advanceArc(s, arc, started, phases, "the camps are gone", iso(T0 + DAY));
      const owed = await s.payouts({ arc: paid });
      expect(owed.map((x) => `${x.player} ${x.phase} ${x.rewards} ${x.paid ?? "pending"}`).sort()).toEqual(['kira 0 [{"kind":"credits","count":500}] pending', 'tobin 0 [{"kind":"credits","count":500}] pending']);
      // asked again (a second process, a retry): nothing is queued twice
      expect(await queuePayouts(s, arc, started, phases, iso(T0 + DAY))).toBe(0);
      expect(await s.addPayout({ player: "kira", arc: paid, phase: 0, rewards: "[]" }, iso(T0 + DAY))).toBe(false);
      expect((await s.arcLog(paid, 10)).map((l) => `${l.kind} ${l.text}`)).toContain("ledger phase 1: 2 took part; 2 payout(s) queued, paid to each when they are online");

      const kira = owed.find((x) => x.player === "kira")!;
      // closed once (#392): a second close of the same payout, by a second service, is refused
      expect(await s.closePayout(kira.n, "written as owed", iso(T0 + DAY + 1000))).toBe(true);
      expect(await s.closePayout(kira.n, "written as owed", iso(T0 + DAY + 2000))).toBe(false);
      await s.markPayoutPaid(kira.n, "500 credits paid", iso(T0 + DAY + 3000));
      expect((await s.payouts({ arc: paid, pending: true })).map((x) => x.player)).toEqual(["tobin"]);
      expect(await s.payouts({ player: "kira", arc: paid, pending: false })).toMatchObject([{ paid: iso(T0 + DAY + 3000), result: "500 credits paid" }]);

      // a phase that pays nothing still says who took part
      const now = (await s.getArcRun(paid))!;
      await s.addParticipation({ ts: iso(T0 + 2 * DAY), player: "kira", arc: paid, phase: 1, what: "credit", amount: 0, text: "" });
      await advanceArc(s, arc, now, phases, "done", iso(T0 + 3 * DAY));
      expect((await s.arcLog(paid, 10)).map((l) => l.text)).toContain("phase 2: 1 took part (kira); the phase pays nothing");
      expect(await s.payouts({ arc: paid })).toHaveLength(2);
    });

    it("remembers what was put into the world, one row for each thing wanted", async () => {
      const s = await get();
      const key = `an-arc-${run}:0:0`;
      const id = `w-${run}`.slice(0, 10).padEnd(10, "0");
      expect(await s.addWorldChange({ id, key, arc: `an-arc-${run}`, phase: 0, kind: "npc", spec: '{"kind":"npc"}' }, iso(T0))).toBe(true);
      // wanted again while it is there: not added twice
      expect(await s.addWorldChange({ id: `${id}x`, key, arc: `an-arc-${run}`, phase: 0, kind: "npc", spec: "{}" }, iso(T0))).toBe(false);
      expect(await s.getWorldChange(id)).toMatchObject({ id, key, arc: `an-arc-${run}`, phase: 0, kind: "npc", state: "wanted", objects: "[]", created: iso(T0) });
      await s.updateWorldChange(id, { state: "applied", objects: '["9001"]', boot: "boot-1", result: "placed" }, iso(T0 + 1000));
      expect(await s.getWorldChange(id)).toMatchObject({ state: "applied", objects: '["9001"]', boot: "boot-1", result: "placed", updated: iso(T0 + 1000) });
      expect((await s.worldChanges({ arc: `an-arc-${run}` })).map((c) => c.id)).toEqual([id]);
      expect((await s.worldChanges({ states: ["wanted"] })).map((c) => c.id)).not.toContain(id);
      expect((await s.heads()).world).not.toBe("");
      await s.updateWorldChange(id, { state: "removed", objects: "[]" }, iso(T0 + 2000));
      expect((await s.worldChanges({ arc: `an-arc-${run}` })).map((c) => c.id)).toEqual([]);
      expect((await s.worldChanges({ arc: `an-arc-${run}`, states: ["removed"] })).map((c) => c.id)).toEqual([id]);
      // removed: the same thing can be wanted again (a phase run again after a cancel is a new arc, but a retry is not refused)
      expect(await s.addWorldChange({ id: `${id}y`, key, arc: `an-arc-${run}`, phase: 0, kind: "npc", spec: "{}" }, iso(T0 + 3000))).toBe(true);
      await s.updateWorldChange(`${id}y`, { state: "removed" }, iso(T0 + 4000));
    });

    it("ends with an outcome by rule or as given, keeps how it ended (migration 19), and lets a person correct it until a follower starts", async () => {
      const s = await get();
      const OUT = [
        { id: "held", label: "Anchorhead held" },
        { id: "fell", label: "Anchorhead fell" },
      ];
      const save = async (id: string, data: Record<string, unknown>) => {
        const input = checkContent({ kind: "arc", title: `Arc ${id}`, summary: "S", text: "X", data }, id);
        await s.saveContent({ ...input, author: "human" }, "operator", iso(T0));
        await s.setContentState(id, "approved", "operator", iso(T0));
        await s.startArcRun(id, iso(T0));
        return (await s.getContent(id))!;
      };
      const last = { title: "The raids", text: "x", days: 2, count: 3, counts: "raiders", onCount: "held", onTime: "fell" };
      // by count: onCount
      const counted = `counted-${run}`;
      await save(counted, { outcomes: OUT, phases: [last] });
      await s.updateArcRun(counted, { count: 3 }, iso(T0 + 1000));
      const [byCount] = (await tickArcs(s, T0 + 2000)).filter((m) => m.arc === counted);
      expect(byCount?.text).toBe(`"Arc ${counted}" ended (3 of 3 raiders): Anchorhead held`);
      expect(await s.getArcRun(counted)).toMatchObject({ state: "ended", endCause: "last_phase", outcome: "held" });
      // by time: onTime
      const timed = `timed-${run}`;
      await save(timed, { outcomes: OUT, phases: [last] });
      await tickArcs(s, T0 + 3 * DAY);
      expect(await s.getArcRun(timed)).toMatchObject({ state: "ended", endCause: "last_phase", outcome: "fell" });
      expect((await s.arcLog(timed, 10)).map((l) => l.text).join("\n")).toContain("with the outcome Anchorhead fell (fell)");
      // as given by whoever advances it
      const given = `given-${run}`;
      const arc = await save(given, { outcomes: OUT, phases: [{ title: "Siege", text: "x" }] });
      await advanceArc(s, arc, (await s.getArcRun(given))!, phasesOf(arc), "the gate broke", iso(T0 + 1000), { outcome: "fell" });
      expect(await s.getArcRun(given)).toMatchObject({ endCause: "last_phase", outcome: "fell" });
      // an arc without outcomes ends without one
      const plain = `plain-${run}`;
      const p = await save(plain, { phases: [{ title: "Only", text: "x" }] });
      await advanceArc(s, p, (await s.getArcRun(plain))!, phasesOf(p), "done", iso(T0 + 1000));
      expect(await s.getArcRun(plain)).toMatchObject({ state: "ended", endCause: "last_phase" });
      expect((await s.getArcRun(plain))?.outcome).toBeUndefined();
      await expect(correctOutcome(s, p, "held", "operator", iso(T0 + 2000))).rejects.toThrow(/names no outcomes/);

      // a person corrects it, and the log says who
      expect(await correctOutcome(s, arc, "held", "operator", iso(T0 + 5000))).toMatchObject({ outcome: "held" });
      expect((await s.arcLog(given, 5)).at(-1)).toMatchObject({ kind: "outcome", text: "the outcome was corrected by operator: Anchorhead fell became Anchorhead held" });
      await expect(correctOutcome(s, arc, "won", "operator", iso(T0 + 5000))).rejects.toThrow(/won is not one of the outcomes/);
      // until an arc that follows it has started
      const follower = `follower-${run}`;
      await save(follower, { phases: [{ title: "Reprisal", text: "x" }], schedule: { follows: [{ arc: given, outcomes: ["held"] }] } });
      expect(await followersStarted(s, given)).toEqual([follower]);
      await expect(correctOutcome(s, arc, "fell", "operator", iso(T0 + 6000))).rejects.toThrow(OutcomeProblem);
      // a run whose arc was taken out of the lore ended that way
      const gone = `gone-${run}`;
      await save(gone, { phases: [{ title: "Only", text: "x" }] });
      await s.setContentState(gone, "archived", "operator", iso(T0 + 1000));
      await tickArcs(s, T0 + 2000);
      expect(await s.getArcRun(gone)).toMatchObject({ state: "ended", endCause: "out_of_canon" });
    });

    it("does not move a suspended run", async () => {
      const s = await get();
      const held = `held-${run}`;
      await approvedArc(s, held);
      await s.startArcRun(held, iso(T0));
      await s.updateArcRun(held, { state: "suspended", suspendedAt: iso(T0 + DAY) }, iso(T0 + DAY));
      expect((await tickArcs(s, T0 + 30 * DAY)).filter((m) => m.arc === held)).toEqual([]);
      expect(await s.getArcRun(held)).toMatchObject({ state: "suspended", phase: 0, suspendedAt: iso(T0 + DAY) });
      await s.updateArcRun(held, { state: "running", suspendedAt: null }, iso(T0 + 2 * DAY));
      expect((await s.getArcRun(held))?.suspendedAt).toBeUndefined();
    });
  });
}

behaves("arcs on SQLite", () => openStore({}));
const url = process.env.TEST_DATABASE_URL;
if (url) behaves("arcs on PostgreSQL", () => openArcTestDatabase(url));
else describe.skip("arcs on PostgreSQL (set TEST_DATABASE_URL)", () => it("is skipped", () => undefined));

describe("a phase's loot reward (#392)", () => {
  const phase = (rewards: unknown[]) => ({ phases: [{ title: "The bones", text: "Find them.", rewards }] });
  it("takes rolls of a table with a count and a level; refuses what the grant would", () => {
    expect(checkPhases(phase([{ kind: "loot", name: "creature/krayt_dragon_high", count: "2", level: "40" }]))[0]?.rewards).toEqual([{ kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 40 }]);
    expect(checkPhases(phase([{ kind: "loot", name: "creature/krayt_dragon_high" }]))[0]?.rewards).toEqual([{ kind: "loot", name: "creature/krayt_dragon_high", count: 1 }]);
    expect(() => checkPhases(phase([{ kind: "loot", name: "krayt" }]))).toThrow("phase 1 reward 1 name: a reviewed loot table");
    expect(() => checkPhases(phase([{ kind: "loot", name: "creature/krayt_dragon_high", count: 51 }]))).toThrow("phase 1 reward 1 count: at most 50 rolls");
    expect(() => checkPhases(phase([{ kind: "loot", name: "creature/krayt_dragon_high", level: 0 }]))).toThrow("phase 1 reward 1 level: a whole number from 1 to 90");
    expect(() => checkPhases(phase([{ kind: "credits", count: 5, level: 4 }]))).toThrow("phase 1 reward 1 level: only a loot reward has a level");
  });
});
