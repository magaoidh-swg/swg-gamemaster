/**
 * What the service does with the bridge verbs of version 1 (docs/design/gm-bridge-protocol.md):
 *
 *   hello     what the game's bridge is, asked once for each start of the game (hello.ts has the rules)
 *   ask       a question in a window: an agent's (the tool `ask`), and a ticket's "is it fixed?"
 *             (a story's choice asks through the same call; storyrun.ts keeps its own state)
 *   waypoint  a waypoint in a character's datapad, journalled, with undo
 *   motd      the game's login message: set, cleared, read, and the switch that shows a running arc's phase
 *   map       a world change's place on the planetary map
 *
 * Everything the game is asked goes through the functions this is given (the same ones gm.ts
 * uses), so the made-up game of the tests plays the game's part.
 */
import { asService, callerNow, needsPerson } from "../../packages/core/approvals.js";
import { OPERATOR_ROLE } from "../../packages/core/roles.js";
import { phasesOf } from "../../packages/core/arc.js";
import { categoryLabel } from "../../packages/core/places.js";
import type { OfferBound } from "../../packages/core/offers.js";
import type { Store } from "../../packages/core/store.js";
import {
  ASK_ACTIONS,
  ASK_CHOICE_MAX,
  ASK_CHOICES_MAX,
  ASK_ID,
  ASK_KINDS,
  ASK_MINUTES_DEFAULT,
  ASK_MINUTES_MAX,
  ASK_TEXT_MAX,
  ASK_TITLE_MAX,
  CHRONICLE_PLANETS,
  LOGIN_MESSAGE_MAX,
  OBJECT_ID,
  playerArg,
  WAYPOINT_COLORS,
  WAYPOINT_NAME_MAX,
  type AgentEvent,
  type AskKind,
  type BridgeMethod,
  type BridgeReply,
  type JournalEntry,
  forGameChat,
} from "./bridge.js";
import { answers, asksOk, BRIDGE_ANSWERS_SINCE, BRIDGE_REQUIRED, bridgeName, bridgeSummary, bridgeZero, hasVerb, interestCap, lacking, missingAnswer, missingVerb, parseHello, requiredSentence, reservedWarnings, speaksRequired, type BridgeInfo } from "./hello.js";
import { Refusal, WindowNotOpened } from "./parse.js";
import { deskOf } from "./tickets.js";
import { setReasonAsker, setTicketAsker } from "./ticketask.js";
import { closeCertain, closedAsk, HANDBACK_CLEANING, SentCloses, handbackCleaningSentence, noLeaseSentence, saysNoLeaseWindow, WINDOW_END_WORDS, windowGone, windowSeconds, type EpochOf, type WindowEnd, type WindowMark } from "./windows.js";

type Params = Record<string, string | number | undefined>;

export interface VerbDeps {
  /** The server's settings object: the key the ticket desk and this are found by. */
  settings: object;
  iso: () => string;
  newId: () => string;
  bridge: (method: BridgeMethod, params: Params, signal?: AbortSignal) => Promise<BridgeReply>;
  bridgeAt?: (scene: string, method: BridgeMethod, params: Params, signal?: AbortSignal) => Promise<BridgeReply>;
  gameBoot?: (signal?: AbortSignal) => Promise<string | undefined>;
  waitResult: (id: string, timeoutMs: number, signal?: AbortSignal) => Promise<AgentEvent | undefined>;
  /** Read what the game has reported since the last look. Unset: the intake does it on its own clock. */
  pump?: (signal?: AbortSignal) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
  store: () => Promise<Store>;
  /**
   * Whether the game master is off in the game now (lease.ts `isOff`: switched off, stopping, or the switch unreadable):
   * nothing the switch-off gave back is set again then. Unset: never off.
   */
  leaseOff?: () => Promise<boolean>;
  resultWaitMs: number;
  /** The journal of gm.ts: add an entry, and read them. */
  record: (entry: JournalEntry) => JournalEntry;
  journal: () => readonly JournalEntry[];
  /** Send an async verb, wait for its result, journal it, describe it (gm.ts). */
  asyncVerb: (method: BridgeMethod, params: Params, entry: Omit<JournalEntry, "t" | "id">, signal?: AbortSignal) => Promise<string>;
  /** Send a verb that only reads and return its result's text (gm.ts). */
  readVerb: (method: BridgeMethod, params: Params, signal?: AbortSignal) => Promise<string>;
  guardProtected: (player: string, what: string) => void;
  /**
   * Before a window opens for this player: the lease token it is opened under, and the game server process (and its
   * planet) it opens on when known, once every game server holds this service's lease (lease.ts `forWindows`); throws
   * one sentence when it is not held. Unset: no lease is kept (a test's game).
   */
  windowLease?: (player: string, signal?: AbortSignal) => Promise<WindowHeld>;
  /** The lease token now, of a process or of the galaxy (lease.ts `epoch`): a window opened under another one is closed in the game. Unset: no lease is kept. */
  leaseEpoch?: EpochOf;
}

/** What a window is opened under: the lease token, and the process and planet the player is on when known. */
export interface WindowHeld {
  lease: string;
  pid?: string;
  where?: string;
}

/** A question an agent or a ticket asked, as it is kept under ask:<id>. A story's choice is kept with its run. */
export interface Question {
  id: string;
  player: string;
  kind: AskKind;
  title: string;
  text: string;
  choices?: string[];
  /** When the window was opened, and when "no answer" is recorded: the window's own end in the game (bridge 10, `seconds`). */
  asked: string;
  expires: string;
  /** When the game closes its window (its `seconds` from when it was sent; never before `expires`). */
  ends?: string;
  /** The lease token the window was opened under, and the process it opened on when known (windows.ts): once that token is not the service's, the game has closed the window. */
  lease?: string;
  pid?: string;
  /** How a question that ended with no answer ended, when the window did not just run out of time (windows.ts). */
  endedBy?: WindowEnd;
  /**
   * A close this service sent that the game did not confirm (no result in time, a refusal): the window may still be up,
   * so the question stays open, an answer still counts, and the close is sent again by the clock until the game confirms
   * it, its time is over, or the player logs in again. When, and why it was ended.
   */
  closing?: { at: string; how: WindowEnd };
  /** Who asked: a role and a client, and the agent when its token named one. */
  by: string;
  /** What it is for: an agent's own question, the "is it fixed?" of a ticket, a report's "what happened?", or a story a character offered (#500). */
  purpose: "agent" | `ticket:${number}` | `report:${number}` | `offer:${string}`;
  /** The turn of this application's runner it was asked in: its answer starts a turn in that lane (issue #211). */
  turn?: number;
  state: "open" | "answered" | "closed" | "no_answer";
  /** yes, no, choice or text. */
  answer?: string;
  index?: number;
  /** The choice's line, or what the player typed. */
  said?: string;
  ended?: string;
  /** A story a character offered (#500): its binding and where its start stands, kept before its window is sent (packages/core/offers.ts). */
  offer?: OfferBound;
}

/** What the service last set as the login message. */
export interface LoginKept {
  text: string;
  at: string;
  by: string;
  /** hand: set by a person or an agent. arc:<id>:<phase>: set by the switch for that phase. */
  source: string;
}

/** The login message for the News page. */
export interface LoginView {
  /** Whether the game's bridge can set it; the sentence that says why not. */
  has: boolean;
  missing?: string;
  /** What the game shows at login now: `set` false is the game's own welcome line. Undefined: the game could not be asked. */
  game?: { set: boolean; text?: string };
  kept?: LoginKept;
  /** The switch: show the running arc's phase as the login message. */
  arc: boolean;
}

const ASK_KEY = (id: string) => `ask:${id}`;
/** The questions asked lately, newest last, for `ask action=list`: history only, at most ASK_INDEX_MAX. */
const ASK_INDEX = "asks:index";
const ASK_INDEX_MAX = 60;
/**
 * Every question whose handling is not over (#500): open, or an offer whose Yes is still being started. One entry per
 * question, with its player and its end, so that whether a player has a window up is one read, and the sweep finds
 * every one, however many are open (the history above keeps 60). Never cut to a length.
 */
const ASK_OPEN = "asks:open";
interface OpenEntry {
  id: string;
  player: string;
  expires: string;
}
/** How many times a list is written again when another writer changed it in between. */
const SWAP_TRIES = 16;
/** An answer to an offer's window timed this much before the question was asked still counts: the game's clock and this service's may differ a little. */
const ANSWER_EARLY_MS = 5_000;
const LOGIN_KEPT = "login:kept";
const LOGIN_ARC = "login:arc";
/** The message this service had set when the game master was switched off in the game: set again when it is switched on. */
const LOGIN_GIVEN_BACK = "login:given-back";
export const ASK_WAIT_DEFAULT_S = 20;
/** How long a message with an OK button and nothing to answer stays open (`notice`): the game closes it then. */
export const NOTICE_WINDOW_S = 600;
export const ASK_WAIT_MAX_S = 50;

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) throw new Refusal(`${what} must be one of ${allowed.join(", ")}`);
  return value as T;
}

function wholeIn(value: unknown, what: string, min: number, max: number, fallback?: number): number {
  if (value === undefined || value === null) {
    if (fallback === undefined) throw new Refusal(`${what} is required`);
    return fallback;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw new Refusal(`${what} must be a whole number from ${min} to ${max}`);
  return value;
}

function oneLine(value: unknown, what: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\r\n]/.test(value)) throw new Refusal(`${what}: one line of 1 to ${max} characters`);
  return value.trim();
}

function block(value: unknown, what: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Refusal(`${what}: 1 to ${max} characters`);
  return value.trim().replace(/\s*[\r\n]+\s*/g, " ");
}

/** How a question stands, in a line an agent reads. */
export function questionLine(q: Question, now: number): string {
  const head = `question ${q.id} (${q.player}, ${q.kind === "yesno" ? "yes or no" : q.kind === "list" ? `a list of ${q.choices?.length ?? 0}` : "a line of text"}): "${q.text.length > 80 ? `${q.text.slice(0, 80)}…` : q.text}"`;
  const minutes = Math.max(1, Math.round((Date.parse(q.expires) - Date.parse(q.asked)) / 60_000));
  switch (q.state) {
    case "open":
      if (q.closing) return `${head}: being closed (${WINDOW_END_WORDS[q.closing.how]}): the game has not confirmed the close yet, so an answer still counts; tried again every minute, and no answer is recorded once it confirms or the window's time is over`;
      return `${head}: still open, asked ${Math.max(0, Math.round((now - Date.parse(q.asked)) / 1000))} s ago. No answer is recorded after ${minutes} minute(s)`;
    case "closed":
      return `${head}: the player closed the window without answering`;
    case "no_answer":
      return q.endedBy && q.endedBy !== "time"
        ? `${head}: no answer: the window ended before its time (${WINDOW_END_WORDS[q.endedBy]}). Ask again when they are back`
        : `${head}: no answer in ${minutes} minute(s) (the window was left open, or the player logged out). Ask again when they are back`;
    default:
      return q.answer === "choice" ? `${head}: chose ${(q.index ?? 0) + 1}, "${q.said ?? ""}"` : q.answer === "text" ? `${head}: typed "${q.said ?? ""}"` : `${head}: answered ${q.answer}`;
  }
}

export function createVerbs(d: VerbDeps) {
  // ── hello ──────────────────────────────────────────────────────────────────

  /** What the bridge said it is, in the start of the game it was asked in. */
  let known: BridgeInfo | undefined;
  let asking: Promise<BridgeInfo | undefined> | undefined;

  /**
   * What the game's bridge is. Asked once for each start of the game, and again after the game
   * restarted (a new game image can bring new scripts). Undefined while the game is not up, or
   * did not answer in a way that says anything: then nothing is assumed, and it is asked again.
   */
  async function bridgeInfo(signal?: AbortSignal): Promise<BridgeInfo | undefined> {
    const boot = await d.gameBoot?.(signal);
    if (!boot) return undefined;
    if (known?.boot === boot) return known;
    asking ??= (async () => {
      try {
        const reply = await d.bridge("hello", {}, signal);
        // An ERROR line is an answer too: the scripts took the call and have no such verb.
        known = (reply.ok ? parseHello(reply.text, boot) : undefined) ?? bridgeZero(boot);
      } catch (e) {
        // The game answered a ping a moment ago (gameBoot): no reply line to hello means its scripts have no such method.
        if (!/^no bridge reply/.test(e instanceof Error ? e.message : String(e))) return undefined;
        known = bridgeZero(boot);
      }
      if (known.bridge === 0) console.error(`[swg-gamemaster] ${bridgeSummary(known)}`);
      return known;
    })().finally(() => (asking = undefined));
    return asking;
  }

  /** Refuse, with the sentence that names both versions, when the game's bridge lacks this verb. A game that is not up is not judged: the call says so itself. */
  async function need(verb: BridgeMethod, signal?: AbortSignal): Promise<void> {
    const info = await bridgeInfo(signal);
    if (info && !hasVerb(info, verb)) throw new Refusal(missingVerb(verb, info), 4);
  }

  /**
   * Refuse, with the sentence that names both versions, when the game's bridge does not give this later answer of a verb
   * (`narrate how=timer`, `world action=gcw_status`): never sent to find out. A game that is not up is not judged.
   */
  async function needAnswer(call: string, what: keyof typeof BRIDGE_ANSWERS_SINCE, signal?: AbortSignal): Promise<void> {
    const info = await bridgeInfo(signal);
    if (info && !answers(info, what)) throw new Refusal(missingAnswer(call, what, info), 4);
  }

  /** Whether the game has this verb; undefined when the game cannot be asked now. */
  async function has(verb: BridgeMethod, signal?: AbortSignal): Promise<boolean | undefined> {
    const info = await bridgeInfo(signal);
    return info ? hasVerb(info, verb) : undefined;
  }

  // ── ask ────────────────────────────────────────────────────────────────────

  const loadQuestion = async (id: string): Promise<Question | undefined> => {
    const raw = await (await d.store()).kvGet(ASK_KEY(id));
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as Question;
    } catch {
      return undefined;
    }
  };
  const saveQuestion = async (q: Question): Promise<void> => (await d.store()).kvSet(ASK_KEY(q.id), JSON.stringify(q));
  const listOf = <T>(raw: string | undefined): T[] => {
    try {
      const list = JSON.parse(raw ?? "[]") as unknown;
      return Array.isArray(list) ? (list as T[]) : [];
    } catch {
      return [];
    }
  };
  const index = async (): Promise<string[]> => listOf<unknown>(await (await d.store()).kvGet(ASK_INDEX)).filter((x): x is string => typeof x === "string");
  const openEntries = async (): Promise<OpenEntry[]> =>
    listOf<OpenEntry>(await (await d.store()).kvGet(ASK_OPEN)).filter((e) => typeof e?.id === "string" && typeof e.player === "string" && typeof e.expires === "string");

  /**
   * Change a list kept in the store in one step that fails when another writer changed it since it was read, and read
   * it again then (#500): two questions opened or ended at once both stay in it, or both go.
   */
  async function updateList<T>(key: string, change: (list: T[]) => T[]): Promise<void> {
    const store = await d.store();
    for (let i = 0; i < SWAP_TRIES; i++) {
      const raw = await store.kvGet(key);
      const next = JSON.stringify(change(listOf<T>(raw)));
      // the first write there ever is of a list: there is nothing to swap from
      if (raw === undefined) return store.kvSet(key, next);
      if (next === raw || (await store.kvSwap(key, raw, next))) return;
    }
    throw new Error(`the list ${key} kept changing while it was written`);
  }
  const forgetOpen = (id: string) => updateList<OpenEntry>(ASK_OPEN, (list) => list.filter((e) => e.id !== id));

  /**
   * Move a question in one store step that fails when the question changed since it was read (#500): of two answers, or
   * an answer and the sweep, that read the same open question, one moves it. `move` sees the question as it is now and
   * may refuse (undefined). Answers the question as written; undefined when it did not move.
   */
  async function moveQuestion(id: string, move: (q: Question) => Question | undefined): Promise<Question | undefined> {
    const store = await d.store();
    for (let i = 0; i < SWAP_TRIES; i++) {
      const raw = await store.kvGet(ASK_KEY(id));
      if (!raw) return undefined;
      let q: Question;
      try {
        q = JSON.parse(raw) as Question;
      } catch {
        return undefined;
      }
      const next = move(q);
      if (!next) return undefined;
      if (await store.kvSwap(ASK_KEY(id), raw, JSON.stringify(next))) return next;
    }
    return undefined;
  }
  /** An offer whose Yes is recorded and whose start is not over: it is resumed, by its question's id, after a restart. */
  const pending = (q: Question | undefined): boolean => q?.offer?.stage === "accepted" || q?.offer?.stage === "starting";

  /**
   * Send the window to the game and wait for the game's word that it is open. `endsMs`: when it is to close (the
   * question's deadline). Its `seconds` (bridge 10; 1 to 3600, always sent) are counted from that deadline right before
   * the send, after the lease's preflight: a deadline already over sends nothing. Opened only while this service holds
   * the lease, since a window opened without it never answers, and the game refuses one itself on a process that holds
   * no live lease (`leaseOpens=1`). Counted open only once the game's result says ok: a failed result, or none in time
   * (then it is closed again), throws one sentence, and nothing is open. Answers when it closes, the lease token it was
   * opened under and the process it opened on.
   */
  async function sendAsk(player: string, id: string, kind: AskKind | "ok", title: string, text: string, choices: readonly string[] | undefined, endsMs: number, signal?: AbortSignal): Promise<WindowMark> {
    await need("ask", signal);
    if (kind === "ok") {
      // an older bridge refuses the kind: never sent to find out
      const info = await bridgeInfo(signal);
      if (info && !asksOk(info)) throw new Refusal(speaksRequired(info) ? `a message with an OK button needs bridge ${BRIDGE_ANSWERS_SINCE.askOk}; the game runs ${bridgeName(info)}: update the game's scripts` : requiredSentence(info), 4);
    }
    const held = await windowLease(player, signal);
    // counted now, after the preflight: a slow preflight never opens a window past the deadline
    const now = Date.parse(d.iso());
    const seconds = windowSeconds(endsMs, now);
    if (seconds < 1) throw new Refusal("no window was opened: its time was over before it could be sent", 4);
    const ends = new Date(now + seconds * 1000).toISOString();
    const reply = await d.bridge("ask", { player, ask: id, kind, title: forGameChat(title), text: forGameChat(text), choices: choices?.map(forGameChat).join("|"), seconds }, signal);
    if (!reply.ok) throw new Refusal(`the bridge refused ask: ${reply.text || "no reason given"}`, 4);
    const ev = await d.waitResult(reply.id, d.resultWaitMs, signal);
    if (!ev) {
      // not known to be open: closed again, so that no window is up that this service does not count
      await closeAsk(player, id, signal);
      throw new Refusal(`no window was opened: the game did not confirm it within ${Math.round(d.resultWaitMs / 1000)} s, and it was closed again`, 4);
    }
    if (ev.ok === false) {
      const detail = (ev.detail ?? "").trim();
      const reason = windowRefusal(player, detail, held?.where);
      // The game can also report an exception after it opened a window.
      if (
        detail.startsWith("the window could not be opened") ||
        detail === "the window could not be given its time; closed again" ||
        detail === "player offline: not connected and in the world when the verb ran; nothing done" ||
        saysNoLeaseWindow(detail) ||
        detail.endsWith(HANDBACK_CLEANING)
      ) {
        throw new WindowNotOpened(reason, 4);
      }
      throw new Refusal(reason, 4);
    }
    return { ends, ...(held ? { lease: held.lease, ...(held.pid !== undefined ? { pid: held.pid } : {}) } : {}) };
  }

  /** The game's refusal of a window (`ask`, `narrate how=timer`) in one sentence: a handback clean runs, no live lease, or its own words. */
  function windowRefusal(player: string, detail: string | undefined, where?: string): string {
    const said = (detail ?? "").trim();
    if (said.endsWith(HANDBACK_CLEANING)) return handbackCleaningSentence(player);
    if (saysNoLeaseWindow(said)) return noLeaseSentence(player, where);
    return `the window was not opened: ${said || "no reason given"}`;
  }

  /** What a window is opened under (the lease token, the process), or a refusal in one sentence when the lease is not held (nothing is sent). */
  async function windowLease(player: string, signal?: AbortSignal): Promise<WindowHeld | undefined> {
    if (!d.windowLease) return undefined;
    try {
      return await d.windowLease(player, signal);
    } catch (e) {
      if (e instanceof Refusal) throw e;
      throw new Refusal(e instanceof Error ? e.message : String(e), 4);
    }
  }

  /**
   * Close every window of a question in the game (`ask action=close`, bridge 10). `certain` only when the game confirmed
   * it (`closed ask=…`, `no window ask=…`, or the player is not in the game: the logout closed it); a close that timed out
   * or was refused may have left the window up. Never throws: answers what the game said, and logs a close the game refused
   * (`quiet`: not, for a window the game closed by itself, whose close is only a courtesy). Each close's request id is kept
   * (`sent`), so that a confirmed close this service did not send is told apart (gm.ts, `closedInGame`).
   */
  async function closeAsk(player: string, id: string, signal?: AbortSignal, quiet = false): Promise<{ certain: boolean; said: string }> {
    const failed = (why: string) => {
      if (!quiet) console.warn(`[swg-gamemaster] the windows of question ${id} could not be closed: ${why}`);
      return { certain: false, said: `not closed: ${why}` };
    };
    try {
      const request = d.newId();
      sent.add(request);
      const reply = await d.bridge("ask", { id: request, player, ask: id, action: "close" }, signal);
      sent.add(reply.id);
      if (!reply.ok) {
        if (/offline/i.test(reply.text)) return { certain: true, said: `no window ask=${id} (${player} is not in the game)` };
        return failed(reply.text || "no reason given");
      }
      const ev = await d.waitResult(reply.id, d.resultWaitMs, signal);
      if (!ev) return failed(`no result within ${Math.round(d.resultWaitMs / 1000)} s`);
      if (ev.ok === false) return closeCertain(ev.detail ?? "") ? { certain: true, said: ev.detail ?? "" } : failed(ev.detail || "no reason given");
      const said = ev.detail ?? "";
      return closeCertain(said) ? { certain: true, said } : failed(`the game answered ${said.slice(0, 120) || "nothing"}`);
    } catch (e) {
      return failed(e instanceof Error ? e.message : String(e));
    }
  }

  /** The answers of a list, checked: 2 to 8 lines, none with the separator. */
  function choicesArg(value: unknown): string[] {
    const list = Array.isArray(value) ? value : undefined;
    if (!list || list.length < 2 || list.length > ASK_CHOICES_MAX) throw new Refusal(`choices: a list of 2 to ${ASK_CHOICES_MAX} answers`);
    return list.map((raw, i) => {
      const choice = oneLine(raw, `choice ${i + 1}`, ASK_CHOICE_MAX);
      if (choice.includes("|")) throw new Refusal(`choice ${i + 1}: it cannot hold the character | (the game separates the answers with it)`);
      return choice;
    });
  }

  /** Who asks, as a question keeps it (`by`): the agent its token named, else the role and its client; "service" for the service's own. */
  const askedBy = (): string => {
    const c = callerNow();
    return c ? (c.agent?.name ?? (c.client ? `${c.role} (${c.client})` : c.role)) : "service";
  };

  /** Open a question and remember it, so that its answer, or no answer, is recorded. An offer's binding is kept with it before its window is sent (#500). */
  async function openQuestion(o: { player: string; kind: AskKind; title: string; text: string; choices?: string[]; minutes: number; purpose: Question["purpose"]; prefix: string; turn?: number; offer?: OfferBound }, signal?: AbortSignal): Promise<Question> {
    await need("ask", signal);
    const c = callerNow();
    const asked = d.iso();
    const q: Question = {
      id: `${o.prefix}-${d.newId()}`.slice(0, 40),
      player: o.player,
      kind: o.kind,
      title: o.title,
      text: o.text,
      ...(o.choices ? { choices: o.choices } : {}),
      asked,
      expires: new Date(Date.parse(asked) + o.minutes * 60_000).toISOString(),
      by: askedBy(),
      purpose: o.purpose,
      ...((o.turn ?? c?.turn) !== undefined ? { turn: o.turn ?? c?.turn } : {}),
      state: "open",
      ...(o.offer ? { offer: o.offer } : {}),
    };
    if (!ASK_ID.test(q.id)) throw new Refusal("the question's id could not be made");
    // Remembered before it is sent: its answer cannot arrive before the record does, and a stop between the two leaves
    // a record the sweep ends, never a window the service does not know.
    await saveQuestion(q);
    await updateList<OpenEntry>(ASK_OPEN, (list) => [...list.filter((e) => e.id !== q.id), { id: q.id, player: q.player.toLowerCase(), expires: q.expires }]);
    await updateList<string>(ASK_INDEX, (list) => [...list.filter((id) => typeof id === "string"), q.id].slice(-ASK_INDEX_MAX));
    try {
      // the window's time is the question's: it closes in the game when "no answer" is recorded here
      const mark = await sendAsk(q.player, q.id, q.kind, q.title, q.text, q.choices, Date.parse(q.expires), signal);
      const kept = { ...(mark.ends ? { ends: mark.ends } : {}), ...(mark.lease !== undefined ? { lease: mark.lease } : {}), ...(mark.pid !== undefined ? { pid: mark.pid } : {}) };
      Object.assign(q, kept);
      await moveQuestion(q.id, (was) => ({ ...was, ...kept }));
    } catch (e) {
      await moveQuestion(q.id, (was) => ({ ...was, state: "no_answer", ended: d.iso(), said: `never asked: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300) }));
      await forgetOpen(q.id);
      await updateList<string>(ASK_INDEX, (list) => list.filter((id) => id !== q.id));
      throw e;
    }
    d.record({ t: asked, id: q.id, tool: "ask", player: q.player, detail: `asked ${q.player} (${q.kind}): ${q.text.length > 120 ? `${q.text.slice(0, 120)}…` : q.text}`, ok: true, undoable: false });
    return q;
  }

  /** Who is told that a story's offer ended (offers.ts): its Yes starts the story, anything else rests the player. */
  let offerEnded: ((q: Question) => Promise<void>) | undefined;

  /** A question has ended: tell whoever it was for. Never throws. */
  async function ended(q: Question): Promise<void> {
    if (q.purpose.startsWith("offer:")) {
      try {
        await offerEnded?.(q);
      } catch (e) {
        console.error(`[swg-gamemaster] the end of offer ${q.id} was not handled: ${e instanceof Error ? e.message : String(e)}`);
      }
      return;
    }
    // a reporter's "what happened?": their words go into the report's ticket
    const report = /^report:(\d+)$/.exec(q.purpose)?.[1];
    if (report) {
      try {
        await deskOf(d.settings)?.reason(Number(report), { how: q.state === "answered" ? "answered" : q.state === "closed" ? "closed" : "no_answer", ...(q.said ? { said: q.said } : {}) }, q.player);
      } catch (e) {
        console.error(`[swg-gamemaster] the reason for ticket ${report} was not recorded: ${e instanceof Error ? e.message : String(e)}`);
      }
      return;
    }
    const ticket = /^ticket:(\d+)$/.exec(q.purpose)?.[1];
    if (!ticket) return;
    try {
      await deskOf(d.settings)?.answered(Number(ticket), q.state === "answered" ? (q.answer === "yes" ? "yes" : "no") : q.state === "closed" ? "closed" : "no_answer", q.player);
    } catch (e) {
      console.error(`[swg-gamemaster] the answer to ticket ${ticket}'s question was not recorded: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Told after any question of this server ended and left the open list (gm.ts: a reward's window held back by it opens). */
  const questionEnded: Array<(q: Question) => Promise<unknown>> = [];

  /** Tell whoever the question was for, then take it off the open list, unless it is an offer whose start is not over (it is resumed). */
  async function close(q: Question): Promise<void> {
    await ended(q);
    if (!pending(await loadQuestion(q.id))) await forgetOpen(q.id);
    for (const fn of questionEnded) {
      try {
        await fn(q);
      } catch (e) {
        console.error(`[swg-gamemaster] the end of question ${q.id} was not passed on: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  /** Is this answer to an offer's window the speaker's own (#500): the object id of the character who said the word, the yes/no window, and a time within the question's life. */
  function offerAnswer(q: Question, ev: AgentEvent): boolean {
    const at = Date.parse(ev.ts);
    return !!q.offer && ev.oid === q.offer.speaker && ev.kind === "yesno" && Number.isFinite(at) && at >= Date.parse(q.asked) - ANSWER_EARLY_MS && at <= Date.parse(q.expires);
  }

  /** The questions an answer came for after they ended: each is logged once. */
  const warnedLate = new Set<string>();

  /** The request ids of the closes this service sent (windows.ts `SentCloses`). */
  const sent = new SentCloses();

  /**
   * The answers the event intake has read and not recorded yet, by question id (gm.ts hands each read on at once, and
   * records them in turn): before a question ends with no answer, one already read wins (`reconcile`).
   */
  const inbox = new Map<string, AgentEvent>();
  const INBOX_MAX = 1000;
  /** The intake read these events: their answers are kept until recorded. Synchronous: called before anything is awaited. */
  function heard(events: readonly AgentEvent[]): void {
    for (const ev of events) {
      if (ev.type !== "answer" || !ev.id || !ASK_ID.test(ev.id) || ev.id.startsWith("rc-") || inbox.has(ev.id)) continue;
      inbox.set(ev.id, ev);
      if (inbox.size > INBOX_MAX) inbox.delete(inbox.keys().next().value as string);
    }
  }

  /**
   * An answer to this question the game already wrote wins over "no answer": what is in the events file is read (and
   * handed to the intake), and an answer read and not recorded yet is recorded now. Answers whether the question is no
   * longer open.
   */
  async function reconcile(id: string): Promise<boolean> {
    await d.pump?.().catch(() => undefined);
    const ev = inbox.get(id);
    if (!ev) return false;
    await answered(ev);
    return (await loadQuestion(id))?.state !== "open";
  }

  /** The game reported an answer: record it with its question. A story's choice is not kept here (storyrun.ts reads the same event). Never throws. */
  async function answered(ev: AgentEvent): Promise<void> {
    try {
      await recordAnswer(ev);
    } finally {
      if (ev.id && inbox.get(ev.id) === ev) inbox.delete(ev.id);
    }
  }

  async function recordAnswer(ev: AgentEvent): Promise<void> {
    try {
      if (!ev.id || !ASK_ID.test(ev.id)) return;
      const q = await loadQuestion(ev.id);
      if (!q) return;
      if (q.state !== "open") {
        // the game answers only a window that is still in its time and under its lease: this should not happen any more
        if (!warnedLate.has(q.id)) {
          warnedLate.add(q.id);
          if (warnedLate.size > 500) warnedLate.delete(warnedLate.values().next().value as string);
          console.warn(`[swg-gamemaster] an answer came for question ${q.id}, which this service had already ended (${q.state}${q.endedBy ? `, ${WINDOW_END_WORDS[q.endedBy]}` : ""}); it is kept in the events and not recorded`);
        }
        return;
      }
      // an answer is the player's the window was opened for: one that names nobody, or another character, is not recorded
      if (!ev.player || ev.player.trim().toLowerCase() !== q.player.toLowerCase()) return;
      // an offer's: from the character who said the word, to its yes/no window, in its time (#500)
      if (q.offer && !offerAnswer(q, ev)) return;
      const answer = ev.answer ?? "closed";
      const at = d.iso();
      // one store step that only one answer wins: a second answer, or the sweep, read the same open question and moves nothing
      const done = await moveQuestion(q.id, (was) =>
        was.state !== "open"
          ? undefined
          : answer === "closed"
            ? { ...was, state: "closed", ended: at }
            : {
                ...was,
                state: "answered",
                answer,
                ...(ev.index !== undefined ? { index: ev.index } : {}),
                ...(ev.text !== undefined ? { said: ev.text.slice(0, 200) } : {}),
                ended: at,
                // an offer's Yes is recorded as accepted in the same step: a stop after it resumes the start
                ...(was.offer && answer === "yes" ? { offer: { ...was.offer, stage: "accepted" as const, accepted: at } } : {}),
              },
      );
      if (done) await close(done);
    } catch (e) {
      console.error(`[swg-gamemaster] an answer was not recorded: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** What is kept of a question's window: its end in the game, its lease token and its process (windows.ts). */
  const markOf = (q: Question): WindowMark => ({ ends: q.ends ?? q.expires, ...(q.lease ? { lease: q.lease } : {}), ...(q.pid !== undefined ? { pid: q.pid } : {}) });

  /**
   * Whether a question of this server is open for the player now (its window up, its time not over; one being closed
   * whose close the game has not confirmed may be up too): one read of the open list. Never throws.
   */
  async function askOpenFor(player: string): Promise<boolean> {
    try {
      const who = player.toLowerCase();
      const now = Date.parse(d.iso());
      for (const e of await openEntries()) {
        if (e.player !== who) continue;
        const q = await loadQuestion(e.id);
        if (q?.state === "open" && !windowGone(markOf(q), now, d.leaseEpoch)) return true;
      }
    } catch {
      // the store could not be read: nothing is known to be open
    }
    return false;
  }

  /** The player's questions that are open now (#500: a walk away from a character is kept against its open offer). */
  async function openFor(player: string): Promise<Question[]> {
    const who = player.toLowerCase();
    const out: Question[] = [];
    for (const e of await openEntries()) {
      if (e.player !== who) continue;
      const q = await loadQuestion(e.id);
      if (q?.state === "open") out.push(q);
    }
    return out;
  }

  /**
   * Record "no answer" for every question whose time is over: the game sends nothing when a player logs out with the
   * window open. A question whose close the game has not confirmed is closed again. An offer whose Yes was recorded and
   * whose start a stop cut short is resumed (#500). Called by the clock and whenever an answer is read. Never throws.
   */
  async function sweepAsks(): Promise<number> {
    let over = 0;
    try {
      const now = Date.parse(d.iso());
      for (const e of await openEntries()) {
        const q = await loadQuestion(e.id);
        if (q?.state === "open") {
          // its time is over, or the game closed its window at the end of the lease it was opened under (windows.ts)
          const gone = windowGone(markOf(q), now, d.leaseEpoch);
          const how = gone ?? q.closing?.how;
          if (!how) continue;
          if ((await endQuestion(q.id, how)).ended) over += 1;
        } else if (pending(q)) await close(q as Question);
        else await forgetOpen(e.id);
      }
    } catch (e) {
      console.error(`[swg-gamemaster] questions could not be looked at: ${e instanceof Error ? e.message : String(e)}`);
    }
    return over;
  }

  /**
   * Whether the game has certainly closed the window by itself for this end, whatever a close of ours answers: its time
   * (the game closes it then), a login or a planet change, a handback clean, or the end of the lease of the process it
   * was opened on. The galaxy's lease token (its process not known) or the service's own decision needs the game's
   * confirmation of the close.
   */
  const closedByGame = (q: Question, how: WindowEnd, now: number): boolean =>
    how === "login" || how === "clean" || (how === "time" && windowGone({ ends: q.ends ?? q.expires }, now, undefined) === "time") || (how === "lease" && q.pid !== undefined);

  /**
   * End an open question with no answer, the service's own decision (its time, its lease, a login, a clean, a close an
   * agent asked for) or one the game made (`unknown`: a confirmed close this service did not send): an answer the game
   * already wrote wins (`reconcile`); every window of it is closed in the game (`ask action=close`), except after a
   * handback clean or a close already confirmed, which closed it (a clean also took the observer that would answer the
   * close away); then whoever it was for is told. When the game did not close it by itself and does not confirm the
   * close, the question stays open and "closing" (an answer still counts), and the clock sends the close again. A first close
   * of an agent's (`service`) that finds no window records `unknown`: something else closed it, and nothing says what.
   * Answers whether this call ended it, and what the game said of the close.
   */
  async function endQuestion(id: string, how: WindowEnd): Promise<{ ended: boolean; said?: string }> {
    const q = await loadQuestion(id);
    if (q?.state !== "open") return { ended: false };
    if (await reconcile(q.id)) return { ended: false };
    let said: string | undefined;
    if (how !== "clean" && how !== "unknown") {
      const byGame = closedByGame(q, how, Date.parse(d.iso()));
      const shut = await closeAsk(q.player, q.id, undefined, byGame);
      said = shut.said;
      if (!shut.certain && !byGame) {
        await moveQuestion(q.id, (was) => (was.state === "open" && !was.closing ? { ...was, closing: { at: d.iso(), how } } : undefined));
        return { ended: false, said };
      }
      // an agent's first close that found nothing open: the window was closed in the game by something this service did not
      // see (a close sent again finds nothing because an earlier one of its own, unconfirmed, closed it)
      if (how === "service" && !q.closing && /^no window ask=\S+$/.test(said.trim())) how = "unknown";
    }
    // an answer that came in while the close was on its way still wins
    if (await reconcile(q.id)) return { ended: false, ...(said !== undefined ? { said } : {}) };
    const done = await moveQuestion(q.id, (was) => {
      if (was.state !== "open") return undefined;
      const { closing: _closing, ...rest } = was;
      return { ...rest, state: "no_answer", ended: d.iso(), ...(how !== "time" ? { endedBy: how } : {}) };
    });
    if (!done) return { ended: false, ...(said !== undefined ? { said } : {}) };
    await close(done);
    return { ended: true, ...(said !== undefined ? { said } : {}) };
  }

  /**
   * The game confirmed a close of this question's windows that this service did not send (a close typed at the game's
   * console): an open question ends with no answer, its reason `unknown`. Never throws.
   */
  async function closedInGame(id: string): Promise<boolean> {
    try {
      return (await endQuestion(id, "unknown")).ended;
    } catch (e) {
      console.error(`[swg-gamemaster] a close of question ${id} in the game was not recorded: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  /**
   * The game closed every window of this player opened before `at` (a login: the logout dropped them, or a planet change
   * closed them; a handback clean): each open question of theirs asked before it ends with no answer. Never throws.
   */
  async function windowsGone(player: string, at: string, how: "login" | "clean"): Promise<number> {
    let n = 0;
    try {
      const who = player.toLowerCase();
      const when = Date.parse(at);
      for (const e of await openEntries()) {
        if (e.player !== who) continue;
        const q = await loadQuestion(e.id);
        if (q?.state !== "open" || !(Date.parse(q.asked) < when)) continue;
        if ((await endQuestion(q.id, how)).ended) n += 1;
      }
    } catch (e) {
      console.error(`[swg-gamemaster] the windows of ${player} could not be looked at: ${e instanceof Error ? e.message : String(e)}`);
    }
    return n;
  }

  /** ask: an agent's question to a player in a window, and its answer. */
  async function ask(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const action = oneOf(p.action ?? "open", ASK_ACTIONS, "action");
    if (action === "list") {
      await sweepAsks();
      const now = Date.parse(d.iso());
      const all = (await Promise.all((await index()).map(loadQuestion))).filter((q): q is Question => q !== undefined && q.purpose === "agent");
      return all.length ? all.reverse().slice(0, 20).map((q) => questionLine(q, now)).join("\n") : "(no questions asked lately)";
    }
    if (action === "close") return closeQuestion(p, signal);
    if (action === "answer") {
      if (typeof p.id !== "string" || !ASK_ID.test(p.id.trim())) throw new Refusal("id: the question's id, as action=open gave it");
      const id = p.id.trim();
      const seconds = wholeIn(p.wait_seconds, "wait_seconds", 0, ASK_WAIT_MAX_S, ASK_WAIT_DEFAULT_S);
      const deadline = Date.parse(d.iso()) + seconds * 1000;
      for (;;) {
        if (signal?.aborted) throw new Refusal("aborted");
        await d.pump?.(signal).catch(() => undefined);
        await sweepAsks();
        const q = await loadQuestion(id);
        if (!q) throw new Refusal(`no question ${id} (ask action=list shows them)`);
        const now = Date.parse(d.iso());
        if (q.state !== "open" || now >= deadline) return questionLine(q, now);
        await d.sleep(250);
      }
    }
    const player = playerArg(p.player);
    const kind = oneOf(p.kind ?? "yesno", ASK_KINDS, "kind");
    const text = block(p.text, "text (the question)", ASK_TEXT_MAX);
    const title = p.title === undefined || p.title === null || p.title === "" ? "" : oneLine(p.title, "title", ASK_TITLE_MAX);
    const choices = kind === "list" ? choicesArg(p.choices) : undefined;
    if (kind !== "list" && p.choices !== undefined && p.choices !== null) throw new Refusal("choices are for kind=list");
    const minutes = wholeIn(p.minutes, "minutes", 1, ASK_MINUTES_MAX, ASK_MINUTES_DEFAULT);
    const q = await openQuestion({ player, kind, title, text, ...(choices ? { choices } : {}), minutes, purpose: "agent", prefix: "qa" }, signal);
    return [
      `question ${q.id} is open in a window for ${player}: ${kind === "yesno" ? "yes or no" : kind === "list" ? choices?.map((c, i) => `${i + 1}. ${c}`).join("; ") : "a line of text"}.`,
      `Read the answer with ask action=answer id=${q.id} (it waits). When the player closes the window that is the answer "closed"; with no answer in ${minutes} minute(s) the game closes the window and "no answer" is recorded. It is "no answer" sooner when the player logs out or changes planet, or the game master's lease ends: the game closes the window then and says nothing. ask action=close id=${q.id} ends it yourself when it no longer matters.`,
      "journalled (not undoable)",
    ].join("\n");
  }

  /**
   * ask action=close: end an agent's open question before its answer or its time (#596). Its windows are closed in the game
   * (`ask action=close`), and it is recorded as "no answer" only when the game confirms the close (`closed ask=…` or
   * `no window ask=…`, windows.ts `closeCertain`); otherwise it stays open and "closing" (an answer still counts) and the
   * clock sends the close again. An answer the game already wrote wins. A ticket's, a report's or an offer's question ends
   * with what it belongs to, never here; another agent's question is closed only by who asked it, or an operator.
   */
  async function closeQuestion(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    if (typeof p.id !== "string" || !ASK_ID.test(p.id.trim())) throw new Refusal("id: the question's id, as action=open gave it");
    const id = p.id.trim();
    const q = await loadQuestion(id);
    if (!q) throw new Refusal(`no question ${id} (ask action=list shows them)`);
    if (q.purpose !== "agent") {
      const owner = q.purpose.startsWith("ticket:") ? `ticket ${q.purpose.slice(7)}` : q.purpose.startsWith("report:") ? `the report of ticket ${q.purpose.slice(7)}` : "a story a character offered";
      throw new Refusal(`question ${id} belongs to ${owner}, not to this tool: it ends with what it belongs to`);
    }
    // only who asked it closes it; an operator (or a person behind the call) closes any (#596)
    const c = callerNow();
    if (c && c.role !== OPERATOR_ROLE && c.person === undefined && q.by !== askedBy()) throw new Refusal(`question ${id} was asked by ${q.by}, not by ${askedBy()}: only who asked it, or an operator, closes it, and nothing was sent`);
    if (q.state !== "open") return `nothing was sent: ${questionLine(q, Date.parse(d.iso()))}`;
    await need("ask", signal);
    const r = await endQuestion(id, "service");
    const after = (await loadQuestion(id)) ?? q;
    const now = Date.parse(d.iso());
    if (r.ended) {
      d.record({ t: d.iso(), id, tool: "ask", player: q.player, detail: `closed question ${id} of ${q.player}${after.endedBy === "unknown" ? " (it was already closed in the game)" : ""}`, ok: true, undoable: false });
      return `${questionLine(after, now)}
journalled (not undoable)`;
    }
    if (after.state !== "open") return `it ended before the close: ${questionLine(after, now)}`;
    return `the close of question ${id} was sent, but the game has not confirmed it (${r.said ?? "no answer"}): the question stays open and an answer still counts; the close is sent again every minute until the game confirms it or the question's time is over`;
  }

  /** A story a character offers (#500): the yes/no window, opened as the service's own question with the purpose that names the offer. */
  function openOffer(o: { player: string; title: string; text: string; minutes: number; purpose: `offer:${string}`; prefix: string; offer: OfferBound }, signal?: AbortSignal): Promise<Question> {
    return asService(() => openQuestion({ ...o, kind: "yesno" }, signal));
  }

  /**
   * Move an offer's question from one of `from` to the binding `to` adds, in one store step that only one caller wins
   * (#500): undefined when it stood elsewhere, or another caller moved it first.
   */
  function moveOffer(id: string, from: readonly OfferBound["stage"][], to: Partial<OfferBound>): Promise<Question | undefined> {
    return moveQuestion(id, (q) => (q.offer && from.includes(q.offer.stage) ? { ...q, offer: { ...q.offer, ...to } } : undefined));
  }

  /**
   * A message with an OK button and nothing to answer (bridge 8), such as why a story a player said Yes to could not
   * start. Nothing is kept: its answer event names no question of this server. Not sent to a game that cannot show one.
   */
  async function notice(player: string, title: string, text: string, signal?: AbortSignal): Promise<boolean> {
    const info = await bridgeInfo(signal).catch(() => undefined);
    if (!info || !hasVerb(info, "ask") || !asksOk(info)) return false;
    try {
      await sendAsk(player, `qn-${d.newId()}`.slice(0, 40), "ok", title, text, undefined, Date.parse(d.iso()) + NOTICE_WINDOW_S * 1000, signal);
      return true;
    } catch {
      return false;
    }
  }

  // A ticket's "is it fixed?": a yes/no window when the game's bridge can ask, and undefined (the desk sends a tell) when it cannot.
  setTicketAsker(d.settings, async (ticket, player, question, signal) => {
    if ((await has("ask", signal)) !== true) return undefined;
    try {
      // The question is the support role's own words to the player, like its tell: it is not a change of a plan.
      // The turn that asked is kept: the player's answer wakes that lane.
      const turn = callerNow()?.turn;
      const q = await asService(() => openQuestion({ player, kind: "yesno", title: `Ticket ${ticket}`, text: question, minutes: ASK_MINUTES_DEFAULT, purpose: `ticket:${ticket}`, prefix: "qt", ...(turn !== undefined ? { turn } : {}) }, signal));
      return q.id;
    } catch {
      return undefined; // offline, or the window could not be opened: a tell reaches them later
    }
  });

  // A reporter's "what happened?", asked once in a text window when the /report carried no reason.
  setReasonAsker(d.settings, async (ticket, player, question, signal) => {
    if ((await has("ask", signal)) !== true) return { why: "this game's bridge cannot open a window" };
    try {
      const q = await asService(() => openQuestion({ player, kind: "text", title: `Your report (ticket ${ticket})`, text: question, minutes: ASK_MINUTES_DEFAULT, purpose: `report:${ticket}`, prefix: "qr" }, signal));
      return { id: q.id };
    } catch (e) {
      return { why: e instanceof Error ? e.message : String(e) };
    }
  });

  // ── waypoint ───────────────────────────────────────────────────────────────

  /** Remove a waypoint this game master gave: the undo of its journal entry. */
  function waypointUndo(entry: JournalEntry, signal?: AbortSignal): Promise<string> {
    const oid = entry.objects?.[0] ?? "";
    return d.asyncVerb("waypoint", { player: entry.player, action: "remove", oid }, { tool: "undo", player: entry.player, detail: `remove waypoint ${oid} (${entry.detail})`, undoable: false, undoes: entry.id }, signal);
  }

  /** player action=waypoint, waypoint_remove, waypoints: a waypoint in a character's datapad. */
  async function waypoint(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const player = playerArg(p.player);
    if (p.action === "waypoints") {
      await need("waypoint", signal);
      return d.readVerb("waypoint", { player, action: "list" }, signal);
    }
    if (p.action === "waypoint_remove") {
      if (typeof p.waypoint !== "string" || !OBJECT_ID.test(p.waypoint.trim())) throw new Refusal("waypoint: the waypoint's id, as action=waypoint gave it (journal shows it)");
      const oid = p.waypoint.trim();
      const journal = d.journal();
      const entry = journal.find((e) => e.tool === "waypoint" && e.player === player && e.objects?.includes(oid));
      // The game cannot tell a waypoint of ours from the player's own, so only one the journal knows is taken back.
      if (!entry) throw new Refusal(`${oid} is not a waypoint the journal says this game master gave ${player}: a player's own waypoints are never removed`);
      if (journal.some((e) => e.tool === "undo" && e.ok !== false && e.undoes === entry.id)) throw new Refusal(`waypoint ${oid} was already taken back`);
      await need("waypoint", signal);
      d.guardProtected(player, `taking a waypoint back from ${player}`);
      return waypointUndo(entry, signal);
    }
    const planet = oneOf(p.planet, CHRONICLE_PLANETS, "planet");
    const x = wholeIn(typeof p.x === "number" ? Math.round(p.x) : p.x, "x", -8000, 8000);
    const z = wholeIn(typeof p.z === "number" ? Math.round(p.z) : p.z, "z", -8000, 8000);
    const name = oneLine(p.name, "name (what the waypoint is called in the datapad)", WAYPOINT_NAME_MAX);
    const color = p.color === undefined || p.color === null || p.color === "" ? undefined : oneOf(p.color, WAYPOINT_COLORS, "color");
    await need("waypoint", signal);
    d.guardProtected(player, `a waypoint for ${player}`);
    return d.asyncVerb("waypoint", { player, action: "add", planet, x, z, name, color }, { tool: "waypoint", player, detail: `waypoint "${name}" at ${planet} ${x} ${z} for ${player}`, undoable: true }, signal);
  }

  // ── the login message ──────────────────────────────────────────────────────

  const kept = async (): Promise<LoginKept | undefined> => {
    try {
      const raw = await (await d.store()).kvGet(LOGIN_KEPT);
      return raw ? (JSON.parse(raw) as LoginKept) : undefined;
    } catch {
      return undefined;
    }
  };
  const arcSwitch = async (): Promise<boolean> => (await (await d.store()).kvGet(LOGIN_ARC).catch(() => undefined)) === "on";
  const who = (): string => {
    const c = callerNow();
    return c ? (c.agent?.name ?? c.person ?? c.role) : "service";
  };

  /** What the game shows at login now, read from the game. */
  async function readLogin(signal?: AbortSignal): Promise<{ set: boolean; text?: string }> {
    const reply = await d.bridge("motd", { action: "get" }, signal);
    if (!reply.ok) throw new Refusal(`the bridge refused motd: ${reply.text || "no reason given"}`, 4);
    const m = /^set=1 text=(.*)$/s.exec(reply.text);
    return m ? { set: true, text: m[1] ?? "" } : { set: false };
  }

  /** What the game said for the News page, kept a few seconds: the page reads again at every live tick. Forgotten when this service changes the message. */
  let lastRead: { at: number; game: { set: boolean; text?: string } } | undefined;
  const LOGIN_READ_KEEP_MS = 10_000;

  async function setLogin(text: string, source: string, signal?: AbortSignal): Promise<void> {
    lastRead = undefined;
    const reply = await d.bridge("motd", { action: "set", text }, signal);
    if (!reply.ok) throw new Refusal(`the bridge refused motd: ${reply.text || "no reason given"}`, 4);
    await (await d.store()).kvSet(LOGIN_KEPT, JSON.stringify({ text, at: d.iso(), by: who(), source } satisfies LoginKept));
    d.record({ t: d.iso(), id: reply.id, tool: "login_message", detail: `login message set: ${text.length > 120 ? `${text.slice(0, 120)}…` : text}`, ok: true, undoable: false });
  }

  async function clearLogin(signal?: AbortSignal): Promise<void> {
    lastRead = undefined;
    const reply = await d.bridge("motd", { action: "clear" }, signal);
    if (!reply.ok) throw new Refusal(`the bridge refused motd: ${reply.text || "no reason given"}`, 4);
    await (await d.store()).kvSet(LOGIN_KEPT, "");
    d.record({ t: d.iso(), id: reply.id, tool: "login_message", detail: "login message cleared", ok: true, undoable: false });
  }

  const SAVED = "The game saves this message itself (it is the game's own login message): it is still there after a restart, until it is cleared.";

  /** news action=login_read, login_set, login_clear. */
  async function loginMessage(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    if (p.action === "login_set") {
      const text = block(p.text, "text (the login message)", LOGIN_MESSAGE_MAX);
      await need("motd", signal);
      // Words for everyone who logs in, like a galaxy broadcast that stays: an agent's go out only with a person behind them.
      needsPerson(`the login message is shown to every player at every login, until it is cleared: "${text}"`);
      await setLogin(text, "hand", signal);
      return `the login message is set (${text.length} characters): every player reads it at login, and with /motd. ${SAVED} news action=login_clear takes it away.`;
    }
    await need("motd", signal);
    if (p.action === "login_clear") {
      await clearLogin(signal);
      return "the login message is cleared: the game shows its own welcome line at login again.";
    }
    const game = await readLogin(signal);
    const mine = await kept();
    return [
      game.set ? `the login message now: "${game.text}"` : "no login message is set: the game shows its own welcome line.",
      mine ? `this service last set it ${mine.at} (${mine.by}${mine.source.startsWith("arc:") ? ", for a running arc's phase" : ""}): "${mine.text}"${game.set && game.text !== mine.text ? " (the game shows another text: it was changed in the game)" : ""}` : "this service has not set one.",
      `the switch "show the running arc's phase as the login message" is ${(await arcSwitch()) ? "on" : "off"} (the News page).`,
      SAVED,
    ].join("\n");
  }

  /** The phase line a running arc puts into the login message, and the key that says which phase it is. */
  async function arcLine(): Promise<{ text: string; source: string } | undefined> {
    const store = await d.store();
    // the arc whose phase began last
    const run = (await store.listArcRuns(["running"])).sort((a, b) => b.phaseStarted.localeCompare(a.phaseStarted))[0];
    const arc = run ? await store.getContent(run.arc) : undefined;
    const phase = arc ? phasesOf(arc)[run?.phase ?? 0] : undefined;
    if (!run || !arc || !phase) return undefined;
    return { text: `${arc.title}: ${phase.title}.`.replace(/\s+/g, " ").slice(0, LOGIN_MESSAGE_MAX), source: `arc:${run.arc}:${run.phase}` };
  }

  /**
   * The switch "show the running arc's phase as the login message": set it when a phase begins,
   * clear it when no arc runs any more, and when the switch is turned off. Called by the clock
   * every minute and when the switch is moved. The arc and its phases were approved by a person,
   * and a person moved the switch: nobody is asked again. Never throws.
   */
  async function syncLogin(signal?: AbortSignal): Promise<string | undefined> {
    try {
      // switched off in the game: the message given back stays given back
      if (await d.leaseOff?.().catch(() => true)) return undefined;
      // switched on again: a message a person or an agent had set by hand is set again (the arc's comes back below)
      const back = await (await d.store()).kvGet(LOGIN_GIVEN_BACK);
      if (back) {
        await (await d.store()).kvSet(LOGIN_GIVEN_BACK, "");
        const was = JSON.parse(back) as LoginKept;
        if (!was.source.startsWith("arc:") && !(await kept()) && (await has("motd", signal)) === true) {
          await asService(() => setLogin(was.text, was.source, signal));
          return `the login message set by hand before the game master was switched off is set again: ${was.text}`;
        }
      }
      const on = await arcSwitch();
      const mine = await kept();
      const ours = mine?.source.startsWith("arc:") === true;
      if (!on && !ours) return undefined;
      // A message a person or an agent set by hand stands until it is cleared: the switch never writes over it.
      if (mine && !ours) return undefined;
      const want = on ? await arcLine() : undefined;
      if (want ? mine?.source === want.source : !ours) return undefined;
      if ((await has("motd", signal)) !== true) return undefined;
      if (want) {
        await asService(() => setLogin(want.text, want.source, signal));
        return `the login message shows the arc's phase: ${want.text}`;
      }
      await asService(() => clearLogin(signal));
      return "the login message of the arc is cleared";
    } catch (e) {
      console.error(`[swg-gamemaster] the login message could not be brought in line: ${e instanceof Error ? e.message : String(e)}`);
      return undefined;
    }
  }

  /**
   * The game master switched off in the game (#539, the protocol's off contract): the login message this service set is
   * cleared, and kept to be set again when it is switched on. Answers what was done, or why it could not be.
   */
  async function giveBackLogin(signal?: AbortSignal): Promise<{ done?: string; notDone?: string }> {
    const mine = await kept();
    if (!mine) return {};
    try {
      await (await d.store()).kvSet(LOGIN_GIVEN_BACK, JSON.stringify(mine));
      await asService(() => clearLogin(signal));
      return { done: `the login message this service set ("${mine.text.length > 60 ? `${mine.text.slice(0, 60)}…` : mine.text}") is cleared; it is set again when the game master is switched on` };
    } catch (e) {
      return { notDone: `the login message this service set could not be cleared: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  /** Move the switch. Turning it off clears a message the switch set. */
  async function setLoginArc(on: boolean, signal?: AbortSignal): Promise<string | undefined> {
    await (await d.store()).kvSet(LOGIN_ARC, on ? "on" : "off");
    return syncLogin(signal);
  }

  /** The login message for the News page. Never throws. */
  async function loginView(signal?: AbortSignal): Promise<LoginView> {
    const out: LoginView = { has: false, arc: await arcSwitch().catch(() => false) };
    const mine = await kept();
    if (mine) out.kept = mine;
    try {
      const info = await bridgeInfo(signal);
      if (!info) return { ...out, missing: "The game is not up, so its login message cannot be read or set now." };
      if (!hasVerb(info, "motd")) return { ...out, missing: `The login message cannot be set on this game: ${missingVerb("motd", info)}.` };
      const now = Date.parse(d.iso());
      if (!lastRead || now - lastRead.at > LOGIN_READ_KEEP_MS) lastRead = { at: now, game: await readLogin(signal) };
      return { ...out, has: true, game: lastRead.game };
    } catch (e) {
      return { ...out, missing: `The game's login message could not be read: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  // ── a world change's place on the planetary map ────────────────────────────

  /** Is the object's place on its planet's map? Undefined when the game did not say. */
  async function mapOn(planet: string, oid: string, signal?: AbortSignal): Promise<boolean | undefined> {
    try {
      const reply = await d.bridgeAt?.(planet, "map", { action: "check", scene: planet, oid }, signal);
      return reply?.ok ? /(?:^| )on=1(?: |$)/.test(reply.text) : undefined;
    } catch {
      return undefined;
    }
  }

  /** List a placed change on its planet's map, and look that it is there. Never throws: answers nothing when it is there, and otherwise what to say about it. */
  async function mapAdd(planet: string | undefined, oid: string | undefined, m: { name: string; category: string }, signal?: AbortSignal): Promise<string> {
    try {
      if (!planet || !oid || !d.bridgeAt) return "NOT on the map: the game gave no object to hang the place on";
      const info = await bridgeInfo(signal);
      if (info && !hasVerb(info, "map")) return `NOT on the map: ${missingVerb("map", info)}`;
      const reply = await d.bridgeAt(planet, "map", { action: "add", scene: planet, oid, name: m.name, category: m.category }, signal);
      if (!reply.ok) return `NOT on the map: ${reply.text}`;
      // The planet's map can be kept by another process: the game answers before it is there.
      return (await mapOn(planet, oid, signal)) === false ? `sent to the map as "${m.name}" (${categoryLabel(m.category)}), not there yet: looked at again in a minute` : "";
    } catch (e) {
      return `NOT on the map: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  /** Take a change's place off the map, before the change itself is taken out. Never throws. */
  async function mapRemove(planet: string | undefined, oid: string | undefined, signal?: AbortSignal): Promise<void> {
    try {
      if (!planet || !oid || !d.bridgeAt || (await has("map", signal)) !== true) return;
      await d.bridgeAt(planet, "map", { action: "remove", scene: planet, oid }, signal);
    } catch {
      // removing its object takes the place off the map as well
    }
  }

  /**
   * Each minute, for a change that is in the game: look at its place on the map, and put it back when the game no longer
   * has it. Never throws. `on`: whether the game has it after this look (undefined: not asked, or not answered);
   * `back`: what it did, when it put the place back.
   */
  async function mapKeep(planet: string | undefined, oid: string | undefined, m: { name: string; category: string } | undefined, signal?: AbortSignal): Promise<{ on?: boolean; back?: string }> {
    if (!m || !planet || !oid || (await has("map", signal).catch(() => undefined)) !== true) return {};
    const on = await mapOn(planet, oid, signal);
    if (on !== false) return on === undefined ? {} : { on };
    const said = await mapAdd(planet, oid, m, signal);
    return said ? { on: false } : { on: true, back: `put back on the map: "${m.name}" on ${planet}` };
  }

  return {
    bridgeInfo,
    /** Ask hello again on the next call: what it says changed in this run of the game (handback mode, #566). */
    forgetHello: () => {
      known = undefined;
    },
    /** One line about the bridge for `status`, and a warning line for each name the game does not reserve (#538). */
    async bridgeStatus(signal?: AbortSignal): Promise<string> {
      const info = await bridgeInfo(signal);
      return info ? [bridgeSummary(info), ...reservedWarnings(info).map((w) => `warning: ${w}`)].join("\n  ") : "unknown (the game does not answer)";
    },
    /** The bridge for the Now page: what it is, and what this service uses that it lacks. Undefined while the game is not up. */
    async bridgeView(
      signal?: AbortSignal,
    ): Promise<
      | {
          text: string;
          bridge: number;
          hello: boolean;
          protocol: number;
          eval?: boolean;
          /** bridge 10: what the game does with a template that has scripts of its own (`refuse`, unless the call keeps them). */
          scripted?: string;
          /** bridge 10: what a placed creature pays when a call does not say (loot none, the game's own XP). */
          payout?: { loot: string; xp: string };
          /** bridge 10: the game server that answered is in handback mode (no new work; handback action=resume ends it). */
          handbackMode?: boolean;
          /** bridge 10: handback action=clean is there. */
          handbackClean?: boolean;
          builder?: boolean;
          builderCredits?: boolean;
          verbs: string[];
          lacks: Array<{ verb: string; since: number; use: string }>;
          /** The bridge this service speaks, and whether the game runs it (bridge 10). */
          required: number;
          speaks: boolean;
          /** bridge 10's hello: the interests a character keeps, the reserved names. Its lease is not here: gm.ts adds the one last confirmed. */
          interestCap?: number;
          reserved?: { gm: boolean; support: boolean };
          /** Plain sentences of what is wrong and what to do: an older bridge, a name the game does not reserve (#538). */
          warnings: string[];
        }
      | undefined
    > {
      const info = await bridgeInfo(signal).catch(() => undefined);
      return info
        ? {
            text: bridgeSummary(info),
            bridge: info.bridge,
            hello: info.hello,
            protocol: info.protocol,
            ...(info.eval !== undefined ? { eval: info.eval } : {}),
            ...(info.scripted !== undefined ? { scripted: info.scripted } : {}),
            ...(info.payout ? { payout: info.payout } : {}),
            ...(info.handbackMode !== undefined ? { handbackMode: info.handbackMode } : {}),
            ...(info.handbackClean !== undefined ? { handbackClean: info.handbackClean } : {}),
            // left out when the game did not say (bridge 7 or older): the pages say "not known"
            ...(info.builder !== undefined ? { builder: info.builder } : {}),
            ...(info.builderCredits !== undefined ? { builderCredits: info.builderCredits } : {}),
            verbs: info.verbs,
            lacks: lacking(info),
            required: BRIDGE_REQUIRED,
            speaks: speaksRequired(info),
            ...(info.interestCap !== undefined ? { interestCap: interestCap(info) } : {}),
            ...(info.reserved ? { reserved: info.reserved } : {}),
            warnings: [...(speaksRequired(info) ? [] : [`${requiredSentence(info).replace(/^t/, "T")}.`]), ...reservedWarnings(info)],
          }
        : undefined;
    },
    need,
    needAnswer,
    has,
    ask,
    sendAsk,
    closeAsk,
    windowLease,
    windowRefusal,
    windowsGone,
    closedInGame,
    /** Whether this service sent the close of this request id itself (windows.ts `SentCloses`). */
    sentClose: (id: string | undefined) => sent.has(id),
    heard,
    askOpenFor,
    openFor,
    openOffer,
    moveOffer,
    notice,
    /** Set who is told that an offer's question ended (offers.ts). */
    onOfferEnded: (fn: (q: Question) => Promise<void>) => void (offerEnded = fn),
    /** Add who is told that any question ended (answered, closed, or its time over), after its own handler. */
    onQuestionEnded: (fn: (q: Question) => Promise<unknown>) => void questionEnded.push(fn),
    answered,
    sweepAsks,
    question: loadQuestion,
    waypoint,
    waypointUndo,
    loginMessage,
    loginView,
    setLoginArc,
    syncLogin,
    giveBackLogin,
    mapAdd,
    mapRemove,
    mapKeep,
  };
}

export type Verbs = ReturnType<typeof createVerbs>;
