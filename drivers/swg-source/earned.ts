/**
 * What a character earned and is still owed (#392): each reward of a completed chronicle (a story's quest and branch
 * are written as chronicles) and each reward of an arc phase's or an event's payout is one row of its own, with an
 * identity that says where it comes from (`chronicle:<oid>:<i>`, `payout:<n>:<i>`). The row is the reward's whole
 * ledger: its promise, where it stands, and the try that is being made, so two identical rewards of two quests are two
 * rows, and a late answer to one never settles the other.
 *
 * Where a reward stands, in the store (`earned:<player>:<origin>`). Every move is ONE store step: a write that checks
 * the row is as it was read (`kvSwap`), or a transaction (`atomically`) when the reward's promise moves with it.
 *
 * - due: owed, not paid. Written when it is earned, in the same step as what earned it (gm.ts: a quest's completion, a
 *   payout's reservation); back here when the game confirmed that nothing was given (a full inventory, a character who
 *   logged out, a grant refused before it was sent). Paid at the character's next login, by the clock while they are in
 *   the world (a stop between the step that earned it and its payment), or when a person or an agent asks
 *   (`grant action=pay_owed`). Its promise keeps counting against the budgets.
 * - paying: one try, owned by its attempt (its request id and the service process that claimed it). Before the request
 *   goes to the game the attempt is marked sent, in one step that checks the attempt is still this one: a service whose
 *   claim was taken over while it stalled sends nothing. A try not marked sent sent nothing, and is let go once it is
 *   stale. A try marked sent is never sent again: its result is read by its request id, and counts only when it names
 *   this character and says ok or not in so many words. A result never read keeps it here until a person records what
 *   the character got (`grant action=clear_unsettled outcome=given|not_given`).
 * - held: a loot table can make more now than was reserved for it, and the budgets have no room for the rise: it waits
 *   for a person (the Approvals page, `grant action=pay_owed reward=<origin> worth=<held worth>`), who approves that
 *   reward at that worth and no other, and it is never paid above what the budgets allow by itself.
 * - paid: the game gave it, or part of it (`made` says what): its promise is the given gift, in the same step.
 * - lapsed: never paid in EARNED_DAYS: its promise is let go in the same step, and the story's or arc's log says so.
 *
 * One character's rewards are paid one at a time in this process (`lane`).
 */
import type { Store } from "../../packages/core/store.js";
import { EARNED_ROW_PREFIX, type GiftFrom, type UnsettledGrant } from "../../packages/core/gifts.js";
import type { GiftItem } from "../../packages/core/budget.js";

/** What the grant of one reward came to, as the game said it. */
export type Delivery =
  | { status: "delivered"; text: string; note?: string }
  | { status: "partly"; text: string; made: number; of: number; note?: string }
  /** Confirmed: nothing reached the character (refused before it was sent, refused by the game, nothing made). */
  | { status: "none"; text: string }
  /**
   * Sent, and its result not known: it is not sent again until the game's answer is read, or a person records it.
   * `read`: the game answered, in words this server cannot count (a loot result with no checked list, a result that
   * names another character or says neither ok nor not); otherwise no answer has come yet.
   */
  | { status: "uncertain"; text: string; request?: string; read?: true }
  /** Not sent: it waits for a person (a loot table that can make more than was reserved), at `worth`. */
  | { status: "held"; text: string; worth?: number };

/** What was given, as the promise is settled: the amount the game made and what it is worth. */
export interface Made {
  amount: number;
  value: number;
  text?: string;
}

/** What one try came to: the game's answer, and what was given when something was. */
export interface Outcome {
  delivery: Delivery;
  made?: Made;
}

/** One reward as it is written: what `grant` takes. */
export interface OwedReward {
  kind: string;
  name?: string;
  count?: number;
  level?: number;
}

export type EarnedState = "due" | "paying" | "held" | "paid" | "lapsed";

/** One try of a reward, owned by the service process that claimed it. */
export interface Attempt {
  /** The request id it goes to the game as. */
  id: string;
  /** The service process that claimed it. */
  by: string;
  /** When it was claimed. */
  at: string;
  /** When it was marked sent, in one store step just before the request went: without it this try sent nothing. */
  sent?: string;
  /** What was sent, in words; what it gives; a loot roll's level and outcomes: what its result is read against. */
  detail?: string;
  item?: GiftItem;
  loot?: UnsettledGrant["loot"];
}

export interface Earned {
  /** Where it comes from: `chronicle:<oid>:<i>`, `payout:<n>:<i>`. Unique for the character. */
  origin: string;
  player: string;
  reward: OwedReward;
  /** The reward in words, for the logs. */
  text: string;
  /** Where the gift comes from, with the promise that holds it against the budgets. */
  from: GiftFrom;
  /** What that promise counts as, in credits' worth, when it was written. */
  reserved?: number;
  state: EarnedState;
  /** When it was earned. */
  since: string;
  tries: number;
  /** Confirmed failures set the clock's next try and the capped delay for the following failure. */
  retry?: { at: number; step: number };
  /** When it last moved, and what its last try came to. */
  at?: string;
  said?: string;
  /** The try being made (paying), or the one that paid it (paid). */
  attempt?: Attempt;
  /** Why it waits for a person, and the worth a person's approval names (held). */
  held?: string;
  heldWorth?: number;
  /** What the game gave (paid). */
  made?: Made;
  /** A person's record of what a try whose result never came gave. */
  decided?: { by: string; outcome: "given" | "not_given"; at: string; request: string };
}

export const EARNED_ROW = EARNED_ROW_PREFIX;
/** How long a reward waits to be paid before it lapses. */
export const EARNED_DAYS = 14;
/** How long a settled row is kept (what it came to, for history) before it is forgotten. */
export const EARNED_KEEP_DAYS = 30;
/**
 * A try claimed this long ago and never marked sent: the service that claimed it stopped, or stalls. It sent nothing,
 * and it is let go; a service that wakes after this fails its sent mark and sends nothing.
 */
export const CLAIM_STALE_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
const SWAP_TRIES = 8;
const RETRY_MINUTES = [1, 5, 15, 60] as const;

function clockDue(e: Earned, now: number): boolean {
  return e.state === "due" && (e.retry?.at ?? 0) <= now;
}

/** A person's approval of one held reward: at the worth they were shown, and no other. */
export interface Approved {
  origin: string;
  worth: number;
}

/** What `pay` is handed with a claimed try: its request id, and the sent mark it must win before it sends. */
export interface Ticket {
  id: string;
  /**
   * Mark the try sent, in one store step that checks it is still this try (#392): true, send it now; false, another
   * service holds the reward now, and nothing may be sent. `promise`: one made for it just now (none was on record).
   */
  sent(what: { detail: string; item: GiftItem; loot?: UnsettledGrant["loot"]; promise?: number }): Promise<boolean>;
}

export interface EarnedDeps {
  store: () => Promise<Store>;
  iso: () => string;
  /** A fresh request id. */
  newId: () => string;
  /** This service process: a try it claimed is its own. */
  me: string;
  /**
   * Pay one reward through the grant as the service, sending it as the ticket's request and only once the ticket's sent
   * mark is won. Settles nothing in the store: what it answers is settled here. `approved`: a person's approval of this
   * held reward, at a worth. Never throws.
   */
  pay: (e: Earned, ticket: Ticket, approved: Approved | undefined, signal?: AbortSignal) => Promise<Outcome>;
  /** What the game answered to a try that was sent, by its request id, sending nothing; undefined when no answer came. Never throws. */
  reconcile: (e: Earned, attempt: Attempt, signal?: AbortSignal) => Promise<Outcome | undefined>;
  /** A line in the log of the story or the arc it comes from. */
  log: (e: Earned, text: string) => Promise<void>;
  /** Tell the player why a confirmed failure left a reward waiting. */
  waiting?: (e: Earned, signal?: AbortSignal) => Promise<void>;
  /** Keep a held reward for a person on the Approvals page, at the worth it was held at. */
  park?: (e: Earned, reason: string, worth: number | undefined) => Promise<void>;
}

/** What one try came to, for the caller's own log line. */
export interface Paid {
  earned: Earned;
  delivery: Delivery;
}

const says = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The words of an outcome, after the reward's own: "paid", "NOT paid yet (…): …". */
export function paidWords(d: Delivery): string {
  const note = "note" in d && d.note ? ` (${d.note})` : "";
  switch (d.status) {
    case "delivered":
      return `paid${note}`;
    case "partly":
      return `partly paid: ${d.made} of ${d.of}${note}`;
    case "none":
      return `NOT paid yet (${d.text.split("\n")[0]}): it is paid at the next login, or with grant action=pay_owed`;
    case "uncertain":
      return `sent, result not seen yet${d.request ? ` (request ${d.request})` : ""}: it is not sent again until the game's answer is read, or a person records what was given`;
    case "held":
      return `waits for a person: ${d.text}`;
  }
}

const parse = (raw: string | undefined): Earned | undefined => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Earned;
  } catch {
    return undefined;
  }
};

export const earnedKey = (player: string, origin: string) => `${EARNED_ROW}${player.toLowerCase()}:${origin}`;

/**
 * Write what is owed, inside the caller's store step (`tx`, from `atomically`, with the step that earned it): one row
 * each, written only when it is not there yet (a report of the same completion, a payout written again), so nothing is
 * owed twice. Answers the rows as they stand.
 */
export async function oweIn(tx: Store, list: ReadonlyArray<Omit<Earned, "state" | "since" | "tries">>, now: string): Promise<Earned[]> {
  const out: Earned[] = [];
  for (const one of list) {
    const key = earnedKey(one.player, one.origin);
    const row: Earned = { ...one, state: "due", since: now, tries: 0 };
    if (await tx.kvSwap(key, undefined, JSON.stringify(row))) out.push(row);
    else {
      const there = parse(await tx.kvGet(key));
      if (there) out.push(there);
    }
  }
  return out;
}

/** The rows of a payout or a chronicle already written (any state): what a second try of the same step finds, and leaves. */
export async function owedFrom(store: Store, player: string, origin: string): Promise<Earned[]> {
  return (await store.kvPrefix(`${EARNED_ROW}${player.toLowerCase()}:${origin}:`)).flatMap(({ v }) => {
    const e = parse(v);
    return e ? [e] : [];
  });
}

export function createEarned(d: EarnedDeps) {
  const keyOf = earnedKey;
  /** The tries this process is making now, by row key. */
  const active = new Set<string>();
  /** Each character's rewards are paid one at a time, in order. */
  const lanes = new Map<string, Promise<unknown>>();
  function lane<T>(player: string, work: () => Promise<T>): Promise<T> {
    const who = player.toLowerCase();
    const turn = (lanes.get(who) ?? Promise.resolve()).then(work);
    const done = turn.catch(() => undefined);
    lanes.set(who, done);
    void done.then(() => {
      if (lanes.get(who) === done) lanes.delete(who);
    });
    return turn;
  }
  const overdue = (e: Earned, now: number) => now - Date.parse(e.since) > EARNED_DAYS * DAY_MS;

  async function rows(player?: string): Promise<Array<{ k: string; v: string; e: Earned }>> {
    const all = await (await d.store()).kvPrefix(player ? `${EARNED_ROW}${player.toLowerCase()}:` : EARNED_ROW);
    return all.flatMap(({ k, v }) => {
      const e = parse(v);
      return e ? [{ k, v, e }] : [];
    });
  }

  /** Move a row from what was read to `next`, in one store step; read again when it changed. Undefined: `fit` refused. */
  async function move(key: string, fit: (was: Earned) => Earned | undefined): Promise<Earned | undefined> {
    const store = await d.store();
    for (let i = 0; i < SWAP_TRIES; i++) {
      const raw = await store.kvGet(key);
      const was = parse(raw);
      if (!raw || !was) return undefined;
      const next = fit(was);
      if (!next) return undefined;
      if (await store.kvSwap(key, raw, JSON.stringify(next))) return next;
    }
    throw new Error(`the owed reward ${key} kept changing while it was moved`);
  }

  /**
   * Move a row and its promise together, in one transaction under the row's lock: the row is written only when it is
   * as read, and `also` writes what moves with it (the promise given or let go). Undefined: `fit` refused.
   */
  async function moveWith(key: string, fit: (was: Earned) => Earned | undefined, also: (tx: Store, next: Earned, was: Earned) => Promise<void>): Promise<Earned | undefined> {
    const store = await d.store();
    for (let i = 0; i < SWAP_TRIES; i++) {
      const done = await store.atomically([key], async (tx) => {
        const raw = await tx.kvGet(key);
        const was = parse(raw);
        if (!raw || !was) return { out: undefined };
        const next = fit(was);
        if (!next) return { out: undefined };
        if (!(await tx.kvSwap(key, raw, JSON.stringify(next)))) return { again: true as const };
        await also(tx, next, was);
        return { out: next };
      });
      if (!("again" in done)) return done.out;
    }
    throw new Error(`the owed reward ${key} kept changing while it was moved`);
  }

  /** Where a try leaves the row: what the game said, never more. */
  function after(was: Earned, out: Outcome): Earned {
    const at = d.iso();
    const said = out.delivery.text.split("\n").slice(-3).join(" ").slice(0, 400);
    const { held: _held, heldWorth: _worth, ...base } = was;
    switch (out.delivery.status) {
      case "delivered":
      case "partly":
        return { ...base, state: "paid", at, said, ...(out.made ? { made: out.made } : {}) };
      case "none": {
        const { attempt: _a, ...rest } = base;
        const step = Math.min((was.retry?.step ?? -1) + 1, RETRY_MINUTES.length - 1);
        return { ...rest, state: "due", at, said, retry: { at: Date.parse(at) + RETRY_MINUTES[step]! * 60_000, step } };
      }
      case "uncertain":
        // a try that was never marked sent sent nothing, whatever it says
        if (!was.attempt?.sent) {
          const { attempt: _a, ...rest } = base;
          return { ...rest, state: "due", at, said };
        }
        return { ...base, state: "paying", at, said };
      case "held": {
        const { attempt: _a, ...rest } = base;
        return { ...rest, state: "held", at, said, held: out.delivery.text, ...(out.delivery.worth !== undefined ? { heldWorth: out.delivery.worth } : {}) };
      }
    }
  }

  /** Settle the try `attempt` of a row with what it came to, with its promise, in one step. Undefined: the row moved on. */
  function settle(key: string, attempt: string, out: Outcome): Promise<Earned | undefined> {
    return moveWith(
      key,
      (was) => (was.state === "paying" && was.attempt?.id === attempt ? after(was, out) : undefined),
      async (tx, next) => {
        if (next.state !== "paid" || next.from.promise === undefined) return;
        await tx.settleGift(next.from.promise, "given", d.iso(), next.made);
      },
    );
  }

  /** A reward not paid in EARNED_DAYS lapses, its promise let go in the same step. */
  function lapse(key: string): Promise<Earned | undefined> {
    const now = Date.parse(d.iso());
    return moveWith(
      key,
      (was) => ((was.state === "due" || was.state === "held") && overdue(was, now) ? { ...was, state: "lapsed", at: d.iso() } : undefined),
      async (tx, next) => {
        if (next.from.promise !== undefined) await tx.settleGift(next.from.promise, "dropped", d.iso());
      },
    );
  }

  /** Claim one try of a row for this process, in one store step. Undefined: nothing to send now. */
  async function claim(key: string, approved: Approved | undefined, taken: ReadonlySet<string>, clock: boolean): Promise<Earned | undefined> {
    const now = d.iso();
    let id = d.newId();
    // a request id is never one this character's ledger already holds (a result is read by it)
    for (let i = 0; taken.has(id) && i < 8; i++) id = d.newId();
    return move(key, (was) => {
      if (clock && !clockDue(was, Date.parse(now))) return undefined;
      if (was.state === "paid" || was.state === "lapsed") return undefined;
      // past its time: it lapses (the sweep, or the caller), and is not sent
      if ((was.state === "due" || was.state === "held") && overdue(was, Date.parse(now))) return undefined;
      // held for a person: only that person's approval of this reward, at the worth it was held at
      if (was.state === "held" && !(approved && approved.origin === was.origin && approved.worth === was.heldWorth)) return undefined;
      if (was.state === "paying") {
        const a = was.attempt;
        // sent: never sent again; its result is read
        if (!a || a.sent) return undefined;
        // being made, here or by another service that has not gone stale
        if (a.by === d.me ? active.has(key) : Date.parse(now) - Date.parse(a.at) < CLAIM_STALE_MS) return undefined;
      }
      return { ...was, state: "paying", tries: was.tries + 1, at: now, attempt: { id, by: d.me, at: now } };
    });
  }

  /** The ticket of a claimed try: its sent mark, won only while the row still holds this attempt, unsent. */
  function ticketOf(key: string, id: string): Ticket & { marked: () => boolean } {
    let marked = false;
    return {
      id,
      marked: () => marked,
      async sent(what) {
        const at = d.iso();
        const moved = await move(key, (was) =>
          was.state === "paying" && was.attempt?.id === id && !was.attempt.sent
            ? {
                ...was,
                attempt: { ...was.attempt, sent: at, detail: what.detail, item: what.item, ...(what.loot ? { loot: what.loot } : {}) },
                ...(what.promise !== undefined && was.from.promise === undefined ? { from: { ...was.from, promise: what.promise } } : {}),
              }
            : undefined,
        );
        marked = moved !== undefined;
        return marked;
      },
    };
  }

  /** Read a sent try's result and settle it when the game said. Undefined: nothing is known yet. */
  async function readBack(key: string, e: Earned, signal?: AbortSignal): Promise<Paid | undefined> {
    const a = e.attempt;
    if (!a?.sent || active.has(key)) return undefined;
    const late = await d.reconcile(e, a, signal).catch(() => undefined);
    if (!late || late.delivery.status === "uncertain") return late ? { earned: e, delivery: late.delivery } : undefined;
    const left = await settle(key, a.id, late);
    if (left?.state === "due" && late.delivery.status === "none") await d.waiting?.(left, signal).catch(() => undefined);
    return left ? { earned: left, delivery: late.delivery } : undefined;
  }

  /** One try of one row, in the character's lane. Undefined: nothing to do now (settled, held, or being paid). */
  async function tryOne(key: string, approved: Approved | undefined, clock: boolean, signal?: AbortSignal): Promise<Paid | undefined> {
    if (active.has(key)) return undefined;
    const store = await d.store();
    const now = Date.parse(d.iso());
    let row = parse(await store.kvGet(key));
    if (!row) return undefined;
    if (clock && !clockDue(row, now)) return undefined;
    // a try that was sent: its result is read first, and nothing is sent again unless the game said nothing was given
    if (row.state === "paying" && row.attempt?.sent) {
      const read = await readBack(key, row, signal);
      if (!read || read.earned.state !== "due") {
        return read ?? { earned: row, delivery: { status: "uncertain", text: `request ${row.attempt.id} was sent and its result is not known yet`, request: row.attempt.id } };
      }
      row = read.earned;
    }
    if ((row.state === "due" || row.state === "held") && overdue(row, now)) {
      const gone = await lapse(key);
      if (gone) await d.log(gone, `${gone.text} for ${gone.player} was not paid in ${EARNED_DAYS} days (${gone.held ?? gone.said ?? "never tried"}), so it is not paid`).catch(() => undefined);
      return undefined;
    }
    const taken = new Set((await rows(row.player)).flatMap(({ e }) => (e.attempt ? [e.attempt.id] : [])));
    const claimed = await claim(key, approved, taken, clock);
    if (!claimed?.attempt) return undefined;
    active.add(key);
    const ticket = ticketOf(key, claimed.attempt.id);
    let out: Outcome;
    try {
      out = await d.pay(claimed, ticket, approved, signal);
    } catch (e) {
      // pay never throws; one that does sent nothing unless it marked the try sent
      out = { delivery: ticket.marked() ? { status: "uncertain", text: says(e), request: ticket.id } : { status: "none", text: says(e) } };
    } finally {
      active.delete(key);
    }
    const left = await settle(key, claimed.attempt.id, out);
    if (left?.state === "due" && out.delivery.status === "none") await d.waiting?.(left, signal).catch(() => undefined);
    const earned = left ?? claimed;
    if (out.delivery.status === "held") {
      const worth = out.delivery.worth;
      await d.park?.(earned, out.delivery.text, worth).catch((e: unknown) => console.error(`[swg-gamemaster] the held reward ${earned.origin} could not be put on the Approvals page: ${says(e)}`));
    }
    return { earned, delivery: out.delivery };
  }

  return {
    keyOf,

    /**
     * Pay what this character is owed now: the rows named (`origins`), or all of theirs that are due, or whose try's
     * result is not known (it is read, never sent again). One at a time. `approved`: a person's approval of one held
     * reward at a worth. `log`: each try is said in the log of the story or arc it comes from (the default when no rows
     * are named: a login's late payment). `clock` claims only rows ready for an automatic try. Never throws.
     */
    async pay(player: string, o: { origins?: readonly string[]; approved?: Approved; log?: boolean; clock?: boolean } = {}, signal?: AbortSignal): Promise<Paid[]> {
      return lane(player, async () => {
        const out: Paid[] = [];
        try {
          const keys = o.origins ? o.origins.map((origin) => keyOf(player, origin)) : (await rows(player)).filter(({ e }) => e.state === "due" || e.state === "paying").map(({ k }) => k);
          for (const key of keys) {
            const approved = o.approved && keyOf(player, o.approved.origin) === key ? o.approved : undefined;
            const one = await tryOne(key, approved, o.clock === true, signal);
            if (!one) continue;
            out.push(one);
            // a reward paid later than it was earned says so where it was earned (a caller that logs its own line says so)
            if (o.log ?? !o.origins) await d.log(one.earned, `${one.earned.text} for ${one.earned.player}: ${paidWords(one.delivery)}`).catch(() => undefined);
          }
        } catch (e) {
          console.error(`[swg-gamemaster] the rewards owed to ${player} could not be paid: ${says(e)}`);
        }
        return out;
      });
    },

    /**
     * The clock's part: a try marked sent has its result read (nothing is sent); a try never marked sent and gone stale
     * is let go (nothing was sent by it); a reward not paid in EARNED_DAYS lapses, its promise let go with it; a settled
     * row older than EARNED_KEEP_DAYS is forgotten. Never throws.
     */
    async sweep(signal?: AbortSignal): Promise<number> {
      let moved = 0;
      const now = Date.parse(d.iso());
      for (const { k, v, e } of await rows().catch(() => [] as Array<{ k: string; v: string; e: Earned }>)) {
        try {
          if (e.state === "paid" || e.state === "lapsed") {
            if (now - Date.parse(e.at ?? e.since) > EARNED_KEEP_DAYS * DAY_MS) await (await d.store()).kvSwap(k, v, undefined);
            continue;
          }
          if (e.state === "paying" && e.attempt?.sent) {
            const read = await lane(e.player, () => readBack(k, e, signal));
            if (read && read.delivery.status !== "uncertain") {
              moved += 1;
              await d.log(read.earned, `${e.text} for ${e.player}: the result of request ${e.attempt.id} arrived: ${paidWords(read.delivery)}`).catch(() => undefined);
            }
            continue;
          }
          if (e.state === "paying") {
            const a = e.attempt;
            if (active.has(k) || (a && now - Date.parse(a.at) < CLAIM_STALE_MS)) continue;
            // claimed and never marked sent: nothing went to the game, and the reward is owed still
            const back = await move(k, (was) => (was.state === "paying" && was.attempt?.id === a?.id && !was.attempt?.sent ? (({ attempt: _a, ...rest }) => ({ ...rest, state: "due" as const, at: d.iso(), said: "its try was claimed and never sent (the service stopped or stalled): owed still" }))(was) : undefined));
            if (back) moved += 1;
            continue;
          }
          if (overdue(e, now)) {
            const gone = await lapse(k);
            if (!gone) continue;
            await d.log(gone, `${e.text} for ${e.player} was not paid in ${EARNED_DAYS} days (${e.held ?? e.said ?? "never tried"}), so it is not paid`).catch(() => undefined);
            moved += 1;
          }
        } catch (err) {
          console.error(`[swg-gamemaster] the owed reward ${e.origin} could not be looked at: ${says(err)}`);
        }
      }
      return moved;
    },

    /**
     * A person's record of what a try whose result never came gave (#392): `given`, the reward is paid and its promise
     * the given gift (at what the try asked for); `not_given`, it is owed again and paid at the next try. Moves only a
     * try that was marked sent, by its request id. Undefined: no such try stands.
     */
    async decide(player: string, request: string, outcome: "given" | "not_given", by: string): Promise<Earned | undefined> {
      const row = (await rows(player)).find(({ e }) => e.state === "paying" && e.attempt?.id === request && e.attempt.sent);
      if (!row || active.has(row.k)) return undefined;
      const at = d.iso();
      const decided = { by, outcome, at, request };
      return moveWith(
        row.k,
        (was) => {
          if (was.state !== "paying" || was.attempt?.id !== request || !was.attempt.sent) return undefined;
          if (outcome === "not_given") {
            const { attempt: _a, ...rest } = was;
            return { ...rest, state: "due", at, said: `${by} recorded that request ${request} gave nothing`, decided };
          }
          const item = was.attempt.item;
          return { ...was, state: "paid", at, said: `${by} recorded that request ${request} was given`, decided, ...(item ? { made: { amount: item.amount, value: item.value ?? was.reserved ?? 0, text: `recorded as given by ${by}` } } : {}) };
        },
        async (tx, next) => {
          if (next.state === "paid" && next.from.promise !== undefined) await tx.settleGift(next.from.promise, "given", at, next.made);
        },
      );
    },

    /**
     * Characters with a reward ready for an automatic try, by their name as it was earned (gm.ts `payOnline`).
     */
    async duePlayers(): Promise<string[]> {
      const who = new Map<string, string>();
      const now = Date.parse(d.iso());
      for (const { e } of await rows()) if (clockDue(e, now) && !who.has(e.player.toLowerCase())) who.set(e.player.toLowerCase(), e.player);
      return [...who.values()];
    },

    /** The rows of a character (all states), oldest first. */
    async list(player: string): Promise<Earned[]> {
      return (await rows(player)).map(({ e }) => e).sort((a, b) => a.since.localeCompare(b.since));
    },

    /** A line for each reward this character is still owed, for history. */
    async pending(player: string): Promise<string[]> {
      return (await rows(player))
        .filter(({ e }) => e.state === "due" || e.state === "paying" || e.state === "held")
        .map(({ k, e }) => {
          const why =
            e.state === "held"
              ? `waits for a person at ${e.heldWorth ?? "?"} credits' worth: ${e.held ?? "?"}`
              : e.state === "paying"
                ? e.attempt?.sent
                  ? `request ${e.attempt.id} was sent and its result is not known yet: it is not sent again until that is read, or a person records what was given (grant action=clear_unsettled request=${e.attempt.id} outcome=given|not_given)`
                  : `a try is ${active.has(k) ? "being sent" : "claimed and not sent yet"}`
                : `not paid yet${e.said ? ` (${e.said})` : ""}: paid at the next login, or with grant action=pay_owed`;
          return `${e.origin}: ${e.text}, earned ${e.since.slice(0, 16)}Z; ${why}`;
        });
    },
  };
}

export type EarnedRewards = ReturnType<typeof createEarned>;
