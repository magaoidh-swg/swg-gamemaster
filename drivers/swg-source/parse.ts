/**
 * Pure parsing and guards for the SWG Source (NGE) driver: no Docker here, so the
 * tests can drive every branch with plain strings.
 */

export class Refusal extends Error {
  readonly code: number;
  constructor(message: string, code = 2) {
    super(message);
    this.name = "Refusal";
    this.code = code;
  }
}

/** The game answered that it opened no window. A missing result is a plain Refusal. */
export class WindowNotOpened extends Refusal {}

/**
 * A refusal made before the request went to the game (#392): the bridge it speaks, a game that is not running, the
 * console not reached at all. Nothing was sent, for certain: a grant refused so is owed still, never "result not known".
 */
export class NotSent extends Refusal {
  constructor(message: string, code = 2) {
    super(message, code);
    this.name = "NotSent";
  }
}

// ---------------------------------------------------------------- online

export interface OnlineAvatar {
  name: string;
  /** The chat log's own timestamp, as written (container local time); or the game's, in UTC, for a character the chat server does not show. */
  since: string;
  /** True when only the game says they are in the world: the chat server has logged them out. */
  worldOnly?: boolean;
}

export interface OnlineReplay {
  online: OnlineAvatar[];
  /** When stationchat last started, from its log; undefined if the log has no start line. */
  chatStarted?: string;
}

const CHAT_TS = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)/;
const CHAT_START = /Registrar listening/;
const CHAT_LOGIN = /LOGINAVATAR request received ([^@\s]+)@/;
const CHAT_LOGOUT = /LOGOUTAVATAR request received - avatar id:(\d+)/;

/**
 * Who is online, replayed from stationchat's log.
 *
 * The NGE server keeps no online flag in Oracle. stationchat logs
 * `LOGINAVATAR request received <name>@SOE+SWG+<cluster>` when a character enters
 * the world and `LOGOUTAVATAR request received - avatar id:<n>` when it leaves;
 * `avatars` maps those ids to names (stationchat.db `avatar` table). A
 * `Registrar listening` line is a stationchat start: everyone before it is gone.
 * The SYSTEM avatar is the game cluster itself, not a player.
 */
export function replayOnline(chatLog: string, avatars: Map<number, string>): OnlineReplay {
  const online = new Map<string, OnlineAvatar>();
  let chatStarted: string | undefined;
  for (const line of chatLog.split("\n")) {
    const ts = CHAT_TS.exec(line)?.[1] ?? "";
    if (CHAT_START.test(line)) {
      online.clear();
      chatStarted = ts || chatStarted;
      continue;
    }
    const login = CHAT_LOGIN.exec(line);
    if (login) {
      const name = login[1] ?? "";
      if (name && name.toUpperCase() !== "SYSTEM") online.set(name.toLowerCase(), { name, since: ts });
      continue;
    }
    const logout = CHAT_LOGOUT.exec(line);
    if (logout) {
      const name = avatars.get(Number(logout[1]));
      if (name) online.delete(name.toLowerCase());
    }
  }
  return { online: [...online.values()], chatStarted };
}

/**
 * Who the game itself says is in the world. The bridge's player script writes `login` when a
 * character has loaded into a planet and `logout` when it leaves; `eventLines` are those lines of
 * its events file. Events from before `sinceMs` (when the game container started) are ignored:
 * whoever was in the world then is gone.
 */
export function replayWorldOnline(eventLines: string, sinceMs: number): OnlineAvatar[] {
  const online = new Map<string, OnlineAvatar>();
  for (const line of eventLines.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    let v: { type?: unknown; player?: unknown; ts?: unknown };
    try {
      v = JSON.parse(line) as typeof v;
    } catch {
      continue;
    }
    if ((v.type !== "login" && v.type !== "logout") || typeof v.player !== "string" || !v.player.trim()) continue;
    const ts = typeof v.ts === "string" ? v.ts : "";
    const at = Date.parse(ts);
    if (!Number.isNaN(at) && at < sinceMs) continue;
    const name = v.player.trim();
    if (v.type === "login") online.set(name.toLowerCase(), { name, since: ts });
    else online.delete(name.toLowerCase());
  }
  return [...online.values()];
}

/**
 * Both sources together. The chat server logs an avatar out when its chat connection idles,
 * while the character is still in the world; the game's events miss nobody who is in the world.
 * A check that must not miss anyone (before a restart) needs the union.
 */
export function mergeOnline(chat: OnlineReplay, world: readonly OnlineAvatar[]): OnlineReplay {
  const seen = new Set(chat.online.map((a) => a.name.toLowerCase()));
  const extra = world.filter((a) => !seen.has(a.name.toLowerCase())).map((a) => ({ ...a, worldOnly: true }));
  return { ...chat, online: [...chat.online, ...extra] };
}

/** `sqlite3 <db> "select id || '|' || name from avatar"` output to a map. */
export function parseAvatars(stdout: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const line of stdout.split("\n")) {
    const bar = line.indexOf("|");
    if (bar < 1) continue;
    const id = Number(line.slice(0, bar));
    const name = line.slice(bar + 1).trim();
    if (Number.isInteger(id) && name) map.set(id, name);
  }
  return map;
}

export function formatOnline(r: OnlineReplay): string {
  const head = r.online.length ? `${r.online.length} online` : "nobody online";
  const lines = [r.chatStarted ? `${head} (chat log since ${r.chatStarted})` : head];
  for (const a of r.online) lines.push(`  ${a.name}  since ${a.since || "?"}${a.worldOnly ? "  (in the world; the chat server shows them logged out)" : ""}`);
  return lines.join("\n");
}

// ---------------------------------------------------------------- chat log

/**
 * stationchat re-creates every room at startup and logs ~2,000 harmless
 * exceptions, and the game polls the room list every few seconds.
 */
export const CHAT_NOISE = /ROOM_ALREADYEXISTS|GETROOMSUMMARIES request received/;

// ---------------------------------------------------------------- readiness

export type Readiness = "ready" | "not ready" | "unknown";

/**
 * The last readiness line in the server log since the container started.
 * CentralServer prints `Cluster <name> is not ready for players.` while servers
 * start or restart, and `Cluster <name> is ready for players.` once all are up.
 */
export function lastReadiness(lines: string[], readyLine: string): { state: Readiness; line?: string } {
  const notReady = readyLine.replace(/\bis ready\b/, "is not ready");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (notReady !== readyLine && line.includes(notReady)) return { state: "not ready", line };
    if (line.includes(readyLine)) return { state: "ready", line };
  }
  return { state: "unknown" };
}

// ---------------------------------------------------------------- console

/**
 * The read-only console lines the agent may send. Everything else on the
 * console changes the galaxy (`game shutdown`, `game any runScript`, `planet …`,
 * `game kill`); those arrive as typed tools with their own guards (#29).
 */
const CONSOLE_READ_ONLY: RegExp[] = [
  /^runState$/,
  /^dbconnected$/,
  /^getPlanetServersCount$/,
  /^hasPlanetServer [a-z0-9_]+$/,
  /^game enumerate$/,
  /^game any info$/,
];

export const CONSOLE_ALLOWED = [
  "runState",
  "dbconnected",
  "getPlanetServersCount",
  "hasPlanetServer <scene>",
  "game enumerate",
  "game any info",
];

export function consoleLine(command: unknown): string {
  if (typeof command !== "string" || !command.trim()) {
    throw new Refusal(`usage: console <command>; read-only commands: ${CONSOLE_ALLOWED.join(", ")}`);
  }
  const line = command.trim().replace(/\s+/g, " ");
  if (!CONSOLE_READ_ONLY.some((re) => re.test(line))) {
    throw new Refusal(
      `"${line}" is not a read-only console command. Allowed: ${CONSOLE_ALLOWED.join(", ")}. Commands that change the galaxy are this service's own tools, each with its guard: use those.`,
    );
  }
  return line;
}

export interface GameServerRow {
  pid: string;
  ospid: string;
  address: string;
  scene: string;
}

/** `game enumerate`: one `pid, ospid, address, scene` row per game server. */
export function parseEnumerate(stdout: string): GameServerRow[] {
  const rows: GameServerRow[] = [];
  for (const line of stdout.split("\n")) {
    const parts = line.split(",").map((p) => p.trim());
    if (parts.length !== 4 || !/^\d+$/.test(parts[0] ?? "")) continue;
    rows.push({ pid: parts[0] ?? "", ospid: parts[1] ?? "", address: parts[2] ?? "", scene: parts[3] ?? "" });
  }
  return rows;
}

// ---------------------------------------------------------------- sql

export const SQL_MAX = 4000;

/**
 * One read-only Oracle query, as a single line for sqlplus.
 *
 * Text checks keep sqlplus itself safe: one line (so no `host`, `@script` or
 * other sqlplus command can follow the query), no `;` inside it (sqlplus would
 * end the statement there), and it must start with SELECT or WITH. The database
 * is the second guard: the script opens the transaction READ ONLY, so any DML
 * that slipped through fails with ORA-01456.
 */
export function readOnlyQuery(query: unknown): string {
  if (typeof query !== "string" || !query.trim()) {
    throw new Refusal('usage: sql "<select ...>"   (Oracle, read-only)');
  }
  let q = query.replace(/[\r\n\t]+/g, " ").trim();
  q = q.replace(/;+\s*$/, "").trim();
  if (q.length > SQL_MAX) throw new Refusal(`query is longer than ${SQL_MAX} characters`);
  if (q.includes(";")) throw new Refusal("one statement only: remove the ';' inside the query");
  if (!/^(select|with)\b/i.test(q)) throw new Refusal("read-only: the query must start with SELECT or WITH");
  if (/\bfor\s+update\b/i.test(q)) throw new Refusal("read-only: FOR UPDATE takes row locks");
  // WITH FUNCTION/PROCEDURE declares PL/SQL inline, and an autonomous-transaction
  // pragma there would write outside the read-only transaction.
  if (/^with\s+(function|procedure)\b/i.test(q) || /\bpragma\b/i.test(q)) {
    throw new Refusal("read-only: inline PL/SQL (WITH FUNCTION, PRAGMA) is not allowed");
  }
  return q;
}

/** sqlplus output without the wrapper's own feedback lines and runs of blank lines. */
export function cleanSqlOutput(out: string): string {
  return out
    .split("\n")
    .filter((l) => !/^(Transaction set\.|Rollback complete\.)\s*$/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The sqlplus script for one read-only query (piped on stdin). */
export function sqlScript(q: string): string {
  return [
    "set heading on feedback on pagesize 200 linesize 400 trimspool on trimout on tab off",
    "whenever sqlerror exit 1",
    "set transaction read only;",
    `${q};`,
    "rollback;",
    "exit",
    "",
  ].join("\n");
}

// ---------------------------------------------------------------- paths

/**
 * A path under the swg-main checkout for find / read: relative, no
 * `..`, one line, and inside one of `roots` (dsrc, exe, serverdata, …).
 * Returns the cleaned relative path.
 */
export function rootedPath(path: unknown, roots: readonly string[], what: string): string {
  if (typeof path !== "string" || !path.trim()) throw new Refusal(`${what} must be a path relative to the swg-main checkout, e.g. ${roots[0]}/...`);
  if (/[\r\n\0]/.test(path)) throw new Refusal(`${what} must be one line`);
  const p = path.trim().replace(/\\/g, "/");
  if (p.startsWith("/")) throw new Refusal(`${what} "${path}" must be relative to the swg-main checkout, not absolute`);
  const parts = p.split("/").filter((seg) => seg !== "" && seg !== ".");
  if (parts.includes("..")) throw new Refusal(`${what} "${path}" must not contain ..`);
  if (!parts.length || !roots.includes(parts[0] ?? "")) {
    throw new Refusal(`${what} "${path}" must be under ${roots.map((r) => `${r}/`).join(", ")}`);
  }
  return parts.join("/");
}

const FIND_LINE_MAX = 300;

/** grep -rn output (`<abs path>:<line>:<text>`) as `<path under root>:<line>: <trimmed text>`. */
export function formatGrepLines(stdout: string, root: string): string[] {
  const prefix = root.endsWith("/") ? root : `${root}/`;
  const out: string[] = [];
  // Most of the game's sources have CRLF line endings: drop the \r, or `.` stops before it and the line is lost.
  for (const line of stdout.split("\n")) {
    const raw = line.replace(/\r$/, "");
    if (!raw) continue;
    const m = /^(.*?):(\d+):(.*)$/.exec(raw);
    if (!m) continue;
    const path = m[1] ?? "";
    const file = path.startsWith(prefix) ? path.slice(prefix.length) : path;
    let text = (m[3] ?? "").trim();
    if (text.length > FIND_LINE_MAX) text = `${text.slice(0, FIND_LINE_MAX)}…`;
    out.push(`${file}:${m[2]}: ${text}`);
  }
  return out;
}
