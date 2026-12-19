// GM bridge 10, the service's side (#539, #556, #558, #542, #540, #538): the lease kept on each game server process, the
// interests a story sets, the game's own effects and what the bridge left. Each piece is driven by a scripted bridge that
// answers in the exact words of the game's scripts (swgsource-dsrc, script/gm/gm_bridge*.java).
import { describe, expect, it } from "vitest";
import { leaseWords } from "../../apps/web/src/lib/login.ts";
import { checkPlan, noticeLine, type PlanNotice } from "../../packages/core/plan.ts";
import { openStore } from "../../packages/core/store.ts";
import { parseEventLine, type AgentEvent, type BridgeMethod, type BridgeReply, type JournalEntry } from "./bridge.ts";
import { createBridgeTen, EFFECT_RANGE, handbackCleanLines, handbackModeLine, handbackWaitMs, sweepView, handbackPlayerLines, parseEffectTable, parseHandbackClean, parseHandbackHere, parseHandbackMode, parseHandbackPlayer, parsePlayedAt, parsePlayedHere } from "./bridge10.ts";
import { BRIDGE_REQUIRED, bridgeCheck, interestCap, parseHello, requiredSentence, reservedWarnings, speaksRequired } from "./hello.ts";
import { addParams, createInterests, holdsAlready, type InterestNotice, noticeKey, noticeRun, noticeSaid, parseAdded, parseNotice } from "./interests.ts";
import { createLease, HANDBACK_REFUSAL, LEASE_GATED, LEASE_LAPSED, LEASE_RENEW_MS, LEASE_TTL_S, leaseConfirmed, leaseLine, leaseRefused, NOT_LEASED, NOT_LEASED_INTEREST, NOT_LEASED_PLACED, parseLeaseReply, RECOVER_GAP_MS, saysNotLeased } from "./lease.ts";
import type { GameServerRow } from "./parse.ts";
import { gracefulStop } from "./stop.ts";
import { closeCertain, closedAsk, noLeaseSentence, saysNoLeaseWindow, SentCloses, Sessions, WINDOW_END_WORDS, WINDOW_SECONDS_MAX, windowGone, windowSeconds } from "./windows.ts";

const HELLO_10 =
  "protocol=2 bridge=10 verbs=act,actor,ask,chronicle,effect,eval,grant,handback,hello,interest,lease,narrate,place eval=0 scene=tatooine scripted=refuse builder=0 builderCredits=0 lease=1 leaseLeft=840 interestCap=8 reserved=gm:1,support:1 chroniclePerform=1 lootGrant=1 payout=loot:none,xp:stock handbackClean=1 handbackMode=0 askEnds=1 gcwPending=1 leaseOpens=1";
/** The game's refusal of a placement without the lease (gm_bridge.java, requireLease). */
const NOT_LEASED_TEXT = "the bridge is not leased on this game server (lease action=renew first); nothing placed";

describe("hello of bridge 10", () => {
  it("reads the lease, its time left, the interests' cap and the reserved names", () => {
    const info = parseHello(HELLO_10, "b1");
    expect(info).toMatchObject({ bridge: 10, lease: true, leaseLeft: 840, interestCap: 8, reserved: { gm: true, support: true } });
    expect(speaksRequired(info)).toBe(true);
    expect(interestCap(info)).toBe(8);
    expect(reservedWarnings(info)).toEqual([]);
    expect(bridgeCheck(info).lines.filter((l) => l.startsWith("warning:"))).toEqual([]);
  });

  it("warns, with what to do, when the game does not reserve a name players tell the game master by", () => {
    const info = parseHello(HELLO_10.replace("reserved=gm:1,support:1", "reserved=gm:0,support:1"), "b1");
    const warnings = reservedWarnings(info);
    expect(warnings).toEqual([
      'The game does not reserve the name "gm": a player can make a character called Gm and read the tells players send to that name. Install the bridge\'s edit of datatables/name/reserved.tab (the bridge\'s release, install.sh), rebuild the game\'s tables and restart the game, with nobody online.',
    ]);
    expect(bridgeCheck(info).lines).toContain(`warning: ${warnings[0]}`);
  });

  it("names the bridge the service speaks for a game that runs an older one", () => {
    const nine = parseHello("protocol=2 bridge=9 verbs=act,hello,place eval=0 scene=tatooine", "b1");
    if (!nine) throw new Error("no hello");
    expect(BRIDGE_REQUIRED).toBe(10);
    expect(speaksRequired(nine)).toBe(false);
    expect(requiredSentence(nine)).toBe("this service speaks GM bridge 10; the game runs bridge 9: install the bridge release gm-bridge-10, compile, and restart the game");
    expect(nine.interestCap).toBeUndefined();
    expect(interestCap(nine)).toBe(8);
    expect(reservedWarnings(nine)).toEqual([]);
  });
});

/** A made-up cluster of game server processes, each with its own lease, answering `lease` as gm_bridge.java does. */
function cluster(start: Array<[string, string, string]> = [["4", "280", "database"], ["10", "297", "naboo"], ["13", "300", "tatooine"]]) {
  let clock = Date.parse("2026-12-19T10:00:00Z");
  const games: GameServerRow[] = start.map(([pid, ospid, scene]) => ({ pid, ospid, address: "10.0.0.3", scene }));
  /** Each process's lease: when it ends, on the process's own clock; a new process starts without one. */
  const leases = new Map<string, number>();
  const sent: Array<{ pid: string; params: Record<string, string | number> }> = [];
  /** What each process did, in the order it did it (a held renewal lands when it is let go). */
  const done: string[] = [];
  const logs: string[] = [];
  let off: { why: string; by: string; at: string } | undefined;
  /** The switch's setting cannot be read (the store is down): its error. */
  let unreadable: string | undefined;
  let hello: string | undefined = HELLO_10;
  /** Processes that answer nothing (starting, hung), ones that answer only after a while, and ones that refuse an off. */
  const silent = new Set<string>();
  const slow = new Map<string, number>();
  const refuseOff = new Set<string>();
  /** Processes in handback mode (#566): the game refuses a renewal there, in its exact words. */
  const inHandback = new Set<string>();
  /** A renewal held on its way, until the test lets it go: it lands in the game then. */
  const held = new Map<string, Promise<void>>();
  /** Listing the processes takes this long (ms, real time), or fails. */
  let listStall = 0;
  let listFails = false;
  const key = (g: GameServerRow) => `${g.pid}/${g.ospid}`;
  const lease = createLease({
    enumerate: async () => {
      if (listStall) await new Promise((r) => setTimeout(r, listStall));
      if (listFails) throw new Error("the console did not answer");
      return [...games];
    },
    send: async (pid, params): Promise<BridgeReply> => {
      sent.push({ pid, params });
      const g = games.find((x) => x.pid === pid);
      if (!g || silent.has(pid)) throw new Error("the bridge did not answer (no reply line)");
      const action = String(params.action);
      const gate = action === "renew" ? held.get(pid) : undefined;
      // the next renewal only: one sent after it is not held
      if (gate) held.delete(pid);
      if (gate) await gate;
      const wait = slow.get(pid);
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const id = `l${sent.length}`;
      done.push(`${pid} ${action}`);
      if (action === "renew") {
        const ttl = Number(params.ttl);
        if (!Number.isInteger(ttl) || ttl < 60 || ttl > 3600) return { ok: false, id, text: "ttl: 60 to 3600 seconds" };
        if (inHandback.has(pid)) return { ok: false, id, text: HANDBACK_REFUSAL };
        leases.set(key(g), clock + ttl * 1000);
      } else if (action === "off") {
        if (refuseOff.has(pid)) return { ok: false, id, text: "the lease cannot be given up now" };
        leases.delete(key(g));
      }
      const until = leases.get(key(g));
      const left = until && until > clock ? Math.round((until - clock) / 1000) : 0;
      return { ok: true, id, text: `lease=${left > 0 ? 1 : 0} left=${left} scene=${g.scene}` };
    },
    info: async () => (hello ? parseHello(hello, "b1") : undefined),
    off: async () => {
      if (unreadable) throw new Error(unreadable);
      return off;
    },
    now: () => clock,
    log: (line) => logs.push(line),
  });
  return {
    lease,
    games,
    leases,
    sent,
    done,
    logs,
    silent,
    slow,
    refuseOff,
    inHandback,
    /** Hold the next renewal of a process on its way; the function lets it go. */
    hold: (pid: string) => {
      let go = () => undefined as void;
      held.set(pid, new Promise<void>((r) => (go = r)));
      return () => {
        held.delete(pid);
        go();
      };
    },
    advance: (ms: number) => void (clock += ms),
    now: () => clock,
    setOff: (v: typeof off) => void (off = v),
    setUnreadable: (v: string | undefined) => void (unreadable = v),
    setHello: (v: string | undefined) => void (hello = v),
    setListStall: (ms: number) => void (listStall = ms),
    setListFails: (v: boolean) => void (listFails = v),
    renewals: () => sent.filter((s) => s.params.action === "renew").map((s) => s.pid),
  };
}
const tick = () => new Promise((r) => setTimeout(r, 5));
const OFF = { why: "a quiet evening", by: "operator", at: "2026-12-19T10:01:00.000Z" };

describe("the lease on each game server process (#539)", () => {
  it("leases every game server process, not the database's, with lease action=renew ttl=900 in exact words", async () => {
    const c = cluster();
    await c.lease.round();
    expect(c.sent).toEqual([
      { pid: "10", params: { action: "renew", ttl: 900 } },
      { pid: "13", params: { action: "renew", ttl: 900 } },
    ]);
    const view = await c.lease.view();
    expect(view.on).toBe(true);
    expect(view.processes.map((p) => [p.scene, p.pid, p.state, p.left])).toEqual([
      ["naboo", "10", "leased", 900],
      ["tatooine", "13", "leased", 900],
    ]);
    expect(LEASE_TTL_S).toBe(900);
  });

  it("never renews a game server in handback mode, and ending handback mode leases nothing by itself (#566)", async () => {
    const c = cluster();
    await c.lease.round();
    // handback mode was set through the service: no renewal is sent there, and its row says so
    c.lease.setHandback("13", true);
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(c.renewals()).toEqual(["10", "13", "10"]);
    expect((await c.lease.view()).processes.find((p) => p.pid === "13")).toMatchObject({ state: "handback", left: 0 });
    expect(await c.lease.recover(undefined, "13")).toBe(false);
    expect(c.renewals()).toEqual(["10", "13", "10"]);
    // set by the console instead: the game's refusal of a renewal marks it, and it is not asked again
    c.inHandback.add("10");
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(c.sent.at(-1)).toEqual({ pid: "10", params: { action: "renew", ttl: 900 } });
    const row = (await c.lease.view()).processes.find((p) => p.pid === "10");
    expect(row).toMatchObject({ state: "handback" });
    expect(leaseLine(row!, c.now())).toBe("naboo (process 10): no lease: in handback mode, which ended the lease there; nothing is renewed there until handback mode ends (End handback mode on the Setup page) and the game master is switched on");
    expect(c.lease.handbackPids().sort()).toEqual(["10", "13"]);
    const before = c.sent.length;
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(c.sent.length).toBe(before);
    expect(leaseWords(await c.lease.view(), c.now())?.head).toBe("2 of 2 game servers are in handback mode, which ended the lease there: no lease is renewed there until a person ends handback mode, and the game master is switched on");
    // ending handback mode sends nothing; the clock's next round renews, the game master being switched on
    c.inHandback.clear();
    c.lease.setHandback("10", false);
    c.lease.setHandback("13", false);
    expect(c.sent.length).toBe(before);
    expect((await c.lease.view()).processes.map(({ pid, state, left }) => [pid, state, left])).toEqual([
      ["10", "off", 0],
      ["13", "off", 0],
    ]);
    await c.lease.round();
    expect(c.renewals().slice(-2)).toEqual(["10", "13"]);
    // a planet started again is a new process: not in handback mode
    c.lease.setHandback("13", true);
    c.games[2] = { ...c.games[2]!, ospid: "999" };
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(c.renewals().slice(-2)).toEqual(["10", "13"]);
    expect(HANDBACK_REFUSAL).toBe("handback: this game server is in handback mode (handback action=resume first)");
  });

  it("renews every five minutes, well inside the ttl, and not before", async () => {
    const c = cluster();
    await c.lease.round();
    c.advance(60_000);
    await c.lease.round();
    expect(c.renewals()).toEqual(["10", "13"]);
    c.advance(LEASE_RENEW_MS - 60_000);
    await c.lease.round();
    expect(c.renewals()).toEqual(["10", "13", "10", "13"]);
    // three renewals fit in one ttl: a missed one still leaves the lease in place
    expect(LEASE_TTL_S * 1000).toBeGreaterThanOrEqual(3 * LEASE_RENEW_MS);
  });

  it("leases a planet started later, and a process started again, in the next round", async () => {
    const c = cluster();
    await c.lease.round();
    c.sent.length = 0;
    // corellia starts; tatooine's process is started again (a new ospid, and the game keeps leases in memory only)
    c.games.push({ pid: "17", ospid: "350", address: "10.0.0.3", scene: "corellia" });
    const tatooine = c.games.find((g) => g.scene === "tatooine");
    if (tatooine) tatooine.ospid = "351";
    c.advance(60_000);
    await c.lease.round();
    expect(c.sent.map((s) => s.pid).sort()).toEqual(["13", "17"]);
    expect((await c.lease.view()).processes.map((p) => `${p.scene}:${p.state}`)).toEqual(["corellia:leased", "naboo:leased", "tatooine:leased"]);
  });

  it("forgets a process that is no longer listed", async () => {
    const c = cluster();
    await c.lease.round();
    c.games.splice(1, 1);
    c.advance(60_000);
    await c.lease.round();
    expect((await c.lease.view()).processes.map((p) => p.scene)).toEqual(["tatooine"]);
  });

  it("holds no lease while the game master is switched off: off once to each process, then nothing; on again leases each", async () => {
    const c = cluster();
    await c.lease.round();
    c.sent.length = 0;
    const report = await c.lease.switchOff();
    c.setOff(OFF);
    expect(c.sent).toEqual([
      { pid: "10", params: { action: "off" } },
      { pid: "13", params: { action: "off" } },
    ]);
    expect(report).toMatchObject({ confirmed: ["naboo (process 10)", "tatooine (process 13)"], refused: [], unanswered: [] });
    expect(report.lines).toEqual(["confirmed lease=0 (no lease, nothing observed, what was placed goes within 30 s): naboo (process 10), tatooine (process 13)"]);
    expect(c.leases.size).toBe(0);
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(await c.lease.recover(undefined, "13")).toBe(false);
    expect(c.sent.length).toBe(2);
    const view = await c.lease.view();
    expect(view).toMatchObject({ on: false, off: { why: "a quiet evening" } });
    expect(view.processes.every((p) => p.state === "off")).toBe(true);
    expect(await c.lease.isOff()).toBe(true);
    expect(await c.lease.lines()).toEqual([
      "lease: the game master is switched off in the game (a quiet evening): no lease is held",
      "  naboo (process 10): no lease (the game master is switched off in the game)",
      "  tatooine (process 13): no lease (the game master is switched off in the game)",
    ]);
    // switched on again: the latch is lifted and every process is leased at once
    c.setOff(undefined);
    await c.lease.switchOn();
    expect(c.renewals()).toEqual(["10", "13"]);
    expect(await c.lease.isOff()).toBe(false);
  });

  it("off is a latch set before any off is sent: a renewal under way lands first, its off after it, and no renewal starts again", async () => {
    const c = cluster();
    await c.lease.round();
    c.advance(LEASE_RENEW_MS);
    // tatooine's renewal is on its way when the switch is turned off
    const letGo = c.hold("13");
    const renewing = c.lease.round();
    await tick();
    const switching = c.lease.switchOff(undefined, c.now() + 10_000);
    // latched at once: a recovery starts no renewal now
    expect(await c.lease.recover(undefined, "10")).toBe(false);
    expect(c.renewals()).toEqual(["10", "13", "10", "13"]);
    // naboo's off goes at once; tatooine's waits for its renewal, which lands after naboo's off
    await tick();
    expect(c.done).toEqual(["10 renew", "13 renew", "10 renew", "10 off"]);
    letGo();
    const report = await switching;
    await renewing;
    expect(c.done).toEqual(["10 renew", "13 renew", "10 renew", "10 off", "13 renew", "13 off"]);
    // the last word on each process is the off: nothing leased for fifteen more minutes
    expect(c.leases.size).toBe(0);
    expect(report.confirmed).toEqual(["naboo (process 10)", "tatooine (process 13)"]);
    // and the clock's next round renews nothing while latched
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(c.renewals()).toEqual(["10", "13", "10", "13"]);
  });

  it("one renewal in flight per process whoever asks: a loss recovery beside the clock's renewal waits for it, and an off that renewal outlives is sent again", async () => {
    const c = cluster();
    await c.lease.round();
    c.advance(LEASE_RENEW_MS);
    // the clock's renewal of tatooine is on its way; then a verb's answer says tatooine holds no lease
    const letGo = c.hold("13");
    const renewing = c.lease.round();
    await tick();
    const recovering = c.lease.lost(`${NOT_LEASED}; nothing removed`, "13");
    await tick();
    // no second renewal beside the one under way
    expect(c.renewals()).toEqual(["10", "13", "10", "13"]);
    // switched off; the off's deadline passes while the clock's renewal is still out
    const report = await c.lease.switchOff(undefined, c.now() + 40);
    expect(report.confirmed).toEqual(["naboo (process 10)"]);
    expect(report.unanswered).toEqual(["tatooine (process 13): no answer by the deadline"]);
    // the renewal lands after the off was asked: the off is sent again at once, and the game holds nothing
    letGo();
    await renewing;
    expect(await recovering).toBe(false);
    await tick();
    expect(c.done.slice(-2)).toEqual(["13 renew", "13 off"]);
    expect(c.leases.size).toBe(0);
    expect(c.logs).toContain("lease: tatooine (process 13): a renewal answered after the game master was switched off; the off was sent again: confirmed lease=0");
    // and off stays off: no renewal from the clock or a loss until a person switches it on
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(await c.lease.lost(NOT_LEASED_PLACED, "13")).toBe(false);
    expect(c.renewals()).toEqual(["10", "13", "10", "13"]);
    expect(c.leases.size).toBe(0);
  });

  it("a refusal whose process is unknown asks every process not confirmed since it: another refusal's recovery is never reused", async () => {
    const c = cluster();
    await c.lease.round();
    // tatooine's lease ends; a player verb's refusal names no process
    c.leases.delete("13/300");
    c.sent.length = 0;
    expect(await c.lease.recover()).toBe(true);
    expect(c.sent.map((s) => `${s.pid} ${s.params.action}`)).toEqual(["10 get", "13 get", "13 renew"]);
    // five seconds on, naboo's lease ends and another player's verb is refused there: asked again, not the last answer
    c.advance(5_000);
    c.leases.delete("10/297");
    c.sent.length = 0;
    expect(await c.lease.recover()).toBe(true);
    expect(c.sent.map((s) => `${s.pid} ${s.params.action}`)).toEqual(["10 get", "13 get", "10 renew"]);
    expect(c.leases.has("10/297")).toBe(true);
    // refusals heard together: one question to each process, and one renewal of the one that holds none
    c.leases.delete("13/300");
    c.sent.length = 0;
    expect(await Promise.all([c.lease.recover(), c.lease.recover(), c.lease.recover()])).toEqual([true, true, true]);
    expect(c.sent.map((s) => `${s.pid} ${s.params.action}`)).toEqual(["10 get", "13 get", "13 renew"]);
  });

  it("a graceful stop latches for good: off to each, the renewal under way first, and nothing renews after, not even the switch", async () => {
    const c = cluster();
    await c.lease.round();
    c.advance(LEASE_RENEW_MS);
    const letGo = c.hold("10");
    const renewing = c.lease.round();
    await tick();
    c.lease.latch();
    const stopping = c.lease.offAll(new AbortController().signal, c.now() + 5_000);
    await tick();
    letGo();
    const lines = await stopping;
    await renewing;
    expect(c.done.slice(-2)).toEqual(["10 renew", "10 off"]);
    expect(c.leases.size).toBe(0);
    expect(lines).toEqual(["confirmed lease=0 (no lease, nothing observed, what was placed goes within 30 s): naboo (process 10), tatooine (process 13)"]);
    const before = c.sent.length;
    expect(await c.lease.round()).toEqual(["the service is stopping: nothing is renewed"]);
    expect(await c.lease.switchOn()).toEqual(["the service is stopping: nothing is renewed"]);
    expect(await c.lease.recover()).toBe(false);
    expect(c.sent.length).toBe(before);
  });

  it("fails closed when the switch cannot be read: nothing is renewed, and the log and the pages say so", async () => {
    const c = cluster();
    await c.lease.round();
    c.sent.length = 0;
    c.setUnreadable("the store did not answer");
    c.advance(LEASE_RENEW_MS);
    const said = await c.lease.round();
    expect(said).toEqual([
      'the switch "the game master in the game" cannot be read (the store did not answer): no lease is renewed until it can be (fail closed); each game server keeps what it holds until its ttl',
    ]);
    await c.lease.round();
    expect(await c.lease.recover(undefined, "13")).toBe(false);
    expect(c.sent).toEqual([]);
    expect(c.logs.filter((l) => l.includes("cannot be read"))).toHaveLength(1);
    expect(await c.lease.isOff()).toBe(true);
    const view = await c.lease.view();
    expect(view).toMatchObject({ on: false, unreadable: said[0] });
    expect((await c.lease.lines())[0]).toBe(`lease: ${said[0]}`);
    expect(leaseWords(view, c.now())).toMatchObject({ level: "off" });
    // readable again: said, and renewed in the next round
    c.setUnreadable(undefined);
    await c.lease.round();
    expect(c.logs).toContain("lease: the switch can be read again");
    expect(c.renewals()).toEqual(["10", "13"]);
  });

  it("at a stop, gives the lease up on the last known processes when listing them stalls or fails", async () => {
    const c = cluster();
    await c.lease.round();
    c.setListStall(1_000);
    const lines = await c.lease.offAll(new AbortController().signal, c.now() + 400);
    expect(lines).toEqual([
      "listing the game servers did not answer within 200 ms: the off went to the 2 last known",
      "confirmed lease=0 (no lease, nothing observed, what was placed goes within 30 s): naboo (process 10), tatooine (process 13)",
    ]);
    const d = cluster();
    await d.lease.round();
    d.setListFails(true);
    expect((await d.lease.offAll(new AbortController().signal, d.now() + 400))[0]).toBe("the game servers could not be listed (the console did not answer): the off went to the 2 last known");
    expect(d.sent.filter((s) => s.params.action === "off").map((s) => s.pid)).toEqual(["10", "13"]);
  });

  it("says who confirmed lease=0, who refused the off and who did not answer by the stop's one deadline", async () => {
    const c = cluster([["10", "297", "naboo"], ["13", "300", "tatooine"], ["17", "350", "corellia"]]);
    await c.lease.round();
    c.slow.set("13", 400);
    c.refuseOff.add("17");
    const lines = await c.lease.offAll(new AbortController().signal, c.now() + 100);
    expect(lines).toEqual([
      "confirmed lease=0 (no lease, nothing observed, what was placed goes within 30 s): naboo (process 10)",
      "refused the off (each keeps its lease until its ttl, at most 15 minutes): corellia (process 17): the lease cannot be given up now",
      "did not answer (each keeps its lease until its ttl, at most 15 minutes): tatooine (process 13): no answer by the deadline",
    ]);
    expect(c.sent.filter((s) => s.params.action === "off").map((s) => s.pid)).toEqual(["10", "13", "17"]);
  });

  it("recovers only the process that refused: one renewal for many refusals at once, and not again within the gap", async () => {
    const c = cluster();
    await c.lease.round();
    c.leases.clear();
    c.sent.length = 0;
    // a planet's process named: that one alone, once for three refusals at once
    expect(await Promise.all([c.lease.recover(undefined, "13"), c.lease.recover(undefined, "13"), c.lease.recover(undefined, "13")])).toEqual([true, true, true]);
    expect(c.sent).toEqual([{ pid: "13", params: { action: "renew", ttl: 900 } }]);
    // asked again within the gap: the last answer, nothing sent
    expect(await c.lease.recover(undefined, "13")).toBe(true);
    expect(c.sent).toHaveLength(1);
    c.advance(RECOVER_GAP_MS);
    await c.lease.recover(undefined, "13");
    expect(c.sent).toHaveLength(2);
    // a player verb names no process: each is asked, and only one that holds none is renewed
    c.sent.length = 0;
    expect(await c.lease.recover()).toBe(true);
    expect(c.sent.map((s) => `${s.pid} ${s.params.action}`)).toEqual(["10 get", "13 get", "10 renew"]);
  });

  it("a status read is what the game last answered and how long ago: a lease ended from outside is never shown as held by the service's clock", async () => {
    const c = cluster();
    await c.lease.round();
    // the lease ends in the game, from outside the service (an off by hand); the service has not heard
    c.leases.clear();
    c.advance(90_000);
    const lines = await c.lease.lines();
    expect(lines).toEqual([
      "lease: renewed every 5 minutes for 15 minutes on each game server",
      "  naboo (process 10): leased: the game answered lease=1 with 900 s left, 90 s ago",
      "  tatooine (process 13): leased: the game answered lease=1 with 900 s left, 90 s ago",
    ]);
    expect(lines.join("\n")).not.toContain("810 s left");
    expect(leaseLine({ pid: "13", ospid: "300", scene: "tatooine", state: "leased", at: "2026-12-19T10:00:00.000Z", left: 900 }, Date.parse("2026-12-19T10:05:00Z"))).toBe("tatooine (process 13): leased: the game answered lease=1 with 900 s left, 5 min ago");
  });

  it("any answer that says the bridge is not leased marks that process lost at once and renews it then, not at the next round", async () => {
    const c = cluster();
    await c.lease.round();
    // a recovery a moment ago: its gap must not hold back a renewal of a process the game now says it does not lease
    expect(await c.lease.recover(undefined, "13")).toBe(true);
    c.leases.clear();
    c.sent.length = 0;
    c.advance(5_000);
    // a verb that is not gated says it, in its own words after the game's
    const said = `${NOT_LEASED}; nothing removed`;
    expect(saysNotLeased(said)).toBe(true);
    expect(saysNotLeased("player offline")).toBe(false);
    const renewing = c.lease.lost(said, "13");
    // marked lost before the renewal has answered
    expect((await c.lease.view()).processes.find((p) => p.pid === "13")).toMatchObject({ state: "lost", left: 0, why: said });
    expect(c.logs.at(-1)).toBe(`lease: tatooine (process 13): not leased: the game said so 0 s ago (${said}); renewed at once, or by the next round within a minute`);
    expect(await renewing).toBe(true);
    expect(c.sent).toEqual([{ pid: "13", params: { action: "renew", ttl: 900 } }]);
    expect((await c.lease.view()).processes.map((p) => `${p.scene}:${p.state}`)).toEqual(["naboo:leased", "tatooine:leased"]);
    // a player verb's result names no process: each is asked, only one that holds none is renewed, and the one asked is marked so
    c.advance(RECOVER_GAP_MS);
    c.leases.delete("10/297");
    c.sent.length = 0;
    expect(await c.lease.lost(NOT_LEASED_INTEREST)).toBe(true);
    expect(c.sent.map((s) => `${s.pid} ${s.params.action}`)).toEqual(["10 get", "13 get", "10 renew"]);
    expect(c.logs).toContain("lease: naboo (process 10): not leased: the game said so 0 s ago (lease action=get answered lease=0); renewed at once, or by the next round within a minute");
  });

  it("gives the overview the lease as the game last confirmed it, with when: never the start-up hello's", async () => {
    const c = cluster();
    expect(leaseConfirmed(await c.lease.view())).toBeUndefined();
    await c.lease.round();
    const at = new Date(c.now()).toISOString();
    expect(leaseConfirmed(await c.lease.view())).toEqual({ lease: true, leaseLeft: 900, leaseAt: at });
    c.advance(60_000);
    void c.lease.lost(NOT_LEASED_PLACED, "13");
    expect(leaseConfirmed(await c.lease.view())).toMatchObject({ lease: false, leaseLeft: 0, leaseAt: at });
    expect(leaseConfirmed({ on: false, processes: [{ pid: "10", ospid: "1", scene: "naboo", state: "leased", at, left: 900 }] })).toMatchObject({ lease: false });
  });

  it("says a process that does not answer, and tries it again in the next round", async () => {
    const c = cluster();
    c.silent.add("10");
    await c.lease.round();
    const naboo = (await c.lease.view()).processes.find((p) => p.scene === "naboo");
    expect(naboo?.state).toBe("unanswered");
    expect(c.logs).toEqual(["lease: naboo (process 10): not leased, no answer (the bridge did not answer (no reply line)); tried again within a minute"]);
    c.silent.clear();
    c.advance(60_000);
    await c.lease.round();
    expect((await c.lease.view()).processes.map((p) => p.state)).toEqual(["leased", "leased"]);
  });

  it("leases nothing on a game whose bridge has no lease, and says why once", async () => {
    const c = cluster();
    c.setHello("protocol=2 bridge=9 verbs=act,hello,place eval=0 scene=tatooine");
    expect(await c.lease.round()).toEqual([
      "the game runs bridge 9, which has no lease: this service speaks GM bridge 10 (install the bridge release gm-bridge-10, compile, and restart the game)",
    ]);
    await c.lease.round();
    expect(c.sent).toEqual([]);
    expect(c.logs.length).toBe(1);
    expect((await c.lease.view()).note).toContain("which has no lease");
    c.setHello(undefined);
    expect(await c.lease.lines()).toEqual(["lease: the game is not up: nothing to lease"]);
  });

  it("reads the game's lease reply, and retries only the gated verbs refused in the game's exact words", () => {
    expect(parseLeaseReply("lease=1 left=900 scene=tatooine")).toEqual({ lease: true, left: 900, scene: "tatooine" });
    expect(parseLeaseReply("lease=0 left=0 scene=naboo")).toEqual({ lease: false, left: 0, scene: "naboo" });
    expect(parseLeaseReply("accepted")).toBeUndefined();
    // world and lair place say it in the reply line; spawn, prop, scene and interest add in their result
    expect(leaseRefused("world", { action: "place" }, "reply", NOT_LEASED_TEXT)).toBe(true);
    expect(leaseRefused("lair", { action: "place" }, "reply", NOT_LEASED_TEXT)).toBe(true);
    for (const method of ["spawn", "prop", "scene"] as const) expect(leaseRefused(method, {}, "result", NOT_LEASED_TEXT)).toBe(true);
    expect(leaseRefused("interest", { action: "add" }, "result", NOT_LEASED_INTEREST)).toBe(true);
    // anything else is answered as it came: another verb, another action, the other place, other words
    expect(leaseRefused("narrate", {}, "result", NOT_LEASED_TEXT)).toBe(false);
    expect(leaseRefused("world", { action: "remove" }, "reply", NOT_LEASED_TEXT)).toBe(false);
    expect(leaseRefused("world", { action: "place" }, "result", NOT_LEASED_TEXT)).toBe(false);
    expect(leaseRefused("interest", { action: "add" }, "result", NOT_LEASED_TEXT)).toBe(false);
    expect(leaseRefused("spawn", {}, "result", `${NOT_LEASED_TEXT} (and more)`)).toBe(false);
    expect(leaseRefused("spawn", {}, "result", "player offline")).toBe(false);
    expect(LEASE_GATED.map((g) => `${g.method}${g.action ? ` ${g.action}` : ""} ${g.in}`)).toEqual(["world place reply", "lair place reply", "spawn result", "prop result", "scene result", "interest add result"]);
    expect(NOT_LEASED_PLACED).toBe(NOT_LEASED_TEXT);
    expect(LEASE_LAPSED).toContain("also after one renewal");
    expect(leaseLine({ pid: "13", ospid: "300", scene: "tatooine", state: "refused", at: "2026-12-19T10:00:00.000Z", why: "ttl: 60 to 3600 seconds" }, Date.parse("2026-12-19T10:00:00Z"))).toBe(
      "tatooine (process 13): not leased, the game refused: ttl: 60 to 3600 seconds",
    );
  });

  it("is shown on the pages per process, with the switch and a partial lease said plainly", () => {
    const now = Date.parse("2026-12-19T10:01:00Z");
    const at = "2026-12-19T10:00:00.000Z";
    const on = leaseWords({ on: true, processes: [{ pid: "10", scene: "naboo", state: "leased", at, left: 900 }] }, now);
    // what the game said and how long ago: never 840 s counted down here
    expect(on).toEqual({ level: "on", head: "The game master holds its lease on every game server (1): renewed every 5 minutes for 15", lines: ["naboo (process 10): leased; the game said 900 s left, 60 s ago"] });
    const lost = leaseWords({ on: true, processes: [{ pid: "10", scene: "naboo", state: "lost", at, left: 0, why: NOT_LEASED_PLACED }] }, now);
    expect(lost).toMatchObject({ level: "partial", lines: [`naboo (process 10): not leased; the game said so 60 s ago (${NOT_LEASED_PLACED}), and it is being renewed`] });
    const partial = leaseWords({ on: true, processes: [{ pid: "10", scene: "naboo", state: "leased", at, left: 900 }, { pid: "13", scene: "tatooine", state: "unanswered", at }] }, now);
    expect(partial?.level).toBe("partial");
    expect(partial?.head).toMatch(/^1 of 2 game servers hold no lease/);
    const off = leaseWords({ on: false, off: { why: "a quiet evening", by: "operator", at }, processes: [] }, now);
    expect(off?.level).toBe("off");
    expect(off?.head).toContain("(a quiet evening; by a person, 2026-12-19 10:00)");
    expect(leaseWords({ on: true, processes: [] }, now)?.head).toBe("No game server has been leased yet: it is tried every minute");
  });
});

describe("the lease token windows are opened under (askEnds; windows.ts)", () => {
  it("stays while every lease is renewed in time, and changes whenever one may have ended, so a window opened under it is taken as closed", async () => {
    const c = cluster();
    await c.lease.round();
    const first = c.lease.epoch();
    // renewed in time: the same lease in the game, the same token
    c.advance(LEASE_RENEW_MS);
    await c.lease.round();
    expect(c.lease.epoch()).toBe(first);
    // renewed only after the lease last confirmed ran out: the game started a new one, and closed the windows of the old
    c.advance(LEASE_TTL_S * 1000 + 1000);
    await c.lease.round();
    const second = c.lease.epoch();
    expect(second).not.toBe(first);
    // a process said it holds no lease
    await c.lease.lost(NOT_LEASED, "13");
    const third = c.lease.epoch();
    expect(third).not.toBe(second);
    // handback mode on a process ended the lease there
    c.lease.setHandback("10", true);
    expect(c.lease.epoch()).not.toBe(third);
    const fourth = c.lease.epoch();
    // a process that stopped: what was opened under its lease is gone
    c.lease.setHandback("10", false);
    c.games.splice(c.games.findIndex((g) => g.pid === "13"), 1);
    await c.lease.round();
    expect(c.lease.epoch()).not.toBe(fourth);
    const fifth = c.lease.epoch();
    // a new process's first lease closes nothing: no window was opened under a lease there
    c.games.push({ pid: "16", ospid: "310", address: "10.0.0.3", scene: "corellia" });
    await c.lease.round();
    expect(c.lease.epoch()).toBe(fifth);
    // the switch turned off: every lease is given up
    await c.lease.switchOff();
    expect(c.lease.epoch()).not.toBe(fifth);
  });

  it("opens a window only once every process holds the lease, renewing first, and says why not in one sentence", async () => {
    const c = cluster();
    // nothing leased yet: a round leases them, then the token is given
    expect(await c.lease.forWindows()).toBe(c.lease.epoch());
    expect(c.renewals()).toEqual(["10", "13"]);
    // leased: nothing is sent to answer
    await c.lease.forWindows();
    expect(c.renewals()).toHaveLength(2);
    // a process in handback mode holds none, and none is renewed there: no window opens
    c.lease.setHandback("13", true);
    await expect(c.lease.forWindows()).rejects.toThrow(/^no window was opened: a window opened without the game master's lease never answers, and the lease is not held on every game server now \(tatooine \(process 13\): no lease: in handback mode/);
    c.lease.setHandback("13", false);
    expect(await c.lease.forWindows()).toBe(c.lease.epoch());
    // switched off in the game
    c.setOff(OFF);
    await expect(c.lease.forWindows()).rejects.toThrow("the game master is switched off in the game (a quiet evening)");
  });

  it("judges a window by its time (with a grace) and its process's token; one of an earlier run of the service stays until this run sees a lease end", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    const soon = "2026-12-19T12:05:00Z";
    const at = (token: string | undefined) => () => token;
    // its time, once the grace for an answer on its way has passed too
    expect(windowGone({ ends: "2026-12-19T12:00:00Z", lease: "run1.0" }, now, at("run1.0"))).toBeUndefined();
    expect(windowGone({ ends: "2026-12-19T11:59:55Z", lease: "run1.0" }, now, at("run1.0"))).toBe("time");
    expect(windowGone({ ends: soon, lease: "run1.0" }, now, at("run1.0"))).toBeUndefined();
    // this run: another token is a lease that ended
    expect(windowGone({ ends: soon, lease: "run1.0" }, now, at("run1.1"))).toBe("lease");
    // no lease kept (a test's game) or none recorded: only the time counts
    expect(windowGone({ ends: soon }, now, at("run1.3"))).toBeUndefined();
    expect(windowGone({ ends: soon, lease: "run1.0" }, now, undefined)).toBeUndefined();
    expect(windowGone({ ends: soon, lease: "run1.0" }, now, at(undefined))).toBeUndefined();
    // an earlier run: a renewal of a live lease keeps its id, so a restart of the service alone closes nothing
    expect(windowGone({ ends: soon, lease: "run0.4" }, now, at("run1.0"))).toBeUndefined();
    // until this run has seen a lease end
    expect(windowGone({ ends: soon, lease: "run0.4" }, now, at("run1.1"))).toBe("lease");
    // per process: the token asked for is the window's process's; another process's lease end leaves it alone
    const tokens: Record<string, string> = { "10": "run1.p10.0", "13": "run1.p13.1" };
    const of = (pid?: string) => (pid ? tokens[pid] : "run1.1");
    expect(windowGone({ ends: soon, lease: "run1.p10.0", pid: "10" }, now, of)).toBeUndefined();
    expect(windowGone({ ends: soon, lease: "run1.p13.0", pid: "13" }, now, of)).toBe("lease");
  });
  it("counts a window's seconds from its end right before the send, never over an hour, and none once that end is past", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(windowSeconds(now + 600_000, now)).toBe(600);
    expect(windowSeconds(now + 598_100, now)).toBe(599);
    expect(windowSeconds(now + 5 * 3_600_000, now)).toBe(WINDOW_SECONDS_MAX);
    expect(windowSeconds(now + 400, now)).toBe(1);
    expect(windowSeconds(now, now)).toBe(0);
    expect(windowSeconds(now - 1000, now)).toBe(0);
  });

  it("reads the question a confirmed close names, and keeps the ids of the closes this service sent (#596)", () => {
    expect(closedAsk("closed ask=qa-1 page=700001,700002")).toBe("qa-1");
    expect(closedAsk("closed ask=rc-700-2 page=5")).toBe("rc-700-2");
    expect(closedAsk("no window ask=qa-1")).toBeUndefined();
    expect(closedAsk("asked qa-1 (yesno); the answer is an \"answer\" event")).toBeUndefined();
    expect(closedAsk(undefined)).toBeUndefined();
    const sent = new SentCloses(2);
    sent.add("a");
    sent.add("b");
    expect([sent.has("a"), sent.has("b"), sent.has(undefined)]).toEqual([true, true, false]);
    sent.add("c");
    expect([sent.has("a"), sent.has("c")]).toEqual([false, true]);
    expect(WINDOW_END_WORDS.unknown).toBe("closed in the game; the service does not know by whom");
  });

  it("takes a close as certain only when the game confirmed it, and knows the game's refusal for want of a lease", () => {
    expect(closeCertain("closed ask=qa-1 page=700001,700002")).toBe(true);
    expect(closeCertain("no window ask=qa-1")).toBe(true);
    expect(closeCertain("no window ask=qa-1 (kira is not in the game)")).toBe(true);
    expect(closeCertain("player offline")).toBe(true);
    expect(closeCertain("not closed: no result within 2 s")).toBe(false);
    expect(closeCertain("the game answered something else")).toBe(false);
    expect(saysNoLeaseWindow("ask: this game server holds no live lease; no window opens")).toBe(true);
    expect(saysNoLeaseWindow("narrate: this game server holds no live lease; no window opens")).toBe(true);
    expect(saysNoLeaseWindow("a handback clean of this character is running; no window opens until it ends")).toBe(false);
    expect(noLeaseSentence("kira", "naboo")).toBe("no window was opened: the game server of naboo that kira is on holds no live lease of the game master (it may have just started, or its lease just ended), so the game opens no window there; the lease is renewed within a minute, and the window opens at the next try (the next login, word or restage)");
    expect(noLeaseSentence("kira")).toContain("no window was opened: the game server that kira is on holds no live lease");
  });

  it("knows each player's session: a login starts a new one, and only a window of an earlier one is ended by it, also a relog within the same second", () => {
    const s = new Sessions();
    expect(s.of("Kira")).toBeUndefined();
    // no login heard since the service started: nothing is known to be earlier
    expect(s.earlier("kira", undefined)).toBe(false);
    const one = s.begin("Kira", "2026-12-19T12:00:00Z");
    expect(s.of("kira")).toBe(one);
    expect(s.earlier("kira", one)).toBe(false);
    // a window opened before any login this service heard is of an earlier session
    expect(s.earlier("kira", undefined)).toBe(true);
    const two = s.begin("kira", "2026-12-19T12:00:00Z");
    expect(two).not.toBe(one);
    expect(s.earlier("kira", one)).toBe(true);
    expect(s.earlier("kira", two)).toBe(false);
    expect(s.earlier("vess", one)).toBe(false);
  });
});

describe("the graceful stop gives the lease up beside the rest (#539)", () => {
  it("runs the lease's off with the clearing, under the one backstop", async () => {
    const order: string[] = [];
    const lines: string[] = [];
    let code: number | undefined;
    await gracefulStop({
      waitMs: 2000,
      log: (l: string) => lines.push(l),
      close: () => void order.push("close"),
      exit: (c: number) => void (code = c),
      clear: async () => {
        order.push("clear:start");
        await new Promise((r) => setTimeout(r, 30));
        order.push("clear:end");
        return [];
      },
      leaseOff: async () => {
        order.push("lease");
        return ["naboo (process 10): no lease (the game master is switched off in the game)"];
      },
    });
    expect(code).toBe(0);
    // the lease is given up while the clearing still runs: both inside the one deadline
    expect(order.indexOf("lease")).toBeLessThan(order.indexOf("clear:end"));
    expect(lines).toContain("lease: naboo (process 10): no lease (the game master is switched off in the game)");
  });

  it("latches the lease before anything else, and gives back what the lease does not take back beside it", async () => {
    const order: string[] = [];
    const lines: string[] = [];
    await gracefulStop({
      waitMs: 2000,
      log: (l: string) => lines.push(l),
      close: () => void order.push("close"),
      exit: () => void order.push("exit"),
      latch: () => void order.push("latch"),
      clear: async () => {
        order.push("clear");
        return [];
      },
      leaseOff: async () => {
        order.push("lease");
        return [];
      },
      giveBack: async () => {
        order.push("give back");
        return ["gave back: the weather of tatooine (clear)", "could not give back: the war score on naboo (the game did not answer)"];
      },
    });
    expect(order[0]).toBe("latch");
    expect(order).toEqual(expect.arrayContaining(["clear", "lease", "give back", "exit"]));
    expect(lines).toContain("give back: gave back: the weather of tatooine (clear)");
    expect(lines).toContain("give back: could not give back: the war score on naboo (the game did not answer)");
  });
});

const TASK_STEP: PlanNotice = { kind: "notice", title: "The herald", text: "Hear the herald out.", notice: "task", quest: "naboo_theed_herald", task: "2" } as PlanNotice;

/** A scripted game answering interest as gm_bridge_player.java does: a result event per add, the cap of 8, the lease. */
async function interestGame(opts: { leased?: boolean; cap?: number } = {}) {
  const store = await openStore({});
  const sent: Array<{ method: string; params: Record<string, string | number | undefined> }> = [];
  const results = new Map<string, AgentEvent>();
  const kept = new Map<string, string[]>();
  const logs: string[] = [];
  let leased = opts.leased ?? true;
  let renewals = 0;
  /** No result comes for an add (lost on its way back). */
  let lose = false;
  /** Each add's result waits this long (ms, real time): two adds can then be under way at once. */
  let slowMs = 0;
  /** What the game's baseline read says of the quest step (active, or already complete). */
  let baseline = "quest=active task=active";
  const result = (id: string, ok: boolean, detail: string) => results.set(id, { ts: "2026-12-19T10:00:00.000Z", type: "result", id, ok, detail, raw: "" });
  const interests = createInterests({
    bridge: async (method: BridgeMethod, params) => {
      sent.push({ method, params });
      const id = `i${sent.length}`;
      const player = String(params.player);
      const mine = kept.get(player) ?? [];
      if (params.action === "clear") {
        kept.set(player, params.key ? mine.filter((k) => k !== params.key) : []);
        result(id, true, `cleared ${params.key ? 1 : mine.length}`);
      } else if (lose) return { ok: true, id, text: "accepted" };
      else if (!leased) result(id, false, NOT_LEASED_INTEREST);
      else if (params.kind === "collection" && params.slot === "kill_bantha_01") result(id, false, "slot kill_bantha_01 is already at 1 (value 1): nothing to cross");
      else if (mine.length >= (opts.cap ?? 8) && !mine.includes(String(params.key))) result(id, false, `full: ${mine.length} interests on this character (clear one first)`);
      else {
        kept.set(player, [...mine.filter((k) => k !== params.key), String(params.key)]);
        const subject = params.kind === "task" ? `quest=${params.quest} task=${params.task}` : params.kind === "group" ? `with=${params.with ?? "any"}` : `slot=${params.slot} value=${params.value ?? 1}`;
        result(id, true, `interest ${params.key} added kind=${params.kind} ${subject} run=${params.run} ttl=${params.ttl} baseline=${params.kind === "task" ? baseline : params.kind === "group" ? "alone" : "current=0"} (${kept.get(player)?.length} of 8)`);
      }
      return { ok: true, id, text: "accepted" };
    },
    waitResult: async (id) => {
      if (slowMs) await new Promise((r) => setTimeout(r, slowMs));
      return results.get(id);
    },
    resultWaitMs: 2000,
    need: async () => undefined,
    cap: async () => opts.cap ?? 8,
    recoverLease: async () => {
      renewals += 1;
      leased = true;
      return true;
    },
    store: async () => store,
    now: () => Date.parse("2026-12-19T10:00:00Z"),
    log: (line) => logs.push(line),
  });
  return {
    interests,
    sent,
    kept,
    logs,
    renewals: () => renewals,
    setBaseline: (b: string) => void (baseline = b),
    setLeased: (v: boolean) => void (leased = v),
    setLose: (v: boolean) => void (lose = v),
    setSlow: (ms: number) => void (slowMs = ms),
  };
}
const interestEvent = (o: Record<string, unknown>) => parseNotice(parseEventLine(JSON.stringify({ ts: "2026-12-19T10:00:00Z", type: "interest", player: "Kira", oid: "1", ...o })) as AgentEvent) as InterestNotice;
const GROUP_STEP: PlanNotice = { kind: "notice", title: "With Tobin", text: "Group with Tobin.", notice: "group", with: "Tobin" } as PlanNotice;

describe("interests (#556, #558)", () => {
  it("adds one in the bridge's exact words, with a run that carries a revision, and keeps the registration the game confirmed", async () => {
    const g = await interestGame();
    const key = noticeKey("the-herald-ab12", 0, undefined, 2);
    const run = noticeRun("the-herald-ab12", 0, undefined, 2, "r1");
    expect(key).toBe("ni-the-herald-ab12-1-m-2");
    expect(run).toBe("the-herald-ab12.1.m.2.r1");
    // a new revision is a new run under the same key
    expect(noticeRun("the-herald-ab12", 0, undefined, 2, "r2")).not.toBe(run);
    const out = await g.interests.add("kira", key, run, TASK_STEP);
    expect(out).toMatchObject({ state: "added", added: { key, kind: "task", run, ttl: 86400, baseline: "quest=active task=active", count: 1, cap: 8 }, subject: { kind: "task", quest: "naboo_theed_herald", task: 2 } });
    expect(g.sent).toEqual([{ method: "interest", params: { player: "kira", action: "add", key, run, ttl: 86400, kind: "task", quest: "naboo_theed_herald", task: "2" } }]);
    expect(await g.interests.keys("kira")).toEqual([key]);
  });

  it("sends a group with a named character, and a collection slot with its value", () => {
    expect(addParams({ kind: "notice", title: "t", text: "t", notice: "group", with: "tobin" } as PlanNotice)).toEqual({ kind: "group", with: "tobin" });
    expect(addParams({ kind: "notice", title: "t", text: "t", notice: "group" } as PlanNotice)).toEqual({ kind: "group" });
    expect(addParams({ kind: "notice", title: "t", text: "t", notice: "collection", slot: "col_kill_womprat_01", value: 5 } as PlanNotice)).toEqual({ kind: "collection", slot: "col_kill_womprat_01", value: 5 });
  });

  it("refuses a ninth with a sentence, before anything is sent", async () => {
    const g = await interestGame();
    for (let i = 0; i < 8; i++) await g.interests.add("kira", `k${i}`, `r.${i}`, TASK_STEP);
    g.sent.length = 0;
    await expect(g.interests.add("kira", "k8", "r.8", TASK_STEP)).rejects.toThrow(
      "kira already has 8 things the game watches for this service, and the game keeps at most 8 a character: this one is not sent. It is set when one of the others is done or its story ends",
    );
    expect(g.sent).toEqual([]);
    // the same key again replaces itself, as the game does
    await expect(g.interests.add("kira", "k3", "r.3b", TASK_STEP)).resolves.toMatchObject({ state: "added" });
  });

  it("takes one add at a time for a character: two stories at once never both take the last place", async () => {
    const g = await interestGame();
    for (let i = 0; i < 7; i++) await g.interests.add("kira", `k${i}`, `r.${i}`, TASK_STEP);
    g.setSlow(30);
    const both = await Promise.allSettled([g.interests.add("kira", "a", "r.a", TASK_STEP), g.interests.add("kira", "b", "r.b", TASK_STEP)]);
    expect(both.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(g.sent.filter((s) => s.params.action === "add").map((s) => s.params.key)).not.toContain("b");
    expect(await g.interests.keys("kira")).toHaveLength(8);
  });

  it("counts an add whose result was lost, as it may be live in the game, and confirms nothing of it", async () => {
    const g = await interestGame();
    g.setLose(true);
    expect(await g.interests.add("kira", "k1", "r.1", TASK_STEP)).toMatchObject({ state: "lost" });
    expect(await g.interests.keys("kira")).toEqual(["k1"]);
    // an event under that key is not taken: the game never confirmed what it waits for
    expect(await g.interests.accept(interestEvent({ key: "k1", run: "r.1", kind: "task", quest: "naboo_theed_herald", task: 2, state: "task_complete" }))).toBeUndefined();
    expect(g.logs).toEqual(["interest k1 (run r.1) for kira dropped: the add of that key was never confirmed by the game"]);
  });

  it("says the game's own refusal when the game is full (interests set before this service knew)", async () => {
    const g = await interestGame({ cap: 0 });
    // the service thinks the cap is 0, the game says it is full: both are sentences
    await expect(g.interests.add("kira", "k0", "r.0", TASK_STEP)).rejects.toThrow(/this one is not sent/);
  });

  it("finishes at once what the game's own read says holds already", async () => {
    const g = await interestGame();
    g.setBaseline("quest=active task=complete");
    expect(await g.interests.add("kira", "k1", "r.1", TASK_STEP)).toEqual({ state: "holds", why: "the game says that step is already complete" });
    // the interest is taken back: it would never be noticed as a change
    expect(g.sent.map((s) => s.params.action)).toEqual(["add", "clear"]);
    expect(await g.interests.keys("kira")).toEqual([]);
    expect(await g.interests.add("kira", "k2", "r.2", { kind: "notice", title: "t", text: "t", notice: "collection", slot: "kill_bantha_01", value: 1 } as PlanNotice)).toEqual({
      state: "holds",
      why: "the game says slot kill_bantha_01 is already at 1 (wanted 1)",
    });
  });

  it("recovers the lease once and sends again when the game refuses for want of it", async () => {
    const g = await interestGame({ leased: false });
    expect(await g.interests.add("kira", "k1", "r.1", TASK_STEP)).toMatchObject({ state: "added" });
    expect(g.renewals()).toBe(1);
    expect(g.sent.length).toBe(2);
  });

  it("reports plainly when the lease still lacks after one recovery, and keeps the registration it had", async () => {
    let tries = 0;
    const store = await openStore({});
    const stubborn = createInterests({
      bridge: async () => ({ ok: true, id: `x${++tries}`, text: "accepted" }),
      waitResult: async (id) => ({ ts: "", type: "result", id, ok: false, detail: NOT_LEASED_INTEREST, raw: "" }),
      resultWaitMs: 1000,
      need: async () => undefined,
      cap: async () => 8,
      recoverLease: async () => true,
      store: async () => store,
      now: () => 0,
    });
    await expect(stubborn.add("kira", "k1", "r.1", TASK_STEP)).rejects.toThrow(`the game refused the interest: ${NOT_LEASED_INTEREST}`);
    expect(tries).toBe(2);
    expect(await stubborn.keys("kira")).toEqual([]);
  });

  it("takes an event only when it matches the confirmed registration: player, key, revision, kind and subject; anything else is dropped and logged once", async () => {
    const g = await interestGame();
    await g.interests.add("kira", "k1", "r.1.a", TASK_STEP);
    await g.interests.add("kira", "k2", "r.2.a", GROUP_STEP);
    const task = { key: "k1", run: "r.1.a", kind: "task", quest: "naboo_theed_herald", task: 2, state: "task_complete" };
    // the step re-registered after a re-login: an event of the earlier add (an older revision) is not this one
    await g.interests.add("kira", "k1", "r.1.b", TASK_STEP);
    expect(await g.interests.accept(interestEvent(task))).toBeUndefined();
    // a wrong kind, a wrong subject, an unknown key, another character
    expect(await g.interests.accept(interestEvent({ ...task, run: "r.1.b", kind: "group", with: ["tobin"], members: 2 }))).toBeUndefined();
    expect(await g.interests.accept(interestEvent({ ...task, run: "r.1.b", task: 3 }))).toBeUndefined();
    expect(await g.interests.accept(interestEvent({ ...task, key: "k9", run: "r.9" }))).toBeUndefined();
    expect(await g.interests.accept(interestEvent({ ...task, player: "Tobin", run: "r.1.b" }))).toBeUndefined();
    // a group event that does not have the named companion present
    expect(await g.interests.accept(interestEvent({ key: "k2", run: "r.2.a", kind: "group", group: "77", leader: "2", with: ["vel"], with_oids: ["3"], members: 2 }))).toBeUndefined();
    expect(g.logs).toEqual([
      "interest k1 (run r.1.a) for kira dropped: it is from an earlier add (the registration confirmed now is r.1.b)",
      "interest k1 (run r.1.b) for kira dropped: its kind is group, and the registration's task",
      "interest k1 (run r.1.b) for kira dropped: it reports naboo_theed_herald step 3, and the registration waits for naboo_theed_herald step 2",
      "interest k9 (run r.9) for kira dropped: no registration of this service has that key for that character now (unknown, cleared, or from before a logout)",
      "interest k1 (run r.1.b) for tobin dropped: no registration of this service has that key for that character now (unknown, cleared, or from before a logout)",
      "interest k2 (run r.2.a) for kira dropped: the companion the registration names was not among those present",
    ]);
    // nothing dropped was consumed: both registrations stand
    expect(await g.interests.keys("kira")).toEqual(["k2", "k1"]);
    // the event of the registration that stands is taken, with the subject the game confirmed; then it is consumed
    expect(await g.interests.accept(interestEvent({ ...task, run: "r.1.b" }))).toEqual({ kind: "task", quest: "naboo_theed_herald", task: 2 });
    await g.interests.consume("kira", "k1", "r.1.b");
    expect(await g.interests.keys("kira")).toEqual(["k2"]);
    // consuming an older run changes nothing
    await g.interests.consume("kira", "k2", "r.2.old");
    expect(await g.interests.keys("kira")).toEqual(["k2"]);
  });

  it("says of a group only that the named companion was present, never who else nor how many; nobody named is another player", () => {
    const n = interestEvent({ key: "k2", run: "r.2", kind: "group", group: "77", leader: "2", with: ["tobin", "vel"], with_oids: ["2", "3"], members: 3 });
    expect(noticeSaid(n, { kind: "group", with: "tobin" })).toBe("the game reports kira in a group with tobin present");
    expect(noticeSaid(n, { kind: "group" })).toBe("the game reports kira in a group with another player present");
    expect(noticeSaid(n, { kind: "group" })).not.toMatch(/vel|tobin|3/);
  });

  it("forgets every interest of a character at logout", async () => {
    const g = await interestGame();
    await g.interests.add("kira", "k1", "r.1", TASK_STEP);
    await g.interests.add("kira", "k2", "r.2", TASK_STEP);
    const event = (line: string) => parseEventLine(line) as AgentEvent;
    await g.interests.seen([event(JSON.stringify({ ts: "2026-12-19T10:00:00Z", type: "logout", player: "Kira", oid: "1" }))]);
    expect(await g.interests.keys("kira")).toEqual([]);
    // an event of before the logout is no registration's any more
    expect(await g.interests.accept(interestEvent({ key: "k1", run: "r.1", kind: "task", quest: "naboo_theed_herald", task: 2, state: "task_complete" }))).toBeUndefined();
  });

  it("reads the game's interest events of each kind", () => {
    const ev = (o: Record<string, unknown>) => parseNotice(parseEventLine(JSON.stringify({ ts: "2026-12-19T10:00:00Z", type: "interest", ...o })) as AgentEvent);
    expect(ev({ player: "Kira Tal", oid: "1", key: "k1", run: "r.1", kind: "task", quest: "naboo_theed_herald", task: 2, state: "quest_complete" })).toEqual({
      player: "kira",
      oid: "1",
      key: "k1",
      run: "r.1",
      kind: "task",
      quest: "naboo_theed_herald",
      task: 2,
      state: "quest_complete",
    });
    expect(ev({ player: "Kira", key: "k2", run: "r.2", kind: "group", group: "77", leader: "2", with: ["tobin"], with_oids: ["2"], members: 2 })).toMatchObject({ kind: "group", with: ["tobin"], members: 2, leader: "2" });
    expect(ev({ player: "Kira", key: "k3", run: "r.3", kind: "collection", slot: "col_kill_womprat_01", collection: "col_womprat", value: 5, current: 5 })).toMatchObject({ kind: "collection", slot: "col_kill_womprat_01", value: 5, current: 5 });
    expect(ev({ player: "Kira", key: "bad key!", run: "r.1", kind: "task" })).toBeUndefined();
    expect(ev({ player: "Kira", key: "k1", run: "r.1", kind: "weather" })).toBeUndefined();
  });

  it("reads the add's result and what its baseline says", () => {
    const added = parseAdded("interest k1 added kind=task quest=naboo_theed_herald task=2 run=r.1 ttl=86400 baseline=quest=complete task=none (1 of 8)");
    expect(added).toMatchObject({ key: "k1", kind: "task", subject: "quest=naboo_theed_herald task=2", baseline: "quest=complete task=none", count: 1, cap: 8 });
    expect(added && holdsAlready(added)).toBe("the game says the whole quest is already complete");
    const group = parseAdded("interest k2 added kind=group with=any run=r.2 ttl=86400 baseline=alone (2 of 8)");
    expect(group && holdsAlready(group)).toBeUndefined();
    expect(parseAdded("accepted")).toBeUndefined();
  });
});

describe("a plan's notice step (#556, #558)", () => {
  const plan = (step: Record<string, unknown>) => ({
    for: "Kira",
    by: "Dravis",
    quests: [{ title: "Hear the herald", text: "Theed's herald has work.", steps: [{ kind: "notice", title: "The herald", text: "Hear the herald out.", ...step }] }],
  });

  it("takes each kind, and strips quest/ off a quest's name", () => {
    expect(checkPlan(plan({ notice: "task", quest: "quest/naboo_theed_herald", task: 2 })).quests[0]?.steps[0]).toMatchObject({ kind: "notice", notice: "task", quest: "naboo_theed_herald", task: "2" });
    expect(checkPlan(plan({ notice: "group", with: "Tobin" })).quests[0]?.steps[0]).toMatchObject({ notice: "group", with: "tobin" });
    expect(checkPlan(plan({ notice: "group" })).quests[0]?.steps[0]).toMatchObject({ notice: "group" });
    expect(checkPlan(plan({ notice: "collection", slot: "col_kill_womprat_01", value: 5 })).quests[0]?.steps[0]).toMatchObject({ notice: "collection", slot: "col_kill_womprat_01", value: 5 });
  });

  it("refuses a field of another kind, and an unknown kind", () => {
    expect(() => checkPlan(plan({ notice: "task", quest: "naboo_theed_herald", task: 2, with: "tobin" }))).toThrow(/with: only for notice=group/);
    expect(() => checkPlan(plan({ notice: "group", slot: "x" }))).toThrow(/slot: only for notice=collection/);
    expect(() => checkPlan(plan({ notice: "collection", slot: "col_kill_womprat_01", task: 2 }))).toThrow(/task: only for notice=task/);
    expect(() => checkPlan(plan({ notice: "weather" }))).toThrow(/notice must be one of task, group, collection/);
    expect(() => checkPlan(plan({ notice: "task", quest: "naboo_theed_herald" }))).toThrow(/task/);
  });

  it("says what it waits for", () => {
    expect(noticeLine({ kind: "notice", notice: "task", quest: "naboo_theed_herald", task: "2" })).toMatch(/^Waits until the game reports step 2 of its own quest naboo_theed_herald completed for the player\./);
    expect(noticeLine({ kind: "notice", notice: "group", with: "tobin" })).toMatch(/^Waits until the game reports the player in a group with tobin present/);
  });
});

/** The game's storyteller table: a header, a row of types, an item row each (datatables/item/master_item/storyteller_item.tab). */
const TABLE = [
  "name\ttemplate_name\ttype\tunique",
  "s\ts\ts\tb",
  "st_ie_fireworks_red\tclienteffect/frs_light_grant.cef\timmediate_effect\t0",
  "st_ie_smoke_cloud\tappearance/pt_smoke_puff.prt\timmediate_effect\t0",
  "st_pr_crate\tobject/tangible/container/general/shared_crate.iff\tprop\t0",
  "st_ie_bad file\tclienteffect/x.cef\timmediate_effect\t0",
].join("\n");

function effectGame() {
  const sent: Array<{ at?: string; method: string; params: Record<string, string | number | undefined> }> = [];
  const journal: JournalEntry[] = [];
  const results = new Map<string, AgentEvent>();
  let reads = 0;
  const ten = createBridgeTen({
    bridge: async (method, params) => {
      sent.push({ method, params });
      const id = `e${sent.length}`;
      if (method === "effect") results.set(id, { ts: "", type: "result", id, ok: true, detail: `played ${params.name} (clienteffect/frs_light_grant.cef) at 3470 -4850 on tatooine for 2 player(s) within ${params.range ?? 80} m`, raw: "" });
      if (method === "handback" && params.player)
        results.set(id, {
          ts: "",
          type: "result",
          id,
          ok: true,
          detail: `handback Kira: scripts=gm.gm_bridge_observer objvars=none items=${params.from ? "none" : "8001(scripts=gm.gm_story_relic objvars=gm.story)"} from=${params.from ?? 0} looked=${params.from ? 3 : 25} more=${params.from ? 0 : 1}`,
          raw: "",
        });
      return method === "handback" && !params.player ? { ok: true, id, text: "motd=1 mode=0 scene=tatooine" } : { ok: true, id, text: "accepted" };
    },
    bridgeAt: async (scene, method, params) => {
      sent.push({ at: scene, method, params });
      return { ok: true, id: `e${sent.length}`, text: `played=${params.name} file=clienteffect/frs_light_grant.cef scene=${scene} x=${params.x} z=${params.z} players=0` };
    },
    waitResult: async (id) => results.get(id),
    resultWaitMs: 2000,
    need: async () => undefined,
    guardProtected: (player) => {
      if (player === "owner") throw new Error("owner is kept from every change");
    },
    record: (e) => (journal.push(e), e),
    iso: () => "2026-12-19T10:00:00.000Z",
    now: () => 0,
    readTable: async () => (reads++, TABLE),
    scenes: async () => ["naboo", "tatooine"],
  });
  return { ten, sent, journal, reads: () => reads };
}

describe("the game's own effects (#542)", () => {
  it("names the game's immediate effects from its table, and reads it once in ten minutes", async () => {
    expect(parseEffectTable(TABLE)).toEqual([
      { name: "st_ie_fireworks_red", file: "clienteffect/frs_light_grant.cef" },
      { name: "st_ie_smoke_cloud", file: "appearance/pt_smoke_puff.prt" },
    ]);
    const g = effectGame();
    expect(await g.ten.effect({ action: "list" })).toBe(
      "The game's 2 immediate effects (effect action=play name=<name>, at player=<name>, or at planet=<planet> x=<x> z=<z>):\nst_ie_fireworks_red  clienteffect/frs_light_grant.cef\nst_ie_smoke_cloud  appearance/pt_smoke_puff.prt",
    );
    await g.ten.effect({});
    expect(g.reads()).toBe(1);
  });

  it("plays one at a player, as an async player verb, and journals it", async () => {
    const g = effectGame();
    expect(await g.ten.effect({ name: "st_ie_fireworks_red", player: "Kira", range: 40 })).toBe("played st_ie_fireworks_red at kira (3470 -4850 on tatooine): 2 player(s) within 40 m saw it. Nothing stays in the world.");
    expect(g.sent).toEqual([{ method: "effect", params: { player: "kira", name: "st_ie_fireworks_red", range: 40 } }]);
    expect(g.journal).toMatchObject([{ tool: "effect", player: "kira", detail: "effect st_ie_fireworks_red played at kira", ok: true }]);
  });

  it("plays one at a place, on the game server of that planet", async () => {
    const g = effectGame();
    expect(await g.ten.effect({ action: "play", name: "st_ie_smoke_cloud", planet: "naboo", x: -4890, z: 4100 })).toBe("played st_ie_smoke_cloud at -4890 4100 on naboo: 0 player(s) within 80 m saw it. Nothing stays in the world.");
    expect(g.sent).toEqual([{ at: "naboo", method: "effect", params: { scene: "naboo", name: "st_ie_smoke_cloud", x: -4890, z: 4100 } }]);
    expect(parsePlayedHere("played=st_ie_smoke_cloud file=appearance/pt_smoke_puff.prt scene=naboo x=-4890 z=4100 players=0")).toMatchObject({ scene: "naboo", players: 0 });
    expect(parsePlayedAt("played st_ie_smoke_cloud (appearance/pt_smoke_puff.prt) at 1 2 on naboo for 0 player(s) within 16 m")).toMatchObject({ range: 16 });
  });

  it("refuses an effect the table does not name, a range out of the game's, a planet with no game server, and the owner", async () => {
    const g = effectGame();
    await expect(g.ten.effect({ name: "st_ie_fireworks_blue", player: "kira" })).rejects.toThrow("st_ie_fireworks_blue is not one of the game's 2 immediate effects (close: st_ie_fireworks_red): effect action=list names them");
    await expect(g.ten.effect({ name: "fireworks", player: "kira" })).rejects.toThrow(/name: one of the game's immediate effects/);
    await expect(g.ten.effect({ name: "st_ie_fireworks_red", player: "kira", range: EFFECT_RANGE.max + 1 })).rejects.toThrow("range (metres around it that see it): a whole number from 16 to 165");
    await expect(g.ten.effect({ name: "st_ie_fireworks_red", planet: "corellia", x: 0, z: 0 })).rejects.toThrow("corellia has no game server running now (running: naboo, tatooine): nothing was played");
    await expect(g.ten.effect({ name: "st_ie_fireworks_red", planet: "naboo", x: 0, z: 0, player: "kira" })).rejects.toThrow(/at a player or at a place/);
    await expect(g.ten.effect({ name: "st_ie_fireworks_red", player: "owner" })).rejects.toThrow(/kept from every change/);
    expect(g.sent).toEqual([]);
  });
});

describe("what the bridge left (#540)", () => {
  it("reads it server-wide and says what to do", async () => {
    const g = modeGame({});
    const out = await g.ten.handback({});
    expect(out.processes).toEqual([
      { pid: "10", scene: "naboo", read: { motd: false, mode: false, scene: "naboo" } },
      { pid: "13", scene: "tatooine", read: { motd: true, mode: true, scene: "tatooine" } },
    ]);
    expect(out.text).toContain("Game server 10 (naboo):\nNo login message is set");
    expect(out.text).toContain("Game server 13 (tatooine):\nThe login message is set");
    expect(out.text).toContain("tatooine is in handback mode and holds no lease.");
    expect(out.text).toContain("then detaches the observer if the check is clean");
    expect(out.text).toContain("End handback mode stops queued cleans");
    expect(g.order).toEqual(["10 handback read", "13 handback read"]);
    expect(parseHandbackHere("motd=0 mode=1 scene=naboo")).toEqual({ motd: false, mode: true, scene: "naboo" });
    // bridge 10's first scripts said no mode: words this service no longer reads
    expect(parseHandbackHere("motd=0 scene=naboo")).toBeUndefined();
    await expect(g.ten.handback({ from: 25 })).rejects.toThrow("from: a page of one character's inventory; give player too");
  });

  it("reads the answers of handback mode and of a clean, in the final scripts' words (#566)", () => {
    // handback mode ends the lease on that game server: its answer says lease=0 (#566)
    expect(parseHandbackMode("mode=1 lease=0 queued=4 scene=tatooine")).toEqual({ mode: true, queued: 4, scene: "tatooine" });
    expect(parseHandbackMode("mode=0 scene=tatooine")).toEqual({ mode: false, scene: "tatooine" });
    // the earlier words, which left the lease in place, are not read any more
    expect(parseHandbackMode("mode=1 queued=4 scene=tatooine")).toBeUndefined();
    expect(parseHandbackMode("mode=1 scene=tatooine")).toBeUndefined();
    expect(parseHandbackMode("motd=0 mode=0 scene=tatooine")).toBeUndefined();
    expect(handbackModeLine("13", parseHandbackMode("mode=1 lease=0 queued=4 scene=tatooine"))).toBe("tatooine: in handback mode, which ended the lease there (lease=0); the clean of 4 character(s) there queued, and every login or arrival after is cleaned");
    // resume only ends handback mode: the answer says nothing came back
    expect(handbackModeLine("13", parseHandbackMode("mode=0 scene=tatooine"))).toBe(
      "tatooine: out of handback mode; the cleans still queued there stop. Nothing was leased or attached again: observers come back at each character's next login, and the lease when a person switches the game master on",
    );
    expect(handbackModeLine("13", undefined, "action: read, clean or resume")).toBe("game server 13: refused: action: read, clean or resume");
    expect(handbackModeLine("13", undefined)).toBe("game server 13: answered in words this service does not read");
    // a clean that ended: ok only with nothing left and the observer off
    const clean = parseHandbackClean("handback Tester cleaned: items=1 looked=37 checked=37 kept=none left=none observer=detached");
    expect(clean).toEqual({ how: "cleaned", player: "Tester", items: 1, looked: 37, checked: 37, kept: [], left: [], more: 0, observer: "detached", ok: true });
    expect(handbackCleanLines(clean!)).toEqual([
      "Tester: the bridge's scripts and objvars taken off 1 of the 37 objects of the inventory and datapad, and 37 checked after.",
      "Clean: nothing of the bridge is left on this character, and its observer is off. Until their next login no observer answers a read of them, so this is what the game master says of them.",
    ]);
    const left = parseHandbackClean("handback Tester cleaned: items=3 looked=37 checked=37 kept=invulnerable left=987(scripts=gm.gm_prop objvars=gm.prop) (+2 more) observer=stays");
    expect(left).toEqual({ how: "cleaned", player: "Tester", items: 3, looked: 37, checked: 37, kept: ["invulnerable"], left: [{ oid: "987", scripts: ["gm.gm_prop"], objvars: ["gm.prop"] }], more: 2, observer: "stays", ok: false });
    expect(handbackCleanLines(left!)).toEqual([
      "Tester: the bridge's scripts and objvars taken off 3 of the 37 objects of the inventory and datapad, and 37 checked after; kept: invulnerable (the game's own GM command sets it too).",
      "  still there: object 987: scripts gm.gm_prop; objvars gm.prop",
      "  and 2 more object(s) that did not fit the answer",
      "NOT clean: something is still there, and the observer stays on the character. On the Setup page, clean them again while they are online. Handback mode also cleans characters when they log in or arrive.",
    ]);
    // nothing left, but the observer could not be taken off
    expect(parseHandbackClean("handback Tester cleaned: items=0 looked=5 checked=5 kept=none left=none observer=stays")?.how === "cleaned" && handbackCleanLines(parseHandbackClean("handback Tester cleaned: items=0 looked=5 checked=5 kept=none left=none observer=stays")!).at(-1)).toMatch(/^NOT clean: nothing is left, but the observer stays on the character\./);
    const stopped = parseHandbackClean("handback Tester stopped: the player is no longer connected and in the world here, after 12 objects cleaned; the observer stays");
    expect(stopped).toEqual({ how: "stopped", player: "Tester", why: "the player is no longer connected and in the world here, after 12 objects cleaned; the observer stays" });
    expect(handbackCleanLines(stopped!)[0]).toMatch(/^The clean of Tester stopped: the player is no longer connected/);
    expect(parseHandbackClean("handback Tester stopped: a newer clean of this character took over after 3 objects cleaned; the newer one answers")).toMatchObject({ how: "stopped" });
    // a step's error is caught in the game and ends the job in one answer: the observer stays
    const failed = parseHandbackClean("handback Tester failed: java.lang.NullPointerException: no inventory, after 4 objects cleaned; the observer stays");
    expect(failed).toEqual({ how: "failed", player: "Tester", why: "java.lang.NullPointerException: no inventory, after 4 objects cleaned; the observer stays" });
    expect(handbackCleanLines(failed!)).toEqual([
      "The clean of Tester FAILED in the game: java.lang.NullPointerException: no inventory, after 4 objects cleaned; the observer stays. The observer stays, so their next login on a game server in handback mode cleans them; or clean them again while they are online.",
    ]);
    // words this service does not read
    expect(parseHandbackClean("handback Tester: scripts=none objvars=none items=none from=0 looked=1 more=0")).toBeUndefined();
    expect(parseHandbackClean("handback Tester cleaned: items=1 looked=37 checked=37 kept=none left=junk observer=stays")).toBeUndefined();
    // the event a job of handback mode writes
    const ev = parseEventLine(JSON.stringify({ ts: "t", type: "handback", id: "-", player: "Tester", oid: "8100", how: "login", ok: true, detail: "handback Tester cleaned: items=0 looked=3 checked=3 kept=none left=none observer=detached" }));
    expect(ev).toMatchObject({ type: "handback", id: "-", player: "Tester", oid: "8100", how: "login", ok: true });
  });

  it("the agents' tool only reads; the operator's acts refuse what the game would refuse, before sending (#566)", async () => {
    const g = effectGame();
    await expect(g.ten.handback({ action: "clean" })).rejects.toThrow("action: read. A clean, and handback mode, are the operator's, on the Setup page");
    await expect(g.ten.handbackAct({ action: "read" })).rejects.toThrow("action: clean or resume (a read is handback without action)");
    await expect(g.ten.handbackAct({ action: "clean", player: "kira", from: 2 })).rejects.toThrow("from: not with action=clean (a clean starts at the first object and keeps its own place)");
    await expect(g.ten.handbackAct({ action: "resume", player: "kira" })).rejects.toThrow("resume has no player: it ends handback mode on every game server");
    await expect(g.ten.handbackAct({ action: "clean", player: "owner" })).rejects.toThrow("owner is kept from every change");
    // without each game server's own call, handback mode cannot be set
    await expect(g.ten.handbackAct({ action: "clean" })).rejects.toThrow("this server cannot send a call to each game server, so handback mode cannot be set");
    expect(g.sent).toEqual([]);
  });

  /** A cluster of two game servers answering handback mode as gm_bridge does, and the service's switch-off and lease marks. */
  function modeGame(queued: Record<string, number>, withOff = true, failure?: "list" | "read") {
    const order: string[] = [];
    const marks: string[] = [];
    let clock = Date.parse("2026-12-19T10:00:00.000Z");
    const ten = createBridgeTen({
      bridge: async () => ({ ok: true, id: "x", text: "motd=0 mode=1 scene=tatooine" }),
      waitResult: async () => undefined,
      resultWaitMs: 2000,
      need: async () => undefined,
      guardProtected: () => undefined,
      record: (e) => e,
      iso: () => new Date(clock).toISOString(),
      now: () => clock,
      readTable: async () => TABLE,
      processes: async () => {
        if (failure === "list") throw new Error("enumeration timed out");
        return [{ pid: "10", scene: "naboo" }, { pid: "13", scene: "tatooine" }];
      },
      knownProcesses: async () => [{ pid: "10", scene: "naboo" }],
      bridgeOn: async (pid, _method, params) => {
        order.push(`${pid} handback ${params.action}`);
        const scene = pid === "10" ? "naboo" : "tatooine";
        if (params.action === "read") {
          if (failure === "read" && pid === "13") throw new Error("timed out");
          return { ok: true, id: `h${pid}`, text: `motd=${pid === "10" ? 0 : 1} mode=${pid === "10" ? 0 : 1} scene=${scene}` };
        }
        return { ok: true, id: `h${pid}`, text: params.action === "clean" ? `mode=1 lease=0 queued=${queued[pid] ?? 0} scene=${scene}` : `mode=0 scene=${scene}` };
      },
      ...(withOff
        ? {
            switchOff: async (why: string) => {
              order.push(`switch off: ${why}`);
              return ["switched the game master off in the game"];
            },
          }
        : {}),
      setHandback: (pid, on) => void marks.push(`${pid} ${on ? "on" : "off"}`),
    });
    const ev = (o: Record<string, unknown>) => ten.heard(parseEventLine(JSON.stringify({ ts: new Date(clock).toISOString(), type: "handback", oid: "8100", ...o })) as AgentEvent);
    return { ten, order, marks, ev, advance: (ms: number) => void (clock += ms) };
  }

  it("names an unreachable process and still reports the reachable one", async () => {
    const g = modeGame({}, true, "read");
    const out = await g.ten.handback({});
    expect(out.text).toContain("Game server 10 (naboo):\nNo login message is set");
    expect(out.text).toContain("Game server 13 (tatooine):\nCould not read handback: the game server did not answer.");
    expect(g.order).toEqual(["10 handback read", "13 handback read"]);
  });

  it("falls back to the last processes known to the lease when enumeration fails", async () => {
    const g = modeGame({}, true, "list");
    const out = await g.ten.handback({});
    expect(out.text).toContain("Could not list the game servers. Reading the last processes known to the lease.");
    expect(out.text).toContain("Game server 10 (naboo):");
    expect(g.order).toEqual(["10 handback read"]);
  });

  it("handback mode switches the game master off first, marks each game server's lease, and resume brings nothing back (#566)", async () => {
    const g = modeGame({ "10": 0, "13": 3 });
    const on = await g.ten.handbackAct({ action: "clean" });
    // the switch-off comes before any game server is put in handback mode
    expect(g.order).toEqual(["switch off: handback mode: the bridge's scripts are being cleaned off the characters", "10 handback clean", "13 handback clean"]);
    expect(g.marks).toEqual(["10 on", "13 on"]);
    expect(on.ok).toBe(true);
    expect(on.text).toContain("the game master is switched off in the game first (no lease is renewed, and what it placed in the world is given back), and handback mode ends the lease on each game server that took it.");
    expect(on.text).toContain("switched the game master off in the game");
    expect(on.text).toContain("(3 queued)");
    // resume only ends handback mode: it re-leases and re-attaches nothing, and says when each comes back
    const off = await g.ten.handbackAct({ action: "resume" });
    expect(g.order.slice(3)).toEqual(["10 handback resume", "13 handback resume"]);
    expect(g.marks.slice(2)).toEqual(["10 off", "13 off"]);
    expect(off.text.split("\n")[0]).toBe("Handback mode ended on each game server that took it. Nothing is leased or attached again by this: observers come back at each character's next login, and the lease when a person switches the game master on (the Setup page).");
    // a server that cannot switch the game master off is refused handback mode, before any game server is asked
    const none = modeGame({}, false);
    await expect(none.ten.handbackAct({ action: "clean" })).rejects.toThrow("this server cannot switch the game master off in the game, so handback mode cannot be set");
    expect(none.order).toEqual([]);
  });

  it("counts each game server's handback events against what it queued, from the intake alone, and names what is unaccounted for after the wait (#566)", async () => {
    const g = modeGame({ "10": 0, "13": 4 });
    await g.ten.handbackAct({ action: "clean" });
    // one job each: a clean, a stop (the character moved), a failure; one has not ended; a login is counted apart
    g.ev({ id: "h13", player: "Kira", how: "planet", ok: true, detail: "handback Kira cleaned: items=1 looked=37 checked=37 kept=none left=none observer=detached" });
    g.ev({ id: "h13", player: "Tobin", how: "planet", ok: false, detail: "handback Tobin stopped: moved to another game server before the clean began; the observer stays" });
    g.ev({ id: "h13", player: "Testa", how: "planet", ok: false, detail: "handback Testa failed: java.lang.IllegalStateException: boom, after 2 objects cleaned; the observer stays" });
    g.ev({ id: "h13", player: "Vel", how: "login", ok: true, detail: "handback Vel cleaned: items=0 looked=3 checked=3 kept=none left=none observer=detached" });
    // an event of another clean is not counted here
    g.ev({ id: "other", player: "Mara", how: "planet", ok: true, detail: "handback Mara cleaned: items=0 looked=3 checked=3 kept=none left=none observer=detached" });
    const [tatooine] = g.ten.sweeps().filter((w) => w.pid === "13");
    expect(tatooine).toMatchObject({ id: "h13", queued: 4, cleaned: 1, stopped: 1, failed: 1, missing: 1, late: false, logins: 1, waitS: handbackWaitMs(4) / 1000 });
    expect(tatooine?.lines).toEqual([
      "tatooine (game server 13, handback h13): 3 of the 4 queued clean(s) ended: 1 clean, 0 not clean, 1 stopped, 1 failed; and 1 login(s) or arrival(s) cleaned since.",
      "  Tobin: stopped: moved to another game server before the clean began; the observer stays",
      "  Testa: failed: java.lang.IllegalStateException: boom, after 2 objects cleaned; the observer stays",
      `  1 still running; what has not ended by ${handbackWaitMs(4) / 1000} s after 2026-12-19T10:00:00.000Z is named here as unaccounted for.`,
    ]);
    // after the stated wait, what has not ended is named as unaccounted for
    g.advance(handbackWaitMs(4));
    const late = g.ten.sweeps().find((w) => w.pid === "13");
    expect(late).toMatchObject({ missing: 1, late: true });
    expect(late?.lines.at(-1)).toBe(`  UNACCOUNTED FOR: 1 queued clean(s) gave no handback event within ${handbackWaitMs(4) / 1000} s of 2026-12-19T10:00:00.000Z. The game does not say whose; read each character online on tatooine (handback player=<name>) to see what is left.`);
    // the server-wide read says it too
    const read = (await g.ten.handback({})).text;
    expect(read).toContain("\nHandback mode's cleans:\nnaboo (game server 10, handback h10): 0 of the 0 queued clean(s) ended");
    expect(read).toContain("\ntatooine (game server 13, handback h13): 3 of the 4 queued clean(s) ended");
    expect(read).toContain("UNACCOUNTED FOR: 1 queued clean(s)");
    // a game server that queued nothing has nothing missing
    expect(g.ten.sweeps().find((w) => w.pid === "10")).toMatchObject({ queued: 0, missing: 0 });
    expect(handbackWaitMs(0)).toBe(120_000);
    expect(sweepView({ id: "a", pid: "1", scene: "", queued: 0, at: "2026-12-19T10:00:00.000Z", waitMs: 1, ends: new Map(), logins: new Map() }, 0).lines[0]).toBe("game server 1 (game server 1, handback a): 0 of the 0 queued clean(s) ended: 0 clean, 0 not clean, 0 stopped, 0 failed.");
  });

  it("reads one character a page at a time, and names the next page", async () => {
    const g = effectGame();
    const first = await g.ten.handback({ player: "Kira" });
    expect(first.player).toEqual({ player: "Kira", scripts: ["gm.gm_bridge_observer"], objvars: [], items: [{ oid: "8001", scripts: ["gm.gm_story_relic"], objvars: ["gm.story"] }], from: 0, looked: 25, more: true });
    expect(first.text.split("\n")).toEqual([
      "Kira: the bridge's scripts gm.gm_bridge_observer are attached; none of the bridge's objvars is set",
      "  object 8001: scripts gm.gm_story_relic; objvars gm.story",
      "  more: the inventory and datapad hold more objects; the next page is handback player=kira from=25",
      "On the Setup page, clean this character while they are online. The game cleans their inventory and datapad in steps, checks them again, then detaches the observer if the check is clean.",
    ]);
    const next = await g.ten.handback({ player: "kira", from: 25 });
    expect(g.sent[1]).toEqual({ method: "handback", params: { player: "kira", from: 25 } });
    expect(next.player?.more).toBe(false);
    const clean = parseHandbackPlayer("handback Kira: scripts=none objvars=none items=none from=0 looked=12 more=0");
    expect(clean && handbackPlayerLines(clean)).toEqual(["Kira: none of the bridge's scripts is attached; none of the bridge's objvars is set", "  objects 1 to 12 of the inventory and datapad: none carries the bridge's scripts or objvars", "Nothing of the bridge is left on this character."]);
    // a page that is not the whole read never says nothing is left: a later page, or a first page with more after it
    const later = parseHandbackPlayer("handback Kira: scripts=none objvars=none items=none from=25 looked=12 more=0");
    expect(later && handbackPlayerLines(later).at(-1)).toBe("Nothing of the bridge is on this character, nor on objects 26 to 37 of their inventory and datapad (this page). The objects before this page were not read by this call: read every page before saying nothing is left.");
    const firstOfMany = parseHandbackPlayer("handback Kira: scripts=none objvars=none items=none from=0 looked=25 more=1");
    expect(firstOfMany && handbackPlayerLines(firstOfMany).at(-1)).toBe("Nothing of the bridge is on this character, nor on objects 1 to 25 of their inventory and datapad (this page). The next page is not read yet: read every page before saying nothing is left.");
    for (const page of [later, firstOfMany]) expect(page && handbackPlayerLines(page).join("\n")).not.toContain("Nothing of the bridge is left");
  });
});
