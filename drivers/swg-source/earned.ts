/**
 * What a character earned and is still owed (#392): each reward of a completed chronicle (a story's quest and branch
 * are written as chronicles) and each reward of an arc phase's payout is one row of its own, with an identity that
 * says where it comes from (`chronicle:<oid>:<i>`, `payout:<n>:<i>`). The grant that pays it is claimed by that
 * identity (gm.ts `grantNow`), never by what it gives, so two identical rewards of two quests are two claims, and a
 * late answer to one never settles the other.
 *
 * Where a reward stands, in the store (`earned:<player>:<origin>`), moved in one store step that fails when the row
 * changed since it was read (`kvSwap`):
 *
 * - due: owed, not paid. Written when it is earned; back here when the game confirmed that nothing was given (a full
 *   inventory, a character who logged out, a grant refused before it was sent). Paid at the character's next login,
 *   or when a person or an agent asks (`grant action=pay_owed`). Its promise keeps counting against the budgets.
 * - paying: a try was claimed. While this process sends it, nothing else does. A try whose result never came (the
 *   service stopped, the game did not answer) stays here with its request id: the next try asks the game for that
 *   result first (`reconcile`), and sends again only when nothing was sent, or the game said nothing was given.
 * - held: a loot table can make more now than was reserved for it, and the budgets have no room for the rise: it waits
 *   for a person (the Approvals page, `grant action=pay_owed`), and is never paid above what the budgets allow alone.
 * - paid: the game gave it, or part of it (the record says what). Never sent again.
 * - lapsed: never paid in EARNED_DAYS: its promise is let go, and the story's or arc's log says so.
 *
 * A reward of a completed chronicle that was paid is never paid again because a sibling was not: each row is paid
 * on its own. One character's rewards are paid one at a time (`lane`).
 */
import type { Store } from "../../packages/core/store.js";
import type { GiftFrom } from "../../packages/core/gifts.js";

/** What the grant of one reward came to, as the game said it. */
export type Delivery =
  | { status: "delivered"; text: string; note?: string }
  | { status: "partly"; text: string; made: number; of: number; note?: string }
  /** Confirmed: nothing reached the character (refused before it was sent, refused by the game, nothing made). */
  | { status: "none"; text: string }
  /**
   * Sent, and its result not known: it is not sent again until the game's answer is read. `read`: the game answered,
   * in words this server cannot check (a loot result with no checked list); otherwise no answer has come yet.
   */
  | { status: "uncertain"; text: string; request?: string; read?: true }
  /** Not sent: it waits for a person (a loot table that can make more than was reserved). */
  | { status: "held"; text: string };

/** One reward as it is written: what `grant` takes. */
export interface OwedReward {
  kind: string;
  name?: string;
  count?: number;
  level?: number;
}

export type EarnedState = "due" | "paying" | "held" | "paid" | "lapsed";

export interface Earned {
  /** Where it comes from: `chronicle:<oid>:<i>`, `payout:<n>:<i>`. Unique; the grant's claim is keyed by it. */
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
  /** When it was last tried, and what that try came to. */
  at?: string;
  said?: string;
  /** The request id of a try whose result is not known. */
  request?: string;
  /** Why it waits for a person. */
  held?: string;
}

export const EARNED_ROW = "earned:";
/** How long a reward waits to be paid before it lapses. */
export const EARNED_DAYS = 14;
/** How long a settled row is kept (what it came to, for history) before it is forgotten. */
export const EARNED_KEEP_DAYS = 30;
const DAY_MS = 86_400_000;
const SWAP_TRIES = 8;

export interface EarnedDeps {
  store: () => Promise<Store>;
  iso: () => string;
  /**
   * Pay one reward through the grant as the service, claimed by its origin: a try whose result is not known is read
   * first and never sent twice. `approved`: a person decided a held one. Never throws.
   */
  pay: (e: Earned, approved: boolean, signal?: AbortSignal) => Promise<Delivery>;
  /** What became of an earlier try, by its request id, sending nothing; undefined when no try stands. Never throws. */
  reconcile: (e: Earned, signal?: AbortSignal) => Promise<Delivery | undefined>;
  /** Forget the grant's claim of a reward that is settled here. */
  forget: (e: Earned) => Promise<void>;
  /** A line in the log of the story or the arc it comes from. */
  log: (e: Earned, text: string) => Promise<void>;
  /** Keep a held reward for a person on the Approvals page. */
  park?: (e: Earned, reason: string) => Promise<void>;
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
      return `sent, result not seen yet${d.request ? ` (request ${d.request})` : ""}: it is not sent again until the game's answer is read`;
    case "held":
      return `waits for a person: ${d.text}`;
  }
}

export function createEarned(d: EarnedDeps) {
  const keyOf = (player: string, origin: string) => `${EARNED_ROW}${player.toLowerCase()}:${origin}`;
  const parse = (raw: string | undefined): Earned | undefined => {
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as Earned;
    } catch {
      return undefined;
    }
  };
  /** The tries this process is making now, by row key: a row marked paying and in here is not claimed again. */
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

  async function rows(player?: string): Promise<Array<{ k: string; v: string; e: Earned }>> {
    const all = await (await d.store()).kvPrefix(player ? `${EARNED_ROW}${player.toLowerCase()}:` : EARNED_ROW);
    return all.flatMap(({ k, v }) => {
      const e = parse(v);
      return e ? [{ k, v, e }] : [];
    });
  }

  /** Move a row from what was read to `next`, in one store step; read again when it changed. Undefined: `fit` refused. */
  async function move(key: string, fit: (was: Earned) => Earned | undefined): Promise<{ raw: string; e: Earned } | undefined> {
    const store = await d.store();
    for (let i = 0; i < SWAP_TRIES; i++) {
      const raw = await store.kvGet(key);
      const was = parse(raw);
      if (!raw || !was) return undefined;
      const next = fit(was);
      if (!next) return undefined;
      const text = JSON.stringify(next);
      if (await store.kvSwap(key, raw, text)) return { raw: text, e: next };
    }
    throw new Error(`the owed reward ${key} kept changing while it was moved`);
  }

  /** Where a try leaves the row: what the game said, never more. */
  function after(claimed: Earned, delivery: Delivery): Earned {
    const at = d.iso();
    const base: Earned = { ...claimed, at, said: delivery.text.split("\n").slice(-3).join(" ").slice(0, 400) };
    delete base.request;
    delete base.held;
    switch (delivery.status) {
      case "delivered":
      case "partly":
        return { ...base, state: "paid" };
      case "none":
        return { ...base, state: "due" };
      case "uncertain":
        return { ...base, state: "paying", ...(delivery.request ? { request: delivery.request } : {}) };
      case "held":
        return { ...base, state: "held", held: delivery.text };
    }
  }

  /** One try of one row, in the character's lane. Undefined: nothing to do now (settled, held, or being paid). */
  async function tryOne(key: string, approved: boolean, signal?: AbortSignal): Promise<Paid | undefined> {
    if (active.has(key)) return undefined;
    const claimed = await move(key, (was) => {
      if (was.state === "paid" || was.state === "lapsed") return undefined;
      if (was.state === "held" && !approved) return undefined;
      return { ...was, state: "paying", tries: was.tries + 1, at: d.iso() };
    });
    if (!claimed) return undefined;
    active.add(key);
    let delivery: Delivery;
    try {
      delivery = await d.pay(claimed.e, approved, signal);
    } catch (e) {
      // pay never throws; one that does was refused before anything was sent
      delivery = { status: "none", text: says(e) };
    } finally {
      active.delete(key);
    }
    const left = await move(key, (was) => (was.state === "paying" ? after(was, delivery) : undefined));
    const earned = left?.e ?? claimed.e;
    if (earned.state === "paid") await d.forget(earned).catch(() => undefined);
    if (delivery.status === "held") await d.park?.(earned, delivery.text).catch((e: unknown) => console.error(`[swg-gamemaster] the held reward ${earned.origin} could not be put on the Approvals page: ${says(e)}`));
    return { earned, delivery };
  }

  return {
    keyOf,

    /**
     * Write what is owed: one row each, written only when it is not there yet (a report of the same completion, a payout
     * written again after a stop), so nothing is owed twice. Answers the rows as they stand.
     */
    async owe(list: ReadonlyArray<Omit<Earned, "state" | "since" | "tries">>): Promise<Earned[]> {
      const store = await d.store();
      const out: Earned[] = [];
      for (const one of list) {
        const key = keyOf(one.player, one.origin);
        const row: Earned = { ...one, state: "due", since: d.iso(), tries: 0 };
        if (await store.kvSwap(key, undefined, JSON.stringify(row))) out.push(row);
        else {
          const there = parse(await store.kvGet(key));
          if (there) out.push(there);
        }
      }
      return out;
    },

    /**
     * Pay what this character is owed now: the rows named (`origins`), or all of theirs that are due, or whose last try's
     * result is not known. One at a time. `approved`: a person decided the held ones among them. `log`: each try is said
   * in the log of the story or arc it comes from (the default when no rows are named: a login's late payment). Never throws.
     */
    async pay(player: string, o: { origins?: readonly string[]; approved?: boolean; log?: boolean } = {}, signal?: AbortSignal): Promise<Paid[]> {
      return lane(player, async () => {
        const out: Paid[] = [];
        try {
          const keys = o.origins ? o.origins.map((origin) => keyOf(player, origin)) : (await rows(player)).filter(({ e }) => e.state === "due" || e.state === "paying" || (o.approved && e.state === "held")).map(({ k }) => k);
          for (const key of keys) {
            const one = await tryOne(key, o.approved === true, signal);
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
     * The clock's part: a try whose result is not known has it read (nothing is sent); a reward not paid in EARNED_DAYS
     * lapses, its promise let go; a settled row older than EARNED_KEEP_DAYS is forgotten. Never throws.
     */
    async sweep(signal?: AbortSignal): Promise<number> {
      let moved = 0;
      const now = Date.parse(d.iso());
      for (const { k, e } of await rows().catch(() => [] as Array<{ k: string; v: string; e: Earned }>)) {
        try {
          if (e.state === "paid" || e.state === "lapsed") {
            if (now - Date.parse(e.at ?? e.since) > EARNED_KEEP_DAYS * DAY_MS) {
              await d.forget(e).catch(() => undefined);
              await (await d.store()).kvDelete(k);
            }
            continue;
          }
          if (e.state === "paying" && !active.has(k)) {
            const late = await lane(e.player, () => d.reconcile(e, signal));
            if (late && late.status !== "uncertain") {
              const left = await move(k, (was) => (was.state === "paying" && !active.has(k) ? after(was, late) : undefined));
              if (left) {
                moved += 1;
                if (left.e.state === "paid") await d.forget(left.e).catch(() => undefined);
                await d.log(left.e, `${e.text} for ${e.player}: the result of its try arrived: ${paidWords(late)}`).catch(() => undefined);
              }
            }
            continue;
          }
          if ((e.state === "due" || e.state === "held") && now - Date.parse(e.since) > EARNED_DAYS * DAY_MS) {
            const gone = await move(k, (was) => (was.state === "due" || was.state === "held" ? { ...was, state: "lapsed", at: d.iso() } : undefined));
            if (!gone) continue;
            if (e.from.promise !== undefined) await (await d.store()).settleGift(e.from.promise, "dropped", d.iso());
            await d.log(gone.e, `${e.text} for ${e.player} was not paid in ${EARNED_DAYS} days (${e.held ?? e.said ?? "never tried"}), so it is not paid`).catch(() => undefined);
            moved += 1;
          }
        } catch (err) {
          console.error(`[swg-gamemaster] the owed reward ${e.origin} could not be looked at: ${says(err)}`);
        }
      }
      return moved;
    },

    /** The rows of a character (all states), oldest first. */
    async list(player: string): Promise<Earned[]> {
      return (await rows(player)).map(({ e }) => e).sort((a, b) => a.since.localeCompare(b.since));
    },

    /** A line for each reward this character is still owed, for history. */
    async pending(player: string): Promise<string[]> {
      return (await rows(player))
        .filter(({ e }) => e.state === "due" || e.state === "paying" || e.state === "held")
        .map(({ e }) => {
          const why = e.state === "held" ? `waits for a person: ${e.held ?? "?"}` : e.state === "paying" ? `a try ${active.has(keyOf(e.player, e.origin)) ? "is being sent" : `was sent${e.request ? ` as request ${e.request}` : ""} and its result is not known yet: it is not sent again until that is read`}` : `not paid yet${e.said ? ` (${e.said})` : ""}: paid at the next login, or with grant action=pay_owed`;
          return `${e.origin}: ${e.text}, earned ${e.since.slice(0, 16)}Z; ${why}`;
        });
    },
  };
}

export type EarnedRewards = ReturnType<typeof createEarned>;
