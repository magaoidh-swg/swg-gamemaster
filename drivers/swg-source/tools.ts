import { APPROVAL_HOURS_DEFAULT, callerNow, NeedsApproval, needsPerson } from "../../packages/core/approvals.js";
import { spotFrom, withBearings } from "../../packages/core/bearing.js";
import { feedbackTool, proposalTool, reviewServerOf } from "../../packages/core/review.js";
import { sharedStore } from "../../packages/core/store.js";
import { isHours, isPolicy, perRole } from "../../packages/core/modes.js";
import { rulesetConfig } from "../../packages/core/ruleset.js";
import { ERROR_PREFIX, textResult, type ToolDefinition } from "../../packages/core/tool.js";
import { approvalTool } from "./approvals.js";
import { ticketTool } from "./tickets.js";
import { notesTool } from "./notes.js";
import type { DockerClient } from "../../packages/docker-engine/docker.js";
import {
  ASK_CHOICE_MAX,
  ASK_CHOICES_MAX,
  BADGE_ACTIONS,
  BROADCAST_MAX,
  BROADCAST_SCOPES,
  CATALOG_KINDS,
  COLLECTION_ACTIONS,
  FACTION_ACTIONS,
  FACTION_STATUS,
  FACTIONS,
  GRANT_ITEM_MAX,
  GRANT_KINDS,
  OBJVAR_ACTIONS,
  OBJVAR_TYPES,
  PLAYER_ACTIONS,
  QUEST_ACTIONS,
  ACTOR_ACTIONS,
  ACTOR_TEXT_MAX,
  NARRATE_HOW,
  NARRATE_MAX,
  TIMER_SECONDS_MAX,
  REACT_THEN,
  REACT_WHEN,
  SCENE_ACTORS_MAX,
  SCENE_EVENT_KINDS,
  STORY_ACTIONS,
  CHRONICLE_ACTIONS,
  CHRONICLE_CHAIN_MAX,
  CHRONICLE_REWARD_KINDS,
  CHRONICLE_REWARDS_MAX,
  CHRONICLE_TOGETHER_MAX,
  PROP_MINUTES_MAX,
  PROP_TEMPLATE,
  ARC_ACTIONS,
  WORLD_ACTIONS,
  NEWS_ACTIONS,
  ARC_NOTE_MAX,
  CHRONICLE_ACTIVE_MAX,
  CHRONICLE_PLANETS,
  CHRONICLE_TASKS_MAX,
  RELIC_GOTO_ANYWHERE,
  TOUGHNESS,
  SPAWN_MAX,
  SPAWN_RADIUS_MAX,
  TELL_MAX,
  ASK_ACTIONS,
  ASK_KINDS,
  ASK_MINUTES_DEFAULT,
  ASK_MINUTES_MAX,
  ASK_TEXT_MAX,
  LOGIN_MESSAGE_MAX,
  WAYPOINT_COLORS,
} from "./bridge.js";
import { EVAL_CODE_MAX, EVAL_KEEP_DEFAULT, EVAL_MODES } from "./eval.js";
import { EFFECT_RANGE } from "./bridge10.js";
import { preparePayout } from "./payout.js";
import { BUDGET_DEFAULTS, BULK_COUNT_DEFAULT, CREDITS_CAP_DEFAULT, fmt, LEVEL_MAX, LOOT_REWARD_COUNT_MAX, rewardTable } from "../../packages/core/budget.js";
import { CONTENT_KIND_HELP } from "../../packages/core/content.js";
import { commonFields, dataFields, placingFields } from "../../packages/core/content-form.js";
import { LOOKUP_QUERY, rowLines, type LookupKind } from "../../packages/core/catalog.js";
import { pointQuery } from "../../packages/core/placecheck.js";
import { FIT_USES, type FitUse } from "../../packages/core/fit.js";
import { MAP_CATEGORIES } from "../../packages/core/places.js";
import { PLAN_STEP_KINDS } from "../../packages/core/plan.js";
import { ASK_WAIT_DEFAULT_S, ASK_WAIT_MAX_S } from "./verbs.js";
import { REWARD_CHOICE_DAYS } from "./reward-choice.js";
import { CONTENT_KINDS, STORY_BRIEF_MAX, STORY_NOTE_MAX, STORY_OPEN_MAX } from "../../packages/core/store.js";
import { A_FEW, CRATE_REFUSAL, LEAVING_DAYS, RESOURCE_CRATE_FOLDER, RESOURCE_FLOOR, RESOURCE_KEEP_DAYS, RESOURCE_MINUTES_DEFAULT, RESOURCE_TIME_SCALE_DEFAULT } from "../../packages/core/resources.js";
import { RESOURCE_ACTIONS } from "./resources.js";
import { GROUND_ACTIONS } from "./ground.js";
import { STRUCTURE_CLEAR_M } from "../../packages/core/ground.js";
import { guideTool } from "./guides.js";
import { parseTellIntake } from "./tells.js";
import { docLines } from "./tool-docs.js";
import { CONSOLE_ALLOWED, Refusal } from "./parse.js";
import {
  BACKUP_MAX_AGE_MS,
  CATALOG_DEFAULT,
  createServer,
  EVENTS_DEFAULT,
  FIND_DEFAULT_MAX,
  READ_MAX_LINES,
  SCENE_WAIT_DEFAULT_S,
  SCENE_WAIT_MAX_S,
  type Clock,
  type NgeServer,
  type NgeSettings,
} from "./server.js";

type PluginCfg = {
  serverContainer?: unknown;
  databaseContainer?: unknown;
  dbConnect?: unknown;
  socketPath?: unknown;
  requestTimeoutMs?: unknown;
  swgMainDir?: unknown;
  consoleAddress?: unknown;
  consolePort?: unknown;
  readyLine?: unknown;
  chatLog?: unknown;
  chatDb?: unknown;
  readRoots?: unknown;
  findDefaultPath?: unknown;
  eventsFile?: unknown;
  inboxFile?: unknown;
  agentChatName?: unknown;
  chatNames?: unknown;
  tellIntake?: unknown;
  voiceUrl?: unknown;
  voiceToken?: unknown;
  newsUrl?: unknown;
  newsNames?: unknown;
  setting?: unknown;
  protectedCharacters?: unknown;
  staffCharacters?: unknown;
  testCharacters?: unknown;
  bulkCount?: unknown;
  creditsCap?: unknown;
  budgetCharacterDay?: unknown;
  budgetArc?: unknown;
  budgetAgentDay?: unknown;
  resultWaitMs?: unknown;
  pollIntervalMs?: unknown;
  expdpPath?: unknown;
  dataPumpDirectory?: unknown;
  backupSchema?: unknown;
  evalKeep?: unknown;
  resourceMinutes?: unknown;
  resourceTimeScale?: unknown;
  journalFile?: unknown;
  storyFile?: unknown;
  databaseUrl?: unknown;
  approvalPolicy?: unknown;
  ruleset?: unknown;
  rules?: unknown;
  approvalHours?: unknown;
};

/** Character first names from config: strings, trimmed, letters ' and - only. */
function names(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && /^[A-Za-z][A-Za-z'-]*$/.test(v.trim())).map((v) => v.trim());
}

/** The names the game's chat server writes tells for: a list, or one comma-separated line as the game's own setting is written. */
function chatNames(value: unknown, one: string): string[] {
  const given = typeof value === "string" ? value.split(",") : Array.isArray(value) ? value : [];
  const out = given.filter((v): v is string => typeof v === "string" && /^[A-Za-z][A-Za-z0-9'-]{1,39}$/.test(v.trim())).map((v) => v.trim());
  const seen = new Map<string, string>();
  for (const n of out) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
  return seen.size ? [...seen.values()] : [one];
}

function str(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function opt(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function dir(value: unknown, fallback: string): string {
  const s = opt(value);
  return s === undefined ? fallback : s.replace(/\/+$/, "") || "/";
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** What every tool that gives says about the table and the budgets, with this server's numbers. */
const BUDGET_NOTE = (settings: Pick<NgeSettings, "budgetCharacterDay" | "budgetAgentDay">): string =>
  `Rewards are small and fit the character's level. This server holds every gift to the reward table (in credits, three destroy missions' top pay at that level; in experience, what one of the game's tier 3 quests pays: ${[10, 30, 50, 90].map((l) => `level ${l}: ${fmt(rewardTable(l).credits)} credits and ${fmt(rewardTable(l).xp)} xp`).join("; ")}) and to budgets counted in credits' worth (credits as they are, 10 xp = 1, an object = 1,000, a skill = 5,000, a buff = 100, a loot roll = the most its table can make, as catalog kind=loot says): ${fmt(settings.budgetCharacterDay)} for one character in a day, ${fmt(settings.budgetAgentDay)} for all you give in a day. Above the table or over a budget, the call waits for a person's approval and the reason says the numbers. history player=<name> shows what a character was given and what is left of their day. Never split a gift to get under a limit: the day's total is what counts.`;

/** The swg-main folders find and read look in by default: scripts and data, configs, server data. */
export const DEFAULT_READ_ROOTS = ["dsrc", "exe", "serverdata"];

/**
 * Plugin config to settings. Container names and the connect string name a
 * deployment and have no default; the tools that need them refuse until set.
 * The other defaults are the upstream swg-main Docker layout.
 */
export function resolveSettings(raw: unknown): NgeSettings {
  const cfg = (raw ?? {}) as PluginCfg;
  const roots = Array.isArray(cfg.readRoots)
    ? (cfg.readRoots as unknown[]).filter((v): v is string => typeof v === "string" && /^[A-Za-z0-9_.-]+$/.test(v) && v !== "..")
    : [];
  const settings: NgeSettings = {
    socketPath: str(cfg.socketPath, "/var/run/docker.sock"),
    requestTimeoutMs: num(cfg.requestTimeoutMs, 120_000),
    swgMainDir: dir(cfg.swgMainDir, "/swg-main"),
    consoleAddress: str(cfg.consoleAddress, "127.0.0.1"),
    consolePort: num(cfg.consolePort, 61000),
    readyLine: str(cfg.readyLine, "Cluster swg is ready for players"),
    chatLog: str(cfg.chatLog, "chat/var/log/swgchat.log"),
    chatDb: str(cfg.chatDb, "chat/var/stationapi/stationchat.db"),
    readRoots: roots.length ? roots : [...DEFAULT_READ_ROOTS],
    findDefaultPath: str(cfg.findDefaultPath, "dsrc/sku.0/sys.server/compiled/game").replace(/^\/+|\/+$/g, ""),
    eventsFile: str(cfg.eventsFile, "exe/linux/logs/gm-bridge-events.jsonl"),
    inboxFile: str(cfg.inboxFile, "exe/linux/logs/agent-inbox.jsonl"),
    agentChatName: str(cfg.agentChatName, "Holocron"),
    chatNames: chatNames(cfg.chatNames, str(cfg.agentChatName, "Holocron")),
    tellIntake: parseTellIntake(cfg.tellIntake),
    setting: str(cfg.setting, "").slice(0, 2000),
    protectedCharacters: names(cfg.protectedCharacters),
    staffCharacters: names(cfg.staffCharacters),
    testCharacters: names(cfg.testCharacters),
    bulkCount: num(cfg.bulkCount, BULK_COUNT_DEFAULT),
    creditsCap: num(cfg.creditsCap, CREDITS_CAP_DEFAULT),
    budgetCharacterDay: num(cfg.budgetCharacterDay, BUDGET_DEFAULTS.characterDay),
    budgetArc: num(cfg.budgetArc, BUDGET_DEFAULTS.arc),
    budgetAgentDay: num(cfg.budgetAgentDay, BUDGET_DEFAULTS.agentDay),
    resultWaitMs: num(cfg.resultWaitMs, 15_000),
    pollIntervalMs: num(cfg.pollIntervalMs, 500),
    expdpPath: str(cfg.expdpPath, "/opt/oracle/product/26ai/dbhomeFree/bin/expdp"),
    dataPumpDirectory: str(cfg.dataPumpDirectory, "SWG_BACKUPS"),
    backupSchema: str(cfg.backupSchema, "SWG"),
    evalKeep: Math.floor(num(cfg.evalKeep, EVAL_KEEP_DEFAULT)),
    // From once a minute to once a day; the game itself looks for a missing resource type once an hour.
    resourceMinutes: Math.min(1440, Math.max(1, Math.floor(num(cfg.resourceMinutes, RESOURCE_MINUTES_DEFAULT)))),
    resourceTimeScale: Math.floor(num(cfg.resourceTimeScale, RESOURCE_TIME_SCALE_DEFAULT)),
    approvalPolicy: perRole(cfg.approvalPolicy, isPolicy),
    approvalHours: perRole(cfg.approvalHours, isHours, APPROVAL_HOURS_DEFAULT),
    newsNames: cfg.newsNames !== false && cfg.newsNames !== "off",
    ...rulesetConfig(cfg.ruleset, cfg.rules),
  };
  const serverContainer = opt(cfg.serverContainer);
  const databaseContainer = opt(cfg.databaseContainer);
  const dbConnect = opt(cfg.dbConnect);
  if (serverContainer) settings.serverContainer = serverContainer;
  if (databaseContainer) settings.databaseContainer = databaseContainer;
  if (dbConnect) settings.dbConnect = dbConnect;
  const voiceUrl = opt(cfg.voiceUrl);
  const voiceToken = opt(cfg.voiceToken);
  if (voiceUrl) settings.voiceUrl = voiceUrl;
  if (voiceToken) settings.voiceToken = voiceToken;
  const newsUrl = opt(cfg.newsUrl);
  if (newsUrl) settings.newsUrl = newsUrl;
  const journalFile = opt(cfg.journalFile);
  if (journalFile) settings.journalFile = journalFile;
  const storyFile = opt(cfg.storyFile);
  if (storyFile) settings.storyFile = storyFile;
  const databaseUrl = opt(cfg.databaseUrl);
  if (databaseUrl) settings.databaseUrl = databaseUrl;
  return settings;
}

const NO_PARAMS = { type: "object", additionalProperties: false, properties: {} };

type Run = (server: NgeServer, params: Record<string, unknown>, signal?: AbortSignal) => Promise<string>;

/**
 * catalog kind=place in a turn: every place found says how far and which way it is from the player
 * who asked, worked out here from where they stand now (issue #249). A model given two coordinates
 * got the compass wrong. "beside <character>" already gives each point's distance and direction.
 */
function fromTheAsker(run: Run): Run {
  return async (s, p, signal) => {
    const found = await run(s, p, signal);
    const asker = callerNow()?.asker;
    if (!asker || p.kind !== "place" || typeof p.query !== "string" || /^\s*beside\s/i.test(p.query)) return found;
    const from = spotFrom(await s.gm.whereNow(asker, signal));
    return from ? withBearings(found, from, asker) : found;
  };
}

/** The tools whose names are looked up in the game's tables before anything is sent (names.ts), and which names. */
export const NAMES_CHECKED: Record<string, string> = {
  grant: "the skill, xp type or buff",
  spawn: "the creature",
  scene: "the creature",
  chronicle: "create: each task's relic and target, and the item, buff or xp type of each reward, in every quest of a chain",
  world: "place: the creature (a cast entry's too) or lair type",
  quest: "the quest",
  badge: "the badge",
  collection: "the collection, or the slot",
  narrate: "comm: the portrait's object template",
  draft: "everything a story names; an arc's creatures, objects and rewards; a cast entry's creature",
};

/** What the description of such a tool says about the check. */
function namesLine(tool: string): string[] {
  const what = NAMES_CHECKED[tool];
  return what
    ? [`Names are checked against the game before anything is sent (${what}). One the game does not have is refused with close names to choose from, such as \`the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard.\`: pick one and call again. When the game's tables cannot be read the call goes on, and its result says \`name not checked\`.`]
    : [];
}

/** Append what is checked, and the tool's use case and examples (tool-docs.ts), to its description. */
function withDocs(def: ToolDefinition): ToolDefinition {
  return { ...def, description: [def.description, ...namesLine(def.name), ...docLines(def.name)].join("\n") };
}

function tool(server: NgeServer, def: Omit<ToolDefinition, "execute">, runIt: Run): ToolDefinition {
  return withDocs({
    ...def,
    async execute(_id, params, signal) {
      try {
        return textResult(await runIt(server, params, signal));
      } catch (e) {
        // Not a refusal: the call waits for a person, and runTool (mcp.ts) parks it.
        if (e instanceof NeedsApproval) throw e;
        return textResult(`${ERROR_PREFIX}${e instanceof Error ? e.message : String(e)}`);
      }
    },
  });
}

/** The story fields of draft, also used to define the Writer's set_story tool. */
export const storyFormFields = () => ({
  for: { type: "string", description: "A story: the first name of the character it is written for, when it is for one." },
  by: { type: "string", description: "A story: whose name its quests carry in the journal (letters, 2 to 31 characters)." },
  level: { type: "integer", minimum: 1, maximum: 90, description: "A story: the level it is written for, here beside quests. Its rewards are held to the reward table for it; with no level, to the table for level 1." },
  quests: {
    type: "array",
    minItems: 1,
    maxItems: 5,
    description: "A story's quests, played one after the other.",
    items: {
      type: "object",
      required: ["title", "text", "steps"],
      additionalProperties: false,
      properties: {
        title: { type: "string", description: "The quest's name in the journal, up to 60 characters." },
        text: { type: "string", description: "What the journal says the quest is, up to 500 characters." },
        rewards: {
          type: "array",
          maxItems: 5,
          description: "What completing the quest pays.",
          items: { type: "object", required: ["kind"], additionalProperties: false, properties: { kind: REWARD_KIND, name: { type: "string", description: REWARD_NAME }, count: REWARD_COUNT, level: REWARD_LEVEL } },
        },
        choose: STORY_CHOOSE("the quest"),
        steps: {
          type: "array",
          minItems: 1,
          maxItems: 10,
          description: "The quest's steps, in order. Each is one objective in the journal.",
          items: {
            type: "object",
            required: ["kind", "title", "text"],
            additionalProperties: false,
            properties: {
              kind: { type: "string", enum: [...PLAN_STEP_KINDS] },
              ...STEP_FIELDS,
              question: { type: "string", description: "choice: what the window asks, up to 500 characters. The step's title is the window's title, and its text is what the journal says while the question is open." },
              options: {
                type: "array",
                minItems: 2,
                maxItems: 8,
                description: "choice: the answers, 2 to 8. Each leads to its own steps (a branch), written into the journal as a quest of its own when the player picks it.",
                items: {
                  type: "object",
                  required: ["label"],
                  additionalProperties: false,
                  properties: {
                    label: { type: "string", description: "The line the player picks in the window, up to 80 characters." },
                    title: { type: "string", description: "The branch's name in the journal, up to 60 characters. Default: the label." },
                    text: { type: "string", description: "What the journal says the branch is, up to 500 characters. Default: a line that says what was chosen." },
                    ends: { type: "boolean", description: "true: the story ends after this branch. Default false: it goes on with the next quest of the story." },
                    steps: {
                      type: "array",
                      maxItems: 10,
                      description: "The steps that follow this answer, in order: any kind but another choice. None: the story goes straight on (or ends, with ends=true).",
                      items: { type: "object", required: ["kind", "title", "text"], additionalProperties: false, properties: { kind: { type: "string", enum: PLAN_STEP_KINDS.filter((k) => k !== "choice") }, ...STEP_FIELDS } },
                    },
                    rewards: {
                      type: "array",
                      maxItems: 5,
                      description: "What finishing the branch pays. Only for a branch with steps.",
                      items: { type: "object", required: ["kind"], additionalProperties: false, properties: { kind: REWARD_KIND, name: { type: "string", description: REWARD_NAME }, count: REWARD_COUNT, level: REWARD_LEVEL } },
                    },
                    choose: STORY_CHOOSE("the branch (only one with steps)"),
                  },
                },
              },
            },
          },
        },
      },
    },
  },
} as const);

export function createTools(settings: NgeSettings, docker: DockerClient, clock?: Clock, hooks?: { onServer?: (server: NgeServer) => void }): ToolDefinition[] {
  const server = createServer(settings, docker, clock);
  hooks?.onServer?.(server);
  const roots = settings.readRoots.map((r) => `${r}/`).join(", ");
  return [
    tool(
      server,
      {
        name: "status",
        label: "Server status",
        description: [
          "Read-only. Report the SWG Source (NGE) cluster and Oracle containers: status, image, restarts; whether the cluster is ready for players (its last readiness line); CentralServer's run state with the planet and game server counts; which zones are up (a planet's ground, a space zone, a dungeon), which are not running now, and which a person switched off; the game's GM bridge (its version, protocol, verbs and whether eval is on, as the game says itself, and what this server uses that the game's bridge lacks); who is online; and when the world was last saved to Oracle. A zone that is not running starts when a player travels there: what you place for it waits and is placed when it is up, and a tool that names it says so.",
          "Each part says `unknown (...)` with the reason when it cannot be read. Changes nothing.",
        ].join("\n"),
        parameters: NO_PARAMS,
      },
      (s, _p, signal) => s.status(signal),
    ),
    tool(
      server,
      {
        name: "online",
        label: "Who is online",
        description: [
          "Read-only. Characters in the world now, with the time each entered (chat-log time).",
          "The NGE server keeps no online flag in Oracle, so this replays stationchat's log: a character is online from its LOGINAVATAR line until the LOGOUTAVATAR line for its avatar id; a stationchat restart means everyone left. Names are as stationchat has them (first name, lower case).",
        ].join("\n"),
        parameters: NO_PARAMS,
      },
      (s, _p, signal) => s.online(signal),
    ),
    tool(
      server,
      {
        name: "logs",
        label: "Server logs",
        description: [
          "Read-only. Recent log lines.",
          "- source=server (default): the cluster container's log (startup, readiness, connections, crashes reported by TaskManager). Sparse: the per-server log files are off.",
          "- source=chat: stationchat's log (logins/logouts, tells, mail, rooms), without the ~2,000 harmless ROOM_ALREADYEXISTS lines it writes at startup. `since` does not apply to it; use tail and grep.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            source: { type: "string", enum: ["server", "chat"], description: "Which log. Default server." },
            since: { type: "string", description: "source=server only. How far back: a duration (10m, 1h30m, 45s) or an ISO time. Default 10m." },
            tail: { type: "integer", minimum: 1, description: "Keep only the last N lines. Default 200." },
            grep: { type: "string", description: "Case-insensitive regular expression; keep only matching lines." },
          },
        },
      },
      (s, p, signal) => s.logs({ source: p.source, since: p.since, tail: p.tail, grep: p.grep }, signal),
    ),
    tool(
      server,
      {
        name: "console",
        label: "Console (read-only)",
        description: [
          "Send one read-only command to CentralServer's console and return its reply.",
          `Allowed: ${CONSOLE_ALLOWED.join(", ")}.`,
          "- `game enumerate`: one `pid, ospid, address, scene` row per game server (the `database` row is the database process).",
          "- `game any info`: objects, AI, buildings and number of players on ONE random game server, not the whole galaxy.",
          "Anything else is refused: the rest of the console stops servers, runs scripts or changes the galaxy, and arrives later as typed tools with guards.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["command"],
          properties: { command: { type: "string", description: "e.g. `runState`, `game enumerate`, `hasPlanetServer tatooine`." } },
        },
      },
      (s, p, signal) => s.console(p.command, signal),
    ),
    tool(
      server,
      {
        name: "sql",
        label: "Oracle query (read-only)",
        description: [
          "Run one read-only query against the world database (Oracle) and return sqlplus's table.",
          "One SELECT or WITH statement; newlines are joined into one line and a trailing ';' is dropped. The transaction is READ ONLY, so a write fails in the database as well as being refused here.",
          "Useful tables: players (character_object, last_login_time), swg_characters, objects (object_id, scene_id, x, y, z, object_name), accounts, clock (last_save_timestamp). Names and columns are upper case in the data dictionary: `select column_name from user_tab_columns where table_name = 'PLAYERS'`. Dates print as DD-MON-YY; use to_char(col, 'YYYY-MM-DD HH24:MI') for the time.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["query"],
          properties: { query: { type: "string", description: "One SELECT or WITH query." } },
        },
      },
      (s, p, signal) => s.sql(p.query, signal),
    ),
    tool(
      server,
      {
        name: "find",
        label: "Search scripts and data",
        description: [
          `Read-only. grep the server's sources inside the cluster container (paths are relative to the swg-main checkout; allowed: ${roots}).`,
          `Without a path it searches ${settings.findDefaultPath}: the Java game scripts (script/), datatables (.tab), object templates and buildouts. exe/linux holds the server configs. Compiled .class files and binary IFFs are skipped.`,
          "Returns `<path>:<line>: <text>`; open a hit with read.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["pattern"],
          properties: {
            pattern: { type: "string", description: "Text to find (fixed string), or an extended regex when regex is true. One line." },
            regex: { type: "boolean", description: "Treat pattern as an extended regular expression (grep -E). Default false." },
            path: { type: "string", description: `Optional folder or file, e.g. dsrc/sku.0/sys.server/compiled/game/script/library or exe/linux. Relative; no \`..\`.` },
            max: { type: "integer", minimum: 1, description: `Most lines to return. Default ${FIND_DEFAULT_MAX}.` },
          },
        },
      },
      (s, p, signal) => s.find({ pattern: p.pattern, regex: p.regex, path: p.path, max: p.max }, signal),
    ),
    tool(
      server,
      {
        name: "read",
        label: "Read a file",
        description: `Read-only. Print part of one text file in the swg-main checkout with line numbers (allowed: ${roots}). Say where to continue when there is more.`,
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["path"],
          properties: {
            path: { type: "string", description: "e.g. dsrc/sku.0/sys.server/compiled/game/script/test/qatool.java or exe/linux/localOptions.cfg" },
            from_line: { type: "integer", minimum: 1, description: "First line. Default 1." },
            max_lines: { type: "integer", minimum: 1, maximum: READ_MAX_LINES, description: `Default ${READ_MAX_LINES}.` },
          },
        },
      },
      (s, p, signal) => s.read(p.path, p.from_line, p.max_lines, signal),
    ),
    ...gmTools(server, settings),
    withDocs(approvalTool(settings, clock ? () => clock.now() : undefined)),
    withDocs(ticketTool(settings)),
    withDocs(notesTool(settings)),
    // The review job's (#144, slice 7): what people said about finished work, and the drafts made from it.
    withDocs(feedbackTool(() => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings))),
    withDocs(proposalTool({ store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings), serverName: () => reviewServerOf(settings) })),
    withDocs(guideTool()),
  ];
}

/** What every description of a risky action says. */
const PARKED = "it is parked for a person: you read `waiting for approval <n>`, nothing is done until a person approves it in the web application, and approval shows how it stands";

const PLAYER = { type: "string", description: "The character's first name (as in game; case does not matter)." } as const;

const BRIDGE_NOTE =
  "Goes through the GM bridge (script.gm.gm_bridge, via the CentralServer console): the server answers at once that it accepted the request, then the outcome arrives as a result event; the tool waits for it.";

/**
 * The kinds of the catalog that are a list of the game's and not a table of rows (packages/core/catalog.ts, #432): each
 * with what its names are used as. The forms pick from the same lists (GET /api/catalog).
 */
const LISTED_KINDS = {
  xp: "the game's experience types → a reward {kind: xp, name}, grant kind=xp name=<name>",
  template: "server object templates, every folder (object/…/x.iff) → a find step's thing.template, a comm portrait",
  prop: "object templates that can be placed, under object/static/ and object/tangible/ → world kind=object template=<name>, prop template=<name>",
  lair: "lair types, the tables of datatables/npc_lair/ → world kind=lair lair=<name>",
  quest: "the game's own ground quests → quest name=<name>",
  mood: "animation moods the game's own tables use (not every mood the client has) → a placed character's mood",
  loot: "reviewed loot table and column, with its highest possible value per roll → grant kind=loot name=<table>",
} as const satisfies Partial<Record<LookupKind, string>>;

/** A reward's name, by its kind: the description says which list each is looked up in, and the form picks from that list. */
const REWARD_NAME = "static_item: the item (catalog kind=item). xp: the xp type (catalog kind=xp). buff: the buff (catalog kind=buff). loot: a reviewed loot table, table or table:column (catalog kind=loot). Not used for credits.";
/** What a reward may be: the grant kinds safe to promise, and rolls of a reviewed loot table (#392). */
const REWARD_KIND = { type: "string", enum: [...CHRONICLE_REWARD_KINDS], description: "loot: rolls of one of the game's reviewed loot tables. The game decides what each roll makes; the budgets count each roll at the most its table can make (catalog kind=loot says it), and it is paid by grant kind=loot." } as const;
const REWARD_COUNT = { type: "integer", minimum: 1, description: `How many items (default 1), the amount of credits or xp, or for loot the rolls (1 to ${LOOT_REWARD_COUNT_MAX}, default 1).` } as const;
const REWARD_LEVEL = { type: "integer", minimum: 1, maximum: LEVEL_MAX, description: "loot: the level its table is rolled at. Left out: the character's level when it is paid. Not for the other kinds." } as const;
/** A story's quest or branch: a reward with a choice (#402), as the chronicle tool takes it. */
const STORY_CHOOSE = (of: string) => ({
  type: "array",
  minItems: 2,
  maxItems: ASK_CHOICES_MAX,
  description: `A reward with a choice: when ${of} is done, the player picks one of these in a list window, and it is paid besides its rewards.`,
  items: {
    type: "object",
    required: ["label", "kind"],
    additionalProperties: false,
    properties: {
      label: { type: "string", description: `The line the player picks, up to ${ASK_CHOICE_MAX} characters: what it pays in words a player reads.` },
      kind: REWARD_KIND,
      name: { type: "string", description: REWARD_NAME },
      count: REWARD_COUNT,
      level: REWARD_LEVEL,
    },
  },
});

/** The fields of one step of a playable story, by kind: a quest's steps and the steps of a choice's branch take the same ones. */
const STEP_FIELDS = {
  title: { type: "string", description: "The objective's title, up to 60 characters." },
  text: { type: "string", description: "What the journal says to do, up to 300 characters." },
  message: { type: "string", description: "message: what is said to the player, up to 500 characters." },
  speaker: { type: "string", description: "message: a comm relic for the speaker's face, relic_comm_… (catalog kind=relic). Optional." },
  planet: { type: "string", description: "go, hunt, find, scene: the planet, such as corellia. One that is not running now is allowed: it starts when the player travels there, and what the step places waits until it is up. One that is switched off on this server is refused." },
  x: { type: "integer", minimum: -8000, maximum: 8000, description: "go, hunt, find, scene: east-west, from catalog kind=place or situation. Never made up." },
  z: { type: "integer", minimum: -8000, maximum: 8000, description: "go, hunt, find, scene: north-south, looked up the same way." },
  place: { type: "string", description: "go, hunt, find, scene: the waypoint's name in the journal, up to 40 characters." },
  creature: { type: "string", description: "hunt: the creature to defeat (catalog kind=creature)." },
  notice: { type: "string", enum: ["task", "group", "collection"], description: "notice: what the game is to notice. task: a step of one of the game's own ground quests completed (quest, task). group: the player in a group with another player present (with, or anyone). collection: a collection slot of the player's reaching a value (slot, value)." },
  quest: { type: "string", description: "notice: with notice=task, one of the game's own ground quests (catalog kind=quest), such as quest/naboo_theed_herald." },
  task: { type: ["string", "integer"], description: "notice: with notice=task, the quest's step, its number from 0 to 15 or its TASK_NAME." },
  with: { type: "string", description: "notice: with notice=group, another character's first name who must be in the group, within 100 m. Leave it out for anyone." },
  slot: { type: "string", description: "notice: with notice=collection, a collection slot the game shows players (collection action=status lists a collection's slots)." },
  value: { type: "integer", minimum: 1, maximum: 1000000, description: "notice: with notice=collection, the value to reach. Default: the slot's top (complete)." },
  count: { type: "integer", minimum: 1, maximum: 30, description: "hunt: how many." },
  name: { type: "string", description: "hunt: the name shown over them. Optional." },
  level: { type: "integer", minimum: 1, maximum: 90, description: "hunt: their level. Default: the character's own." },
  spawn: { type: "boolean", description: "hunt: false when the creatures live at that place already. Default true: the server puts them there." },
  thing: {
    type: "object",
    required: ["name", "text"],
    additionalProperties: false,
    description: "find: what is found.",
    properties: {
      name: { type: "string", description: "What it is called, up to 40 characters." },
      text: { type: "string", description: "What the player reads when they open it, up to 300 characters." },
      letter: { type: "string", description: "A longer text shown in a window afterwards, up to 1000 characters." },
      template: { type: "string", description: "A server object template (catalog kind=template). Default: a crate." },
    },
  },
  cast: {
    type: "array",
    minItems: 1,
    maxItems: 6,
    description: "scene: its characters, in groups.",
    items: {
      type: "object",
      required: ["id"],
      additionalProperties: false,
      properties: {
        id: { type: "string", description: "A short name the beats use: lower-case letters, digits and _." },
        creature: { type: "string", description: "A creature name (catalog kind=creature), or cast, never both." },
        cast: { type: "string", description: "The id of a cast entry of the lore, in place of creature. Never both. The character appears as that entry's creature, under its title unless this group gives a name, with its bearing." },
        name: { type: "string", description: "The name shown over them." },
        count: { type: "integer", minimum: 1, maximum: 12, description: "How many. Default 1." },
        level: { type: "integer", minimum: 1, maximum: 90, description: "Default: the character's own level." },
        toughness: { type: "string", enum: ["normal", "elite", "boss"] },
        fights: { type: "boolean", description: "true: attacks the player when the talking is over." },
        enters: { type: "string", enum: ["start", "ambush"], description: "start: there on arrival. ambush: appears at its {ambush} beat, or when the talking is over." },
      },
    },
  },
  beats: {
    type: "array",
    maxItems: 40,
    description: "scene: what happens, in order. Each beat has exactly one of say, emote, narrate, wait, ambush.",
    items: {
      type: "object",
      additionalProperties: false,
      properties: {
        actor: { type: "string", description: "say, emote: the cast id that does it." },
        say: { type: "string", description: "A spoken line, up to 400 characters." },
        emote: { type: "string", enum: ["laugh", "nod", "shake_head", "shrug", "bow", "wave", "point"] },
        narrate: { type: "string", description: "A line of narration the player reads, up to 400 characters." },
        wait: { type: "integer", minimum: 1, maximum: 30, description: "A pause, in seconds." },
        ambush: { type: "string", description: "The cast id of an ambush group that appears and attacks now." },
      },
    },
  },
} as const;

/** A world change's place on the planetary map: the same field wherever a change is written. */
const ON_MAP = {
  type: "object",
  required: ["name", "category"],
  additionalProperties: false,
  description: "npc, object: list the place on the planetary map of every player on that planet for as long as the change is in the game, so they can find it without being told. Needs bridge 1 in the game; without it the change is placed and its line says that it is not on the map.",
  properties: {
    name: { type: "string", description: "What the place is called on the map, up to 40 characters: The smugglers' camp." },
    category: { type: "string", enum: [...MAP_CATEGORIES], description: "The game's map category it is listed under: poi (a point of interest) or camp for most places." },
  },
} as const;

function gmTools(server: NgeServer, settings: NgeSettings): ToolDefinition[] {
  const protectedNote = settings.protectedCharacters.length
    ? `A protected character's own request follows the rule for what a player may ask for themselves. Other changes to protected characters (${settings.protectedCharacters.join(", ")}) are held for approval: ${PARKED}.`
    : `A change to a character in config protectedCharacters waits for a person's approval, but for what it asked for itself in game: ${PARKED}.`;
  const waitS = Math.round(settings.resultWaitMs / 1000);
  return [
    tool(
      server,
      {
        name: "catalog",
        label: "Catalog search",
        description: [
          "Read-only. Search the game's datatables for names to use with grant and spawn (case-insensitive text match on the whole row).",
          ...Object.entries(CATALOG_KINDS).map(([k, v]) => `- ${k}: ${v.path.split("/").slice(-1)[0]} → ${v.use}`),
          "kind=place also lists the lore's places that match, good spots first: a good spot is a point a person saw working in game (\"a good spot: seen in game\"), the safest place to put something. ",
          "kind=place also searches the planets' own maps, as a player sees them in game: banks, cantinas, cloning and medical centers, starports, shuttleports, trainers, points of interest, player cities. Ask by a kind of place (cantina), a name (mos eisley), or both (cantina mos eisley).",
          "kind=place with a point as the query (planet x z, such as `naboo -4860 4160`) asks that planet's game server whether a player can stand there, before you use the point in a story step, a quest task, a prop or a world change: it answers `a player can stand here`, or what is wrong (inside a building, under water, on a steep slope) and the nearest good point to use instead. \"Inside a building\" is an estimate from the building's bounds, and the game sees only objects, water and ground: a wall that is part of the world's own scenery is not seen, so `a player can stand here` beside a palace or a cliff face is not proof. A planet with no game server running cannot be checked, and the answer says so.",
          "kind=place with query \"beside <character>\" (such as `beside kira`) gives good points a few metres around a character who stands in the world, nearest first, each checked like a point and each one the character can see from where they stand: a point out of their sight is behind something solid or inside it. It is the way to put a prop, a character or a quest task next to a player without guessing coordinates. The game's line of sight does not see every wall: near a building a point can pass and still be in or behind a wall, and its answer is shared by points in the same 5 m strip for a moment (a point whose sight was not proved says so). There, prefer a good spot (kind=place lists them) or a point beside a character, and look.",
          "kind=place in a turn of this server (a tell a name answers here): every place found ends with how far and which way it is from the player who asked (`| 84 m north-east of kira`), worked out from where they stand now. Give the player that distance and direction as they are; never work one out from the coordinates yourself.",
          "kind=quest_item: which items a ground quest gives, asks for, counts or pays, from the game's own quest tables, each marked as one support may give back or not. query is the quest's name as quest action=list shows it (quest/speeder_quest) or its title exactly as the journal shows it (A Speeder For Me). A quest item is one a task puts into the inventory or asks the player to hand in; something found in the world is only counted, and a reward is not a quest item. Call it before you write a plan that gives a quest item back, and give back only an item it marks so.",
          ...Object.entries(LISTED_KINDS).map(([k, use]) => `- ${k}: ${use}`),
          "These kinds are searched only when named, by the name alone (`lair bantha`, `template crate`), and answer each name with what is known of it.",
          "kind=fit: may this one name be placed or given, and why, before you use it. query is one exact name: an object template (object/tangible/container/drum/large_plain_crate_s01.iff) or a static item's key (weapon_pistol_02_01); use is place (world kind=object, prop) or give (grant); at is the point to place it at (planet x z). It answers allowed or refused, then one line for each step with its reason: name (the game loads it: the compiled template or the item's row, and when it was built), factory (what makes it: its template, the static item factory, or a game system such as a datapad's control device, which is never placed or given), use (what it does, who may move it, whether it can be traded: a working terminal, or an object only staff can move, is refused), place (with at: water and slope, a player's building, a player city, a region where the game refuses a story's props) and read-back (how the service checks it arrived). A step it cannot answer from the game's data is `not known`, and the answer is then `not known: refused`: never place or give it on a guess. World objects, props and gifts use the catalog's decision, reading missing game data on demand. Only the developer's mode can bypass the object use restrictions.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["query"],
          properties: {
            query: { type: "string", description: "Text to find, e.g. rifle, krayt, medic, stimpack." },
            kind: { type: "string", enum: [...Object.keys(CATALOG_KINDS), "quest_item", ...Object.keys(LISTED_KINDS), "fit"], description: "Which table, or fit (whether one name may be placed or given, and why). Omit to search items, creatures, skills and buffs; relic (chronicle relics for chronicle), place (cities, named areas and spots, with planet and coordinates: query a city's name such as coronet) and quest_item (the items of one ground quest: query its name or journal title) are searched only when named." },
            max: { type: "integer", minimum: 1, maximum: 200, description: `Most rows to return. Default ${CATALOG_DEFAULT}.` },
            use: { type: "string", enum: [...FIT_USES], description: "fit: place (world kind=object, prop) or give (grant). Default place." },
            at: { type: "string", description: "fit: where it would be placed, planet x z, such as tatooine 3470 -4850. Without it, only the object is judged." },
          },
        },
      },
      fromTheAsker(async (s, p, signal) => {
        // one name, for one use: may it be placed or given, here, and why (#557)
        if (p.kind === "fit") {
          if (typeof p.query !== "string" || !/^[A-Za-z0-9_./-]{2,160}$/.test(p.query.trim())) throw new Refusal("query: one exact name, an object template (object/tangible/…/x.iff) or a static item's key (weapon_pistol_02_01)");
          const use = p.use === undefined || p.use === "" ? "place" : p.use;
          if (!(FIT_USES as readonly unknown[]).includes(use)) throw new Refusal(`use must be one of ${FIT_USES.join(", ")}`);
          const at = p.at === undefined || p.at === "" ? undefined : pointQuery(String(p.at));
          if (p.at !== undefined && p.at !== "" && !at) throw new Refusal("at: a planet and a point, planet x z, such as tatooine 3470 -4850");
          if (at && use !== "place") throw new Refusal("at is for use=place: a gift goes into an inventory, not to a point");
          return s.gm.fitLines(p.query.trim(), use as FitUse, at, signal);
        }
        // a point instead of a search: can a player stand there
        const point = p.kind === "place" && typeof p.query === "string" ? pointQuery(p.query) : undefined;
        if (point) return s.gm.placeLines(point.planet, point.x, point.z, signal);
        // good points beside a character who stands in the world, each in their sight
        const beside = p.kind === "place" && typeof p.query === "string" ? /^\s*beside\s+([A-Za-z][A-Za-z'-]{1,39})\s*$/i.exec(p.query) : null;
        if (beside) return s.gm.besideLines(beside[1] ?? "", signal);
        // a quest's items: what its tasks give, ask for and count, and its rewards
        if (p.kind === "quest_item") {
          if (typeof p.query !== "string" || !p.query.trim() || p.query.length > 100 || /[\r\n]/.test(p.query)) throw new Refusal("query: the quest's name (quest/speeder_quest) or its journal title (A Speeder For Me)");
          return s.gm.questItemLines(p.query, signal);
        }
        // a list the game keeps as files or as a column of another table: an experience type, an object template, a lair type, a quest, a bearing
        if (typeof p.kind === "string" && Object.hasOwn(LISTED_KINDS, p.kind)) {
          const kind = p.kind as keyof typeof LISTED_KINDS;
          if (typeof p.query !== "string" || !LOOKUP_QUERY.test(p.query.trim())) throw new Refusal("query: part of the name (up to 60 letters, digits, spaces and _ . / : ' -), e.g. bantha, crate, combat");
          if (p.max !== undefined && (typeof p.max !== "number" || !Number.isInteger(p.max) || p.max < 1 || p.max > 200)) throw new Refusal("max must be from 1 to 200");
          return rowLines(kind, p.query.trim(), await s.gm.lookup.search(kind, p.query.trim(), typeof p.max === "number" ? p.max : CATALOG_DEFAULT, signal), LISTED_KINDS[kind]);
        }
        if (p.kind !== "place" || typeof p.query !== "string") return s.catalog(p.query, p.kind, p.max, signal);
        // a place: the lore's places are offered even when the game's tables cannot be searched
        let failed: unknown;
        const tables = await s.catalog(p.query, p.kind, p.max, signal).catch((e: unknown) => {
          failed = e;
          return `(the game's tables could not be searched: ${e instanceof Error ? e.message : String(e)})`;
        });
        // a place is also looked for on the planets' own maps: banks, cantinas, starports, trainers, points of interest
        const onMap = await s.gm.mapSearch(p.query, typeof p.max === "number" ? p.max : CATALOG_DEFAULT, signal);
        // and among the lore's places: good spots, seen working in game, first
        const lore = await s.gm.canonPlaces(p.query);
        if (!onMap.length && !lore.length) {
          if (failed !== undefined) throw failed;
          return tables;
        }
        return [...lore, ...(tables.startsWith("(no ") ? [] : [tables]), ...onMap].join("\n");
      }),
    ),
    tool(
      server,
      {
        name: "grant",
        label: "Grant to a player",
        description: [
          "Give a character something, like the blue frog or QA tool would. Kinds:",
          "- static_item: name from master_item.tab (catalog kind=item); count = how many (default 1).",
          "- template: name = an object template path, object/tangible/…/x.iff (catalog kind=template); count = how many.",
          "- loot: roll count times on a reviewed table (catalog kind=loot). The roll limits are 30 for woolamander, 34 for peko peko albatross, 38 for gurk king and 50 for each Krayt table. Requires a bridge that reports lootGrant=1. level is 1 to 90 and defaults to the character's level, or 1 when unknown. While the reward caps are held, a level above the character's own, or any level when theirs cannot be read, is refused.",
          "- credits: count = the amount (to the bank). name not used.",
          "- skill: name = skill name (catalog kind=skill).",
          "- xp: name = the xp type (catalog kind=xp); count = the amount.",
          "- buff: name = buff name (catalog kind=buff).",
          "- badge: name = the badge's collection slot (bdg_community_live_event); a badge is held once, so count is 1.",
          "- frog: a blue frog (character builder terminal) in the inventory. name not used.",
          "An item or template must pass catalog kind=fit use=give, including quest and arc rewards. The service reads its files on demand and refuses what is still unknown. The developer's mode can give working objects and the blue frog.",
          "An identical grant waits while its result is unknown. Read history for its request id, or repeat the call to settle a late result. The developer's mode can use action=clear_unsettled with player and request to read the inventory and clear the claim without sending a grant.",
          "A reward a character earned (a chronicle's, an arc's or an event's, or a reward they chose) that the game could not give (a full inventory, offline) stays owed and is paid at their next login; history lists it under OWED REWARDS. action=pay_owed with player (and reward, one owed reward's id) pays it now. A try whose result is not known is read by its request id and never sent again by itself: only a person's record moves it, action=clear_unsettled with player, request and outcome (given or not_given), in the developer's mode or as the operator, approved by a person under every ruleset. One held because its loot became worth more than was reserved is released only by a person, for that reward at the worth history shows: action=pay_owed with player, reward and worth; a call without them pays the rest and leaves it waiting.",
          `Guards: at most ${GRANT_ITEM_MAX} objects per call. More than ${settings.bulkCount} objects, or more than ${settings.creditsCap} credits, waits for a person's approval: ${PARKED}. Tell the player a person is being asked. ${protectedNote}`,
          BUDGET_NOTE(settings),
          `A crate of a resource (a template under ${RESOURCE_CRATE_FOLDER}) is refused for every mode but the developer's, and no approval changes that: ${CRATE_REFUSAL}.`,
          "Journalled. Undo can remove static_item, template and frog objects. A loot grant records each drop and its units after stacking settles. Undo can remove individually identifiable single-unit loot that cannot autostack. It skips shared stacks and drops the game could no longer find. Credits, skills, xp and buffs have no undo.",
          `${BRIDGE_NOTE} Waits up to ${waitS} s.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: ["give", "pay_owed", "clear_unsettled"], description: "Give (the default); pay_owed: pay what the character earned and is still owed; or, in the developer's mode, clear an unsettled grant after reading the player's inventory." },
            request: { type: "string", description: "clear_unsettled: the request id in history under UNSETTLED GRANTS." },
            reward: { type: "string", description: "pay_owed: one owed reward's id from history (OWED REWARDS), such as chronicle:700:0. Left out: everything the character is owed that does not wait for a person." },
            worth: { type: "integer", minimum: 0, description: "pay_owed: the credits' worth a held reward waits at, as history shows it; with reward, a person releases that reward at that worth and no more." },
            outcome: { type: "string", enum: ["given", "not_given"], description: "clear_unsettled: what a person read an owed reward's try (or a chosen reward's) to have given, when its result never came: given (it is paid) or not_given (it is owed again)." },
            kind: { type: "string", enum: [...GRANT_KINDS], description: "give: what to give (required)." },
            name: { type: "string", description: "static_item: the item (catalog kind=item). template: an object template path (catalog kind=template). loot: a reviewed loot table (catalog kind=loot). skill: the skill (catalog kind=skill). xp: the xp type (catalog kind=xp). buff: the buff (catalog kind=buff). badge: the badge's collection slot. Not used for credits and frog." },
            count: { type: "integer", minimum: 1, description: "How many objects or loot rolls, or the amount for credits and xp." },
            level: { type: "integer", minimum: 1, maximum: 90, description: "Loot only. The level the game uses for the roll." },
          },
        },
      },
      (s, p, signal) => s.gm.grant(p, signal),
    ),
    tool(
      server,
      {
        name: "inspect",
        label: "Inspect a player",
        description: [
          "Read an online character's live state: level, profession template, faction, scene and position, cash and bank credits, and how many skills, active quests and completed quests they have.",
          "Call this first when asked to help a character: it says whether they are online and where. Read-only, not journalled; any character, protected or not.",
        ].join("\n"),
        parameters: { type: "object", additionalProperties: false, required: ["player"], properties: { player: PLAYER } },
      },
      (s, p, signal) => s.gm.inspect(p, signal),
    ),
    tool(
      server,
      {
        name: "quest",
        label: "Ground quests",
        description: [
          "Read and change an online character's ground quests (the quest journal).",
          "- list: quest names, state=active (default) or completed, optionally only those containing `match` (e.g. legacy).",
          "- status: whether `name` is active and whether it is complete. From GM bridge 9, it also lists each step that waits for a signal: `waits task=<n> signals=<name>(<got>/<needed>)`.",
          "- grant: start `name` without the acceptance window. The game may refuse (already complete, prerequisites): the refusal carries its result code.",
          "- complete: finish `name`, which must be active. The quest's own rewards are given and its scripts may start the next quest, as in play.",
          "- clear: remove `name` from the journal, active or completed, so it can be taken again.",
          "- signal: wake a step of `name` that waits for a signal (status lists them), as the game's own sender would: `signal_name` is one of the names status shows. The game handles the signal inline. One signal raises the count by one on a step that needs several, and the step completes only when its requirement is met. Read status again to see what changed. Refused when the quest does not wait for that name, or when another waiting step of any quest of the character listens for it too (the game would wake them all). Use it for a player stuck on a waiting step whose sender failed, rather than complete, which skips every remaining step. A signal still skips what the player was meant to do to earn it: the game's sender (a conversation, an object, a place) may also give an item, count a collection or spawn something, which a signal does not. Find the sender first: find the signal name under dsrc/sku.0/sys.server/compiled/game/script/.",
          "Names are the files under dsrc/sku.0/sys.shared/compiled/game/datatables/questlist/quest/ without .tab (find them with find). To move a character along a chain: list their active quests, complete one, then list again to see what the game started next; repeat. Do not guess the next quest's name and do not skip ahead by granting later quests unless asked. Where a chain branches (faction, light or dark), read the quest's .tab with read and ask if the choice is not already given.",
          `grant, complete, clear and signal: ${protectedNote} Journalled, not undoable (a completed quest's rewards stay). signal needs GM bridge 9. ${BRIDGE_NOTE}`,
          "Space quests are a different system and are not covered.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...QUEST_ACTIONS] },
            name: { type: "string", description: "status, grant, complete, clear, signal: the quest name, e.g. legacy_head_start." },
            state: { type: "string", enum: ["active", "completed"], description: "list: which quests (default active)." },
            match: { type: "string", description: "list: only quest names containing this, e.g. legacy." },
            signal_name: { type: "string", description: "signal: the signal name a waiting step listens for, as status lists it, e.g. cb_pointer_sinis." },
          },
        },
      },
      (s, p, signal) => s.gm.quest(p, signal),
    ),
    tool(
      server,
      {
        name: "faction",
        label: "Faction",
        description: [
          "Read or change an online character's faction, as the game's own /setFaction and /setFactionStanding do.",
          "- get: faction, and Rebel and Imperial standing.",
          "- set: faction = Rebel, Imperial or neutral; status = covert (default), declared (attackable by the other side) or onleave.",
          "- standing: set the Rebel or Imperial standing to `value` (-5000 to 5000).",
          `set and standing: ${protectedNote} Journalled, not undoable (read the old value with get first and say it). ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...FACTION_ACTIONS] },
            faction: { type: "string", enum: [...FACTIONS, "neutral"], description: "set: Rebel, Imperial or neutral. standing: Rebel or Imperial." },
            status: { type: "string", enum: [...FACTION_STATUS], description: "set: covert (default), declared or onleave." },
            value: { type: "integer", minimum: -5000, maximum: 5000, description: "standing: the standing to set." },
          },
        },
      },
      (s, p, signal) => s.gm.faction(p, signal),
    ),
    tool(
      server,
      {
        name: "badge",
        label: "Badges",
        description: [
          "Check, grant or revoke a badge on an online character. Badges are collection slots: `name` is the slot name from the collection tables (find it with find under dsrc/sku.0/sys.shared/compiled/game/datatables/collection), not the title a player sees.",
          "An unknown name is refused before anything changes.",
          `grant and revoke: ${protectedNote} Journalled; reverse a grant with revoke and the other way round. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action", "name"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...BADGE_ACTIONS] },
            name: { type: "string", description: "The badge's collection slot name, e.g. exp_tat_bens_hut." },
          },
        },
      },
      (s, p, signal) => s.gm.badge(p, signal),
    ),
    tool(
      server,
      {
        name: "collection",
        label: "Collections",
        description: [
          "Read or advance an online character's collections.",
          "- status: every slot of the collection `name`, with done or its current value.",
          "- slot: one slot's value and whether it is complete.",
          "- add: add `count` (default 1) to the slot `name`; a counter slot completes when it reaches its maximum.",
          "Collection and slot names come from the collection tables (find under dsrc/sku.0/sys.shared/compiled/game/datatables/collection). An unknown name is refused.",
          `add: ${protectedNote} Journalled, not undoable. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action", "name"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...COLLECTION_ACTIONS] },
            name: { type: "string", description: "status: the collection name. slot, add: the slot name." },
            count: { type: "integer", minimum: 1, maximum: 1000, description: "add: how much to add. Default 1." },
          },
        },
      },
      (s, p, signal) => s.gm.collection(p, signal),
    ),
    tool(
      server,
      {
        name: "objvar",
        label: "Object variables",
        description: [
          "Read or change the object variables on an online character: the game's own per-character flags and counters, which many scripts read (event flags, quest helpers, cooldowns).",
          "- get: one variable. list: all of them, or those under the prefix `name`.",
          "- set: `type` int, float or string, and `value`. remove: delete it.",
          "Changing a variable a script depends on changes how the game treats the character: read the script that uses it (find for the name) before you set or remove one, and read the old value first so you can put it back.",
          `set and remove: ${protectedNote} Journalled, not undoable. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...OBJVAR_ACTIONS] },
            name: { type: "string", description: "The variable name (a dotted path such as event.intro_seen). list: an optional prefix." },
            type: { type: "string", enum: [...OBJVAR_TYPES], description: "set: the value's type." },
            value: { type: "string", description: "set: the value, as text." },
          },
        },
      },
      (s, p, signal) => s.gm.objvar(p, signal),
    ),
    tool(
      server,
      {
        name: "inventory",
        label: "Inventory",
        description:
          "Read-only. List what an online character carries in their inventory: each object's id and its static item name or object template (the first 60). Use it to check a grant arrived, to find an object id, or before removing something. Not journalled.",
        parameters: { type: "object", additionalProperties: false, required: ["player"], properties: { player: PLAYER } },
      },
      (s, p, signal) => s.gm.inventory(p, signal),
    ),
    tool(
      server,
      {
        name: "effect",
        label: "Effect",
        description: [
          "Play one of the game's own immediate effects once (an explosion, an artillery strike, smoke, sparks): the storyteller table's st_ie_ effects, as players of the game's storyteller see them. Nothing stays in the world: it plays and is gone.",
          "- list (the default with no name): the offered immediate effects, read from the game's table, each with its effect file. Lava fire was not visible in the bridge 10 dev trial and is left out. Explosion 01 may show as a brief flash.",
          `- play: name (one of the list), at player=<first name> (where they stand, for the players near them), or at planet with x and z. range: the metres around it that see it, ${EFFECT_RANGE.min} to ${EFFECT_RANGE.max} (default ${EFFECT_RANGE.default}).`,
          `At a player or at a place, the game shows it to every player within its range, so it is held by the rule for what touches everyone, and at a character other than the one who asked by the rule for another player too, as the Rules say. ${protectedNote} Journalled, not undoable. Bridge 10.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            action: { type: "string", enum: ["list", "play"] },
            name: { type: "string", description: "play: the effect, st_ie_... (effect action=list)." },
            player: { ...PLAYER, description: "play: the character it plays at (where they stand), or leave it out and give planet, x and z." },
            planet: { type: "string", description: "play at a place: the planet, which must have a game server running." },
            x: { type: "integer", minimum: -8000, maximum: 8000, description: "play at a place: east-west (catalog kind=place, situation)." },
            z: { type: "integer", minimum: -8000, maximum: 8000, description: "play at a place: north-south." },
            range: { type: "integer", minimum: EFFECT_RANGE.min, maximum: EFFECT_RANGE.max, description: "Metres around it that see it." },
          },
        },
      },
      (s, p, signal) => s.gm.effect(p, signal),
    ),
    tool(
      server,
      {
        name: "handback",
        label: "What the bridge left",
        description: [
          "Read-only. What the GM bridge left in the game, so that its removal can be checked (bridge/README.md, Uninstalling). Bridge 10.",
          "- With no player: what the bridge changed that the game keeps for everyone (the login message), and whether each game server process is in handback mode. It names any process it could not read.",
          "- With player (online): the bridge's scripts and objvars on that character, and on the objects of their inventory and datapad, a page at a time: from is where the next page starts, as the answer says. A character a person cleaned since this service started is answered from that clean until their next login.",
          "Cleaning and handback mode are a person's, on the Setup page: this tool only reads. Not journalled.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            player: { ...PLAYER, description: "An online character to read. Leave it out for what the bridge left server-wide." },
            from: { type: "integer", minimum: 0, maximum: 1000000, description: "player: the first object of the page, from 0 (the answer names the next)." },
          },
        },
      },
      (s, p, signal) => s.gm.handback(p, signal),
    ),
    tool(
      server,
      {
        name: "lots",
        label: "Housing lots",
        description: [
          "Read how many housing lots an online character's account has used, or adjust that number by `delta` (-50 to 50), as the game's /adjustLotCount does. A negative delta frees lots so more structures can be placed.",
          `With delta: ${protectedNote} Journalled; reverse it with the opposite delta. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player"],
          properties: {
            player: PLAYER,
            delta: { type: "integer", minimum: -50, maximum: 50, description: "Change the lots used by this much. Omit to read." },
          },
        },
      },
      (s, p, signal) => s.gm.lots(p, signal),
    ),
    tool(
      server,
      {
        name: "broadcast",
        label: "Broadcast",
        description: [
          `Send a system message (one line, up to ${BROADCAST_MAX} characters) to many players at once.`,
          "- area: players within `range` metres (default 64, at most 256) of `player`.",
          "- planet: everyone on `player`'s planet. galaxy: everyone online.",
          `planet and galaxy wait for a person's approval: ${PARKED}. For one player use tell.`,
          `Journalled, cannot be taken back. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["scope", "text"],
          properties: {
            scope: { type: "string", enum: [...BROADCAST_SCOPES] },
            text: { type: "string", description: "The message, one line." },
            player: { type: "string", description: "area, planet: the online character the broadcast is centred on." },
            range: { type: "integer", minimum: 1, maximum: 256, description: "area: metres. Default 64." },
          },
        },
      },
      (s, p, signal) => s.gm.broadcast(p, signal),
    ),
    tool(
      server,
      {
        name: "player",
        label: "Act on a player",
        description: [
          "heal (wounds and damage), revive (from incapacitation or death), warp (to scene x y z; y is height, default 0), clearbuffs, kill, freeze and unfreeze (frozen characters cannot move), invulnerable and vulnerable (take no damage, and back), revoke_skills (every skill whose name starts with one of `prefixes`, e.g. legacy pre-NGE profession trees that hand the NGE client commands it does not know; check the character first with inspect).",
          "waypoint: give the character a waypoint in their datapad, at planet x z with a name, active at once: a place to go without a quest. The game saves it with the character until it is removed. It is journalled and undoable: undo, or waypoint_remove with the waypoint's id, takes it back; only a waypoint this tool gave is ever removed. waypoints lists the datapad's waypoints (read-only). These three need bridge 1 in the game.",
          `${protectedNote} Journalled; only a waypoint is undoable. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...PLAYER_ACTIONS] },
            scene: { type: "string", description: "warp: the planet scene, e.g. tatooine, naboo, corellia." },
            planet: { type: "string", enum: [...CHRONICLE_PLANETS], description: "waypoint: the planet the waypoint is on." },
            x: { type: "number", description: "warp, waypoint: world x (east-west)." },
            y: { type: "number", description: "warp: height (default 0)." },
            z: { type: "number", description: "warp, waypoint: world z (north-south)." },
            name: { type: "string", description: "waypoint: what it is called in the datapad, up to 60 characters: The old well." },
            color: { type: "string", enum: [...WAYPOINT_COLORS], description: "waypoint: its colour. Default: the game's own (blue)." },
            waypoint: { type: "string", description: "waypoint_remove: the waypoint's id, as waypoint gave it (journal shows it)." },
            prefixes: {
              type: "string",
              description: "revoke_skills: skill name prefixes, comma separated, each 6-60 of a-z 0-9 _ (e.g. combat_marksman,outdoors_scout). Not undoable.",
            },
          },
        },
      },
      (s, p, signal) => s.gm.player(p, signal),
    ),
    tool(
      server,
      {
        name: "spawn",
        preflight: (params) => server.gm.placementLootPreflight(params),
        // loot and xp normalised and checked once, before the ruleset and the approvals read them (#566)
        prepare: preparePayout,
        label: "Spawn creatures",
        description: [
          `Spawn 1-${SPAWN_MAX} creatures (creatures.tab names: catalog kind=creature) around a character, within radius metres (default 15), optionally at a level.`,
          "They drop no loot unless loot=stock (a gift, which the ruleset may refuse), and give the game's own combat experience unless xp=none: both are counted against the character's budgets before anything is placed.",
          `${protectedNote} Journalled; undo despawns them. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "mobile"],
          properties: {
            player: PLAYER,
            mobile: { type: "string", description: "Creature name from creatures.tab (catalog kind=creature)." },
            count: { type: "integer", minimum: 1, maximum: SPAWN_MAX, description: "Default 1." },
            radius: { type: "integer", minimum: 1, maximum: SPAWN_RADIUS_MAX, description: `Metres, up to ${SPAWN_RADIUS_MAX} (the game's own range). Default 15.` },
            level: { type: "integer", minimum: 1, maximum: 90 },
            loot: { type: "string", enum: ["none", "stock"], description: "What a creature drops when killed. Default none: the corpse grants no loot permission and yields no cash. Weapons the creature already carried can stay on it, but cannot be looted. stock: its own loot table and cash, a gift like any other (the ruleset may refuse it, and it is counted against the budgets)." },
            xp: { type: "string", enum: ["stock", "none"], description: "The combat experience a kill gives. Default stock: the game's own (counted against the budgets). none: no experience." },
          },
        },
      },
      (s, p, signal) => s.gm.spawn(p, signal),
    ),
    tool(
      server,
      {
        name: "undo",
        label: "Undo a grant, spawn or eval",
        description: [
          "Reverse a journalled change: the newest one not yet undone, or the one with id. A grant or spawn: destroy the objects it made. An eval: run its undo body (compiled and run like the eval, same player and args). Say what it reverses before you run it, and read the state after.",
          "Credits, skills, xp, buffs, player actions, tells and QA tool commands are not undoable. The journal is kept on disk when the server has a state directory; otherwise it starts empty when the server restarts.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: { id: { type: "string", description: "The request id from grant / spawn / eval / journal." } },
        },
      },
      (s, p, signal) => s.gm.undo(p.id, signal),
    ),
    tool(
      server,
      {
        name: "journal",
        label: "Game-master journal",
        description: "Read-only. The game-master changes made through this server, oldest first: request id, tool, ok/FAILED/pending, what, object ids, and whether it can be undone.",
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: { limit: { type: "integer", minimum: 1, maximum: 200, description: "Newest N entries. Default 20." } },
        },
      },
      (s, p, signal) => s.gm.history(p.limit, signal),
    ),
    tool(
      server,
      {
        name: "tell",
        label: "Send a tell",
        description: `Send an in-game /tell to a character, from ${settings.agentChatName}. Plain text; longer than ${TELL_MAX} characters is split into several tells. Journalled.`,
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["to", "text"],
          properties: {
            to: { type: "string", description: "The character's first name." },
            text: { type: "string" },
          },
        },
      },
      (s, p, signal) => s.gm.tell(p.to, p.text, signal),
    ),
    tool(
      server,
      {
        name: "events",
        label: "Bridge events",
        description: `Read-only. Recent events the bridge wrote to ${settings.eventsFile}: result (outcome of a grant/act/spawn/destroy/qatool, with object ids), login, logout, chronicle (a quest of yours activated, a task done, complete, abandoned), prop (something you placed was found, or expired), scene (what a scene's actors sensed; scene_events is the way to follow a live scene), survey (a player's survey tool finished: the resource type they surveyed, and the density and point of the best spot of its grid; bridge 2 and later).`,
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            since: { type: "string", description: "A duration (10m, 1h30m) or an ISO time." },
            types: { type: "array", items: { type: "string" }, description: "Keep only these types, e.g. [\"login\", \"logout\"]." },
            tail: { type: "integer", minimum: 1, maximum: 500, description: `Last N events. Default ${EVENTS_DEFAULT}.` },
          },
        },
      },
      (s, p, signal) => s.events({ since: p.since, types: p.types, tail: p.tail }, signal),
    ),
    tool(
      server,
      {
        name: "lore",
        label: "The lore",
        description: [
          "Read-only. What the server's owner and admins have written and approved about this world, for you to work from: the setting, the themes in force, server events that are running or near, recurring characters, named places, the playable stories and the arcs.",
          "Without arguments: the setting, the themes in force (each with until when; one beginning within seven days as coming), each with its whole text, and current server events, and how much else there is. situation tells only their summaries, on their planets. kind=<kind>: that kind, one line each. id=<id>: one piece in full.",
          "Each line ends with who and where it is for, such as [naboo, rori] or [tatooine; side rebel; levels 20 to 40]; a line with none is for everyone, everywhere. A side or levels on a theme, a server event or an arc are held by the service: situation leaves the entry out for a character it is not for, and an arc's ledger takes no such character. planet=<planet>: only what applies there (its own and everywhere's), alone or with kind=, such as kind=cast planet=naboo for the characters of Naboo.",
          "Read it before you invent. Use a character who exists before making a new one, and do not contradict a theme or an event in force.",
          `Kinds: ${CONTENT_KINDS.map((k) => `${k} (${CONTENT_KIND_HELP[k]})`).join("; ")}.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            kind: { type: "string", enum: [...CONTENT_KINDS], description: "List one kind." },
            id: { type: "string", description: "Read one piece in full." },
            drafts: { type: "boolean", description: "Include drafts that are not approved yet (for an author checking its own work)." },
            planet: { type: "string", enum: [...CHRONICLE_PLANETS], description: "Only what applies on this planet: what is for it and what is for everywhere. Example: naboo." },
          },
        },
      },
      (s, p) => s.gm.lore(p),
    ),
    tool(
      server,
      {
        name: "draft",
        label: "Write a draft",
        description: [
          "Write a piece of content for the lore as a draft, or a new version of a draft (pass its id). It changes nothing in the game, and in-game agents do not see it until a person approves it in the web application.",
          "Give title, a summary an agent can skim (one or two sentences), and text: the content itself, written for a game master who has not met you. data takes structured fields for the kind, as an object (a place: planet, x, z; a cast member: creature, home, faction).",
          "A STORY (kind=story) is a complete, playable story: once a person approves it, the server starts it for a character and runs every step by rule, with no model. Put the person's telling in text, in full. data.quests is a list of 1 to 5 quests played one after the other; each has title, text, steps (1 to 10, in order) and rewards. A step is one of:",
          "- message: {kind, title, text, message}: a comm call or window that says message. speaker is a comm relic (catalog kind=relic query=relic_comm) for a face; leave it out for a plain window.",
          "data.level (1 to 90): the level the story is written for, beside quests in the same data object: {\"kind\": \"story\", \"data\": {\"level\": 5, \"quests\": [...]}}, never inside another data. Every quest's and every answer's rewards must be inside the reward table for that level, or the save is REFUSED with the numbers. A story that names no level is held to the table for level 1, the lowest: give the level whenever the story pays more. A field a story's data does not have is REFUSED with where it belongs, never dropped. The reply ends with what was saved, read back: tell the person what it says.",
          "- go: {kind, title, text, planet, x, z, place}: travel there.",
          "- hunt: {kind, title, text, planet, x, z, place, creature, count}: defeat count of that creature there. The server keeps them standing there while the step is open. level and name are optional.",
          "- find: {kind, title, text, planet, x, z, place, thing: {name, text, letter}}: something to find there; text is shown when it is opened, letter (up to 1000 characters) in a window after it. Use it for a note, a body's belongings, proof.",
          "- scene: {kind, title, text, planet, x, z, place, cast, beats}: the player travels there, then the cast is placed next to them and the beats play in order. cast is up to six groups {id, creature or cast, name, count (up to 12), level, toughness, fights, enters}; creature is a creature name, or cast is the id of an approved cast entry of the lore (never both): the character appears as that entry's creature, under its title unless the group gives a name, with its bearing. enters is start (there on arrival) or ambush (appears later, and fights). beats are, in order: {actor, say}, {actor, emote} (laugh, nod, shake_head, shrug, bow, wave, point), {narrate} (a line of narration the player reads), {wait} (seconds), {ambush} (a cast id). When the beats are done every group with fights=true attacks, and the step ends when all of them are defeated; with no fighters it ends after the last beat.",
          "- notice: {kind, title, text, notice, ...}: the story waits until the game itself reports something the player does, never on a guess: notice=task with quest and task (a step of one of the game's own ground quests completed: catalog kind=quest), notice=group with with or none (the player in a group with that character, or anyone, connected and within 100 m on the same planet after about 5 seconds), notice=collection with slot and value (a collection slot of theirs reaching the value; leave value out for complete). When the game already says it holds as the step opens (the quest step done, the slot there), the step is done at once. It needs bridge 10 (the game's interest); a character keeps at most eight such things the game watches. The game forgets them at logout and the server sets them again at each login.",
          "- choice: {kind, title, text, question, options}: a window asks the question and the player picks one of 2 to 8 options {label, steps, title, text, rewards, ends}. A choice is the LAST step of its quest. The option's steps (any kind but another choice) are the branch: they are written into the journal as a quest of their own when the player picks it, and after them the story goes on with the next quest, or ends when the option says ends=true. An option with no steps goes straight on. No model runs: the answer picks the branch.",
          `A reward with a choice: a quest (or a branch with steps) may have choose, 2 to ${ASK_CHOICES_MAX} rewards {label, kind, name, count} besides its rewards. When it is done the player picks one in a list window (the game's quest reward window cannot be used for these quests), and the server pays that one, once. Each option is held to the reward table with the quest's rewards. Write each label as a player reads it ("A field medic's kit"), never an item's code name. A choice step is for where the story goes; choose is for what it pays.`,
          "A reward (in rewards or choose) may be loot: {kind: loot, name: a reviewed loot table (catalog kind=loot), count: the rolls, 1 to 50, level: optional, 1 to 90, the character's own when left out}. The game decides what each roll makes, so promise the kind of thing (\"a share of the krayt's hoard\"), never an item; it is paid by grant kind=loot when the quest completes, and counted against the table and the budgets at the most its table can make. A table outside the reviewed catalog, or one that may roll something that cannot be given, is REFUSED at save.",
          "Every creature, item, relic and planet in a story is checked against the game when you save it. A save that names something the game does not have is REFUSED with the list of what to fix: look each one up (catalog kind=creature, kind=item, kind=relic, kind=place), fix all of them, and save again. Keep every beat and every line the person gave you; do not add endings they did not ask for. A draft is revised by sending it again with its id, never by saving a second one.",
          "A phase of an arc can change the world while it runs: world, a list of up to eight changes (characters kept at a place, objects, a push on a region's war score). Use real places: coordinates from situation of a character who stood there, creature names from catalog. A change with onMap {name, category} is on every player's planetary map while the phase runs.",
          "A phase of an arc can pay those who took part in it: rewards, a list of up to five {kind, name, count} (static_item, credits, xp, buff, loot), given to everyone in the phase's ledger when it ends. loot is count rolls (1 to 50) of a reviewed loot table (catalog kind=loot), at level (1 to 90) or each character's own: the game decides what each roll makes, and the budgets count each roll at the most its table can make. A table outside the reviewed catalog, or one that can roll what may not be given, is refused when the arc is saved.",
          "An arc needs data.phases: a list of phases in order, each {title, text, days?, count?, counts?}. text says what is true in that phase and what the game master should stage; days ends the phase by the clock; count with counts (\"raiders defeated by anyone\") ends it when that many are counted; with neither, it ends when someone advances it. A phase with a count may say atLeastDays: it does not end on its count before that many days.",
          "A phase may name its playable stories: stories, up to 5 ids of approved stories of the lore (lore kind=story), each played inside where the arc applies; a save that names any other is refused. While the phase runs, situation lists them, and a character who finishes one (story action=start plan=<id> starts it) is put in the phase's ledger by the service, once for each story; a character the arc is not for is not. With countBy: \"story\" (and count, counts), each character's first finished story of the phase counts one, by rule, and arc action=count is refused for that phase.",
          "An arc may name how it can end: data.outcomes, 2 to 6 {id, label} (\"held\", \"Anchorhead held\"); its last phase then says onCount and onTime, the outcome it gives on its count and when its days run out. When it runs is data.schedule, written with the arc and approved with it (starts is not before, ends is end by): startBy (not started by then, it is missed), maxDays, players {min, max, minutes}, follows [{arc, outcomes, afterDays}] (another arc ended, with one of those outcomes; expired and cancelled count only when named), notWith [arc ids], during (an event's id) with endsWithEvent, hold {playersBelow, minutes}, repeat \"yearly\". The arcs and the event it names are checked when it is saved, a chain that comes back to itself is refused, and a person still starts the arc.",
          "A phase can end on a fact of the game: until {kind: \"resource\", type, planet?, days?}: when that resource type is gone (from planet, or from every planet), or, with days, has that many days left or fewer, as the resource report reads it (resources). Use a type the report lists now; one it does not is refused. Or until {kind: \"war\", region, side, share?}: when side (imperial or rebel) holds that war region, by more than half of its score or by at least share percent (51 to 100); read it first with world action=gcw_status. A region the game's war score table does not list is refused, and while who holds it cannot be read the phase waits. The last phase of an arc that names outcomes may say onFact, the outcome it gives when it ends so.",
          "An arc can be a pattern for a resource's life: data.pattern {classes: [the classes whose new types fit, as resources names them: iron_kammris], planet?, rare?, minDays?}. Write {type}, {class}, {planet}, {x}, {z} and {density} where the type's name, its class, its planet and its richest point go (a world change's x and z may be \"{x}\" and \"{z}\"). When a person has approved it, this server writes a draft of the arc for each new type that fits, filled in from the report and the richest point; each draft waits for a person. A pattern has no schedule and is never started itself.",
          `Where it applies: planets, a list of the game's planets the piece is for (${CHRONICLE_PLANETS.join(", ")}), such as ["tatooine", "rori"]. Leave it out for everywhere; on a rewrite, leaving it out keeps what the draft had, and [] makes it everywhere. Agents on those planets are told about it and agents elsewhere are not. An arc that names planets keeps every world change, every until and its pattern on them; a draft that places something elsewhere is refused. A place (its planet is data.planet) and a story (its steps name their planets) take none, nor does an event that names a holiday.`,
          'Who it is for, on a theme, a server event or an arc: sides, a list of rebel, imperial, neutral (a character on leave counts as neutral), and levels, {"min": 20, "max": 40} (1 to 90; either may be left out). Leave both out for everyone; on a rewrite, leaving one out keeps what the draft had, and [] or {} makes it everyone. The service holds them, not you: situation tells the entry only to a character of those sides and levels, as the game reports them, and arc action=count and action=credit refuse a character the arc is not for. Never write who it is for into the text for an agent to judge. An event that names a holiday or counts attendance takes neither.',
          "A server event needs starts (and ends when known). An event may be one of the game's own holidays: data.holiday, one of halloween (Galactic Moon Festival), lifeday (Life Day), loveday (Love Day), empireday_ceremony (Empire Day). This server then starts the holiday on starts and stops it on ends, so such an event needs ends; a holiday this game was not started with the key for is refused when you save. An event may count attendance and pay everyone who came the same token: data.attendance = {herald: {planet, x, z, mobile, name}, minutes (10 by default), word (optional), reward: {kind: badge, name: bdg_community_live_event} or a holiday's coin such as {kind: static_item, name: item_event_halloween_coin, count: 20} on an event that names that holiday}. The herald stands there from starts to ends (so it needs ends); whoever stays within 16 m of it for the minutes, or says its word to it, attended, and each account that attended is paid once when it ends. Gear tokens are refused under Official. Approved content cannot be rewritten by a draft: write a new one and say what it replaces.",
          `Kinds: ${CONTENT_KINDS.join(", ")}.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["title", "summary", "text"],
          properties: {
            id: { type: "string", description: "The id of a draft to rewrite. Leave out for a new draft." },
            kind: { type: "string", enum: [...CONTENT_KINDS], description: "Required for a new draft." },
            // an entry's own fields and its structured ones are described once, for this tool and for the pages' forms (packages/core/content-form.ts)
            ...commonFields(),
            data: {
              type: "object",
              description: "Structured fields for the kind. An arc: phases (and outcomes, schedule, pattern). A story: quests (and for, by). A place: planet, x, z. A cast member: mobile (a creature name), knows (a list of short facts the character knows; when it answers players by itself, it says it does not know anything beyond them). An event: holiday, attendance, and schedule with repeat only (yearly: its window comes back each year by itself). A theme: schedule (when it is in force, beside starts and ends: repeat, during an event, with an arc, follows an arc with maxDays, until a fact of the game, a resource type or who holds a war region as for a phase (a region the game's war score table does not list is refused); none: always) and headlines (begins, ends: what the news says when it turns). A setting: none, so leave data out. A field the kind does not have is refused by name, with the fields it has: what it would have said goes in one of those or in text.",
              additionalProperties: true,
              properties: {
                ...dataFields(),
                ...storyFormFields(),
                phases: {
                  type: "array",
                  description: "An arc's phases, in order.",
                  items: {
                    type: "object",
                    required: ["title", "text"],
                    additionalProperties: false,
                    properties: {
                      title: { type: "string", description: "The phase's name, up to 80 characters." },
                      text: { type: "string", description: "What is true while this phase runs and what the game master should stage, up to 1500 characters." },
                      days: { type: "number", description: "The phase ends after this many days." },
                      count: { type: "integer", description: "The phase ends when this many have been counted. Needs counts." },
                      counts: { type: "string", description: "What is counted, in a few words: raiders defeated by anyone." },
                      world: {
                        type: "array",
                        maxItems: 8,
                        description: "What the phase puts into the world while it runs, for every player: placed when the phase begins, taken out when it ends, put back after a restart. Each is {kind, planet, x, z, ...} as world action=place takes it.",
                        items: {
                          type: "object",
                          required: ["kind"],
                          additionalProperties: false,
                          properties: {
            kind: { type: "string", enum: ["npc", "object", "gcw", "weather", "lair"], description: "npc: characters kept at a place. object: one object. gcw: a push on a region's war score, which its guards, patrols and banners follow. weather: a planet's weather, with planet and weather only. lair: the game's own hunting ground, a lair whose creatures respawn, with lair, level, planet, x and z." },
            planet: { type: "string", description: "The planet, such as tatooine. On one that is not running now the change waits and is placed when it is up (status says which zones are up); one that is switched off on this server is refused." },
            x: { type: "number", description: "East-west position on the planet's ground." },
            z: { type: "number", description: "North-south position on the planet's ground." },
            yaw: { type: "integer", minimum: -180, maximum: 360, description: "npc, object: which way it faces, in degrees." },
            name: { type: "string", description: "npc, object: the name shown over it, up to 40 characters." },
            mobile: { type: "string", description: "npc: the creature (catalog kind=creature). Or give cast." },
            cast: { type: "string", description: "npc: the id of an approved cast entry of the lore whose structured fields name a creature (mobile). Its title is the name. A cast entry written for some planets is placed only on those." },
            count: { type: "integer", minimum: 1, maximum: 8, description: "npc: how many. Default 1." },
            radius: { type: "integer", minimum: 0, maximum: 60, description: "npc: metres around the place they are spread over. Default 0." },
            level: { type: "integer", minimum: 1, maximum: 90, description: "npc: their level. Default: the creature's own. lair: the level its creatures spawn at (required)." },
            lair: { type: "string", description: "lair: a lair type, a table of the game's datatables/npc_lair/ such as bantha_herd or bandit_camp (catalog kind=lair). Checked against the game's tables." },
            attackable: { type: "boolean", description: "npc: true makes them fightable; a defeated one is put back after respawn seconds. Default false: they cannot be attacked." },
            respawn: { type: "integer", minimum: 30, maximum: 3600, description: "npc: seconds before a defeated one is put back. Default 300." },
            loot: { type: "string", enum: ["none", "stock"], description: "npc, lair: what a creature drops when killed. Default none: the corpse grants no loot permission and yields no cash. Weapons the creature already carried can stay on it, but cannot be looted. stock: its own loot table and cash, a gift (the ruleset may refuse it); since they come back after every kill, it waits for a person while the ruleset holds caps." },
            xp: { type: "string", enum: ["stock", "none"], description: "npc, lair: the combat experience a kill gives. Default stock: the game's own. none: no experience." },
            wander: { type: "boolean", description: "npc: true makes them walk around the place. Default false: they stand." },
            listens: { type: "boolean", description: "npc: true makes the one character report what players say near it (scene events under the change's id), so you can answer through it with actor. Not with attackable." },
            answers: { type: "boolean", description: "npc: true makes the one character answer players by itself: when a player speaks near it, a model this server asks says one line back, at once, and no agent is woken. It needs cast or about. Not with attackable or listens." },
            about: { type: "string", description: "npc that answers: who it is, on the first line, and after it one line for each thing it knows, a short fact each (up to 1000 characters together). It also knows what any ordinary person of the galaxy knows (the approved setting and themes for its planet), its planet's news and how the arcs there ended; of anything else on this server it says it does not know. Example: \"The harbour master. Gruff, fair.\nThe pads close at dusk.\nA freighter from Corellia is two days late.\"" },
            mood: { type: "string", description: "npc: an animation mood, such as npc_sitting_chair (catalog kind=mood)." },
            template: { type: "string", description: "object: a server object template under object/static/ or object/tangible/ (catalog kind=prop) that does nothing: scenery, a container or a sign. A terminal, or anything whose scripts bank, sell, give, build characters, travel, craft or grant, is refused outside the developer's mode (its own files are read)." },
            region: { type: "string", description: "gcw: the war score category, such as gcw_region_tatooine_9. Or give planet, x and z for the war region at that point." },
            side: { type: "string", enum: ["imperial", "rebel"], description: "gcw: who gains." },
            points: { type: "integer", minimum: 1, maximum: 20000, description: "gcw: how many points. 5,000 moved a quiet region to 100% for a side." },
            weather: { type: "string", enum: ["clear", "mild", "heavy", "severe"], description: "weather: the planet's weather while the change stands. Players see it within about 30 seconds; how each looks depends on the planet." },
            onMap: ON_MAP,
                          },
                        },
                      },
                      rewards: {
                        type: "array",
                        description: "What everyone who took part in this phase is paid when it ends.",
                        items: {
                          type: "object",
                          required: ["kind"],
                          additionalProperties: false,
                          properties: { kind: REWARD_KIND, name: { type: "string", description: REWARD_NAME }, count: REWARD_COUNT, level: REWARD_LEVEL },
                        },
                      },
                    },
                  },
                },
              },
            },
            // when it runs and where it applies are described once too; the planets are this game's
            ...placingFields(),
            planets: { ...(placingFields().planets as Record<string, unknown>), items: { type: "string", enum: [...CHRONICLE_PLANETS] } },
          },
        },
      },
      (s, p) => s.gm.draft(p),
    ),
    tool(
      server,
      {
        name: "activity",
        label: "Agent activity",
        description: [
          "Read-only. What agents have done through this server: every tool call, newest first, with who made it (role and client), its arguments, what came back, whether it failed and how long it took.",
          "Filter by tool, role, story, player, errors only, or how far back. Arguments and results are shortened unless full=true.",
          `${settings.databaseUrl || settings.storyFile ? "The log is kept by the server's store." : "No state folder is configured: the log is in memory and starts empty when this server restarts."}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            tool: { type: "string", description: "Only this tool, e.g. actor." },
            role: { type: "string", description: "Only this role: developer (the main token), operator (a person in the web application), qa, support, gamemaster, author, narrator. Rows from before the modes carry the old names: gm, director, stage, storyteller, companion." },
            story: { type: "string", description: "Only calls that named this story id." },
            player: { type: "string", description: "Only calls that named this character." },
            errors_only: { type: "boolean", description: "Only calls that failed or were refused." },
            since: { type: "string", description: "How far back: 30m, 6h, 2d." },
            limit: { type: "integer", minimum: 1, maximum: 200, description: "Most calls to return. Default 20." },
            full: { type: "boolean", description: "Arguments and results in full." },
          },
        },
      },
      (s, p) => s.gm.activity(p),
    ),
    tool(
      server,
      {
        name: "audit",
        label: "Audit report",
        description: [
          "Read-only, for the owner alone. What this service knows about what was given and changed on the server over the last days: every gift by who gave it (agents, people, the service's own payouts), every call that changed the game, the changes to the test list, the team's characters by account (the test list and the staff characters, and every character of their accounts, from the game's database) and the team's bazaar listings now.",
          "When the game writes its own customer service and god mode logs, the team's lines of them in the period: admin commands with their targets and arguments, god mode on and off, trades and credits, read from the newest end of the files (at most 4 MB of each, 200 lines shown), also of a character on neither list the log shows using an admin power. The game writes an admin command twice: it is shown once. The game client's own requests for what a window shows (an item's attributes, a crafting window's slots), written while a character is in god mode, are counted in one line, not listed, unless housekeeping=true.",
          "It ends with NOT COVERED: which of the game's own logs are off (read from the game's logging configuration, or not known, with the lines that turn them on), where a log's files start, what an admin command did beyond its arguments, and what the game never records. An account is shown as a short label, never its id or login name; no address is shown.",
          "It names characters and accounts: never paste it into a public place.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            days: { type: "integer", minimum: 1, maximum: 90, description: "How far back, in days. Default 30." },
            housekeeping: { type: "boolean", description: "Also list the game client's own requests a god's character made in god mode (an item's attributes for a window, a crafting window's slots), which change nothing. Default false: they are counted in one line." },
          },
        },
      },
      (s, p, signal) => s.gm.audit(p, signal),
    ),
    tool(
      server,
      {
        name: "story",
        label: "Story memory",
        description: [
          "Your memory of a story, kept by this server so that it outlasts this conversation: the brief you planned from, and a log of what has happened. Any agent, on any day, can read it and carry on. It changes nothing in the game. Actions:",
          "- open: start a story for a character with a title and your brief. Returns the story id.",
          "- note: add one line to a story's log: a beat that happened, a promise an NPC made, a name, what should come next.",
          "- read: the brief and the log of one story.",
          "- list: open stories (all, or one character's), newest first, with who is online now and any queued starts. Start every session here.",
          "- brief: replace the brief when the plan changes.",
          "- close: end a story with its outcome in `text`, and `result`: done (default), failed (it broke down or went wrong) or abandoned (the player walked away).",
          "- archive: put a closed story away, out of the lists. It is kept. restore=true brings it back.",
          "- start: start an approved story of the lore (kind story; plan=<its id>) for a character. The server writes its quests into the journal and runs every step by rule: it places what a step needs, plays a scene's lines, and completes the step. For a character who is offline it starts if they log in within seven days. Your part in such a story is to answer in character when the player speaks to one of its characters; stage and complete nothing.",
          "- cancel: cancel a queued start by its plan and player, releasing its reserved payout.",
          "- restage: set the open step of a story the server runs up again (story=<id>), when its characters or the thing to find are gone and the player is stuck.",
          "- rehearse: play a story of the lore, a draft too (plan=<its id>), for one character of the test list or of the team (player), with nothing paid and nothing kept: no reward, nothing in the character's history, the news, the Given page or an arc's ledger. Without quest and step, the whole story from its first quest, in the journal; with quest and step (from 1), that one step alone, placed as a run would place it, with no quest in the journal. Refused when the server's ruleset has rehearsals off, for any other character, and while another player is within 32 m. It ends by itself after two hours.",
          "- rehearsal: steer the running rehearsal of player with move: again (the step once more, a scene's cast where the character stands now), next, back (one step alone only), end (everything it placed is taken out, and its quest out of the journal).",
          "Pass story=<id> to scene and chronicle and what they create is logged for you.",
          `A character can have ${STORY_OPEN_MAX} open stories. ${settings.databaseUrl ? "Stories are kept in the server's database." : settings.storyFile ? "Stories are kept on disk." : "No state folder is configured: stories are kept in memory and are lost when this server restarts."}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["action"],
          properties: {
            action: { type: "string", enum: [...STORY_ACTIONS] },
            player: { type: "string", description: "open, start, cancel, rehearse: the character the story is for. rehearsal: the character whose rehearsal is steered. list: only this character's stories." },
            plan: { type: "string", description: "start, cancel: the id of an approved story of the lore (lore kind=story). rehearse: the id of a story of the lore, a draft too." },
            quest: { type: "integer", minimum: 1, maximum: 5, description: "rehearse: with step, the quest (from 1) of the one step to try alone. Leave both out to rehearse the whole story." },
            step: { type: "integer", minimum: 1, maximum: 10, description: "rehearse: the step (from 1) of that quest to try alone, such as 2." },
            move: { type: "string", enum: ["again", "next", "back", "end"], description: "rehearsal: again, next, back or end." },
            title: { type: "string", description: "open: a short name for the story, up to 60 characters." },
            brief: { type: "string", description: `open, brief: the plan (the brief of the storytelling guide), up to ${STORY_BRIEF_MAX} characters.` },
            story: { type: "string", description: "note, read, brief, close, archive, restage: the story id." },
            result: { type: "string", enum: ["done", "failed", "abandoned"], description: "close: how it ended. Default done." },
            restore: { type: "boolean", description: "archive: true brings an archived story back into the lists." },
            text: { type: "string", description: `note: what happened or what comes next. close: the outcome. Up to ${STORY_NOTE_MAX} characters.` },
            status: { type: "string", enum: ["open", "closed", "all", "archived"], description: "list: which stories. Default open. all leaves the archived ones out." },
          },
        },
      },
      (s, p, signal) => s.gm.story(p, signal),
    ),
    tool(
      server,
      {
        name: "arc",
        label: "Server-wide story arcs",
        preflight: (params) => server.gm.arcLootPreflight(params),
        description: [
          "An arc is a story for the whole server in phases, over days or weeks. A person writes and approves it in the lore (kind arc, with its phases); this tool runs it. It changes nothing in the game by itself: each phase says what is true now and what to stage, and every agent reads the current phase in situation and lore. Actions:",
          "- list: arcs that are running or suspended, and approved arcs waiting to start, with their place on the roadmap. all=true adds the ended ones.",
          "- read: the premise, every phase with the current one marked, and the arc's log.",
          "- roadmap: what runs and what is planned between from and to (dates; the next 90 days when both are left out, at most a year and a half ahead), by date (an estimate says so), with what each follows. Before you draft an arc, read it for the dates the draft would occupy (an arc for May next year: from=<that year>-05-01 to=<that year>-05-31), so a new one does not overlap what is planned. A draft whose dates overlap what runs or is planned is saved with a warning that the draft tool's reply and the Server lore and Roadmap pages show. An arc on the roadmap that starts within seven days is also announced in situation and lore as a coming: line, with its summary and not its phases: foreshadow it, do not spoil it.",
          `- start: begin an approved arc at its first phase. An arc runs once. It waits for a person's approval: ${PARKED}.`,
          "- count: add to what the current phase counts (n, default 1), when you saw it happen. Name the player who did it: that puts them in the ledger. The phase ends by itself when its count is reached. An arc that is for some sides or levels (read says FOR:) refuses a player it is not for, with the reason; leave player out to count what was done without naming who. A phase that counts by its stories (read says counted by its stories) refuses count: the service counts each character's first finished story of the phase.",
          "- credit: put a player in the ledger for the current phase without counting anything: they took part (played the scene, carried the message). An arc that is for some sides or levels refuses a player it is not for; when the game cannot say the player's side or level (they are offline), the call waits for a person.",
          `A line in the ledger is a payout later, so it needs a reason this server can see for itself: something the game reported that the character did since the phase began (an event of a scene you cast for them, a task of a quest, a find), or a quest written for the arc (chronicle arc=<id>) that they completed. That last one puts them in the ledger by itself, and so does finishing a playable story the current phase names (situation and read list them; start one with story action=start plan=<id>), once for each story; a story a phase names starts only for a character the arc is for. A count or credit that names a character this server knows nothing of waits for a person's approval: ${PARKED}. A count with no player moves the phase and pays nobody.`,
          `When a phase ends, everyone in its ledger is paid the phase's rewards, if the arc gives it any: at once when they are online, otherwise at their next login. history shows the ledger. An arc has a budget for all it gives (${fmt(settings.budgetArc)} credits' worth; action=read shows what is left): a payout that would go over it is not paid, and the arc's log says so.`,
          "- note: one line in the arc's log: what happened in the world, for whoever continues.",
          "- advance: end the current phase now because of an outcome, with the reason in text. After the last phase the arc ends. When the arc names its outcomes (action=read shows them), the last phase needs outcome: the id of the one it ends with, which arcs that follow it read.",
          "- suspend / resume: stop and continue the arc's clock.",
          "- cancel: end the arc for good. It waits for a person's approval, as start does.",
          `- schedule: put an approved arc on the roadmap. From then on this server starts it by itself when its schedule allows (its dates, the arcs it follows, what it needs: action=read says them), ends it at its end by date or its most days, and marks it missed when its window closes first. It waits for a person's approval: ${PARKED}.`,
          "- unschedule: take an arc off the roadmap: it no longer starts by itself. Nobody is asked.",
          `- release: let the schedule run again after the stop switch held it. It waits for a person's approval: ${PARKED}.`,
          "This server is the clock: a phase with days ends when they are over, and an arc on the roadmap starts, expires or is missed by its schedule, also while no agent is connected, and across restarts. An arc whose creatures drop their own loot is not started while the ruleset refuses that gift: it stays on the roadmap, and its status says why. A phase with until ends at the first reading that shows its fact true (the resource report; for a war region, the war score this server reads every five minutes); with no reading it does not end on it. With the setting \"The countdown bar in a phase's last hour\" on, this server itself shows the game's countdown bar to the characters of a phase's ledger who are online in the last hour of a phase that ends by days, and closes it when the phase ends sooner: do not show that bar again with narrate. An arc that is a pattern is never started nor put on the roadmap: start the draft it wrote.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["action"],
          properties: {
            action: { type: "string", enum: [...ARC_ACTIONS] },
            arc: { type: "string", description: "Every action but list and release: the arc's id." },
            n: { type: "integer", minimum: 1, maximum: 1000, description: "count: how many to add. Default 1." },
            player: { type: "string", description: "count, credit: the character who did it. They go into the ledger for the current phase." },
            text: { type: "string", description: `note: what happened. advance: the outcome that ends the phase. count, suspend, cancel: an optional reason. Up to ${ARC_NOTE_MAX} characters.` },
            outcome: { type: "string", description: "advance: on the last phase of an arc that names outcomes, the id of the one it ends with, such as held. Required there, refused elsewhere." },
            all: { type: "boolean", description: "list: include ended and cancelled arcs." },
            from: { type: "string", description: "roadmap: the first day to read, such as 2027-05-01. Default today." },
            to: { type: "string", description: "roadmap: the last day to read, such as 2027-05-31, at most a year and a half ahead. Default 90 days after from." },
          },
        },
      },
      (s, p) => s.gm.arc(p),
    ),
    tool(
      server,
      {
        name: "stop",
        label: "Stop everything",
        description: [
          "The stop switch, for when something the game master is doing has gone wrong and the owner wants it quiet now. It suspends every running arc (their clocks stand still and agents are told so) and ends every live scene (its actors are removed).",
          "It also holds the schedule: no arc on the roadmap starts, expires or is missed by itself until a person releases it (arc action=release, or the Now page).",
          "It leaves what arcs put into the world (see world), quests already in players' journals, and every story's memory. Nothing is lost: arc action=resume continues an arc.",
          `From an agent it waits for a person's approval: ${PARKED}. A person stops everything at once on the Now page of the web application. Stage nothing new until a person says so.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            text: { type: "string", description: "Why, in a few words. Written to each arc's log." },
          },
        },
      },
      (s, p, signal) => s.gm.stop(p, signal),
    ),
    tool(
      server,
      {
        name: "world",
        preflight: async (params) =>
          params.action === "place" && (params.kind === "npc" || params.kind === "lair")
            ? server.gm.placementLootPreflight(params)
            : params.action === "remove"
              ? server.gm.worldRemovePreflight(params)
              : undefined,
        // loot and xp normalised and checked once, before the ruleset and the approvals read them (#566)
        prepare: preparePayout,
        label: "Change the world for everyone",
        description: [
          "What this game master has put into the world for every player, not for one player's scene: characters who stand or walk at a place, objects, and pushes on a region's war score. The game keeps none of the characters and objects over a restart: this server remembers each change, puts it back when the game is up again, and puts a keeper's defeated characters back by itself.",
          "- list: what is in the world now, with each change's id, its arc and phase, and whether the game took it. all=true includes what was taken out again. arc=<id> lists one arc's.",
          `- place: add a change by hand. It stays until removed. It waits for a person's approval: ${PARKED}.`,
          "- remove: take a hand-placed change out again (change=<id>). It waits for a person's approval, as place does. A request to remove war points is refused before approval because the game has no undo for them.",
          "- sync: look now, instead of at the next minute: place what is wanted, put back what is missing, take out what is over.",
          "- gcw_status: who holds a war region now, read from the game's own score: region=<category> for one, or planet=<name> for every war region of it. It changes nothing. Each says the Imperial and the Rebel share and the points in all; the game may report no points yet while a change is queued or when the total is under one point. Points granted with gcw in the last minute or two may not be counted by the game yet: the answer then says them beside the score (\"50 Rebel points granted and not yet counted by the game\"); do not add them, read again in a minute or two. Needs the game's bridge 9.",
          "An arc's phase can list world changes (draft, data.phases[].world). The service places them at the start and clears its placements at the end. War points stay through the phase ending, removal attempts, lease expiry and service shutdown. The engine has no undo for them. A grant to the other side adds new points.",
          "onMap {name, category} lists a character's or an object's place on the planetary map of every player on that planet while the change is in the game: a camp players should be able to find. The game does not save it: it is added after the change is placed, put back after a restart, and taken off when the change is removed.",
          "A listening character is an actor of the scene named after its change id: scene_events scene=<change id> shows what it heard, and actor directs it by the actor id shown in the list.",
          "A character that answers (answers=true) speaks for itself: you are not told what it hears and you do not speak through it. Use it for someone players should be able to talk to at any hour; use listens for someone only you should voice.",
          "weather sets a planet's weather (clear, mild, heavy, severe) for every player there, and always waits for a person. The game does not save the weather and cannot be asked what it is: this server sets it again after a restart, and remove sets back what the game said was there before. A weather set in game with an admin command is not seen by this server. One weather change a planet at a time. Needs the game's bridge 3.",
          "lair places the game's own hunting ground: a lair of a type from the game's datatables/npc_lair/ (lair) whose creatures spawn at level, come back when killed, and count for a quest's kill task of their creature or social group. Players can destroy its den, and it ends by itself after many respawns or when nobody visits it for hours: then it is not placed again until the planet starts again. It is placed where a player can stand, away from players' structures and outside towns (one in a mission city or on a battlefield destroys itself at once, and is said to); a phase that ends takes it out with its creatures. Needs the game's bridge 5.",
          "Kinds of war region and what follows a score: the guards of a town are chosen by the score at their next spawn, patrols of some towns flip within a few minutes of the region passing 50%, banners within the hour. The game lets the score decay over time.",
          "Objects need the same template and site checks as catalog kind=fit. The service reads maps and region tables on demand. Player-building bounds, player cities, blocked regions and unknown sites refuse placement.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            action: { type: "string", enum: [...WORLD_ACTIONS], description: "Default list." },
            change: { type: "string", description: "remove: the change's id." },
            arc: { type: "string", description: "list: only this arc's changes." },
            all: { type: "boolean", description: "list: include what was taken out again." },
            kind: { type: "string", enum: ["npc", "object", "gcw", "weather", "lair"], description: "npc: characters kept at a place. object: one object. gcw: a push on a region's war score, which its guards, patrols and banners follow. weather: a planet's weather, with planet and weather only. lair: the game's own hunting ground, a lair whose creatures respawn, with lair, level, planet, x and z." },
            planet: { type: "string", description: "The planet, such as tatooine. On one that is not running now the change waits and is placed when it is up (status says which zones are up); one that is switched off on this server is refused." },
            x: { type: "number", description: "East-west position on the planet's ground." },
            z: { type: "number", description: "North-south position on the planet's ground." },
            yaw: { type: "integer", minimum: -180, maximum: 360, description: "npc, object: which way it faces, in degrees." },
            name: { type: "string", description: "npc, object: the name shown over it, up to 40 characters." },
            mobile: { type: "string", description: "npc: the creature (catalog kind=creature). Or give cast." },
            cast: { type: "string", description: "npc: the id of an approved cast entry of the lore whose structured fields name a creature (mobile). Its title is the name. A cast entry written for some planets is placed only on those." },
            count: { type: "integer", minimum: 1, maximum: 8, description: "npc: how many. Default 1." },
            radius: { type: "integer", minimum: 0, maximum: 60, description: "npc: metres around the place they are spread over. Default 0." },
            level: { type: "integer", minimum: 1, maximum: 90, description: "npc: their level. Default: the creature's own. lair: the level its creatures spawn at (required)." },
            lair: { type: "string", description: "lair: a lair type, a table of the game's datatables/npc_lair/ such as bantha_herd or bandit_camp (catalog kind=lair). Checked against the game's tables." },
            attackable: { type: "boolean", description: "npc: true makes them fightable; a defeated one is put back after respawn seconds. Default false: they cannot be attacked." },
            respawn: { type: "integer", minimum: 30, maximum: 3600, description: "npc: seconds before a defeated one is put back. Default 300." },
            loot: { type: "string", enum: ["none", "stock"], description: "npc, lair: what a creature drops when killed. Default none: the corpse grants no loot permission and yields no cash. Weapons the creature already carried can stay on it, but cannot be looted. stock: its own loot table and cash, a gift (the ruleset may refuse it); since they come back after every kill, it waits for a person while the ruleset holds caps." },
            xp: { type: "string", enum: ["stock", "none"], description: "npc, lair: the combat experience a kill gives. Default stock: the game's own. none: no experience." },
            wander: { type: "boolean", description: "npc: true makes them walk around the place. Default false: they stand." },
            listens: { type: "boolean", description: "npc: true makes the one character report what players say near it (scene events under the change's id), so you can answer through it with actor. Not with attackable." },
            answers: { type: "boolean", description: "npc: true makes the one character answer players by itself: when a player speaks near it, a model this server asks says one line back, at once, and no agent is woken. It needs cast or about. Not with attackable or listens." },
            about: { type: "string", description: "npc that answers: who it is, on the first line, and after it one line for each thing it knows, a short fact each (up to 1000 characters together). It also knows what any ordinary person of the galaxy knows (the approved setting and themes for its planet), its planet's news and how the arcs there ended; of anything else on this server it says it does not know. Example: \"The harbour master. Gruff, fair.\nThe pads close at dusk.\nA freighter from Corellia is two days late.\"" },
            mood: { type: "string", description: "npc: an animation mood, such as npc_sitting_chair (catalog kind=mood)." },
            template: { type: "string", description: "object: a server object template under object/static/ or object/tangible/ (catalog kind=prop) that does nothing: scenery, a container or a sign. A terminal, or anything whose scripts bank, sell, give, build characters, travel, craft or grant, is refused outside the developer's mode (its own files are read)." },
            region: { type: "string", description: "A war score category, such as gcw_region_tatooine_9. For gcw: the region pushed; or give planet, x and z for the war region at that point. For gcw_status: the one region read; or give planet alone for all of its regions." },
            side: { type: "string", enum: ["imperial", "rebel"], description: "gcw: who gains." },
            points: { type: "integer", minimum: 1, maximum: 20000, description: "gcw: how many points. 5,000 moved a quiet region to 100% for a side." },
            weather: { type: "string", enum: ["clear", "mild", "heavy", "severe"], description: "weather: the planet's weather while the change stands. Players see it within about 30 seconds; how each looks depends on the planet." },
            onMap: ON_MAP,
          },
        },
      },
      (s, p, signal) => s.gm.world(p, signal),
    ),
    tool(
      server,
      {
        name: "news",
        label: "The server's news",
        description: [
          "The news of this server: short headlines about what happened in its arcs and stories, as a NewsNet bulletin would put it. Players hear it from characters that answer by themselves, agents read it under IN FORCE in situation, and where the game's bridge is version 9 or later a NewsNet terminal in a starport shows it under Read Headline: the service sends each planet its edition every few minutes, the game shows it for 15 minutes after each send, and a stop of the service clears it, so the terminals fall back to the game's own headline. With bridge 10 each new headline that becomes newest in an edition changes its stamp. Approaching the terminal then gives a one-line call-out with the edition title. Read Headline shows the articles.",
          "Most headlines are written by the service, by rule, from what the author wrote: an arc begins, a phase ends (with the outcome given to arc action=advance, so write that outcome as a sentence players may read), a count passes half, a character finishes a playable story. A headline is news for seven days.",
          "- read (the default): with planet, the edition a player there reads: the newest six of that planet's and of those for everywhere. Without planet: every headline that is news now, by planet, each with its id and where it came from.",
          "- add: a headline of your own: text (one or two sentences, up to 200 characters, written as news and true of what happened), planet (leave out for everywhere), days. Every player can come to read it, so it waits for a person's approval and is published when they approve (approval shows how it stands). Report what happened in a story or an arc, name a character only for what they did in one, and never write a rumour that the lore does not hold.",
          "- remove: take a headline out (id). For one that is wrong or unkind, whoever wrote it.",
          `- login_read, login_set, login_clear: the game's login message, the one red line every player reads when they log in (and with /motd). login_set takes text (up to ${LOGIN_MESSAGE_MAX} characters) and reaches everyone, so it waits for a person's approval: ${PARKED}. login_clear takes it away and the game shows its own welcome line again. login_read shows what the game has now and what this service last set. The game saves this message itself: it is still there after a restart, until it is cleared. Use it for a planned restart or an event everyone should know of; a headline is for what happened. These need bridge 1 in the game.`,
          "In a role other than the game master's and the developer's this tool only reads.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            action: { type: "string", enum: [...NEWS_ACTIONS], description: "Default read." },
            planet: { type: "string", description: "read: whose edition. add: the planet it is news on, such as naboo; leave out for everywhere." },
            text: { type: "string", description: "add: the headline, one or two sentences, up to 200 characters. login_set: the login message, up to 500 characters." },
            days: { type: "number", minimum: 1, maximum: 60, description: "add: how many days it is news. Default 7." },
            id: { type: "string", description: "remove: the headline's id, as read shows it (n-…)." },
          },
        },
      },
      (s, p) => s.gm.news(p),
    ),
    tool(
      server,
      {
        name: "history",
        label: "What a player has done",
        description: [
          "Read-only. What this game master knows a character has done, from its own records: their stories and how each ended, the quests of yours they finished or abandoned, what they found, the planets the game reported them arriving on, the arc phases they took part in, and what they were paid. The character need not be online.",
          "It ends with what they were GIVEN (each grant, quest reward and arc payout, with what it is worth in credits and where it came from; promised = a quest reward or a grant awaiting its result) and BUDGET TODAY: how much of the character's budget for the day is used and how much is left. Read it before you plan a reward: one that goes over what is left waits for a person.",
          "With arc=<id> instead: who took part in each phase of that arc, with what each counted, and how many payouts are paid or waiting.",
          "It knows only what passed through this game master. For the character as the game has them now (level, gear, quests of the game's own) use situation full=true and inspect.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            player: { type: "string", description: "The character's first name. Or give arc." },
            arc: { type: "string", description: "An arc's id: who took part in each phase." },
          },
        },
      },
      (s, p) => s.gm.playerHistory(p),
    ),
    tool(
      server,
      {
        name: "situation",
        label: "Situation around a character",
        description: [
          "Read-only. What a storyteller needs to know before staging anything for an online character, in one call:",
          "- WHERE: planet, position, the city or the nearest one, a player city, indoors or out, day or night.",
          "- With full=true, also who the character is beyond their class: CAREERS (expertise chosen, pilot, beast master, chronicler), GEAR (the weapon with its damage, and what is worn; a weapon far above anything the game hands out is marked OUT OF SCALE: a fight cannot be balanced against it, so do not build the story on one), OWNS (vehicles, mounts, pets, ships), BELONGS (residence, city, guild and title), WAR RECORD, BADGES (places visited). Read it once when you plan a story, not on every beat.",
          "- WAR: how the Galactic Civil War stands in this region, on this planet and in the galaxy (which side holds it, or contested). City guards follow the region.",
          "- CHARACTER: profession and level, species, faction and standing, whether a Jedi, guild, group, what they are doing now, weapon, how long they have played.",
          "- NEARBY: other players in range (profession, level, faction) and the kinds of NPCs around, hostile ones first. Game masters in god mode and hidden players are left out.",
          "- RESOURCES: on the character's planet, which resource types are rare and present, and which are about to leave (two lines from the resource report, when this server has one; resources has the rest).",
          "- IN FORCE: the settings, themes, server events and arcs of the lore that are for this character (a setting and a theme by their summary; lore has their whole text): on their planet, and for their side and level where an entry names them (its heading says who the list was made for). What is for another planet, another side or other levels is left out by the service. What the game could not say of the character hides nothing: the heading says so, and each line ends with who and where it is for.",
          "- SETTING: the configuration's line about this server's world, only while the lore has no approved setting for everywhere.",
          "Read it before scene or chronicle, and again when a scene moves or others arrive.",
          BRIDGE_NOTE,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player"],
          properties: {
            player: PLAYER,
            range: { type: "integer", minimum: 16, maximum: 128, description: "Metres searched for players and NPCs. Default 64." },
            full: { type: "boolean", description: "true adds the fuller picture of the character: careers, gear, what they own, where they belong, the war record, badges. For planning a story." },
          },
        },
      },
      (s, p, signal) => s.gm.situation(p, signal),
    ),
    tool(
      server,
      {
        name: "resources",
        label: "The resource report",
        description: [
          "Read-only. What the ground and the market hold, as this server read it from the game's own database: the resource types that are live on a planet, what each is, how long it has left, how many harvesters draw on it and what it is offered for.",
          `This server reads the game's database every ${settings.resourceMinutes} minutes and keeps the readings; you read the newest one. Nothing you type reaches the database. Every answer opens with when it was read.`,
          "- report (the default): one planet's live types, the ones that leave first on top. Each line has the type's name (the game made it up: Oxaxis), its class as players call it and as the game's tables name it (Kammris Iron, iron_kammris), about how many days it has left, and whether it is rare.",
          "- type: one type in full: every attribute, the planets it is on, harvesters by planet, what it is offered for, and how its lowest asking price moved.",
          "- changes: what the readings saw change: a type arrived, a type ended and what followed it in its class, a lowest asking price that moved by more than a third.",
          "- refresh: read the game's database now, at most once a minute.",
          "- density: how rich the ground is in one type at a point of a planet, asked of that planet's own game server: 0 to 1, the number a survey tool shows (0: the type has ended, has no pool there, or the point is indoors).",
          "- richest: where a type is richest on a planet. The game reads a grid over the whole planet and a finer one around its best point; the answer is kept, since a type's ground does not change while it lives. Use it for the waypoint of a rush, a trader's travel task, or the camp of a gang that holds the ground.",
          `density and richest need the planet's game server to be running and the game's bridge to have the verb resource (bridge 1). A type the report lists on other planets only is refused: with the game's spawnAllResources on, the game answers a density for any type on any planet. A world change placed near the richest point is kept ${STRUCTURE_CLEAR_M.npc} m (characters) or ${STRUCTURE_CLEAR_M.object} m (objects) from players' structures, and moved when it is not; where players' structures stand is never told.`,
          `Days left are an estimate. A type ends on a moment of the game's own clock, fixed when it spawned: harvesting does not use it up. That clock stands still while the game is down, and the report knows it as of the game's last save. LEAVING marks a type with ${LEAVING_DAYS} days or fewer.`,
          "RARE means one of two things, both computed from the game's tables, since the game has no flag for it: the type rolled an attribute in the top tenth of its class's range, or its class exists on one planet only. Attributes run from 1 to 1000.",
          `Harvesters and listings are counts of every player together and name nobody. A count that fewer than ${RESOURCE_FLOOR} different owners stand behind is given as "${A_FEW}", and then no price is given either. Prices are asking prices for a unit, across the whole galaxy: the game keeps no record of what anything sold for.`,
          `You read the market and the ground; you never add to them. No tool of yours gives, ends, buys or sells a resource, and grant refuses a resource crate for every mode but the developer's ("${CRATE_REFUSAL}"). Tell players what a survey tool or a bazaar terminal would tell anyone, and never more about one player's harvester or listing than the report holds.`,
          "When the database container is not set or cannot be read, the answer says so, and nothing else fails.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            action: { type: "string", enum: [...RESOURCE_ACTIONS, ...GROUND_ACTIONS], description: "report (the default), type, changes, refresh, density or richest." },
            planet: { type: "string", pattern: "^[a-z][a-z0-9_]{1,31}$", description: "report, density, richest: the planet as the game names it, such as naboo, tatooine, yavin4 or kashyyyk_main (required). changes: only what changed on this planet." },
            filter: { type: "string", maxLength: 40, description: "report: only the types whose name or class holds this word, such as iron or fiberplast." },
            name: { type: "string", maxLength: 60, description: "type, density, richest: the type's name as the report gives it, such as Oxaxis." },
            x: { type: "number", minimum: -8000, maximum: 8000, description: "density: the point's x on the planet, east is larger, such as -1200." },
            z: { type: "number", minimum: -8000, maximum: 8000, description: "density: the point's z on the planet, north is larger, such as 340." },
            days: { type: "integer", minimum: 1, maximum: RESOURCE_KEEP_DAYS, description: `changes: how many days back. Default 2; readings are kept for ${RESOURCE_KEEP_DAYS}.` },
          },
        },
      },
      (s, p, signal) => ((GROUND_ACTIONS as readonly unknown[]).includes(p.action) ? s.gm.ground(p, signal) : s.resources.tool(p, signal)),
    ),
    tool(
      server,
      {
        name: "scene",
        preflight: (params) => server.gm.placementLootPreflight(params),
        // loot and xp normalised and checked once, before the ruleset and the approvals read them (#566)
        prepare: preparePayout,
        label: "Start a scene",
        description: [
          `Spawn 1-${SCENE_ACTORS_MAX} actors next to a character: NPCs you direct with actor and that report what happens around them (read with scene_events). All actors and events of one encounter share the scene id you choose.`,
          "By default an actor holds: it stands where it is and cannot be attacked until you tell it to attack. Pass hold=false for creatures that should behave as the game makes them.",
          "Balance: actors are spawned at the character's own level unless you set level. toughness sets how strong they are for that level: normal dies in a few hits to a player of the same level, elite (twice the health, three times the damage) is a real duel for one player, boss (eight times the health) is a long fight or one for a group. Several fighters at once are harder than one.",
          "Actors remove themselves after minutes (default 30) and do not survive a server restart. Killed, they drop no loot unless loot=stock (a gift, which the ruleset may refuse) and give the game's own combat experience unless xp=none: both are counted against the character's budgets.",
          `${protectedNote} Journalled; undo removes the actors. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "scene", "mobile"],
          properties: {
            player: PLAYER,
            scene: { type: "string", description: "Scene id you choose: a-z, 0-9, _ and -, up to 32 characters. Reuse it to add more actors to the same scene." },
            mobile: { type: "string", description: "Creature name from creatures.tab (catalog kind=creature)." },
            name: { type: "string", description: "Display name for the actors, up to 40 characters. Omit to keep the creature's own name." },
            count: { type: "integer", minimum: 1, maximum: SCENE_ACTORS_MAX, description: "Default 1." },
            radius: { type: "integer", minimum: 0, maximum: 60, description: "Metres from the character. Default 6." },
            level: { type: "integer", minimum: 1, maximum: 90, description: "Default: the character's own level, so a fight is a fair one. Set it only to make an actor deliberately weaker or stronger." },
            toughness: { type: "string", enum: [...TOUGHNESS], description: "Health and damage class for the level. Default: the creature's own (normal for most). Use elite for an actor one player is meant to fight." },
            minutes: { type: "integer", minimum: 1, maximum: 180, description: "Lifetime. Default 30." },
            hold: { type: "boolean", description: "Default true: stand still and be safe from attack until told to attack." },
            story: { type: "string", description: "A story id from story: the cast is logged there." },
            loot: { type: "string", enum: ["none", "stock"], description: "What a creature drops when killed. Default none: the corpse grants no loot permission and yields no cash. Weapons the creature already carried can stay on it, but cannot be looted. stock: its own loot table and cash, a gift like any other (the ruleset may refuse it, and it is counted against the budgets)." },
            xp: { type: "string", enum: ["stock", "none"], description: "The combat experience a kill gives. Default stock: the game's own (counted against the budgets). none: no experience." },
          },
        },
      },
      (s, p, signal) => s.gm.scene(p, signal),
    ),
    tool(
      server,
      {
        name: "actor",
        label: "Direct an actor",
        description: [
          "Make one actor of a scene do one thing. Actions (do):",
          `- say: speak text aloud in spatial chat (up to ${ACTOR_TEXT_MAX} characters); with target, face them first.`,
          "- emote: play an animation, text = its name (e.g. wave1, bow, nod_head_once, point_accusingly, laugh). mood: text = a mood name (e.g. nervous, angry, happy).",
          "- name: change the display name.",
          "- move: walk to target, or dx/dz metres from where it stands; run=true to run. follow / stay. face: turn to target.",
          "- attack: fight target (the actor can now be hurt). calm: stop fighting, safe from attack again. flee: run away and vanish after 20 s.",
          `- react: load a reaction in advance so it happens at once, with no call from you: when = ${REACT_WHEN.join(", ")}; text = the line to say; then = ${REACT_THEN.join(", ")}. then=attack attacks one character only: target, or with no target the character its scene was placed for; never whoever else brings the moment about (a pet, an NPC, another player: then nothing happens, and scene_events reports it held). An attacking reaction with no one character to name (a scene for a group) is refused.`,
          "- leave: remove the actor.",
          "The engine fights for the actor; you decide when a fight starts and stops. Not journalled. A defeated, expired or removed actor cannot act: the call says so.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["actor", "do"],
          properties: {
            actor: { type: "string", description: "The actor's object id, from scene's result (objects=…)." },
            do: { type: "string", enum: [...ACTOR_ACTIONS] },
            text: { type: "string", description: "The line (say, react), the name (name), or the animation or mood name (emote, mood)." },
            target: { type: "string", description: "An online character's first name, within 200 m of the actor. Needed for follow, face and attack." },
            dx: { type: "integer", minimum: -100, maximum: 100, description: "move: metres east (negative = west)." },
            dz: { type: "integer", minimum: -100, maximum: 100, description: "move: metres north (negative = south)." },
            run: { type: "boolean", description: "move: run instead of walk." },
            when: { type: "string", enum: [...REACT_WHEN], description: "react: the moment the reaction fires." },
            then: { type: "string", enum: [...REACT_THEN], description: "react: the action taken after the line." },
          },
        },
      },
      (s, p, signal) => s.gm.actor(p, signal),
    ),
    tool(
      server,
      {
        name: "scene_events",
        label: "Wait for scene events",
        description: [
          `Read-only. What the actors of a scene have sensed since your last call for that scene; waits up to wait_seconds (default ${SCENE_WAIT_DEFAULT_S}, at most ${SCENE_WAIT_MAX_S}) for the first event. Each event is returned once.`,
          `Kinds: ${SCENE_EVENT_KINDS}.`,
          "Several actors near the same player each report what they hear, so one spoken line can appear once per actor.",
          "Call it in a loop while a scene is live: read, decide, act with actor, read again.",
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["scene"],
          properties: {
            scene: { type: "string", description: "The scene id given to scene." },
            wait_seconds: { type: "integer", minimum: 0, maximum: SCENE_WAIT_MAX_S, description: `How long to wait for the first event. Default ${SCENE_WAIT_DEFAULT_S}; 0 returns at once.` },
          },
        },
      },
      (s, p, signal) => s.sceneEvents(p.scene, p.wait_seconds, signal),
    ),
    tool(
      server,
      {
        name: "ask",
        label: "Ask a player in a window",
        description: [
          "Ask one online character a question in a window of the game, and read their answer. Use it when the story or the work needs the player's own decision: do they take the job, which of three doors, what name do they give. It is the only way to get an answer that is the player's own click and not your reading of a tell.",
          "- open (the default): player, kind, text (the question), optionally title. kind=yesno shows Yes and No; kind=list shows choices, 2 to 8 lines, to pick one of; kind=text lets them type one line. You get the question's id at once; the answer comes later.",
          `- answer: id, and wait_seconds (default ${ASK_WAIT_DEFAULT_S}, at most ${ASK_WAIT_MAX_S}): how the question stands. answered yes or no, chose <n> with its line, typed "<text>", closed (the player closed the window without answering), no answer (nobody answered in the question's minutes, or the window ended sooner: the player logged out or changed planet, or the game master's lease ended, and the answer says which), or still open: call again.`,
          "- list: the questions asked lately and how each stands.",
          "- close: id. End your open question before its answer or its time, when it no longer matters: its window is closed in the game, and \"no answer\" is recorded once the game confirms the close (if it does not confirm, the question stays open, an answer still counts, and the close is sent again every minute). An answer that came first wins. Only a question of this tool (qa-…) that you asked (an operator closes any): a ticket's question ends with its ticket.",
          `A question waits ${ASK_MINUTES_DEFAULT} minutes for its answer unless you give minutes; the game closes the window at that time. A window opens only while the game master holds its lease in the game: otherwise, or while a handback clean of the player runs, the call is refused with a sentence that says so. Do not ask again while one is open: a second window covers the first. Text goes through the game's text filter. Journalled, not undoable. Needs bridge 1 in the game: on an older one the call is refused with a sentence that says so, and you ask by tell instead.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: {
            action: { type: "string", enum: [...ASK_ACTIONS], description: "Default open." },
            player: { type: "string", description: "open: the character to ask, by first name. They must be online." },
            kind: { type: "string", enum: [...ASK_KINDS], description: "open: yesno (default), list or text." },
            text: { type: "string", description: `open: the question, up to ${ASK_TEXT_MAX} characters.` },
            title: { type: "string", description: "open: the window's title, up to 60 characters. Optional." },
            choices: { type: "array", minItems: 2, maxItems: 8, items: { type: "string" }, description: "open: for kind=list, the 2 to 8 answers to pick from, each up to 80 characters." },
            minutes: { type: "integer", minimum: 1, maximum: ASK_MINUTES_MAX, description: `open: how long the question waits before the game closes its window and no answer is recorded. Default ${ASK_MINUTES_DEFAULT}.` },
            id: { type: "string", description: "answer and close: the question's id, as open gave it (qa-…)." },
            wait_seconds: { type: "integer", minimum: 0, maximum: ASK_WAIT_MAX_S, description: `answer: how long to wait for the answer. Default ${ASK_WAIT_DEFAULT_S}; 0 returns at once.` },
          },
        },
      },
      (s, p, signal) => s.gm.ask(p, signal),
    ),
    tool(
      server,
      {
        name: "narrate",
        label: "Narrate to a player",
        description: [
          "Show one online character text you wrote. how:",
          `- message: a line in their chat window (up to ${NARRATE_MAX.message} characters).`,
          `- box: a pop-up window with an OK button, with an optional title (up to ${NARRATE_MAX.box}).`,
          `- comm: a comm call that shows a speaker's portrait for some seconds (up to ${NARRATE_MAX.comm}); portrait = a server object template of the speaker.`,
          `- mail: an in-game mail they keep, from a sender name you give (up to ${NARRATE_MAX.mail}).`,
          `- timer: the game's countdown bar, for a step with a time limit: a prompt (up to ${NARRATE_MAX.timer} characters, one line) and the seconds left, counting down by itself. The bar has no title, and its number is plain seconds (an hour reads 3600): say in the prompt what it counts, e.g. "The shuttle lifts off in". The game adds its own colon, so the service strips trailing colons from the prompt. seconds is the bar's whole time (1 to ${TIMER_SECONDS_MAX}), elapsed the seconds already gone. A player has one bar: a new one replaces the open one. The game closes it at zero, and when the game master's lease ends; it opens only while the lease is held and no handback clean of the player runs (otherwise the call is refused with a sentence that says so). Logout or a restart closes it. If the deadline is still ahead, send a fresh bar on their next login with elapsed worked out from that deadline, so the number shows the time remaining. The service does this itself for its phase bar. The answer gives the bar's page id.`,
          "- timer_close: take the bar away before its end (the step is done, or abandoned): page closes only that bar, without page whatever bar they have open.",
          `Text goes through the game's text filter. Journalled. timer and timer_close need the game's bridge 9. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "how"],
          properties: {
            player: PLAYER,
            how: { type: "string", enum: [...NARRATE_HOW] },
            text: { type: "string", description: "message, box, comm, mail: what the player reads. timer: the bar's prompt, one line, what the seconds count." },
            title: { type: "string", description: "box: the window title. mail: the subject. Up to 60 characters." },
            portrait: { type: "string", description: "comm: server object template of the speaker, e.g. object/mobile/dressed_commoner_tatooine_rodian_male_01.iff (catalog kind=template, query dressed_)." },
            seconds: { type: "integer", minimum: 1, maximum: TIMER_SECONDS_MAX, description: `comm: how long the call stays up, 3 to 60. Default 12. timer: the bar's whole time, 1 to ${TIMER_SECONDS_MAX}, e.g. 900.` },
            elapsed: { type: "integer", minimum: 0, maximum: TIMER_SECONDS_MAX - 1, description: "timer: the seconds of it already gone, below seconds, e.g. 300 when showing a 900 s bar again five minutes in. Default 0." },
            page: { type: "integer", minimum: 0, maximum: 9_999_999_999, description: "timer_close: the bar's page id, as timer answered it. Leave it out to close whatever bar is open." },
            from: { type: "string", description: `mail: the sender name shown. Default ${settings.agentChatName}.` },
          },
        },
      },
      (s, p, signal) => s.gm.narrate(p, signal),
    ),
    tool(
      server,
      {
        name: "chronicle",
        label: "Chronicle quest",
        description: [
          "Write a quest into an online character's journal with the game's own Chronicles system (the player-made quests), or manage one you wrote. Actions:",
          `- create: title, text (the description), by (the chronicler named in the journal) and 1-${CHRONICLE_TASKS_MAX} tasks, done strictly in order. The quest starts at once. A player can have ${CHRONICLE_ACTIVE_MAX} chronicles active.`,
          "- status: the character's active chronicles, with their object ids and the task each is on.",
          "- advance: complete a task of one chronicle that is open now (for a task your own scene resolves): the first open one, or the one whose number you give in task. abandon: remove one.",
          `Tasks run in order, one at a time, unless a task has with_previous=true: then it is open together with the task before it, and the player does them in either order (up to ${CHRONICLE_TOGETHER_MAX} together, one travel task among them). The tasks after them open when all of them are done.`,
          `${BUDGET_NOTE(settings)} A quest's rewards are held to the same table and budgets when the quest is written (for a chain: every quest of it), and count from then on.`,
          `A chronicle can pay and continue by itself. rewards (up to ${CHRONICLE_REWARDS_MAX}: items, credits, xp, a buff, or loot rolls of a reviewed table) are granted by this server the moment the game reports the quest complete, once, under grant's rules. then is the quest that follows, with the same fields: it starts when this one completes. Up to ${CHRONICLE_CHAIN_MAX} quests in a chain. No agent has to be connected for either. Promise in a quest's text only what its rewards hold. An abandoned quest pays nothing and ends the chain.`,
          `choose is a reward with a choice: 2 to ${ASK_CHOICES_MAX} rewards, each with the label the player picks it by (up to ${ASK_CHOICE_MAX} characters, words a player reads, not an item's code name). When the quest completes, after its rewards, this server opens the game's list window (the one ask kind=list opens, not the game's quest reward window, which Chronicles cannot use) and pays the one picked, once. Each option is held to the reward table with the quest's rewards, and the budgets count the most valuable one until the player picks. A window closed or lost at a logout opens again at their next login, or when they speak near one of this server's characters after closing it; nothing is ever picked for them, and a choice not made in ${REWARD_CHOICE_DAYS} days pays nothing. history shows a choice not made yet.`,
          "The game reports a quest's progress as chronicle events (events types=chronicle: activated, task, complete, abandoned); with story=<id> each is logged in the story.",
          "Each task is built on a relic (catalog kind=relic); its UIType is the kind of task:",
          "- Kill: defeat count of the relic's creature, or of target if you name one. With message and drop, each kill has that percent chance to count.",
          `- Location: travel to the relic's place; ${RELIC_GOTO_ANYWHERE} goes to the planet, x, z, place you give.`,
          "- Message: a comm call from the relic's speaker saying message; meant to complete six seconds after it starts, but seen to stay open: check status a minute later and advance it if it is still the open task. Craft: craft count of the relic's item. PvP: count kills.",
          "- Perform: start dancing, playing music or juggling after the task opens, and keep performing in a room with the relic's cell name for its duration. The game matches the cell name alone, so any cantina's main room works for a cantina perform task. Requires a bridge that reports chroniclePerform=1.",
          "The game cannot complete a retrieve relic. Use find=true for an object the player can use.",
          "- Find: a task with find=true and no relic, for something to find at its waypoint. The game cannot complete it: place the thing with prop (chronicle=<this quest's id>, task=<the task's number>) and it completes when the player opens or uses it.",
          "Give planet, x, z and place on every hunt and craft task: without them the player gets no waypoint.",
          "Texts pass the game's text filter. Progress needs the player online. Read the swg-source-chronicles guide first.",
          `${protectedNote} Journalled. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "action"],
          properties: {
            player: PLAYER,
            action: { type: "string", enum: [...CHRONICLE_ACTIONS] },
            title: { type: "string", description: "create: the quest's name, up to 60 characters." },
            text: { type: "string", description: "create: the quest description shown in the journal, up to 500 characters." },
            by: { type: "string", description: `create: the chronicler's name shown in the journal. Default ${settings.agentChatName}.` },
            rewards: {
              type: "array",
              maxItems: CHRONICLE_REWARDS_MAX,
              description: "create: what completing the quest pays, granted by this server when the game reports it complete.",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["kind"],
                properties: {
                  kind: REWARD_KIND,
                  name: { type: "string", description: REWARD_NAME },
                  count: REWARD_COUNT,
                  level: REWARD_LEVEL,
                },
              },
            },
            choose: {
              type: "array",
              minItems: 2,
              maxItems: ASK_CHOICES_MAX,
              description: "create: a reward with a choice: the player picks one of these in a list window when the quest completes, and this server pays it.",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["label", "kind"],
                properties: {
                  label: { type: "string", description: `The line the player picks in the window, up to ${ASK_CHOICE_MAX} characters, no |. Name what it pays in words a player reads, such as "A medical stimpack".` },
                  kind: REWARD_KIND,
                  name: { type: "string", description: REWARD_NAME },
                  count: REWARD_COUNT,
                  level: REWARD_LEVEL,
                },
              },
            },
            then: { type: "object", additionalProperties: true, description: "create: the quest that follows this one: title, text, by, tasks, and its own rewards, choose and then. It starts by itself when this one completes." },
            tasks: {
              type: "array",
              minItems: 1,
              maxItems: CHRONICLE_TASKS_MAX,
              description: "create: the tasks, in the order the player does them.",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["title", "text"],
                properties: {
                  relic: { type: "string", description: "Relic name from catalog kind=relic. Every task needs one, except a find task." },
                  find: { type: "boolean", description: "true: something to find at the waypoint (planet, x, z, place required). No relic. A prop you place with prop completes it." },
                  title: { type: "string", description: "Task name, up to 60 characters." },
                  text: { type: "string", description: "Task description, up to 300 characters." },
                  count: { type: "integer", minimum: 1, maximum: 50, description: "Kill, craft and PvP tasks: how many. Default 1." },
                  message: { type: "string", description: "Message tasks: what the speaker says (up to 500). Kill-with-message tasks: the text shown on a find (up to 200)." },
                  drop: { type: "integer", minimum: 1, maximum: 100, description: "Kill-with-message tasks: percent chance a kill counts. Default 50." },
                  what: { type: "integer", minimum: 0, maximum: 3, description: "Perform relics only. 0 means any performance (default), 1 dance, 2 music, 3 juggling." },
                  planet: { type: "string", enum: [...CHRONICLE_PLANETS], description: `The task's waypoint: planet. Required for ${RELIC_GOTO_ANYWHERE}; give it with x, z and place on any other task to show the player where to go.` },
                  x: { type: "integer", minimum: -8000, maximum: 8000, description: "The waypoint: world x." },
                  z: { type: "integer", minimum: -8000, maximum: 8000, description: "The waypoint: world z." },
                  place: { type: "string", description: "The waypoint's name, up to 40 characters." },
                  target: { type: "string", description: "Kill tasks: a creature name (catalog kind=creature) to count instead of the relic's own." },
                  with_previous: { type: "boolean", description: "true: open together with the task before it; the player does them in either order." },
                },
              },
            },
            chronicle: { type: "string", description: "advance, abandon: the chronicle's object id, from action=status." },
            task: { type: "integer", minimum: 1, maximum: CHRONICLE_TASKS_MAX, description: "advance: the number of the task to complete, counting from 1. It must be open. Default: the first open task." },
            story: { type: "string", description: "create: a story id from story: the quest is logged there." },
            arc: { type: "string", description: "create: the id of a running arc this quest belongs to. Completing it puts the player in the ledger for the arc's current phase, and so does each quest that follows it." },
          },
        },
      },
      (s, p, signal) => s.gm.chronicle(p, signal),
    ),
    tool(
      server,
      {
        name: "prop",
        label: "Place something to find",
        description: [
          "Place an object in the world for one online character to find: a crate, a datapad, wreckage. When they open or use it they are shown your text, the game reports it (a prop event, logged in the story you give), and the quest task it belongs to completes.",
          "- With x and z, the prop uses that exact point on the player's planet. Leave both out to check a point two metres from a character standing outdoors. The same site check as catalog kind=fit refuses player-building bounds, player cities, blocked regions and sites the game master cannot read.",
          `- template is a thing under object/static/ or object/tangible/ (find); the default is a small crate (${PROP_TEMPLATE}). Its own files are read first: only scenery, a container or a sign is placed. A terminal, or anything whose scripts bank, sell, give, build characters, travel, craft or grant, is refused outside the developer's mode, and no approval changes that: it would work for anyone who reaches it.`,
          "- For a quest: write a task with find=true in chronicle, then place the prop with chronicle=<the quest's id> and task=<the find task's number>. Used before that task is the current one, it tells the player \"not yet\".",
          `- Only the character it was placed for can find it. It removes itself once found, or after minutes (default 60, up to ${PROP_MINUTES_MAX}).`,
          `${protectedNote} Journalled; undo removes it. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "name"],
          properties: {
            player: PLAYER,
            name: { type: "string", description: "What the object is called in the world, up to 40 characters: A dusty crate." },
            text: { type: "string", description: "What the finder is told when they open or use it, up to 300 characters." },
            template: { type: "string", description: `An object template under object/static/ or object/tangible/, ending in .iff (catalog kind=prop), that does nothing (scenery, a container, a sign). Default ${PROP_TEMPLATE}.` },
            x: { type: "integer", minimum: -8000, maximum: 8000, description: "World x on the character's planet. With z. Leave both out to place it next to the character." },
            z: { type: "integer", minimum: -8000, maximum: 8000, description: "World z on the character's planet." },
            chronicle: { type: "string", description: "The object id of the quest (chronicle) whose find task this completes." },
            task: { type: "integer", minimum: 1, maximum: CHRONICLE_TASKS_MAX, description: "With chronicle: the number of the find task, counting from 1." },
            minutes: { type: "integer", minimum: 1, maximum: PROP_MINUTES_MAX, description: "How long it waits to be found. Default 60." },
            story: { type: "string", description: "A story id: the placing and the find are logged in it." },
          },
        },
      },
      (s, p, signal) => s.gm.prop(p, signal),
    ),
    tool(
      server,
      {
        name: "qatool",
        label: "QA tool as staff",
        description: [
          "Run a /qatool subcommand as a staff character, as if they typed it (e.g. `heal`, `frog`, `spawnitem <name>`). The QA tool's own permission checks apply, and subcommands that open a window open it on that character's screen.",
          settings.staffCharacters.length
            ? `Only as: ${settings.staffCharacters.join(", ")} (config staffCharacters).`
            : "Off: config staffCharacters is empty.",
          `Journalled, not undoable. ${BRIDGE_NOTE}`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["player", "command"],
          properties: {
            player: { type: "string", description: "A character in config staffCharacters." },
            command: { type: "string", description: "The subcommand and its arguments, without /qatool." },
          },
        },
      },
      (s, p, signal) => s.gm.qatool(p, signal),
    ),
    tool(
      server,
      {
        name: "eval",
        label: "Run Java on the server",
        description: [
          "The escape hatch: fix any player problem the other tools cannot by writing a small piece of Java game code that is compiled and run on the live server.",
          "`code` is the BODY of `public static String run(obj_id self, dictionary args) throws Exception` in a fresh class `script.gm.eval.e_<id> extends script.base_script` with `import script.*; import script.library.*; import java.util.*;`. It must `return` a String: that text comes back to you. Every base_class function (getSkillListingForPlayer, hasObjVar, getObjVar…, getLocation, getName, isIdValid, …) is callable unqualified, and every script.library class by name (utils, skill, buff, money, static_item, pclib, …). Find the API with find / read under dsrc/sku.0/sys.server/compiled/game/script (base_class.java, library/*.java).",
          "- With `player`: runs on that character's game server with `self` = the player (online only). Without: runs in console context on a random game server with `self` = null; anything that calls getSelf() (messageTo, LOG, sendSystemMessage to self, …) throws EmptyStackException there. Find objects with getPlayerIdFromFirstName(\"name\") (lower case) or getObjIdWithNull(oid).",
          "- `args` (optional): string values, read with args.getString(\"key\"); the same args go to the undo.",
          "- A compile error comes back verbatim with body line numbers and nothing runs: fix and call again. An exception comes back as its type, message and first stack frames. No inner or anonymous classes (each class loads separately); use plain loops.",
          `Modes: read (default is change) = you promise it only reads; calls that change the game (set*/add*/remove*/grant*/revoke*/create*/destroy*/modify*/messageTo/…) are refused, so reads of protected characters are fine. change = needs \`undo\`, another body that reverses it (undo runs it the same way, same player and args). dangerous = process, file, network, threads, reflection or the script loader; destructive = destroyObject/delete*. Both wait for a person's approval (${PARKED}) and take a Data Pump backup first.`,
          `Guards: protected characters (${settings.protectedCharacters.join(", ") || "config protectedCharacters"}) as \`player\` or named in the code: anything but read waits for a person's approval. Code and undo at most ${EVAL_CODE_MAX / 1000} KB each. Journalled (journal), with the code and undo. The last ${settings.evalKeep} eval sources stay in dsrc/…/script/gm/eval/ for reference.`,
          "Never use it to explore game data: read quest, item and other tables from their .tab sources with find / read. A dataTable*() call on a file that is not a datatable stops the whole game server, and code that names such a file is refused. The server must allow eval ([GameServer] gmBridgeEval=true); otherwise the bridge answers that eval is off.",
          `Prefer the typed tools (grant, player, spawn) when they fit. Waits up to ${waitS} s for a player eval's result.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["code"],
          properties: {
            code: { type: "string", description: "Java method body; must return a String. self = the player (or null without player); args = dictionary." },
            player: { type: "string", description: "Run on this character's game server with self = the player (first name, online). Omit for console context (self = null)." },
            mode: { type: "string", enum: [...EVAL_MODES], description: "read, change (default), dangerous, destructive." },
            undo: { type: "string", description: "mode=change (required) and above: a Java method body that reverses the change, run by undo. If it cannot be reversed: return \"cannot undo: <why>\";" },
            args: { type: "object", additionalProperties: { type: "string" }, description: "Optional key → string values for args.getString(key). Keys: lower case, not id/class/player/verb." },
            summary: { type: "string", description: "One line for the journal (default: the first line of code)." },
          },
        },
      },
      (s, p, signal) => s.gm.eval(p, signal),
    ),
    tool(
      server,
      {
        name: "backup",
        label: "Database backup",
        description: [
          `Back up the world: Oracle Data Pump (expdp) of schema ${settings.backupSchema} inside the database container, into the Oracle directory object ${settings.dataPumpDirectory} (a volume the operator set up), as swgnge-<time>-<label>.dmp plus a .log. Consistent at one point in time (flashback_time); the cluster keeps running.`,
          "Refused when the directory object is missing. The cluster saves to Oracle on its own schedule, so the dump has the world as of the last save (status shows when).",
          `Take one before anything wide or destructive, and before restart (which needs one under ${BACKUP_MAX_AGE_MS / 60_000} min old).`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          properties: { label: { type: "string", description: "Short tag for the file name (letters, digits, _ -). Default manual." } },
        },
      },
      (s, p, signal) => s.backup(p.label, signal),
    ),
    tool(
      server,
      {
        name: "restart",
        label: "Stop, start, restart",
        description: [
          "Stop, start, or restart the cluster container. Stop is graceful: Docker sends SIGTERM and allows 300 s; the entrypoint saves the world and shuts down.",
          `start and restart wait up to 10 minutes for "${settings.readyLine}".`,
          `Stopping or restarting a RUNNING cluster is refused unless nobody is online (online) AND backup completed less than ${BACKUP_MAX_AGE_MS / 60_000} minutes ago since this server started. Restarts kick everyone; run online first and say who is on.`,
          `stop and restart also wait for a person's approval: ${PARKED}. A backup existing and nobody being online are conditions, not permission; they are checked again when the approved call runs. start needs no approval.`,
        ].join("\n"),
        parameters: {
          type: "object",
          additionalProperties: false,
          required: ["action"],
          properties: {
            action: { type: "string", enum: ["stop", "start", "restart"] },
          },
        },
      },
      (s, p, signal) => {
        if (p.action === "stop" || p.action === "restart") needsPerson(`${p.action} stops the whole galaxy and disconnects everyone who is online`);
        return s.restart(p.action, signal);
      },
    ),
  ];
}
