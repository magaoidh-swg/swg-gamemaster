// A reward with a choice (#402): the table of its states, and the moves that overlap, on each store.
import { describe, expect, it } from "vitest";
import { openStore, type Store } from "../../packages/core/store.ts";
import { CHOICE_MOVES, isPending, isSettled, nextState, type ChoiceMove, type ChoiceState } from "./reward-choice-state.ts";
import { createRewardChoices, rewardChoiceId } from "./reward-choice.ts";
import { Sessions } from "./windows.ts";

describe("the states of a reward with a choice", () => {
  const states: Array<ChoiceState | undefined> = [undefined, "waiting", "open", "closed", "paying", "answered", "lapsed"];
  const moves = Object.keys(CHOICE_MOVES) as ChoiceMove[];

  it("moves only as the table says", () => {
    const table = Object.fromEntries(states.map((s) => [s ?? "none", Object.fromEntries(moves.map((m) => [m, nextState(s, m) ?? "-"]))]));
    expect(table).toEqual({
      none: { due: "waiting", offer: "-", unoffer: "-", close: "-", claim: "-", mark: "-", release: "-", pay: "-", lapse: "-" },
      waiting: { due: "-", offer: "open", unoffer: "-", close: "closed", claim: "paying", mark: "-", release: "-", pay: "-", lapse: "lapsed" },
      open: { due: "-", offer: "open", unoffer: "waiting", close: "closed", claim: "paying", mark: "-", release: "-", pay: "-", lapse: "lapsed" },
      closed: { due: "-", offer: "open", unoffer: "-", close: "closed", claim: "paying", mark: "-", release: "-", pay: "-", lapse: "lapsed" },
      paying: { due: "-", offer: "-", unoffer: "-", close: "-", claim: "-", mark: "paying", release: "waiting", pay: "answered", lapse: "-" },
      answered: { due: "-", offer: "-", unoffer: "-", close: "-", claim: "-", mark: "-", release: "-", pay: "-", lapse: "-" },
      lapsed: { due: "-", offer: "-", unoffer: "-", close: "-", claim: "-", mark: "-", release: "-", pay: "-", lapse: "-" },
    });
  });

  it("nothing leaves answered or lapsed, and a pick is claimed once", () => {
    for (const s of ["answered", "lapsed"] as const) for (const m of moves) expect(nextState(s, m)).toBeUndefined();
    expect(nextState(nextState("open", "claim"), "claim")).toBeUndefined();
    expect(states.filter(isSettled)).toEqual(["answered", "lapsed"]);
    expect(states.filter(isPending)).toEqual(["waiting", "open", "closed", "paying"]);
  });
});

const url = process.env.TEST_DATABASE_URL;
const backends: Array<[string, () => Promise<Store>]> = [["memory", () => openStore({})]];
if (url) backends.push(["PostgreSQL", () => openStore({ databaseUrl: url })]);

describe.each(backends)("overlapping moves of a reward with a choice (%s)", (_name, open) => {
  const choose = [
    { label: "A medical stimpack", kind: "static_item", name: "item_stimpack_a_02_01" },
    { label: "Three hundred credits", kind: "credits", count: 300 },
  ];
  const run = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  /** A pick in the window of a chronicle's reward: its first opening, unless the test names another. */
  const answer = (oid: string, index: number, n = 1) => {
    const raw = { ts: "2026-12-16T12:20:00Z", type: "answer", id: rewardChoiceId(oid, n), player: "Kira", answer: "choice", index };
    return { ...raw, raw: JSON.stringify(raw) };
  };

  /** The store, with a gate: a write that would mark the choice open waits until the gate is let go. */
  async function gated() {
    const store = await open();
    let release: () => void = () => undefined;
    let shut = false;
    const gate = () => (shut ? new Promise<void>((r) => (release = r)) : Promise.resolve());
    const opens = (v: string) => v.includes('"state":"open"');
    const wrapped = new Proxy(store, {
      get(target, prop, receiver) {
        if (prop === "kvSet") return async (k: string, v: string) => (opens(v) && (await gate()), target.kvSet(k, v));
        if (prop === "kvSwap") return async (k: string, from: string, to: string) => (opens(to) && (await gate()), target.kvSwap(k, from, to));
        return Reflect.get(target, prop, receiver);
      },
    });
    const paid: string[] = [];
    const rc = createRewardChoices({
      store: async () => wrapped,
      iso: () => "2026-12-16T12:00:00.000Z",
      ask: async () => ({}),
      pay: async (_p, r, _f, owed) => (paid.push(`${r.kind} ${r.name ?? r.count}`), await owed.ticket.sent({ detail: "grant", item: { kind: r.kind, amount: r.count ?? 1 } }), { delivery: { status: "delivered" as const, text: "result: 1 grant kira ok done" } }),
      log: async () => undefined,
      journal: () => undefined,
    });
    return { store, rc, paid, shut: () => (shut = true), open: () => ((shut = false), release()) };
  }

  it("a window opened again while the pick is paid cannot put the choice back to open: a second pick pays nothing", async () => {
    const { store, rc, paid, shut, open: letGo } = await gated();
    const oid = `9${run}`;
    await store.kvSet(`chronicle:${oid}`, JSON.stringify({ player: "kira", spec: { title: "The Crate", rewards: [], choose } }));
    await rc.due(oid);
    // a login: the game closed the window, and the reopen after it is about to write a new opening open; the pick in the
    // window that was up (written before the logout) lands before that write
    shut();
    const reopening = rc.loginBegin("kira").then(() => rc.loginEnd("kira"));
    await new Promise((r) => setTimeout(r, 50));
    await rc.answered(answer(oid, 1) as never);
    letGo();
    await reopening;
    await rc.answered(answer(oid, 0) as never);
    await rc.answered(answer(oid, 0, 2) as never);
    expect(paid).toEqual(["credits 300"]);
    expect(JSON.parse((await store.kvGet(`chronicle:${oid}`)) ?? "{}").choice).toMatchObject({ state: "answered", picked: 1 });
  });

  /** Choices and a store whose first write that marks a choice open is held until `letGo`; every window asked for is counted. */
  let players = 0;
  async function counted() {
    const store = await open();
    // a character of each test's own: a database shared by the tests holds the windows of the tests before
    const player = `kira${run}${++players}`;
    let hold: Promise<void> | undefined;
    let letGo: () => void = () => undefined;
    const holdFirst = () => (hold = new Promise<void>((r) => (letGo = r)));
    let held = false;
    const wrapped = new Proxy(store, {
      get(target, prop, receiver) {
        if (prop === "kvSwap")
          return async (k: string, from: string, to: string) => {
            if (hold && !held && to.includes('"state":"open"')) {
              held = true;
              await hold;
            }
            return target.kvSwap(k, from, to);
          };
        return Reflect.get(target, prop, receiver);
      },
    });
    const asked: string[] = [];
    const rc = createRewardChoices({
      store: async () => wrapped,
      iso: () => "2026-12-16T12:00:00.000Z",
      ask: async (_player, id) => (asked.push(id), {}),
      pay: async (_p, r, _f, owed) => (await owed.ticket.sent({ detail: "grant", item: { kind: r.kind, amount: r.count ?? 1 } }), { delivery: { status: "delivered" as const, text: "result: 1 grant kira ok done" } }),
      log: async () => undefined,
      journal: () => undefined,
    });
    const write = async (oid: string) => store.kvSet(`chronicle:${oid}`, JSON.stringify({ player, spec: { title: `Crate ${oid}`, rewards: [], choose } }));
    return { store, rc, asked, write, player, holdFirst, letGo: () => letGo() };
  }

  it("at a login with two choices unsettled, one window opens; the next when that one is answered", async () => {
    const { rc, asked, write, player } = await counted();
    const [a, b] = [`7${run}`, `6${run}`];
    await write(a);
    await write(b);
    await rc.due(a);
    expect(await rc.due(b)).toContain("waits: another window of this server is up");
    expect(asked).toEqual([rewardChoiceId(a, 1)]);
    // while it is up, a login's reopen alone opens nothing over it
    expect(await rc.reopen(player, "login")).toBe(0);
    // logged out and in again: the game closed the window; one opens, not both, and once
    asked.length = 0;
    await rc.loginBegin(player);
    expect(await rc.reopen(player, "login")).toBe(0);
    expect(await rc.loginEnd(player)).toBe(1);
    expect(asked).toHaveLength(1);
    const first = asked[0] as string;
    const oid = /^rc-(\d+)-/.exec(first)?.[1] ?? "";
    // that one answered: the other opens then
    await rc.answered({ ...answer(oid, 0), id: first, player } as never);
    expect(await rc.reopen(player, "freed")).toBe(1);
    expect(asked[1]?.startsWith(`rc-${oid === a ? b : a}-`)).toBe(true);
  });

  it("two quests completed at once open one window: the check and the mark are one step for each character", async () => {
    const { rc, asked, write, holdFirst, letGo } = await counted();
    const [a, b] = [`5${run}`, `4${run}`];
    await write(a);
    await write(b);
    // the first completion's mark that its window is open is slow to land; the second completion comes meanwhile
    holdFirst();
    const both = Promise.all([rc.due(a), rc.due(b)]);
    await new Promise((r) => setTimeout(r, 50));
    letGo();
    const said = await both;
    expect(asked).toHaveLength(1);
    expect(said.filter((t) => t.includes("was opened"))).toHaveLength(1);
    expect(said.filter((t) => t.includes("waits"))).toHaveLength(1);
  });

  it("answers that arrive together claim the pick once", async () => {
    const { store, rc, paid } = await gated();
    const oid = `8${run}`;
    await store.kvSet(`chronicle:${oid}`, JSON.stringify({ player: "kira", spec: { title: "The Crate", rewards: [], choose } }));
    await rc.due(oid);
    await Promise.all([0, 1, 0, 1, 1].map((i) => rc.answered(answer(oid, i) as never)));
    expect(paid).toHaveLength(1);
  });

  /** Choices for a player of the test's own, a game whose close the test answers, and a lease token the test moves. */
  async function windows(o: { sessions?: boolean } = {}) {
    const store = await open();
    const player = `vess${run}${++players}`;
    const log: string[] = [];
    let epoch = "run.0";
    let closeSays: Array<() => Promise<{ certain: boolean }>> = [];
    const sessions = new Sessions();
    let now = Date.parse("2026-12-16T12:00:00.000Z");
    const rc = createRewardChoices({
      store: async () => store,
      iso: () => new Date(now).toISOString(),
      ask: async (_player, id) => (log.push(`ask ${id}`), { lease: epoch }),
      close: async (_player, id) => {
        log.push(`close ${id}`);
        const said = await (closeSays.shift() ?? (async () => ({ certain: true })))();
        log.push(`closed ${id} ${said.certain ? "certain" : "uncertain"}`);
        return said;
      },
      leaseEpoch: () => epoch,
      ...(o.sessions ? { sessions } : {}),
      pay: async (_p, r, _f, owed) => (log.push(`pay ${r.kind} ${r.name ?? r.count}`), await owed.ticket.sent({ detail: "grant", item: { kind: r.kind, amount: r.count ?? 1 } }), { delivery: { status: "delivered" as const, text: "result: 1 grant x ok done" } }),
      log: async () => undefined,
      journal: () => undefined,
    });
    const write = async (oid: string) => store.kvSet(`chronicle:${oid}`, JSON.stringify({ player, spec: { title: `Crate ${oid}`, rewards: [], choose } }));
    const choice = async (oid: string) => JSON.parse((await store.kvGet(`chronicle:${oid}`)) ?? "{}").choice;
    const pick = (oid: string, n: number, index: number | "closed") => rc.answered({ ...answer(oid, index === "closed" ? -1 : index, n), player, ...(index === "closed" ? { answer: "closed" } : {}) } as never);
    return { store, rc, log, player, write, choice, pick, sessions, minute: () => void (now += 61_000), lease: (e: string) => (epoch = e), closeNext: (f: () => Promise<{ certain: boolean }>) => closeSays.push(f) };
  }

  it("a replacement is never sent while the close of the opening before it is on its way, and one whose close is not confirmed stays closing", async () => {
    const { rc, log, player, write, choice, lease, closeNext, minute } = await windows();
    const oid = `3${run}`;
    await write(oid);
    await rc.due(oid);
    expect(log).toEqual([`ask ${rewardChoiceId(oid, 1)}`]);
    // the galaxy's lease ended (its process is not known): its close is sent, and the game is slow to confirm it
    lease("run.1");
    let confirm: (said: { certain: boolean }) => void = () => undefined;
    closeNext(() => new Promise((r) => (confirm = r)));
    const sweeping = rc.sweep();
    await new Promise((r) => setTimeout(r, 30));
    // a word a minute later meanwhile: the reopen waits behind the close in the character's window lock
    minute();
    const reopening = rc.reopen(player, "spoke");
    await new Promise((r) => setTimeout(r, 30));
    expect(log).toEqual([`ask ${rewardChoiceId(oid, 1)}`, `close ${rewardChoiceId(oid, 1)}`]);
    confirm({ certain: true });
    await sweeping;
    expect(await reopening).toBe(1);
    expect(log).toEqual([`ask ${rewardChoiceId(oid, 1)}`, `close ${rewardChoiceId(oid, 1)}`, `closed ${rewardChoiceId(oid, 1)} certain`, `ask ${rewardChoiceId(oid, 2)}`]);
    expect(await choice(oid)).toMatchObject({ state: "open", opening: rewardChoiceId(oid, 2) });

    // the next lease end: the game does not confirm the close (it timed out), so the window may still be up. It stays
    // open, marked closing, and nothing opens over it; a pick in it still pays
    lease("run.2");
    closeNext(async () => ({ certain: false }));
    await rc.sweep();
    expect(await choice(oid)).toMatchObject({ state: "open", opening: rewardChoiceId(oid, 2), closing: { how: "lease" } });
    expect(await rc.reopen(player, "spoke")).toBe(0);
    expect(log.filter((l) => l.startsWith("ask"))).toHaveLength(2);
    // the clock tries again, and the game confirms: it waits, and the next word opens a third opening
    await rc.sweep();
    expect(await choice(oid)).toMatchObject({ state: "waiting" });
    expect((await choice(oid)).closing).toBeUndefined();
    minute();
    expect(await rc.reopen(player, "spoke")).toBe(1);
    expect(log.at(-1)).toBe(`ask ${rewardChoiceId(oid, 3)}`);
  });

  it("only the current opening answers: a late close or pick of an earlier one changes nothing, and is logged once", async () => {
    const { rc, log, player, write, choice, pick, lease, minute } = await windows();
    const warned: string[] = [];
    const warn = console.warn;
    console.warn = (line: unknown) => void warned.push(String(line));
    try {
      const oid = `2${run}`;
      await write(oid);
      await rc.due(oid);
      lease("run.1");
      await rc.sweep();
      minute();
      expect(await rc.reopen(player, "spoke")).toBe(1);
      expect(await choice(oid)).toMatchObject({ state: "open", opening: rewardChoiceId(oid, 2) });
      // the player's close of the first window, delayed: the second stays open
      await pick(oid, 1, "closed");
      await pick(oid, 1, "closed");
      expect(await choice(oid)).toMatchObject({ state: "open", opening: rewardChoiceId(oid, 2) });
      // a pick in the first window: nothing is paid
      await pick(oid, 1, 1);
      expect(log.filter((l) => l.startsWith("pay"))).toEqual([]);
      expect(warned.filter((l) => l.includes(`reward window ${rewardChoiceId(oid, 1)}`))).toHaveLength(1);
      // the current one's pick is paid
      await pick(oid, 2, 1);
      expect(log.filter((l) => l.startsWith("pay"))).toEqual(["pay credits 300"]);
    } finally {
      console.warn = warn;
    }
  });

  it("a login retires only the openings of an earlier session: a reward offered right after the login is kept", async () => {
    const { rc, log, player, write, choice, sessions } = await windows({ sessions: true });
    const oid = `1${run}`;
    await write(oid);
    sessions.begin(player, "2026-12-16T12:00:00Z");
    await rc.due(oid);
    // the same session (the login that came just before the offer, handled late): nothing is closed or opened again
    await rc.loginBegin(player);
    await rc.loginEnd(player);
    expect(log).toEqual([`ask ${rewardChoiceId(oid, 1)}`]);
    // a new session (a relog, within the minute too): the game closed it; one new opening after the login
    sessions.begin(player, "2026-12-16T12:00:30Z");
    await rc.loginBegin(player);
    expect(await choice(oid)).toMatchObject({ state: "waiting" });
    expect(await rc.loginEnd(player)).toBe(1);
    expect(log).toEqual([`ask ${rewardChoiceId(oid, 1)}`, `close ${rewardChoiceId(oid, 1)}`, `closed ${rewardChoiceId(oid, 1)} certain`, `ask ${rewardChoiceId(oid, 2)}`]);
  });
});
