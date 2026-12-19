/**
 * Two verbs of bridge 10 (docs/design/gm-bridge-protocol.md), as tools of the game master:
 *
 * - `effect` (#542): one of the game's own immediate storyteller effects (an explosion, an artillery strike, a smoke
 *   column), played once at a place or at a player for the players near it. The names are the game's: the rows of its
 *   storyteller table whose type is immediate_effect (`st_ie_...`), read from the game's data as the catalog reads it,
 *   never a list written here. Nothing stays in the world: the effect plays and is gone.
 * - `handback` (#540, #566): what the bridge left behind, so that its removal can be checked. Server-wide: whether
 *   the login message the bridge sets is there, and whether the game server is in handback mode. For one character: the
 *   bridge's scripts and objvars on them and on what their inventory and datapad hold, a page at a time (`from`). The
 *   agents' tool only reads. The operator's acts (the Setup page, never an agent): `clean` without a player first
 *   switches the game master off in the game (as the Setup page's switch does: no lease renewed, the world's changes
 *   given back), then puts every game server in handback mode, which ends its lease there too (each character there is
 *   cleaned, and every login or arrival after; each job ends in exactly one `handback` event, counted against what the
 *   game queued: `sweeps`); `resume` only ends handback mode: it leases nothing and attaches nothing again (observers
 *   come back at each character's next login, the lease when a person switches the game master on); `clean` with a
 *   player cleans that one character and answers once, when the job ends. bridge/README.md's uninstall steps point here.
 *
 * Everything goes through the functions it is given (the made-up game of the tests).
 */
import type { AgentEvent, BridgeMethod, BridgeReply, JournalEntry } from "./bridge.js";
import { Refusal } from "./parse.js";

/** The game's storyteller table, under the game's main folder: its immediate_effect rows are the effects the bridge plays. */
export const EFFECT_TABLE = "dsrc/sku.0/sys.server/compiled/game/datatables/item/master_item/storyteller_item.tab";
/** An effect's name, as the bridge takes it. */
export const EFFECT_NAME = /^st_ie_[a-z0-9_]{1,60}$/;
/** The effect files the bridge plays: a client effect or a particle appearance. */
export const EFFECT_FILE = /^(clienteffect\/[a-z0-9_/]{1,100}\.cef|appearance\/[a-z0-9_/]{1,100}\.prt)$/;
/** How far around the effect players see it, in metres: the bridge's default, least and most. */
export const EFFECT_RANGE = { default: 80, min: 16, max: 165 } as const;
/** How long the table read from the game is kept before it is read again. */
const EFFECTS_KEPT_MS = 10 * 60_000;

/** One immediate effect of the game's storyteller table. */
export interface GameEffect {
  name: string;
  file: string;
}

/**
 * The immediate effects of the game's storyteller table, from its tab-separated text: a header row of column names, a row
 * of types, then one row an item. Only rows of type immediate_effect whose name and file the bridge takes.
 */
export function parseEffectTable(text: string): GameEffect[] {
  const rows = text.split(/\r?\n/);
  const head = (rows[0] ?? "").split("\t");
  const nameAt = head.indexOf("name");
  const fileAt = head.indexOf("template_name");
  const typeAt = head.indexOf("type");
  if (nameAt < 0 || fileAt < 0 || typeAt < 0) return [];
  const out: GameEffect[] = [];
  for (const row of rows.slice(2)) {
    const cells = row.split("\t");
    const name = (cells[nameAt] ?? "").trim();
    const file = (cells[fileAt] ?? "").trim();
    // The client has its particle file, but the bridge 10 dev trial showed no visible effect.
    if (name === "st_ie_lava_fire") continue;
    if ((cells[typeAt] ?? "").trim() === "immediate_effect" && EFFECT_NAME.test(name) && EFFECT_FILE.test(file)) out.push({ name, file });
  }
  return out;
}

/** What `effect` at a place answered: `played=<name> file=<file> scene=<planet> x=<x> z=<z> players=<n>`. */
export function parsePlayedHere(text: string): { name: string; file: string; scene: string; x: number; z: number; players: number } | undefined {
  const m = /^played=(\S+) file=(\S+) scene=(\S+) x=(-?\d+) z=(-?\d+) players=(\d+)$/.exec(text.trim());
  return m ? { name: m[1] as string, file: m[2] as string, scene: m[3] as string, x: Number(m[4]), z: Number(m[5]), players: Number(m[6]) } : undefined;
}

/** What `effect` at a player said in its result: `played <name> (<file>) at <x> <z> on <planet> for <n> player(s) within <range> m`. */
export function parsePlayedAt(detail: string): { name: string; file: string; x: number; z: number; scene: string; players: number; range: number } | undefined {
  const m = /^played (\S+) \((\S+)\) at (-?\d+) (-?\d+) on (\S+) for (\d+) player\(s\) within (\d+) m$/.exec(detail.trim());
  return m ? { name: m[1] as string, file: m[2] as string, x: Number(m[3]), z: Number(m[4]), scene: m[5] as string, players: Number(m[6]), range: Number(m[7]) } : undefined;
}

/** What the bridge left server-wide (`handback` with no player): whether the login message it sets is there, and handback mode. */
export interface HandbackHere {
  motd: boolean;
  /** The game server that answered is in handback mode (GM bridge 10, #566). */
  mode: boolean;
  scene: string;
}

/** `motd=<0|1> mode=<0|1> scene=<scene>`. */
export function parseHandbackHere(text: string): HandbackHere | undefined {
  const m = /^motd=([01]) mode=([01]) scene=(\S*)$/.exec(text.trim());
  return m ? { motd: m[1] === "1", mode: m[2] === "1", scene: m[3] as string } : undefined;
}

/** What one game server answered `handback action=clean` or `action=resume` without a player. */
export interface HandbackModeSet {
  mode: boolean;
  /** clean: the characters there whose clean was queued. */
  queued?: number;
  scene: string;
}

/** `mode=1 lease=0 queued=<n> scene=<scene>` (clean: handback mode ended the lease there) or `mode=0 scene=<scene>` (resume). */
export function parseHandbackMode(text: string): HandbackModeSet | undefined {
  const on = /^mode=1 lease=0 queued=(\d+) scene=(\S*)$/.exec(text.trim());
  if (on) return { mode: true, queued: Number(on[1]), scene: on[2] as string };
  const off = /^mode=0 scene=(\S*)$/.exec(text.trim());
  return off ? { mode: false, scene: off[1] as string } : undefined;
}

/**
 * How a clean of one character ended (GM bridge 10, #566): `cleaned` with what is left, `stopped` with why (moved to
 * another game server, taken over by a newer clean, handback mode resumed or replaced, logged out), or `failed` with the error of a step
 * (caught in the game: the observer stays).
 */
export type HandbackClean =
  | {
      how: "cleaned";
      player: string;
      /** Objects of the inventory and datapad it took the bridge's scripts and objvars off, looked at, and checked after. */
      items: number;
      looked: number;
      checked: number;
      /** The objvars it keeps (invulnerable: the game's own GM command sets it too). */
      kept: string[];
      /** What is still there after the check, and how many more did not fit the answer. */
      left: HandbackItem[];
      more: number;
      observer: "detached" | "stays";
      /** Clean: nothing left, and the observer is off (the game's own ok). */
      ok: boolean;
    }
  | { how: "stopped" | "failed"; player: string; why: string };

/**
 * `handback <Name> cleaned: items=<n> looked=<n> checked=<n> kept=<invulnerable|none> left=<none|<oid>(scripts=… objvars=…),…[ (+<n> more)]>
 * observer=<detached|stays>`, `handback <Name> stopped: <why>` or `handback <Name> failed: <why>`. Undefined for words
 * this service does not read.
 */
export function parseHandbackClean(detail: string): HandbackClean | undefined {
  const t = detail.trim();
  const ended = /^handback (.+?) (stopped|failed): (.+)$/.exec(t);
  if (ended) return { how: ended[2] as "stopped" | "failed", player: ended[1] as string, why: ended[3] as string };
  const m = /^handback (.+?) cleaned: items=(\d+) looked=(\d+) checked=(\d+) kept=(\S+) left=(.+?) observer=(detached|stays)$/.exec(t);
  if (!m) return undefined;
  let leftText = m[6] as string;
  let more = 0;
  const over = / \(\+(\d+) more\)$/.exec(leftText);
  if (over) {
    more = Number(over[1]);
    leftText = leftText.slice(0, over.index);
  }
  const left: HandbackItem[] = [];
  if (leftText !== "none") {
    const parts = leftText.match(/\d+\(scripts=[^ )]* objvars=[^)]*\)/g) ?? [];
    if (parts.join(",") !== leftText) return undefined;
    for (const part of parts) {
      const one = /^(\d+)\(scripts=([^ )]*) objvars=([^)]*)\)$/.exec(part);
      if (one) left.push({ oid: one[1] as string, scripts: list(one[2] as string), objvars: list(one[3] as string) });
    }
  }
  const observer = m[7] as "detached" | "stays";
  return { how: "cleaned", player: m[1] as string, items: Number(m[2]), looked: Number(m[3]), checked: Number(m[4]), kept: list(m[5] as string), left, more, observer, ok: !left.length && !more && observer === "detached" };
}

/** A clean's end in lines a person reads. */
export function handbackCleanLines(c: HandbackClean): string[] {
  if (c.how !== "cleaned") {
    return c.how === "stopped"
      ? [`The clean of ${c.player} stopped: ${c.why}. Nothing says the character is clean: clean them again while they are online.`]
      : [`The clean of ${c.player} FAILED in the game: ${c.why}. The observer stays, so their next login on a game server in handback mode cleans them; or clean them again while they are online.`];
  }
  const out = [`${c.player}: the bridge's scripts and objvars taken off ${c.items} of the ${c.looked} objects of the inventory and datapad, and ${c.checked} checked after${c.kept.length ? `; kept: ${c.kept.join(", ")} (the game's own GM command sets it too)` : ""}.`];
  for (const item of c.left) out.push(`  still there: object ${item.oid}: ${item.scripts.length ? `scripts ${item.scripts.join(", ")}` : "no script of the bridge's"}; ${item.objvars.length ? `objvars ${item.objvars.join(", ")}` : "no objvar of the bridge's"}`);
  if (c.more) out.push(`  and ${c.more} more object(s) that did not fit the answer`);
  if (c.ok) out.push("Clean: nothing of the bridge is left on this character, and its observer is off. Until their next login no observer answers a read of them, so this is what the game master says of them.");
  else out.push(`NOT clean: ${c.left.length || c.more ? "something is still there" : "nothing is left, but"}${c.observer === "stays" ? `${c.left.length || c.more ? ", and " : " "}the observer stays on the character` : ""}. On the Setup page, clean them again while they are online. Handback mode also cleans characters when they log in or arrive.`);
  return out;
}

/** One game server's answer to clean or resume without a player, in a line. */
export function handbackModeLine(pid: string, set: HandbackModeSet | undefined, refused?: string): string {
  if (refused !== undefined) return `game server ${pid}: refused: ${refused || "no reason given"}`;
  if (!set) return `game server ${pid}: answered in words this service does not read`;
  return set.mode
    ? `${set.scene || `game server ${pid}`}: in handback mode, which ended the lease there (lease=0); the clean of ${set.queued ?? 0} character(s) there queued, and every login or arrival after is cleaned`
    : `${set.scene || `game server ${pid}`}: out of handback mode; the cleans still queued there stop. Nothing was leased or attached again: observers come back at each character's next login, and the lease when a person switches the game master on`;
}

/** One process's read, or why its handback state could not be read. */
export interface HandbackProcess {
  pid: string;
  scene: string;
  read?: HandbackHere;
  problem?: string;
}

/** One object of a character's inventory or datapad that carries the bridge's scripts or objvars. */
export interface HandbackItem {
  oid: string;
  scripts: string[];
  objvars: string[];
}

/** What the bridge left on one character (`handback` with a player): one page of their inventory and datapad. */
export interface HandbackPlayer {
  player: string;
  scripts: string[];
  objvars: string[];
  items: HandbackItem[];
  from: number;
  looked: number;
  more: boolean;
}

const list = (s: string): string[] => (s === "none" || s === "" ? [] : s.split("+"));

/**
 * `handback <Name>: scripts=<a+b|none> objvars=<invulnerable|none> items=<oid>(scripts=<…> objvars=<…>),…|none from=<n>
 * looked=<n> more=<0|1>`. Undefined for words this service does not read.
 */
export function parseHandbackPlayer(detail: string): HandbackPlayer | undefined {
  const m = /^handback (.+?): scripts=(\S+) objvars=(\S+) items=(.*) from=(\d+) looked=(\d+) more=([01])$/.exec(detail.trim());
  if (!m) return undefined;
  const items: HandbackItem[] = [];
  if (m[4] !== "none") {
    for (const part of (m[4] as string).match(/\d+\(scripts=[^ )]* objvars=[^)]*\)/g) ?? []) {
      const one = /^(\d+)\(scripts=([^ )]*) objvars=([^)]*)\)$/.exec(part);
      if (one) items.push({ oid: one[1] as string, scripts: list(one[2] as string), objvars: one[3] === "none" ? [] : (one[3] as string).split("+") });
    }
  }
  return { player: m[1] as string, scripts: list(m[2] as string), objvars: list(m[3] as string), items, from: Number(m[5]), looked: Number(m[6]), more: m[7] === "1" };
}

/** What is left on a character, in lines a person reads, ending with what to do about it. */
export function handbackPlayerLines(h: HandbackPlayer): string[] {
  const out = [
    `${h.player}: ${h.scripts.length ? `the bridge's scripts ${h.scripts.join(", ")} are attached` : "none of the bridge's scripts is attached"}; ${h.objvars.length ? `objvars ${h.objvars.join(", ")} set` : "none of the bridge's objvars is set"}`,
  ];
  if (h.items.length) for (const item of h.items) out.push(`  object ${item.oid}: ${item.scripts.length ? `scripts ${item.scripts.join(", ")}` : "no script of the bridge's"}; ${item.objvars.length ? `objvars ${item.objvars.join(", ")}` : "no objvar of the bridge's"}`);
  else out.push(`  objects ${h.from + 1} to ${h.from + h.looked} of the inventory and datapad: none carries the bridge's scripts or objvars`);
  if (h.more) out.push(`  more: the inventory and datapad hold more objects; the next page is handback player=${h.player.split(" ")[0]?.toLowerCase()} from=${h.from + h.looked}`);
  const clean = !h.scripts.length && !h.objvars.length && !h.items.length;
  // "nothing left" is said only of a whole read: the first page, and no more after it
  const whole = h.from === 0 && !h.more;
  if (clean && whole) out.push("Nothing of the bridge is left on this character.");
  else if (clean) {
    const unread = [h.from > 0 ? "the objects before this page were not read by this call" : "", h.more ? "the next page is not read yet" : ""].filter(Boolean).join(", and ");
    out.push(`Nothing of the bridge is on this character, nor on objects ${h.from + 1} to ${h.from + h.looked} of their inventory and datapad (this page). ${unread.charAt(0).toUpperCase()}${unread.slice(1)}: read every page before saying nothing is left.`);
  }
  else
    out.push(
      "On the Setup page, clean this character while they are online. The game cleans their inventory and datapad in steps, checks them again, then detaches the observer if the check is clean.",
    );
  return out;
}

const HANDBACK_STEPS = "On the Setup page, clean an online character, or start handback mode to switch off the game master and clean the characters on each game server. The game cleans each inventory and datapad in steps, checks them again, then detaches the observer if the check is clean. Handback mode also cleans characters when they log in or arrive. End handback mode stops queued cleans without taking a lease or reattaching observers. Observers come back at each character's next login, and the lease when a person switches the game master on.";

export function handbackHereLines(h: HandbackHere): string[] {
  return [
    h.motd
      ? `The login message is set (the objvar galaxyMessage on the Tatooine planet object, read on ${h.scene}). The bridge's motd sets it, and so does the game's own /setLoginMessage: news action=login_clear takes it out.`
      : `No login message is set (read on ${h.scene}).`,
    h.mode ? `${h.scene} is in handback mode and holds no lease.` : `${h.scene} is out of handback mode.`,
  ];
}

export interface BridgeTenDeps {
  bridge: (method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => Promise<BridgeReply>;
  /** The same, on the game server that runs this planet; throws when none does. */
  bridgeAt?: (scene: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => Promise<BridgeReply>;
  waitResult: (id: string, timeoutMs: number, signal?: AbortSignal) => Promise<AgentEvent | undefined>;
  resultWaitMs: number;
  need: (verb: BridgeMethod, signal?: AbortSignal) => Promise<void>;
  /** Refuses a change to a character the service keeps from every change (the owner's). */
  guardProtected: (player: string, what: string) => void;
  record: (e: JournalEntry) => JournalEntry;
  iso: () => string;
  now: () => number;
  /** The game's table, as text; undefined when it cannot be read (the game's folder is not known, the game is down). */
  readTable: (signal?: AbortSignal) => Promise<string | undefined>;
  /** The planets that have a game server now. Unset: not checked here (the bridge refuses a planet it does not run). */
  scenes?: (signal?: AbortSignal) => Promise<string[]>;
  /** The game server processes that run now, and a call to one of them: handback mode is each game server's own. */
  processes?: (signal?: AbortSignal) => Promise<Array<{ pid: string; scene: string }>>;
  bridgeOn?: (pid: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => Promise<BridgeReply>;
  /** The lease's last known processes, for a read when enumeration fails. */
  knownProcesses?: () => Promise<Array<{ pid: string; scene: string }>>;
  /**
   * Switch the game master off in the game, as the Setup page's switch does (gm.ts `switchOffInGame`): the lease's latch,
   * the setting, `lease action=off` to every game server, the world's changes given back. Its lines for the answer.
   * Handback mode is entered only after it: unset, handback mode is refused.
   */
  switchOff?: (why: string, signal?: AbortSignal) => Promise<string[]>;
  /** Tell the lease which game server process is in handback mode (no renewal is sent there), or no longer is. */
  setHandback?: (pid: string, on: boolean) => void;
}

/** How long the operator's clean of one character is waited for: it walks the inventory a little at a time. */
export const HANDBACK_CLEAN_WAIT_MS = 60_000;

/**
 * How long handback mode's jobs on one game server are waited for before what is missing is named (#566): two minutes,
 * and five seconds for each character it queued. The game starts ten characters' jobs a second, and all the jobs of one
 * game server together look at no more than 400 objects or containers a second, so a character of 1,000 objects (two
 * walks: the clean and the check) takes its process five seconds at the most when it runs alone.
 */
export const handbackWaitMs = (queued: number): number => 120_000 + 5_000 * Math.max(0, queued);

/** One game server's handback mode, from its answer to `clean`: how many jobs the game queued, and the `handback` events of those jobs. */
export interface HandbackSweep {
  /** The id of the call that set the mode there: each of its jobs' events carries it. */
  id: string;
  pid: string;
  scene: string;
  queued: number;
  at: string;
  /** The wait after which what is missing is named (handbackWaitMs). */
  waitMs: number;
  /** Each queued job's one event (how=planet), by character; and the cleans of logins and arrivals after (how=login). */
  ends: Map<string, HandbackClean>;
  logins: Map<string, HandbackClean>;
}

/** What one game server's handback mode came to so far, for the Setup page and the read. */
export interface HandbackSweepView {
  id: string;
  pid: string;
  scene: string;
  queued: number;
  at: string;
  waitS: number;
  cleaned: number;
  /** Cleaned, but something stays (or the observer does). */
  notClean: number;
  stopped: number;
  failed: number;
  /** Queued jobs that have not ended in an event yet; `late` once the wait is over. */
  missing: number;
  late: boolean;
  logins: number;
  lines: string[];
}

/** One game server's handback mode, in lines: the jobs counted against what the game queued, and what is unaccounted for. */
export function sweepView(w: HandbackSweep, now: number): HandbackSweepView {
  const ends = [...w.ends.values()];
  const cleaned = ends.filter((c) => c.how === "cleaned" && c.ok).length;
  const notClean = ends.filter((c) => c.how === "cleaned" && !c.ok).length;
  const stopped = ends.filter((c) => c.how === "stopped").length;
  const failed = ends.filter((c) => c.how === "failed").length;
  const missing = Math.max(0, w.queued - ends.length);
  const late = now - Date.parse(w.at) >= w.waitMs;
  const waitS = Math.round(w.waitMs / 1000);
  const where = `${w.scene || `game server ${w.pid}`} (game server ${w.pid}, handback ${w.id})`;
  const lines = [`${where}: ${ends.length} of the ${w.queued} queued clean(s) ended: ${cleaned} clean, ${notClean} not clean, ${stopped} stopped, ${failed} failed${w.logins.size ? `; and ${w.logins.size} login(s) or arrival(s) cleaned since` : ""}.`];
  for (const c of ends) if (!(c.how === "cleaned" && c.ok)) lines.push(`  ${c.player}: ${c.how === "cleaned" ? "not clean (something stays, or the observer does)" : `${c.how}: ${c.why}`}`);
  if (missing && late) lines.push(`  UNACCOUNTED FOR: ${missing} queued clean(s) gave no handback event within ${waitS} s of ${w.at}. The game does not say whose; read each character online on ${w.scene || "it"} (handback player=<name>) to see what is left.`);
  else if (missing) lines.push(`  ${missing} still running; what has not ended by ${waitS} s after ${w.at} is named here as unaccounted for.`);
  return { id: w.id, pid: w.pid, scene: w.scene, queued: w.queued, at: w.at, waitS, cleaned, notClean, stopped, failed, missing, late, logins: w.logins.size, lines };
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

function whole(v: unknown, what: string, min: number, max: number): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(text(v));
  if (!Number.isInteger(n) || n < min || n > max) throw new Refusal(`${what}: a whole number from ${min} to ${max}`);
  return n;
}

export function createBridgeTen(d: BridgeTenDeps) {
  let kept: { at: number; effects: GameEffect[] } | undefined;
  /**
   * The last clean of each character (lower-case name): its end as the game said it, in a result or a `handback` event.
   * A clean that took the observer off leaves nothing to answer a read of them, so a read answers from here until their
   * next login (`heard`). In memory: a restart of this service forgets it, and a read then asks the game again.
   */
  const cleaned = new Map<string, { at: string; clean: HandbackClean; how: string }>();
  /**
   * Handback mode on each game server (#566), by the id of the call that set it: what the game queued, and each job's
   * one `handback` event, as the intake hears it (never an HTTP request waiting). In memory, newest last; a restart of
   * this service forgets it.
   */
  const sweeps = new Map<string, HandbackSweep>();
  const remember = (clean: HandbackClean, how: string, at: string) => cleaned.set(clean.player.split(" ")[0]?.toLowerCase() ?? clean.player.toLowerCase(), { at, clean, how });

  /** The game's immediate effects, read from its table (kept ten minutes). Refuses when the table cannot be read. */
  async function effects(signal?: AbortSignal): Promise<GameEffect[]> {
    if (kept && d.now() - kept.at < EFFECTS_KEPT_MS) return kept.effects;
    const raw = await d.readTable(signal).catch(() => undefined);
    if (raw === undefined) throw new Refusal(`the game's storyteller table (${EFFECT_TABLE.split("/").slice(-1)[0]}) cannot be read now, so no effect can be named: try again when the game is up`, 5);
    const found = parseEffectTable(raw);
    kept = { at: d.now(), effects: found };
    return found;
  }

  /** The effect a call names, as the game's table has it; a sentence with the close names otherwise. */
  async function effectNamed(name: string, signal?: AbortSignal): Promise<GameEffect> {
    if (!EFFECT_NAME.test(name)) throw new Refusal("name: one of the game's immediate effects (st_ie_...): effect action=list names them");
    const all = await effects(signal);
    const found = all.find((e) => e.name === name);
    if (found) return found;
    const word = name.replace(/^st_ie_/, "").split("_")[0] ?? "";
    const close = all.filter((e) => word && e.name.includes(word)).map((e) => e.name).slice(0, 6);
    throw new Refusal(`${name} is not one of the game's ${all.length} immediate effects${close.length ? ` (close: ${close.join(", ")})` : ""}: effect action=list names them`);
  }

  return {
    effects,

    /** effect action=list (the game's table) or action=play (at a player, or at a place on a planet). */
    async effect(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const action = text(p.action) || (p.name === undefined ? "list" : "play");
      if (action === "list") {
        const all = await effects(signal);
        if (!all.length) return "The game's storyteller table names no immediate effect the bridge plays.";
        return [`The game's ${all.length} immediate effects (effect action=play name=<name>, at player=<name>, or at planet=<planet> x=<x> z=<z>):`, ...all.map((e) => `${e.name}  ${e.file}`)].join("\n");
      }
      if (action !== "play") throw new Refusal("action: list or play");
      const effect = await effectNamed(text(p.name), signal);
      const range = whole(p.range, "range (metres around it that see it)", EFFECT_RANGE.min, EFFECT_RANGE.max);
      const player = text(p.player).toLowerCase();
      const planet = text(p.planet).toLowerCase();
      if (player && planet) throw new Refusal("an effect plays at a player or at a place: give player, or planet with x and z, not both");
      if (player) {
        d.guardProtected(player, "an effect played at");
        await d.need("effect", signal);
        const reply = await d.bridge("effect", { player, name: effect.name, ...(range !== undefined ? { range } : {}) }, signal);
        if (!reply.ok) throw new Refusal(`the bridge refused effect: ${reply.text || "no reason given"}`, 4);
        const entry = d.record({ t: d.iso(), id: reply.id, tool: "effect", player, detail: `effect ${effect.name} played at ${player}`, undoable: false });
        const ev = await d.waitResult(reply.id, d.resultWaitMs, signal);
        if (!ev) return `effect ${reply.id} accepted: ${effect.name} at ${player}; no result within ${Math.round(d.resultWaitMs / 1000)} s (events types=result)`;
        entry.ok = ev.ok !== false;
        if (ev.ok === false) throw new Refusal(`the game did not play ${effect.name}: ${ev.detail || "no reason given"}`, 4);
        const at = parsePlayedAt(ev.detail ?? "");
        return at ? `played ${at.name} at ${player} (${at.x} ${at.z} on ${at.scene}): ${at.players} player(s) within ${at.range} m saw it. Nothing stays in the world.` : `played ${effect.name} at ${player}: ${ev.detail ?? ""}`;
      }
      if (!planet) throw new Refusal("where: player=<name>, or planet=<planet> with x and z");
      const x = whole(p.x, "x", -8000, 8000);
      const z = whole(p.z, "z", -8000, 8000);
      if (x === undefined || z === undefined) throw new Refusal("x and z: where on the planet's ground (whole numbers)");
      if (!d.bridgeAt) throw new Refusal("this server cannot reach one planet's game server, so an effect cannot be played at a place");
      const scenes = await d.scenes?.(signal).catch(() => undefined);
      if (scenes && !scenes.includes(planet)) throw new Refusal(`${planet} has no game server running now (running: ${scenes.join(", ") || "none"}): nothing was played`);
      await d.need("effect", signal);
      const reply = await d.bridgeAt(planet, "effect", { scene: planet, name: effect.name, x, z, ...(range !== undefined ? { range } : {}) }, signal);
      d.record({ t: d.iso(), id: reply.id, tool: "effect", detail: `effect ${effect.name} at ${x} ${z} on ${planet}${reply.ok ? "" : ` refused: ${reply.text}`}`, ok: reply.ok, undoable: false });
      if (!reply.ok) throw new Refusal(`the bridge refused effect: ${reply.text || "no reason given"}`, 4);
      const here = parsePlayedHere(reply.text);
      return here ? `played ${here.name} at ${here.x} ${here.z} on ${here.scene}: ${here.players} player(s) within ${range ?? EFFECT_RANGE.default} m saw it. Nothing stays in the world.` : `played ${effect.name}: ${reply.text}`;
    },

    /** handback: what the bridge left server-wide, or on one character (a page of their inventory and datapad). Read only. */
    async handback(p: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; processes?: HandbackProcess[]; player?: HandbackPlayer; clean?: HandbackClean; at?: string }> {
      const action = text(p.action);
      if (action && action !== "read") throw new Refusal("action: read. A clean, and handback mode, are the operator's, on the Setup page");
      await d.need("handback", signal);
      const player = text(p.player).toLowerCase();
      // a character the operator cleaned has no observer left to answer until their next login: their clean says it
      const done = player ? cleaned.get(player) : undefined;
      if (done && done.clean.how === "cleaned" && done.clean.observer === "detached" && !text(p.from)) {
        return { text: [`Cleaned at ${done.at} (${done.how === "request" ? "by the operator" : done.how === "login" ? "at their login, in handback mode" : "in handback mode"}):`, ...handbackCleanLines(done.clean)].join("\n"), clean: done.clean, at: done.at };
      }
      if (!player) {
        if (p.from !== undefined && p.from !== null && p.from !== "") throw new Refusal("from: a page of one character's inventory; give player too");
        const { processes, bridgeOn } = d;
        if (!processes || !bridgeOn) throw new Refusal("this service cannot read handback on each game server");
        const lines: string[] = [];
        const rows = await processes(signal).catch(async () => {
          lines.push("Could not list the game servers. Reading the last processes known to the lease.");
          return (await d.knownProcesses?.().catch(() => [])) ?? [];
        });
        const reads = await Promise.all(rows.map(async (row): Promise<HandbackProcess> => {
          try {
            const reply = await bridgeOn(row.pid, "handback", { action: "read" }, signal);
            if (!reply.ok) return { ...row, problem: `the game refused the read (${reply.text || "no reason given"})` };
            const read = parseHandbackHere(reply.text);
            return read ? { ...row, read } : { ...row, problem: "the game returned an unrecognised answer" };
          } catch {
            return { ...row, problem: "the game server did not answer" };
          }
        }));
        if (!reads.length) lines.push("No game server process could be read.");
        for (const row of reads) {
          lines.push(`Game server ${row.pid} (${row.scene}):`, ...(row.read ? handbackHereLines(row.read) : [`Could not read handback: ${row.problem}.`]));
        }
        const counted = [...sweeps.values()].flatMap((w) => sweepView(w, d.now()).lines);
        if (counted.length) lines.push("Handback mode's cleans:", ...counted);
        lines.push(HANDBACK_STEPS);
        return { text: lines.join("\n"), processes: reads };
      }
      const from = whole(p.from, "from (the first object of the page, from 0)", 0, 1_000_000);
      const reply = await d.bridge("handback", { player, ...(from !== undefined ? { from } : {}) }, signal);
      if (!reply.ok) throw new Refusal(`the bridge refused handback: ${reply.text || "no reason given"}`, 4);
      const ev = await d.waitResult(reply.id, d.resultWaitMs, signal);
      if (!ev) throw new Refusal(`the game did not answer handback for ${player} within ${Math.round(d.resultWaitMs / 1000)} s (is ${player} online? A character cleaned since this service started has no observer left to answer until their next login)`, 4);
      if (ev.ok === false) throw new Refusal(`the game did not read ${player}: ${ev.detail || "no reason given"}`, 4);
      const read = parseHandbackPlayer(ev.detail ?? "");
      if (!read) throw new Refusal(`the game answered handback in words this service does not read: ${(ev.detail ?? "").slice(0, 200)}`, 5);
      return { text: handbackPlayerLines(read).join("\n"), player: read };
    },

    /**
     * The operator's acts (GM bridge 10, #566), never an agent's: `clean` or `resume` without a player, on every game
     * server (handback mode is each one's own); `clean` with a player, one result when the job ends. A clean whose
     * result does not come in time is not sent again: it goes on in the game, and its result is in the events.
     */
    async handbackAct(p: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; ok: boolean; modes?: Array<{ pid: string; scene?: string; mode?: boolean; queued?: number; refused?: string }>; clean?: HandbackClean }> {
      const action = text(p.action);
      if (action !== "clean" && action !== "resume") throw new Refusal("action: clean or resume (a read is handback without action)");
      if (text(p.from)) throw new Refusal("from: not with action=clean (a clean starts at the first object and keeps its own place)");
      await d.need("handback", signal);
      const player = text(p.player).toLowerCase();
      if (player) {
        if (action === "resume") throw new Refusal("resume has no player: it ends handback mode on every game server");
        d.guardProtected(player, "a clean of what the bridge left on");
        const reply = await d.bridge("handback", { player, action: "clean" }, signal);
        if (!reply.ok) throw new Refusal(`the bridge refused handback: ${reply.text || "no reason given"}`, 4);
        const entry = d.record({ t: d.iso(), id: reply.id, tool: "handback", player, detail: `clean of what the bridge left on ${player}`, undoable: false });
        const wait = Math.max(d.resultWaitMs, HANDBACK_CLEAN_WAIT_MS);
        const ev = await d.waitResult(reply.id, wait, signal);
        if (!ev) return { ok: false, text: `handback ${reply.id}: the clean of ${player} did not end within ${Math.round(wait / 1000)} s. It goes on in the game and is not sent again: its result is in the events (events types=result), and a read of ${player} says what is left.` };
        entry.ok = ev.ok === true;
        const clean = parseHandbackClean(ev.detail ?? "");
        if (!clean) {
          if (ev.ok === false) throw new Refusal(`the game did not clean ${player}: ${ev.detail || "no reason given"}`, 4);
          throw new Refusal(`the game answered the clean in words this service does not read: ${(ev.detail ?? "").slice(0, 200)}`, 5);
        }
        remember(clean, "request", ev.ts || d.iso());
        return { ok: clean.how === "cleaned" && clean.ok && ev.ok === true, text: handbackCleanLines(clean).join("\n"), clean };
      }
      if (!d.processes || !d.bridgeOn) throw new Refusal("this server cannot send a call to each game server, so handback mode cannot be set");
      if (action === "clean" && !d.switchOff) throw new Refusal("this server cannot switch the game master off in the game, so handback mode cannot be set");
      const rows = await d.processes(signal);
      if (!rows.length) throw new Refusal("no game server runs now: nothing was sent", 4);
      // handback mode is the game master switched off first (#566): no lease renewed, the world's changes given back,
      // and the game confirms lease=0 on each game server; then each game server's mode ends its lease there too
      const offLines = action === "clean" ? await (d.switchOff as NonNullable<BridgeTenDeps["switchOff"]>)("handback mode: the bridge's scripts are being cleaned off the characters", signal) : [];
      const modes: Array<{ pid: string; scene?: string; mode?: boolean; queued?: number; refused?: string }> = [];
      const lines: string[] = [];
      for (const row of rows) {
        const reply = await d.bridgeOn(row.pid, "handback", { action }, signal).catch((e: unknown) => ({ ok: false, id: "", text: e instanceof Error ? e.message : String(e) }) as BridgeReply);
        if (!reply.ok) {
          modes.push({ pid: row.pid, scene: row.scene, refused: reply.text });
          lines.push(handbackModeLine(row.pid, undefined, reply.text));
          continue;
        }
        const set = parseHandbackMode(reply.text);
        if (set) d.setHandback?.(row.pid, set.mode);
        if (set?.mode) {
          for (const [id, w] of sweeps) if (w.pid === row.pid) sweeps.delete(id); // a newer clean of that game server stops the older one's jobs
          const queued = set.queued ?? 0;
          sweeps.set(reply.id, { id: reply.id, pid: row.pid, scene: set.scene || row.scene, queued, at: d.iso(), waitMs: handbackWaitMs(queued), ends: new Map(), logins: new Map() });
          while (sweeps.size > 50) sweeps.delete(sweeps.keys().next().value as string);
        }
        modes.push({ pid: row.pid, scene: set?.scene || row.scene, ...(set ? { mode: set.mode } : {}), ...(set?.queued !== undefined ? { queued: set.queued } : {}) });
        lines.push(handbackModeLine(row.pid, set));
      }
      d.record({ t: d.iso(), id: "-", tool: "handback", detail: `handback mode ${action === "clean" ? "on" : "off"} on ${rows.length} game server(s)`, undoable: false, ok: modes.every((m) => m.refused === undefined) });
      const ok = modes.every((m) => m.mode === (action === "clean"));
      const queued = modes.reduce((n, m) => n + (m.queued ?? 0), 0);
      const head = action === "clean"
        ? [
            "Handback mode: the game master is switched off in the game first (no lease is renewed, and what it placed in the world is given back), and handback mode ends the lease on each game server that took it.",
            ...offLines,
            `Each character there is cleaned of what the bridge left (${queued} queued), and every login or arrival after; each clean ends in exactly one handback event, counted on the Setup page against what each game server queued, and what has not ended within ${Math.round(handbackWaitMs(Math.max(0, ...modes.map((m) => m.queued ?? 0))) / 1000)} s is named there.`,
          ].join("\n")
        : "Handback mode ended on each game server that took it. Nothing is leased or attached again by this: observers come back at each character's next login, and the lease when a person switches the game master on (the Setup page).";
      return { ok, modes, text: [head, ...lines, ...(ok ? [] : ["NOT every game server took it: send it again when they answer."])].join("\n") };
    },

    /**
     * An event of the game (GM bridge 10): a `handback` event is a clean's end; so is the `result` of an operator's clean
     * of one character, also one that came after the request stopped waiting; a login clears what was said of the character.
     */
    heard(ev: AgentEvent): void {
      if (ev.type === "login" && ev.player) cleaned.delete(ev.player.split(" ")[0]?.toLowerCase() ?? "");
      if (ev.type === "result" && ev.detail) {
        const clean = parseHandbackClean(ev.detail);
        if (clean) remember(clean, "request", ev.ts || d.iso());
        return;
      }
      if (ev.type !== "handback" || !ev.detail) return;
      const clean = parseHandbackClean(ev.detail);
      if (!clean) return;
      remember(clean, ev.how ?? "planet", ev.ts || d.iso());
      // counted against the game server's queue it belongs to: each queued job ends in one event (how=planet)
      const w = ev.id ? sweeps.get(ev.id) : undefined;
      const who = clean.player.split(" ")[0]?.toLowerCase() ?? clean.player.toLowerCase();
      if (w) (ev.how === "login" ? w.logins : w.ends).set(who, clean);
    },

    /** Each game server's handback mode, newest first: its jobs counted against what it queued (#566). */
    sweeps(): HandbackSweepView[] {
      return [...sweeps.values()].reverse().map((w) => sweepView(w, d.now()));
    },

    /** The last clean of each character, newest first, for the Setup page. */
    cleans(): Array<{ player: string; at: string; how: string; clean: HandbackClean }> {
      return [...cleaned.entries()].map(([player, c]) => ({ player, ...c })).sort((a, b) => b.at.localeCompare(a.at));
    },
  };
}

export type BridgeTen = ReturnType<typeof createBridgeTen>;
