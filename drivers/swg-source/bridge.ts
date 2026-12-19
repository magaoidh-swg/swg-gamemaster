/**
 * The GM bridge protocol (docs/design/gm-bridge-protocol.md, version 2):
 * pure helpers, no Docker, so the tests can drive every branch with strings.
 *
 * Command path: the console line `game any runScript gm.gm_bridge <method> <query>`
 * reaches script.gm.gm_bridge on a random game server, which answers one line,
 * `OK <id> <text>` or `ERROR <id> <reason>`. Async verbs answer OK on acceptance
 * and write a `result` event with the same id to gm-bridge-events.jsonl.
 */
import { Refusal } from "./parse.js";

export const BRIDGE_SCRIPT = "gm.gm_bridge";
export const BRIDGE_METHODS = ["ping", "whois", "inspect", "quest", "faction", "badge", "collection", "objvar", "inventory", "lots", "broadcast", "grant", "act", "spawn", "destroy", "tell", "qatool", "eval", "scene", "actor", "narrate", "chronicle", "situation", "prop", "world", "wake", "news", "hello", "ask", "map", "waypoint", "motd", "resource", "place", "holiday", "weather", "lair", "timer_close", "lease", "interest", "effect", "handback"] as const;
export type BridgeMethod = (typeof BRIDGE_METHODS)[number];

/** §1: the query string is one line of at most 2000 bytes. */
export const QUERY_MAX_BYTES = 2000;
/** §1: `[A-Za-z0-9_-]{1,40}`. */
export const REQUEST_ID = /^[A-Za-z0-9_-]{1,40}$/;

/** A request id: `a` + base-36 time + random, well inside the contract's 40 characters. */
export function requestId(now: number, random: number): string {
  return `a${now.toString(36)}${Math.floor(random * 36 ** 5).toString(36).padStart(5, "0")}`;
}

/**
 * `id=…&k=v…` with every key and value percent-encoded (encodeURIComponent: a
 * space is %20, a newline %0A), so the query is always one line and Java's
 * URLDecoder gets back exactly what was sent. Undefined values are left out.
 */
export function encodeQuery(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.join("&");
}

/**
 * The console line for one bridge call. Refuses a query over the contract's size. `target` is
 * "any" (whichever game server takes it) or the process id of one game server, for a call that
 * must run on the server of a planet.
 */
export function bridgeLine(method: BridgeMethod, query: string, target = "any"): string {
  if (target !== "any" && !/^[0-9]{1,9}$/.test(target)) throw new Refusal(`bad game server id ${target}`);
  if (Buffer.byteLength(query, "utf8") > QUERY_MAX_BYTES) {
    throw new Refusal(`the request is longer than the bridge's ${QUERY_MAX_BYTES}-byte limit; shorten the text or names`);
  }
  return `game ${target} runScript ${BRIDGE_SCRIPT} ${method} ${query}`;
}

export interface BridgeReply {
  ok: boolean;
  id: string;
  /** The text after the id: the answer for OK, the reason for ERROR. */
  text: string;
}

const REPLY = /^(OK|ERROR) ([A-Za-z0-9_-]{1,40})(?: (.*))?$/;

/**
 * The bridge's one-line reply out of the console's output. Refuses when there
 * is no `OK`/`ERROR` line, and when the line answers a different request id
 * (another caller's reply, or a stale one): acting on it would report the
 * wrong outcome.
 */
export function parseBridgeReply(stdout: string, expectedId: string): BridgeReply {
  for (const raw of stdout.split("\n")) {
    const m = REPLY.exec(raw.trim());
    if (!m) continue;
    const id = m[2] ?? "";
    if (id !== expectedId) {
      throw new Refusal(`the bridge answered request ${id}, not ${expectedId}; nothing is assumed about ${expectedId} (check events)`, 5);
    }
    return { ok: m[1] === "OK", id, text: (m[3] ?? "").trim() };
  }
  const shown = stdout.trim().slice(0, 300);
  throw new Refusal(
    `no bridge reply (OK/ERROR line) from script.${BRIDGE_SCRIPT}${shown ? `; the console said: ${shown}` : " (empty console reply)"}. Is the GM bridge (dsrc script gm/gm_bridge.java) deployed on this server?`,
    5,
  );
}

// ---------------------------------------------------------------- events

export interface AgentEvent {
  ts: string;
  type: string;
  id?: string;
  ok?: boolean;
  player?: string;
  oid?: string;
  scene?: string;
  detail?: string;
  objects?: string[];
  /** Scene events (type "scene"): the actor's object id, what it sensed, who caused it, and any text. */
  actor?: string;
  kind?: string;
  who?: string;
  text?: string;
  /** An answer event (type "answer"): yes, no, choice (with index, and text), text (with text) or closed. */
  answer?: string;
  index?: number;
  /** A survey event (type "survey", bridge 2): the type a player surveyed, the richest point of the survey's grid, its density, and how many points it read. */
  resource?: string;
  x?: number;
  z?: number;
  density?: number;
  points?: number;
  /** A scene event's `who_oid`: the object id of the player who caused it. */
  whoOid?: string;
  /** A `handback` event (bridge 10): which job of handback mode ended, `planet` (the game server's clean) or `login`. */
  how?: string;
  /** The line as written, for display. */
  raw: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** One line of gm-bridge-events.jsonl; undefined for a torn or foreign line. */
export function parseEventLine(line: string): AgentEvent | undefined {
  const raw = line.trim();
  if (!raw.startsWith("{")) return undefined;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(v) || typeof v.type !== "string") return undefined;
  const ev: AgentEvent = { ts: typeof v.ts === "string" ? v.ts : "", type: v.type, raw };
  if (typeof v.id === "string") ev.id = v.id;
  if (typeof v.ok === "boolean") ev.ok = v.ok;
  if (typeof v.player === "string") ev.player = v.player;
  if (typeof v.oid === "string" || typeof v.oid === "number") ev.oid = String(v.oid);
  if (typeof v.scene === "string") ev.scene = v.scene;
  if (typeof v.detail === "string") ev.detail = v.detail;
  if (typeof v.actor === "string") ev.actor = v.actor;
  if (typeof v.kind === "string") ev.kind = v.kind;
  if (typeof v.who === "string") ev.who = v.who;
  if ((typeof v.who_oid === "string" || typeof v.who_oid === "number") && /^[1-9][0-9]{0,18}$/.test(String(v.who_oid))) ev.whoOid = String(v.who_oid);
  if (typeof v.text === "string") ev.text = v.text;
  if (typeof v.how === "string" && /^[a-z]{1,20}$/.test(v.how)) ev.how = v.how;
  if (typeof v.answer === "string") ev.answer = v.answer;
  if (typeof v.index === "number" && Number.isInteger(v.index)) ev.index = v.index;
  if (typeof v.resource === "string" && /^[A-Za-z0-9_]{0,60}$/.test(v.resource)) ev.resource = v.resource;
  for (const k of ["x", "z", "density", "points"] as const) if (typeof v[k] === "number" && Number.isFinite(v[k])) ev[k] = v[k];
  const lootResult = ev.type === "result" &&
    (ev.detail?.startsWith("rolled loot ") || ev.detail?.startsWith("loot grant refused: "));
  if (lootResult) {
    // The ordered list must match every pair, including duplicate IDs and zero.
    if (Array.isArray(v.objects) && v.objects.every((o) => typeof o === "string")) ev.objects = v.objects;
  } else if (Array.isArray(v.objects)) {
    ev.objects = v.objects.filter((o) => typeof o === "string" || typeof o === "number").map(String).filter((o) => /^-?\d+$/.test(o));
  }
  return ev;
}

export function parseEvents(text: string): AgentEvent[] {
  const out: AgentEvent[] = [];
  for (const line of text.split("\n")) {
    const ev = parseEventLine(line);
    if (ev) out.push(ev);
  }
  return out;
}

export function formatEvent(ev: AgentEvent): string {
  const parts = [ev.ts || "?", ev.type];
  if (ev.id) parts.push(ev.id);
  if (ev.ok !== undefined) parts.push(ev.ok ? "ok" : "FAILED");
  if (ev.player) parts.push(`player=${ev.player}`);
  if (ev.oid) parts.push(`oid=${ev.oid}`);
  if (ev.scene) parts.push(`scene=${ev.scene}`);
  if (ev.actor) parts.push(`actor=${ev.actor}`);
  if (ev.kind) parts.push(ev.kind);
  if (ev.who) parts.push(`who=${ev.who}`);
  if (ev.how) parts.push(`how=${ev.how}`);
  if (ev.type === "survey") parts.push(`surveyed ${ev.resource || "?"}${ev.density !== undefined ? ` best ${ev.density.toFixed(3)}` : ""}${ev.x !== undefined && ev.z !== undefined ? ` at ${Math.round(ev.x)} ${Math.round(ev.z)}` : ""}${ev.points !== undefined ? ` (${ev.points} points)` : ""}`);
  if (ev.answer) parts.push(`answer=${ev.answer}${ev.index !== undefined ? ` index=${ev.index}` : ""}`);
  if (ev.text) parts.push(JSON.stringify(ev.text));
  if (ev.detail) parts.push(ev.detail);
  if (ev.objects?.length) parts.push(`objects=${ev.objects.join(",")}`);
  return parts.join(" ");
}

// ---------------------------------------------------------------- tail

/**
 * The tail exec: prints `SIZE <bytes> <inode>`, then up to `max` bytes of the
 * file from byte `offset`. `MISSING` when there is no file. Arguments are
 * positional, never parsed by the shell.
 */
export const TAIL_SH =
  'f="$1"; o="$2"; m="$3"; ' +
  'if [ ! -f "$f" ]; then echo MISSING; exit 0; fi; ' +
  's=$(wc -c < "$f" | tr -d " "); i=$(stat -c %i "$f" 2>/dev/null || echo 0); ' +
  'echo "SIZE $s $i"; ' +
  'if [ "$o" -lt "$s" ]; then n=$((s - o)); if [ "$n" -gt "$m" ]; then n=$m; fi; tail -c +$((o + 1)) "$f" | head -c "$n"; fi';

export type TailHeader = { missing: true } | { missing: false; size: number; inode: string; body: string };

export function parseTailOutput(stdout: string): TailHeader {
  const nl = stdout.indexOf("\n");
  const head = (nl < 0 ? stdout : stdout.slice(0, nl)).trim();
  if (head === "MISSING") return { missing: true };
  const m = /^SIZE (\d+) (\S+)$/.exec(head);
  if (!m) throw new Refusal(`unexpected tail output: ${head.slice(0, 120)}`, 5);
  return { missing: false, size: Number(m[1]), inode: m[2] ?? "0", body: nl < 0 ? "" : stdout.slice(nl + 1) };
}

/** The complete lines of a chunk, and how many bytes they take (a torn last line waits for the next read). */
export function completeLines(body: string): { lines: string[]; bytes: number } {
  const end = body.lastIndexOf("\n");
  if (end < 0) return { lines: [], bytes: 0 };
  const whole = body.slice(0, end + 1);
  return { lines: whole.split("\n").filter((l) => l.trim()), bytes: Buffer.byteLength(whole, "utf8") };
}

// ---------------------------------------------------------------- inbox (tells to the agent)

// One line of agent-inbox.jsonl (§4). Its reader is packages/core/tells.ts.
export { parseInboxLine, type InboxTell } from "../../packages/core/tells.js";

// ---------------------------------------------------------------- arguments

/** A character first name as the bridge takes it (Java lower-cases and looks it up). */
export const PLAYER_NAME = /^[A-Za-z][A-Za-z'-]{0,39}$/;

export function playerArg(value: unknown, what = "player"): string {
  if (typeof value !== "string" || !PLAYER_NAME.test(value.trim())) {
    throw new Refusal(`${what} must be a character's first name (letters, ' and -)`);
  }
  return value.trim().toLowerCase();
}

export function isNamed(list: readonly string[], name: string): boolean {
  const n = name.trim().toLowerCase();
  return list.some((x) => x.trim().toLowerCase() === n);
}

export const GRANT_KINDS = ["static_item", "template", "loot", "credits", "skill", "xp", "buff", "badge", "frog"] as const;
export type GrantKind = (typeof GRANT_KINDS)[number];
/** Kinds that make objects in the inventory; undo destroys them. Credits, skills, xp and buffs are not undoable. */
export const UNDOABLE_GRANTS: readonly GrantKind[] = ["static_item", "template", "loot", "frog"];
/** Kinds whose `count` is a number of objects. For credits and xp it is the amount. */
export const ITEM_GRANTS: readonly GrantKind[] = ["static_item", "template", "loot"];

/** A datatable name, skill, buff, xp type or object template path. */
export const ITEM_NAME = /^[A-Za-z0-9_./:-]{1,200}$/;
export const SCENE = /^[a-z0-9_]{1,40}$/;

export const PLAYER_ACTIONS = ["heal", "revive", "warp", "clearbuffs", "revoke_skills", "kill", "freeze", "unfreeze", "invulnerable", "vulnerable", "waypoint", "waypoint_remove", "waypoints"] as const;
/** The player actions that are a waypoint in the datapad (the bridge's "waypoint" verb), not the "act" verb. */
export const WAYPOINT_ACTIONS: readonly string[] = ["waypoint", "waypoint_remove", "waypoints"];
export const WAYPOINT_COLORS = ["blue", "green", "orange", "yellow", "purple", "white"] as const;
export const WAYPOINT_NAME_MAX = 60;
/** A question in a window (the bridge's "ask" verb). */
export const ASK_ACTIONS = ["open", "answer", "list", "close"] as const;
export const ASK_KINDS = ["yesno", "list", "text"] as const;
export type AskKind = (typeof ASK_KINDS)[number];
export const ASK_TEXT_MAX = 1000;
export const ASK_TITLE_MAX = 60;
export const ASK_CHOICES_MAX = 8;
export const ASK_CHOICE_MAX = 80;
/** A question's id, chosen by this service: the bridge's rule for it. */
export const ASK_ID = /^[A-Za-z0-9_-]{1,40}$/;
/** How long a question waits for its answer before "no answer" is recorded, in minutes: the default and the most. */
export const ASK_MINUTES_DEFAULT = 5;
export const ASK_MINUTES_MAX = 60;
/** The game's login message (the bridge's "motd" verb). */
export const LOGIN_MESSAGE_MAX = 500;
/** revoke_skills: each prefix is 6-60 of a-z, 0-9, _ (the bridge's rule, so a short prefix cannot sweep everything). */
export const SKILL_PREFIX = /^[a-z0-9_]{6,60}$/;

export const QUEST_ACTIONS = ["list", "status", "grant", "complete", "clear", "signal"] as const;
export type QuestAction = (typeof QUEST_ACTIONS)[number];
/** Quest actions that only read; the others change the player and are journalled. */
export const QUEST_READS: readonly QuestAction[] = ["list", "status"];
/** A ground quest name as the quest tables have it, with or without the quest/ prefix. */
export const QUEST_NAME = /^[a-z0-9_/]{1,120}$/;
/** signal: a signal name as a quest task's SIGNAL_NAME column has it (the bridge's rule: no dot, which would nest the game's count objvar). */
export const QUEST_SIGNAL = /^[A-Za-z0-9_-]{1,64}$/;
/** list: a substring of the quest name. */
export const QUEST_MATCH = /^[a-z0-9_/]{1,60}$/;

export const FACTION_ACTIONS = ["get", "set", "standing"] as const;
export const FACTIONS = ["Rebel", "Imperial"] as const;
export const FACTION_STATUS = ["covert", "declared", "onleave"] as const;
export const BADGE_ACTIONS = ["has", "grant", "revoke"] as const;
export const COLLECTION_ACTIONS = ["status", "slot", "add"] as const;
export const OBJVAR_ACTIONS = ["get", "list", "set", "remove"] as const;
export const OBJVAR_TYPES = ["int", "float", "string"] as const;
export const BROADCAST_SCOPES = ["area", "planet", "galaxy"] as const;
/** A badge, collection or collection slot name as the collection tables have it. */
export const SLOT_NAME = /^[A-Za-z0-9_]{1,100}$/;
/** An object variable name: dotted path. */
export const OBJVAR_NAME = /^[A-Za-z0-9_.]{1,100}$/;
export const OBJVAR_VALUE_MAX = 500;
export const BROADCAST_MAX = 400;

/** A scene id: the name that ties a scene's actors and events together. */
export const SCENE_ID = /^[a-z0-9_-]{1,32}$/;
export const SCENE_ACTORS_MAX = 6;
/** How strong an actor is for its level: the game's normal, elite and boss health and damage. */
export const TOUGHNESS = ["normal", "elite", "boss"] as const;
export const ACTOR_ACTIONS = ["say", "emote", "mood", "name", "move", "follow", "stay", "face", "attack", "calm", "flee", "react", "leave"] as const;
/** Actions that need a target player. */
export const ACTOR_NEEDS_TARGET: readonly string[] = ["follow", "face", "attack"];
export const REACT_WHEN = ["near", "attacked", "half", "low", "defeated"] as const;
export const REACT_THEN = ["attack", "calm", "flee", "leave"] as const;
export const ACTOR_TEXT_MAX = 400;
/** timer and timer_close: the game's countdown bar, opened and closed (bridge 9; timer_close is a verb of its own in the game). */
export const NARRATE_HOW = ["message", "box", "comm", "mail", "timer", "timer_close"] as const;
export type NarrateHow = (typeof NARRATE_HOW)[number];
/** The longest text of each way; timer_close takes none. */
export const NARRATE_MAX = { message: 400, box: 1000, comm: 500, mail: 1000, timer: 200 } as const;
/** The countdown bar's whole time, in seconds: the bridge's limit (gm-bridge-protocol.md, the countdown bar). */
export const TIMER_SECONDS_MAX = 3600;
/** The page id the timer answered, as the bridge takes it back: a non-negative int, up to ten digits. */
export const TIMER_PAGE = /^[0-9]{1,10}$/;
/** An object id as the bridge prints it. */
export const OBJECT_ID = /^[1-9][0-9]{0,18}$/;
/** What an actor reports, for the tool descriptions. */
export const SCENE_EVENT_KINDS = "heard (a player spoke nearby; text is what they said), near and left (a player came within 16 m or went), attacked, half and low (first hit, half health, a quarter; text gives the hit's damage and the actor's health, and says lethal when that hit killed it: no reaction runs then), defeated, gift, emote, reacted (a pre-loaded reaction ran; text is the line it said and what it did), held (a reaction for one character did not run: someone else brought the moment about, who can be a pet or an NPC, or the character was out of reach; or an attack held for one character stood down; shown here only, it moves no story and wakes nobody), expired, left_scene";

export const STORY_ACTIONS = ["open", "note", "read", "list", "brief", "close", "archive", "start", "cancel", "restage", "rehearse", "rehearsal"] as const;
export const CHRONICLE_ACTIONS = ["create", "status", "advance", "abandon"] as const;
/**
 * A find task rides on a hunt for a creature that does not exist: the game never completes it by
 * itself, and the journal shows it as "0/1". A prop placed with prop completes it.
 */
export const RELIC_FIND = "relic_destroy_tusken_raider";
export const FIND_TARGET = "gm_find";
/** What a prop is when no template is given: a small crate, which a player opens. */
export const PROP_TEMPLATE = "object/tangible/container/loot/loot_crate.iff";
/** A prop is a thing, as a world object is: never a building, a creature or a ship. What it does is checked apart (templates.ts). */
export const PROP_TEMPLATE_PATTERN = /^object\/(static|tangible)\/[a-z0-9_/]{1,140}\.iff$/;
export const PROP_MINUTES_MAX = 720;
/** Most tasks the game keeps open together (its "phase"). */
export const CHRONICLE_TOGETHER_MAX = 4;
/** What a chronicle can pay when it completes: the grant kinds that are safe to promise in a quest's text, and rolls of a reviewed loot table (#392). */
export const CHRONICLE_REWARD_KINDS = ["static_item", "credits", "xp", "buff", "loot"] as const;
export const CHRONICLE_REWARDS_MAX = 5;
/** Most chronicles in one chain (a quest, and the quests that follow it). */
export const CHRONICLE_CHAIN_MAX = 5;
/** A scene lives at most this long (the bridge's limit): older ones need no ending. */
export const SCENE_LIFE_MAX_MS = 180 * 60 * 1000;
/** A returning player's open story wakes the agent at most this often. */
export const STORY_WAKE_GAP_MS = 30 * 60 * 1000;
export const WORLD_ACTIONS = ["list", "place", "remove", "sync", "gcw_status"] as const;
/** A war score category as the bridge takes it (a row of the game's gcw_score_category). */
export const GCW_CATEGORY = /^[a-z0-9_]{3,64}$/;
export const NEWS_ACTIONS = ["read", "add", "remove", "login_read", "login_set", "login_clear"] as const;
/** A world change's id: w- and eight characters. */
export const WORLD_ID = /^w[vo]?-[a-z0-9]{8}$/;
export const ARC_ACTIONS = ["list", "read", "start", "count", "credit", "note", "advance", "suspend", "resume", "cancel", "schedule", "unschedule", "release", "roadmap"] as const;
export const ARC_NOTE_MAX = 600;
/** Most tasks the game allows in one chronicle, and most chronicles a player can have active. */
export const CHRONICLE_TASKS_MAX = 12;
export const CHRONICLE_ACTIVE_MAX = 4;
/** A relic: a slot of saga_relic_book in collection.tab. */
export const RELIC_NAME = /^[a-z0-9_]{1,80}$/;
export const CHRONICLE_PLANETS = ["tatooine", "naboo", "corellia", "rori", "talus", "dantooine", "lok", "yavin4", "endor", "dathomir", "kashyyyk_main", "mustafar"] as const;
/** The relic that takes any coordinates. */
export const RELIC_GOTO_ANYWHERE = "relic_goto_global_generic";

/** §2: spawn count 1–20. */
export const SPAWN_MAX = 20;
/** The farthest a spawn's creatures are placed from the character, in metres: the game's own range (gm_bridge_player clamps to it). */
export const SPAWN_RADIUS_MAX = 100;
/** Most objects one grant may make, whatever the confirmation (Java caps too). */
export const GRANT_ITEM_MAX = 100;
/** §2: a tell is at most 512 characters. */
export const TELL_MAX = 512;

/** Typographic characters a model writes, and the plain ones the game's chat shows in their place. */
const CHAT_PLAIN: Array<[RegExp, string]> = [
  [/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, ""],
  [/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000\t]/g, " "],
  [/[\u2010-\u2013\u2212\uFE58\uFE63\uFF0D]/g, "-"],
  [/ *[\u2014\u2015] */g, " - "],
  [/[\u2018\u2019\u201A\u201B\u2032\u02BC]/g, "'"],
  [/[\u201C-\u201F\u2033]/g, '"'],
  [/[\u2022\u2023\u2043\u2219\u25AA\u25CF\u25E6]/g, "-"],
  [/\u2192/g, "->"],
  [/\u2190/g, "<-"],
  [/\u00D7/g, "x"],
];

/**
 * Text reduced to what the game's chat shows: a narrow no-break space or a non-breaking hyphen shows
 * as a box there, so each typographic character becomes its plain one, and anything else outside
 * printable ASCII and Latin-1 (an emoji, a symbol) is left out. Line breaks stay. For every text this
 * service sends into the game's chat: tells, a character's spoken line, a question in a window.
 */
export function forGameChat(text: string): string {
  let out = text.normalize("NFKC");
  for (const [from, to] of CHAT_PLAIN) out = out.replace(from, to);
  return out
    .replace(/\r\n?/g, "\n")
    .replace(/[^\n\x20-\x7E\u00A1-\u00FF]/gu, "")
    .replace(/ {2,}/g, " ")
    .replace(/ +\n/g, "\n");
}

/**
 * The WHERE part of the game's situation report (planet, position, and what else the game says there), up to the next
 * heading. Undefined when the report has none.
 */
export function whereLines(report: string): string | undefined {
  const lines = report.split(/\r?\n/).map((l) => l.trim());
  const at = lines.indexOf("WHERE");
  if (at < 0) return undefined;
  const out: string[] = [];
  for (const line of lines.slice(at + 1)) {
    if (/^[A-Z][A-Z ]+$/.test(line)) break;
    if (line) out.push(line);
  }
  return out.length ? out.join("\n") : undefined;
}

/** Split text into tells of at most `limit` characters, on whitespace where possible. */
export function splitTell(text: string, limit = TELL_MAX): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    let cut = rest.lastIndexOf(" ", limit);
    const nl = rest.lastIndexOf("\n", limit);
    if (nl > cut) cut = nl;
    if (cut < limit / 2) cut = limit;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

// ---------------------------------------------------------------- journal

export interface JournalEntry {
  /** ISO time the call was made. */
  t: string;
  /** The bridge request id. */
  id: string;
  tool: "grant" | "spawn" | "player" | "quest" | "faction" | "badge" | "collection" | "objvar" | "lots" | "broadcast" | "qatool" | "tell" | "undo" | "eval" | "scene" | "narrate" | "chronicle" | "prop" | "waypoint" | "ask" | "login_message" | "holiday" | "effect" | "handback";
  player?: string;
  detail: string;
  /** true/false from the result event; undefined while no result has arrived. */
  ok?: boolean;
  /** Object ids the result reported (grant, spawn). */
  objects?: string[];
  /** Loot waits for a checked result before its drops can be used. */
  loot?: { drops?: import("./loot.js").LootDrop[] };
  /** Whether undo can reverse it (by destroying `objects`, or for an eval by running `undoCode`). */
  undoable: boolean;
  /** For an undo: the id it reverses. */
  undoes?: string;
  /** eval: the mode, the code, its undo body and the args both run with. */
  mode?: string;
  code?: string;
  undoCode?: string;
  args?: Record<string, string>;
}

/** The newest undoable entry that has not been undone (or the one with `id`). */
export function undoTarget(entries: readonly JournalEntry[], id?: string): JournalEntry | undefined {
  const undone = new Set(entries.filter((e) => e.tool === "undo" && e.ok !== false && e.undoes).map((e) => e.undoes));
  const candidates = entries.filter((e) => e.undoable && e.ok !== false && !undone.has(e.id));
  if (id) return candidates.find((e) => e.id === id);
  return candidates[candidates.length - 1];
}

export function formatJournalEntry(e: JournalEntry): string {
  const state = e.ok === undefined ? "pending" : e.ok ? "ok" : "FAILED";
  const parts = [e.t, e.id, e.tool, state];
  if (e.player) parts.push(`player=${e.player}`);
  if (e.mode) parts.push(`mode=${e.mode}`);
  parts.push(e.detail);
  if (e.objects?.length) parts.push(`objects=${e.objects.join(",")}`);
  if (e.undoes) parts.push(`undoes ${e.undoes}`);
  else parts.push(e.undoable ? "(undoable)" : "(not undoable)");
  return parts.join(" ");
}

// ---------------------------------------------------------------- catalog

export const CATALOG_KINDS = {
  item: {
    path: "dsrc/sku.0/sys.server/compiled/game/datatables/item/master_item/master_item.tab",
    use: "grant kind=static_item name=<name>",
  },
  creature: {
    path: "dsrc/sku.0/sys.server/compiled/game/datatables/mob/creatures.tab",
    use: "spawn mobile=<name>",
  },
  skill: {
    path: "dsrc/sku.0/sys.shared/compiled/game/datatables/skill/skills.tab",
    use: "grant kind=skill name=<name>",
  },
  buff: {
    path: "dsrc/sku.0/sys.shared/compiled/game/datatables/buff/buff.tab",
    use: "grant kind=buff name=<name>",
  },
  place: {
    // every planet's region table: city centres, named areas and the spots missions deliver to
    path: "dsrc/sku.0/sys.server/compiled/game/datatables/region",
    use: "a story step's or a world change's planet, x and z: the centre, or any point within the radius",
    explicitOnly: true,
  },
  relic: {
    path: "dsrc/sku.0/sys.shared/compiled/game/datatables/collection/collection.tab",
    use: "chronicle tasks[].relic=<name> (UIType says the kind of task; the first relic_data number is its level)",
    nameColumn: 3,
    namePrefix: "relic_",
    explicitOnly: true,
  },
} as const;
export type CatalogKind = keyof typeof CATALOG_KINDS;

/**
 * grep -n output of one .tab file as `<name>  <next columns…>`. Lines 1 and 2
 * are the column names and types, not rows.
 */
export function formatCatalogRows(stdout: string, columns = 4, nameColumn = 0, namePrefix = ""): Array<{ name: string; text: string }> {
  const rows: Array<{ name: string; text: string }> = [];
  for (const line of stdout.split("\n")) {
    const raw = line.replace(/\r$/, ""); // CRLF tables
    const m = /^(\d+):(.*)$/.exec(raw);
    if (!m || Number(m[1]) <= 2) continue;
    const cells = (m[2] ?? "").split("\t").map((c) => c.trim());
    const name = cells[nameColumn] ?? "";
    if (!name || !name.startsWith(namePrefix)) continue;
    const rest = cells
      .slice(nameColumn + 1)
      .filter((c) => c && !(nameColumn > 0 && /^-?\d+$/.test(c)))
      .slice(0, columns - 1)
      .join(" | ");
    rows.push({ name, text: rest.length > 160 ? `${rest.slice(0, 160)}…` : rest });
  }
  return rows;
}

/**
 * `grep -r` output over the planets' region tables as one line per circular region: its name, its
 * planet, its centre and its radius. The biggest come first: a city's centre is more use than one
 * of the spots inside it.
 */
export function formatPlaceRows(stdout: string): string[] {
  const rows: Array<{ text: string; radius: number }> = [];
  for (const line of stdout.split("\n")) {
    const m = /region_([a-z0-9_]+)\.tab:(.*)$/.exec(line.replace(/\r$/, "")); // CRLF tables
    const [region, shape, x, z, radius] = (m?.[2] ?? "").split("\t").map((c) => c.trim());
    if (!m || !region || shape !== "circle" || !x || !z || Number.isNaN(Number(x)) || Number.isNaN(Number(z))) continue;
    const r = Math.round(Number(radius) || 0);
    rows.push({ text: `${region.replace(/^@[a-z0-9_]+:/, "")}  | planet ${m[1]}, x ${Math.round(Number(x))}, z ${Math.round(Number(z))}, radius ${r} m`, radius: r });
  }
  return rows.sort((a, b) => b.radius - a.radius).map((row) => row.text);
}

/** Rows whose name is the query first, then names that contain it, then rows that only mention it. */
export function byNameFirst<T extends { name: string }>(rows: T[], query: string): T[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, "_");
  const rank = (name: string) => {
    const n = name.toLowerCase();
    return n === q ? 0 : n.startsWith(q) || n.endsWith(q) ? 1 : n.includes(q) ? 2 : 3;
  };
  return rows.map((row, i) => ({ row, i, r: rank(row.name) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.row);
}

// ---------------------------------------------------------------- backup

/** Oracle identifier for a directory object or schema. */
export const ORACLE_NAME = /^[A-Za-z][A-Za-z0-9_$#]{0,127}$/;

export function backupLabel(label: unknown): string {
  if (label === undefined || label === null || label === "") return "manual";
  if (typeof label !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(label.trim())) {
    throw new Refusal("label: up to 40 letters, digits, _ or -");
  }
  return label.trim();
}

/** `YYYYMMDD-HHMMSS` in UTC. */
export function backupStamp(now: number): string {
  return new Date(now).toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}
