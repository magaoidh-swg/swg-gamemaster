/**
 * The windows the service opens with the bridge's `ask` (bridge 10, `askEnds=1`; docs/design/gm-bridge-protocol.md,
 * "Windows and what closes them"): how long each stays open, what the service keeps of one, and when the game has
 * closed one by itself without writing any event.
 *
 * The game closes a window of `ask`, and writes nothing, at its time (`seconds`, which the service always sends), at
 * the end of the lease it was opened under (at its next look: the game looks every 30 s, so up to about 40 s after the
 * lease ended), at a handback clean of the character, at the logout, and at
 * a planet change (an authority transfer: the window is closed at the new game server's next look). A click answers
 * only before the window's end and while its lease is the live one, so a window opened without a lease never answers:
 * the service opens none then (lease.ts `forWindows`), and the game itself refuses one on a game server that holds no
 * live lease (`NO_LEASE_WINDOW`).
 *
 * Every OPENING has an id of its own (the `ask` id sent to the game): a window opened again for the same question, the
 * same story step or the same reward is another opening, and an answer or a close counts only for the opening that is
 * current. What the service keeps of each opening is its end, the game server process it was opened on (the player's
 * planet's, when known) and that process's lease token then (lease.ts `epoch`), and the player's session (`Sessions`):
 * a window whose end passed, or whose process's token is not the token now, is closed in the game, and every record of
 * it is ended (verbs.ts, storyrun.ts, reward-choice.ts). When the process is not known the galaxy's token is used: any
 * lease that ended then ends it. A login of the player (the game reports one at every planet change too) ends every
 * window of an earlier session; a handback clean of them ends every window opened before it.
 *
 * A close the service sends itself (`ask action=close`) is certain only when the game confirmed it (`closed ask=…`,
 * `no window ask=…`, or the player is not in the game): one that timed out or was refused may have left the window up,
 * and it stays "closing" until the game confirms, its time passes, or the player logs in again. No close is sent for a
 * window the game closed by itself at a handback clean: the clean took the character's observer away, so a close would
 * never be answered. A confirmed close the service did not send (`SentCloses`), and a close of its own that found no
 * window it had not already taken as closed, are recorded as `unknown`: nothing says who closed it.
 *
 * Pure: no I/O.
 */

/** The longest a window of `ask` stays open (bridge 10: `seconds` is 1 to 3600). */
export const WINDOW_SECONDS_MAX = 3600;

/**
 * How long after a window's end in the game an answer may still be on its way into the events file: a click in the
 * window's last second is valid there, and is written a moment later. Nothing is taken as ended by its time before.
 */
export const WINDOW_GRACE_MS = 5_000;

/** The game's refusal of `ask` and of `narrate how=timer` while a handback clean of the character runs (bridge 10), word for word. */
export const HANDBACK_CLEANING = "a handback clean of this character is running; no window opens until it ends";

/** What the service says for that refusal. */
export const handbackCleaningSentence = (player: string): string => `no window was opened: a handback clean of ${player} is running in the game, and no window opens until it ends (its handback event)`;

/**
 * The game's refusal of `ask` and of `narrate how=timer` on a game server process that holds no live lease (bridge 10),
 * word for word, after the verb's prefix: a window opened there would never answer, so the game opens none.
 */
export const NO_LEASE_WINDOW = "this game server holds no live lease; no window opens";

/** Whether a failed result is the game's refusal for want of a live lease (its words end the detail). */
export const saysNoLeaseWindow = (detail: string | undefined): boolean => (detail ?? "").trim().endsWith(NO_LEASE_WINDOW);

/** What the service says for that refusal: where, when the player's planet is known, and what happens next. */
export const noLeaseSentence = (player: string, where?: string): string =>
  `no window was opened: the game server ${where ? `of ${where} ` : ""}that ${player} is on holds no live lease of the game master (it may have just started, or its lease just ended), so the game opens no window there; the lease is renewed within a minute, and the window opens at the next try (the next login, word or restage)`;

/**
 * The seconds a window is given so that it closes at `endsMs`, counted at `nowMs` (immediately before it is sent):
 * never over WINDOW_SECONDS_MAX; 0 when that time is already over (nothing is to be sent then).
 */
export function windowSeconds(endsMs: number, nowMs: number): number {
  const left = Math.ceil((endsMs - nowMs) / 1000);
  if (!Number.isFinite(left) || left < 1) return 0;
  return Math.min(WINDOW_SECONDS_MAX, left);
}

/** What the service keeps of a window it opened. */
export interface WindowMark {
  /** When the game closes it (ISO): its `seconds` from when it was sent. */
  ends?: string;
  /** The lease token it was opened under (lease.ts `epoch`); unset when the service keeps no lease (a test's game). */
  lease?: string;
  /** The game server process it was opened on (the player's planet's); unset when not known: the galaxy's token is used. */
  pid?: string;
  /** The player's session it was opened in (`Sessions`): a login of theirs ends every window of an earlier one. */
  session?: string;
}

/**
 * How a window ended without an answer, as the service records it: its time ran out, the lease it was opened under
 * ended, the player logged in again or changed planet, a handback clean closed it, the service closed it itself, or
 * something else closed it in the game and gave no reason (`unknown`: a close this service did not send, such as one
 * typed at the game's console; never a guess at who).
 */
export type WindowEnd = "time" | "lease" | "login" | "clean" | "service" | "unknown";

/**
 * The question a confirmed close names, when a `result` event is one (`closed ask=<id> page=<pids>`): the window is
 * closed in the game. Undefined for any other detail (`no window ask=…` closed nothing).
 */
export function closedAsk(detail: string | undefined): string | undefined {
  return /^closed ask=([A-Za-z0-9_-]{1,40}) page=/.exec((detail ?? "").trim())?.[1];
}

/**
 * The request ids of the closes this service sent itself (`ask action=close`), so that a confirmed close it did not send
 * (a close typed at the game's console) is told apart: kept for the newest `max`, in memory only (after a restart of the
 * service, a late result of a close sent before it is taken as not its own).
 */
export class SentCloses {
  private readonly ids = new Set<string>();
  constructor(private readonly max = 2000) {}
  add(id: string): void {
    this.ids.add(id);
    if (this.ids.size > this.max) this.ids.delete(this.ids.values().next().value as string);
  }
  has(id: string | undefined): boolean {
    return id !== undefined && this.ids.has(id);
  }
}

/** A lease token's two parts: the service's run (with the process, for a process's token), and the count of leases that may have ended in it. */
function tokenParts(token: string): { run: string; n: number } {
  const dot = token.lastIndexOf(".");
  return dot < 0 ? { run: token, n: 0 } : { run: token.slice(0, dot), n: Number(token.slice(dot + 1)) || 0 };
}

/** The lease token now: of a process, or of the galaxy (undefined pid). Undefined when no lease is kept. */
export type EpochOf = (pid?: string) => string | undefined;

/**
 * Why the game has closed this window by itself, or undefined while it may still be open. `epochOf`: the lease token now
 * of the window's process, or of the galaxy when its process is not known. A window opened by an earlier run of the
 * service is taken as still under its lease until this run has seen that lease end: a renewal of a live lease keeps
 * its id in the game, and the service cannot read the id, so a restart of the service alone does not close what it had
 * open (its time, a login and a clean still end it).
 */
export function windowGone(w: WindowMark | undefined, nowMs: number, epochOf: EpochOf | undefined): "time" | "lease" | undefined {
  if (!w) return undefined;
  if (w.ends !== undefined && Date.parse(w.ends) + WINDOW_GRACE_MS <= nowMs) return "time";
  const epoch = epochOf?.(w.pid);
  if (w.lease === undefined || epoch === undefined || w.lease === epoch) return undefined;
  const was = tokenParts(w.lease);
  const now = tokenParts(epoch);
  if (was.run !== now.run && now.n === 0) return undefined;
  return "lease";
}

/**
 * Whether the game confirmed a close of `ask action=close` (the result's detail, or the reply's refusal): `closed
 * ask=…`, `no window ask=…`, or the player is not in the game (the logout closed every window). Anything else (no
 * result in time, a refusal, a close that failed) may have left the window up.
 */
export function closeCertain(said: string): boolean {
  return /^(closed|no window) ask=/.test(said.trim()) || /player offline|not in the game/i.test(said);
}

/**
 * Each player's session as the service has heard it: a new one at every login event (a planet change too). A window is
 * stamped with the session it opens in; a login ends every window of an earlier session, and none of its own (a story
 * that starts at the login, a reward offered right after it). In memory only: after a restart of the service no
 * session is known, and the next login ends what was opened before it.
 */
export class Sessions {
  private readonly now = new Map<string, string>();
  private n = 0;
  /** A login of the player: their new session. */
  begin(player: string, ts: string): string {
    this.n += 1;
    const id = `${ts}#${this.n}`;
    this.now.set(player.toLowerCase(), id);
    return id;
  }
  /** The player's session now; undefined when none was heard since this service started. */
  of(player: string): string | undefined {
    return this.now.get(player.toLowerCase());
  }
  /** Whether a window stamped with `session` belongs to an earlier session than the player's now. */
  earlier(player: string, session: string | undefined): boolean {
    const now = this.of(player);
    return now !== undefined && session !== now;
  }
}

/** How a window ended, in words for a log or a line. */
export const WINDOW_END_WORDS: Readonly<Record<WindowEnd, string>> = {
  time: "its time ran out",
  lease: "the game master's lease it was opened under ended, and the game closed it",
  login: "the player logged in again or changed planet, and the game closed it",
  clean: "a handback clean of the character closed it",
  service: "this service closed it",
  unknown: "closed in the game; the service does not know by whom",
};
