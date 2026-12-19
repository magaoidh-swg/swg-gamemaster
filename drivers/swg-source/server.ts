import { posix } from "node:path";
import type { ContainerState, DockerCall, DockerClient, ExecOptions, ExecResult } from "../../packages/docker-engine/docker.js";
import type { BackupRecordBase, FindOptions, LogsOptions, ServerDriver } from "../../packages/server-driver/driver.js";
import { dockerSince, parseLogLines, resolveSince } from "../../packages/server-driver/logs.js";
import {
  backupLabel,
  backupStamp,
  bridgeLine,
  CATALOG_KINDS,
  encodeQuery,
  formatCatalogRows,
  formatPlaceRows,
  byNameFirst,
  formatEvent,
  ORACLE_NAME,
  parseBridgeReply,
  parseEventLine,
  parseEvents,
  REQUEST_ID,
  SCENE_ID,
  requestId,
  type AgentEvent,
  type BridgeMethod,
  type BridgeReply,
  type CatalogKind,
} from "./bridge.js";
import { SCRIPT_DATA_DIR, SCRIPT_SRC_DIR } from "./eval.js";
import { createGm, type Gm } from "./gm.js";
import { createResources, TABLES_RETRY_MS, type Resources } from "./resources.js";
import { OFFERS_ID, parseWarRegions, type WarRegion } from "../../packages/core/world.js";
import { parseStf } from "./quest-items.js";
import { askOver, newsUrlOf, writeOver } from "./voice.js";
import { sharedStore, type Store } from "../../packages/core/store.js";
import type { ApprovalPolicy } from "../../packages/core/approvals.js";
import type { Ruleset, SwitchId } from "../../packages/core/ruleset.js";
import type { TellIntakeMode } from "../../packages/core/intake.js";
import { createTailer } from "./tail.js";
import { createLease, LEASE_OFF_KEY, leaseRefused, saysNotLeased, type Lease } from "./lease.js";
import { saysNoLeaseWindow } from "./windows.js";
import { HERALD_ID } from "../../packages/core/attendance.js";
import {
  CHAT_NOISE,
  cleanSqlOutput,
  consoleLine,
  formatGrepLines,
  formatOnline,
  lastReadiness,
  parseAvatars,
  parseEnumerate,
  type GameServerRow,
  NotSent,
  readOnlyQuery,
  Refusal,
  replayOnline,
  replayWorldOnline,
  mergeOnline,
  rootedPath,
  sqlScript,
  type OnlineReplay,
} from "./parse.js";

/** The result of an operator's clean of one character (bridge 10): `handback <Name> cleaned: …`. */
const HANDBACK_CLEANED = /^handback \S.* cleaned: /;

export { Refusal };

/**
 * The SWG Source (swg-main) driver over the Docker Engine socket: status,
 * online, logs, console (read-only commands), sql (read-only), find, read
 * (openclaw-swg #28); the agent bridge with its game-master verbs, events and
 * tells (#29, #34, #31); Data Pump backup and a guarded restart.
 *
 * Nothing here names a deployment: container names and the database connect
 * string come from NgeSettings. Paths inside the server image default to the
 * upstream swg-main Docker layout (/swg-main, its chat/ and exe/linux/).
 */

export interface NgeSettings {
  /** Whether the news names the characters who took part ("Kira and Tobin") or describes them ("a smuggler and a pilot"). The News page's switch wins once it is set. Default true. */
  newsNames: boolean;
  /** Where a character that answers by itself gets its line: the Studio service's /studio/voice. Unset: no character can answer by itself. */
  voiceUrl?: string;
  /** The token this server and the Studio service share (the author role's). */
  voiceToken?: string;
  /** Where a model writes a rule-made headline again (the Studio service's /studio/news). Unset: the voice's address with /news for /voice; with neither, the News page has no switch for it. */
  newsUrl?: string;
  /** Docker container of the cluster (LoginServer, TaskManager and everything it starts, stationchat). No default. */
  serverContainer?: string;
  /** Docker container of Oracle. No default. */
  databaseContainer?: string;
  /** sqlplus connect string inside the database container, e.g. user/password@localhost/FREEPDB1. No default. */
  dbConnect?: string;
  socketPath: string;
  requestTimeoutMs: number;
  /** The swg-main checkout inside the server container (default /swg-main). */
  swgMainDir: string;
  /** CentralServer's console address and port inside the server container (default 127.0.0.1:61000). */
  consoleAddress: string;
  consolePort: number;
  /** The line CentralServer prints when every server is up (default "Cluster swg is ready for players"). */
  readyLine: string;
  /** stationchat's log and database, relative to swgMainDir unless absolute. */
  chatLog: string;
  chatDb: string;
  /** Top-level folders of swgMainDir that find and read may look in. */
  readRoots: string[];
  /** Where find searches when no path is given, relative to swgMainDir. */
  findDefaultPath: string;
  /** The bridge's event log and the tells-to-the-agent inbox, relative to swgMainDir unless absolute. */
  eventsFile: string;
  inboxFile: string;
  /** The name tells to the agent are addressed to, and replies come from ([ChatServer] agentChatName). */
  agentChatName: string;
  /**
   * Every name the game's chat server writes tells for: the game's `[ChatServer] agentChatName`
   * once it takes a list (Support, Writer, GM). Default: agentChatName alone. The Agents page warns
   * about a name the game does not write tells for.
   */
  chatNames: string[];
  /** Whether the service reads the game's inbox and answers it (tells.ts): on (the default) or off. */
  tellIntake: TellIntakeMode;
  /** What is particular about this server's world, in the owner's words; shown with every situation report. */
  setting: string;
  /** Characters an agent changes only after a person approved the call. */
  protectedCharacters: string[];
  /** Characters qatool may run /qatool as. Empty: qatool is off. */
  staffCharacters: string[];
  /** Characters the QA mode may change, until a list is saved on the Rules page. */
  testCharacters: string[];
  /** Item grants above this count wait for a person's approval. */
  bulkCount: number;
  /** Credit grants above this wait for a person's approval. */
  creditsCap: number;
  /** The most one character is given in a day, in credits' worth (packages/core/budget.ts). */
  budgetCharacterDay: number;
  /** The most one arc gives from its start to its end. */
  budgetArc: number;
  /** The most one agent (a role and a client) gives in a day. */
  budgetAgentDay: number;
  /** How long an async verb waits for its result event. */
  resultWaitMs: number;
  /** Pause between reads of the events file while waiting. */
  pollIntervalMs: number;
  /** expdp inside the database container. */
  expdpPath: string;
  /** Oracle directory object Data Pump writes into (created by the operator). */
  dataPumpDirectory: string;
  /** Schema backup exports. */
  backupSchema: string;
  /** eval sources (and their classes) kept in the cluster container; older ones are deleted. */
  evalKeep: number;
  /** The ruleset until a person saves one on the Rules page: `ruleset` in the settings file or SWG_MCP_RULESET (official, personal, testing, custom), and under custom `rules`, a value for each switch (packages/core/ruleset.ts). Unset: Official. */
  ruleset?: Ruleset;
  /** Under the configuration's Custom: a value for each switch; a switch left out is Official's. */
  rules?: Partial<Record<SwitchId, string>>;
  /** What of a role's calls waits for a person: none, risky or all. By role name, with `default` for the rest; a role with neither keeps its built-in policy (roles.ts). A policy saved on the Agents page wins over both. */
  approvalPolicy: Record<string, ApprovalPolicy>;
  /** How many hours a role's waiting approval can still be approved. By role name, with `default` for the rest. */
  approvalHours: Record<string, number>;
  /** Minutes between two readings of the game's database for the resource report. */
  resourceMinutes: number;
  /** The game's resourceTimeScale: seconds of its clock in one day of a resource type's life (86,400 unless its configuration says otherwise). */
  resourceTimeScale: number;
  /** Where the journal is kept between restarts. Unset: in memory only. */
  journalFile?: string;
  /** The story store (SQLite). Unset: stories are kept in memory. */
  storyFile?: string;
  /** A PostgreSQL URL for the store; wins over storyFile. */
  databaseUrl?: string;
}

export const REQUIRED_KEYS = {
  serverContainer: "the Docker container name of the SWG Source cluster",
  databaseContainer: "the Docker container name of the Oracle database",
  dbConnect: "the sqlplus connect string inside the database container (user/password@localhost/FREEPDB1)",
} as const;

export type RequiredKey = keyof typeof REQUIRED_KEYS;

export function missingConfig(key: RequiredKey): Refusal {
  return new Refusal(`${key} is not set (${REQUIRED_KEYS[key]}); set it in the server's configuration`);
}

export const FIND_DEFAULT_MAX = 50;
export const READ_MAX_LINES = 400;
const FIND_TIMEOUT_MS = 120_000;
const CONSOLE_TIMEOUT_S = 20;
const SQL_TIMEOUT_MS = 60_000;
/** Chat-log lines logs source=chat reads before filtering. */
const CHAT_TAIL = 20_000;

export interface Clock {
  now(): number;
  /** Defaults to a real timer. Tests pass one that moves now() instead. */
  sleep?(ms: number): Promise<void>;
}

export const realClock: Clock = { now: () => Date.now() };

/** restart refuses to stop a running server without a backup this recent. */
export const BACKUP_MAX_AGE_MS = 15 * 60_000;
const READY_WAIT_MS = 600_000;
const READY_POLL_MS = 3_000;
const STOP_GRACE_S = 300;
const STOP_TIMEOUT_MS = 330_000;
const EXPDP_TIMEOUT_MS = 900_000;
/** Lines events reads from the end of the events file before filtering. */
const EVENTS_TAIL = 5_000;
export const EVENTS_DEFAULT = 50;
export const CATALOG_DEFAULT = 30;
/** Result events remembered by id while waiting (results for other ids arrive in between). */
const SEEN_RESULTS_MAX = 200;
/** Most scene events one scene_events call returns. */
const SCENE_EVENTS_MAX = 200;
/** How far back the first read of a scene id looks. */
const SCENE_FIRST_READ_MS = 2 * 60 * 60 * 1000;
/** Where the store keeps the reader's place in the events file. */
const EVENTS_POSITION_KEY = "events_position";
const GONE_ACTORS_MAX = 500;
/** Scene event kinds after which an actor no longer exists. */
const ACTOR_GONE_KINDS: readonly string[] = ["defeated", "expired", "left_scene"];
export const SCENE_WAIT_DEFAULT_S = 20;
export const SCENE_WAIT_MAX_S = 50;
const ASYNC_METHODS: readonly BridgeMethod[] = ["inspect", "quest", "faction", "badge", "collection", "objvar", "inventory", "lots", "broadcast", "grant", "act", "spawn", "destroy", "qatool", "eval", "scene", "actor", "narrate", "chronicle", "situation", "ask", "waypoint", "interest", "effect", "handback"];

export interface NgeBackup extends BackupRecordBase {
  /** expdp exited 0 and reported the job successfully completed. */
  ok: boolean;
}

export interface NgeLogsOptions extends LogsOptions {
  /** server (docker logs, default) or chat (stationchat's log). */
  source?: unknown;
}

export interface NgeEventsOptions {
  since?: unknown;
  types?: unknown;
  tail?: unknown;
}

/** The NGE driver: the shared ServerDriver calls, the read-only console, and the agent bridge. */
export interface NgeServer extends ServerDriver<NgeBackup> {
  /** The names of the characters online now, lower case: from the chat server and the game's own login events. */
  onlineNames(signal?: AbortSignal): Promise<string[]>;
  logs(opts: NgeLogsOptions, signal?: AbortSignal): Promise<string>;
  console(command: unknown, signal?: AbortSignal): Promise<string>;
  /** One bridge call (§1): the parsed reply, after checking its id. */
  bridge(method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<BridgeReply>;
  /** The same, sent to the game server that runs this planet. Refuses when none does. */
  bridgeAt(scene: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<BridgeReply>;
  /** Which start of the game this is (when its container started), once the bridge answers; undefined while it is not up. */
  gameBoot(signal?: AbortSignal): Promise<string | undefined>;
  /** Wait for the `result` event with this id (default resultWaitMs). */
  waitForResult(id: string, timeoutMs?: number, signal?: AbortSignal): Promise<AgentEvent | undefined>;
  events(opts: NgeEventsOptions, signal?: AbortSignal): Promise<string>;
  /** Read the game's event file into the store every intervalMs, whether or not an agent is waiting. */
  startIntake(intervalMs: number): void;
  /** Be told of each read of the event file once it is stored and its place saved (issue #211: events start turns). */
  onEvents(listener: (events: readonly AgentEvent[]) => unknown): void;
  stopIntake(): void;
  /** Events of one scene that no call has returned yet; waits for the first. */
  sceneEvents(scene: unknown, waitSeconds: unknown, signal?: AbortSignal): Promise<string>;
  catalog(query: unknown, kind: unknown, max: unknown, signal?: AbortSignal): Promise<string>;
  /** The game-master verbs and the journal (gm.ts). */
  gm: Gm;
  /** The resource report: read from the game's database on a timer, kept in the store (resources.ts). */
  resources: Resources;
  /** The game's war score categories, from its own table; empty when it cannot be read. Never throws. */
  warRegions(signal?: AbortSignal): Promise<WarRegion[]>;
  /** The service's lease on each game server process (bridge 10, lease.ts): renewed by the clock, given up at a stop. */
  lease: Lease;
}

function clip(text: string, max = 1500): string {
  return text.trim().slice(0, max);
}

/**
 * The console exec: ServerConsole reads one line on stdin, sends it to
 * CentralServer, prints the reply and exits. Arguments are positional so
 * nothing from the agent is parsed by the shell.
 */
const CONSOLE_SH =
  'cd "$1/exe/linux" && printf "%s\\n" "$2" | timeout "$3" ./bin/ServerConsole -- -s ServerConsole serverAddress="$4" serverPort="$5"';

export function createServer(settings: NgeSettings, docker: DockerClient, clock: Clock = realClock): NgeServer {
  function need<K extends RequiredKey>(key: K): NonNullable<NgeSettings[K]> {
    const value = settings[key];
    if (value === undefined) throw missingConfig(key);
    return value as NonNullable<NgeSettings[K]>;
  }

  const inMain = (p: string) => (posix.isAbsolute(p) ? p : posix.join(settings.swgMainDir, p));

  const call = (signal?: AbortSignal, timeoutMs?: number): DockerCall | undefined => {
    if (!signal && timeoutMs === undefined) return undefined;
    const c: DockerCall = {};
    if (signal) c.signal = signal;
    if (timeoutMs !== undefined) c.timeoutMs = timeoutMs;
    return c;
  };

  async function run(
    container: string,
    cmd: string[],
    opts: { signal?: AbortSignal; timeoutMs?: number; allowFail?: boolean } & ExecOptions = {},
  ): Promise<ExecResult> {
    const execOpts: ExecOptions | undefined = opts.input !== undefined ? { input: opts.input } : undefined;
    const r = await docker.exec(container, cmd, call(opts.signal, opts.timeoutMs), execOpts);
    if (!opts.allowFail && r.code !== 0) {
      throw new Refusal(`docker exec ${container} exited ${r.code}: ${clip(r.stderr || r.stdout)}`, 5);
    }
    return r;
  }

  async function requireRunning(signal?: AbortSignal): Promise<string> {
    const name = need("serverContainer");
    const s = await docker.inspect(name, call(signal));
    if (s.status !== "running") throw new Refusal(`${name} is ${s.status}`, 3);
    return name;
  }

  async function consoleRaw(line: string, signal?: AbortSignal): Promise<string> {
    const name = need("serverContainer");
    const r = await run(
      name,
      ["sh", "-c", CONSOLE_SH, "sh", settings.swgMainDir, line, String(CONSOLE_TIMEOUT_S), settings.consoleAddress, String(settings.consolePort)],
      { signal, timeoutMs: (CONSOLE_TIMEOUT_S + 10) * 1000, allowFail: true },
    );
    if (r.code === 124) throw new Refusal(`console did not answer "${line}" within ${CONSOLE_TIMEOUT_S}s`, 5);
    if (r.code !== 0) throw new Refusal(`console exited ${r.code}: ${clip(r.stderr || r.stdout)}`, 5);
    return r.stdout.trim();
  }

  /** One sqlplus run in the database container, with this script on stdin. */
  async function sqlplus(script: string, signal?: AbortSignal): Promise<{ code: number; out: string }> {
    const db = need("databaseContainer");
    const connect = need("dbConnect");
    // -L: one login attempt, no prompt. -S: silent banner. The script is stdin.
    const r = await run(db, ["sqlplus", "-S", "-L", connect], {
      signal,
      timeoutMs: SQL_TIMEOUT_MS,
      input: script,
      allowFail: true,
    });
    return { code: r.code, out: r.stdout + r.stderr };
  }

  async function sqlRaw(q: string, signal?: AbortSignal): Promise<{ code: number; out: string }> {
    const r = await sqlplus(sqlScript(q), signal);
    return { code: r.code, out: cleanSqlOutput(r.out) };
  }

  /** The resource report's reader (resources.ts): the service's own constant queries, never an agent's. */
  const resources = createResources({
    unset: () => (["databaseContainer", "dbConnect"] as const).filter((key) => settings[key] === undefined).map((key) => `${key} is not set (${REQUIRED_KEYS[key]})`).join("; ") || undefined,
    sqlplus,
    readFile: async (relative, signal) => {
      if (settings.serverContainer === undefined) return undefined;
      const r = await run(settings.serverContainer, ["cat", "--", inMain(relative)], { signal, allowFail: true });
      return r.code === 0 ? r.stdout : undefined;
    },
    store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings),
    now: () => clock.now(),
    minutes: settings.resourceMinutes,
    timeScale: settings.resourceTimeScale,
    // a reading that wrote news: the terminals are sent it now (the game master is made on first use)
    newsChanged: () => void gmInstance?.syncNews(),
    // a reading may show a type an approved arc pattern waits for: its draft is written for a person
    afterReading: () => void gm().draftFromPatterns().catch((e: unknown) => console.error(`[swg-gamemaster] arc patterns: ${e instanceof Error ? e.message : String(e)}`)),
  });

  /** The game's war score categories: every row is one a push on the war score may name (the bridge's gcw verb). */
  const WAR_SCORE_TABLE = "dsrc/sku.0/sys.server/compiled/game/datatables/gcw/gcw_score_category.tab";
  /** The game's own names for those categories: the string file its scripts read a region's name from (`string_id("gcw_regions", <category>)`). */
  const WAR_NAMES_FILE = "serverdata/string/en/gcw_regions.stf";
  /**
   * Both are the game's own files: read once a day; again after five minutes when the names could not be read, and
   * by the next call after a few seconds when the table itself could not (the game may start after the service, #454).
   */
  let warKept: { at: number; rows: WarRegion[]; whole: boolean } | undefined;
  async function warRegions(signal?: AbortSignal): Promise<WarRegion[]> {
    if (warKept && clock.now() - warKept.at < (warKept.whole ? 24 * 60 * 60_000 : warKept.rows.length ? 5 * 60_000 : TABLES_RETRY_MS)) return warKept.rows;
    let rows: WarRegion[] = [];
    try {
      if (settings.serverContainer !== undefined) {
        const r = await run(settings.serverContainer, ["cat", "--", inMain(WAR_SCORE_TABLE)], { signal, allowFail: true });
        if (r.code === 0) {
          // a string file is binary: read as base64, like a quest's title (quest-items.ts). Without it the list stands, by id
          const names = await run(settings.serverContainer, ["base64", "-w0", "--", inMain(WAR_NAMES_FILE)], { signal, allowFail: true }).catch(() => undefined);
          rows = parseWarRegions(r.stdout, names?.code === 0 ? parseStf(Uint8Array.from(Buffer.from(names.stdout.trim(), "base64"))) : undefined);
        }
      }
    } catch {
      // the cluster container is not there: no list, and the form says so
    }
    warKept = { at: clock.now(), rows, whole: rows.some((r) => r.label !== undefined) };
    return rows;
  }

  async function online(signal?: AbortSignal): Promise<OnlineReplay> {
    const name = need("serverContainer");
    const log = await run(
      name,
      ["grep", "-E", "Registrar listening|LOGINAVATAR request|LOGOUTAVATAR request", "--", inMain(settings.chatLog)],
      { signal, allowFail: true },
    );
    if (log.code > 1) throw new Refusal(`cannot read the chat log ${settings.chatLog}: ${clip(log.stderr)}`, 5);
    const avatars = await run(
      name,
      ["sqlite3", inMain(settings.chatDb), "select id || '|' || name from avatar;"],
      { signal, allowFail: true },
    );
    if (avatars.code !== 0) throw new Refusal(`cannot read the chat database ${settings.chatDb}: ${clip(avatars.stderr)}`, 5);
    const chat = replayOnline(log.stdout, parseAvatars(avatars.stdout));
    // The game's own word, when the bridge has written any: nobody in the world is missed.
    try {
      const events = await run(name, ["grep", "-E", '"type":"(login|logout)"', "--", eventsPath()], { signal, allowFail: true });
      if (events.code > 1) return chat;
      const started = Date.parse((await docker.inspect(name, call(signal))).startedAt ?? "");
      return mergeOnline(chat, replayWorldOnline(events.stdout, Number.isNaN(started) ? 0 : started));
    } catch {
      return chat;
    }
  }

  async function logLinesSince(container: string, since: string, signal?: AbortSignal): Promise<string[]> {
    const r = await docker.logs(container, dockerSince(since), call(signal));
    return parseLogLines(r.stdout, r.stderr, since);
  }

  function refuse(what: string, why: string): never {
    throw new Refusal(`${what} is not available yet: ${why}`, 4);
  }

  const sleep = (ms: number) => (clock.sleep ? clock.sleep(ms) : new Promise<void>((r) => setTimeout(r, ms)));

  // ── the agent bridge ───────────────────────────────────────────────────────

  const eventsPath = () => inMain(settings.eventsFile);
  const eventsTail = createTailer(eventsPath(), (cmd, signal) => run(need("serverContainer"), cmd, { signal, allowFail: true }));
  const seen = new Map<string, AgentEvent>();
  let seq = 0;

  // Actors known to be gone, and why (the event kind that said so).
  const goneActors = new Map<string, string>();

  function remember(ev: AgentEvent): void {
    if (ev.type === "scene" && ev.scene) {
      if (ev.actor && ev.kind && ACTOR_GONE_KINDS.includes(ev.kind)) {
        goneActors.set(ev.actor, ev.kind);
        while (goneActors.size > GONE_ACTORS_MAX) goneActors.delete(goneActors.keys().next().value as string);
      }
      return;
    }
    if (ev.type !== "result" || !ev.id) return;
    // any result that says the bridge is not leased: the lease is renewed at once (lease.ts lost), whoever waits for it
    if (ev.ok === false && saysNotLeased(ev.detail)) void lease.lost(ev.detail ?? "").catch(() => false);
    // a window the game refused for want of a live lease (bridge 10, leaseOpens=1): the lease is looked at and renewed at once too
    else if (ev.ok === false && saysNoLeaseWindow(ev.detail)) void lease.lost(ev.detail ?? "").catch(() => false);
    seen.set(ev.id, ev);
    while (seen.size > SEEN_RESULTS_MAX) seen.delete(seen.keys().next().value as string);
  }

  const store = (): Promise<Store> => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings);

  /** Start the reader where the last run stopped, when the store remembers; otherwise at the end of the file. */
  async function primeTail(signal?: AbortSignal): Promise<void> {
    if (eventsTail.primed) return;
    try {
      const saved = await (await store()).kvGet(EVENTS_POSITION_KEY);
      const p = saved ? (JSON.parse(saved) as { offset?: unknown; inode?: unknown }) : undefined;
      if (p && typeof p.offset === "number") {
        eventsTail.primeAt(p.offset, typeof p.inode === "string" ? p.inode : undefined);
        return;
      }
    } catch {
      // No store, or nothing saved: start at the end.
    }
    await eventsTail.prime("end", signal);
  }

  let pumping: Promise<void> = Promise.resolve();
  /** Told of each read of the event file once it is stored: the turns the game's events start (wake.ts). */
  const listeners: Array<(events: readonly AgentEvent[]) => unknown> = [];
  let storeWarned = false;

  /**
   * The one reader of the events file. Each new line is parsed, remembered (results, actors that
   * are gone) and stored, and the position is saved. Calls are run one after another, so no line
   * is read twice.
   */
  function pump(signal?: AbortSignal): Promise<void> {
    const turn = pumping.then(async () => {
      await primeTail(signal);
      const events: AgentEvent[] = [];
      for (const line of await eventsTail.read(signal)) {
        const ev = parseEventLine(line);
        if (ev) events.push(ev);
      }
      if (!events.length) return;
      for (const ev of events) remember(ev);
      // Rewards and the next quest of a chain: started here, not awaited. They send bridge calls of
      // their own, whose results this same reader delivers.
      // a scene's defeats and expiries too: a story the server runs ends a fight scene on them
      // an event's herald (near, left, heard) and every logout: the attendance of the events that count it (#325)
      // a walk away from a phase's character that offers a story (#500): its open offer's Yes then starts nothing
      // a clean of handback mode's that ended (bridge 10, #566): what a read of that character says until their next login;
      // the result of an operator's clean of one character too, whenever it comes: its windows were closed by it
      const quests = events.filter((ev) => (ev.type === "result" && HANDBACK_CLEANED.test(ev.detail ?? "")) || ev.type === "chronicle" || ev.type === "prop" || ev.type === "login" || ev.type === "logout" || (ev.type === "scene" && (ev.kind === "defeated" || ev.kind === "expired" || ev.kind === "heard" || ((ev.kind === "near" || ev.kind === "left") && HERALD_ID.test(ev.scene ?? "")) || (ev.kind === "left" && OFFERS_ID.test(ev.scene ?? "")))) || ev.type === "answer" || ev.type === "report" || ev.type === "interest" || ev.type === "handback");
      if (quests.length) void gm().gameEvents(quests);
      try {
        const s = await store();
        await s.addEvents(
          events.map((ev) => ({
            ts: ev.ts || new Date(clock.now()).toISOString(),
            type: ev.type,
            player: (ev.type === "scene" ? ev.who : ev.player)?.toLowerCase(),
            // a login's "scene" is the planet; only a scene event's is a scene id
            scene: ev.type === "scene" ? ev.scene : undefined,
            actor: ev.actor,
            kind: ev.kind,
            raw: ev.raw,
          })),
        );
        const at = eventsTail.position();
        if (at) await s.kvSet(EVENTS_POSITION_KEY, JSON.stringify(at));
        // Stored and its place saved: only now is a read handed on, so a restart never hands it on twice.
        for (const listener of listeners) void listener(events);
      } catch (e) {
        if (!storeWarned) console.error(`[swg-gamemaster] events are not being stored: ${e instanceof Error ? e.message : String(e)}`);
        storeWarned = true;
      }
    });
    pumping = turn.catch(() => undefined);
    return turn;
  }

  let intake: ReturnType<typeof setInterval> | undefined;

  function newId(): string {
    seq += 1;
    return `${requestId(clock.now(), Math.random())}${seq.toString(36)}`;
  }

  /** `params.id`, when it is a valid request id, is used as the id (eval names its class after it). */
  // Which game server runs which planet. Asked again after half a minute, and after a miss.
  let gameServers: { at: number; rows: GameServerRow[] } | undefined;

  async function bridgeAt(scene: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<BridgeReply> {
    await requireRunning(signal);
    if (!gameServers || clock.now() - gameServers.at > 30_000) gameServers = { at: clock.now(), rows: parseEnumerate(await consoleRaw("game enumerate", signal)) };
    const pid = gameServers.rows.find((r) => r.scene === scene)?.pid;
    if (!pid) {
      gameServers = undefined;
      throw new Refusal(`no game server runs ${scene} now`, 3);
    }
    return bridge(method, params, signal, pid);
  }

  async function gameBoot(signal?: AbortSignal): Promise<string | undefined> {
    try {
      const state = await docker.inspect(need("serverContainer"), call(signal));
      if (state.status !== "running" || !state.startedAt) return undefined;
      return (await bridge("ping", {}, signal)).ok ? state.startedAt : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * One bridge call. A reply that is the game's exact refusal for want of the lease (bridge 10: `world` and `lair`
   * `action=place`, lease.ts LEASE_GATED) renews the lease on the process that refused it, once, and sends the call once
   * more with a new id; a second refusal, and any other refusal, is answered as it came. Any reply that says the bridge
   * is not leased, of any verb, marks the lease lost on that process and renews it at once (lease.ts `lost`).
   */
  async function bridge(method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal, target = "any"): Promise<BridgeReply> {
    const reply = await bridgeOnce(method, params, signal, target);
    if (reply.ok || !saysNotLeased(reply.text)) return reply;
    const renewed = lease.lost(reply.text, target, signal).catch(() => false);
    if (!leaseRefused(method, params, "reply", reply.text)) return reply;
    if (!(await renewed)) return reply;
    const { id: _id, ...again } = params;
    return bridgeOnce(method, again, signal, target);
  }

  async function bridgeOnce(method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal, target = "any"): Promise<BridgeReply> {
    // a game that is not running, or cannot be asked, was sent nothing: said so for certain (#392)
    try {
      await requireRunning(signal);
    } catch (e) {
      throw e instanceof NotSent ? e : new NotSent(e instanceof Error ? e.message : String(e), e instanceof Refusal ? e.code : 3);
    }
    const { id: wanted, ...rest } = params;
    const id = typeof wanted === "string" && REQUEST_ID.test(wanted) ? wanted : newId();
    const line = bridgeLine(method, encodeQuery({ id, ...rest }), target);
    // Start following the events file before the request goes out, so its
    // result cannot be written before the tailer's starting point.
    if (ASYNC_METHODS.includes(method) && !eventsTail.primed) {
      try {
        await primeTail(signal);
      } catch {
        // waitForResult reports the missing result; the call itself still goes out.
      }
    }
    return parseBridgeReply(await consoleRaw(line, signal), id);
  }

  async function waitForResult(id: string, timeoutMs = settings.resultWaitMs, signal?: AbortSignal): Promise<AgentEvent | undefined> {
    const deadline = clock.now() + timeoutMs;
    for (;;) {
      const hit = seen.get(id);
      if (hit) return hit;
      if (signal?.aborted) throw new Refusal("aborted");
      try {
        await pump(signal);
      } catch {
        // An unreadable events file is the same as no result yet.
      }
      const found = seen.get(id);
      if (found) return found;
      if (clock.now() >= deadline) return undefined;
      await sleep(settings.pollIntervalMs);
    }
  }

  /** The scene's events since the last call, waiting up to waitMs for the first one. */
  async function sceneEvents(scene: unknown, wait: unknown, signal?: AbortSignal): Promise<string> {
    if (typeof scene !== "string" || !SCENE_ID.test(scene)) throw new Refusal("scene: the scene id given to scene");
    const seconds = wait === undefined || wait === null ? SCENE_WAIT_DEFAULT_S : wait;
    if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < 0 || seconds > SCENE_WAIT_MAX_S) {
      throw new Refusal(`wait_seconds must be a whole number from 0 to ${SCENE_WAIT_MAX_S}`);
    }
    await requireRunning(signal);
    const s = await store();
    // What has been handed out is remembered in the store, per scene: a restart loses nothing.
    const cursorKey = `scene_cursor:${scene}`;
    const deadline = clock.now() + seconds * 1000;
    for (;;) {
      if (signal?.aborted) throw new Refusal("aborted");
      try {
        await pump(signal);
      } catch {
        // An unreadable events file is the same as no event yet.
      }
      const cursor = await s.kvGet(cursorKey);
      const fresh = await s.events(
        cursor !== undefined
          ? { type: "scene", scene, afterN: Number(cursor), ascending: true, limit: SCENE_EVENTS_MAX }
          : // first call for this scene id: an earlier scene of the same name is not replayed
            { type: "scene", scene, since: new Date(clock.now() - SCENE_FIRST_READ_MS).toISOString(), ascending: true, limit: SCENE_EVENTS_MAX },
      );
      if (fresh.length) {
        await s.kvSet(cursorKey, String(fresh[fresh.length - 1]?.n ?? 0));
        return fresh.map((e) => parseEventLine(e.raw)).filter((e): e is AgentEvent => e !== undefined).map(formatEvent).join("\n");
      }
      if (clock.now() >= deadline) return `(no events for scene ${scene} in ${seconds} s)`;
      await sleep(settings.pollIntervalMs);
    }
  }

  /** The result for `id` anywhere in the events file (a result that came after the wait). */
  async function findResult(id: string, signal?: AbortSignal): Promise<AgentEvent | undefined> {
    const hit = seen.get(id);
    if (hit) return hit;
    if (!REQUEST_ID.test(id)) return undefined;
    const r = await run(need("serverContainer"), ["grep", "-F", "-e", id, "--", eventsPath()], { signal, allowFail: true });
    if (r.code !== 0) return undefined;
    for (const ev of parseEvents(r.stdout)) remember(ev);
    return seen.get(id);
  }

  /** The lease on each game server process: what the game answered since this service started; the switch is a setting. */
  const lease: Lease = createLease({
    enumerate: async (signal) => {
      await requireRunning(signal);
      gameServers = { at: clock.now(), rows: parseEnumerate(await consoleRaw("game enumerate", signal)) };
      return gameServers.rows;
    },
    send: (pid, params, signal) => bridgeOnce("lease", params, signal, pid),
    info: (signal) => gm().bridgeInfo(signal),
    off: async () => {
      const kept = (await (await store()).settings())[LEASE_OFF_KEY];
      if (!kept?.value) return undefined;
      let why = "switched off";
      try {
        why = String((JSON.parse(kept.value) as { why?: unknown }).why ?? why);
      } catch {
        // a value that is not ours still switches it off
      }
      return { why, by: kept.by, at: kept.updated };
    },
    now: () => clock.now(),
    log: (line) => console.error(`[swg-gamemaster] ${line}`),
    // a process holds the lease again: a notice step that could not be set while it did not is set now (#556)
    onLeased: () => void gmInstance?.retryNotices(),
  });

  let gmInstance: Gm | undefined;
  const gm = () =>
    (gmInstance ??= createGm({
      settings,
      iso: () => new Date(clock.now()).toISOString(),
      newId,
      bridge,
      bridgeAt,
      gameBoot,
      onlineCount: async (signal) => {
        try {
          return (await online(signal)).online.length;
        } catch {
          return undefined;
        }
      },
      waitResult: (id, timeoutMs, signal) => waitForResult(id, timeoutMs, signal),
      recoverLease: (signal, pid) => lease.recover(signal, pid),
      lease: {
        view: () => lease.view(),
        isOff: () => lease.isOff(),
        switchOff: (signal, deadline) => lease.switchOff(signal, deadline),
        switchOn: (signal) => lease.switchOn(signal),
        setHandback: (pid, on) => lease.setHandback(pid, on),
        epoch: (pid) => lease.epoch(pid),
        forWindows: (signal, pid) => lease.forWindows(signal, pid),
        processOf: (scene) => lease.processOf(scene),
      },
      actorGone: (oid) => goneActors.get(oid),
      findResult,
      exec: async (cmd, opts, signal) => {
        const r = await run(need("serverContainer"), cmd, { signal, ...opts });
        return { code: r.code, stdout: r.stdout, stderr: r.stderr };
      },
      backup: async (label, signal) => {
        const text = await api.backup(label, signal);
        return { ok: lastBackup?.ok === true, text };
      },
      scriptDirs: { src: inMain(SCRIPT_SRC_DIR), data: inMain(SCRIPT_DATA_DIR) },
      mainPath: inMain,
      sleep: clock.sleep ? (ms) => (clock.sleep as (ms: number) => Promise<void>)(ms) : undefined,
      scenes: async (signal) => parseEnumerate(await consoleRaw("game enumerate", signal)).map((row) => row.scene),
      bridgeOn: (pid, method, params, signal) => bridgeOnce(method, params, signal, pid),
      zoneRows: async (signal) => {
        // the same answer tells bridgeAt which process runs a planet: one that was started again has a new number
        gameServers = { at: clock.now(), rows: parseEnumerate(await consoleRaw("game enumerate", signal)) };
        return gameServers.rows.map((row) => ({ scene: row.scene, pid: row.pid }));
      },
      voice: settings.voiceUrl ? askOver(settings.voiceUrl, settings.voiceToken) : undefined,
      writeNews: newsUrlOf(settings) ? writeOver(newsUrlOf(settings) as string, settings.voiceToken) : undefined,
      now: () => clock.now(),
      pump: (signal) => pump(signal),
      resourceLines: (planet) => resources.situation(planet),
      resourceVoice: (planet, asked) => resources.voice(planet, asked),
      liveType: (name) => resources.liveType(name),
      resourceFacts: () => resources.facts(),
      resourceViews: () => resources.views(),
      // the war score table's categories, for a war until (#499); an empty table is "cannot be read"
      warRegionNames: async () => {
        const rows = await warRegions().catch(() => []);
        return rows.length ? rows.map((r) => r.name) : undefined;
      },
      // who is online, one read for everyone (the countdown bar of a phase's last hour, #396)
      onlineNames: async (signal) => {
        try {
          return (await online(signal)).online.map((a) => a.name.trim().toLowerCase());
        } catch {
          return undefined;
        }
      },
      dbUnset: () => resources.off(),
      sqlplus,
    }));

  // ── backup and restart ─────────────────────────────────────────────────────

  let lastBackup: NgeBackup | null = null;

  async function waitReady(container: string, sinceIso: string, signal?: AbortSignal): Promise<boolean> {
    const deadline = clock.now() + READY_WAIT_MS;
    while (clock.now() < deadline) {
      if (signal?.aborted) throw new Refusal("aborted");
      await sleep(READY_POLL_MS);
      const lines = await logLinesSince(container, sinceIso, signal);
      if (lastReadiness(lines, settings.readyLine).state === "ready") return true;
    }
    return false;
  }

  const api: NgeServer = {
    async status(signal) {
      const lines: string[] = [];
      const serverName = settings.serverContainer;
      const dbName = settings.databaseContainer;
      let server: ContainerState | null = null;
      if (!serverName) lines.push("cluster: not configured (set config serverContainer)");
      else {
        server = await docker.inspect(serverName, call(signal));
        let head = `${serverName}: ${server.status}`;
        if (server.startedAt) head += ` since ${server.startedAt}`;
        if (server.restarts) head += `, ${server.restarts} restarts`;
        lines.push(head);
        if (server.image) lines.push(`  image ${server.image}`);
      }
      let db: ContainerState | null = null;
      if (!dbName) lines.push("database: not configured (set config databaseContainer)");
      else {
        db = await docker.inspect(dbName, call(signal));
        lines.push(`${dbName}: ${db.status}`);
      }
      if (serverName && server?.status === "running") {
        const part = async (label: string, fn: () => Promise<string>) => {
          try {
            lines.push(`  ${label}: ${await fn()}`);
          } catch (e) {
            lines.push(`  ${label}: unknown (${e instanceof Error ? e.message : String(e)})`);
          }
        };
        await part("cluster", async () => {
          const since = server?.startedAt && !server.startedAt.startsWith("0001") ? server.startedAt : "0";
          const r = lastReadiness(await logLinesSince(serverName, since, signal), settings.readyLine);
          return r.state === "unknown" ? "no readiness line yet" : r.state;
        });
        await part("central", async () => {
          const state = await consoleRaw("runState", signal);
          const planets = await consoleRaw("getPlanetServersCount", signal);
          const games = parseEnumerate(await consoleRaw("game enumerate", signal));
          const scenes = games.filter((g) => g.scene !== "database").length;
          return `${state || "?"}, ${planets || "?"} planet servers, ${scenes} game servers`;
        });
        // What the game's bridge said it is (the hello verb): its version, and what this service uses that it lacks.
        await part("bridge", () => gm().bridgeStatus(signal));
        // the lease on each game server process (bridge 10): without it the game observes nobody and keeps nothing placed
        for (const line of await lease.lines(signal).catch(() => [])) lines.push("  " + line);
        // which zones are up, in the words every tool uses for one that is not
        for (const line of await gm().zoneLines(signal).catch(() => [])) lines.push("  " + line);
        await part("online", async () => {
          const r = await online(signal);
          return r.online.length ? `${r.online.length} (${r.online.map((a) => a.name).join(", ")})` : "nobody";
        });
      }
      if (dbName && db?.status === "running" && settings.dbConnect) {
        try {
          const r = await sqlRaw("select to_char(last_save_timestamp, 'YYYY-MM-DD HH24:MI:SS') last_save from clock", signal);
          const m = /\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/.exec(r.out);
          lines.push(`  last world save: ${r.code === 0 && m ? m[0] : `unknown (${clip(r.out, 200)})`}`);
        } catch (e) {
          lines.push(`  last world save: unknown (${e instanceof Error ? e.message : String(e)})`);
        }
      }
      return lines.join("\n");
    },

    async online(signal) {
      await requireRunning(signal);
      return formatOnline(await online(signal));
    },

    async onlineNames(signal) {
      await requireRunning(signal);
      return (await online(signal)).online.map((a) => a.name.trim().toLowerCase());
    },

    async logs(opts, signal) {
      const name = need("serverContainer");
      const source = opts.source === undefined ? "server" : opts.source;
      if (source !== "server" && source !== "chat") throw new Refusal('source must be "server" or "chat"');
      const tail = opts.tail === undefined ? 200 : opts.tail;
      if (typeof tail !== "number" || !Number.isInteger(tail) || tail < 1) {
        throw new Refusal("tail must be a whole number of lines, 1 or more");
      }
      let grep: RegExp | null = null;
      if (opts.grep !== undefined && opts.grep !== "") {
        if (typeof opts.grep !== "string") throw new Refusal("grep must be a regular expression string");
        try {
          grep = new RegExp(opts.grep, "i");
        } catch (e) {
          throw new Refusal(`grep is not a valid regular expression: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      let lines: string[];
      if (source === "chat") {
        // The chat log has its own local-time stamps; `since` does not apply.
        const r = await run(name, ["tail", "-n", String(CHAT_TAIL), "--", inMain(settings.chatLog)], { signal, allowFail: true });
        if (r.code !== 0) throw new Refusal(`cannot read the chat log ${settings.chatLog}: ${clip(r.stderr)}`, 5);
        lines = r.stdout.split("\n").filter((l) => l.trim() && !CHAT_NOISE.test(l));
      } else {
        const sinceRaw = opts.since === undefined ? "10m" : opts.since;
        if (typeof sinceRaw !== "string") throw new Refusal("since must be a string like 10m, 1h30m, or an ISO time");
        const since = resolveSince(sinceRaw, clock.now());
        if (!since) throw new Refusal(`since "${sinceRaw}" is not a duration (10m, 1h30m, 45s) or a time`);
        lines = await logLinesSince(name, since, signal);
      }
      if (grep) lines = lines.filter((l) => (grep as RegExp).test(l));
      return lines.slice(-tail).join("\n") || "(nothing)";
    },

    async console(command, signal) {
      const line = consoleLine(command);
      await requireRunning(signal);
      return (await consoleRaw(line, signal)) || "(no reply)";
    },

    async find(opts: FindOptions, signal) {
      const pattern = opts.pattern;
      if (typeof pattern !== "string" || pattern === "") {
        throw new Refusal("usage: find <pattern> [path] [max]   (pattern is a fixed string unless regex is true)");
      }
      if (/[\r\n]/.test(pattern)) throw new Refusal("pattern must be one line");
      if (opts.regex !== undefined && typeof opts.regex !== "boolean") throw new Refusal("regex must be true or false");
      const max = opts.max === undefined ? FIND_DEFAULT_MAX : opts.max;
      if (typeof max !== "number" || !Number.isInteger(max) || max < 1) {
        throw new Refusal("max must be a whole number of lines, 1 or more");
      }
      const sub =
        opts.path === undefined || opts.path === ""
          ? settings.findDefaultPath
          : rootedPath(opts.path, settings.readRoots, "path");
      const name = need("serverContainer");
      const target = posix.join(settings.swgMainDir, sub);
      // An argv, never a shell string: the pattern and path reach grep as-is.
      // Compiled Java (.class) and binary IFFs are skipped; sources and .tab are text.
      // -H: name the file even when the path is one file, or the lines cannot be told from line numbers.
      const cmd = ["grep", "-rnIH", "--exclude=*.class", opts.regex === true ? "-E" : "-F", "-e", pattern, "--", target];
      const r = await run(name, cmd, { signal, timeoutMs: FIND_TIMEOUT_MS, allowFail: true });
      if (r.code === 1) return `(no match for ${JSON.stringify(pattern)} under ${sub})`;
      const lines = formatGrepLines(r.stdout, settings.swgMainDir);
      if (r.code !== 0 && !lines.length) throw new Refusal(`grep exited ${r.code}: ${clip(r.stderr || r.stdout)}`, 5);
      // grep found something this could not read: say so, never answer with nothing
      if (!lines.length) throw new Refusal(`grep matched under ${sub} but its output could not be read: ${clip(r.stdout)}`, 5);
      const out = lines.slice(0, max);
      if (lines.length > max) out.push(`(${lines.length - max} more line(s) not shown; narrow the pattern or path, or raise max)`);
      if (r.code !== 0) out.push(`(grep exited ${r.code}: ${clip(r.stderr, 300)})`);
      return out.join("\n");
    },

    async read(path, fromLine, maxLines, signal) {
      const rel = rootedPath(path, settings.readRoots, "path");
      const from = fromLine === undefined ? 1 : fromLine;
      const count = maxLines === undefined ? READ_MAX_LINES : maxLines;
      if (typeof from !== "number" || !Number.isInteger(from) || from < 1) throw new Refusal("from_line must be 1 or more");
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > READ_MAX_LINES) {
        throw new Refusal(`max_lines must be between 1 and ${READ_MAX_LINES}`);
      }
      const name = need("serverContainer");
      const abs = posix.join(settings.swgMainDir, rel);
      const to = from + count - 1;
      // awk prints the range, then the file's line count on a line of its own
      // (print always ends the line, even when the file's last line has no newline).
      const r = await run(
        name,
        ["awk", "-v", `a=${from}`, "-v", `b=${to}`, "NR >= a && NR <= b { print } END { print NR }", abs],
        { signal, allowFail: true },
      );
      if (r.code !== 0) throw new Refusal(`cannot read ${rel}: ${clip(r.stderr || r.stdout, 300)}`, 5);
      const all = (r.stdout.endsWith("\n") ? r.stdout.slice(0, -1) : r.stdout).split("\n");
      const total = Number(all.pop() ?? "0") || 0;
      const shown = all;
      if (!total) return `${rel}: (empty file)`;
      if (from > total) return `${rel}: only ${total} line(s)`;
      const width = String(from + shown.length - 1).length;
      const numbered = shown.map((line, i) => `${String(from + i).padStart(width)}  ${line}`);
      const end = from + shown.length - 1;
      numbered.unshift(`${rel} lines ${from}-${end} of ${total}`);
      if (end < total) numbered.push(`(more: from_line=${end + 1})`);
      return numbered.join("\n");
    },

    async sql(query, signal) {
      const q = readOnlyQuery(query);
      const r = await sqlRaw(q, signal);
      if (r.code === 0) return r.out || "(no rows)";
      return r.out ? `${r.out}\n(sqlplus exited ${r.code})` : `(sqlplus exited ${r.code} with no output)`;
    },

    async save() {
      refuse(
        "an on-demand save",
        "the NGE console has no save command (only the in-game god command /server startSave). The cluster saves on its own schedule; status shows the last save.",
      );
    },

    async backup(label, signal) {
      const tag = backupLabel(label);
      const db = need("databaseContainer");
      const connect = need("dbConnect");
      const dir = settings.dataPumpDirectory.toUpperCase();
      const schema = settings.backupSchema.toUpperCase();
      if (!ORACLE_NAME.test(dir)) throw new Refusal(`config dataPumpDirectory "${settings.dataPumpDirectory}" is not an Oracle name`);
      if (!ORACLE_NAME.test(schema)) throw new Refusal(`config backupSchema "${settings.backupSchema}" is not an Oracle name`);
      const state = await docker.inspect(db, call(signal));
      if (state.status !== "running") throw new Refusal(`${db} is ${state.status}`, 3);
      // The directory object is the operator's: it maps to a volume so dumps
      // outlive the container. all_directories lists only those this user may use.
      const check = await sqlRaw(`select 'DIR=' || directory_path as p from all_directories where directory_name = '${dir}'`, signal);
      if (check.code !== 0) throw new Refusal(`cannot check the Oracle directory ${dir}: ${clip(check.out, 400)}`, 5);
      // Anchored: the column header must never read as a path.
      const found = /^DIR=(\S.*)$/m.exec(check.out);
      if (!found) {
        throw new Refusal(
          `refused: the Oracle directory object ${dir} does not exist or the backup user cannot use it. The operator creates it on a volume, e.g. as SYSDBA: create directory ${dir} as '/opt/oracle/backups'; grant read, write on directory ${dir} to <user>; (config dataPumpDirectory names it)`,
          4,
        );
      }
      const dirPath = (found[1] ?? "").trim();
      const at = clock.now();
      const base = `swgnge-${backupStamp(at)}-${tag}`;
      const r = await run(
        db,
        [
          settings.expdpPath,
          connect,
          `schemas=${schema}`,
          `directory=${dir}`,
          `dumpfile=${base}.dmp`,
          `logfile=${base}.log`,
          // One consistent point in time while the cluster keeps writing.
          "flashback_time=systimestamp",
        ],
        { signal, timeoutMs: EXPDP_TIMEOUT_MS, allowFail: true },
      );
      const out = `${r.stdout}\n${r.stderr}`;
      const ok = r.code === 0 && /successfully completed/i.test(out);
      const file = `${dirPath.replace(/\/+$/, "")}/${base}.dmp`;
      lastBackup = { at, dir: file, ok };
      const tail = out.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-8);
      return [
        `backup ${file} (directory ${dir}, schema ${schema}, log ${base}.log)`,
        ...tail.map((l) => `  ${l}`),
        ok
          ? "backup complete. Old dumps are not pruned; the operator manages the volume."
          : `backup FAILED (expdp exited ${r.code}): restart will not accept it`,
      ].join("\n");
    },

    async restart(action, signal) {
      if (action !== "stop" && action !== "start" && action !== "restart") {
        throw new Refusal("usage: stop | start | restart");
      }
      const name = need("serverContainer");
      const state = await docker.inspect(name, call(signal));
      if (state.status === "missing") throw new Refusal(`${name} is missing`, 3);
      if (action !== "start" && state.status === "running") {
        // A stop kicks everyone, and is where an unsaved or corrupt world is lost.
        let who: OnlineReplay;
        try {
          who = await online(signal);
        } catch (e) {
          throw new Refusal(
            `refused: cannot tell who is online (${e instanceof Error ? e.message : String(e)}); ${action} needs nobody online`,
            3,
          );
        }
        if (who.online.length) {
          throw new Refusal(
            `refused: ${who.online.length} player(s) online (${who.online.map((a) => a.name).join(", ")}); ${action} needs nobody online`,
            3,
          );
        }
        const b = lastBackup;
        const fresh = b && b.ok && clock.now() - b.at < BACKUP_MAX_AGE_MS;
        if (!fresh) {
          const why = !b
            ? "no backup taken by backup since this server started"
            : !b.ok
              ? `the last backup (${b.dir}) failed`
              : `the last backup (${b.dir}) is ${Math.round((clock.now() - b.at) / 60_000)} min old`;
          throw new Refusal(`refused: ${why}; run backup first (it must complete and be under ${BACKUP_MAX_AGE_MS / 60_000} min old)`, 3);
        }
      }
      const since = new Date(clock.now()).toISOString();
      if (action === "stop") {
        const r = await docker.lifecycle(name, "stop", STOP_GRACE_S, call(signal, STOP_TIMEOUT_MS));
        return r.changed ? `${name} stopped (graceful: SIGTERM, the entrypoint saves, up to ${STOP_GRACE_S} s)` : `${name} was already stopped`;
      }
      if (action === "start") {
        const r = await docker.lifecycle(name, "start", undefined, call(signal));
        if (!r.changed) return `${name} is already running`;
      } else {
        await docker.lifecycle(name, "restart", STOP_GRACE_S, call(signal, STOP_TIMEOUT_MS));
      }
      const ok = await waitReady(name, since, signal);
      return ok
        ? `${name}: ${settings.readyLine}`
        : `${name} did not log "${settings.readyLine}" within ${READY_WAIT_MS / 60_000} min; check logs since=15m`;
    },

    lastBackup() {
      return lastBackup;
    },

    bridge,
    bridgeAt,
    gameBoot,
    waitForResult,
    sceneEvents,
    lease,

    onEvents(listener) {
      listeners.push(listener);
    },

    startIntake(intervalMs) {
      if (intake) return;
      intake = setInterval(() => {
        // A stopped game, or no events file yet: nothing to read this time.
        pump().catch(() => undefined);
      }, Math.max(500, intervalMs));
      intake.unref?.();
    },

    stopIntake() {
      if (intake) clearInterval(intake);
      intake = undefined;
    },

    async events(opts, signal) {
      const name = need("serverContainer");
      const tail = opts.tail === undefined ? EVENTS_DEFAULT : opts.tail;
      if (typeof tail !== "number" || !Number.isInteger(tail) || tail < 1 || tail > 500) {
        throw new Refusal("tail must be a whole number from 1 to 500");
      }
      let types: string[] = [];
      if (opts.types !== undefined) {
        const raw = Array.isArray(opts.types) ? opts.types : typeof opts.types === "string" ? opts.types.split(",") : null;
        if (!raw || raw.some((t) => typeof t !== "string")) throw new Refusal("types: a list of event types, e.g. [\"result\", \"login\"]");
        types = (raw as string[]).map((t) => t.trim()).filter(Boolean);
      }
      let sinceMs: number | undefined;
      if (opts.since !== undefined && opts.since !== "") {
        if (typeof opts.since !== "string") throw new Refusal("since must be a duration (10m, 1h30m) or an ISO time");
        const iso = resolveSince(opts.since, clock.now());
        if (!iso) throw new Refusal(`since "${opts.since}" is not a duration (10m, 1h30m, 45s) or a time`);
        sinceMs = Date.parse(iso);
      }
      const r = await run(name, ["tail", "-n", String(EVENTS_TAIL), "--", eventsPath()], { signal, allowFail: true });
      if (r.code !== 0) {
        if (/No such file/i.test(r.stderr)) return `no events yet: ${settings.eventsFile} does not exist (the bridge writes it on its first event)`;
        throw new Refusal(`cannot read ${settings.eventsFile}: ${clip(r.stderr || r.stdout, 300)}`, 5);
      }
      let evs = parseEvents(r.stdout);
      for (const ev of evs) remember(ev);
      if (types.length) evs = evs.filter((e) => types.includes(e.type));
      if (sinceMs !== undefined) evs = evs.filter((e) => Date.parse(e.ts) >= (sinceMs as number));
      const shown = evs.slice(-tail);
      return shown.length ? shown.map(formatEvent).join("\n") : "(no matching events)";
    },

    async catalog(query, kind, max, signal) {
      if (typeof query !== "string" || !query.trim() || query.length > 100 || /[\r\n]/.test(query)) {
        throw new Refusal("query: text to look for (one line, up to 100 characters), e.g. rifle, krayt, medic, stim");
      }
      let kinds: CatalogKind[];
      if (kind === undefined || kind === "" || kind === "all") kinds = (Object.keys(CATALOG_KINDS) as CatalogKind[]).filter((k) => !("explicitOnly" in CATALOG_KINDS[k]));
      else if (typeof kind === "string" && kind in CATALOG_KINDS) kinds = [kind as CatalogKind];
      else throw new Refusal(`kind must be one of ${Object.keys(CATALOG_KINDS).join(", ")} (or omit it for all)`);
      const limit = max === undefined ? CATALOG_DEFAULT : max;
      if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 200) throw new Refusal("max must be from 1 to 200");
      const name = need("serverContainer");
      const search = async (text: string): Promise<{ out: string[]; hits: number }> => {
        const out: string[] = [];
        let total = 0;
        let hits = 0;
        for (const k of kinds) {
          const table = CATALOG_KINDS[k];
          if (k === "place") {
            // one table per planet; a row is: name, circle or rectangle, centre x, centre z, radius
            const found = await run(name, ["grep", "-r", "-i", "-F", "--include=region_*.tab", "-e", text, "--", inMain(table.path)], { signal, allowFail: true });
            const rows = formatPlaceRows(found.stdout);
            if (!rows.length) continue;
            hits += rows.length;
            const room = Math.max(0, limit - total);
            out.push(`[place] ${rows.length} match(es); use as ${table.use}`);
            for (const row of rows.slice(0, room)) out.push(`  ${row}`);
            if (rows.length > room) out.push(`  (${rows.length - room} more not shown; narrow the query or raise max)`);
            total += Math.min(rows.length, room);
            continue;
          }
          const r = await run(name, ["grep", "-n", "-i", "-F", "-e", text, "--", inMain(table.path)], { signal, allowFail: true });
          if (r.code === 2) {
            out.push(`[${k}] cannot read ${table.path}: ${clip(r.stderr, 200)}`);
            continue;
          }
          // the row is matched whole (a creature's group, an item's script), so the names that match come first
          const rows = byNameFirst("nameColumn" in table ? formatCatalogRows(r.stdout, 7, table.nameColumn, table.namePrefix) : formatCatalogRows(r.stdout), text);
          if (!rows.length) continue;
          hits += rows.length;
          const room = Math.max(0, limit - total);
          out.push(`[${k}] ${rows.length} match(es); use as ${table.use}`);
          for (const row of rows.slice(0, room)) out.push(`  ${row.name}${row.text ? `  | ${row.text}` : ""}`);
          if (rows.length > room) out.push(`  (${rows.length - room} more not shown; narrow the query or raise max)`);
          total += Math.min(rows.length, room);
        }
        return { out, hits };
      };
      const q = query.trim();
      const first = await search(q);
      // Datatable names have no spaces ("womp rat" is womprat): try once more without them.
      const squeezed = q.replace(/\s+/g, "");
      if (!first.hits && squeezed !== q) {
        const again = await search(squeezed);
        if (again.hits) return [`(no match for ${JSON.stringify(q)}; showing matches for ${JSON.stringify(squeezed)})`, ...again.out].join("\n");
      }
      return first.out.length ? first.out.join("\n") : `(no ${kinds.join("/")} matches ${JSON.stringify(q)}${squeezed !== q ? ` or ${JSON.stringify(squeezed)}` : ""})`;
    },

    get gm() {
      return gm();
    },

    resources,
    warRegions,
  };
  return api;
}
