/**
 * A reward with a choice (#402): when a chronicle with `choose` completes, the player picks one reward in the game's
 * list window (the bridge's `ask`, kind=list), and this server pays the one they picked, once, through `grant`.
 *
 * The game's own reward-choice window cannot be used: it opens only for a ground quest of the game's quest tables,
 * which the client must have too. The list window is the one a story's choice and the `ask` tool already open.
 *
 * What is kept, all in the store: the chronicle's record (`chronicle:<oid>`, its `choice`), which says where the choice
 * stands, and one row for each choice that is due and not settled (`reward-choice:<oid>`, its player), so that a login
 * finds them without reading every quest ever written. Each row is written and deleted on its own, never as part of a
 * list. Every move of a choice is one of reward-choice-state.ts, written in one store step that fails when the record
 * changed since it was read (`kvSwap`): two answers, a reopen and an answer, a sweep and an answer can overlap (the
 * event intake is not waited for), and only one of them moves the choice from where it stood.
 *
 * The window opens when the quest completes, unless a window of this server is up for the player then (an agent's
 * question, a story's offer, choice or message, or another reward's window): never two of ours at once. Opening is one
 * at a time for each character (the check that nothing is up and the mark that this one is open are one step, so two
 * quests completed at once cannot both pass the check), and stops at the first that opens. One held back so opens as
 * soon as that window ends (answered, closed, or its time over: `freed`), and at the next login as the last resort,
 * where too only one opens: the next when that one is answered or closed.
 *
 * The window itself lives only in the game's memory: it is gone at a logout or a restart of the game, and is opened
 * again at the player's next login, or when they speak near one of the game master's characters after closing it.
 * Nothing is ever chosen for the player. A choice not made in REWARD_CHOICE_DAYS lapses: nothing is paid, its promise
 * stops counting, and a window of it still up is closed in the game.
 *
 * The game also closes the window by itself, writing nothing (bridge 10, windows.ts): at its time (REWARD_WINDOW_S), at
 * the end of the lease it was opened under, at a planet change and at a handback clean. Every opening of a choice's
 * window has an id of its own (`rc-<oid>-<n>`, kept as the choice's `opening`, with its end, its lease token, its
 * process and the player's session): an answer or a close counts only for the opening that is current, and one for an
 * earlier opening is ignored and logged once. The chronicle stays the key of the payout (the claim pays once).
 *
 * Every opening and closing of a character's reward windows, with its bridge call, is one at a time for that character
 * (`oneAtATime`): a replacement is never sent while a close is on its way, and a close never reaches the replacement. A
 * choice marked open whose window is gone (its time, its lease) waits again (`unoffer`) once the close is certain (the
 * game confirmed it, or the game closed it by itself); one whose close the game did not confirm stays open (it may be up)
 * and is closed again by the clock. A login of the player is one transition (gm.ts): `loginBegin` holds every opening of
 * theirs and retires the openings of their previous session, the story runner restages its windows, and `loginEnd`
 * offers one reward once. Never stuck open, and never two windows of ours at once.
 */
import type { AgentEvent } from "./bridge.js";
import type { Store } from "../../packages/core/store.js";
import type { GiftFrom, Giver } from "../../packages/core/gifts.js";
import { isPending, isSettled, nextState, type ChoiceMove, type ChoiceState } from "./reward-choice-state.js";
import { CLAIM_STALE_MS, type Attempt, type Made, type Outcome, type Ticket } from "./earned.js";
import { WindowNotOpened } from "./parse.js";
import { WINDOW_END_WORDS, WINDOW_SECONDS_MAX, windowGone, type EpochOf, type Sessions, type WindowEnd, type WindowMark } from "./windows.js";

/** One reward of a chronicle's `choose`: the line the player picks in the window, and what it pays. */
export interface ChronicleChoice {
  label: string;
  kind: string;
  name?: string;
  count?: number;
  /** loot (#392): the level its table is rolled at; left out, the character's level when it is paid. */
  level?: number;
}

/** Where a chronicle's reward with a choice stands. */
export interface RewardChoice {
  /** The promised gift that holds the most valuable option against the budgets until it is settled. */
  promise?: number;
  /**
   * Unset: the quest is not complete. waiting: complete, and the window is not up (the player was offline, another
   * window of theirs was up, the game did not open it, a grant failed). open: opened at `at`. closed: the player closed
   * it without a pick. paying: picked at `claimed`, the grant on its way. answered: the pick was paid (or sent).
   * lapsed: never picked in time; nothing was paid. The moves between them: reward-choice-state.ts.
   */
  state?: ChoiceState;
  /** When the quest completed. */
  since?: string;
  /** When the window was last opened, and how many times it was. */
  at?: string;
  shown?: number;
  /** The clock's one retry of a confirmed failed opening, due at this time or already used. */
  clockRetry?: number | "used";
  /** The id of the opening that is current (`rc-<oid>-<n>`): an answer or a close counts only for it. */
  opening?: string;
  /** When the game closes that window (its time), the lease token it was opened under, its process and the player's session (windows.ts). */
  ends?: string;
  lease?: string;
  pid?: string;
  session?: string;
  /** A close of its window that the game did not confirm: it may still be up, so it stays open and is closed again by the clock. */
  closing?: { at: string; how: WindowEnd };
  /** The option picked (from 0), and when the pick was claimed. */
  picked?: number;
  claimed?: string;
  /**
   * The pick's try (#392): its request id and the service process that claimed it, marked sent in one store step just
   * before the grant goes. Never marked: it sent nothing, and is let go once stale. Marked: never sent again; its result
   * is read, and a result never read keeps it paying until a person records what it gave.
   */
  attempt?: Attempt;
}

/** What the choice reads of a chronicle's record (gm.ts keeps the whole of it under chronicle:<oid>). */
export interface ChoiceRecord {
  player: string;
  story?: string;
  arc?: string;
  /** The arc whose budget it counts against when it does not count for it (#500: an offered story's quest). */
  paysFor?: string;
  asker?: Giver;
  spec: { title: string; choose?: ChronicleChoice[] };
  choice?: RewardChoice;
}

/** The id of an opening of a reward choice's window: `rc-<oid>-<n>`, n the count of its openings (base 36). */
export const REWARD_CHOICE_ID = /^rc-(\d{1,30})(?:-([0-9a-z]{1,8}))?$/;
export const rewardChoiceId = (oid: string, n: number) => `rc-${oid}-${n.toString(36)}`;
/** One row for each choice that is due and not settled: its value is the player, in lower case. */
export const REWARD_CHOICE_ROW = "reward-choice:";
/** How long a choice may wait for the player's pick. */
export const REWARD_CHOICE_DAYS = 14;
/** How long the window stays open in the game: the longest the game allows. It opens again later while no pick is made. */
export const REWARD_WINDOW_S = WINDOW_SECONDS_MAX;
/** The window is not opened again sooner than this after it was opened (a story's choice keeps the same gap). */
export const REWARD_CHOICE_GAP_MS = 60_000;

function clockDue(c: RewardChoice | undefined, now: number): boolean {
  return c?.state === "waiting" && (!c.shown || (typeof c.clockRetry === "number" && c.clockRetry <= now));
}
/** The origin of a choice's pick in the grant (#392): one per chronicle, so a late answer settles this pick and no other reward. */
export const choiceOrigin = (oid: string) => `chronicle:${oid}:choice`;
const DAY_MS = 86_400_000;
const TITLE_MAX = 60;
/** How many times a move is tried when the record keeps changing under it. */
const SWAP_TRIES = 8;

/** The sentence the window asks, written by this server. */
export const choiceQuestion = (title: string) => `"${title}" is complete. Choose one reward:`;

/**
 * The quest completed (#392): its choice made due inside the completion's own store step, with its row, so that a stop
 * after the completion is written never leaves a choice nobody finds. Returns the record as it is to be written.
 */
export async function choiceDueIn(tx: Store, oid: string, record: ChoiceRecord, now: string): Promise<ChoiceRecord> {
  if (!record.spec.choose?.length || record.choice?.state) return record;
  const state = nextState(undefined, "due");
  if (!state) return record;
  await tx.kvSet(`${REWARD_CHOICE_ROW}${oid}`, record.player.toLowerCase());
  return { ...record, choice: { ...(record.choice ?? {}), state, since: now, shown: 0 } };
}

export interface RewardChoiceDeps {
  store: () => Promise<Store>;
  iso: () => string;
  /**
   * Open a list window for a player that closes at `endsMs` and wait for the game's word that it is open; answers when it
   * closes, the lease token it was opened under and its process; throws when it is not open (verbs.sendAsk).
   */
  ask: (player: string, id: string, title: string, text: string, choices: string[], endsMs: number, signal?: AbortSignal) => Promise<WindowMark>;
  /** Close every window of an opening in the game (`ask action=close`, verbs.closeAsk): whether the game confirmed it. Never throws. Unset: nothing is closed. */
  close?: (player: string, id: string) => Promise<{ certain: boolean }>;
  /** The lease token now, of a process or of the galaxy (lease.ts `epoch`): a window opened under another one is closed in the game. Unset: no lease is kept. */
  leaseEpoch?: EpochOf;
  /** Each player's session (windows.ts): a login retires the openings of an earlier one. Unset: a login retires every opening. */
  sessions?: Sessions;
  /** Whether another window of this server is up for the player (an agent's question, a story's choice or message): a list window opened now would cover it, and its answer would be lost. */
  busy?: (player: string, why: Why) => Promise<boolean>;
  /**
   * Pay one reward through `grant` as the service, with where it comes from (`chronicle:<oid>:choice`, #392), sent as the
   * ticket's request only once its sent mark is won, and held to what its promise reserved: what the game said, typed,
   * and what it gave. Settles nothing in the store. Never throws.
   */
  pay: (player: string, reward: { kind: string; name?: string; count?: number; level?: number }, from: GiftFrom, owed: { origin: string; promise?: number; reserved?: number; ticket: Ticket }, signal?: AbortSignal) => Promise<Outcome>;
  /** What the game answered to the pick's try that was sent, by its request id, sending nothing; undefined when no answer came. Never throws. */
  reconcile?: (player: string, attempt: Attempt, signal?: AbortSignal) => Promise<Outcome | undefined>;
  /** A fresh request id, and this service process (#392). Unset: a test's. */
  newId?: () => string;
  me?: string;
  /** A line in the story's log, when the chronicle is a story's. */
  log: (story: string | undefined, text: string) => Promise<void>;
  /** A line in the journal: a window was opened. */
  journal: (player: string, id: string, detail: string) => void;
}

type Opened = "opened" | "busy" | "not";
/**
 * Why a window is opened: due (the quest completed), login (the player's login was handled: the game closed every
 * window of an earlier session), spoke (they spoke near one of this server's characters after closing it), freed (a
 * window of this server that held it back ended), clock (the player is in the world and the window was never attempted
 * or is ready for its one retry after a refusal).
 */
export type Why = "due" | "login" | "spoke" | "freed" | "clock";

export function createRewardChoices(d: RewardChoiceDeps) {
  const key = (oid: string) => `chronicle:${oid}`;
  /**
   * The window lock of each character: every opening and closing of their reward windows, with its bridge call, runs
   * one at a time, in order (by player in lower case). A replacement is never sent while a close is on its way.
   */
  const lane = new Map<string, Promise<unknown>>();
  function oneAtATime<T>(player: string, work: () => Promise<T>): Promise<T> {
    const who = player.toLowerCase();
    const turn = (lane.get(who) ?? Promise.resolve()).then(work);
    const done = turn.catch(() => undefined);
    lane.set(who, done);
    void done.then(() => {
      if (lane.get(who) === done) lane.delete(who);
    });
    return turn;
  }
  /** The players whose login is being handled (gm.ts): nothing of theirs opens until `loginEnd`, which offers once. */
  const holds = new Map<string, number>();
  const held = (player: string): boolean => (holds.get(player.toLowerCase()) ?? 0) > 0;
  const row = (oid: string) => `${REWARD_CHOICE_ROW}${oid}`;
  const parse = (raw: string | undefined): ChoiceRecord | undefined => {
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as ChoiceRecord;
    } catch {
      return undefined;
    }
  };
  const load = async (oid: string): Promise<ChoiceRecord | undefined> => parse(await (await d.store()).kvGet(key(oid)));

  /**
   * Move a choice by one move of the table, in one store step: the record is written only if it is still what was
   * read, and read again when it is not. `fit` may refuse the move from what it reads (undefined) or add to the choice
   * (a field set to undefined is taken away). Returns the record and the choice as written; undefined when the move is
   * not allowed from where the choice stands. The rest of the record is never overwritten.
   */
  async function step(oid: string, move: ChoiceMove, fit?: (was: RewardChoice, record: ChoiceRecord) => Partial<RewardChoice> | undefined, inside?: Store): Promise<{ record: ChoiceRecord; choice: RewardChoice } | undefined> {
    const store = inside ?? (await d.store());
    for (let i = 0; i < SWAP_TRIES; i++) {
      const raw = await store.kvGet(key(oid));
      const record = parse(raw);
      if (!raw || !record?.spec.choose?.length) return undefined;
      const was = record.choice ?? {};
      const to = nextState(was.state, move);
      if (!to) return undefined;
      const more = fit ? fit(was, record) : {};
      if (!more) return undefined;
      const choice: RewardChoice = { ...was, ...more, state: to };
      const next: ChoiceRecord = { ...record, choice };
      if (await store.kvSwap(key(oid), raw, JSON.stringify(next))) return { record: next, choice };
    }
    throw new Error(`the record of chronicle ${oid} kept changing while its choice was moved (${move})`);
  }

  /** Let the promise go and forget the row: the choice is settled. Each step may be done again. */
  async function letGo(oid: string, choice: RewardChoice): Promise<void> {
    const store = await d.store();
    if (choice.promise !== undefined) await store.settleGift(choice.promise, "dropped", d.iso());
    await store.kvDelete(row(oid));
  }

  const says = (e: unknown) => (e instanceof Error ? e.message : String(e));

  /** The windows an answer came for that are not the current opening of a choice, or whose choice is settled: each is logged once. */
  const warnedLate = new Set<string>();
  function lateAnswer(id: string, why: string): void {
    if (warnedLate.has(id)) return;
    warnedLate.add(id);
    if (warnedLate.size > 500) warnedLate.delete(warnedLate.values().next().value as string);
    console.warn(`[swg-gamemaster] an answer came for the reward window ${id}, ${why}; it pays nothing and changes nothing`);
  }

  /** What is kept of a choice's window: its end, its lease token and its process (windows.ts). */
  const markOf = (c: RewardChoice): WindowMark => ({ ...(c.ends ? { ends: c.ends } : {}), ...(c.lease ? { lease: c.lease } : {}), ...(c.pid !== undefined ? { pid: c.pid } : {}) });

  /** Whether the window of a choice may be up in the game: marked open, and not closed by the game by itself since (windows.ts). */
  function up(c: RewardChoice | undefined): boolean {
    return c?.state === "open" && !windowGone(markOf(c), Date.parse(d.iso()), d.leaseEpoch);
  }

  /** Open the window, or open it again: one at a time for the character. Never throws: one that cannot be opened waits. */
  async function offer(oid: string, why: Why, signal?: AbortSignal): Promise<Opened> {
    const first = await load(oid);
    if (!first) return "not";
    // their login is being handled: one reward is offered once it is done (loginEnd)
    if (held(first.player)) return "busy";
    return oneAtATime(first.player, () => offerNow(oid, why, signal));
  }

  /** In the character's window lock: the check that nothing of ours is up, the mark of a new opening, the send, and what the game answered. */
  async function offerNow(oid: string, why: Why, signal?: AbortSignal): Promise<Opened> {
    const record = await load(oid);
    const choose = record?.spec.choose;
    if (!record || !choose?.length || !isPending(record.choice?.state) || record.choice?.state === "paying") return "not";
    // this one's window is up already: it is the one window of ours
    if (up(record.choice)) return "busy";
    // another window of ours is up: this one would cover it. It waits until that one ends (freed), or the next login.
    if (d.busy && (await d.busy(record.player, why))) return "busy";
    // another reward's window of theirs is up
    if (await openElsewhere(record.player, oid)) return "busy";
    const at = d.iso();
    const n = (record.choice?.shown ?? 0) + 1;
    const opening = rewardChoiceId(oid, n);
    const session = d.sessions?.of(record.player);
    // marked open before it is sent: its answer cannot arrive before the record says so (its end and lease follow the send)
    // only from where it was read: of two services that offer it at once, one opens it and the other sends nothing
    const moved = await step(oid, "offer", (was) => {
      if ((was.shown ?? 0) !== n - 1 || was.state !== record.choice?.state) return undefined;
      if (why === "clock" && !clockDue(was, Date.parse(at))) return undefined;
      const clockRetry = was.clockRetry === "used" || (why === "clock" && typeof was.clockRetry === "number") ? "used" : undefined;
      return { at, shown: n, opening, session, clockRetry, ends: undefined, lease: undefined, pid: undefined, closing: undefined };
    });
    if (!moved) return "not";
    try {
      const mark = await d.ask(record.player, opening, record.spec.title.slice(0, TITLE_MAX), choiceQuestion(record.spec.title), choose.map((c) => c.label), Date.parse(at) + REWARD_WINDOW_S * 1000, signal);
      // when the game closes this window, under which lease and on which process: kept while it is still this opening
      await step(oid, "offer", (was) => (was.opening === opening && was.state === "open" ? markOf(mark) : undefined));
    } catch (e) {
      // Only a confirmed refusal schedules another opening. Moving back to waiting and scheduling are one step.
      const next = await step(oid, "unoffer", (was) => {
        if (was.opening !== opening) return undefined;
        return e instanceof WindowNotOpened && was.clockRetry !== "used" ? { clockRetry: Date.parse(d.iso()) + REWARD_CHOICE_GAP_MS } : {};
      });
      const retry = typeof next?.choice.clockRetry === "number" ? " The clock can try once after a minute." : "";
      await d.log(record.story, `"${record.spec.title}": the window to choose its reward could not be opened (${says(e)}).${retry} ${record.player} can see it on their next login, when speaking near one of this server's characters, or when another window of ours ends.`);
      return "not";
    }
    d.journal(record.player, opening, `asked ${record.player} to choose the reward of "${record.spec.title}": ${choose.map((c) => c.label).join(" | ")}`);
    return "opened";
  }

  /** Whether another reward's window is up for this player now. */
  async function openElsewhere(player: string, oid: string): Promise<boolean> {
    for (const other of await rows(player.toLowerCase())) {
      if (other !== oid && up((await load(other))?.choice)) return true;
    }
    return false;
  }

  /**
   * Close the current opening of a choice (in the character's window lock) and let it wait again: `how` is why it ended.
   * The close is certain when the game confirmed it, or when the game closed the window by itself (its time, the lease
   * of its known process, a login, a clean); otherwise the choice stays open, marked closing, and the clock tries again.
   * Answers whether it now waits.
   */
  async function retire(oid: string, c: RewardChoice, player: string, how: WindowEnd): Promise<boolean> {
    const id = c.opening;
    const shut = id ? await d.close?.(player, id) : undefined;
    const byGame = how === "time" || how === "login" || how === "clean" || (how === "lease" && c.pid !== undefined);
    if (shut && !shut.certain && !byGame) {
      await step(oid, "offer", (was) => (was.opening === id && was.state === "open" && !was.closing ? { closing: { at: d.iso(), how } } : undefined));
      return false;
    }
    return !!(await step(oid, "unoffer", (was) => (was.opening === id ? { closing: undefined } : undefined)));
  }

  /**
   * A choice marked open whose window the game closed by itself (its time, its lease), or whose close is not confirmed
   * yet, waits again once the close is certain. Its story's log says so once. In the character's window lock. Answers
   * whether it moved.
   */
  async function lapseNow(oid: string): Promise<boolean> {
    const record = await load(oid);
    const c = record?.choice;
    if (!record || c?.state !== "open") return false;
    const gone = windowGone(markOf(c), Date.parse(d.iso()), d.leaseEpoch) ?? c.closing?.how;
    if (!gone) return false;
    if (!(await retire(oid, c, record.player, gone))) return false;
    await d.log(record.story, `"${record.spec.title}": the window to choose its reward ended without a pick (${WINDOW_END_WORDS[gone]}). It opens again at ${record.player}'s next login, when they speak near one of this server's characters, or when another window of ours ends`);
    return true;
  }

  /** The choices due and not settled, from their rows: a player's (in lower case), or everyone's. */
  async function rows(player?: string): Promise<string[]> {
    const all = await (await d.store()).kvPrefix(REWARD_CHOICE_ROW);
    return all.filter((r) => player === undefined || r.v === player).map((r) => r.k.slice(REWARD_CHOICE_ROW.length));
  }

  /** Open again a window this player has not answered: the first that opens, and no more (see `reopen`). */
  async function reopenNow(player: string, why: Why, signal?: AbortSignal): Promise<number> {
    let n = 0;
    try {
      const now = Date.parse(d.iso());
      for (const oid of await rows(player.toLowerCase())) {
        // a window the game closed by itself waits again, and may open now
        await oneAtATime(player, () => lapseNow(oid));
        const c = (await load(oid))?.choice;
        if (!c || !isPending(c.state) || c.state === "paying") continue;
        // its window is up: the one window of ours; the rest wait for it
        if (c.state === "open") break;
        if (why === "spoke" && c.at && now - Date.parse(c.at) < REWARD_CHOICE_GAP_MS) continue;
        if (why === "freed" && c.state !== "waiting") continue;
        if (why === "clock" && !clockDue(c, now)) continue;
        const opened = await offer(oid, why, signal);
        // one window at a time: the rest wait for it to be answered or closed (freed), or for the next login
        if (opened === "busy") break;
        if (opened === "opened") {
          n += 1;
          break;
        }
      }
    } catch (e) {
      console.error(`[swg-gamemaster] reward choices were not opened again: ${says(e)}`);
    }
    return n;
  }

  /** The picks this process is paying now, by chronicle. */
  const paying = new Set<string>();
  const me = d.me ?? "this";
  let seq = 0;
  const newId = d.newId ?? (() => `rc${Date.now().toString(36)}${(seq += 1).toString(36)}`);

  /** The ticket of a pick's try: its sent mark, won only while the choice still holds this try, unsent (#392). */
  function ticketOf(oid: string, id: string): Ticket & { marked: () => boolean } {
    let marked = false;
    return {
      id,
      marked: () => marked,
      async sent(what) {
        const at = d.iso();
        const moved = await step(oid, "mark", (was) => (was.attempt?.id === id && !was.attempt.sent ? { attempt: { ...was.attempt, sent: at, detail: what.detail, item: what.item, ...(what.loot ? { loot: what.loot } : {}) }, ...(what.promise !== undefined && was.promise === undefined ? { promise: what.promise } : {}) } : undefined));
        marked = moved !== undefined;
        return marked;
      },
    };
  }

  /**
   * The pick given (#392), in one store step: the choice answered, the promise that held the most valuable option let
   * go, the pick recorded as given at what the game made, and the choice's row forgotten. Undefined: the choice moved on.
   */
  async function paid(oid: string, record: ChoiceRecord, label: string, attempt: string, made: Made | undefined): Promise<{ record: ChoiceRecord; choice: RewardChoice } | undefined> {
    const store = await d.store();
    return store.atomically([key(oid)], async (tx) => {
      const done = await step(oid, "pay", (was) => (was.attempt?.id === attempt ? {} : undefined), tx);
      if (!done) return undefined;
      const at = d.iso();
      if (done.choice.promise !== undefined) await tx.settleGift(done.choice.promise, "dropped", at);
      const pick = record.spec.choose?.[done.choice.picked ?? -1];
      const item = done.choice.attempt?.item;
      if (pick && made && made.amount > 0) {
        const by = record.asker ?? { role: "service", client: "" };
        await tx.addGift({
          ts: at,
          role: by.role,
          client: by.client,
          ...(by.agent ? { agent: by.agent } : {}),
          ...(by.person !== undefined ? { person: by.person } : {}),
          ...(by.approval !== undefined ? { approval: by.approval } : {}),
          player: record.player,
          kind: item?.kind ?? pick.kind,
          ...((item?.name ?? pick.name) ? { name: item?.name ?? pick.name } : {}),
          amount: made.amount,
          value: made.value,
          source: "quest",
          ...(record.story ? { story: record.story } : {}),
          ...((record.arc ?? record.paysFor) ? { arc: record.arc ?? record.paysFor } : {}),
          ref: key(oid),
          state: "given",
          text: `${record.spec.title}: chose "${label}"${made.text ? `: ${made.text}` : ""}`,
        });
      }
      await tx.kvDelete(row(oid));
      return done;
    });
  }

  /**
   * Where a pick's try leaves the choice (#392). Only a confirmed "nothing was given" (refused before it was sent, a
   * full inventory, the game's no), or a try that was never marked sent, lets the claim go: the choice waits again with
   * its promise, for another pick. A pick held for a person (its loot can make more than was reserved, and the budgets
   * have no room) gave nothing either, and waits the same, said so. A pick sent whose result is not known stays paying:
   * it is never released for another pick, nor counted paid, until the game's answer is read (the sweep reads it) or a
   * person records what it gave. Given, or part of it: paid, in one step with its promise.
   */
  async function settle(oid: string, record: ChoiceRecord, label: string, attempt: string, out: Outcome, marked: boolean): Promise<void> {
    const delivery = out.delivery;
    const words = delivery.text.split("\n")[0] ?? "";
    if (delivery.status === "none" || delivery.status === "held" || (delivery.status === "uncertain" && !marked)) {
      const back = await step(oid, "release", (was) => (was.attempt?.id === attempt ? { at: d.iso(), attempt: undefined } : undefined));
      if (!back) return;
      const why = delivery.status === "held" ? `it waits: ${delivery.text}` : delivery.status === "uncertain" ? `NOT sent (${words})` : `NOT paid (${words})`;
      await d.log(record.story, `"${record.spec.title}": ${record.player} chose "${label}"; ${why}. The choice is open again: its window opens at their next login, or when they speak near one of this server's characters`);
      return;
    }
    if (delivery.status === "uncertain") {
      await d.log(record.story, `"${record.spec.title}": ${record.player} chose "${label}"; sent, result not seen yet${delivery.request ? ` (request ${delivery.request})` : ""}. It is not released for another pick, nor counted paid, until the game's answer is read or a person records what it gave`);
      return;
    }
    const settled = await paid(oid, record, label, attempt, out.made);
    if (!settled) return;
    const note = delivery.note ? ` (${delivery.note})` : "";
    await d.log(record.story, `"${record.spec.title}": ${record.player} chose "${label}"; ${delivery.status === "partly" ? `partly paid: ${delivery.made} of ${delivery.of}` : "paid"}${note}`);
  }

  return {
    /**
     * The quest completed: its choice is due. Written first (its row, and its state `waiting`), then the window is
     * opened. Never throws.
     */
    async due(oid: string, signal?: AbortSignal): Promise<string> {
      try {
        const record = await load(oid);
        if (!record?.spec.choose?.length) return "";
        // made due with the completion (choiceDueIn), and not offered yet: offered now
        if (record.choice?.state === "waiting" && !record.choice.shown) {
          // nothing to write
        } else if (record.choice?.state) return "";
        else {
          // the row first: a stop between the two leaves a row the sweep finishes (`due` again), never a choice nobody finds
          await (await d.store()).kvSet(row(oid), record.player.toLowerCase());
          if (!(await step(oid, "due", () => ({ since: d.iso(), shown: 0 })))) return "";
        }
        const opened = await offer(oid, "due", signal);
        return opened === "opened"
          ? "; the window to choose a reward was opened"
          : opened === "busy"
            ? "; the window to choose a reward waits: another window of this server is up for them, and it opens as soon as that one is answered, closed or its time is over (at their next login at the latest)"
            : "; the window to choose a reward was NOT opened: it opens at their next login";
      } catch (e) {
        console.error(`[swg-gamemaster] a reward choice was not set up: ${says(e)}`);
        return "";
      }
    },

    /**
     * An answer event: true when it was the window of a reward choice (and so nobody else's). Only the current opening's
     * answer counts: one for an earlier opening is ignored and logged once. Never throws.
     */
    async answered(ev: AgentEvent, signal?: AbortSignal): Promise<boolean> {
      const id = ev.id ?? "";
      const oid = REWARD_CHOICE_ID.exec(id)?.[1];
      if (!oid) return false;
      try {
        const record = await load(oid);
        const choose = record?.spec.choose;
        // settled already, or never due: a second answer, or one replayed, pays nothing
        if (!record || !choose?.length || !isPending(record.choice?.state)) {
          if (record?.choice?.state) lateAnswer(id, `whose choice is ${record.choice.state}`);
          return true;
        }
        // an earlier opening's page (replaced since): it is not the window the choice stands on now
        if (record.choice?.opening !== id) {
          lateAnswer(id, `which is not the current opening of chronicle ${oid}'s choice (${record.choice?.opening ?? "none"})`);
          return true;
        }
        // only the character the quest was for answers its window
        if (ev.player?.toLowerCase() !== record.player.toLowerCase()) {
          await d.log(record.story, `"${record.spec.title}": an answer to its reward's window came from ${ev.player ?? "nobody named"}, not ${record.player}; it was refused`);
          return true;
        }
        const index = ev.answer === "choice" && typeof ev.index === "number" ? ev.index : -1;
        const pick = choose[index];
        const current = (was: RewardChoice) => (was.opening === id ? {} : undefined);
        if (!pick) {
          if (await step(oid, "close", current)) await d.log(record.story, `"${record.spec.title}": the window to choose its reward was closed without a pick. It opens again when ${record.player} next logs in, or speaks near one of this server's characters`);
          return true;
        }
        // The claim: one store step that only one answer of the current opening wins. Every other answer pays nothing.
        // Its try is owned by this service process (#392), and marked sent before the grant goes.
        const attempt: Attempt = { id: newId(), by: me, at: d.iso() };
        const claimed = await step(oid, "claim", (was) => (was.opening === id ? { picked: index, claimed: attempt.at, attempt } : undefined));
        if (!claimed) return true;
        const origin = choiceOrigin(oid);
        const store = await d.store();
        const promise = record.choice?.promise;
        const reserved = promise === undefined ? undefined : (await store.gifts({ ref: key(oid), states: ["promised"], limit: 20 })).find((g) => g.n === promise)?.value;
        const from: GiftFrom = { source: "quest", ...(record.story ? { story: record.story } : {}), ...((record.arc ?? record.paysFor) ? { arc: record.arc ?? record.paysFor } : {}), ref: key(oid), text: `${record.spec.title}: chose "${pick.label}"`, ...(record.asker ? { giver: record.asker } : {}) };
        const ticket = ticketOf(oid, attempt.id);
        let out: Outcome;
        paying.add(oid);
        try {
          out = await d.pay(record.player, { kind: pick.kind, ...(pick.name ? { name: pick.name } : {}), ...(pick.count !== undefined ? { count: pick.count } : {}), ...(pick.level !== undefined ? { level: pick.level } : {}) }, from, { origin, ticket, ...(promise !== undefined ? { promise } : {}), ...(reserved !== undefined ? { reserved } : {}) }, signal);
        } catch (e) {
          out = { delivery: ticket.marked() ? { status: "uncertain", text: says(e), request: attempt.id } : { status: "none", text: says(e) } };
        } finally {
          paying.delete(oid);
        }
        await settle(oid, record, pick.label, attempt.id, out, ticket.marked());
      } catch (e) {
        console.error(`[swg-gamemaster] a reward choice's answer was not handled: ${says(e)}`);
      }
      return true;
    },

    /**
     * Open again a window this player has not answered: the first that opens, and no more (one window of ours at a time;
     * the next opens when that one is answered or closed, `freed`). `login`: any that is not up. `spoke`: one they
     * closed, or that is waiting, and not within a minute of the last. `freed`: a window of this server that was up for
     * them ended, so one that waits for it (never opened, or held back) opens now; one they closed waits for their word
     * or login. Nothing while their login is being handled (`loginEnd` offers then). Never throws.
     */
    async reopen(player: string, why: "login" | "spoke" | "freed" | "clock", signal?: AbortSignal): Promise<number> {
      if (held(player)) return 0;
      return reopenNow(player, why, signal);
    },

    /**
     * A login of the player is being handled (gm.ts): nothing of theirs opens until `loginEnd`, and every opening of an
     * earlier session (the logout dropped it; a planet change closes it at the new game server's next look) is closed
     * and waits again. An opening of this session (a reward offered right after the login) is kept. Never throws.
     */
    async loginBegin(player: string): Promise<number> {
      const who = player.toLowerCase();
      holds.set(who, (holds.get(who) ?? 0) + 1);
      let n = 0;
      try {
        await oneAtATime(player, async () => {
          for (const oid of await rows(who)) {
            const c = (await load(oid))?.choice;
            if (c?.state !== "open" || (d.sessions && !d.sessions.earlier(player, c.session))) continue;
            if (await retire(oid, c, player, "login")) n += 1;
          }
        });
      } catch (e) {
        console.error(`[swg-gamemaster] the reward windows of ${player} were not looked at at their login: ${says(e)}`);
      }
      return n;
    },

    /** The login was handled (the story runner restaged its windows): one reward window is offered, once. Never throws. */
    async loginEnd(player: string, signal?: AbortSignal): Promise<number> {
      const who = player.toLowerCase();
      const left = (holds.get(who) ?? 1) - 1;
      if (left > 0) {
        holds.set(who, left);
        return 0;
      }
      holds.delete(who);
      return reopenNow(player, "login", signal);
    },

    /**
     * The clock's part: a choice not made in REWARD_CHOICE_DAYS lapses; a pick paid but not let go (the service stopped
     * between the two) has its promise let go; a row whose choice was not marked due is marked; a window the game closed
     * by itself, or whose close is not confirmed, is closed. Never throws.
     */
    async sweep(): Promise<number> {
      let lapsed = 0;
      const now = Date.parse(d.iso());
      for (const oid of await rows().catch(() => [] as string[])) {
        try {
          const record = await load(oid);
          const c = record?.choice;
          if (!record?.spec.choose?.length) {
            await (await d.store()).kvDelete(row(oid));
            continue;
          }
          if (!c?.state) {
            await step(oid, "due", () => ({ since: d.iso(), shown: 0 }));
            continue;
          }
          if (isSettled(c.state)) {
            await letGo(oid, c);
            continue;
          }
          if (c.state === "paying") {
            const label = record.spec.choose?.[c.picked ?? 0]?.label ?? "?";
            const a = c.attempt;
            if (paying.has(oid)) continue;
            if (!a?.sent) {
              // claimed and never marked sent: nothing went to the game (#392). Let go once stale, for another pick.
              const since = a?.at ?? c.claimed;
              if (since && now - Date.parse(since) < CLAIM_STALE_MS) continue;
              const back = await step(oid, "release", (was) => (was.attempt?.id === a?.id && !was.attempt?.sent ? { at: d.iso(), attempt: undefined } : undefined));
              if (back) await d.log(record.story, `"${record.spec.title}": ${record.player} chose "${label}", and its grant was never sent (the service stopped or stalled). The choice is open again`);
              continue;
            }
            // sent: the game's answer, read by its request id and checked (#392). Given pays it, nothing given lets the
            // choice wait again; no answer, or one that cannot be counted, keeps it paying, never counted paid
            const late = await d.reconcile?.(record.player, a).catch(() => undefined);
            if (late && late.delivery.status !== "uncertain") await settle(oid, record, label, a.id, late, true);
            continue;
          }
          if (!c.since || now - Date.parse(c.since) < REWARD_CHOICE_DAYS * DAY_MS) {
            // a window the game closed by itself (its time, its lease): the choice waits again, never stuck open
            await oneAtATime(record.player, () => lapseNow(oid));
            continue;
          }
          const gone = await oneAtATime(record.player, async () => {
            const cur = (await load(oid))?.choice;
            // a window of it still up is closed: nothing it answers would be paid
            if (cur?.state === "open" && cur.opening) await d.close?.(record.player, cur.opening);
            // lapsed, its promise let go and its row forgotten, in one store step (#392)
            return (await d.store()).atomically([key(oid)], async (tx) => {
              const g = await step(oid, "lapse", undefined, tx);
              if (g) {
                if (g.choice.promise !== undefined) await tx.settleGift(g.choice.promise, "dropped", d.iso());
                await tx.kvDelete(row(oid));
              }
              return g;
            });
          });
          if (!gone) continue;
          await d.log(record.story, `"${record.spec.title}": no reward was chosen in ${REWARD_CHOICE_DAYS} days, so none is paid`);
          lapsed += 1;
        } catch (e) {
          console.error(`[swg-gamemaster] the reward choice of chronicle ${oid} could not be looked at: ${says(e)}`);
        }
      }
      return lapsed;
    },

    /**
     * A handback clean of the player closed every window of theirs opened before `at`: each choice marked open since
     * before then waits again, and opens at their next login or word. Never throws.
     */
    async windowsGone(player: string, at: string): Promise<number> {
      let n = 0;
      try {
        await oneAtATime(player, async () => {
          for (const oid of await rows(player.toLowerCase())) {
            const record = await load(oid);
            const c = record?.choice;
            if (!record || c?.state !== "open" || !c.at || !(Date.parse(c.at) < Date.parse(at))) continue;
            if (!(await step(oid, "unoffer", (was) => (was.opening === c.opening ? { closing: undefined } : undefined)))) continue;
            await d.log(record.story, `"${record.spec.title}": the window to choose its reward ended without a pick (${WINDOW_END_WORDS.clean}). It opens again at ${record.player}'s next login, or when they speak near one of this server's characters`);
            n += 1;
          }
        });
      } catch (e) {
        console.error(`[swg-gamemaster] the reward windows of ${player} could not be looked at: ${says(e)}`);
      }
      return n;
    },

    /**
     * The game confirmed a close of this opening that this service did not send (#596): the choice waits again, its window
     * recorded as closed in the game by someone unknown, and opens at the next login or word. Never throws.
     */
    async closedInGame(ask: string): Promise<boolean> {
      const oid = REWARD_CHOICE_ID.exec(ask)?.[1];
      if (!oid) return false;
      try {
        const record = await load(oid);
        if (!record || record.choice?.state !== "open" || record.choice.opening !== ask) return false;
        return await oneAtATime(record.player, async () => {
          if (!(await step(oid, "unoffer", (was) => (was.opening === ask ? { closing: undefined } : undefined)))) return false;
          await d.log(record.story, `"${record.spec.title}": the window to choose its reward ended without a pick (${WINDOW_END_WORDS.unknown}). It opens again at ${record.player}'s next login, or when they speak near one of this server's characters`);
          return true;
        });
      } catch (e) {
        console.error(`[swg-gamemaster] a close of the reward window ${ask} in the game was not recorded: ${says(e)}`);
        return false;
      }
    },

    /**
     * A person's record of what a pick's try whose result never came gave (#392): `given` answers the choice (the pick is
     * recorded as given at what it asked for); `not_given` lets it wait again for a pick. Only a try marked sent, by its
     * request id. Undefined: no such try stands.
     */
    async decide(player: string, request: string, outcome: "given" | "not_given", by: string): Promise<string | undefined> {
      for (const oid of await rows(player.toLowerCase())) {
        const record = await load(oid);
        const a = record?.choice?.attempt;
        if (!record || record.choice?.state !== "paying" || a?.id !== request || !a.sent || paying.has(oid)) continue;
        const label = record.spec.choose?.[record.choice.picked ?? 0]?.label ?? "?";
        if (outcome === "not_given") {
          if (!(await step(oid, "release", (was) => (was.attempt?.id === request ? { at: d.iso(), attempt: undefined } : undefined)))) return undefined;
          await d.log(record.story, `"${record.spec.title}": ${by} recorded that the grant of "${label}" (request ${request}) gave nothing. The choice is open again`);
          return `recorded: request ${request} gave nothing; the reward of "${record.spec.title}" waits for a pick again`;
        }
        const item = a.item;
        if (!(await paid(oid, record, label, request, item ? { amount: item.amount, value: item.value ?? 0, text: `recorded as given by ${by}` } : undefined))) return undefined;
        await d.log(record.story, `"${record.spec.title}": ${by} recorded that the grant of "${label}" (request ${request}) was given; it is paid`);
        return `recorded: request ${request} gave "${label}"; the reward of "${record.spec.title}" is paid`;
      }
      return undefined;
    },

    /** The picks whose try was sent and whose result is not known, for history's UNSETTLED GRANTS. */
    async unsettled(player: string): Promise<string[]> {
      const out: string[] = [];
      for (const oid of await rows(player.toLowerCase())) {
        const record = await load(oid);
        const a = record?.choice?.attempt;
        if (record?.choice?.state === "paying" && a?.sent && !paying.has(oid)) out.push(`${a.sent}: ${a.detail ?? "the reward chosen"}, request ${a.id} (result unknown) for the reward chosen of chronicle ${oid}`);
      }
      return out;
    },

    /**
     * Players with a window ready for the clock's first opening or its one retry after a refusal. Never throws.
     */
    async clockPlayers(): Promise<string[]> {
      const who = new Set<string>();
      const now = Date.parse(d.iso());
      for (const oid of await rows().catch(() => [] as string[])) {
        const record = await load(oid).catch(() => undefined);
        if (record && clockDue(record.choice, now)) who.add(record.player.toLowerCase());
      }
      return [...who];
    },

    /** A line for each choice this player has not made, for history. */
    async pending(player: string): Promise<string[]> {
      const out: string[] = [];
      for (const oid of await rows(player.toLowerCase())) {
        const record = await load(oid);
        const c = record?.choice;
        if (!record || !c || !isPending(c.state) || !record.spec.choose) continue;
        const until = c.since ? new Date(Date.parse(c.since) + REWARD_CHOICE_DAYS * DAY_MS).toISOString().slice(0, 16) : "?";
        if (c.state === "paying") {
          const a = c.attempt;
          out.push(`"${record.spec.title}" (chronicle ${oid}): "${record.spec.choose[c.picked ?? 0]?.label ?? "?"}" was chosen and ${a?.sent && !paying.has(oid) ? `sent as request ${a.id}; its result is not known yet: it is not sent again until that is read, or a person records what it gave (grant action=clear_unsettled request=${a.id} outcome=given|not_given)` : "is being paid"}`);
          continue;
        }
        const window =
          c.state === "open"
            ? `its window opened ${c.at?.slice(0, 16) ?? "?"}Z${c.closing ? " and is being closed (the game has not confirmed the close)" : ""}; it opens again at their next login`
            : c.state === "closed"
              ? "its window was closed without a pick; it opens again at their next login, or when they speak near one of this server's characters"
              : "its window is not up: it opens as soon as no other window of this server is up for them (an open question's answer or end), or at their next login";
        out.push(`"${record.spec.title}" (chronicle ${oid}): ${record.spec.choose.map((x, i) => `${i + 1}. ${x.label}`).join("; ")}; ${window}; nothing is paid if none is chosen by ${until}Z`);
      }
      return out;
    },
  };
}

export type RewardChoices = ReturnType<typeof createRewardChoices>;
