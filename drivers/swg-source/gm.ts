// Game-master verbs over the GM bridge: grant, act on
// a player, spawn, undo, journal, tells, the QA tool passthrough.
//
// The server side is script.gm.gm_bridge in the dsrc scripts
// (swg-ops docs/nge-agent-bridge-protocol.md). These functions only shape
// requests, apply the plugin's guards and keep the journal; the driver
// (server.ts) carries the calls.

import { rulesetNow } from "../../packages/core/ruleset-now.js";
import { capsHeld, stockLootRefusal, stockLootRule } from "../../packages/core/ruleset.js";
import type { Ruleset, SwitchId } from "../../packages/core/ruleset.js";
import { testCharactersNow } from "../../packages/core/modes.js";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { noteTellSent } from "../../packages/core/notices.js";
import { createGiftKeeper, worstCase, UNSETTLED_GRANT_PREFIX, type GiftFrom, type Giver, type UnsettledGrant } from "../../packages/core/gifts.js";
import { choiceDueIn, createRewardChoices, type ChronicleChoice, type RewardChoice } from "./reward-choice.js";
import {
  ASK_CHOICE_MAX,
  ASK_CHOICES_MAX,
  formatEvent,
  formatJournalEntry,
  GRANT_ITEM_MAX,
  GRANT_KINDS,
  isNamed,
  ITEM_GRANTS,
  ITEM_NAME,
  BADGE_ACTIONS,
  BROADCAST_MAX,
  BROADCAST_SCOPES,
  COLLECTION_ACTIONS,
  FACTION_ACTIONS,
  FACTION_STATUS,
  FACTIONS,
  OBJVAR_ACTIONS,
  OBJVAR_NAME,
  OBJVAR_TYPES,
  OBJVAR_VALUE_MAX,
  PLAYER_ACTIONS,
  QUEST_ACTIONS,
  SLOT_NAME,
  QUEST_MATCH,
  QUEST_NAME,
  QUEST_SIGNAL,
  QUEST_READS,
  type QuestAction,
  playerArg,
  SCENE,
  SCENE_ID,
  SCENE_ACTORS_MAX,
  STORY_ACTIONS,
  CHRONICLE_ACTIONS,
  CHRONICLE_CHAIN_MAX,
  CHRONICLE_REWARD_KINDS,
  CHRONICLE_REWARDS_MAX,
  CHRONICLE_TOGETHER_MAX,
  FIND_TARGET,
  PROP_MINUTES_MAX,
  PROP_TEMPLATE,
  PROP_TEMPLATE_PATTERN,
  RELIC_FIND,
  ARC_ACTIONS,
  NEWS_ACTIONS,
  encodeQuery,
  QUERY_MAX_BYTES,
  CATALOG_KINDS,
  WORLD_ACTIONS,
  WORLD_ID,
  SCENE_LIFE_MAX_MS,
  ARC_NOTE_MAX,
  CHRONICLE_PLANETS,
  CHRONICLE_TASKS_MAX,
  RELIC_GOTO_ANYWHERE,
  RELIC_NAME,
  TOUGHNESS,
  ACTOR_ACTIONS,
  ACTOR_NEEDS_TARGET,
  ACTOR_TEXT_MAX,
  REACT_WHEN,
  REACT_THEN,
  REQUEST_ID,
  NARRATE_HOW,
  NARRATE_MAX,
  TIMER_PAGE,
  TIMER_SECONDS_MAX,
  GCW_CATEGORY,
  OBJECT_ID,
  SKILL_PREFIX,
  SPAWN_MAX,
  SPAWN_RADIUS_MAX,
  splitTell,
  forGameChat,
  whereLines,
  undoTarget,
  UNDOABLE_GRANTS,
  type AgentEvent,
  type BridgeMethod,
  type BridgeReply,
  type GrantKind,
  type JournalEntry,
} from "./bridge.js";
import {
  checkEvalCode,
  compileErrors,
  EVAL_CODE_MAX,
  EVAL_PACKAGE_DIR,
  evalArgs,
  evalClassName,
  evalSource,
  JAVAC_SH,
  mapLines,
  namedProtected,
  parseEvalMode,
  PRUNE_SH,
  unescapeReply,
  WRITE_SH,
  type EvalMode,
} from "./eval.js";
import { NotSent, Refusal } from "./parse.js";
import { asCaller, asService, callerNow, isService, NeedsApproval, needsApproval, needsAPerson, needsPerson, ownRequest, type Approvals, type Caller } from "../../packages/core/approvals.js";
import { DEVELOPER_NAME, OPERATOR_ROLE, ruleNamed, type CallFacts } from "../../packages/core/roles.js";
import { arcBudgetLine, arcCost, arcLootNames, creditValue, dayStart, fmt, left, LEVEL_MAX, lootNames, lootRewardText, mostValuable, payoutAt, rewardFieldProblem, rewardGifts, rewardTable, totalValue, type Budgets, type GiftItem, type LootWorth } from "../../packages/core/budget.js";
import type { GameEvent, Gift, StoryStart } from "../../packages/core/store.js";
import { createStoryRunner, questTasks, REHEARSAL_MOVES, REHEARSED, SCENE_TARGET, stagesFight, stepCompletes, type Placed } from "./storyrun.js";
import { ASK_ID, WAYPOINT_ACTIONS } from "./bridge.js";
import { answers, asksOk, BRIDGE_ANSWERS_SINCE, type BridgeInfo, bridgeName, hasVerb, interestCap, missingAnswer, missingVerb, requiredSentence, speaksRequired } from "./hello.js";
import { closeSentence, readClose, readTimer, timerSentence, type CloseAnswer, type TimerAnswer } from "./countdown.js";
import { createPhaseBar } from "./phasebar.js";
import { readWarScore, warScoreText } from "./warscore.js";
import { closedAsk, HANDBACK_CLEANING, saysNoLeaseWindow, Sessions, windowGone } from "./windows.js";
import { bridgeWarReader, createWarFacts, warUntilProblems } from "./warfacts.js";
import { createVerbs } from "./verbs.js";
import { LEASE_LAPSED, LEASE_OFF_KEY, leaseConfirmed, leaseOffValue, leaseRefused, type GiveBack, type LeaseView, type OffReport } from "./lease.js";
import { createBridgeTen, EFFECT_TABLE, parseHandbackClean } from "./bridge10.js";
import { createInterests } from "./interests.js";
import { deskOf } from "./tickets.js";
import { reasonAskerOf } from "./ticketask.js";
import { reasonQuestion, reportOf } from "../../packages/core/report.js";
import { createVoice, unsaidWhy, type AskVoice } from "./voice.js";
import { createLookup } from "./lookup.js";
import { createLoot, LOOT_COUNT_MAX, LOOT_NAME, LOOT_TABLES, lootCountMax, lootDelivery } from "./loot.js";
import { createEarned, earnedKey, oweIn, owedFrom, paidWords, type Approved, type Attempt, type Delivery, type Earned, type Made, type Outcome, type Ticket } from "./earned.js";
import { createNames, guardNames } from "./names.js";
import { distinct, phaseRefs, rewardRefs, worldRefs, type NameRef } from "../../packages/core/names.js";
import { distinctLocated, located, phaseAt, planNameAt, planPayersAt, planStepsAt, textsOf, type Located, type PartPath, type PlanNameKind } from "../../packages/core/located.js";
import { categoryLabel, hasMap, MAP_EVAL_BODY, MAP_PAGE, MAP_STALE_MS, parseMapPage, placeLine, searchMaps, type MapPlace, type PlanetMap } from "../../packages/core/places.js";
import { BESIDE_RINGS, COMPASS_STEPS, decidePlace, direction, draftProblem, judgePlace, parsePlaceReply, PLACE_BATCH, PLACE_EVAL_BODY, PLACE_SHARED_MARGIN_MS, PLACE_SHARED_ROUNDS, PLACE_SIGHT_SHARED_MS, placeSentence, pointsArg, sharedToAskAgain, unchecked, type PlaceDecision, type PlaceVerdict } from "../../packages/core/placecheck.js";
import { castAppearance, castEntryProblem, castTitles, storyCastProblems } from "../../packages/core/cast.js";
import { everyQuest, pickOptions, planLootNames, planOutline, planRefs, planRewardLocated, stepOfTask, unlevelledRewardProblems, type Plan, type PlanQuest } from "../../packages/core/plan.js";
import { advanceArc, audienceOf, checkPhases, stockLootRows, outcomeLabel, outcomesOf, phasePlaces, phasesOf, standing, tickArcs, type ArcPhase, type GameFacts } from "../../packages/core/arc.js";
import { pausedKey, pauseValue } from "../../packages/core/autonomy.js";
import { scheduleProblemsIn, scheduleRefusal, wouldRun } from "../../packages/core/schedule.js";
import { bars as roadmapBars, comingLines, roadmapLines, roadmapWindow, ROADMAP_DAYS } from "../../packages/core/roadmap.js";
import { draftWarnings, roadmapArcs } from "../../packages/core/roadmap-read.js";
import { appliesWords, arcOutside, fitsWho, groundOf, inForceHead, inScope, labelled, namesWho, notFor, whereLabel, whoWords, type Who } from "../../packages/core/scope.js";
import { whoInInspect, whoInSituation } from "./who.js";
import { scopeProblemsIn } from "../../packages/core/scope-store.js";
import { arcsNaming, phaseStories, storiesGone, storyFinished, storyProblemsIn } from "../../packages/core/arc-stories.js";
import { armArc, armProblem, clockArcs, disarmArc, heldValue, roadmapState, SCHEDULE_HELD_KEY, scheduleSettings, startArc, startProblem, type ScheduleMove } from "../../packages/core/arc-clock.js";
import type { ArcMove } from "../../packages/core/arc.js";
import { MODES } from "./roles.js";
import {
  arcPlanet,
  checkDays,
  checkHeadline,
  checkPlanet,
  edition,
  EDITION_SIZE,
  editionText,
  editionTitle,
  expiresFrom,
  headlineFrom,
  NEWS_ID,
  newsFrom,
  newsId,
  newsNames,
  newsPeople,
  newsModelSince,
  newsPlanets,
  NewsProblem,
  passedHalf,
  postNews,
  professionWord,
  rewriteNews,
  toRewrite,
  type NewsFact,
  type NewsOptions,
  type WriteNews,
} from "../../packages/core/news.js";
import type { Headline } from "../../packages/core/store.js";
import { canonPlaceLines } from "../../packages/core/spots.js";
import { ANSWERS_ID, checkWorldSpec, scriptsFor, townNear, WorldProblem, worldId, worldIdFor, worldText, type WorldSpec, MAP_LOOK_KEY, mapSeen, type MapLook } from "../../packages/core/world.js";
import type { WorldChange } from "../../packages/core/store.js";
import { createGround, type LiveType } from "./ground.js";
import { createHolidays } from "./holidays.js";
import { createTemplateReader } from "./templates.js";
import { createFit } from "./fit.js";
import { deliveryLine, deliveryOf, factoryOf, fitLines, fitRefusal, type FitUse } from "../../packages/core/fit.js";
import { checkHoliday, HOLIDAYS } from "../../packages/core/holidays.js";
import { sentence as conditionText } from "../../packages/core/conditions.js";
import type { TypeView } from "../../packages/core/resources.js";
import { fillPattern, filledFrom, fits, patternOf, patternText, usesPlace } from "../../packages/core/pattern.js";
import { cannotReadNow, createZones, isWaiting, notPlacedYet, parseOff, placedIn, sameGame, switchedOff, waitingFor, zoneLines, ZONES_OFF_KEY, type ZoneRow, type ZoneView, type ZoneWait } from "../../packages/core/zones.js";
import { createQuestItems } from "./quest-items.js";
import { chronicleXp, groundXp, readChronicleXpTables, UNREAD_XP_RATES, XP_RATE_BODY, xpRates, type Relic } from "./quest-xp.js";
import { nearbyPlayers, REHEARSAL_RANGE } from "./rehearsal.js";
import { parseStaffFlags } from "../../packages/core/tells.js";
import { RULESET_WORDS } from "../../packages/core/ruleset.js";
import { checkAttendance, rewardVerdict, rewardWords } from "../../packages/core/attendance.js";
import { createEvents } from "./events.js";
import { auditLines, createAudit } from "./audit.js";
import { LOG_FILES_SH, parseLogFiles } from "../../packages/core/game-log.js";
import { checkContent, CONTENT_KIND_HELP, configSettingTold, ContentProblem, datesLabel, formatContentFull, formatContentLine } from "../../packages/core/content.js";
import { inForce, toldAs, whenOf, windowNow } from "../../packages/core/when.js";
import { endOver, type LoreMove } from "../../packages/core/when-clock.js";
import { clockThemes, themesNow, themeTold, toldDates, type ThemeMove } from "../../packages/core/themes.js";
import { strayFields } from "../../packages/core/kind-fields.js";
import { createOffers } from "./offers.js";
import { combatXpBound, creatureGifts, paidMismatch, paidNote, parseLairPlaced, parseWorldNpc, payoutArgs, payoutWords, placedCount, splitPaid, STOCK_LOOT_UNKNOWN, stockGifts, stockLootPlacementWords, stockWords, xpForPlaced, type Payout } from "./payout.js";
import { OFFERS_SWITCH_KEY } from "../../packages/core/offers.js";
import { CANON_STATES, CONTENT_ID, CONTENT_KINDS, type Content, type ContentKind } from "../../packages/core/store.js";
import { sharedStore, STORY_BRIEF_MAX, STORY_ID, STORY_NOTE_MAX, STORY_OPEN_MAX, STORY_RESULTS, STORY_START_DAYS, storyStartCutoff, storyId, type Store } from "../../packages/core/store.js";
import { READ_MAX, readAnswer, readLine, type ObjectRead } from "./world-read.js";

/** Entries kept in memory; the oldest go first. */
export const JOURNAL_MAX = 500;
/** The name a gift of the game's own quest experience for a completed chronicle is recorded under (#543). */
export const GAME_QUEST_XP = "quest experience (the game's own)";
/** Where the promises of the quests that follow a chronicle are kept until the next one is written (#543). */
const THEN_REF = (oid: string) => `chronicle:${oid}:then`;
/** A completed chronicle whose next quest is not written yet (#392): the clock's index of them. */
const CHAIN_ROW = (oid: string) => `chain:${oid}`;
/** How long a completed chronicle's next quest is left to the handler that completed it before the clock starts it. */
const CHAIN_DUE_MS = 60_000;
/** How long a next quest may be `starting` before the clock says its start is not known. */
const CHAIN_STALE_MS = 5 * 60_000;
/**
 * Whom an actor a scene placed was placed for, and the story it serves (#543): kept for the actor's lifetime in the game's
 * run it was placed in (`ActorRow`), and removed when it is defeated, expires or is taken out.
 */
const ACTOR_KEY = (oid: string) => `actor:${oid}`;
/** An actor's row: whom it was placed for, its scene and story, the game's run it was placed in, and until when it stands. */
interface ActorRow {
  player: string;
  scene: string;
  story?: string;
  /** The mark of the game's run it was placed in: an object id is reused after the game restarts. Unset: the game could not say. */
  boot?: string;
  /** When the scene's minutes are over and the game takes it out. */
  until: string;
}
/** javac in the cluster container; a cold JVM plus the script classpath takes a while. */
export const COMPILE_TIMEOUT_MS = 180_000;
/** Most characters of an eval's result shown to the agent. */
export const EVAL_RESULT_MAX = 6000;

export interface GmSettings {
  protectedCharacters: readonly string[];
  staffCharacters: readonly string[];
  agentChatName: string;
  setting: string;
  /** Item grants above this count wait for a person's approval. */
  bulkCount: number;
  /** Credit grants above this amount wait for a person's approval. */
  creditsCap: number;
  /** The budgets, in credits' worth: one character in a day, one arc in all, one agent in a day. */
  budgetCharacterDay: number;
  budgetArc: number;
  budgetAgentDay: number;
  resultWaitMs: number;
  /** eval sources (and classes) kept in the container. */
  evalKeep: number;
  /** Where the journal is kept between restarts (JSON lines). Unset: in memory only. */
  journalFile?: string;
  storyFile?: string;
  databaseUrl?: string;
  /** The ruleset of the configuration, and the test list of the settings file (packages/core/ruleset.ts, modes.ts). */
  ruleset?: Ruleset;
  rules?: Partial<Record<SwitchId, string>>;
  testCharacters?: readonly string[];
  /** Whether the news names characters, until the News page's switch says otherwise. Unset: named. */
  newsNames?: boolean;
}

export interface ExecOutcome {
  code: number;
  stdout: string;
  stderr: string;
}

export interface GmDeps {
  settings: GmSettings;
  iso: () => string;
  /** A fresh request id (the bridge's id rule). */
  newId: () => string;
  /** One bridge call: the request id and the parsed one-line reply (OK or ERROR). `params.id` sets the id. */
  bridge: (method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => Promise<BridgeReply>;
  /** The same, on the game server that runs this planet; throws when none does. Needed for world changes. */
  bridgeAt?: (scene: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => Promise<BridgeReply>;
  /** Which start of the game this is, once the bridge answers; undefined while the game is not up. */
  gameBoot?: (signal?: AbortSignal) => Promise<string | undefined>;
  /** How many characters are online now; undefined when it cannot be said. For an arc's players and hold rules. */
  onlineCount?: (signal?: AbortSignal) => Promise<number | undefined>;
  /** A path under the game's main folder, as the cluster container sees it. Needed to check names against the game's tables. */
  mainPath?: (relative: string) => string;
  /** The planets that have a game server now. */
  scenes?: (signal?: AbortSignal) => Promise<string[]>;
  /** The processes of the zones that run now, each with the number the game gave it: how a zone's own restart is told. */
  zoneRows?: (signal?: AbortSignal) => Promise<ZoneRow[]>;
  /** One bridge call to one game server process (`game <pid>`): handback mode is each game server's own (bridge 10). */
  bridgeOn?: (pid: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => Promise<BridgeReply>;
  /** Waiting, so a test need not. */
  sleep?: (ms: number) => Promise<void>;
  /** An exec in the cluster container (argv, never a shell string with agent text); throws on a non-zero exit unless allowFail. */
  exec: (cmd: string[], opts: { input?: string; allowFail?: boolean; timeoutMs?: number }, signal?: AbortSignal) => Promise<ExecOutcome>;
  /** A Data Pump backup: whether it completed, and its summary. */
  backup: (label: string, signal?: AbortSignal) => Promise<{ ok: boolean; text: string }>;
  /** Absolute script folders in the cluster container: sources (dsrc) and compiled classes (data). */
  scriptDirs: { src: string; data: string };
  /** Wait for the `result` event with this id; undefined when none arrives in time. */
  waitResult: (id: string, timeoutMs: number, signal?: AbortSignal) => Promise<AgentEvent | undefined>;
  /**
   * The lease recovered after a gated verb was refused for want of it (bridge 10, lease.ts `recover`): the process that
   * refused (`pid`), or for a player verb each process that holds none. True when it holds now, so the verb is sent once
   * more. Unset: no lease is kept (a test's game with no lease).
   */
  recoverLease?: (signal?: AbortSignal, pid?: string) => Promise<boolean>;
  /** The lease's switch and view (lease.ts). Unset: no lease is kept. */
  lease?: {
    view: () => Promise<LeaseView>;
    /** Off now: switched off, the service stopping, or the switch unreadable (fail closed). */
    isOff: () => Promise<boolean>;
    /** The latch, then the off to every process (each after its renewal in flight) by the deadline. */
    switchOff: (signal?: AbortSignal, deadline?: number) => Promise<OffReport>;
    /** The latch lifted, and every process leased at once. */
    switchOn: (signal?: AbortSignal) => Promise<string[]>;
    /** A game server process in handback mode, or no longer (#566): no renewal is sent to one that is. */
    setHandback?: (pid: string, on: boolean) => void;
    /** The lease token windows are opened under now, of a game server process or of the galaxy (lease.ts `epoch`, windows.ts). */
    epoch?: (pid?: string) => string;
    /** Before a window opens: the lease token, once every game server the game lists now holds the lease (renewed first); throws one sentence otherwise (lease.ts `forWindows`). */
    forWindows?: (signal?: AbortSignal, pid?: string) => Promise<string>;
    /** The game server process that runs a planet, as last listed (lease.ts `processOf`). */
    processOf?: (scene: string) => string | undefined;
  };
  /** Look the `result` event with this id up in the whole events file (late results). */
  findResult: (id: string, signal?: AbortSignal) => Promise<AgentEvent | undefined>;
  /** Why an actor is known to be gone (defeated, expired, left_scene); undefined when it is not known to be. */
  actorGone?: (oid: string) => string | undefined;
  /** Asks a model for the line a character says back to a player. Unset: no character answers by itself. */
  voice?: AskVoice;
  /** Asks a model to write a rule-made headline again in a bulletin's voice (the Studio's job "Writing the news"). Unset: the News page's switch has nothing to turn on. */
  writeNews?: WriteNews;
  /** The time, for what is counted by the hour. */
  now?: () => number;
  /** Read what the game has reported since the last look (the event intake's one reader). */
  pump?: (signal?: AbortSignal) => Promise<void>;
  /** What the resource report says about a planet, for the situation report (resources.ts); none when there is no report. */
  resourceLines?: (planet: string) => Promise<string[]>;
  /** What a character that answers by itself is told of the resource report on its planet, with what a player asked about (resources.ts); none when there is no report. */
  resourceVoice?: (planet: string, asked: string) => Promise<string[]>;
  /** What the resource report's newest reading says of a type (resources.ts): `null` when it has a reading without it, undefined when there is none. */
  liveType?: (name: string) => Promise<LiveType>;
  /** Why the game's database cannot be asked (a setting is missing); undefined when it can. Unset: it cannot. */
  dbUnset?: () => string | undefined;
  /** One sqlplus run in the database container with this script on stdin: the service's own constant queries. */
  sqlplus?: (script: string, signal?: AbortSignal) => Promise<{ code: number; out: string }>;
  /** The facts a phase's `until` is checked against: the resource report's newest reading (resources.ts). Undefined: unknown. */
  resourceFacts?: () => Promise<GameFacts | undefined>;
  /** The live types of the resource report's newest reading, with what is rare (resources.ts): what an arc pattern is matched against. */
  resourceViews?: () => Promise<TypeView[]>;
  /** The war score categories of the game's table (the region picker's list): what a war `until` is checked against (#499). Undefined: it cannot be read. */
  warRegionNames?: () => Promise<string[] | undefined>;
  /** The names of the characters online now, lower case; undefined when it cannot be said. One read for everyone (the countdown bar, #396). */
  onlineNames?: (signal?: AbortSignal) => Promise<string[] | undefined>;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function wholeIn(v: unknown, what: string, min: number, max: number, fallback?: number): number {
  if (v === undefined || v === null) {
    if (fallback === undefined) throw new Refusal(`${what} is required`);
    return fallback;
  }
  const n = num(v);
  if (n === undefined || !Number.isInteger(n) || n < min || n > max) throw new Refusal(`${what} must be a whole number from ${min} to ${max}`);
  return n;
}

function coord(v: unknown, what: string, fallback?: number): number {
  if (v === undefined || v === null) {
    if (fallback === undefined) throw new Refusal(`warp needs ${what}`);
    return fallback;
  }
  const n = num(v);
  if (n === undefined || Math.abs(n) > 16_384) throw new Refusal(`${what} must be a number within ±16384`);
  return Math.round(n * 100) / 100;
}

/** `value` as one of `allowed`, or a refusal naming them. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) throw new Refusal(`${what} must be one of ${allowed.join(", ")}`);
  return value as T;
}

/** One line of 1 to max characters. */
function oneLine(value: unknown, what: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max || /[\r\n]/.test(value)) {
    throw new Refusal(`${what}: one line of 1 to ${max} characters`);
  }
  return value.trim();
}

/** Text of 1 to max characters; line breaks become spaces. */
function block(value: unknown, what: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw new Refusal(`${what}: 1 to ${max} characters`);
  return value.trim().replace(/\s*[\r\n]+\s*/g, " ");
}

function nameArg(value: unknown, pattern: RegExp, what: string): string {
  if (typeof value !== "string" || !pattern.test(value.trim())) throw new Refusal(what);
  return value.trim();
}

interface ChronicleReward {
  kind: string;
  name?: string;
  count?: number;
  /** loot (#392): the level its table is rolled at; left out, the character's level when it is paid. */
  level?: number;
}

/** A chronicle as it is written: what the game is given, and what this server does when it completes. */
interface ChronicleSpec {
  title: string;
  text: string;
  by: string;
  tasks: Array<Record<string, string | number | undefined>>;
  rewards: ChronicleReward[];
  /** And one of these, which the player picks in the game's list window when the quest completes (#402). */
  choose?: ChronicleChoice[];
  then?: ChronicleSpec;
}

/** What is kept about a started chronicle, under the key chronicle:<object id>. */
interface ChronicleRecord {
  player: string;
  story?: string;
  spec: Pick<ChronicleSpec, "title" | "rewards" | "choose" | "then">;
  /** Its reward with a choice, once promised: where it stands (reward-choice.ts). */
  choice?: RewardChoice;
  /** The arc it was written for: completing it puts the player in that arc's ledger. */
  arc?: string;
  /**
   * The arc whose budget it counts against when it does not count for it (#500: a quest of a story an arc's character
   * offered): what it promises and pays carries the arc, and finishing it puts nobody in the ledger by itself.
   */
  paysFor?: string;
  /** Who wrote it: what it pays, and what the quests after it pay, is counted against that agent. */
  asker?: Giver;
  ended?: "complete" | "abandoned";
  /**
   * The quest after it (#392), once it completed: `due` is written in the same store step as the completion, `starting`
   * by the one process that writes it, then `started` or `failed`. A `due` one is started by the sweep after a stop.
   */
  next?: { stage: "due" | "starting" | "started" | "failed"; since: string; by?: string; text?: string };
}

/**
 * What was reserved for a quest before the service writes it (#392): the promises of the quest it follows (their ref),
 * or the story run's reservation (its story). Its own promises take that reservation's place in one store step.
 */
interface Reserved {
  then?: string;
  story?: string;
}


/** Stock perform relics with a missing waypoint or a suspect building id in collection.tab. */
const PERFORM_NEEDS_WAYPOINT = new Set([
  "relic_perform_darklighter_estate",
  "relic_perform_kaadara_cantina",
  "relic_perform_keren_cantina",
  "relic_perform_moenia_cantina",
  "relic_perform_theed_cantina",
  "relic_perform_wayfar_cantina",
]);

/** The options of a reward with a choice as the budgets read them. */
const chooseGifts = (choose: readonly ChronicleChoice[] | undefined, worth?: LootWorth) => choose?.map((c) => ({ label: c.label, gifts: rewardGifts([c], worth) }));

const rewardText = (r: ChronicleReward) => (r.kind === "credits" ? `${r.count} credits` : r.kind === "xp" ? `${r.count} ${r.name} xp` : r.kind === "loot" ? lootRewardText(r) : `${r.kind === "buff" ? "buff " : ""}${r.name}${r.count && r.count > 1 ? ` x${r.count}` : ""}`);

/** A reward as `grant` takes it: a loot reward's level goes with it (#392). */
const grantOf = (player: string, r: ChronicleReward): Record<string, unknown> => ({ player, kind: r.kind, name: r.name, count: r.count, ...(r.kind === "loot" && r.level !== undefined ? { level: r.level } : {}) });

/**
 * The running phase of an approved arc that places a change like this one by hand: a character or
 * an object, on a planet where the phase places one of that kind. Undefined when none does.
 */
async function phaseThatPlaces(store: Store, spec: WorldSpec): Promise<{ arc: string; n: number; title: string } | undefined> {
  if (spec.kind === "gcw") return undefined;
  for (const run of await store.listArcRuns(["running"])) {
    const arc = await store.getContent(run.arc);
    if (!arc || arc.kind !== "arc" || (arc.state !== "approved" && arc.state !== "active")) continue;
    const phase = phasesOf(arc)[run.phase];
    if (phase && phasePlaces(phase, spec)) return { arc: arc.title, n: run.phase + 1, title: phase.title };
  }
  return undefined;
}

/** How long after placing a lair it is checked: one in a mission city or on a battlefield is gone by then. */
export const LAIR_SETTLE_MS = 5000;
/**
 * How long a graceful stop takes at most, from the signal: the send already under way, then the
 * clears, share this one deadline. A game that does not answer does not hold the stop: the process
 * exits when it is reached.
 */
export const NEWS_CLEAR_WAIT_MS = 3000;
/**
 * A planet's edition is sent again after this long even when it did not change: a planet's game
 * server can restart alone, and bridge 9 shows an edition only until its ttl runs out.
 */
export const NEWS_RESEND_MS = 5 * 60 * 1000;
/**
 * How long the game shows an edition after a send (bridge 9's `ttl`, seconds): three resends. The
 * clock looks every minute, so a resend lands within a minute of being due, and two sends that fail
 * in a row (a zone busy, a console that does not answer) still leave the edition up. A service that
 * stops sending, by a crash or a kill, leaves the game's own headline behind within this.
 */
export const NEWS_TTL_S = 900;

/** Why this game's NewsNet terminals are not sent the news (bridge 9: an edition that ends by itself), or undefined when they are. */
export const noNewsTerminals = (bridge: BridgeInfo): string | undefined => (!hasVerb(bridge, "news") ? missingVerb("news", bridge) : !answers(bridge, "newsEnds") ? missingAnswer("this", "newsEnds", bridge) : undefined);

/** A wait that ended at its deadline. */
const LATE = Symbol("late");
/** The promise's value, or LATE when the deadline comes first. The promise goes on; only the wait ends. */
function inTime<T>(p: Promise<T>, deadline: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => resolve(LATE), Math.max(0, deadline - Date.now()));
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** How a change says its lair is gone in this run of its zone: it is not placed again before the next restart. */
export const LAIR_GONE = "gone in this run";

/** What is sent whatever the game's bridge: who it is (hello), whether it answers (ping), whether a player is there (whois). */
const SENT_TO_ANY_BRIDGE: ReadonlySet<BridgeMethod> = new Set<BridgeMethod>(["hello", "ping", "whois"]);
/** How long a judgement of the game's bridge is kept before a send asks again (the bridge changes only with a restart). */
const BRIDGE_JUDGED_MS = 10_000;
/** A notice step is set again this soon after the last try when a game server holds the lease again. */
const NOTICE_RETRY_SOON_MS = 10_000;

export function createGm(given: GmDeps) {
  /**
   * This service speaks GM bridge 10 and no older one (docs/design/gm-bridge-protocol.md, section 6): on a game whose
   * bridge is older every send but hello, ping and whois is refused with one sentence before it goes out. The bridge
   * check, status and the pages still say what the game runs and what to install.
   */
  let judged: { at: number; refusal?: string } | undefined;
  const speaks = async (method: BridgeMethod, signal?: AbortSignal): Promise<void> => {
    if (SENT_TO_ANY_BRIDGE.has(method)) return;
    const now = given.now?.() ?? Date.parse(given.iso());
    if (!judged || now - judged.at > BRIDGE_JUDGED_MS) {
      const info = await verbs.bridgeInfo(signal).catch(() => undefined);
      // a game that is not up is not judged: the call says so itself
      judged = info ? { at: now, ...(speaksRequired(info) ? {} : { refusal: `${requiredSentence(info)}. Nothing was sent` }) } : undefined;
    }
    // refused before anything went to the game (#392)
    if (judged?.refusal) throw new NotSent(judged.refusal, 4);
  };
  const d: GmDeps = {
    ...given,
    bridge: async (method, params, signal) => {
      await speaks(method, signal);
      return given.bridge(method, params, signal);
    },
    ...(given.bridgeAt
      ? {
          bridgeAt: async (scene: string, method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal) => {
            await speaks(method, signal);
            return (given.bridgeAt as NonNullable<GmDeps["bridgeAt"]>)(scene, method, params, signal);
          },
        }
      : {}),
  };
  const s = d.settings;
  /** Payouts are paid one run at a time: a login and the clock can ask at the same moment. */
  let paying: Promise<number> = Promise.resolve(0);
  /** The world is brought in line with the store one run at a time. */
  let syncing: Promise<string[]> = Promise.resolve([]);
  /** The news is sent to the game one run at a time. */
  let newsSyncing: Promise<string[]> = Promise.resolve([]);
  /** What each planet's game server was last sent, and in which start of the game: the game keeps an edition in memory only. */
  const newsSent = new Map<string, { boot: string; text: string; stamp?: string; at: number }>();
  /** The start of the game whose bridge was found to have no `news` verb (hello.ts): said once for each start, and the verb is not called. */
  let noNewsSaid: string | undefined;
  /** How often each rule-made headline was given to a model to write again, in this run of the service. */
  const rewriteTries = new Map<string, number>();
  let rewriting: Promise<string[]> = Promise.resolve([]);
  /** A graceful stop is under way: a later send must not put an edition back. */
  let newsStopping = false;
  /** Aborted by a graceful stop: a send under way gives up, so the clears have the time that is left. */
  const newsHalt = new AbortController();
  /** A change the game refused is tried again after this long. */
  const WORLD_RETRY_MS = 10 * 60 * 1000;
  const objectsOf = (c: WorldChange): string[] => {
    try {
      const list = JSON.parse(c.objects) as unknown;
      return Array.isArray(list) ? list.filter((o): o is string => typeof o === "string" && /^[1-9][0-9]{0,18}$/.test(o)) : [];
    } catch {
      return [];
    }
  };
  const specOf = (c: WorldChange): WorldSpec | undefined => {
    try {
      return checkWorldSpec(JSON.parse(c.spec), "change");
    } catch {
      return undefined;
    }
  };
  /** Names checked against the game's tables (names.ts): the story check and every tool ask here. */
  const names = createNames({ exec: d.exec, mainPath: d.mainPath, now: d.now });
  /** What an object template does, from the game's own files (templates.ts): the roles refuse a working one. */
  const templateClass = createTemplateReader({ exec: d.exec, mainPath: d.mainPath, now: d.now });
  /** What fits a use and a place, and why (fit.ts, #557): catalog kind=fit, a gift's object, a world object's place. */
  const fit = createFit({
    exec: d.exec,
    mainPath: d.mainPath,
    now: d.now,
    checkPlace: async (planet, x, z, signal) => (await checkPlaces(planet, [{ x, z }], signal))[0] ?? unchecked(x, z, "the game did not answer for this point"),
    cityHalls: async (planet, signal) => {
      const map = (await maps(false, signal, planet)).find((m) => m.planet === planet);
      return map ? { read: map.read, halls: map.places.filter((p) => p.category === "cityhall").map((p) => ({ name: p.name, x: p.x, z: p.z })) } : undefined;
    },
  });
  const loot = createLoot({
    read: async (relative, signal) => {
      if (!d.mainPath) return undefined;
      const result = await d.exec(["cat", "--", d.mainPath(relative)], { allowFail: true }, signal).catch(() => undefined);
      return result?.code === 0 ? result.stdout : undefined;
    },
    staticItemLoot: fit.staticItemLoot,
    refusal: (name, signal) => fit.objectRefusal(name, "give", signal),
  });
  /**
   * What one roll of each of these loot tables can be worth at most (#392): the bound `grant kind=loot` reserves, read by
   * the same check (loot.ts) every time, never kept: what a start, an approval, a reservation or a payout counts is what
   * the grant would count now. A loot reward of a quest, a story or an arc counts at it times its rolls. A table outside
   * the reviewed catalog, or one that cannot be checked now, refuses: nothing is counted at less than the game can pay,
   * and nothing is decided on a guess.
   */
  async function lootWorth(tables: readonly string[], signal?: AbortSignal): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    for (const name of new Set(tables)) {
      const checked = await loot.check(name, signal);
      if (!("bound" in checked)) throw new Refusal(`the loot reward ${name} cannot be paid: ${checked.why} (catalog kind=loot lists the reviewed tables)`);
      out.set(name, checked.bound.worth);
    }
    return out;
  }
  const arcLootWorth = (phases: ReadonlyArray<{ rewards?: ReadonlyArray<{ kind: string; name?: string }> }>, signal?: AbortSignal) => lootWorth(arcLootNames(phases), signal);

  /** One loot reward as the check reads it: its table, rolls and level, the parts that hold it, and its path in words. */
  interface LootRewardAt {
    name: string;
    count: number;
    level?: number;
    at: PartPath[];
    /** Where it is, in words, for a sentence that has no parts (a chronicle's: "quest 2 of the chain: reward 1"). */
    what?: string;
  }

  /**
   * What is wrong with loot rewards as the game is now (#392): the ONE check every place runs before anything is written
   * (a chronicle's rewards, choices and chained quests; a story's quests and branches; an arc's phases), with the same
   * refusals the grant makes. A reviewed table the catalog's check refuses (an item it may roll cannot be given, a table
   * that cannot be read); more rolls than the table's own answer holds (`lootCountMax`: its cap, and what fits at the
   * level it is rolled at, the reward's or the highest a character's can be); a level above the recipient's while the
   * reward caps are held, when the recipient is known (`recipient`); a game bridge that cannot roll. A name outside the
   * reviewed list is the name check's (names.ts). `bridge`: a bridge that cannot be read is a problem too (a chronicle is
   * written now); otherwise it is not judged here, and the payout says so.
   */
  async function lootRewardProblems(rewards: readonly LootRewardAt[], signal?: AbortSignal, o: { bridge?: boolean; recipient?: { player: string; level: number | undefined } } = {}): Promise<Located[]> {
    const problems: Located[] = [];
    const reviewed = rewards.filter((r) => (LOOT_TABLES as readonly string[]).includes(r.name));
    if (!reviewed.length) return problems;
    const said = (r: LootRewardAt, text: string) => (r.what ? `${r.what}: ${text}` : text);
    for (const name of new Set(reviewed.map((r) => r.name))) {
      const at = reviewed.filter((r) => r.name === name);
      const checked = await loot.check(name, signal);
      if (!("bound" in checked)) {
        for (const r of at) problems.push(located(said(r, `the loot reward ${name} cannot be paid: ${checked.why}`), r.at));
        continue;
      }
      for (const r of at) {
        // the longest answer: the level the reward names, or the highest a character's level can be
        const max = lootCountMax(name, r.level ?? LEVEL_MAX, Object.keys(checked.bound.outcomes));
        if (r.count > max) problems.push(located(said(r, `the loot reward ${name} asks for ${r.count} rolls, and at most ${max} rolls of it fit in one answer of the game`), r.at));
      }
    }
    // the level rule of the grant (lootLevelRule): a level above the recipient's, while the reward caps are held
    if (o.recipient?.level !== undefined && (await capsNow())) {
      const own = o.recipient.level;
      for (const r of reviewed) {
        if (r.level !== undefined && r.level > own) problems.push(located(said(r, `the loot reward ${r.name} is rolled at level ${r.level}, above ${o.recipient.player}'s level (${own}): while the reward caps are held, a loot roll is never above the character's own level. Leave level out to roll at theirs`), r.at));
      }
    }
    const info = await verbs.bridgeInfo(signal).catch(() => undefined);
    if (info ? !info.lootGrant || !hasVerb(info, "grant") : o.bridge) {
      const installed = info ? `the game runs ${bridgeName(info)}` : "the installed bridge could not be read";
      problems.push(located(`a loot reward is paid by grant kind=loot, which needs a game bridge that reports lootGrant=1 (${installed})`, reviewed.flatMap((r) => r.at)));
    }
    return problems;
  }

  /** The game's names as rows a form picks from (lookup.ts, #432). */
  const lookup = createLookup({ exec: d.exec, mainPath: d.mainPath, names, now: d.now, loot });
  /**
   * How a world object or a prop is sent by its template's scripts (GM bridge 10 refuses a template with scripts of its
   * own unless the call says scripts=keep, after they ran): "keep", or undefined for a template with none. Refused here,
   * before anything is sent, when the caller may not keep them (scriptsFor).
   */
  const scriptsOf = async (template: string, developer: boolean, signal?: AbortSignal): Promise<"keep" | undefined> => {
    const how = scriptsFor(template, developer, await templateClass(template, signal).catch(() => undefined));
    if (typeof how === "object") throw new Refusal(how.refusal);
    return how === "keep" ? "keep" : undefined;
  };
  /** What a world change's creatures are asked to pay: its `loot` and `xp`, or the bridge's defaults. */
  const payoutOf = (spec: WorldSpec): Payout => ({ loot: spec.loot ?? "none", xp: spec.xp ?? "stock" });
  /** The world tool alone can record that a developer placed this change. Keep that decision across restarts. */
  const developerPlacement = (c: WorldChange): boolean =>
    c.arc === undefined && c.key === c.id && (JSON.parse(c.spec) as { developer?: boolean }).developer === true;

  /** The ruleset's word on creatures that drop their own loot, now, and its label (#566). */
  async function stockLootNow(): Promise<{ rule: ReturnType<typeof stockLootRule>; label: string }> {
    const rules = await rulesetNow(s);
    return { rule: stockLootRule(rules.switches), label: RULESET_WORDS[rules.ruleset].label };
  }

  /**
   * A call that places creatures dropping their own loot into the world (#566): refused where the ruleset gives only what
   * was earned; while it holds caps, held for a person whatever the role's policy (needsAPerson). Returns who stood behind
   * it, kept with the change ("service" for the service's own run), or undefined with the caps off.
   */
  async function stockLootPerson(what: string): Promise<string | undefined> {
    const { rule, label } = await stockLootNow();
    if (rule === "refused") throw new Refusal(stockLootPlacementWords(label));
    if (rule === "free") return undefined;
    needsAPerson(`creatures that drop their own loot come back after every kill, so what they pay has no bound: ${what}`);
    return isService() ? "service" : (callerNow()?.person ?? "service");
  }

  /**
   * An arc whose world changes place creatures that drop their own loot, under a ruleset that refuses them (#566): the
   * sentence naming each row, or undefined. Asked when it is put on the roadmap, when it is started, and when the clock
   * would start it (its approval asks the same on the web, packages/web/api.ts), and its placements are checked again
   * each time (stockLootBlock).
   */
  async function arcStockLootRefusal(title: string, phases: readonly ArcPhase[]): Promise<string | undefined> {
    const rows = stockLootRows(phases);
    if (!rows.length) return undefined;
    const { rule, label } = await stockLootNow();
    if (rule !== "refused") return undefined;
    return `the arc "${title}" places creatures that drop their own loot, and ${stockLootRefusal(label)}: ${rows.join("; ")}. Set loot=none on these rows, or a person changes the ruleset on the Rules page`;
  }

  /**
   * Every placement and put-back of a change whose creatures drop their own loot, under the rules in force THEN (#566): a
   * now-refused change is not placed (as a template that now carries scripts is not), and says why. While the caps are
   * held, a change by hand is placed only if a person stood behind it when it was made (`lootBy`); an arc's change was
   * approved by a person with its arc, and is checked again when the arc is approved, put on the roadmap and started.
   */
  async function stockLootBlock(c: WorldChange, spec: WorldSpec): Promise<void> {
    if (spec.loot !== "stock") return;
    const { rule, label } = await stockLootNow();
    if (rule === "refused") throw new Refusal(`not placed: ${stockLootRefusal(label)}. Take the loot off (loot=none), or a person changes the ruleset on the Rules page`);
    if (rule === "person" && c.arc === undefined && !(JSON.parse(c.spec) as { lootBy?: string }).lootBy) {
      throw new Refusal("not placed: while the ruleset holds caps, creatures that drop their own loot wait for a person, and nobody stood behind this change when it was made. Remove it and place it again (it waits for a person), or with loot=none");
    }
  }

  async function needObjectFit(template: string, use: FitUse, signal?: AbortSignal): Promise<void> {
    const why = await fit.objectRefusal(template, use, signal);
    if (why) throw new Refusal(why);
  }

  async function needSite(planet: string, x: number, z: number, signal?: AbortSignal, verdict?: PlaceVerdict): Promise<void> {
    const step = await fit.siteCheck(planet, x, z, signal, verdict);
    if (step.answer !== "yes") throw new Refusal(fitRefusal(step));
  }

  /** Who made the call, for a rehearsal's log: the person, the player through an agent, the agent's role, or the service. */
  const whoAsks = (): string => {
    const c = callerNow();
    return c?.person ?? (c?.asker ? `${c.asker} through ${c.role}` : c?.role) ?? "the service";
  };

  /**
   * May a rehearsal be placed for this character now (#334)? The ruleset's switch, a character of the test list or of
   * the team (the game's admin flag, read as a tell's sender is), and nobody else within REHEARSAL_RANGE: the game
   * shows a placed character to everyone near it. Throws the sentence a person or an agent is told.
   */
  async function rehearsalAllowed(player: string, signal?: AbortSignal): Promise<void> {
    const rules = await rulesetNow(s);
    if (rules.switches.rehearsals !== "on") throw new Refusal(`rehearsals are off under this server's ruleset (${RULESET_WORDS[rules.ruleset].label}): a draft is not played in game. A person changes it on the Rules page`);
    const tests = await testCharactersNow(s);
    if (!tests.includes(player)) {
      const admin = await readVerb("inspect", { player }, signal).then(
        (t) => parseStaffFlags(t).admin,
        () => undefined,
      );
      if (admin === undefined) throw new Refusal(`whether ${player} is of the team cannot be read now (are they online?): a rehearsal is played for a character of the test list or of the team only`);
      if (!admin) throw new Refusal(`${player} is not on the test list and not of the team: a rehearsal is played for one of them only (the test list is on the Rules page)`);
    }
    const near = nearbyPlayers(await readVerb("situation", { player, range: REHEARSAL_RANGE }, signal).catch(() => ""));
    if (near === undefined) throw new Refusal(`who is near ${player} cannot be read now, so nothing is placed: a rehearsal is placed only with no other player within ${REHEARSAL_RANGE} m`);
    const others = near.filter((n) => n !== player && !tests.includes(n));
    if (others.length) throw new Refusal(`${others.join(", ")} ${others.length === 1 ? "is" : "are"} within ${REHEARSAL_RANGE} m of ${player}: a rehearsal is placed only where no other player sees it. Move away and try again`);
  }

  /** Which items a ground quest gives, asks for, counts or pays, from its own tables (quest-items.ts). */
  const questItems = createQuestItems({ exec: d.exec, mainPath: d.mainPath });

  /**
   * Does a ground quest's task put this item (a static item or an object template) into the
   * inventory, or ask the player to hand it in? That is what makes it a quest item for the support
   * role; a quest's reward is not one. Undefined when the tables cannot be read.
   */
  async function questItem(name: string, signal?: AbortSignal): Promise<boolean | undefined> {
    return questItems.isQuestItem(name, signal);
  }

  /** What is wrong with a story's plan as the game is now: names that do not exist, planets that are not running. */
  async function verifyPlan(plan: Plan): Promise<string[]> {
    return textsOf(await verifyPlanAt(plan));
  }

  /** `verifyPlan`, each problem with the parts of the story it is about (#590): the steps and rewards that hold the name, the place. */
  async function verifyPlanAt(plan: Plan): Promise<Located[]> {
    // a story that says its level pays inside the reward table there (issue #112)
    // (not while the ruleset's reward caps and budgets are off, #426)
    const problems: Located[] = (await capsNow()) ? [...planRewardLocated(plan)] : [];
    const refs = planRefs(plan);
    const stepsAt = planStepsAt(plan);
    const pathOf = new Map(stepsAt.map(({ step, at }) => [step, at] as const));
    const noticed = everyQuest(plan).flatMap((quest) => quest.steps.flatMap((step) => (step.kind === "notice" ? [step] : [])));
    // a scene that names a cast entry: the entry, its creature and its planet (#498), the same reading a world change uses
    const cast = await storyCastProblems(plan, async (id) => (await (await stories()).getContent(id)) ?? undefined);
    problems.push(...cast.located);
    const creatures = [...new Set([...refs.creatures, ...cast.mobiles])];
    const view = await zones.look();
    for (const planet of refs.planets) {
      const at = planNameAt(plan, "planet", planet);
      if (!(CHRONICLE_PLANETS as readonly string[]).includes(planet)) problems.push(located(`"${planet}" is not a planet a quest can send a player to (${CHRONICLE_PLANETS.join(", ")})`, at));
      // Switched off by a person: refused. Not up right now: allowed, because a zone starts when a player first travels there.
      else if (!view.usable(planet)) problems.push(located(`${switchedOff(planet)}: a step there can never be played (planets this server uses: ${CHRONICLE_PLANETS.filter((p) => view.usable(p)).join(", ")})`, at));
    }
    const asked = distinct([
      ...creatures.map((name) => ({ kind: "creature" as const, name })),
      ...rewardRefs(everyQuest(plan).flatMap((quest) => [...quest.rewards, ...(quest.choose ?? [])])),
      ...refs.relics.map((name) => ({ kind: "relic" as const, name, what: "comm relic" })),
      ...refs.templates.map((name) => ({ kind: "template" as const, name })),
      // a notice step waits on a step of one of the game's own quests (#556): the quest must be one of the game's
      ...noticed.flatMap((step) => (step.notice === "task" ? [{ kind: "quest" as const, name: step.quest }] : [])),
    ]);
    // each name asked alone, so its sentence carries the parts that hold it (the answers are kept a few minutes)
    for (const { ref, said } of await Promise.all(asked.map(async (ref) => ({ ref, said: await names.problems([ref]) })))) {
      for (const text of said) problems.push(located(text, planNameAt(plan, ref.kind as PlanNameKind, ref.name, (id) => cast.mobileOf.get(id))));
    }
    // a loot reward (#392): its reviewed table as the catalog checks it, the rolls one answer holds, a bridge that rolls
    problems.push(...(await lootRewardProblems(planPayersAt(plan).flatMap((payer) => [
      ...payer.rewards.flatMap((r, ri) => (r.kind === "loot" && r.name ? [{ name: r.name, count: r.count ?? 1, ...(r.level !== undefined ? { level: r.level } : {}), at: [[...payer.at, "rewards", ri]] }] : [])),
      ...payer.choose.flatMap((r, ri) => (r.kind === "loot" && r.name ? [{ name: r.name, count: r.count ?? 1, ...(r.level !== undefined ? { level: r.level } : {}), at: [[...payer.at, "choose", ri]] }] : [])),
    ]))));
    // the game notices only on bridge 10 (interest); the step would wait for ever on an older bridge
    // (a game that is not up is not judged: the step is refused with a sentence when it opens)
    if (noticed.length) {
      const info = await verbs.bridgeInfo().catch(() => undefined);
      if (info && !hasVerb(info, "interest")) problems.push(located(`the plan has ${noticed.length} notice step(s), and the game's bridge cannot be asked to notice anything (interest): ${requiredSentence(info)}`, noticed.flatMap((step) => (pathOf.has(step) ? [pathOf.get(step) as PartPath] : []))));
    }
    // A scene is played, and a thing to find is put, at the step's own point: a player must be able to stand there.
    const steps = everyQuest(plan).flatMap((quest) => quest.steps.flatMap((step) => (step.kind === "scene" || step.kind === "find" ? [step] : [])));
    for (const planet of new Set(steps.map((step) => step.planet))) {
      if (!canAsk(view, planet)) continue; // not running, or the game is down: checked when the step is set up
      const here = steps.filter((step) => step.planet === planet);
      const verdicts = await checkPlaces(planet, here);
      here.forEach((step, i) => {
        const verdict = verdicts[i];
        const problem = verdict ? draftProblem(`the place of the ${step.kind === "scene" ? "scene" : "thing to find"} "${step.title}" (${step.place})`, planet, verdict) : undefined;
        const at = pathOf.get(step);
        if (problem) problems.push(located(problem, at ? [at] : []));
      });
    }
    // a sentence said twice (two steps at one bad place) is said once, with both steps
    return distinctLocated(problems);
  }

  /** What is wrong with an arc's phases as the game is now: names the game does not have, and the places of its world changes. */
  async function verifyWorld(phases: ReadonlyArray<{ title: string; world?: WorldSpec[]; rewards?: readonly unknown[] }>): Promise<string[]> {
    return textsOf(await verifyWorldAt(phases));
  }

  /** `verifyWorld`, each problem with the phases it is about (#590). */
  async function verifyWorldAt(phases: ReadonlyArray<{ title: string; world?: WorldSpec[]; rewards?: readonly unknown[] }>): Promise<Located[]> {
    const problems: Located[] = [];
    // each name asked alone, so its sentence carries the phases that hold it
    const holds = (ref: NameRef) => phases.flatMap((phase, n) => (phaseRefs([phase]).some((r) => r.kind === ref.kind && r.name === ref.name) ? [phaseAt(n)] : []));
    for (const { ref, said } of await Promise.all(phaseRefs(phases).map(async (ref) => ({ ref, said: await names.problems([ref]) })))) {
      for (const text of said) problems.push(located(text, holds(ref)));
    }
    // a phase's loot reward (#392): its reviewed table as the catalog checks it, the rolls one answer holds, a bridge that rolls
    problems.push(...(await lootRewardProblems(phases.flatMap((phase, n) => (phase.rewards ?? []).flatMap((raw, ri) => {
      const r = raw as { kind?: unknown; name?: unknown; count?: unknown; level?: unknown };
      return r.kind === "loot" && typeof r.name === "string" ? [{ name: r.name, count: typeof r.count === "number" ? r.count : 1, ...(typeof r.level === "number" ? { level: r.level } : {}), at: [[...phaseAt(n), "rewards", ri]] }] : [];
    })))));
    // an arc that puts nothing into the world asks the game nothing
    if (!phases.some((phase) => phase.world?.length)) return problems;
    // a lair needs the game's verb (bridge 5); one that cannot be asked now is checked when it is placed
    const lairs = phases.flatMap((phase, n) => (phase.world ?? []).map((spec, i) => ({ spec, n, i, title: phase.title }))).filter((w) => w.spec.kind === "lair");
    if (lairs.length) {
      try {
        await verbs.need("lair");
      } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        problems.push(located(`a lair needs the game's bridge verb lair: ${e.message}`, [...new Set(lairs.map((w) => w.n))].map(phaseAt)));
      }
    }
    for (const w of lairs) {
      const town = await lairTownProblem(w.spec.planet ?? "", w.spec.x ?? 0, w.spec.z ?? 0);
      if (town) problems.push(located(`world change ${w.i + 1} of phase ${w.n + 1} "${w.title}" (${worldText(w.spec)}): ${town}`, [phaseAt(w.n)]));
    }
    const view = await zones.look();
    for (const [n, phase] of phases.entries()) {
      for (const [i, spec] of (phase.world ?? []).entries()) {
        const zone = zoneOf(spec);
        if (zone && !view.usable(zone)) {
          problems.push(located(`world change ${i + 1} of phase ${n + 1} "${phase.title}" (${worldText(spec)}): ${switchedOff(zone)}`, [phaseAt(n)]));
          continue;
        }
        if (spec.kind === "gcw" || !spec.planet || spec.x === undefined || spec.z === undefined || !canAsk(view, spec.planet)) continue;
        const [verdict] = await checkPlaces(spec.planet, [{ x: spec.x, z: spec.z }]);
        const problem = verdict ? draftProblem(`world change ${i + 1} of phase ${n + 1} "${phase.title}" (${worldText(spec)})`, spec.planet, verdict) : undefined;
        if (problem) problems.push(located(problem, [phaseAt(n)]));
      }
    }
    return problems;
  }

  /** A world call: to the planet's own game server when the change has a place, to any otherwise. */
  const worldCall = (planet: string | undefined, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<BridgeReply> => {
    if (!planet) return d.bridge("world", params, signal);
    if (!d.bridgeAt) throw new Refusal("this server cannot send a call to one planet's game server");
    return d.bridgeAt(planet, "world", params, signal);
  };

  /**
   * world action=gcw_status: who holds a war region, or every region of a planet, read from the game's own score (issue
   * #499; bridge 9). It changes nothing and goes to any game server.
   */
  async function warStatus(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const hasRegion = p.region !== undefined && p.region !== null && p.region !== "";
    const hasPlanet = p.planet !== undefined && p.planet !== null && p.planet !== "";
    if (hasRegion === hasPlanet) throw new Refusal("gcw_status takes region (one war region, such as gcw_region_tatooine_9) or planet (every war region of it), one of the two");
    const params: Record<string, string> = { action: "gcw_status" };
    if (hasRegion) params.region = nameArg(p.region, GCW_CATEGORY, "region: a war score category, such as gcw_region_tatooine_9");
    else params.scene = nameArg(p.planet, /^[a-z0-9_]{1,40}$/, "planet: a planet's name, such as tatooine");
    await verbs.needAnswer("world action=gcw_status", "gcwStatus", signal);
    const reply = await d.bridge("world", params, signal);
    if (!reply.ok) throw new Refusal(`the game refused the war score read: ${reply.text || "no reason given"}`, 4);
    const score = readWarScore(reply.text);
    if (!score) throw new Refusal(`the game answered the war score read in words this server does not know, so nothing is said of who holds it: ${reply.text || "(nothing)"}`, 4);
    return warScoreText(score);
  }

  /**
   * Read back the objects a world change just made, from the planet's own game server (#557; bridge 10's `world
   * action=read`, at most READ_MAX ids a call): whether it holds each, where it stands (outdoors, in a cell, in a
   * container), how far from where it was placed, and the change and lease it carries. Never throws.
   */
  async function worldReadBack(planet: string, oids: readonly string[], want: { change: string; x?: number; z?: number }, signal?: AbortSignal): Promise<string> {
    try {
      const read: ObjectRead[] = [];
      for (let i = 0; i < oids.length; i += READ_MAX) {
        const asked = oids.slice(i, i + READ_MAX);
        const r = await worldCall(planet, { action: "read", oids: asked.join(",") }, signal);
        if (!r.ok) return `read back: not established (${r.text || "the game did not say where the objects are"})`;
        // the planet's own game server, and the ids asked, each once: anything else establishes nothing
        const said = readAnswer(r.text, planet, asked);
        if ("notEstablished" in said) return `read back: not established (${said.notEstablished})`;
        read.push(...said.objects);
      }
      const held = read.filter((o) => o.here);
      const gone = oids.filter((oid) => !held.some((o) => o.oid === oid));
      const parts = [gone.length ? `the game does not hold ${gone.join(", ")}` : "", held.length ? `${gone.length ? "it" : "the game"} holds ${held.map((o) => readLine(o, want)).join("; ")}` : ""];
      return `read back on ${planet}: ${parts.filter(Boolean).join("; ")}`;
    } catch (e) {
      return `read back: not established (${(e instanceof Error ? e.message : String(e)).slice(0, 160)})`;
    }
  }

  /** Put one change into the game, and remember what the game made for it. */
  async function putIn(store: Store, c: WorldChange, spec: WorldSpec, boot: string, signal?: AbortSignal): Promise<string> {
    const now = d.iso();
    /** What the check of the place said, when it moved the change or could not be made. */
    let placeNote = "";
    /** A character that only offers a story: whether it was placed listening (#500). */
    let heeds: boolean | undefined;
    /** The point the place verb was sent, which the read-back compares with where the game says it stands. */
    let placedAt: { x: number; z: number } | undefined;
    try {
      if (spec.kind === "weather") return await weatherIn(store, c, spec, boot, signal);
      if (spec.kind === "lair") return await lairIn(store, c, spec, boot, signal);
      // the stock-loot rule under the rules in force now, at every placement and put-back (#566)
      if (spec.kind === "npc") await stockLootBlock(c, spec);
      let reply: BridgeReply;
      if (spec.kind === "gcw") {
        reply = await worldCall(spec.region ? undefined : spec.planet, { action: "gcw", side: spec.side, points: spec.points, region: spec.region, scene: spec.region ? undefined : spec.planet, x: spec.region ? undefined : spec.x, z: spec.region ? undefined : spec.z }, signal);
      } else {
        if (spec.answers && !voice) throw new Refusal("this server has no model to answer with (SWG_MCP_VOICE_URL is not set): place the character with listens instead, and an agent answers through it");
        let { mobile, name, mood } = spec;
        if (spec.cast) {
          const cast = await store.getContent(spec.cast);
          // a character written for some planets is placed only there (#197, decision 6)
          const problem = castEntryProblem(cast, spec.cast, spec.planet, true);
          if (problem || !cast) throw new Refusal(problem ?? `${spec.cast} is not an approved cast entry of the lore`);
          const face = castAppearance(cast);
          mobile = face.mobile;
          name ??= face.title;
          if (!mood && face.mood) mood = face.mood;
        }
        const developer = developerPlacement(c);
        await names.need(worldRefs({ mobile, template: developer ? spec.template : undefined }), signal);
        // Clear an earlier placement in this run before attempting to replace it.
        const old = objectsOf(c);
        if (sameGame(c.boot, boot) && old.length) await worldCall(spec.planet, { action: "remove", oids: old.join(",") }, signal).catch(() => undefined);
        if (spec.kind === "object" && spec.template && !developer) await needObjectFit(spec.template, "place", signal);
        const scripts = spec.kind === "object" && spec.template ? await scriptsOf(spec.template, developer, signal) : undefined;
        const planet = spec.planet ?? "";
        let at = await placeFor(planet, spec.x ?? 0, spec.z ?? 0, signal);
        if (spec.kind === "object") await needSite(planet, at.verdict.x, at.verdict.z, signal, at.verdict);
        if (at.action === "refused") throw new Refusal(`not placed: ${at.text}`);
        // Not beside a player's structure: the richest ground is where players put harvesters. Moved to the nearest point that keeps clear, which the place check is asked about again.
        const kind = spec.kind === "npc" ? "npc" : "object";
        const free = await ground.clear(spec.planet ?? "", kind, at.x, at.z, signal);
        const notes = [at.text];
        if (!free.same) {
          at = await placeFor(spec.planet ?? "", free.x, free.z, signal);
          if (at.action === "refused") throw new Refusal(`not placed: ${free.text}, and there ${at.text}`);
          if (!ground.keepsClear(spec.planet ?? "", kind, at.x, at.z)) throw new Refusal(`not placed: ${free.text}, and the place check moved it back towards them (${at.text})`);
        }
        notes.push(free.text, free.same ? "" : at.text);
        if (spec.kind === "npc" || !free.same) await needSite(planet, at.x, at.z, signal, at.action === "moved" ? undefined : at.verdict);
        placeNote = notes.filter(Boolean).join("; ");
        const { x, z } = at;
        placedAt = { x, z };
        // a character that only offers a story listens only while the switch is on (#500): with it off, nothing said
        // near it reaches the service. Which way it was placed is kept, so the switch places it again (syncWorld).
        heeds = offerOnly(spec) ? await offersOnNow() : undefined;
        reply = await worldCall(
          spec.planet,
          {
            action: "place",
            kind: spec.kind,
            change: c.id,
            scene: spec.planet,
            x,
            z,
            yaw: spec.yaw,
            name,
            template: spec.template,
            // bridge 10 refuses a template with scripts of its own unless they are kept: decided before sending (scriptsOf)
            scripts,
            mobile,
            count: spec.count,
            radius: spec.radius,
            level: spec.level,
            respawn: spec.respawn,
            mood,
            attackable: spec.attackable ? 1 : undefined,
            wander: spec.wander ? 1 : undefined,
            // a character that answers, or offers a story while characters do (#500), reports what is said near it
            listens: spec.listens || spec.answers || heeds ? 1 : undefined,
            // what its creatures pay (bridge 10): sent every time, so the answer can be held to what was asked
            loot: spec.kind === "npc" ? (spec.loot ?? "none") : undefined,
            xp: spec.kind === "npc" ? (spec.xp ?? "stock") : undefined,
          },
          signal,
        );
      }
      if (!reply.ok) throw new Refusal(reply.text);
      let objects = /objects=([0-9,]+)/.exec(reply.text)?.[1]?.split(",").filter(Boolean) ?? [];
      let actors = /actors=([0-9,]+)/.exec(reply.text)?.[1];
      if (spec.kind === "npc") {
        // `objects=… actors=… loot=… xp=…[ stock=…]`: the creatures and what the game says they pay
        const npc = parseWorldNpc(reply.text);
        if (npc) {
          objects = npc.objects;
          actors = npc.actors.join(",") || undefined;
        }
        const paid = paidNote(payoutOf(spec), npc?.paid);
        if (paid) placeNote = placeNote ? `${placeNote}; ${paid}` : paid;
      }
      // Read back that the game holds what it made (#557): the planet's own game server answers for its objects
      if (spec.kind === "object" && objects.length) {
        const back = await worldReadBack(spec.planet ?? "", objects, { change: c.id, ...(placedAt ?? {}) }, signal);
        placeNote = placeNote ? `${placeNote}; ${back}` : back;
      }
      // Its place on the planetary map, when the change asks for one: added after it is placed, and looked at.
      const mapNote = spec.onMap ? await verbs.mapAdd(spec.planet, objects[0], spec.onMap, signal) : "";
      if (mapNote) placeNote = placeNote ? `${placeNote}; ${mapNote}` : mapNote;
      const result = (spec.kind === "gcw" ? reply.text : actors ? `actors ${actors}` : "placed") + (placeNote ? `; ${placeNote}` : "");
      await store.updateWorldChange(c.id, { state: "applied", objects: JSON.stringify(objects), boot, result }, now);
      if (heeds !== undefined) await store.kvSet(HEEDS_KEY(c.id), heeds ? "1" : "0");
      const again = c.state !== "applied" ? "" : placedIn(c.boot, boot) ? "put back (it was gone from the game)" : sameGame(c.boot, boot) ? `put back after ${spec.planet ?? "its zone"} was started again` : "put back after the game restarted";
      if (c.arc) await store.addArcLog(c.arc, "world", `${again || "in the game"}: ${worldText(spec)}`, now);
      return `${again ? "put back" : "placed"} ${c.id}: ${worldText(spec)}${placeNote ? ` (${placeNote})` : ""}`;
    } catch (e) {
      const why = (e instanceof Error ? e.message : String(e)).slice(0, 500);
      await store.updateWorldChange(c.id, { state: "failed", objects: "[]", boot, result: why }, now);
      if (c.arc && c.state !== "failed") await store.addArcLog(c.arc, "world", `NOT placed: ${worldText(spec)}: ${why}`, now);
      return `could not place ${c.id} (${worldText(spec)}): ${why}`;
    }
  }

  /** The key the weather a change found on its planet is kept under: what its undo sets again. */
  const weatherWasKey = (id: string) => `weather-was:${id}`;

  /**
   * Set a planet's weather for a change (the bridge verb `weather`, bridge 3, on the planet's own game server). The game
   * does not save it and no native reads it: the verb answers what it set before (`was=`), and the first answer is kept
   * for the undo. After a restart every planet starts clear, and the change is set again (`syncWorld`).
   */
  async function weatherIn(store: Store, c: WorldChange, spec: WorldSpec, boot: string, signal?: AbortSignal): Promise<string> {
    const planet = spec.planet ?? "";
    await verbs.need("weather", signal);
    // one weather a planet: a second change would undo the first's
    const other = (await store.worldChanges()).find((o) => o.id !== c.id && o.kind === "weather" && o.state === "applied" && specOf(o)?.planet === planet);
    if (other) throw new Refusal(`${planet}'s weather is held by world change ${other.id}: it stands until that one is taken out`);
    if (!d.bridgeAt) throw new Refusal("this server cannot send a call to one planet's game server");
    const reply = await d.bridgeAt(planet, "weather", { action: "set", scene: planet, weather: spec.weather }, signal);
    if (!reply.ok) throw new Refusal(reply.text);
    const was = /\bwas=(clear|mild|heavy|severe)\b/.exec(reply.text)?.[1];
    // What was there before this change first set it. A put-back after a restart finds the game's own start, and keeps the first.
    if (was && !(await store.kvGet(weatherWasKey(c.id)))) await store.kvSet(weatherWasKey(c.id), was);
    const before = (await store.kvGet(weatherWasKey(c.id))) ?? "clear";
    const now = d.iso();
    await store.updateWorldChange(c.id, { state: "applied", objects: "[]", boot, result: `set; it was ${before}, and players see the change within about 30 seconds` }, now);
    const again = c.state !== "applied" ? "" : sameGame(c.boot, boot) ? `set again after ${planet} was started again` : "set again after the game restarted";
    if (c.arc) await store.addArcLog(c.arc, "world", `${again || "in the game"}: ${worldText(spec)}`, now);
    return `${again ? "put back" : "placed"} ${c.id}: ${worldText(spec)} (it was ${before})`;
  }

  /** A lair call, on the planet's own game server (the bridge verb `lair`, bridge 5). */
  const lairCall = (planet: string, params: Record<string, string | number | undefined>, signal?: AbortSignal): Promise<BridgeReply> => {
    if (!d.bridgeAt) throw new Refusal("this server cannot send a call to one planet's game server");
    return d.bridgeAt(planet, "lair", params, signal);
  };

  /** Why a point is too near a town for a lair, by the planet's map as this service read it; "" when it is not, or the map is not known. */
  async function lairTownProblem(planet: string, x: number, z: number): Promise<string> {
    const map = (await storedMaps()).find((m) => m.planet === planet);
    const town = map ? townNear(map.places, x, z) : undefined;
    return town ? `${x}, ${z} on ${planet} is ${town.metres} m from ${town.name} (${categoryLabel(town.category)}): a lair is placed outside towns, and one in a mission city destroys itself at once` : "";
  }

  /**
   * Place a lair for a change: the lair type checked against the game's tables, the point checked like any other and
   * kept clear of players' structures and of towns, then the verb `lair`. A few seconds after, the lair is checked: in a
   * mission city or on a battlefield it destroys itself while `place` still answers. The game does not save a lair, so
   * it is placed again after a restart, and never twice in one run of its zone (`syncWorld`).
   */
  async function lairIn(store: Store, c: WorldChange, spec: WorldSpec, boot: string, signal?: AbortSignal): Promise<string> {
    const planet = spec.planet ?? "";
    const now = d.iso();
    await verbs.need("lair", signal);
    // the stock-loot rule under the rules in force now, at every placement and put-back (#566)
    await stockLootBlock(c, spec);
    await names.need(worldRefs({ lair: spec.lair }), signal);
    let at = await placeFor(planet, spec.x ?? 0, spec.z ?? 0, signal);
    if (at.action === "refused") throw new Refusal(`not placed: ${at.text}`);
    const free = await ground.clear(planet, "npc", at.x, at.z, signal);
    const notes = [at.text, free.text];
    if (!free.same) {
      at = await placeFor(planet, free.x, free.z, signal);
      if (at.action === "refused") throw new Refusal(`not placed: ${free.text}, and there ${at.text}`);
      if (!ground.keepsClear(planet, "npc", at.x, at.z)) throw new Refusal(`not placed: ${free.text}, and the place check moved it back towards them (${at.text})`);
      notes.push(at.text);
    }
    await needSite(planet, at.x, at.z, signal, at.action === "moved" ? undefined : at.verdict);
    const town = await lairTownProblem(planet, at.x, at.z);
    if (town) throw new Refusal(`not placed: ${town}`);
    const reply = await lairCall(planet, { action: "place", change: c.id, scene: planet, x: at.x, z: at.z, lair: spec.lair, level: spec.level, loot: spec.loot ?? "none", xp: spec.xp ?? "stock" }, signal);
    if (!reply.ok) throw new Refusal(reply.text);
    // `objects=<lair> loot=… xp=…`: the lair, and what its creatures pay as they come
    const placed = parseLairPlaced(reply.text);
    const oid = placed?.oid;
    if (!oid) throw new Refusal(`the game answered "${reply.text}" and named no lair`);
    const mapNote = spec.onMap ? await verbs.mapAdd(planet, oid, spec.onMap, signal) : "";
    let placeNote = [...notes, paidNote(payoutOf(spec), placed.paid), mapNote].filter(Boolean).join("; ");
    await store.updateWorldChange(c.id, { state: "applied", objects: JSON.stringify([oid]), boot, result: `lair ${oid}${placeNote ? `; ${placeNote}` : ""}` }, now);
    // In a mission city or on a battlefield a lair destroys itself at once: look again after it had time to.
    await (d.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))))(LAIR_SETTLE_MS);
    const checked = await lairCall(planet, { action: "check", oids: oid }, signal).catch(() => undefined);
    const alive = checked?.ok ? (/alive=([0-9,]*)/.exec(checked.text)?.[1] ?? "").split(",").includes(oid) : undefined;
    if (alive === false) {
      const why = `${LAIR_GONE}: the lair destroyed itself a few seconds after it was placed, as the game does in a mission city or on a battlefield. Choose a place outside towns; it is not placed again before the next restart`;
      await store.updateWorldChange(c.id, { state: "failed", objects: "[]", boot, result: why }, d.iso());
      if (c.arc) await store.addArcLog(c.arc, "world", `NOT placed: ${worldText(spec)}: ${why}`, d.iso());
      return `could not place ${c.id} (${worldText(spec)}): ${why}`;
    }
    if (alive === undefined) placeNote = [placeNote, "whether it stood a few seconds later could not be asked"].filter(Boolean).join("; ");
    const again = c.state !== "applied" && !(c.result ?? "").startsWith(LAIR_GONE) ? "" : sameGame(c.boot, boot) ? `put back after ${planet} was started again` : "put back after the game restarted";
    if (c.arc) await store.addArcLog(c.arc, "world", `${again || "in the game"}: ${worldText(spec)}`, d.iso());
    return `${again ? "put back" : "placed"} ${c.id}: ${worldText(spec)}${placeNote ? ` (${placeNote})` : ""}`;
  }

  /** Why a war-points change is not removed by hand (#596): one sentence. */
  const warPointsStay = (id: string): string =>
    `${id} is war points: they are not taken back, since the game counted them into the region's score; a push the other way is a new change (world action=place kind=gcw for the other side)`;

  /** Take one change out of the game again. Left as it is when the game cannot be reached: the next look tries again. */
  async function takeOut(store: Store, c: WorldChange, spec: WorldSpec | undefined, boot: string, signal?: AbortSignal): Promise<string> {
    const now = d.iso();
    const what = spec ? worldText(spec) : c.kind;
    try {
      if (spec?.kind === "gcw") {
        // Retire the phase's record. The game keeps every submitted point, and there is no bridge call to undo it.
        const result = c.state === "applied" ? "phase ended, war points stay" : "phase ended before points were submitted";
        await store.updateWorldChange(c.id, { state: "removed", result }, now);
        if (c.arc) await store.addArcLog(c.arc, "world", `${result}: ${what}`, now);
        return `${c.id}: ${result} (${what})`;
      } else if (spec?.kind === "weather") {
        // The undo sets what the verb said was there. A planet started again since, and not set again, is clear already.
        const view = boot && c.state === "applied" ? await zones.look(false, signal) : undefined;
        const planet = spec.planet ?? "";
        if (view && view.up(planet) && placedIn(c.boot, markFor(view, boot, planet))) {
          await verbs.need("weather", signal);
          if (!d.bridgeAt) throw new Refusal("this server cannot send a call to one planet's game server");
          const was = (await store.kvGet(weatherWasKey(c.id))) ?? "clear";
          const reply = await d.bridgeAt(planet, "weather", { action: "set", scene: planet, weather: was }, signal);
          if (!reply.ok) throw new Refusal(reply.text);
        }
      } else {
        const oids = objectsOf(c);
        // a zone that is down, or was started again since, took its objects with it
        const view = boot && oids.length ? await zones.look(false, signal) : undefined;
        if (spec && view && view.up(spec.planet ?? "") && placedIn(c.boot, markFor(view, boot, spec.planet)) && oids.length) {
          try {
            if (spec.onMap) await verbs.mapRemove(spec.planet, oids[0], signal);
            // a lair is removed with its own verb, which destroys only lairs it placed (and takes their creatures with them)
            const reply = spec.kind === "lair" ? await lairCall(spec.planet ?? "", { action: "remove", oids: oids.join(",") }, signal) : await worldCall(spec.planet, { action: "remove", oids: oids.join(",") }, signal);
            if (!reply.ok) throw new Refusal(reply.text);
          } catch (e) {
            // a planet whose game server is gone took its objects with it
            if (!(e instanceof Refusal && /^no game server runs /.test(e.message))) throw e;
          }
        }
      }
      await store.updateWorldChange(c.id, { state: "removed", objects: "[]", result: "taken out" }, now);
      if (c.arc) await store.addArcLog(c.arc, "world", `taken out: ${what}`, now);
      return `removed ${c.id}: ${what}`;
    } catch (e) {
      return `could not remove ${c.id} yet (${what}): ${e instanceof Error ? e.message : String(e)}`;
    }
  }
  /** What the last switch-off gave back (the Setup page): kept in the store, so a restart of the service still shows it. */
  const GIVE_BACK_KEY = "bridge.lease.giveback";
  /** The result a world change carries while what it set is given back for the switch-off: set again when it is switched on. */
  const GIVEN_BACK = "given back: the game master is switched off in the game; set again when it is switched on";

  const lastGiveBack = async (): Promise<GiveBack | undefined> => {
    try {
      const raw = await (await stories()).kvGet(GIVE_BACK_KEY);
      return raw ? (JSON.parse(raw) as GiveBack) : undefined;
    } catch {
      return undefined;
    }
  };

  /** Off in the game now: switched off, stopping, or the switch unreadable (lease.ts `isOff`, fail closed). Never off without a lease. */
  const offInGame = async (): Promise<boolean> => (d.lease ? await d.lease.isOff().catch(() => true) : false);

  /**
   * The off contract's second part (docs/design/gm-bridge-protocol.md): what the lease does not take back, given back.
   * Each world change that set a planet's weather sets it back to what the game said was there (one whose earlier weather
   * is not known is left, and said). War points stay submitted. Weather is marked given back and set again when the
   * game master is switched on (`syncWorld`). The login message this service
   * set is cleared, and set again when it is switched on (verbs.ts). Run in the world's own turn, so nothing re-applies
   * them meanwhile; by `deadline` at a stop. Kept for the Setup page.
   */
  async function giveBack(signal?: AbortSignal, deadline?: number): Promise<GiveBack> {
    const work = async (): Promise<GiveBack> => {
      const store = await stories();
      const done: string[] = [];
      const notDone: string[] = [];
      const boot = (await d.gameBoot?.(signal).catch(() => undefined)) ?? "";
      const now = () => d.now?.() ?? Date.parse(d.iso());
      for (const c of await store.worldChanges({ states: ["applied"] })) {
        const spec = specOf(c);
        if (spec?.kind !== "weather" && spec?.kind !== "gcw") continue;
        const what = `${c.id} (${worldText(spec)})`;
        if (spec.kind === "gcw") {
          notDone.push(`${what}: the war points stay in the game's score`);
          continue;
        }
        if (deadline !== undefined && now() >= deadline) {
          notDone.push(`${what}: not given back before the stop's deadline`);
          continue;
        }
        if (!(await store.kvGet(weatherWasKey(c.id)))) {
          notDone.push(`${what}: the weather before it is not known, so it is left as it is`);
          continue;
        }
        const line = await takeOut(store, c, spec, boot, signal);
        if (!line.startsWith("removed ")) {
          notDone.push(`${what}: ${line.replace(/^could not remove \S+ yet \([^)]*\): /, "the game refused: ")}`);
          continue;
        }
        await store.updateWorldChange(c.id, { state: "wanted", result: GIVEN_BACK }, d.iso());
        done.push(`${what}: the weather is set back`);
      }
      const login = await verbs.giveBackLogin(signal);
      if (login.done) done.push(login.done);
      if (login.notDone) notDone.push(login.notDone);
      const back: GiveBack = { at: d.iso(), done, notDone };
      await store.kvSet(GIVE_BACK_KEY, JSON.stringify(back)).catch(() => undefined);
      return back;
    };
    // in the world's own turn: a look under way finishes first, and none runs meanwhile
    const turn = syncing.then(work, work);
    syncing = turn.then(
      () => [],
      () => [],
    );
    return turn;
  }

  const giveBackLines = (back: GiveBack): string[] => [
    ...(back.done.length ? [`given back: ${back.done.join("; ")}`] : ["nothing to give back: this service had set no weather or login message"]),
    ...(back.notDone.length ? [`NOT given back: ${back.notDone.join("; ")}`] : []),
  ];

  /**
   * The game master switched off in the game (the Setup page's switch, the stop switch): the latch first, so that no
   * renewal starts from now on; the setting; the lease given up on every game server process (each after its renewal in
   * flight); then what the lease does not take back, given back. One line for each part, and for what could not be done.
   */
  async function switchOffInGame(why: string, by: string, signal?: AbortSignal): Promise<string[]> {
    const offing = d.lease?.switchOff(signal);
    await (await stories()).setSetting(LEASE_OFF_KEY, leaseOffValue(why), by, d.iso());
    const report = await offing;
    const back = await giveBack(signal);
    return [
      "switched the game master off in the game: the lease is given up on every game server, so no player is observed there and what the game master placed removes itself within 30 seconds. A person switches it on again on the Setup page.",
      ...(report ? report.lines.map((l) => `lease: ${l}`) : []),
      ...giveBackLines(back),
    ];
  }

  const journal: JournalEntry[] = loadJournal(s.journalFile);
  const kept = s.journalFile ? "it is kept on disk" : "it lives in memory and starts empty when the server restarts";

  /** The store, opened on first use; shared with the activity log of the same server. */
  const stories = async (): Promise<Store> => {
    try {
      return await sharedStore({ databaseUrl: s.databaseUrl, file: s.storyFile }, s);
    } catch (e) {
      throw new Refusal(`the store cannot be opened: ${e instanceof Error ? e.message : String(e)}`, 5);
    }
  };

  /** Which zones are up now (packages/core/zones.ts): everything that acts on a planet asks here first. */
  const zones = createZones({
    ask:
      d.zoneRows && d.gameBoot
        ? async (signal) => {
            const boot = await d.gameBoot?.(signal);
            return boot ? { boot, rows: (await d.zoneRows?.(signal)) ?? [] } : undefined;
          }
        : undefined,
    off: async () => parseOff(await (await stories()).kvGet(ZONES_OFF_KEY)),
    now: () => d.now?.() ?? Date.parse(d.iso()),
  });
  // A zone came up, went away or was started again: what waits for it is placed, its edition is sent, its stories' steps are set up.
  zones.on((changes) => {
    void api.syncWorld();
    void api.syncNews();
    void runner.onZones(changes);
  });
  /** The zone a world change is placed on; none for a war score that names its region. */
  const zoneOf = (spec: WorldSpec | undefined): string | undefined => (spec?.kind === "gcw" && spec.region ? undefined : spec?.planet);
  /** The run of a zone that what is placed now belongs to; the game's start where zones cannot be told apart. */
  const markFor = (view: ZoneView, boot: string, zone?: string): string => (view.known && zone ? view.mark(zone) : boot);
  /** Can the planet's game server be asked now? */
  const canAsk = (view: ZoneView, planet: string): boolean => view.known && view.boot !== undefined && view.up(planet);
  /** The planets with ground that are up and may be used. */
  const upPlanets = async (signal?: AbortSignal): Promise<string[]> => {
    const view = await zones.look(false, signal);
    if (!view.known) return ((await d.scenes?.(signal)) ?? []).filter(hasMap);
    return [...view.zones.values()].filter((z) => z.up && view.usable(z.zone) && hasMap(z.zone)).map((z) => z.zone);
  };
  /** Planets a piece names that are not up right now: allowed, and said, because a zone starts when a player first travels there. */
  async function notUpNote(planets: Iterable<string | undefined>): Promise<string> {
    const named = [...new Set([...planets].filter((p): p is string => !!p))].sort();
    if (!named.length) return "";
    const view = await zones.look();
    const down = named.filter((p) => view.wait(p) === "down");
    return down.length ? ` Not running now: ${down.join(", ")}. A zone starts when a player travels there; what is for it waits and is placed when it is up.` : "";
  }
  /** A change whose zone is not up, or is switched off: nothing is sent, it waits, and that is written down once. */
  async function park(store: Store, c: WorldChange, spec: WorldSpec, why: ZoneWait, view: ZoneView, signal?: AbortSignal): Promise<string | undefined> {
    const zone = zoneOf(spec) ?? "";
    const result = waitingFor(zone, why);
    if (c.state === "wanted" && c.result === result) return undefined;
    // switched off while it runs: what stands there is taken away
    const old = objectsOf(c);
    if (why === "off" && view.up(zone) && old.length && sameGame(c.boot, view.mark(zone))) await worldCall(zone, { action: "remove", oids: old.join(",") }, signal).catch(() => undefined);
    await store.updateWorldChange(c.id, { state: "wanted", objects: "[]", result }, d.iso());
    if (c.arc) await store.addArcLog(c.arc, "world", `${result}: ${worldText(spec)}`, d.iso());
    return `${c.id} ${result}: ${worldText(spec)}`;
  }

  /** The open story with this id, or a refusal. */
  async function openStory(value: unknown) {
    const id = nameArg(value, STORY_ID, "story: a story id from story");
    const story = await (await stories()).getStory(id);
    if (!story) throw new Refusal(`no story ${id} (story action=list shows them)`);
    if (story.status !== "open") throw new Refusal(`story ${id} is closed`);
    return story;
  }

  /** Log what a tool did in the story it was given; never fails the call that did it. */
  async function logToStory(id: string | undefined, kind: string, text: string): Promise<void> {
    if (!id) return;
    try {
      await (await stories()).addNote(id, kind, text.slice(0, STORY_NOTE_MAX), d.iso());
    } catch (e) {
      console.error(`[swg-gamemaster] cannot log to story ${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** A character that offers a story and does not answer by itself (#500): it listens only while characters offer stories. */
  const offerOnly = (spec: WorldSpec): boolean => spec.kind === "npc" && spec.offers !== undefined && !spec.answers && !spec.listens;
  /** Whether such a character was placed listening: "1" or "0". */
  const HEEDS_KEY = (change: string) => `offer:listens:${change}`;

  /** Whether characters offer stories now (#500); read through the store, so it can be asked before the offers' rule is made. */
  const offersOnNow = async (): Promise<boolean> => (await (await stories()).kvGet(OFFERS_SWITCH_KEY).catch(() => undefined)) === "on";

  /** One line per arc that is running or suspended: where it stands and what its current phase says. */
  /**
   * The running and suspended arcs, one line each, with where each applies (#197). `keep`: only those for which it
   * is true (an arc scoped to other planets than the character's is not told there; it still runs and pays).
   */
  async function arcLines(store: Store, now: number, textMax: number, keep: (arc: Content) => boolean = () => true): Promise<string[]> {
    const out: string[] = [];
    // who holds a war region a phase waits on, as last read (#499): the agent sees what the clock sees
    const facts = await arcFacts();
    for (const run of await store.listArcRuns(["running", "suspended"])) {
      const arc = await store.getContent(run.arc);
      if (!arc || !keep(arc)) continue;
      const phases = phasesOf(arc);
      const text = phases[run.phase]?.text ?? "";
      const audience = audienceOf(arc);
      // the playable stories of the phase (#497): an agent starts one of these where it would write a quest of its own
      const told = await phaseStories(store, phases[run.phase]);
      const offers = told.length
        ? ` Its stories: ${told.map((t) => `"${t.title}" (${t.id})`).join(", ")}; story action=start plan=<id> player=<name> starts one, and finishing it puts the character in the ledger${phases[run.phase]?.countBy === "story" ? " and counts" : ""}.`
        : "";
      // a character of the phase that offers one of them by itself (#500): the server opens the window, an agent does not start it for them
      const by = run.state === "running" && (await offersOnNow()) ? (phases[run.phase]?.world ?? []).filter((w) => w.offers && told.some((t) => t.id === w.offers?.story)) : [];
      const offering = by.map((w) => ` ${w.name ?? w.mobile ?? w.cast ?? "A character"} offers "${told.find((t) => t.id === w.offers?.story)?.title}" to whoever says "${w.offers?.word}" near it, and the server starts it on their Yes: do not start it for them as well.`).join("");
      out.push(labelled(`${arc.title}${audience ? ` [only for: ${audience}]` : ""}, ${standing(run, phases, now, facts)}. ${text.length > textMax ? `${text.slice(0, textMax)}…` : text}${offers}${offering}  (${arc.id})`, whereLabel(arc)));
    }
    return out;
  }

  /** The arcs on the roadmap that start within seven days (#191), those `keep` allows, each with where it applies (#197). */
  async function comingFor(store: Store, now: number, keep: (arc: Content) => boolean = () => true): Promise<string[]> {
    const arcs = new Map((await store.listContent({ kind: "arc" })).map((c) => [c.id, c]));
    const lines: string[] = [];
    for (const line of comingLines(await roadmapArcs(store), now)) {
      const arc = arcs.get(/  \(([a-z0-9-]{3,60})\)$/.exec(line)?.[1] ?? "");
      if (arc && !keep(arc)) continue;
      lines.push(arc ? labelled(line, whereLabel(arc)) : line);
    }
    return lines;
  }

  /** What a character is, in a word, for news that does not name them. Undefined when the game cannot say: they are offline, or it is down. */
  async function profession(player: string): Promise<string | undefined> {
    try {
      const reply = await d.bridge("inspect", { player });
      if (!reply.ok) return undefined;
      const ev = await d.waitResult(reply.id, Math.min(s.resultWaitMs, 5000));
      return ev && ev.ok !== false ? professionWord(/\bprofession=([a-z0-9_]+)/.exec(ev.detail ?? "")?.[1]) : undefined;
    } catch {
      return undefined;
    }
  }

  /** What the rules that write news need: whether characters are named (the News page's switch, else the configuration), and how to describe one who is not. */
  /**
   * A phase's `until` names a resource type or a war region: nothing is invented, so the type must be live in the
   * resource report's newest reading and the region one of the game's war score table. What cannot be read now is
   * taken as written.
   */
  async function untilProblems(phases: ReadonlyArray<Pick<ArcPhase, "title" | "until">>): Promise<string[]> {
    return textsOf(await untilProblemsAt(phases));
  }

  /** `untilProblems`, each with its phase (#590). */
  async function untilProblemsAt(phases: ReadonlyArray<Pick<ArcPhase, "title" | "until">>): Promise<Located[]> {
    const out: Located[] = [];
    const regions = phases.some((ph) => ph.until?.kind === "war") && d.warRegionNames ? await d.warRegionNames().catch(() => undefined) : undefined;
    for (const [i, ph] of phases.entries()) {
      const until = ph.until;
      if (until?.kind === "war") {
        out.push(...warUntilProblems(until.region, `phase ${i + 1} "${ph.title}"`, regions).map((text) => located(text, [phaseAt(i)])));
        continue;
      }
      for (const type of until && until.type !== "{type}" ? [until.type] : []) {
        const live = d.liveType ? await d.liveType(type).catch(() => undefined) : undefined;
        if (live === null) out.push(located(`phase ${i + 1} "${ph.title}" ends when ${conditionText(until as NonNullable<typeof until>)}, and the resource report's newest reading has no live type ${type}: name one it lists (resources planet=<planet>)`, [phaseAt(i)]));
        else if (live && until?.planet && !live.planets.includes(until.planet)) out.push(located(`phase ${i + 1} "${ph.title}" names ${live.name} on ${until.planet}, and the report has it on ${live.planets.join(", ")} only`, [phaseAt(i)]));
      }
    }
    return out;
  }

  /** A theme's time that ends on who holds a war region names a region of the game's war score table (#499), as an arc's phase does. */
  async function themeUntilProblems(theme: Pick<Content, "kind" | "data" | "starts" | "ends">): Promise<string[]> {
    const until = whenOf(theme).when?.until;
    if (until?.kind !== "war") return [];
    const regions = d.warRegionNames ? await d.warRegionNames().catch(() => undefined) : undefined;
    return warUntilProblems(until.region, "the theme", regions, "is out of force");
  }

  /** Who holds a war region, read through the bridge and kept (warfacts.ts, #499): one read a region in five minutes, never per player. */
  const war = createWarFacts({ now: () => (d.now ? d.now() : Date.parse(d.iso())), read: bridgeWarReader({ needAnswer: (signal) => verbs.needAnswer("world action=gcw_status", "gcwStatus", signal), bridge: (_verb, params, signal) => d.bridge("world", params, signal) }) });

  /** The facts an `until` is checked against: the resource report's newest reading (undefined: none) and who holds each war region, as last read. */
  const arcFacts = async (): Promise<GameFacts | undefined> => ({ ...(d.resourceFacts ? await d.resourceFacts().catch(() => undefined) : undefined), ...(await war.facts()) });

  async function newsOptions(): Promise<NewsOptions> {
    let names = s.newsNames !== false;
    try {
      names = await newsNames(await stories(), names);
    } catch {
      // no store: the configuration stands
    }
    return { names, profession };
  }

  /** The edition a player on a planet reads now; the one for everywhere when no planet is given. Empty when there is no news, or no store. */
  async function editionFor(planet: string | undefined): Promise<Headline[]> {
    try {
      return edition(await (await stories()).listNews({ states: ["published"] }), planet, Date.parse(d.iso()));
    } catch {
      return [];
    }
  }

  /** Publish a headline made by rule. Never throws: the news is not worth the call that caused it. */
  async function report(store: Store, fact: NewsFact, planet: string, names: boolean): Promise<void> {
    try {
      if (await postNews(store, headlineFrom(fact, names), planet, d.iso())) void api.syncNews();
    } catch (e) {
      console.error(`[swg-gamemaster] a headline could not be written: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function rewriteNewsNow(signal?: AbortSignal): Promise<string[]> {
    const did: string[] = [];
    if (!d.writeNews) return did;
    try {
      const store = await stories();
      const since = await newsModelSince(store);
      if (!since) return did;
      const nowIso = d.iso();
      const all = await store.listNews({ states: ["published", "waiting", "removed"], limit: 500 });
      for (const rule of toRewrite(all, since, rewriteTries, Date.parse(nowIso))) {
        rewriteTries.set(rule.key, (rewriteTries.get(rule.key) ?? 0) + 1);
        // the model is told what the headline is about by its source's title: never a phase's text
        const source = rule.sourceKind === "arc" ? await store.getContent(rule.sourceId) : await store.getStory(rule.sourceId);
        const facts = source ? [rule.sourceKind === "arc" ? `The story told across the server: ${source.title}` : `The story a character finished: ${source.title}`] : [];
        try {
          const how = await rewriteNews(store, rule, facts, d.writeNews, nowIso, signal);
          if (how !== "kept" && how !== "already") console.error(`[swg-gamemaster] the model's headline for ${rule.id} was not kept: ${how}`);
          did.push(`${rule.id}: ${how}`);
        } catch (e) {
          const why = e instanceof Error ? e.message : String(e);
          console.error(`[swg-gamemaster] the model could not write the news for ${rule.id} (the rule-made headline stands): ${why}`);
          did.push(`${rule.id}: ${why}`);
        }
      }
    } catch (e) {
      console.error(`[swg-gamemaster] the news could not be given to a model: ${e instanceof Error ? e.message : String(e)}`);
    }
    return did;
  }

  /** A playable story that was played to its end is news: who finished it, and its title, on the planet it was played on. */
  async function storyNews(store: Store, id: string): Promise<void> {
    try {
      const story = await store.getStory(id);
      if (!story) return;
      let planet = "";
      try {
        const run = JSON.parse((await store.storyRunData(id)) ?? "{}") as { plan?: Plan };
        const planets = run.plan ? planRefs(run.plan).planets : [];
        if (planets.length === 1) planet = planets[0] as string;
      } catch {
        // no plan to read: news for everywhere
      }
      const o = await newsOptions();
      const [who] = await newsPeople([story.player], o);
      if (who) await report(store, { what: "story_done", story: id, title: story.title, who }, planet, o.names !== false);
    } catch (e) {
      console.error(`[swg-gamemaster] the news of story ${id} could not be written: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** A planet's edition as the game is sent it: the newest headlines that fit one bridge call, a blank line between them. */
  function editionForGame(planet: string, headlines: Headline[]): string {
    let list = headlines;
    for (;;) {
      const text = editionText(list, undefined, "\n\n");
      // 200 bytes are left for the request's id, the action, the planet and the title
      if (!text || Buffer.byteLength(encodeQuery({ text }), "utf8") <= QUERY_MAX_BYTES - 200) return text;
      list = list.slice(0, -1);
    }
  }

  /** A chronicle's rewards, checked by the grant rules they will be paid under. */
  function chronicleRewards(value: unknown, where: string, capped: boolean, more: readonly string[] = []): ChronicleReward[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.length > CHRONICLE_REWARDS_MAX) throw new Refusal(`${where}rewards: a list of up to ${CHRONICLE_REWARDS_MAX} rewards, each {kind, name, count}`);
    return value.map((raw, i) => {
      const n = `${where}reward ${i + 1}`;
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refusal(`${n}: an object with kind, and name or count`);
      const r = raw as Record<string, unknown>;
      // a field a reward does not take (an allow list, a typo) is refused, never kept unread (#392)
      const extra = rewardFieldProblem(r, n, more);
      if (extra) throw new Refusal(extra);
      const kind = oneOf(r.kind, CHRONICLE_REWARD_KINDS, `${n} kind`);
      if (kind !== "loot" && r.level !== undefined && r.level !== null) throw new Refusal(`${n} level: only a loot reward has a level (the level its table is rolled at)`);
      if (kind === "credits") {
        const count = wholeIn(r.count, `${n} count (the number of credits)`, 1, 2_000_000_000);
        if (capped && count > s.creditsCap) needsPerson(`${n} pays ${count} credits, which is above the cap of ${s.creditsCap}`);
        return { kind, count };
      }
      if (kind === "loot") {
        // rolls of a reviewed loot table (#392): the same name, count and level as grant kind=loot; the table is checked,
        // and its worth read, when the quest is written (lootWorth)
        const name = nameArg(r.name, LOOT_NAME, `${n} name: a reviewed loot table, table or table:column (catalog kind=loot)`);
        const count = wholeIn(r.count, `${n} count (the rolls)`, 1, LOOT_COUNT_MAX, 1);
        if (capped && count > s.bulkCount) needsPerson(`${n} rolls ${count} times, which is a bulk grant (more than ${s.bulkCount})`);
        return { kind, name, count, ...(r.level !== undefined && r.level !== null ? { level: wholeIn(r.level, `${n} level (the level its table is rolled at)`, 1, LEVEL_MAX) } : {}) };
      }
      if (typeof r.name !== "string" || !ITEM_NAME.test(r.name.trim())) throw new Refusal(`${n} name: the ${kind === "xp" ? "xp type" : kind === "buff" ? "buff name" : "item name from master_item.tab"} (catalog)`);
      const name = r.name.trim();
      if (kind === "xp") return { kind, name, count: wholeIn(r.count, `${n} count (the amount of xp)`, 1, 100_000_000) };
      if (kind === "buff") return { kind, name };
      const count = wholeIn(r.count, `${n} count`, 1, GRANT_ITEM_MAX, 1);
      if (capped && count > s.bulkCount) needsPerson(`${n} gives ${count} objects, which is a bulk grant (more than ${s.bulkCount})`);
      return { kind, name, count };
    });
  }

  /**
   * A chronicle's reward with a choice (#402): 2 to 8 rewards, each with the line the player picks it by in the
   * game's list window, and each checked as a reward is.
   */
  function chronicleChoose(value: unknown, where: string, capped: boolean): ChronicleChoice[] | undefined {
    if (value === undefined || value === null) return undefined;
    if (!Array.isArray(value) || value.length < 2 || value.length > ASK_CHOICES_MAX) throw new Refusal(`${where}choose: a list of 2 to ${ASK_CHOICES_MAX} rewards the player picks one of, each {label, kind, name, count}`);
    const labels = new Set<string>();
    return value.map((raw, i) => {
      const n = `${where}choose ${i + 1}`;
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refusal(`${n}: an object with label, kind, and name or count`);
      const { label: rawLabel, ...reward } = raw as Record<string, unknown>;
      const extra = rewardFieldProblem(raw as Record<string, unknown>, n, ["label"]);
      if (extra) throw new Refusal(extra);
      const label = oneLine(rawLabel, `${n} label (the line the player picks in the window)`, ASK_CHOICE_MAX);
      if (label.includes("|")) throw new Refusal(`${n} label: it cannot hold the character | (the game separates the answers with it)`);
      if (labels.has(label.toLowerCase())) throw new Refusal(`${n} label: "${label}" is there twice`);
      labels.add(label.toLowerCase());
      const [r] = chronicleRewards([reward], `${n}: `, capped);
      return { label, ...(r as ChronicleReward) };
    });
  }

  /** One chronicle of a chain, checked: its texts and tasks, what it pays, and the quest that follows it. */
  function chronicleSpec(p: Record<string, unknown>, depth: number, capped: boolean, relics: ReadonlyMap<string, Relic>): ChronicleSpec {
    const where = depth ? `quest ${depth + 1} of the chain: ` : "";
    const title = oneLine(p.title, `${where}title`, 60);
    const text = block(p.text, `${where}text (the quest description)`, 500);
    const by = nameArg(p.by ?? s.agentChatName, /^[A-Za-z][A-Za-z '-]{1,30}$/, `${where}by: the chronicler's name shown in the journal, letters, 2 to 31 characters`);
    if (!Array.isArray(p.tasks) || p.tasks.length < 1 || p.tasks.length > CHRONICLE_TASKS_MAX) {
      throw new Refusal(`${where}tasks: a list of 1 to ${CHRONICLE_TASKS_MAX} tasks, done in order`);
    }
    const tasks = p.tasks.map((raw, i) => {
      const n = `${where}task ${i + 1}`;
      if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refusal(`${n}: an object with relic, title and text`);
      const t = { ...(raw as Record<string, unknown>) };
      if (t.find === true) {
        // something to find: a task the game cannot complete, until a prop of yours is used
        if (t.relic !== undefined && t.relic !== null) throw new Refusal(`${n}: a find task takes no relic`);
        if (![t.planet, t.x, t.z, t.place].every((v) => v !== undefined && v !== null)) throw new Refusal(`${n}: a find task needs planet, x, z and place, so the player has a waypoint to search at`);
        t.relic = RELIC_FIND;
        t.count = 1;
        t.target = FIND_TARGET;
      }
      const relic = nameArg(t.relic, RELIC_NAME, `${n} relic: a relic name (catalog kind=relic), or find=true for something to find`);
      const out: Record<string, string | number | undefined> = {
        relic,
        title: oneLine(t.title, `${n} title`, 60),
        text: block(t.text, `${n} text`, 300),
      };
      const type = relics.get(relic)?.type;
      if (type === "saga_relic_retrieve_item") {
        throw new Refusal(`${n}: the game never completes a retrieve relic. Use find=true without a relic and place the object with prop.`);
      }
      if (type === "saga_relic_perform") {
        out.what = wholeIn(t.what, `${n} what (0 any performance, 1 dance, 2 music, 3 juggling)`, 0, 3, 0);
        if (PERFORM_NEEDS_WAYPOINT.has(relic) && ![t.planet, t.x, t.z, t.place].every((v) => v !== undefined && v !== null)) {
          throw new Refusal(`${n}: this perform relic needs its own waypoint. Give planet, x, z and place.`);
        }
      } else if (t.what !== undefined) {
        throw new Refusal(`${n} what: only a perform relic takes a performance type`);
      }
      if (t.count !== undefined && t.count !== null) out.count = wholeIn(t.count, `${n} count`, 1, 50);
      if (t.message !== undefined && t.message !== null) out.message = block(t.message, `${n} message`, 500);
      if (t.drop !== undefined && t.drop !== null) out.drop = wholeIn(t.drop, `${n} drop (percent)`, 1, 100);
      const waypoint = [t.planet, t.x, t.z, t.place].some((v) => v !== undefined && v !== null);
      if (relic === RELIC_GOTO_ANYWHERE || waypoint) {
        out.planet = oneOf(t.planet, CHRONICLE_PLANETS, `${n} planet (a waypoint needs planet, x, z and place)`);
        out.x = wholeIn(t.x, `${n} x`, -8000, 8000);
        out.z = wholeIn(t.z, `${n} z`, -8000, 8000);
        out.place = oneLine(t.place, `${n} place (the waypoint's name)`, 40);
      }
      if (t.target !== undefined && t.target !== null) out.target = nameArg(t.target, RELIC_NAME, `${n} target: a creature name (catalog kind=creature)`);
      if (t.with_previous === true) {
        if (i === 0) throw new Refusal(`${n}: the first task has no task before it to be open with`);
        out.with = 1;
      } else if (t.with_previous !== undefined && t.with_previous !== null && t.with_previous !== false) {
        throw new Refusal(`${n} with_previous: true or false`);
      }
      return out;
    });
    // What the game allows of tasks that are open together: four at most, and one journey among
    // them (two travel tasks on the same relic would share one arrival).
    let together = 1;
    let journeys = 0;
    tasks.forEach((task, i) => {
      if (task.with !== 1) {
        together = 1;
        journeys = 0;
      } else {
        together += 1;
      }
      if (String(task.relic).startsWith("relic_goto")) journeys += 1;
      if (together > CHRONICLE_TOGETHER_MAX) throw new Refusal(`${where}task ${i + 1}: at most ${CHRONICLE_TOGETHER_MAX} tasks can be open together`);
      if (journeys > 1) throw new Refusal(`${where}task ${i + 1}: only one travel task among tasks that are open together (two would complete on the same arrival)`);
    });
    const rewards = chronicleRewards(p.rewards, where, capped);
    const choose = chronicleChoose(p.choose, where, capped);
    let then: ChronicleSpec | undefined;
    if (p.then !== undefined && p.then !== null) {
      if (typeof p.then !== "object" || Array.isArray(p.then)) throw new Refusal(`${where}then: the quest that follows, with the same fields as this one`);
      if (depth + 2 > CHRONICLE_CHAIN_MAX) throw new Refusal(`a chain is at most ${CHRONICLE_CHAIN_MAX} quests`);
      then = chronicleSpec(p.then as Record<string, unknown>, depth + 1, capped, relics);
    }
    return { title, text, by, tasks, rewards, ...(choose ? { choose } : {}), ...(then ? { then } : {}) };
  }

  /** Write the journal whole (at most JOURNAL_MAX entries); a failure is logged, never thrown at the agent. */
  function save(): void {
    if (!s.journalFile) return;
    try {
      mkdirSync(dirname(s.journalFile), { recursive: true });
      writeFileSync(`${s.journalFile}.tmp`, journal.map((e) => JSON.stringify(e)).join("\n") + (journal.length ? "\n" : ""));
      renameSync(`${s.journalFile}.tmp`, s.journalFile);
    } catch (e) {
      console.error(`[swg-gamemaster] cannot write the journal ${s.journalFile}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function record(entry: JournalEntry): JournalEntry {
    journal.push(entry);
    while (journal.length > JOURNAL_MAX) journal.shift();
    return entry;
  }

  /**
   * A protected character is changed only with a person behind the call: an agent's call waits for an approval. What
   * the character asked for itself, in a turn its own tell started, does not wait for that (#511): the ruleset's
   * "What a player may ask for themselves" decided it before the tool ran, as for any player.
   */
  function guardProtected(player: string, what: string): void {
    if (isNamed(s.protectedCharacters, player) && !ownRequest(player)) needsPerson(`${player} is a protected character, and this is ${what}`, ["protected"]);
  }

  const budgets: Budgets = { characterDay: s.budgetCharacterDay, arc: s.budgetArc, agentDay: s.budgetAgentDay };

  /** The character's level as the game has it now; undefined when it cannot be read (offline, the game is down). */
  async function levelOf(player: string, signal?: AbortSignal): Promise<number | undefined> {
    try {
      const n = Number(/\blevel=(\d+)/.exec(await readVerb("inspect", { player }, signal))?.[1]);
      return Number.isInteger(n) && n > 0 ? n : undefined;
    } catch {
      return undefined;
    }
  }

  /** A character's side and level as the game says them now (the bridge's inspect); a word it does not say is left out. Never throws. */
  async function whoOf(player: string, signal?: AbortSignal): Promise<Pick<Who, "side" | "level">> {
    try {
      return whoInInspect(await readVerb("inspect", { player }, signal));
    } catch {
      return {};
    }
  }

  /**
   * An arc that is for some sides or levels takes no line in its ledger for a character it is not for (#496): the
   * ledger decides who is paid. Outside: refused, with the arc's sides and levels in the sentence. The game cannot
   * say (the character is offline, or it does not answer): a person decides, it is never taken for a yes or a no.
   * An arc for everyone asks the game nothing.
   */
  async function heldToWho(arc: Content, player: string, doing: string, undone: string, signal?: AbortSignal): Promise<void> {
    if (!namesWho(arc.scope)) return;
    const verdict = notFor(arc.scope, await whoOf(player, signal));
    if (verdict.is === "out") throw new Refusal(`${player} ${verdict.why}: the arc "${arc.title}" is for ${whoWords(arc.scope)}. ${undone}`);
    if (verdict.is === "unknown") needsApproval(`${doing} the arc "${arc.title}", which is for ${whoWords(arc.scope)}: the game could not say ${player}'s ${verdict.missing} (they are offline, or the game did not answer)`);
  }

  // What is given is held to the table and the budgets, and recorded, as every driver does it (packages/core/gifts.ts).
  // the ruleset and the test list as they stand: a grant by hand is held under a ruleset that holds it (#323)
  /** Are gifts held to the reward caps and the budgets now (the ruleset's switch `caps`, #426)? */
  const capsNow = async (): Promise<boolean> => capsHeld(await rulesetNow(s));
  /** The budget of an arc as it is held now: none while the caps and budgets are off. */
  const arcBudgetNow = async (): Promise<number> => ((await capsNow()) ? budgets.arc : Number.POSITIVE_INFINITY);
  const gifts = createGiftKeeper({ store: stories, budgets, iso: () => d.iso(), levelOf, rules: () => rulesetNow(s), testCharacters: () => testCharactersNow(s) });
  const giver = gifts.giver;
  const holdToBudget = gifts.holdToBudget;
  const recordGift = gifts.recordGift;

  /**
   * Does the service itself know of something this character did in the phase that is running?
   * A quest written for the arc that they completed, or anything the game reported of them since
   * the phase began (a scene's event, a quest's task, a find). Undefined: it knows of nothing.
   */
  async function ledgerReason(store: Store, player: string, arc: string, run: { phase: number; phaseStarted: string }): Promise<string | undefined> {
    if ((await store.participation({ arc, phase: run.phase, player, limit: 50 })).some((r) => r.what === "quest")) return "they completed a quest written for the arc";
    const seen = (await store.events({ player, since: run.phaseStarted, limit: 200 })).filter((e) => e.type === "scene" || e.type === "chronicle" || e.type === "prop");
    return seen.length ? `the game reported ${seen.length} thing(s) they did since the phase began` : undefined;
  }

  const grantPrefix = (player: string) => `${UNSETTLED_GRANT_PREFIX}${player.toLowerCase()}:`;
  /**
   * The claim of a grant by hand, keyed by what it gives, so an identical call while a result is unknown is not sent
   * again. An earned reward's try is its own ledger row's (earned.ts, #392), never one of these.
   */
  const grantKey = (player: string, item: Pick<GiftItem, "kind" | "name" | "amount">) => `${grantPrefix(player)}${item.kind}:${item.name ?? ""}:${item.amount}`;
  const activeGrants = new Set<string>();
  /** This service process (#392): a try of an owed reward it claimed is its own; another service's is not taken while it is fresh. */
  const PROCESS = `p${Math.random().toString(36).slice(2, 12)}`;
  /** Settle the promise of a grant by hand with what the game made: given, or dropped when nothing was. */
  async function settleGrantGift(store: Store, was: UnsettledGrant, made: number, value?: number, text?: string): Promise<void> {
    const promise = was.promise ?? (await store.gifts({ ref: `grant:${was.id}`, states: ["promised"], limit: 1 }))[0]?.n;
    if (promise === undefined) return;
    const { item } = was;
    await store.settleGift(promise, made > 0 ? "given" : "dropped", d.iso(),
      made > 0 && (value !== undefined || made !== item.amount) ? { amount: made, value: value ?? creditValue(item.kind, made, item.name), text } : undefined);
  }

  /** A grant's outcome for the ledger (earned.ts): nothing made is nothing given; fewer than asked is part of it. */
  function deliveryFrom(made: number, of: number, partial: boolean, lines: readonly string[], note?: string): Delivery {
    const text = lines.join("\n");
    if (made <= 0) return { status: "none", text: [lines.find((l) => l.startsWith("result:")) ?? lines[0] ?? "nothing was given", ...lines].join("\n") };
    if (partial) return { status: "partly", text, made, of, ...(note ? { note } : {}) };
    return { status: "delivered", text, ...(note ? { note } : {}) };
  }

  /** Where a grant by hand's claim ends once the game answered: forgotten. A result that is not known keeps it. */
  async function closeClaim(store: Store, key: string, raw: string, delivery: Delivery): Promise<void> {
    if (delivery.status === "uncertain" || delivery.status === "held") return;
    await store.kvSwap(key, raw, undefined);
  }

  const unsettledNote = (id: string) => `not yet recorded as given: counted against the budgets until its result is read. The same grant is not sent again while its result is unknown (request ${id})`;

  async function grantResult(id: string, signal?: AbortSignal): Promise<AgentEvent | undefined> {
    return (await d.waitResult(id, 0, signal).catch(() => undefined)) ?? (await d.findResult(id, signal).catch(() => undefined));
  }

  /** A grant's outcome and the lines that say it; `made`: what was given, as its promise is settled. */
  type GrantOutcome = { lines: string[]; delivery: Delivery; made?: Made };

  /**
   * What a grant's result says (#392), checked before anything counts: it must name the character the grant was for,
   * and say ok or not in so many words. A result that names another character, or says neither, is not counted: the
   * grant stays unknown. Reads the inventory back; settles nothing in the store.
   */
  async function grantOutcome(was: UnsettledGrant, player: string, ev: AgentEvent, signal?: AbortSignal, note?: string): Promise<GrantOutcome> {
    const named = ev.player?.trim().split(/\s+/)[0]?.toLowerCase();
    if (named !== player.trim().toLowerCase()) {
      const line = `the result of request ${was.id} names ${ev.player ? `"${ev.player}"` : "no character"}, not ${player}, so it is not counted. ${unsettledNote(was.id)}`;
      return { lines: [line], delivery: { status: "uncertain", text: line, request: was.id, read: true } };
    }
    if (ev.ok !== true && ev.ok !== false) {
      const line = `the result of request ${was.id} says neither ok nor refused, so what it gave is not known. ${unsettledNote(was.id)}`;
      return { lines: [line], delivery: { status: "uncertain", text: line, request: was.id, read: true } };
    }
    if (was.loot) return lootOutcome(was, player, ev, signal, note);
    const delivery = deliveryOf(was.item.amount, ev.ok, ev.detail, ev.objects);
    const made = ev.ok ? (delivery.made ?? was.item.amount) : 0;
    const lines = [made > 0 ? `recorded as given: ${made} of ${was.item.amount}` : "the game gave nothing, and nothing is recorded as given"];
    const partial = deliveryLine(delivery, `${was.item.kind} ${was.item.name ?? ""}`.trim(), player);
    if (partial) lines.push(partial);
    if (ev.ok && ev.objects?.length && (was.item.kind === "static_item" || was.item.kind === "template")) lines.push(await inventoryReadBack(player, ev.objects, signal));
    const value = made === was.item.amount ? (was.item.value ?? creditValue(was.item.kind, made, was.item.name)) : creditValue(was.item.kind, made, was.item.name);
    return { lines, delivery: deliveryFrom(made, was.item.amount, delivery.state === "partial", made > 0 ? lines : [`result: ${formatEvent(ev)}`, ...lines], note), ...(made > 0 ? { made: { amount: made, value } } : {}) };
  }

  /**
   * A loot roll's result: the drops, and the journal's entry. An explicit pre-roll refusal gave nothing (a full
   * inventory): `none`. A roll the game made is paid, even one whose rolls all came up empty: it is never rolled again.
   * A result that cannot be checked: `uncertain`. Settles nothing in the store.
   */
  async function lootOutcome(was: UnsettledGrant, player: string, ev: AgentEvent, signal?: AbortSignal, note?: string): Promise<GrantOutcome> {
    const delivery = lootDelivery(was.item.name!, was.item.amount, was.loot!, ev.ok, ev.detail, ev.objects);
    if (!delivery) {
      const line = `the game did not return a checked list of the objects made. ${unsettledNote(was.id)}`;
      return { lines: [line], delivery: { status: "uncertain", text: line, request: was.id, read: true } };
    }
    const { drops, value } = delivery;
    const made = drops.length;
    const refused = ev.ok === false;
    const missing = drops.filter((drop) => drop.id === "0").length;
    const notFindable = missing ? `${missing} of ${made} drop(s) were made but could not be found after stacking.` : "";
    const text = [ev.detail, notFindable].filter(Boolean).join(" ");
    const entry = journal.find((entry) => entry.id === was.id);
    if (entry) {
      entry.loot = { drops };
      applyResult(entry, ev);
      entry.detail = text;
      if (!made) entry.undoable = false;
      save();
    }
    const lines = [made ? `recorded as given: ${made} of ${was.item.amount}, worth ${fmt(value)} credits` : "the game gave nothing, and nothing is recorded as given"];
    if (notFindable) lines.push(notFindable);
    const ids = [...new Set(drops.map((drop) => drop.id).filter((id) => id !== "0"))];
    if (ids.length) lines.push(await inventoryReadBack(player, ids, signal, "reported"));
    if (refused) return { lines, delivery: { status: "none", text: [ev.detail ?? "the game refused the roll", ...lines].join("\n") } };
    // a roll the game made is the reward, also when it made nothing: given at what it made
    return { lines, delivery: { status: "delivered", text: lines.join("\n"), ...(note ? { note } : {}) }, made: { amount: made, value, text } };
  }

  /** A grant by hand's outcome, recorded: its promise given (or dropped) and its claim closed. */
  async function settleHand(store: Store, key: string, raw: string, was: UnsettledGrant, out: GrantOutcome): Promise<void> {
    if (out.delivery.status === "uncertain") return;
    await settleGrantGift(store, was, out.made?.amount ?? 0, out.made?.value, out.made?.text);
    await closeClaim(store, key, raw, out.delivery);
  }

  /**
   * What became of an earlier grant by hand under this claim, read by its request id and never sent again. Undefined: no
   * try stands, so one may be sent: none was claimed, or the one claimed was never sent (the service stopped before it
   * went), which is released here. Settled: what the game said. Still in flight, or sent with no result yet: uncertain.
   */
  async function earlierTry(store: Store, key: string, player: string, signal?: AbortSignal): Promise<Delivery | undefined> {
    for (let i = 0; i < 8; i++) {
      const raw = await store.kvGet(key);
      if (raw === undefined) return undefined;
      const was = JSON.parse(raw) as UnsettledGrant;
      if (activeGrants.has(was.id)) return { status: "uncertain", text: `not sent again: the same grant (${was.detail}) is already in progress as request ${was.id}`, request: was.id };
      if (!was.sent) {
        // claimed and never sent: nothing reached the game, and the claim is let go with its promise
        await settleGrantGift(store, was, 0);
        if (await store.kvSwap(key, raw, undefined)) return undefined;
        continue;
      }
      activeGrants.add(was.id);
      try {
        const ev = await grantResult(was.id, signal);
        if (!ev) return { status: "uncertain", text: `not sent again: the same grant (${was.detail}) was claimed at ${was.t} as request ${was.id}, and its result has not arrived. Sending it again could give it twice. Call again to read a late result, or ask the developer to review and clear the claim`, request: was.id };
        return (await finishLateGrant(store, { k: key, v: raw }, was, player, ev, signal)).delivery;
      } finally {
        activeGrants.delete(was.id);
      }
    }
    throw new Refusal("the grant's claim kept changing while it was read, so nothing was sent");
  }

  async function finishLateGrant(store: Store, row: { k: string; v: string }, was: UnsettledGrant, player: string, ev: AgentEvent, signal?: AbortSignal): Promise<{ text: string; delivery: Delivery }> {
    const out = await grantOutcome(was, player, ev, signal);
    await settleHand(store, row.k, row.v, was, out);
    const text = [`not sent again: this grant (${was.detail}) was claimed at ${was.t} as request ${was.id}, and its result has arrived since: ${formatEvent(ev)}`, ...out.lines].join("\n");
    return { text, delivery: { ...out.delivery, text } };
  }

  /** An earned reward's part in its grant (earned.ts): its origin, its own promise, its try's ticket, and a person's approval. */
  interface Owed {
    origin: string;
    /** The promise that holds it against the budgets; a rise of its loot is reserved on it. */
    promise?: number;
    /** What that promise counts as, in credits' worth. */
    reserved?: number;
    /** A person approved this held reward at this worth: a rise up to it is reserved whatever the budgets say, and no more. */
    approvedWorth?: number;
    /** The ledger's try: the request id it goes as, and the sent mark it must win before it goes. */
    ticket: Ticket;
  }

  /** A payment that waits for a person, never sent (#392): its loot can make more than was reserved, and the budgets have no room. */
  class HeldPayment extends Refusal {
    constructor(message: string, readonly worth: number) {
      super(message);
    }
  }

  /**
   * The level a loot roll is made at (#392), one rule for the direct grant and every reward. Without a level: the
   * character's own (level 1 when it cannot be read). With one, while the ruleset's reward caps are held (`caps`, as the
   * reward table holds credits and experience): never above the character's own level. A grant by hand, or a reward
   * written for a known character, above it is refused (lootRewardProblems refuses the reward when it is written); an
   * earned reward whose character was not known when it was written (a story's, an arc's) is rolled at the character's
   * own level when it is paid, and the payout says so (`note`). With the caps off, the level is as written.
   */
  async function lootLevelRule(player: string, asked: number | undefined, own: number | undefined, earned: boolean): Promise<{ level: number; note?: string }> {
    const theirs = wholeIn(own, "loot level", 1, LEVEL_MAX, 1);
    if (asked === undefined) return { level: theirs };
    if (!(await capsNow())) return { level: asked };
    if (own !== undefined && asked <= own) return { level: asked };
    const why = own === undefined ? `${player}'s level could not be read` : `it is above ${player}'s level (${own})`;
    if (!earned) throw new Refusal(`level ${asked}: ${why}, and while the reward caps are held a loot roll is never above the character's own level. Leave level out to roll at theirs`);
    return { level: theirs, note: `rolled at level ${theirs}${own === undefined ? " (level 1: the level could not be read)" : `, ${player}'s own`}: the reward's level ${asked} is not paid while the reward caps are held, since ${why}` };
  }

  /**
   * A loot table that can make more now than was reserved for an earned reward when it was written (#392): the rise is
   * reserved on the reward's own promise, in one store step under the budgets' locks, when the character's day, the
   * arc's budget and the day of whoever the promise was made for (an agent's, or a call's role and client) have room
   * for it, and at once while the caps are off. A person's approval of this reward at a worth reserves up to that worth
   * and no more. Otherwise nothing is sent and it is held for a person: never paid above what the budgets allow by itself.
   */
  async function raiseReserved(store: Store, player: string, owed: Owed, value: number, arc: string | undefined, table: string): Promise<void> {
    const now = d.iso();
    const since = dayStart(Date.parse(now));
    const approved = owed.approvedWorth !== undefined && value <= owed.approvedWorth;
    const held = (await capsNow()) && !approved;
    const limits = held ? { player: { name: player, since, most: budgets.characterDay }, ...(arc ? { arc: { id: arc, most: budgets.arc } } : {}), agentDay: { since, most: budgets.agentDay } } : {};
    if (await store.raisePromise(owed.promise as number, value, limits, now)) return;
    throw new HeldPayment(`the loot table ${table} can make up to ${fmt(value)} credits' worth now, ${fmt(owed.reserved ?? 0)} was reserved for it when it was written, and ${held ? `the budgets (${player}'s day${arc ? `, the arc ${arc}` : ""}, the day of whoever it was promised for) have no room for the ${fmt(value - (owed.reserved ?? 0))} more` : "its promise is not held any more"}`, value);
  }

  /** A gift row as `recordGift` writes it, for a write inside one store step (`Store.atomically`). */
  function giftRow(player: string, item: GiftItem, state: Gift["state"], from: GiftFrom): Omit<Gift, "n"> {
    const by = from.giver ?? giver();
    return {
      ts: d.iso(),
      role: by.role,
      client: by.client,
      ...(by.agent ? { agent: by.agent } : {}),
      ...(by.person !== undefined ? { person: by.person } : {}),
      ...(by.approval !== undefined ? { approval: by.approval } : {}),
      player,
      kind: item.kind,
      ...(item.name ? { name: item.name } : {}),
      amount: item.amount,
      value: item.value ?? creditValue(item.kind, item.amount, item.name),
      source: from.source,
      ...(from.story ? { story: from.story } : {}),
      ...(from.arc ? { arc: from.arc } : {}),
      ...(from.phase !== undefined ? { phase: from.phase } : {}),
      ...(from.ref ? { ref: from.ref } : {}),
      state,
      text: from.text ?? "",
    };
  }

  /**
   * What a quest the service writes can pay above what was reserved for it (#392): a promise for the difference, made at
   * nothing and raised in one store step under the budgets' locks (the character's day, the arc's, and the day of whoever
   * asked for the chain or the story), or the quest is refused and nothing is sent. Its quest's promises take its place.
   */
  async function reserveRise(store: Store, player: string, asker: Giver, arc: string | undefined, rise: { ref: string; value: number }, what: string): Promise<void> {
    const now = d.iso();
    const since = dayStart(Date.parse(now));
    const n = await store.addGift(giftRow(player, { kind: "credits", amount: 0, value: 0 }, "promised", { source: "quest", ...(arc ? { arc } : {}), giver: asker, ref: rise.ref, text: `reserved for ${what}, above what was reserved before` }));
    const limits = { player: { name: player, since, most: budgets.characterDay }, ...(arc ? { arc: { id: arc, most: budgets.arc } } : {}), agentDay: { since, most: budgets.agentDay } };
    if (await store.raisePromise(n, rise.value, limits, now)) return;
    await store.dropPromises(rise.ref, now);
    throw new Refusal(`${what} is ${fmt(rise.value)} credits' worth above what was reserved for it, and the budgets (${player}'s day${arc ? `, the arc ${arc}` : ""}, the day of whoever asked for it) have no room for it: nothing was sent`);
  }

  /** The grant of an owed reward, as the service: its outcome, settled by the ledger. A held one is `held`, at its worth. Never throws. */
  async function payOwedGrant(player: string, r: ChronicleReward, from: GiftFrom, owed: Owed, signal?: AbortSignal): Promise<Outcome> {
    try {
      const out = await asService(() => grantNow(grantOf(player, r), signal, from, owed));
      return { delivery: out.delivery, ...(out.made ? { made: out.made } : {}) };
    } catch (err) {
      if (err instanceof HeldPayment) return { delivery: { status: "held", text: err.message, worth: err.worth } };
      // grantNow throws only what was refused before anything was sent
      return { delivery: { status: "none", text: err instanceof Error ? err.message : String(err) } };
    }
  }

  /**
   * What an owed reward's try that was sent came to, read by its request id and checked as an answer at once is
   * (`grantOutcome`: the character it names, ok or refused said). Undefined: no answer yet. Never throws.
   */
  async function readOwedResult(player: string, attempt: Attempt, signal?: AbortSignal): Promise<Outcome | undefined> {
    try {
      const ev = await grantResult(attempt.id, signal);
      if (!ev || !attempt.item) return undefined;
      const was: UnsettledGrant = { id: attempt.id, t: attempt.at, detail: attempt.detail ?? "", item: attempt.item, ...(attempt.loot ? { loot: attempt.loot } : {}) };
      const out = await grantOutcome(was, player, ev, signal);
      return { delivery: { ...out.delivery, text: [`request ${attempt.id} has a result: ${formatEvent(ev)}`, ...out.lines].join("\n") }, ...(out.made ? { made: out.made } : {}) };
    } catch {
      return undefined;
    }
  }

  /**
   * What a character earned and is owed (earned.ts, #392): each try owned by this process and marked sent before it
   * goes; paid through `grantNow` as the service, which settles nothing: the ledger settles the row and its promise in
   * one step. A refusal before anything was sent is a confirmed `none` (it is tried again later); a held one waits for
   * a person, at its worth.
   */
  const earned = createEarned({
    store: () => stories(),
    iso: () => d.iso(),
    newId: () => d.newId(),
    me: PROCESS,
    pay: (e, ticket, approved, signal) =>
      payOwedGrant(e.player, e.reward as ChronicleReward, e.from, { origin: e.origin, ticket, ...(e.from.promise !== undefined ? { promise: e.from.promise } : {}), ...(e.reserved !== undefined ? { reserved: e.reserved } : {}), ...(approved ? { approvedWorth: approved.worth } : {}) }, signal),
    reconcile: (e, attempt, signal) => readOwedResult(e.player, attempt, signal),
    log: async (e, text) => {
      if (e.from.story) await logToStory(e.from.story, "chronicle", text);
      else if (e.from.source === "arc" && e.from.arc) await (await stories()).addArcLog(e.from.arc, "payout", text, d.iso());
    },
    waiting: async (e, signal) => {
      const store = await stories();
      const player = e.player.toLowerCase();
      const key = `earned-notice:${player}`;
      const previous = await store.kvGet(key);
      const [lastLogin] = await store.events({ type: "login", player, limit: 1 });
      // The intake can deliver a login before its event is stored. Use its timestamp, shared by all services.
      const heard = sessions.of(player)?.split("#")[0] ?? "";
      const saved = lastLogin?.ts ?? "";
      const session = (heard > saved ? heard : saved) || "0";
      if (previous !== undefined && previous >= session) return;
      if (await store.kvSwap(key, previous, session)) {
        await sendTell(e.player, `Your reward is still owed. ${e.said ?? "The game gave nothing this time."}`, signal);
      }
    },
    park: async (e, reason, worth) => {
      await parkStoryStart?.({ tool: "grant", args: { action: "pay_owed", player: e.player, reward: e.origin, ...(worth !== undefined ? { worth } : {}) }, role: OPERATOR_ROLE, client: "service" }, `paying ${e.player} ${e.text} at ${worth !== undefined ? `${fmt(worth)} credits' worth` : "a worth not known"}: ${reason}`);
    },
  });

  /**
   * grant action=pay_owed (#392): pay what this character earned and is still owed now (history lists it under OWED
   * REWARDS), or the one `reward` names. One the game gave nothing for is tried again; one whose try's result is not
   * known has it read first and is never sent twice. One held for a person is released only by a person, under every
   * ruleset and role, for that one reward (`reward`) at the worth it waits at (`worth`), and no other: a call that names
   * none of them pays the rest and says what waits.
   */
  async function payOwed(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const player = playerArg(p.player);
    const one = p.reward === undefined || p.reward === null || p.reward === "" ? undefined : nameArg(p.reward, /^(?:chronicle|payout):[0-9]{1,30}:[0-9]{1,2}$/, "reward: an owed reward's id from history (OWED REWARDS), such as chronicle:700:0");
    const worth = p.worth === undefined || p.worth === null || p.worth === "" ? undefined : wholeIn(p.worth, "worth (the credits' worth a held reward waits at, from history)", 0, 2_000_000_000);
    const open = (await earned.list(player)).filter((e) => (one ? e.origin === one : true) && (e.state === "due" || e.state === "paying" || e.state === "held"));
    if (!open.length) return one ? `${player} is owed nothing as ${one}: it was paid, it lapsed, or it is not theirs` : `${player} is owed nothing now`;
    const held = open.filter((e) => e.state === "held");
    let approved: Approved | undefined;
    if (one && held.length === 1) {
      const h = held[0]!;
      if (h.heldWorth === undefined || worth !== h.heldWorth) throw new Refusal(`${one} waits for a person at ${h.heldWorth === undefined ? "a worth not known" : `${fmt(h.heldWorth)} credits' worth`} (${h.held ?? "held"})${h.heldWorth === undefined ? "" : `: a person releases it with grant action=pay_owed player=${player} reward=${one} worth=${h.heldWorth}`}`);
      // a person's decision under every ruleset and role, for this reward at this worth (#392)
      needsAPerson(`paying ${player} ${h.text} (${one}), held at ${fmt(h.heldWorth)} credits' worth: ${h.held ?? "held"}`);
      approved = { origin: h.origin, worth: h.heldWorth };
    } else if (worth !== undefined) throw new Refusal("worth is for one held reward: name it with reward");
    const payable = open.filter((e) => e.state !== "held" || e.origin === approved?.origin);
    const paid = await earned.pay(player, { origins: payable.map((e) => e.origin), ...(approved ? { approved } : {}), log: true }, signal);
    const lines = paid.map((x) => `${x.earned.origin}: ${x.earned.text}: ${paidWords(x.delivery)}`);
    for (const e of payable) if (!paid.some((x) => x.earned.origin === e.origin)) lines.push(`${e.origin}: ${e.text}: being paid now, not sent again`);
    for (const e of open) {
      if (e.state !== "held" || e.origin === approved?.origin) continue;
      lines.push(`${e.origin}: ${e.text}: waits for a person at ${e.heldWorth === undefined ? "a worth not known" : `${fmt(e.heldWorth)} credits' worth`} (${e.held ?? "held"}): released only by a person, with grant action=pay_owed player=${player} reward=${e.origin}${e.heldWorth === undefined ? "" : ` worth=${e.heldWorth}`}`);
    }
    return lines.join("\n");
  }

  /**
   * The grant itself, with what the game said typed (#392): `api.grant` answers its text. `owed`: an earned reward's
   * (earned.ts): sent as its ledger try's request, only once the try's sent mark is won, whose promise is its own and
   * whose loot is held to what was reserved for it; it settles nothing in the store (the ledger does, from `made`). A
   * grant by hand keeps its own claim, keyed by what it gives. Throws what is refused before anything is sent; once
   * sent, never throws: a result not known is `uncertain`.
   */
  async function grantNow(p: Record<string, unknown>, signal?: AbortSignal, from?: GiftFrom, owed?: Owed): Promise<{ text: string; delivery: Delivery; made?: Made }> {
      const player = playerArg(p.player);
      if (p.action !== undefined && p.action !== "give") throw new Refusal("action: give, pay_owed or clear_unsettled");
      const kind = p.kind;
      if (typeof kind !== "string" || !(GRANT_KINDS as readonly string[]).includes(kind)) {
        throw new Refusal(`kind must be one of ${GRANT_KINDS.join(", ")}`);
      }
      const k = kind as GrantKind;
      let name: string | undefined;
      if (k === "badge") {
        name = nameArg(p.name, SLOT_NAME, "kind=badge needs name: the badge's collection slot name (letters, digits, _), such as bdg_community_live_event; find it with find under datatables/collection");
        if (p.count !== undefined && p.count !== null && p.count !== "" && Number(p.count) !== 1) throw new Refusal("kind=badge: a badge is held once, so count is 1 or left out");
      } else if (k === "loot") {
        name = nameArg(p.name, LOOT_NAME, "loot name: table or table:column from catalog kind=loot");
      } else if (k !== "frog" && k !== "credits") {
        if (typeof p.name !== "string" || !ITEM_NAME.test(p.name.trim())) {
          throw new Refusal(`kind=${k} needs name: ${k === "template" ? "an object template path (object/…/x.iff)" : k === "xp" ? "the xp type" : `the ${k} name`} (letters, digits, _ . / : -); find names with catalog`);
        }
        name = p.name.trim();
        // the bare template makes a map with no tier (no min, max or mob): it cannot place its treasure (#400)
        if (k === "template" && name.toLowerCase().startsWith("object/tangible/treasure_map/")) {
          throw new Refusal("a treasure map is given as kind=static_item name=item_treasure_map_<tier> (item_treasure_map_1_10 … item_treasure_map_81_90, the tier of the character's level): the bare template has no tier and cannot place its treasure");
        }
      }
      if (k !== "loot" && p.level !== undefined) throw new Refusal("level is only for kind=loot");
      const lootLevel = p.level === undefined ? undefined : wholeIn(p.level, "loot level", 1, LEVEL_MAX);
      let count: number | undefined;
      if (k === "credits") {
        count = wholeIn(p.count, "count (the number of credits)", 1, 2_000_000_000);
      } else if (k === "xp") {
        count = wholeIn(p.count, "count (the amount of xp)", 1, 100_000_000);
      } else if ((ITEM_GRANTS as readonly string[]).includes(k)) {
        count = wholeIn(p.count, "count", 1, k === "loot" ? LOOT_COUNT_MAX : GRANT_ITEM_MAX, 1);
      }
      const item: GiftItem = { kind: k, ...(name ? { name } : {}), amount: count ?? 1 };
      const detail = `${k}${name ? ` ${name}` : ""}${count !== undefined ? ` x${count}` : ""} to ${player}`;
      const developer = !from && callerNow()?.role === DEVELOPER_NAME;
      const store = await stories();
      const key = grantKey(player, item);
      // an owed reward's promise is its own; a pick's is the choice's, which holds the most valuable option until it is paid
      const kept = from?.promise ?? owed?.promise;
      const was: UnsettledGrant = { id: owed ? owed.ticket.id : d.newId(), t: d.iso(), detail, item, ...(kept !== undefined ? { promise: kept } : {}) };
      let raw = JSON.stringify(was);
      activeGrants.add(was.id);
      try {
        // a grant by hand: an earlier one under this claim has its answer read first, and nothing is sent twice
        for (let tries = 0; !owed; tries++) {
          const earlier = await earlierTry(store, key, player, signal);
          if (earlier) {
            if (earlier.status === "uncertain" && !earlier.read) throw new Refusal(earlier.text);
            return { text: earlier.text, delivery: earlier };
          }
          if (await store.kvSwap(key, undefined, raw)) break;
          if (tries >= 8) throw new Refusal("the grant's claim kept changing, so nothing was sent");
        }
        let sending = false;
        /** A promise made here, because none was on record. */
        let promised: number | undefined;
        /** A loot roll rolled at another level than written, and why (#392): said with the result. */
        let note: string | undefined;
        try {
          if (k === "loot") {
            const checked = await loot.check(name!, signal);
            if (!("bound" in checked)) throw new Refusal(`loot ${name}: ${checked.why}`);
            const info = await verbs.bridgeInfo(signal);
            if (!info?.lootGrant || !hasVerb(info, "grant")) {
              const installed = info ? `the game runs ${bridgeName(info)}` : "the installed bridge could not be read";
              throw new Refusal(`a loot grant needs a game bridge that reports lootGrant=1 (${installed}). Nothing was given.`, 4);
            }
            const own = await levelOf(player, signal);
            const rule = await lootLevelRule(player, lootLevel, own, owed !== undefined);
            note = rule.note;
            const level = rule.level;
            const max = lootCountMax(name!, level, Object.keys(checked.bound.outcomes));
            if (item.amount > max) throw new Refusal("count: at most " + max + " rolls of " + name + " fit in one answer");
            // what the table can make now, from the same check whose outcomes the game is sent (allow): what is reserved,
            // and what an earned reward is held to, are this, never a price kept from before
            item.value = checked.bound.worth * item.amount;
            was.loot = { level, outcomes: checked.bound.outcomes };
            if (owed) {
              if (owed.reserved !== undefined && owed.promise !== undefined) {
                if (item.value > owed.reserved) await raiseReserved(store, player, owed, item.value, from?.arc, name!);
              } else if ((await capsNow()) && !(owed.approvedWorth !== undefined && item.value <= owed.approvedWorth)) {
                // nothing on record was reserved for it: what it can make now is not paid without a person
                throw new HeldPayment(`the loot table ${name} can make up to ${fmt(item.value)} credits' worth, and nothing was reserved for it when it was earned`, item.value);
              }
            }
          }
          if (!developer && name && (k === "static_item" || k === "template")) {
            if ((factoryOf(name) === "static_item") !== (k === "static_item")) throw new Refusal(`kind=${k} does not match ${name}; use the kind shown by catalog kind=fit`);
            await needObjectFit(name, "give", signal);
          }
          if (k === "credits" && item.amount > s.creditsCap && (await capsNow())) needsPerson(`${item.amount} credits to ${player} is above the cap of ${s.creditsCap}`);
          if ((ITEM_GRANTS as readonly string[]).includes(k) && item.amount > s.bulkCount && (await capsNow())) needsPerson(`${item.amount} objects to ${player} is a bulk grant (more than ${s.bulkCount})`);
          guardProtected(player, `a grant to ${player}`);
          if (!from) await holdToBudget(player, [{ what: "this grant", gifts: [item] }], undefined, signal);
          if (was.promise === undefined) {
            const promise = await recordGift(player, item, "promised", { ...from, source: from?.source ?? "tool", text: from?.text ?? detail, ref: `grant:${was.id}` });
            if (promise === undefined) throw new Refusal("the grant could not be recorded, so nothing was sent");
            was.promise = promise;
            promised = promise;
          }
          if (owed) {
            // the try is still this service's, and marked sent, in one store step (earned.ts): one that is not sends nothing
            if (!(await owed.ticket.sent({ detail, item: { ...item }, ...(was.loot ? { loot: was.loot } : {}), ...(promised !== undefined ? { promise: promised } : {}) }))) {
              throw new NotSent(`not sent: this reward's try (request ${was.id}) is not this service's any more: another service holds it now`);
            }
          } else {
            // marked sent before it goes: a claim without the mark was never sent, and is let go (earlierTry)
            was.sent = true;
            const reserved = JSON.stringify(was);
            if (!(await store.kvSwap(key, raw, reserved))) throw new Refusal("the grant claim changed, so nothing was sent");
            raw = reserved;
          }
          const method = k === "badge" ? "badge" : "grant";
          const params = k === "badge" ? { id: was.id, player, action: "grant", name } : { id: was.id, player, kind: k, name, count, level: was.loot?.level, allow: was.loot && Object.keys(was.loot.outcomes).join(",") };
          const undoable = (UNDOABLE_GRANTS as readonly string[]).includes(k);
          sending = true;
          const reply = await d.bridge(method, params, signal);
          if (!reply.ok) sending = false; // the bridge explicitly refused the request
          const sent = await sentResult(method, reply, { tool: "grant", player, detail, undoable, ...(was.loot ? { loot: {} } : {}) }, signal);
          const lines = [sent.text];
          if (note) lines.push(note);
          if (!sent.event) {
            const text = `${lines.join("\n")}\n${unsettledNote(was.id)}`;
            return { text, delivery: { status: "uncertain", text, request: was.id } };
          }
          const out = await grantOutcome(was, player, sent.event, signal, note);
          lines.push(...out.lines);
          if (!owed) await settleHand(store, key, raw, was, out);
          return { text: lines.join("\n"), delivery: { ...out.delivery, text: out.delivery.status === "none" ? out.delivery.text : lines.join("\n") }, ...(out.made ? { made: out.made } : {}) };
        } catch (e) {
          // sent, or its sending was begun and not refused for certain: its result is not known
          if (sending && !(e instanceof NotSent)) {
            const text = `${e instanceof Error ? e.message : String(e)}\n${unsettledNote(was.id)}`;
            return { text, delivery: { status: "uncertain", text, request: was.id } };
          }
          // nothing was sent: a grant by hand's claim and promise are let go; an owed reward's own promise stays for its
          // next try, and one made here is let go unless the ledger keeps it (its try was marked sent)
          if (!owed) {
            await settleGrantGift(store, was, 0);
            await store.kvSwap(key, raw, undefined);
          } else if (promised !== undefined && !sending) {
            const row = (await earned.list(player)).find((x) => x.origin === owed.origin);
            if (row?.from.promise !== promised) await store.settleGift(promised, "dropped", d.iso());
          }
          throw e;
        }
      } finally {
        activeGrants.delete(was.id);
      }
  }


  /**
   * grant action=clear_unsettled. A grant by hand: an explicit developer decision after reading the visible inventory;
   * an unreadable inventory keeps the claim. An owed reward's try whose result never came (#392): only a person's
   * recorded outcome moves it, under every ruleset and role: `given` (it is paid, its promise the given gift) or
   * `not_given` (it is owed again and paid at its next try). Without one it is never cleared: clearing it would pay it again.
   */
  async function clearUnsettledGrant(player: string, request: unknown, outcome: unknown, signal?: AbortSignal): Promise<string> {
    const id = nameArg(request, REQUEST_ID, "request: the unsettled request id from history");
    const owedTry = (await earned.list(player)).find((e) => e.state === "paying" && e.attempt?.id === id && e.attempt.sent);
    // the pick of a reward to choose whose try's result never came: the same rule (reward-choice.ts `decide`)
    const choiceTry = owedTry ? undefined : (await choices.unsettled(player)).find((line) => line.includes(`request ${id} `));
    if (choiceTry) {
      const role = callerNow()?.role;
      if (role !== DEVELOPER_NAME && role !== OPERATOR_ROLE) throw new Refusal("only a person, in the developer's mode or as the operator, records what a reward's try gave");
      if (outcome !== "given" && outcome !== "not_given") throw new Refusal(`request ${id} is the try of ${player}'s reward chosen, and its result is not known. It is never cleared without a person's record of what it gave: outcome=given (it is paid) or outcome=not_given (the choice is open again). Read the inventory first (inventory)`);
      needsAPerson(`recording that request ${id} for ${player} (the reward chosen) ${outcome === "given" ? "was given" : "gave nothing"}`);
      const by = callerNow()?.person ?? callerNow()?.role ?? "a person";
      const said = await choices.decide(player, id, outcome, by);
      if (!said) throw new Refusal(`request ${id} is not waiting for a record any more (its result arrived, or it is being read): see history`);
      record({ t: d.iso(), id: d.newId(), tool: "grant", player, detail: `recorded that request ${id} (the reward chosen) ${outcome === "given" ? "was given" : "gave nothing"}, by ${by}`, undoable: false, ok: true });
      return said;
    }
    if (owedTry) {
      const role = callerNow()?.role;
      if (role !== DEVELOPER_NAME && role !== OPERATOR_ROLE) throw new Refusal("only a person, in the developer's mode or as the operator, records what an owed reward's try gave");
      if (outcome !== "given" && outcome !== "not_given") {
        throw new Refusal(`request ${id} is the try of ${player}'s owed reward ${owedTry.origin} (${owedTry.text}), and its result is not known. It is never cleared without a person's record of what it gave: outcome=given (it is paid) or outcome=not_given (it is owed again and paid at its next try). Read the inventory first (inventory)`);
      }
      needsAPerson(`recording that request ${id} for ${player} (${owedTry.text}, the owed reward ${owedTry.origin}) ${outcome === "given" ? "was given" : "gave nothing"}`);
      const by = callerNow()?.person ?? callerNow()?.role ?? "a person";
      const moved = await earned.decide(player, id, outcome, by);
      if (!moved) throw new Refusal(`request ${id} is not waiting for a record any more (its result arrived, or it is being read): see history`);
      record({ t: d.iso(), id: d.newId(), tool: "grant", player, detail: `recorded that request ${id} (${owedTry.text}) ${outcome === "given" ? "was given" : "gave nothing"}, by ${by}`, undoable: false, ok: true });
      await logOwed(moved, `${moved.text} for ${player}: ${by} recorded that request ${id} ${outcome === "given" ? "was given: it is paid" : "gave nothing: it is owed again"}`);
      return outcome === "given" ? `recorded: request ${id} gave ${owedTry.text}; it is paid, and its promise is the given gift` : `recorded: request ${id} gave nothing; ${owedTry.text} is owed again, and paid at its next try (the next login, or grant action=pay_owed)`;
    }
    if (outcome !== undefined && outcome !== null && outcome !== "") throw new Refusal("outcome is for an owed reward's try (history, OWED REWARDS); a grant by hand is cleared after its inventory is read");
    if (callerNow()?.role !== DEVELOPER_NAME) throw new Refusal("only the developer's mode can clear an unsettled grant");
    const store = await stories();
    const row = (await store.kvPrefix(grantPrefix(player))).find(({ v }) => (JSON.parse(v) as UnsettledGrant).id === id);
    if (!row) throw new Refusal(`no unsettled grant ${id} for ${player}`);
    if (activeGrants.has(id)) throw new Refusal(`grant ${id} is still in progress`);
    activeGrants.add(id);
    try {
      const was = JSON.parse(row.v) as UnsettledGrant;
      const inventory = await readVerb("inventory", { player }, signal);
      const visible = /inventory (\d+) item\(s\):(.*)/.exec(inventory);
      if (!visible) throw new Refusal(`the game's inventory reply for ${player} could not be read; grant ${id} still stands`);
      const items = [...(visible[2] ?? "").matchAll(/ (\d+)=(\S+)/g)];
      const matching = items.filter((item) => was.loot ? Object.hasOwn(was.loot.outcomes, item[2] ?? "") : item[2] === was.item.name).map((item) => item[1]);
      const read = `read back: ${player}'s inventory reports ${visible[1]} item(s), ${items.length} listed${was.item.name ? `; ${matching.length} match ${was.loot ? "the table’s possible outcomes" : was.item.name}${matching.length ? ` (ids ${matching.join(", ")})` : ""}` : ""}. Delivery remains unknown from this inventory.`;
      const result = await grantResult(id, signal);
      if (result && (!was.loot || lootDelivery(was.item.name!, was.item.amount, was.loot, result.ok, result.detail, result.objects))) return `${read}\n${(await finishLateGrant(store, row, was, player, result, signal)).text}`;
      if (await store.kvGet(row.k) !== row.v) throw new Refusal(`grant ${id} changed while the inventory was read; ${read}`);
      await settleGrantGift(store, was, 0);
      if (!(await store.kvSwap(row.k, row.v, undefined))) throw new Refusal(`grant ${id} changed while the promise was released; ${read}`);
      record({ t: d.iso(), id: d.newId(), tool: "grant", player, detail: `cleared unsettled grant ${id}. ${read}`, undoable: false, ok: true });
      return `${read}\ncleared unsettled grant ${id}; its outstanding promise was released. Nothing was sent to the game.`;
    } finally {
      activeGrants.delete(id);
    }
  }

  /** A line in the log an owed reward's row says (its story's or its arc's). */
  async function logOwed(e: Earned, text: string): Promise<void> {
    try {
      if (e.from.story) await logToStory(e.from.story, "chronicle", text);
      else if (e.from.source === "arc" && e.from.arc) await (await stories()).addArcLog(e.from.arc, "payout", text, d.iso());
    } catch {
      // the record of the decision is the journal's line
    }
  }

  /**
   * The quest after a completed chronicle (#392): written once. The one process that moves its stage from `due` to
   * `starting` writes it; `started` or `failed` is recorded after. A start whose result is not known (the service stopped
   * while it was being written) is never written again by itself: the game may have it already. Never throws.
   */
  async function startNext(oid: string, signal?: AbortSignal): Promise<string> {
    const key = `chronicle:${oid}`;
    let record: ChronicleRecord | undefined;
    try {
      const store = await stories();
      for (let i = 0; i < 8 && !record; i++) {
        const raw = await store.kvGet(key);
        if (!raw) return "";
        const r = JSON.parse(raw) as ChronicleRecord;
        if (!r.spec.then || r.next?.stage !== "due") return "";
        if (await store.kvSwap(key, raw, JSON.stringify({ ...r, next: { stage: "starting", since: d.iso(), by: PROCESS } }))) record = r;
      }
      if (!record?.spec.then) return "";
      const then = record.spec.then;
      let text: string;
      let stage: "started" | "failed";
      try {
        const open = record.story ? (await store.getStory(record.story))?.status === "open" : false;
        const arcRunning = record.arc ? (await store.getArcRun(record.arc))?.state === "running" : false;
        await asService(() => api.chronicle({ ...then, action: "create", player: record!.player, ...(open ? { story: record!.story } : {}), ...(arcRunning ? { arc: record!.arc } : {}) }, signal, record!.asker, undefined, undefined, { then: THEN_REF(oid) }));
        stage = "started";
        text = `the next quest was started: "${then.title}"`;
      } catch (e) {
        stage = "failed";
        text = `the next quest, "${then.title}", could NOT be started: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        // what was reserved for it is let go: its own promises took its place when it was written
        await store.dropPromises(THEN_REF(oid), d.iso());
      }
      await nextStage(oid, stage, text);
      return `; ${text}`;
    } catch (e) {
      console.error(`[swg-gamemaster] the quest after chronicle ${oid} was not handled: ${e instanceof Error ? e.message : String(e)}`);
      return "";
    }
  }

  /** Record where a chronicle's next quest ended, and take it out of the clock's index. */
  async function nextStage(oid: string, stage: "started" | "failed", text: string): Promise<void> {
    const store = await stories();
    const key = `chronicle:${oid}`;
    for (let i = 0; i < 8; i++) {
      const raw = await store.kvGet(key);
      if (!raw) break;
      const r = JSON.parse(raw) as ChronicleRecord;
      if (await store.kvSwap(key, raw, JSON.stringify({ ...r, next: { stage, since: d.iso(), text } }))) break;
    }
    await store.kvDelete(CHAIN_ROW(oid));
  }

  /**
   * Every minute, find characters in the world with rewards ready for the clock or a reward window to open.
   * Each payment claim checks its retry deadline, and each window opening checks whether the clock may offer it.
   */
  async function payOnline(signal?: AbortSignal): Promise<number> {
    let n = 0;
    try {
      const owed = await earned.duePlayers();
      const windows = await choices.clockPlayers();
      const who = new Map<string, string>();
      for (const p of [...owed, ...windows]) if (!who.has(p.toLowerCase())) who.set(p.toLowerCase(), p);
      for (const player of who.values()) {
        const reply = await d.bridge("whois", { player }, signal).catch(() => undefined);
        if (!(reply?.ok === true && /online=1/.test(reply.text))) continue;
        n += (await earned.pay(player, { clock: true }, signal)).length;
        n += await choices.reopen(player, "clock", signal);
      }
    } catch (e) {
      console.error(`[swg-gamemaster] what characters in the world are owed could not be paid by the clock: ${e instanceof Error ? e.message : String(e)}`);
    }
    return n;
  }

  /**
   * The clock's part of chained quests (#392): a next quest still `due` a minute after its chronicle completed (the
   * process that completed it stopped) is written now; one `starting` for longer than five minutes is not known to have
   * been written, and is recorded failed with nothing sent again. Returns how many moved. Never throws.
   */
  async function sweepChains(signal?: AbortSignal): Promise<number> {
    let moved = 0;
    try {
      const store = await stories();
      const nowMs = Date.parse(d.iso());
      for (const { k } of await store.kvPrefix("chain:")) {
        const oid = k.slice("chain:".length);
        const raw = await store.kvGet(`chronicle:${oid}`);
        const r = raw ? (JSON.parse(raw) as ChronicleRecord) : undefined;
        if (!r?.next || r.next.stage === "started" || r.next.stage === "failed") {
          await store.kvDelete(k);
          continue;
        }
        const age = nowMs - Date.parse(r.next.since);
        if (r.next.stage === "due" && age > CHAIN_DUE_MS) {
          const said = await startNext(oid, signal);
          if (said) {
            moved++;
            await logToStory(r.story, "chronicle", `"${r.spec.title}" was complete${said}`);
          }
        } else if (r.next.stage === "starting" && age > CHAIN_STALE_MS) {
          const text = `the next quest, "${r.spec.then?.title ?? "?"}", was being written when the service stopped: whether the game has it is not known, and it is NOT written again by itself`;
          await store.dropPromises(THEN_REF(oid), d.iso());
          await nextStage(oid, "failed", text);
          await logToStory(r.story, "chronicle", `"${r.spec.title}": ${text}`);
          moved++;
        }
      }
    } catch (e) {
      console.error(`[swg-gamemaster] the chained quests were not swept: ${e instanceof Error ? e.message : String(e)}`);
    }
    return moved;
  }

  /** Are a grant's new objects in the character's inventory now (#557): the bridge's inventory lists the first 60. */
  async function inventoryReadBack(player: string, ids: readonly string[], signal?: AbortSignal, kind = "new"): Promise<string> {
    try {
      const text = await readVerb("inventory", { player: playerArg(player) }, signal);
      const listed = /inventory (\d+) item\(s\):(.*)/.exec(text);
      if (!listed) return `read back: ${player}'s inventory answered in words this server does not read, so where the ${ids.length} ${kind} object(s) are is not known`;
      const have = new Set([...(listed[2] ?? "").matchAll(/(\d+)=/g)].map((m) => m[1]));
      const there = ids.filter((id) => have.has(id));
      const missing = ids.filter((id) => !have.has(id));
      const more = Number(listed[1]) > 60;
      if (!missing.length) return `read back: all ${ids.length} ${kind} object(s) are in ${player}'s inventory (${ids.join(", ")})`;
      return `read back: ${there.length} of ${ids.length} ${kind} object(s) are in ${player}'s inventory; ${missing.join(", ")} ${more ? "are not among the first 60 objects the game lists, so where they are is not known" : "are not there (moved, used or destroyed since)"}`;
    } catch (e) {
      return `read back: ${player}'s inventory could not be read (${(e instanceof Error ? e.message : String(e)).slice(0, 160)}), so whether the ${ids.length} ${kind} object(s) arrived is not known`;
    }
  }

  /**
   * Something given through the game's own systems rather than by grant (#510, #543): a quest granted or completed (what
   * its tables say the game pays), a badge, a collection's slots. Held to the reward table and the budgets before it is
   * sent, as a grant is, and recorded as given once the game did not refuse it. `unknown`: what it pays that the service
   * cannot read. A ground quest with an unknown payout waits for a person.
   */
  async function givenByTheGame(player: string, items: readonly GiftItem[], unknown: readonly string[], what: string, send: () => Promise<string>, signal?: AbortSignal): Promise<string> {
    // the table and the budgets first (a grant by hand the ruleset holds waits there too), then what cannot be read
    await holdToBudget(player, [{ what, gifts: [...items] }], undefined, signal);
    if (unknown.length && await capsNow()) needsPerson(`${what} for ${player} pays what this server cannot read: ${unknown.join("; ")}`);
    const out = await send();
    if (!/^result: \S+ \S+ \S+ FAILED\b/m.test(out)) for (const item of items) await recordGift(player, item, "given", { source: "tool", text: what });
    return out;
  }

  /**
   * What creatures placed for a player may pay them when killed (GM bridge 10, #566), held before anything is sent: their
   * combat experience (`xp=stock`) at a bound from the game's own table, and with `loot=stock` their own loot, which no
   * table bounds, so it waits for a person while the ruleset holds caps. A story's own scene (the service) was approved
   * with the story and is not held again; with the caps off nothing is held. Returns the experience bound to record once
   * the creatures stand (none when nothing was held: the stock loot the game attached is recorded all the same).
   */
  async function holdCreaturePay(player: string, count: number, mobile: string, level: number | "player" | undefined, pay: Payout, signal?: AbortSignal): Promise<GiftItem[]> {
    if (pay.loot === "stock") {
      const { rule, label } = await stockLootNow();
      if (rule === "refused") throw new Refusal(stockLootPlacementWords(label));
      if (rule === "person" && !isService()) needsAPerson(`${count} x ${mobile} for ${player} drop their own loot: ${STOCK_LOOT_UNKNOWN}`);
    }
    if (pay.xp === "none" && pay.loot === "none") return [];
    // A story's own scene was approved with the story. The current ruleset can still refuse stock loot above.
    if (isService() || !(await capsNow())) return [];
    const playerLevel = await levelOf(player, signal);
    // "player": placed at the character's own level; unknown (or a toughness above it): the table's top row
    const creature = level === "player" ? playerLevel : level;
    const xpPerKill = pay.xp === "stock" ? combatXpBound(creature, playerLevel, await nativeXpRates(player, signal)) : 0;
    const gifts = creatureGifts(count, pay, xpPerKill, mobile);
    await holdToBudget(player, [{ what: `what ${count} x ${mobile} pay ${player} when killed (${payoutWords(pay)})`, gifts, budgetOnly: true }], undefined, signal);
    return gifts.filter((g) => g.kind === "xp");
  }

  /**
   * After creatures stood: the experience bound, and the stock loot the game said it attached (the result's `stock=`), go
   * into the record as given, since the game reports no kill. A note for the answer: a payout the game did not answer as
   * asked, or what stock loot it attached.
   */
  async function recordCreaturePay(player: string, mobile: string, pay: Payout, held: readonly GiftItem[], asked: number, sent: { ok?: boolean; detail?: string; id?: string }, what: string, method: "spawn" | "scene"): Promise<string> {
    if (sent.ok !== true) return "";
    const { head, paid } = splitPaid(sent.detail ?? "");
    // a partial spawn records the bound of the creatures the game placed, not of those asked for (#566)
    const xp = xpForPlaced(held, asked, placedCount(head, mobile) ?? asked, mobile);
    const loot = paid?.stock ? stockGifts(paid.stock, mobile) : [];
    for (const item of [...xp, ...loot]) await recordGift(player, item, "given", { source: "tool", text: `${what} (at most, if every one is killed)`, ...(sent.id ? { ref: `${method}:${sent.id}` } : {}) });
    const off = paidMismatch(pay, paid);
    return off ? `NOTE: ${off}` : paid?.stock ? stockWords(paid.stock) : "";
  }

  /**
   * What a ground quest pays, from the game's tables (#543): what cannot be read is said in `unknown`. A quest whose tables
   * cannot be read is counted as one quest (#391), so that the budgets and a grant by hand the ruleset holds still see it.
   */
  async function questPaid(name: string, player: string, signal?: AbortSignal): Promise<{ items: GiftItem[]; unknown: string[] }> {
    const read = await questItems.payout(name, signal).catch(() => undefined);
    if (!read) return { items: [{ kind: "quest", name, amount: 1 }], unknown: [`the game's tables of quest/${name} cannot be read`] };
    const rates = read.paid.some((p) => p.kind === "xp") ? await nativeXpRates(player, signal) : undefined;
    const items = read.paid.map((p) => p.kind === "xp" && rates ? { ...p, amount: groundXp(p.amount, p.name, rates) } : p)
      .filter((p) => p.amount > 0);
    if (read.unknown.length && !items.length) items.push({ kind: "quest", name, amount: 1 });
    return { items, unknown: read.unknown };
  }

  const xpItems = (xp: { amount: number }): GiftItem[] => xp.amount > 0 ? [{ kind: "xp", name: GAME_QUEST_XP, amount: xp.amount }] : [];
  const nativeQuestXp = (title: string, xp: { amount: number }) => ({ what: `the game's own experience for completing "${title}"`, gifts: xpItems(xp), budgetOnly: true });

  async function storyQuestPayouts(player: string, plan: Plan, title: string, signal?: AbortSignal) {
    const quests = everyQuest(plan);
    const [tables, rates] = await Promise.all([readChronicleXpTables(d, signal), nativeXpRates(player, signal)]);
    const bounds = quests.map((q) => {
      const { tasks } = chronicleSpec({ ...q, tasks: questTasks(q), by: plan.by }, 0, false, tables.relics);
      return chronicleXp(tasks, tables.relics, tables.tierOne, rates);
    });
    // a loot reward counts at its table's worth per roll, read as grant kind=loot reads it (#392)
    const worth = await lootWorth(planLootNames(plan), signal);
    const payouts = quests.flatMap((q, i) => [{ what: `the quest "${q.title}" of the story "${title}"`, gifts: rewardGifts(q.rewards, worth), options: pickOptions(q.choose, worth) }, nativeQuestXp(q.title, bounds[i]!)]);
    return { payouts, bounds };
  }

  async function holdUnknownChronicleXp(bounds: readonly { unknown: string[] }[]): Promise<void> {
    const unknown = [...new Set(bounds.flatMap((xp) => xp.unknown))];
    if (unknown.length && await capsNow()) needsPerson(`the Chronicle experience bound cannot be proved: ${unknown.join("; ")}`, ["native-xp"]);
  }

  let parkStoryStart: Approvals["park"] | undefined;
  /** The roles' per-call decision for a call the service makes by itself about one character (set by main.ts; #396). */
  let serviceCheck: ((tool: string, args: Record<string, unknown>, player: string, signal?: AbortSignal) => Promise<string | undefined>) | undefined;
  /** Why the service may make no call of this tool by itself now: a person switched it off for the Game master (set by main.ts). */
  let serviceOff: ((tool: string, signal?: AbortSignal) => Promise<string | undefined>) | undefined;
  let refreshStoryCaller: ((saved: Caller, signal?: AbortSignal) => Promise<Caller>) | undefined;
  async function checkStoryStart(content: Content, plan: Plan, player: string, queued?: StoryStart, signal?: AbortSignal) {
    const args = { action: "start", plan: content.id, player };
    const saved = queued ? JSON.parse(queued.caller) as Caller : undefined;
    const current = saved && (await refreshStoryCaller?.(saved, signal) ?? saved);
    const caller = current ? { ...current, passed: [] as string[], reasonKeys: undefined } : callerNow();
    const check = async () => {
      if (queued) guardProtected(player, `a story for ${player}`);
      const arcs = await arcsNaming(await stories(), content.id);
      const arc = queued?.arc ?? arcs[0]?.arc.id;
      for (const named of arcs) {
        await heldToWho(named.arc, player, `starting "${content.title}", a story of phase ${named.index + 1} "${named.phase.title}" of`, "The story was not started.", signal);
      }
      const { payouts, bounds } = await storyQuestPayouts(player, plan, content.title, signal);
      const limits = await holdToBudget(player, payouts, arc, signal, queued, true);
      await holdUnknownChronicleXp(bounds);
      // A person who approved a reason when it was queued did not approve a different reason at login.
      if (saved?.person !== undefined) {
        const keys = (by: Caller, reason: string) => by.reasonKeys?.[reason] ?? [reason];
        const approved = new Set(saved.passed.flatMap((reason) => keys(saved, reason)));
        const changed = caller?.passed.filter((reason) => keys(caller, reason).some((key) => !approved.has(key))) ?? [];
        if (changed.length) throw new NeedsApproval(`a queued story needs a new decision at login: ${changed.join("; ")}`);
      }
      return { arc, value: totalValue(payouts.flatMap(worstCase)), giver: giver(), limits };
    };
    const cost = saved && caller ? await asCaller(caller, check) : await check();
    const identity: Caller = caller ?? { tool: "story", args, role: "gamemaster", client: "", policy: "risky", passed: [] };
    return {
      giver: cost.giver,
      limits: cost.limits,
      reservation: { player, plan: content.id, version: content.version, ts: d.iso(), role: identity.role, client: identity.client, agent: identity.agent?.id,
        caller: JSON.stringify({ ...identity, args }), value: cost.value, arc: cost.arc },
    };
  }

  /** The reply must be OK; an ERROR means nothing was done. */
  function accepted(method: string, reply: BridgeReply): void {
    if (!reply.ok) throw new Refusal(`the bridge refused ${method}: ${reply.text || "no reason given"}`, 4);
  }

  function applyResult(entry: JournalEntry, ev: AgentEvent | undefined): void {
    if (!ev || (entry.loot && !entry.loot.drops)) return;
    entry.ok = ev.ok !== false;
    if (ev.objects?.length) entry.objects = ev.objects;
  }

  /** Send an async verb, wait for its result, journal it, describe it. */
  async function asyncVerb(
    method: BridgeMethod,
    params: Record<string, string | number | undefined>,
    entry: Omit<JournalEntry, "t" | "id">,
    signal?: AbortSignal,
    /** What the result means, in a sentence, for a verb whose answers are read (the countdown bar). */
    meaning?: (ev: AgentEvent) => string,
  ): Promise<string> {
    return (await sentVerb(method, params, entry, signal, meaning)).text;
  }

  /**
   * asyncVerb with what the game's result said, typed (#543): whether it was done, and the objects it reported. The
   * answer's text carries names and titles a plan or a model wrote, so an object id is read from here, never from it.
   */
  async function sentVerb(
    method: BridgeMethod,
    params: Record<string, string | number | undefined>,
    entry: Omit<JournalEntry, "t" | "id">,
    signal?: AbortSignal,
    meaning?: (ev: AgentEvent) => string,
  ): Promise<Placed> {
    // sent again, with a new id, when the game refused it for want of the lease (bridge 10)
    const resend = () => {
      const { id: _id, ...again } = params;
      return d.bridge(method, again, signal);
    };
    return sentResult(method, await d.bridge(method, params, signal), entry, signal, meaning, resend, params);
  }

  async function sentResult(
    method: BridgeMethod,
    first: BridgeReply,
    entry: Omit<JournalEntry, "t" | "id">,
    signal?: AbortSignal,
    meaning?: (ev: AgentEvent) => string,
    resend?: () => Promise<BridgeReply>,
    params: Record<string, unknown> = {},
  ): Promise<Placed & { event?: AgentEvent }> {
    let reply = first;
    accepted(method, reply);
    let e = record({ t: d.iso(), id: reply.id, ...entry });
    // Loot settles after three seconds, plus dispatch and event polling.
    const waitMs = entry.loot ? Math.max(s.resultWaitMs, 4500) : s.resultWaitMs;
    let ev = await d.waitResult(reply.id, waitMs, signal);
    applyResult(e, ev);
    // bridge 10: a game server with no lease refuses what would be placed (scene, prop, spawn), in its exact words
    // (lease.ts LEASE_GATED). The lease is recovered once and the call sent once more, with a new id; a second refusal is
    // reported as it is, with the sentence that says why. Any other refusal is reported as it came.
    let lapsed = false;
    if (ev?.ok === false && leaseRefused(method, params, "result", ev.detail) && d.recoverLease) {
      lapsed = true;
      if (resend && (await d.recoverLease(signal).catch(() => false))) {
        reply = await resend();
        accepted(method, reply);
        e = record({ t: d.iso(), id: reply.id, ...entry });
        ev = await d.waitResult(reply.id, waitMs, signal);
        applyResult(e, ev);
        lapsed = ev?.ok === false && leaseRefused(method, params, "result", ev.detail);
      }
    }
    const lines = [`${method} ${reply.id} accepted: ${entry.detail}`];
    if (lapsed) lines.push(LEASE_LAPSED);
    if (ev) lines.push(`result: ${formatEvent(ev)}`);
    if (ev && meaning) lines.push(meaning(ev));
    else if (!ev) {
      lines.push(
        `no result within ${Math.round(waitMs / 1000)} s; it may still arrive (events types=result, journal).` +
          (entry.undoable && !entry.loot ? " undo looks the objects up in the events file when it runs." : ""),
      );
    }
    if (entry.loot) lines.push("journalled");
    else if (entry.undoable) lines.push(e.ok === false ? "journalled (failed, nothing to undo)" : `journalled; undo with undo id=${reply.id}`);
    else lines.push("journalled (not undoable)");
    return { text: lines.join("\n"), id: reply.id, ...(ev ? { ok: ev.ok !== false, event: ev } : {}), ...(ev?.detail ? { detail: ev.detail } : {}), objects: ev && ev.ok !== false ? (ev.objects ?? []) : [] };
  }

  /** What a call that fills `out` answered (#543): the caller reads the typed result there. */
  const into = (out: Partial<Placed> | undefined, placed: Placed): string => {
    if (out) Object.assign(out, placed);
    return placed.text;
  };

  /**
   * Whom an actor was placed for, and the story it serves (#543): undefined for an actor no scene of this server placed,
   * one whose minutes are over, and one placed in an earlier run of the game (an object id is reused after a restart). A
   * row that no longer stands is removed.
   */
  async function actorPlaced(oid: string, signal?: AbortSignal): Promise<ActorRow | undefined> {
    const store = await stories();
    const kept = await store.kvGet(ACTOR_KEY(oid));
    if (!kept) return undefined;
    let row: ActorRow;
    try {
      row = JSON.parse(kept) as ActorRow;
    } catch {
      row = { player: "", scene: "", until: "" };
    }
    const boot = await d.gameBoot?.(signal).catch(() => undefined);
    const sameRun = row.boot === boot || (row.boot !== undefined && boot !== undefined && sameGame(row.boot, boot));
    if (row.player && sameRun && Date.parse(row.until) > Date.parse(d.iso())) return row;
    await store.kvDelete(ACTOR_KEY(oid)).catch(() => undefined);
    return undefined;
  }

  /** The actors taken out of the game (defeated, expired, destroyed): their rows go with them (#543). */
  async function forgetActors(oids: readonly string[]): Promise<void> {
    try {
      const store = await stories();
      for (const oid of oids) await store.kvDelete(ACTOR_KEY(oid));
    } catch (e) {
      console.error(`[swg-gamemaster] the rows of actors ${oids.join(",")} were not removed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Send a verb that only reads, wait for its result and return the text. Not journalled. */
  async function readVerb(method: BridgeMethod, params: Record<string, string | number | undefined>, signal?: AbortSignal, noResult?: string): Promise<string> {
    const reply = await d.bridge(method, params, signal);
    accepted(method, reply);
    const ev = await d.waitResult(reply.id, s.resultWaitMs, signal);
    if (!ev) {
      if (noResult) throw new Refusal(noResult, 4);
      return `${method} ${reply.id} accepted, but no result within ${Math.round(s.resultWaitMs / 1000)} s; look for it with events types=result`;
    }
    if (ev.ok === false) throw new Refusal(ev.detail || `${method} failed`, 4);
    return ev.detail ?? "";
  }

  /**
   * narrate how=timer and how=timer_close: the game's countdown bar (issue #396; bridge 9). One bar a player: the game
   * closes the open one before it opens another, and closes a bar at zero itself. Nothing is kept here: the bar is not
   * shown again after a logout, and the caller shows it again with elapsed.
   */
  async function countdown(player: string, how: "timer" | "timer_close", p: Record<string, unknown>, signal?: AbortSignal, out?: { timer?: TimerAnswer; close?: CloseAnswer; held?: { lease: string; pid?: string } }): Promise<string> {
    if (how === "timer_close") {
      const page = p.page === undefined || p.page === null || p.page === "" ? undefined : nameArg(typeof p.page === "number" ? String(p.page) : p.page, TIMER_PAGE, "page: the page id narrate how=timer answered (a whole number), or leave it out to close whatever bar is open");
      await verbs.need("timer_close", signal);
      return asyncVerb("timer_close", { player, page }, { tool: "narrate", player, detail: `countdown bar closed for ${player}${page ? ` (page ${page})` : ""}`, undoable: false }, signal, (ev) => closeSentence((out ? (out.close = readClose(ev.ok !== false, ev.detail ?? "")) : readClose(ev.ok !== false, ev.detail ?? "")), player));
    }
    if (p.title !== undefined && p.title !== null && p.title !== "") throw new Refusal("title: the countdown bar has no title; say in text what the seconds count");
    const prompt = oneLine(p.text, "text (the bar's prompt)", NARRATE_MAX.timer);
    const text = oneLine(prompt.replace(/[:\s]+$/, ""), "text (the bar's prompt)", NARRATE_MAX.timer);
    const seconds = wholeIn(p.seconds, "seconds (the bar's whole time)", 1, TIMER_SECONDS_MAX);
    const elapsed = wholeIn(p.elapsed, "elapsed (the seconds already gone)", 0, seconds - 1, 0);
    await verbs.needAnswer("narrate how=timer", "narrateTimer", signal);
    // bridge 10: the bar closes at the end of the lease it was opened under, so it opens only while the lease is held
    const held = await verbs.windowLease(player, signal);
    if (out && held) out.held = { lease: held.lease, ...(held.pid !== undefined ? { pid: held.pid } : {}) };
    const detail = `countdown bar for ${player}, ${seconds} s${elapsed ? ` (${elapsed} s already gone)` : ""}: ${text.length > 120 ? `${text.slice(0, 120)}…` : text}`;
    return asyncVerb("narrate", { player, how, text, seconds, elapsed }, { tool: "narrate", player, detail, undoable: false }, signal, (ev) => {
      const timer = readTimer(ev.ok !== false, ev.detail ?? "");
      if (out) out.timer = timer;
      // the game opened nothing: a handback clean runs, or the game server holds no live lease (bridge 10), said in one sentence
      const said = (ev.detail ?? "").trim();
      if (ev.ok === false && (said.endsWith(HANDBACK_CLEANING) || saysNoLeaseWindow(said))) return verbs.windowRefusal(player, said, held?.where);
      return timerSentence(timer, player);
    });
  }

  interface EvalRun {
    id: string;
    cls: string;
    compiled: boolean;
    /** undefined: accepted, but no result within the wait. */
    ok?: boolean;
    text: string;
  }

  /**
   * Write e_<id>.java into the container's dsrc (stdin, never a shell string),
   * compile it into the data dir, run it through the bridge's eval method, and
   * prune old evals. With a player it runs on the player's server (self = the
   * player) and the outcome comes as a result event; without, it runs in
   * console context (self = null) and the reply carries the outcome.
   */
  async function runEval(
    code: string,
    o: { mode: EvalMode | "undo"; player?: string; args: Record<string, string>; undoes?: string },
    signal?: AbortSignal,
  ): Promise<EvalRun> {
    const id = d.newId();
    const cls = evalClassName(id);
    const file = `${d.scriptDirs.src}/${EVAL_PACKAGE_DIR}/${cls}.java`;
    const note = `eval ${id} mode=${o.mode}${o.player ? ` player=${o.player}` : " console context"}${o.undoes ? ` undoes ${o.undoes}` : ""}`;
    const prune = () =>
      d.exec(["sh", "-c", PRUNE_SH, "sh", `${d.scriptDirs.src}/${EVAL_PACKAGE_DIR}`, `${d.scriptDirs.data}/${EVAL_PACKAGE_DIR}`, String(s.evalKeep)], { allowFail: true }).catch(
        () => undefined,
      );
    await d.exec(["sh", "-c", WRITE_SH, "sh", file], { input: evalSource(cls, code, note) }, signal);
    const c = await d.exec(["sh", "-c", JAVAC_SH, "sh", d.scriptDirs.data, d.scriptDirs.src, file], { allowFail: true, timeoutMs: COMPILE_TIMEOUT_MS }, signal);
    if (c.code !== 0) {
      await prune();
      const out = compileErrors(`${c.stdout}\n${c.stderr}`, cls);
      return { id, cls, compiled: false, ok: false, text: out || `javac exited ${c.code} with no output` };
    }
    try {
      const reply = await d.bridge("eval", { id, class: cls, player: o.player, ...o.args }, signal);
      if (!o.player) return { id, cls, compiled: true, ok: reply.ok, text: mapLines(unescapeReply(reply.text), cls) };
      if (!reply.ok) return { id, cls, compiled: true, ok: false, text: `the bridge refused eval (nothing ran): ${reply.text || "no reason given"}` };
      const ev = await d.waitResult(id, s.resultWaitMs, signal);
      if (!ev) {
        return {
          id,
          cls,
          compiled: true,
          text: `no result within ${Math.round(s.resultWaitMs / 1000)} s; it may still arrive (events types=result, journal)`,
        };
      }
      return { id, cls, compiled: true, ok: ev.ok !== false, text: mapLines(ev.detail ?? "", cls) };
    } finally {
      await prune();
    }
  }

  /** A method body that only reads, compiled once in the game's script folder and then run on a planet's own game server. */
  interface Reader {
    /** What it is, for a message: "map reader". */
    what: string;
    body: string;
    note: string;
  }
  const MAP_READER: Reader = { what: "map reader", body: MAP_EVAL_BODY, note: "the planet's map, read by swg-gamemaster" };
  const XP_RATE_READER: Reader = { what: "quest experience rate reader", body: XP_RATE_BODY, note: "the native quest experience multipliers" };
  async function nativeXpRates(player: string, signal?: AbortSignal) {
    try {
      const cls = await readerClass(XP_RATE_READER, signal);
      const id = d.newId();
      const reply = await d.bridge("eval", { id, class: cls, player, xp_rates: "1" }, signal).catch(() => undefined);
      if (reply?.ok) {
        const result = await d.waitResult(id, s.resultWaitMs, signal);
        const rates = result?.ok !== false && xpRates(result?.detail);
        if (rates) return rates;
      }
      const global = await d.bridge("eval", { id: d.newId(), class: cls, xp_rates: "1" }, signal);
      if (!global.ok && /cannot load /.test(global.text)) readers.delete(XP_RATE_READER);
      return (global.ok && xpRates(unescapeReply(global.text))) || UNREAD_XP_RATES;
    } catch {
      return UNREAD_XP_RATES;
    }
  }
  const PLACE_READER: Reader = { what: "place checker", body: PLACE_EVAL_BODY, note: "is a point a place to stand, asked by swg-gamemaster" };
  /** The class each reader was compiled into, while this service runs. */
  const readers = new Map<Reader, Promise<string>>();

  /** The class of a reader: written and compiled the first time (the way eval compiles a body), remembered after. */
  function readerClass(reader: Reader, signal?: AbortSignal): Promise<string> {
    const have = readers.get(reader);
    if (have) return have;
    const made = (async () => {
      const cls = evalClassName(d.newId());
      const file = `${d.scriptDirs.src}/${EVAL_PACKAGE_DIR}/${cls}.java`;
      await d.exec(["sh", "-c", WRITE_SH, "sh", file], { input: evalSource(cls, reader.body, reader.note) }, signal);
      const c = await d.exec(["sh", "-c", JAVAC_SH, "sh", d.scriptDirs.data, d.scriptDirs.src, file], { allowFail: true, timeoutMs: COMPILE_TIMEOUT_MS }, signal);
      await d.exec(["sh", "-c", PRUNE_SH, "sh", `${d.scriptDirs.src}/${EVAL_PACKAGE_DIR}`, `${d.scriptDirs.data}/${EVAL_PACKAGE_DIR}`, String(s.evalKeep)], { allowFail: true }).catch(() => undefined);
      if (c.code !== 0) throw new Refusal(`the ${reader.what} did not compile on this game server: ${compileErrors(`${c.stdout}\n${c.stderr}`, cls).slice(0, 400) || `javac exited ${c.code}`}`);
      return cls;
    })();
    readers.set(reader, made);
    made.catch(() => readers.delete(reader)); // tried again at the next call
    return made;
  }

  /**
   * Run a reader on the game server of one planet and return what it said. Its class is compiled
   * again, once, when the game no longer has it (tidied away with old eval classes, or the
   * container was made anew). Throws when the planet has no game server, or the game refuses.
   */
  async function askPlanet(scene: string, reader: Reader, args: Record<string, string | number>, signal?: AbortSignal): Promise<string> {
    if (!d.bridgeAt) throw new Refusal("this server cannot ask a planet's game server (no console)");
    for (let attempt = 0; ; attempt++) {
      const cls = await readerClass(reader, signal);
      const reply = await d.bridgeAt(scene, "eval", { id: d.newId(), class: cls, ...args }, signal);
      if (reply.ok) return unescapeReply(reply.text);
      if (attempt === 0 && /cannot load /.test(reply.text)) {
        readers.delete(reader);
        continue;
      }
      throw new Error(reply.text || `the ${reader.what} was refused`);
    }
  }

  /** What the game said about a point, kept for a few minutes: a picker asks about the same point more than once. */
  const PLACE_KEEP_MS = 5 * 60 * 1000;
  const placeCache = new Map<string, { at: number; verdict: PlaceVerdict }>();

  /**
   * Ask the planet's game server whether players can stand at these points. Never throws: a point
   * that cannot be asked about (no game server for the planet, no console, a reply that cannot be
   * read) comes back "unchecked" with the reason, and whoever asked goes on as before.
   */
  async function checkPlaces(planet: string, points: ReadonlyArray<{ x: number; z: number }>, signal?: AbortSignal, from?: string): Promise<PlaceVerdict[]> {
    const now = d.now?.() ?? Date.parse(d.iso());
    const out = new Map<string, PlaceVerdict>();
    const key = (p: { x: number; z: number }) => `${planet}:${p.x}:${p.z}${from ? `:${from}` : ""}`;
    const ask: Array<{ x: number; z: number }> = [];
    for (const p of points) {
      const kept = placeCache.get(key(p));
      if (kept && now - kept.at < PLACE_KEEP_MS) out.set(key(p), kept.verdict);
      else if (!ask.some((a) => a.x === p.x && a.z === p.z)) ask.push({ x: p.x, z: p.z });
    }
    let why: string | undefined;
    if (ask.length) {
      if (!d.bridgeAt || !d.scenes) why = "this server cannot ask a planet's game server (no console)";
      else if (!hasMap(planet)) why = `${planet} is not a planet's ground`;
      else if (!(await zones.look(false, signal)).up(planet)) why = cannotReadNow(planet);
    }
    /** Ask these points, a batch at a time; the good ones whose line of sight the game shared with an earlier point (bridge 6). */
    const askAll = async (list: ReadonlyArray<{ x: number; z: number }>): Promise<Array<{ x: number; z: number }>> => {
      const shared: Array<{ x: number; z: number }> = [];
      for (let i = 0; i < list.length && !why; i += PLACE_BATCH) {
        const batch = list.slice(i, i + PLACE_BATCH);
        try {
          const args = { pts: pointsArg(batch), ...(from ? { anchor: from } : {}) };
          // a game whose bridge has the verb place is asked with it, and needs no eval; any other through eval, as before
          const bridge = await verbs.bridgeInfo(signal).catch(() => undefined);
          const byVerb = !!bridge && hasVerb(bridge, "place") && !!d.bridgeAt;
          const text = byVerb ? await placeVerb(planet, args, signal) : await askPlanet(planet, PLACE_READER, args, signal);
          // v=@ and v=~ mean something only from bridge 6 on, and only in the verb's answer
          const reply = parsePlaceReply(text, { sightMarks: byVerb && answers(bridge, "placeSight") });
          if (reply.planet !== planet) throw new Error(`the answer came from ${reply.planet}`);
          for (const p of batch) {
            const answer = reply.answers.find((a) => a.facts.x === p.x && a.facts.z === p.z);
            if (!answer) continue; // cut off by the game: unchecked below
            const verdict = judgePlace(answer);
            out.set(key(p), verdict);
            if (verdict.state === "ok" && verdict.notChecked?.length) shared.push(p); // not kept: asked again next time
            else if (verdict.state !== "unchecked") placeCache.set(key(p), { at: now, verdict });
          }
        } catch (e) {
          why = e instanceof Error ? e.message : String(e);
          if (!/^no game server runs /.test(why)) console.error(`[swg-gamemaster] places on ${planet} were not checked: ${why}`);
        }
      }
      return shared;
    };
    let shared = await askAll(ask);
    // Too many shared answers around a character: ask them again once the game has forgotten them, one for each x strip a
    // call, rather than trust them. What is still shared after that is said to be not checked.
    for (let round = 0; round < PLACE_SHARED_ROUNDS && !why && !signal?.aborted; round++) {
      const again = sharedToAskAgain(shared, ask.length, round === 0);
      if (!again.length) break;
      await (d.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))))(PLACE_SIGHT_SHARED_MS + PLACE_SHARED_MARGIN_MS);
      const still = await askAll(again);
      const asked = new Set(again.map((p) => `${p.x} ${p.z}`));
      shared = [...shared.filter((p) => !asked.has(`${p.x} ${p.z}`)), ...still];
    }
    if (placeCache.size > 500) for (const [k, v] of placeCache) if (now - v.at >= PLACE_KEEP_MS || placeCache.size > 500) placeCache.delete(k);
    return points.map((p) => out.get(key(p)) ?? unchecked(p.x, p.z, why ?? "the game did not answer for this point"));
  }

  /** The bridge verb place (read only): the same questions as the place checker, on the planet's own game server, with eval off too. */
  async function placeVerb(planet: string, args: Record<string, string>, signal?: AbortSignal): Promise<string> {
    const reply = await (d.bridgeAt as NonNullable<typeof d.bridgeAt>)(planet, "place", { scene: planet, ...args }, signal);
    if (!reply.ok) throw new Error(reply.text || "the game refused the place check");
    return unescapeReply(reply.text);
  }

  /** One point, and what to do with it before something is placed there. */
  async function placeFor(planet: string, x: number, z: number, signal?: AbortSignal): Promise<PlaceDecision & { verdict: PlaceVerdict }> {
    const [answer] = await checkPlaces(planet, [{ x, z }], signal);
    const verdict = answer ?? unchecked(x, z, "the game did not answer for this point");
    return { ...decidePlace(verdict, planet), verdict };
  }

  /** Which planets' maps are remembered. */
  const MAP_INDEX = "map:index";
  let readingMaps: Promise<PlanetMap[]> | undefined;

  async function storedMaps(): Promise<PlanetMap[]> {
    const store = await stories();
    let planets: unknown = [];
    try {
      planets = JSON.parse((await store.kvGet(MAP_INDEX)) ?? "[]");
    } catch {
      planets = [];
    }
    const out: PlanetMap[] = [];
    for (const planet of Array.isArray(planets) ? planets : []) {
      try {
        const saved = await store.kvGet(`map:${String(planet)}`);
        if (saved) out.push(JSON.parse(saved) as PlanetMap);
      } catch {
        // one unreadable map does not hide the others
      }
    }
    return out;
  }

  /**
   * Ask every planet's game server for its map and remember the answers. The reader is compiled
   * once (the same way eval compiles a body) and run on each planet's own server, a page at a
   * time. A planet that does not answer keeps the map it had.
   */
  async function readMaps(signal?: AbortSignal): Promise<PlanetMap[]> {
    if (!d.bridgeAt || !d.scenes) throw new Refusal("this server cannot ask a planet's game server (no console): the map cannot be read");
    await readerClass(MAP_READER, signal);
    const store = await stories();
    const read = d.iso();
    for (const scene of await upPlanets(signal)) {
      try {
        const places: MapPlace[] = [];
        for (let from = 0, total = 1; from < total && from < 5000; from += MAP_PAGE) {
          const page = parseMapPage(await askPlanet(scene, MAP_READER, { from }, signal));
          total = page.total;
          if (page.planet !== scene || page.from !== from || total > 5000 || page.places.length !== Math.min(MAP_PAGE, total - from)) {
            throw new Error("the game returned an incomplete map page");
          }
          places.push(...page.places);
        }
        await store.kvSet(`map:${scene}`, JSON.stringify({ planet: scene, read, places } satisfies PlanetMap));
      } catch (e) {
        console.error(`[swg-gamemaster] the map of ${scene} was not read: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const known = new Set((await storedMaps()).map((m) => m.planet));
    for (const scene of await upPlanets(signal)) if (await store.kvGet(`map:${scene}`)) known.add(scene);
    await store.kvSet(MAP_INDEX, JSON.stringify([...known].sort()));
    return storedMaps();
  }

  /** The maps as remembered; read from the game when there are none, when they are a day old (in the background), or when asked. */
  async function maps(refresh = false, signal?: AbortSignal, planet?: string): Promise<PlanetMap[]> {
    const once = () => (readingMaps ??= readMaps(signal).finally(() => (readingMaps = undefined)));
    if (refresh) return once();
    const have = await storedMaps();
    if (!have.length || (planet && !have.some((map) => map.planet === planet))) return once().catch(() => have);
    const now = Date.parse(d.iso());
    if (have.some((m) => now - Date.parse(m.read) > MAP_STALE_MS)) void once().catch(() => undefined);
    return have;
  }

  function clipResult(text: string): string {
    return text.length > EVAL_RESULT_MAX ? `${text.slice(0, EVAL_RESULT_MAX)}\n… (cut at ${EVAL_RESULT_MAX} characters)` : text;
  }

  function evalHead(r: EvalRun, what: string): string {
    if (!r.compiled) return `${what} ${r.id} did not compile; nothing ran. Fix the body and call again (lines are body lines):`;
    const state = r.ok === undefined ? "accepted, outcome unknown" : r.ok ? "ok" : "FAILED";
    return `${what} ${r.id} ${state}:`;
  }

  function firstLine(code: string): string {
    const line = code.split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("//")) ?? "";
    return line.length > 100 ? `${line.slice(0, 100)}…` : line;
  }

  /**
   * Send text as tells, split at the 512-character limit. Not journalled. From agentChatName, or
   * from `from`: a name of the Agents page, which the service's own answers are sent from.
   */
  async function sendTell(to: unknown, text: unknown, signal?: AbortSignal, from?: string): Promise<{ to: string; parts: string[]; ids: string[] }> {
    const name = playerArg(to, "to");
    if (typeof text !== "string" || !text.trim()) throw new Refusal("text is required");
    const sender = from === undefined ? s.agentChatName : nameArg(from, /^[A-Za-z][A-Za-z0-9'-]{1,39}$/, "from: a name of one word, 2 to 40 letters");
    const parts = splitTell(forGameChat(text));
    const ids: string[] = [];
    for (const part of parts) {
      const reply = await d.bridge("tell", { from: sender, to: name, text: part }, signal);
      accepted("tell", reply);
      ids.push(reply.id);
    }
    noteTellSent(name);
    return { to: name, parts, ids };
  }

  /** The verbs of bridge 1: what the bridge is, a question in a window, a waypoint, the login message, a place on the map (verbs.ts). */
  /** The lease token windows are opened under now, of a process or of the galaxy (lease.ts `epoch`); undefined when no lease is kept (a test's game). */
  const leaseEpoch = (pid?: string): string | undefined => d.lease?.epoch?.(pid);
  /** Each player's session (windows.ts): a login ends the windows of an earlier one, and none that its own handling opens. */
  const sessions = new Sessions();
  /** The planet each player is on, from their last login event (a planet change is one): which game server process a window of theirs opens on. */
  const planets = new Map<string, string>();
  async function planetOf(player: string): Promise<string | undefined> {
    const who = player.toLowerCase();
    const known = planets.get(who);
    if (known) return known;
    try {
      // after a restart of the service: the last login the store kept
      const last = (await (await stories()).events({ type: "login", player: who, limit: 1 }))[0];
      const scene = last ? (JSON.parse(last.raw) as { scene?: unknown }).scene : undefined;
      if (typeof scene === "string" && scene) {
        planets.set(who, scene);
        return scene;
      }
    } catch {
      // not known: the galaxy's lease token is used
    }
    return undefined;
  }
  /** What a window for this player is opened under: the lease held on every game server, the token of the player's process when known. */
  const windowLease = d.lease?.forWindows
    ? async (player: string, signal?: AbortSignal) => {
        const lease = d.lease as NonNullable<GmDeps["lease"]>;
        const galaxy = await (lease.forWindows as NonNullable<typeof lease.forWindows>)(signal);
        const where = await planetOf(player);
        const pid = where ? lease.processOf?.(where) : undefined;
        return { lease: pid !== undefined && lease.epoch ? lease.epoch(pid) : galaxy, ...(pid !== undefined ? { pid } : {}), ...(where ? { where } : {}) };
      }
    : undefined;
  const verbs = createVerbs({
    settings: s,
    iso: d.iso,
    newId: d.newId,
    bridge: d.bridge,
    bridgeAt: d.bridgeAt,
    gameBoot: d.gameBoot,
    waitResult: d.waitResult,
    pump: d.pump,
    sleep: d.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    store: () => stories(),
    ...(d.lease ? { leaseOff: (d.lease as NonNullable<GmDeps["lease"]>).isOff } : {}),
    // bridge 10: a window opens only while this service holds the lease, and is taken as closed once it is another (windows.ts)
    ...(windowLease ? { windowLease } : {}),
    leaseEpoch,
    resultWaitMs: s.resultWaitMs,
    record,
    journal: () => journal,
    asyncVerb,
    readVerb,
    guardProtected,
  });

  /** What the game is asked to notice for a story's notice step (bridge 10 interest; interests.ts, #556, #558). */
  const interests = createInterests({
    bridge: d.bridge,
    waitResult: d.waitResult,
    resultWaitMs: s.resultWaitMs,
    need: verbs.need,
    cap: async (signal) => interestCap(await verbs.bridgeInfo(signal)),
    ...(d.recoverLease ? { recoverLease: (signal?: AbortSignal) => (d.recoverLease as NonNullable<GmDeps["recoverLease"]>)(signal) } : {}),
    store: () => stories(),
    now: () => d.now?.() ?? Date.parse(d.iso()),
    log: (line) => console.error(`[swg-gamemaster] ${line}`),
  });

  /** The game's immediate effects and what the bridge left (bridge 10 effect and handback; bridge10.ts, #542, #540). */
  const tens = createBridgeTen({
    bridge: d.bridge,
    bridgeAt: d.bridgeAt,
    waitResult: d.waitResult,
    resultWaitMs: s.resultWaitMs,
    need: verbs.need,
    guardProtected,
    record,
    iso: d.iso,
    now: () => d.now?.() ?? Date.parse(d.iso()),
    readTable: async (signal) => {
      if (!d.mainPath) return undefined;
      const r = await d.exec(["cat", "--", d.mainPath(EFFECT_TABLE)], { allowFail: true }, signal);
      return r.code === 0 ? r.stdout : undefined;
    },
    scenes: d.scenes,
    // the game servers that run a planet: the database process answers no bridge call (as the lease, lease.ts)
    processes: d.zoneRows ? async (signal) => ((await d.zoneRows?.(signal)) ?? []).filter((r) => r.scene && r.scene !== "database").map((r) => ({ pid: String(r.pid), scene: r.scene })) : undefined,
    bridgeOn: d.bridgeOn,
    knownProcesses: async () => (await d.lease?.view())?.processes.map(({ pid, scene }) => ({ pid, scene })) ?? [],
    // handback mode is the game master switched off first, as the Setup page's switch does (#566)
    switchOff: (why, signal) => switchOffInGame(why, "the operator (handback mode)", signal),
    setHandback: (pid, on) => d.lease?.setHandback?.(pid, on),
  });

  /** A chronicle's reward with a choice: its window, its answer, opened again, and its lapse (reward-choice.ts, #402). */
  const choices = createRewardChoices({
    store: () => stories(),
    iso: d.iso,
    ask: (player, id, title, text, list, endsMs, signal) => verbs.sendAsk(player, id, "list", title, text, list, endsMs, signal),
    close: (player, id) => verbs.closeAsk(player, id),
    leaseEpoch,
    sessions,
    // An agent's question still open (or being closed), or a story's window up: a list window opened now would cover it
    // and lose its answer. A window the game closed by itself is not up (windows.ts). At a login this is asked only once
    // the login was handled (the runner restaged its windows first: gm.ts gameEvents).
    busy: async (player) => {
      const who = player.toLowerCase();
      const now = Date.parse(d.iso());
      for (const run of await runner.runs()) {
        const ask = run.state === "running" && run.player.toLowerCase() === who ? run.staged?.ask : undefined;
        if (ask?.state === "open" && !windowGone(ask, now, leaseEpoch)) return true;
      }
      return verbs.askOpenFor(player);
    },
    // what a quest pays was held to the table and the budgets when it was written; the pick is paid by grant as the
    // choice's own try, sent only once its sent mark is won, and held to what its promise reserved (#392)
    pay: (player, r, from, owed, signal) => payOwedGrant(player, r as ChronicleReward, from, owed, signal),
    reconcile: (player, attempt, signal) => readOwedResult(player, attempt, signal),
    newId: () => d.newId(),
    me: PROCESS,
    log: (story, text) => logToStory(story, "chronicle", text),
    journal: (player, id, detail) => void record({ t: d.iso(), id, tool: "ask", player, detail, ok: true, undoable: false }),
  });

  /** The game's shipped holidays, run from the lore's events (holidays.ts). */
  const holidays = createHolidays({ bridge: d.bridge, has: verbs.has, need: verbs.need, store: () => stories(), now: () => d.now?.() ?? Date.parse(d.iso()), iso: d.iso, record });

  /**
   * An event that names a holiday: can this game start it? A problem refuses the save; a game that
   * cannot be asked lets it be saved, with a note.
   */
  async function holidayCheck(data: string, signal?: AbortSignal): Promise<{ problems: string[]; note: string }> {
    let h;
    let attendance;
    try {
      h = checkHoliday(JSON.parse(data));
      // its end was checked with the rest of the entry (checkContent): only the herald and the reward are looked at here
      attendance = checkAttendance(JSON.parse(data), h, "checked");
    } catch {
      return { problems: [], note: "" }; // checkContent has said what is wrong
    }
    const problems: string[] = [];
    let note = "";
    if (attendance) {
      // An event that counts attendance (#325): its herald and its token are the game's, and the ruleset may refuse the token
      problems.push(...(await verifyWorld([{ title: "the herald", world: [attendance.herald], rewards: [attendance.reward] }])));
      const verdict = rewardVerdict(attendance.reward, (await rulesetNow(s)).ruleset);
      if (verdict.refused) problems.push(verdict.refused);
      note += ` Attendance is counted from its start to its end by its herald, and every account that attends is paid ${rewardWords(attendance.reward)} once.${verdict.warning ? ` WARNING: ${verdict.warning}.` : ""}`;
    }
    if (h) {
      const c = await holidays.check(h, signal);
      if (c.problem) problems.push(c.problem);
      else note += c.unknown ? ` ${c.unknown}.` : ` ${HOLIDAYS[h]} starts on its start and stops on its end, by this server's clock.`;
    }
    return problems.length ? { problems, note: "" } : { problems, note };
  }

  /** The audit report (audit.ts): read only, the owner's. */
  const audit = createAudit({
    store: () => stories(),
    iso: d.iso,
    dbUnset: () => (d.dbUnset ? d.dbUnset() : "this server does not read the game's database"),
    ...(d.sqlplus ? { sqlplus: d.sqlplus } : {}),
    readFile: async (relative, signal) => {
      if (!d.mainPath) return undefined;
      const r = await d.exec(["cat", "--", d.mainPath(relative)], { allowFail: true }, signal);
      return r.code === 0 ? r.stdout : undefined;
    },
    // the game's own log files (game-log.ts): listed, then read from their end; the path is an argument, never shell text
    logFiles: async (relative, signal) => {
      if (!d.mainPath) return "this server does not say where the game's folder is";
      const base = d.mainPath(relative);
      const r = await d.exec(["sh", "-c", LOG_FILES_SH, "sh", base], { allowFail: true }, signal);
      if (r.code !== 0) return `the game's log files could not be listed in its container (exit ${r.code})`;
      return parseLogFiles(r.stdout, base).map((f) => ({ ...f, path: `${relative}${f.path.slice(base.length)}` }));
    },
    logTail: async (relative, bytes, signal) => {
      if (!d.mainPath) return undefined;
      const r = await d.exec(["tail", "-c", String(Math.max(0, Math.floor(bytes))), "--", d.mainPath(relative)], { allowFail: true }, signal);
      return r.code === 0 ? r.stdout : undefined;
    },
    testCharacters: () => testCharactersNow(s),
    staffCharacters: s.staffCharacters,
  });

  /** Events that count attendance (events.ts): the herald, the presences, the accounts and the one payout per account. */
  const eventsOf = createEvents({
    store: () => stories(),
    iso: d.iso,
    gameBoot: async (signal) => (d.gameBoot ? d.gameBoot(signal) : undefined),
    dbUnset: () => (d.dbUnset ? d.dbUnset() : "this server does not read the game's database"),
    ...(d.sqlplus ? { sqlplus: d.sqlplus } : {}),
    ruleset: async () => (await rulesetNow(s)).ruleset,
    syncWorld: () => void api.syncWorld(),
    dropWorld: async (key) => {
      const store = await stories();
      const boot = (await d.gameBoot?.()) ?? "";
      for (const c of await store.worldChanges()) if (c.key === key) await takeOut(store, c, specOf(c), boot);
    },
    payPending: () => void api.payPending(),
  });

  /** The ground: the bridge verb resource, and players' structures a world change keeps clear of (ground.ts). */
  const ground = createGround({
    bridgeAt: d.bridgeAt,
    need: verbs.need,
    notUp: async (planet, signal) => {
      if (!hasMap(planet)) return `${planet} is not a planet's ground`;
      const view = await zones.look(false, signal);
      return view.known && !view.up(planet) ? cannotReadNow(planet) : undefined;
    },
    liveType: async (name) => (d.liveType ? d.liveType(name) : undefined),
    dbUnset: () => (d.dbUnset ? d.dbUnset() : "this server does not read the game's database"),
    sqlplus: d.sqlplus,
    store: () => stories(),
    now: () => d.now?.() ?? Date.parse(d.iso()),
    iso: d.iso,
  });

  /**
   * A player's /report (the bridge's `report` event, bridge 3): a ticket for the reporter with the chat the game
   * attached, opened whatever happens next; when they typed no reason they are asked once, in a text window. Nothing
   * is done to the reported player: the ticket's plan can act on its own player only, and a person decides. Never throws.
   */
  async function reportTaken(ev: AgentEvent, signal?: AbortSignal): Promise<void> {
    try {
      const r = reportOf(ev.raw);
      const desk = deskOf(s);
      if (!r || !desk) return;
      const opened = await desk.reported(r);
      if (!opened?.fresh || r.reason) return;
      const question = reasonQuestion(r.reported);
      const asker = reasonAskerOf(s);
      const asked = asker ? await asker(opened.ticket.id, r.reporter, question, signal) : { why: "this server cannot open a window" };
      if (asked.id) await (await stories()).addTicketEntry(opened.ticket.id, { kind: "reason_asked", who: "the service", text: `${r.reporter} was asked in a window: "${question}"` }, d.iso());
      else await desk.reason(opened.ticket.id, { how: "not_asked", ...(asked.why ? { why: asked.why } : {}) }, r.reporter);
    } catch (e) {
      console.error(`[swg-gamemaster] a report was not made a ticket: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Characters that answer by themselves: one line from a model for each line a player says near one. */
  const voice = d.voice
    ? createVoice({
        store: () => stories(),
        now: d.now ?? (() => Date.now()),
        ask: d.voice,
        news: async (planet) => editionText(await editionFor(planet)),
        ...(d.resourceVoice ? { resources: d.resourceVoice } : {}),
        resourceFacts: () => arcFacts(),
        say: async (actor, text, player) => {
          try {
            await readVerb("actor", { oid: actor, do: "say", text, target: player });
            return { ok: true as const };
          } catch (e) {
            // the player left, or the character is gone from the game (the next look puts it back): kept with why (#446)
            return { ok: false as const, why: unsaidWhy(e instanceof Error ? e.message : String(e), player) };
          }
        },
      })
    : undefined;

  /**
   * A run of a playable story was played to its end (#497): the arcs whose running phase names the story take the
   * character into their ledger, held to who each is for, and a phase that counts by its stories may end on it. One
   * line for the story's record, or nothing when no running phase names it.
   */
  async function storyDone(run: { player: string; content: string }): Promise<string | undefined> {
    const store = await stories();
    const content = await store.getContent(run.content);
    const title = content?.title ?? run.content;
    const nowIso = d.iso();
    let who: Pick<Who, "side" | "level"> | undefined;
    const done = await storyFinished(store, { player: run.player, content: run.content, title }, nowIso, async (arc) => notFor(arc.scope, (who ??= await whoOf(run.player))));
    if (!done.length) return undefined;
    const now = Date.parse(nowIso);
    for (const c of done) {
      if (c.after === c.before) continue;
      const arc = await store.getContent(c.arc);
      const phases = arc ? phasesOf(arc) : [];
      const phase = phases[c.phase];
      if (arc && phase?.count && passedHalf(c.before, c.after, phase.count)) await report(store, { what: "count_half", arc: c.arc, title: c.title, index: c.phase, count: c.after, of: phase.count, counts: phase.counts ?? "counted" }, arcPlanet(phases, arc.scope), true);
    }
    const moved = done.some((c) => c.after !== c.before) ? await tickArcs(store, now, await newsOptions(), await arcFacts()) : [];
    if (moved.length) {
      void api.payPending();
      void api.syncWorld();
      void api.syncNews();
    }
    const lines = done.map((c) => (c.ledger ? `in the ledger of "${c.title}" for phase ${c.phase + 1}${c.after !== c.before ? `, counted (${c.after})` : ""}` : `not in the ledger of "${c.title}": ${c.why}`));
    return `${run.player} finished it: ${lines.join("; ")}.${moved.length ? ` ${moved.map((m) => m.text).join(" ")}` : ""}`;
  }

  const runner = createStoryRunner({
    finished: (run) => storyDone(run),
    speak: voice ? (ev, part) => voice.heardAs(ev, part) : undefined,
    store: () => stories(),
    iso: d.iso,
    agentName: s.agentChatName,
    sleep: d.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    online: async (player) => {
      const reply = await d.bridge("whois", { player }).catch(() => undefined);
      return reply?.ok === true && /online=1/.test(reply.text);
    },
    level: async (player) => {
      try {
        const n = Number(/\blevel=(\d+)/.exec(await readVerb("inspect", { player }))?.[1]);
        return Number.isInteger(n) && n > 0 ? n : undefined;
      } catch {
        return undefined;
      }
    },
    boot: async () => d.gameBoot?.(),
    zone: async (planet, fresh) => {
      const view = await zones.look(fresh === true);
      return { wait: view.wait(planet), mark: view.known && view.boot ? view.mark(planet) : undefined, wasUp: view.zones.get(planet)?.lastUp !== undefined };
    },
    verify: verifyPlan,
    guardStart: (player) => guardProtected(player, `a story for ${player}`),
    checkStart: checkStoryStart,
    parkStart: async (queued, error) => {
      if (error instanceof Refusal) return true;
      if (!(error instanceof NeedsApproval) || !parkStoryStart) return false;
      const saved = JSON.parse(queued.caller) as Caller;
      const { role, client, agent, turn, args } = await refreshStoryCaller?.(saved) ?? saved;
      await parkStoryStart({ tool: "story", args, role, client, agent, turn }, error.reason);
      return true;
    },
    openStory: async (player, title, brief) => {
      const store = await stories();
      if ((await store.countOpen(player)) >= STORY_OPEN_MAX) throw new Refusal(`${player} already has ${STORY_OPEN_MAX} open stories: close one first (story action=list player=${player})`);
      return (await store.openStory({ id: storyId(title, Math.random()), player, title, brief: brief.slice(0, STORY_BRIEF_MAX) }, d.iso())).id;
    },
    closeStory: async (story, result, text) => {
      const store = await stories();
      await store.addNote(story, "closed", text.slice(0, STORY_NOTE_MAX), d.iso());
      await store.closeStory(story, d.iso(), result);
      if (result === "done") await storyNews(store, story);
    },
    note: (story, kind, text) => logToStory(story, kind, text),
    // A started story was approved by a person, steps and rewards and all: what it places is not asked about again.
    // what the game's result said, typed (#543): an id is never read out of the text
    chronicle: async (p, giver, arc) => {
      const out: Partial<Placed> = {};
      // a story's quest takes the place of the story's reservation, in the same store step as its promises (#392)
      const text = await asService(() => api.chronicle(p, undefined, giver, out, arc, typeof p.story === "string" ? { story: p.story } : undefined));
      return { objects: [], ...out, text };
    },
    prop: async (p) => {
      const out: Partial<Placed> = {};
      const text = await asService(() => api.prop(p, undefined, out));
      return { objects: [], ...out, text };
    },
    scene: async (p) => {
      const out: Partial<Placed> = {};
      const text = await asService(() => api.scene(p, undefined, out));
      return { objects: [], ...out, text };
    },
    // Closing stops the service's rewards. The game's native XP stays reserved until the journal confirms the outcome.
    settle: async (oid) => {
      const store = await stories();
      const key = `chronicle:${oid}`;
      const saved = await store.kvGet(key);
      if (saved) {
        const record = JSON.parse(saved) as ChronicleRecord;
        if (!record.ended) await store.kvSet(key, JSON.stringify({ ...record, ended: "abandoned" }));
      }
      for (const promise of await store.gifts({ ref: key, states: ["promised"] })) {
        if (promise.name !== GAME_QUEST_XP) await store.settleGift(promise.n, "dropped", d.iso());
      }
      await store.dropPromises(THEN_REF(oid), d.iso());
    },
    actor: async (oid, action, extra) => {
      try {
        await readVerb("actor", { oid, do: action, text: extra?.text, target: extra?.target });
        return true;
      } catch {
        return false; // defeated, expired or removed: the scene goes on without it
      }
    },
    narrate: async (player, how, text, title) => {
      const out = await api.narrate({ player, how, text, ...(title ? { title } : {}) });
      // the game answered that it could not show it (the player is not in the world): not shown, so not told
      const result = out.split("\n").find((l) => l.startsWith("result:"));
      if (result && / FAILED /.test(result)) throw new Refusal(`the game could not show it to ${player}: ${result}`);
    },
    destroy: async (oids) => {
      if (oids.length) await d.bridge("destroy", { oids: oids.join(",") });
      await forgetActors(oids);
    },
    worldKeep: async (key, spec) => {
      await (await stories()).addWorldChange({ id: worldId(), key, kind: String(spec.kind), spec: JSON.stringify(checkWorldSpec(spec, "the step's creatures")) }, d.iso());
      await api.syncWorld();
    },
    worldDrop: async (key) => {
      const store = await stories();
      const boot = (await d.gameBoot?.()) ?? "";
      for (const c of await store.worldChanges()) if (c.key === key) await takeOut(store, c, specOf(c), boot);
    },
    // A story's choice: a list in a window. The story was approved by a person, question and answers and all.
    ask: (player, id, title, text, choices, endsMs) => verbs.sendAsk(player, id, "list", title, text, choices, endsMs),
    // A story's plain message with an OK button only (bridge 8): false, and nothing sent, on an older bridge or a game not up.
    okWindow: async (player, id, title, text, endsMs) => {
      if (!asksOk(await verbs.bridgeInfo().catch(() => undefined))) return false;
      return verbs.sendAsk(player, id, "ok", title, text, undefined, endsMs);
    },
    askClose: (player, id) => verbs.closeAsk(player, id),
    leaseEpoch,
    sessions,
    // a story's window that ended without an answer frees a reward's window it held back
    windowEnded: (player) => choices.reopen(player, "freed"),
    // a notice step (#556, #558): the game notices its fact and writes an interest event; set again at every login
    notice: (player, key, run, step) => interests.add(player, key, run, step),
    unnotice: (player, key) => interests.clear(player, key),
    noticeAccept: (n) => interests.accept(n),
    noticeConsume: (player, key, run) => interests.consume(player, key, run),
  });

  /**
   * A character of an arc's phase that offers its story to whoever says its word (#500, offers.ts): the service's own
   * start on the player's Yes, held to who the arc is for, the reward table and the budgets (the arc's too) and the
   * journal, and nothing at all while the switch "Characters that offer stories" is off.
   */
  const offers = createOffers({
    store: () => stories(),
    iso: d.iso,
    runner,
    online: async (player) => {
      const reply = await d.bridge("whois", { player }).catch(() => undefined);
      return reply?.ok === true && /online=1/.test(reply.text);
    },
    whoOf,
    over: async (player, plan, title, arc, signal) => {
      // each quest's rewards, its reward to choose, and the experience the game pays for completing each, as story action=start holds them
      if (!(await capsNow())) return [];
      const { payouts, bounds } = await storyQuestPayouts(player, plan, title, signal);
      const unknown = [...new Set(bounds.flatMap((xp) => xp.unknown))];
      if (unknown.length) return [`the Chronicle experience bound cannot be proved: ${unknown.join("; ")}`];
      return gifts.overFor(player, payouts, arc, signal);
    },
    chronicles: async (player, signal) => {
      try {
        const n = Number(/\bactive=(\d+)/.exec(await readVerb("chronicle", { player, action: "status" }, signal))?.[1]);
        return Number.isInteger(n) && n >= 0 ? n : undefined;
      } catch {
        return undefined;
      }
    },
    // a story that stages a fight is a start a player asks for themselves, whoever approved it (#500, #548)
    held: async (player, plan, signal) => {
      if (!Array.isArray(plan.quests) || !fightsIn(plan)) return undefined;
      const rules = await rulesetNow(s);
      const value = rules.switches.forSelf;
      if (value === "everyone") return undefined;
      const why = `it stages a fight that others nearby can join, and ${ruleNamed(rules, "forSelf")}`;
      if (value === "nobody") return `${why} lets nobody ask for it`;
      const team = await readVerb("inspect", { player }, signal).then(
        (t) => parseStaffFlags(t).admin,
        () => undefined,
      );
      return team ? undefined : `${why} lets the team alone ask for it, and ${team === false ? `${player} is not on the team` : `the game could not confirm that ${player} is on the team`}`;
    },
    reserve: async (player, plan, story, arc, offer, expires) => {
      const { payouts, bounds } = await storyQuestPayouts(player, plan, story.title);
      const capped = await capsNow();
      const key = { player, plan: story.id, offer };
      const unknown = [...new Set(bounds.flatMap((xp) => xp.unknown))];
      if (capped && unknown.length) return "the Chronicle experience bound cannot be proved: " + unknown.join("; ");
      const over = await gifts.overFor(player, payouts, arc, undefined, key);
      if (over.length) return "its rewards are over for " + player + ": " + over.join("; ");
      const now = d.iso();
      if (now >= expires) return "the Yes is too old to start it now";
      const store = await stories();
      if (await store.reserveStoryStart({
        ...key, arc, expires, ts: now, version: story.version, role: "service", client: "", caller: "{}",
        value: totalValue(payouts.flatMap(worstCase)),
      }, capped ? { arc: budgets.arc, characterDay: budgets.characterDay } : undefined)) return undefined;
      const changed = await gifts.overFor(player, payouts, arc, undefined, key);
      return changed.length ? "its rewards are over for " + player + ": " + changed.join("; ") : "a start is already reserved for this story";
    },
    windowOpen: verbs.askOpenFor,
    openFor: verbs.openFor,
    // the change's keeper and the actor, both there: a character the keeper put back has a new id, and an old one is gone
    actorLive: async (change, actor, signal) => {
      const keeper = objectsOf(change)[0];
      const planet = specOf(change)?.planet;
      if (!keeper || !planet || !OBJECT_ID.test(actor)) return false;
      const reply = await worldCall(planet, { action: "check", oids: `${keeper},${actor}` }, signal).catch(() => undefined);
      if (!reply?.ok) return undefined;
      const alive = (/alive=([0-9,]*)/.exec(reply.text)?.[1] ?? "").split(",");
      return alive.includes(keeper) && alive.includes(actor);
    },
    openOffer: verbs.openOffer,
    moveOffer: verbs.moveOffer,
    notice: verbs.notice,
  });
  verbs.onOfferEnded(offers.ended);
  // a reward's window held back by a question of ours (an offer, an agent's ask) opens as soon as that question ends
  verbs.onQuestionEnded((q) => choices.reopen(q.player, "freed"));

  /** The pattern drafting under way (draftFromPatterns). */
  let drafting: Promise<string[]> | undefined;

  /** Planets with ground whose zone is up. A switched-off planet is included while it runs: its terminals are still there. A zone that is down is left out, and nothing is tried there. */
  const planetsUp = (view: ZoneView, scenes: readonly string[]): string[] => (view.known ? [...view.zones.values()].filter((z) => z.up && hasMap(z.zone)).map((z) => z.zone) : scenes.filter(hasMap));

  /** What is said of an edition that was not cleared at a stop: the game ends it by itself. */
  const endsAlone = `its edition ends by itself within ${NEWS_TTL_S / 60} minutes`;

  /**
   * Clear the edition on every planet that is up and may hold one, by the deadline. The terminals
   * then show the game's own headline. A zone that is down is not asked, nor a planet this run knows
   * shows the game's own headline. Answers a line for every planet, cleared or not, and a line that
   * says why when nothing was tried. Never throws.
   */
  async function clearEditions(signal: AbortSignal, deadline: number): Promise<string[]> {
    const late = (when: string) => [`the stop ran out of time ${when}: nothing was cleared; each edition ends by itself within ${NEWS_TTL_S / 60} minutes`];
    try {
      if (!d.bridgeAt || !d.scenes) return ["this server cannot send a call to a planet's game server: nothing was cleared"];
      const view = await inTime(zones.look(true, signal), deadline);
      if (view === LATE) return late("while asking which zones are up");
      const boot = view.known ? view.boot : await inTime(d.gameBoot ? d.gameBoot(signal) : Promise.resolve(undefined), deadline);
      if (boot === LATE) return late("while asking whether the game is up");
      if (!boot) return ["the game is not up: nothing was cleared"];
      const bridge = await inTime(verbs.bridgeInfo(signal), deadline);
      if (bridge === LATE) return late("while asking the game's bridge what it has (hello)");
      if (!bridge) return ["the game's bridge did not say what it has (hello): nothing was cleared"];
      const none = noNewsTerminals(bridge);
      if (none) return [`this game's terminals are not sent the news (${none}): nothing was cleared`];
      const scenes = view.known ? [] : await inTime(d.scenes(signal), deadline);
      if (scenes === LATE) return late("while asking which planets run");
      const now = Date.parse(d.iso());
      const did: string[] = [];
      for (const planet of planetsUp(view, scenes)) {
        const mark = markFor(view, boot, planet);
        const held = newsSent.get(planet);
        // this run of the planet's server shows the game's own headline already
        if (held?.boot === mark && !held.text) continue;
        if (Date.now() >= deadline) {
          did.push(`${planet}: not cleared (the stop ran out of time); ${endsAlone}`);
          continue;
        }
        const reply = await inTime(
          // a call ended by the deadline's abort did not answer in time
          d.bridgeAt(planet, "news", { action: "clear", scene: planet }, signal).catch((e: unknown): BridgeReply | typeof LATE => (signal.aborted ? LATE : { ok: false, id: "", text: e instanceof Error ? e.message : String(e) })),
          deadline,
        );
        if (reply === LATE) did.push(`${planet}: not cleared (the game did not answer in time); ${endsAlone}`);
        else if (!reply.ok) did.push(`${planet}: not cleared (${reply.text}); ${endsAlone}`);
        else {
          newsSent.set(planet, { boot: mark, text: "", at: now });
          did.push(`${planet}: the edition was cleared, its terminals show the game's own headline`);
        }
      }
      return did.length ? did : ["no planet that is up holds an edition: nothing to clear"];
    } catch (e) {
      return [`the editions could not be cleared: ${e instanceof Error ? e.message : String(e)}`];
    }
  }

  /**
   * Does a story's plan put creatures that fight into the world anywhere it can reach (#543): a hunt that spawns them, or
   * a scene whose cast fights or ambushes the player, in any quest or branch?
   */
  const fightsIn = (plan: Plan): boolean => everyQuest(plan).some((q) => q.steps.some(stagesFight));

  /** The countdown bar of a phase's last hour (phasebar.ts, #396): shown by the service, by rule, to the phase's ledger. */
  const phaseBar = createPhaseBar({
    store: () => stories(),
    now: () => (d.now ? d.now() : Date.parse(d.iso())),
    online: async (signal) => (d.onlineNames ? d.onlineNames(signal) : undefined),
    off: async (signal) => (serviceOff ? serviceOff("narrate", signal) : undefined),
    decide: async (player, args, signal) => (serviceCheck ? serviceCheck("narrate", args, player, signal) : undefined),
    show: async (player, text, seconds, elapsed, signal) => {
      const out: { timer?: TimerAnswer; held?: { lease: string; pid?: string } } = {};
      let said: string;
      try {
        said = await asService(() => api.narrate({ player, how: "timer", text, seconds, elapsed }, signal, out));
      } catch (e) {
        // this service's own refusal (a bridge without the timer, an argument it takes for wrong) does not pass by itself
        if (e instanceof Refusal) return { kind: "refused", text: e.message };
        throw e;
      }
      // the lease token and the process the bar was opened under: the game closes it when that lease ends (bridge 10)
      return { ...(out.timer ?? { kind: "unknown", text: said }), ...(out.held ? { mark: out.held } : {}) };
    },
    // a bar opened under a lease that is not the live one any more: the game closed it (bridge 10, windows.ts)
    gone: (mark) => windowGone(mark, Date.parse(d.iso()), leaseEpoch) === "lease",
    close: async (player, page, signal) => {
      const out: { close?: CloseAnswer } = {};
      const said = await asService(() => api.narrate({ player, how: "timer_close", page }, signal, out));
      return out.close ?? { kind: "unknown", text: said };
    },
    log: (line) => console.error(`[swg-gamemaster] countdown bar: ${line}`),
  });

  /**
   * A handback clean of this character ended (handback mode's event, or the result of an operator's clean of them): the
   * game closed every window and the countdown bar it had open (bridge 10). Each record of them opened before it ends
   * here too: questions, story windows, reward windows, the bar. Never throws.
   */
  async function cleanedWindows(player: string, ts: string): Promise<void> {
    const who = player.toLowerCase();
    try {
      await verbs.windowsGone(who, ts, "clean");
      await runner.windowsGone(who, ts, "clean");
      await choices.windowsGone(who, ts);
      phaseBar.cleaned(who, Number.isFinite(Date.parse(ts)) ? Date.parse(ts) : Date.parse(d.iso()));
    } catch (e) {
      console.error(`[swg-gamemaster] the windows a clean of ${who} closed were not recorded: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /**
   * The game confirmed a close of the windows of `ask` that this service did not send (#596): the question, the story's
   * window or the reward's window of that opening ends as closed in the game by someone unknown. Never throws.
   */
  async function closedInGame(ask: string): Promise<void> {
    try {
      if (await verbs.closedInGame(ask)) return;
      if (await runner.closedInGame(ask)) return;
      await choices.closedInGame(ask);
    } catch (e) {
      console.error(`[swg-gamemaster] a close of ${ask} in the game was not recorded: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const api = {
    journalEntries: (): readonly JournalEntry[] => journal,

    /**
     * What a call of a story, an actor or a quest does beyond its arguments (#543, `RoleContext.callFacts`), read from this
     * server's own records before the call is decided: whom a story is for (the plan's character, a run's, a record's),
     * whether it can put creatures that fight into the world (a start: anywhere in its plan; a restage: the step it sets
     * up), whether its quests pay, whether a restage can complete a task, whom an actor was placed for and the story its
     * scene serves. Undefined for any other call, and for a record that is not there (the tool refuses that itself).
     */
    async callFacts(tool: string, p: Record<string, unknown>, signal?: AbortSignal): Promise<CallFacts | undefined> {
      const id = (v: unknown, pattern: RegExp) => (typeof v === "string" && pattern.test(v.trim()) ? v.trim() : undefined);
      const store = await stories();
      if (tool === "story" && p.action === "start") {
        const plan = id(p.plan, CONTENT_ID);
        const content = plan ? await store.getContent(plan) : undefined;
        if (content?.kind !== "story") return undefined;
        let written: Plan;
        try {
          written = JSON.parse(content.data) as Plan;
        } catch {
          return undefined;
        }
        const named = typeof p.player === "string" && p.player.trim() !== "";
        // a reward to choose pays as a fixed reward does (#402): either makes the story a gift
        const pays = Array.isArray(written.quests) && everyQuest(written).some((q) => q.rewards?.length || q.choose?.length);
        // a notice step asks the game to watch its player's quests, group or collections (#556, #558): from outside a turn
        // only a person starts that on a named player, as for a story the server already runs
        const notices = Array.isArray(written.quests) && everyQuest(written).some((q) => Array.isArray(q.steps) && q.steps.some((st) => st.kind === "notice"));
        return {
          ...(!named && typeof written.for === "string" && written.for.trim() ? { for: written.for.trim().toLowerCase() } : {}),
          ...(Array.isArray(written.quests) && fightsIn(written) ? { stages: true } : {}),
          ...(pays ? { gives: "earned" as const } : {}),
          // the character it watches is the one it is started on: said, so the person who decides reads whom
          ...(notices ? { existing: true, ...(named ? { for: String(p.player).trim().toLowerCase() } : {}) } : {}),
        };
      }
      if (tool === "story" && (p.action === "restage" || p.action === "close")) {
        const story = id(p.story, STORY_ID);
        if (!story) return undefined;
        const run = await runner.run(story);
        if (run && !run.rehearsal) {
          const running = run.state === "running";
          // a restage sets up the open step again: it stages what that step stages, and one that completes its task by
          // itself (a plain message, a scene with nobody to defeat) is held as an advance is (#543)
          const step = p.action === "restage" && running ? await runner.restaged(story) : undefined;
          return {
            for: run.player,
            story,
            ...(running ? { existing: true } : {}),
            ...(step && stagesFight(step) ? { stages: true } : {}),
            ...(step && stepCompletes(step) ? { request: true, gives: true } : {}),
          };
        }
        const kept = await store.getStory(story);
        return kept ? { for: kept.player, story } : undefined;
      }
      // a question closed early acts on the character it was asked of (#596), read from the question
      if (tool === "ask" && p.action === "close") {
        const ask = id(p.id, ASK_ID);
        const q = ask ? await verbs.question(ask) : undefined;
        return q ? { for: q.player.toLowerCase() } : undefined;
      }
      if (tool === "actor") {
        const oid = id(p.actor, OBJECT_ID);
        if (!oid) return undefined;
        const r = await actorPlaced(oid, signal);
        if (!r) return { unknown: `actor ${oid} was not placed by a scene of this server in this run of the game, or is gone, so whom it acts on is not known` };
        return { for: r.player, existing: true, ...(r.story ? { story: r.story } : {}) };
      }
      return undefined;
    },

    /**
     * The story the game's event that started turn `n` was about (#543, `RoleContext.turnStory`): a story's own, a scene's
     * (the story its actors were placed for, read when the turn was queued and kept on it: `scene <id> of story <story>`),
     * or the one of the turn a question's answer or a person's decision continues. Undefined: none.
     */
    async turnStory(n: number, _signal?: AbortSignal): Promise<string | undefined> {
      const store = await stories();
      let at: number | undefined = n;
      for (let hops = 0; hops < 4 && at !== undefined; hops++) {
        const about: string = (await store.getTurn(at))?.about ?? "";
        const scene = /^scene \S+ of story (\S+)$/.exec(about);
        if (scene) return scene[1];
        const m = /^(story|question|approval) (\S+)$/.exec(about);
        if (!m) return undefined;
        const [, kind, what] = m as unknown as [string, string, string];
        if (kind === "story") return what;
        if (kind === "question") {
          const kept = await store.kvGet(`ask:${what}`);
          const turn = kept ? Number((JSON.parse(kept) as { turn?: unknown }).turn) : NaN;
          at = Number.isInteger(turn) ? turn : undefined;
          continue;
        }
        at = (await store.getApproval(Number(what)))?.turn;
      }
      return undefined;
    },

    /**
     * The story an actor a scene placed serves, as the service has it now (#543): read when a turn its moment wakes is
     * queued, and kept on the turn. Undefined: no scene of this server placed it in this run of the game, or it is gone.
     */
    async actorStory(oid: string, signal?: AbortSignal): Promise<string | undefined> {
      return (await actorPlaced(oid, signal).catch(() => undefined))?.story;
    },

    questItem,

    /** The answer of catalog kind=quest_item: which items a ground quest gives, asks for, counts or pays, and which support may give back. */
    questItemLines: (query: string, signal?: AbortSignal): Promise<string> => questItems.lines(query, signal),

    templateClass,
    objectFitRefusal: fit.objectRefusal,

    /** The answer of catalog kind=fit (#557): whether a name may be placed or given, and here, with the reason of each step. */
    async fitLines(name: string, use: FitUse, at: { planet: string; x: number; z: number } | undefined, signal?: AbortSignal): Promise<string> {
      return fitLines(await fit.answer(name, use, at, signal));
    },

    /** The places on the planets' own maps, as last read (a support plan's warp must go to one, or to a place of the lore). */
    async mapPlaces(signal?: AbortSignal): Promise<Array<{ planet: string; x: number; z: number }> | undefined> {
      try {
        return (await maps(false, signal)).flatMap((m) => m.places.map((p) => ({ planet: m.planet, x: p.x, z: p.z })));
      } catch {
        return undefined;
      }
    },

    /**
     * Does this character's inventory hold this static item now? Read from the bridge's inventory
     * (`object id=name` for the first 60 objects). Undefined when it cannot be read, or when the
     * inventory holds more than the 60 listed and the item is not among them.
     */
    async holds(player: string, item: string, signal?: AbortSignal): Promise<boolean | undefined> {
      try {
        const text = await readVerb("inventory", { player: playerArg(player) }, signal);
        const line = text.split(/\r?\n/).find((l) => /inventory \d+ item\(s\):/.test(l));
        if (!line) return undefined;
        const names = [...line.matchAll(/ \d+=(\S+)/g)].map((m) => m[1]);
        if (names.includes(item)) return true;
        return /\(first 60\)/.test(line) ? undefined : false;
      } catch {
        return undefined;
      }
    },

    /** The tool resources, actions density and richest: the bridge verb resource, read only (ground.ts). */
    ground: (p: Record<string, unknown>, signal?: AbortSignal): Promise<string> => ground.tool(p, signal),

    /** The richest point of a type on a planet, found once and kept (ground.ts): what an arc's pattern fills its place from. */
    richest: (planet: string, type: string, signal?: AbortSignal) => ground.richest(planet, type, signal),

    /**
     * grant, and every other way something is given: a quest's reward and a phase's payout
     * come through here too, with `from` saying which. What reaches the game is recorded.
     */
    async grant(p: Record<string, unknown>, signal?: AbortSignal, from?: GiftFrom): Promise<string> {
      if (p.action === "clear_unsettled") return clearUnsettledGrant(playerArg(p.player), p.request, p.outcome, signal);
      if (p.action === "pay_owed") return payOwed(p, signal);
      return (await grantNow(p, signal, from)).text;
    },

    async player(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      const action = p.action;
      if (typeof action !== "string" || !(PLAYER_ACTIONS as readonly string[]).includes(action)) {
        throw new Refusal(`action must be one of ${PLAYER_ACTIONS.join(", ")}`);
      }
      if (WAYPOINT_ACTIONS.includes(action)) return verbs.waypoint(p, signal);
      const params: Record<string, string | number | undefined> = { player, action };
      let detail = `${action} ${player}`;
      if (action === "warp") {
        if (typeof p.scene !== "string" || !SCENE.test(p.scene.trim())) throw new Refusal("warp needs scene, e.g. tatooine (lower case)");
        params.scene = p.scene.trim();
        params.x = coord(p.x, "x");
        params.y = coord(p.y, "y", 0);
        params.z = coord(p.z, "z");
        detail += ` to ${params.scene} ${params.x} ${params.y} ${params.z}`;
      }
      if (action === "revoke_skills") {
        const raw = Array.isArray(p.prefixes) ? p.prefixes : typeof p.prefixes === "string" ? p.prefixes.split(",") : null;
        const prefixes = (raw ?? []).map((x) => (typeof x === "string" ? x.trim().toLowerCase() : "")).filter(Boolean);
        if (!prefixes.length) throw new Refusal("revoke_skills needs prefixes: skill name prefixes, comma separated, e.g. combat_marksman,outdoors_scout");
        const bad = prefixes.find((x) => !SKILL_PREFIX.test(x));
        if (bad !== undefined) throw new Refusal(`bad prefix "${bad}": 6 to 60 of a-z, 0-9, _ (every skill starting with it is revoked)`);
        params.prefixes = prefixes.join(",");
        detail += ` prefixes ${params.prefixes}`;
      }
      guardProtected(player, `${action} on ${player}`);
      return asyncVerb("act", params, { tool: "player", player, detail, undoable: false }, signal);
    },

    async inspect(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      return readVerb("inspect", { player: playerArg(p.player) }, signal);
    },

    async quest(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      if (typeof p.action !== "string" || !(QUEST_ACTIONS as readonly string[]).includes(p.action)) {
        throw new Refusal(`action must be one of ${QUEST_ACTIONS.join(", ")}`);
      }
      const action = p.action as QuestAction;
      if (action === "list") {
        const state = p.state === undefined || p.state === null || p.state === "" ? "active" : p.state;
        if (state !== "active" && state !== "completed") throw new Refusal("state must be active or completed");
        let match: string | undefined;
        if (p.match !== undefined && p.match !== null && p.match !== "") {
          if (typeof p.match !== "string" || !QUEST_MATCH.test(p.match.trim().toLowerCase())) throw new Refusal("match: part of a quest name (a-z, 0-9, _ and /)");
          match = p.match.trim().toLowerCase();
        }
        return readVerb("quest", { player, action, state, match }, signal);
      }
      if (typeof p.name !== "string" || !QUEST_NAME.test(p.name.trim().toLowerCase())) {
        throw new Refusal(`action=${action} needs name: a ground quest name such as legacy_head_start (a-z, 0-9, _ and /); find names with catalog kind=quest`);
      }
      const name = p.name.trim().toLowerCase().replace(/^quest\//, "");
      if ((QUEST_READS as readonly string[]).includes(action)) return readVerb("quest", { player, action, name }, signal);
      if (action === "signal") {
        // the tool's argument is signal_name: `signal` here is the call's AbortSignal
        if (typeof p.signal_name !== "string" || !QUEST_SIGNAL.test(p.signal_name.trim())) {
          throw new Refusal("action=signal needs signal_name: the signal the quest's waiting step listens for (letters, digits, _ and -), as quest action=status lists it");
        }
        const wake = p.signal_name.trim();
        guardProtected(player, `quest signal on ${player}`);
        // an older bridge does not know the action: never sent to find out
        const info = await verbs.bridgeInfo(signal).catch(() => undefined);
        if (!info) throw new Refusal("quest action=signal needs bridge 9; the game did not report its bridge version", 4);
        if (!answers(info, "questSignal")) throw new Refusal(missingAnswer("quest action=signal", "questSignal", info), 4);
        // A signal can finish the quest and pay what it pays, so count it as for complete: what its tables say (#543)
        const paid = await questPaid(name, player, signal);
        return givenByTheGame(player, paid.items, paid.unknown, `quest signal ${wake} to ${name}`, () =>
          asyncVerb("quest", { player, action, name, signal: wake }, { tool: "quest", player, detail: `quest signal ${wake} to ${name} for ${player}`, undoable: false }, signal), signal);
      }
      guardProtected(player, `quest ${action} on ${player}`);
      const detail = `quest ${action} ${name} for ${player}`;
      // a quest granted or completed pays what the game's own quest pays (#510): held and recorded as a gift
      if (action === "grant" || action === "complete") {
        const paid = await questPaid(name, player, signal);
        return givenByTheGame(player, paid.items, paid.unknown, `quest ${action} ${name}`, () => asyncVerb("quest", { player, action, name }, { tool: "quest", player, detail, undoable: false }, signal), signal);
      }
      return asyncVerb("quest", { player, action, name }, { tool: "quest", player, detail, undoable: false }, signal);
    },

    async faction(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      const action = oneOf(p.action, FACTION_ACTIONS, "action");
      if (action === "get") return readVerb("faction", { player, action }, signal);
      const params: Record<string, string | number | undefined> = { player, action };
      if (action === "set") {
        params.faction = oneOf(p.faction, [...FACTIONS, "neutral"], "faction");
        if (p.status !== undefined && p.status !== null && p.status !== "") params.status = oneOf(p.status, FACTION_STATUS, "status");
      } else {
        params.faction = oneOf(p.faction, FACTIONS, "faction");
        params.value = wholeIn(p.value, "value (the standing to set)", -5000, 5000);
      }
      guardProtected(player, `faction ${action} on ${player}`);
      const detail = `faction ${action} ${params.faction}${params.status ? ` ${params.status}` : ""}${params.value !== undefined ? ` ${params.value}` : ""} for ${player}`;
      return asyncVerb("faction", params, { tool: "faction", player, detail, undoable: false }, signal);
    },

    async badge(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      const action = oneOf(p.action, BADGE_ACTIONS, "action");
      const name = nameArg(p.name, SLOT_NAME, "name: the badge's collection slot name (letters, digits, _); find it with find under datatables/collection");
      if (action === "has") return readVerb("badge", { player, action, name }, signal);
      guardProtected(player, `badge ${action} on ${player}`);
      const sent = () => asyncVerb("badge", { player, action, name }, { tool: "badge", player, detail: `badge ${action} ${name} for ${player}`, undoable: false }, signal);
      // a badge given is a gift, as grant kind=badge is (#510)
      return action === "grant" ? givenByTheGame(player, [{ kind: "badge", name, amount: 1 }], [], `badge ${name}`, sent, signal) : sent();
    },

    async collection(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      const action = oneOf(p.action, COLLECTION_ACTIONS, "action");
      const name = nameArg(p.name, SLOT_NAME, `name: the ${action === "status" ? "collection" : "collection slot"} name (letters, digits, _); find it with find under datatables/collection`);
      if (action !== "add") return readVerb("collection", { player, action, name }, signal);
      const count = wholeIn(p.count, "count", 1, 1000, 1);
      guardProtected(player, `a collection change on ${player}`);
      // a collection's slot given, as many as the count (#543); one that completes the collection pays the collection's
      // own reward, which its script pays and no table says: the service cannot count it, so it waits for a person
      const reward = `a slot that completes its collection pays the collection's own reward, which its script pays and no table of the game says`;
        return givenByTheGame(player, [{ kind: "collection", name, amount: count }], (await capsNow()) ? [reward] : [], `collection ${name}`, () => asyncVerb("collection", { player, action, name, count }, { tool: "collection", player, detail: `collection add ${count} to ${name} for ${player}`, undoable: false }, signal), signal);
    },

    async objvar(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      const action = oneOf(p.action, OBJVAR_ACTIONS, "action");
      if (action === "list") {
        const prefix = p.name === undefined || p.name === null || p.name === "" ? undefined : nameArg(p.name, OBJVAR_NAME, "name: an object variable prefix (letters, digits, _ and .)");
        return readVerb("objvar", { player, action, name: prefix }, signal);
      }
      const name = nameArg(p.name, OBJVAR_NAME, "name: the object variable name (letters, digits, _ and .)");
      if (action === "get") return readVerb("objvar", { player, action, name }, signal);
      const params: Record<string, string | number | undefined> = { player, action, name };
      if (action === "set") {
        const type = oneOf(p.type, OBJVAR_TYPES, "type");
        const raw = typeof p.value === "number" ? String(p.value) : p.value;
        if (typeof raw !== "string" || raw.length > OBJVAR_VALUE_MAX) throw new Refusal(`value: text of at most ${OBJVAR_VALUE_MAX} characters`);
        if (type === "int" && !/^-?\d{1,9}$/.test(raw.trim())) throw new Refusal("value must be a whole number for type=int");
        if (type === "float" && !/^-?\d{1,12}(\.\d{1,6})?$/.test(raw.trim())) throw new Refusal("value must be a number for type=float");
        params.type = type;
        params.value = raw;
      }
      guardProtected(player, `objvar ${action} on ${player}`);
      return asyncVerb("objvar", params, { tool: "objvar", player, detail: `objvar ${action} ${name} on ${player}`, undoable: false }, signal);
    },

    async inventory(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      return readVerb("inventory", { player: playerArg(p.player) }, signal);
    },

    async lots(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      if (p.delta === undefined || p.delta === null || p.delta === 0) return readVerb("lots", { player }, signal);
      const delta = wholeIn(p.delta, "delta", -50, 50);
      guardProtected(player, `a lot change on ${player}`);
      return asyncVerb("lots", { player, delta }, { tool: "lots", player, detail: `lots ${delta > 0 ? "+" : ""}${delta} for ${player}`, undoable: false }, signal);
    },

    async broadcast(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const scope = oneOf(p.scope, BROADCAST_SCOPES, "scope");
      if (typeof p.text !== "string" || !p.text.trim() || p.text.trim().length > BROADCAST_MAX || /[\r\n]/.test(p.text)) {
        throw new Refusal(`text: one line of 1 to ${BROADCAST_MAX} characters`);
      }
      const text = p.text.trim();
      // Everyone on a planet or in the galaxy reads it: a person decides.
      if (scope !== "area") needsPerson(`a ${scope} broadcast reaches every player there`);
      if (scope === "galaxy") {
        return asyncVerb("broadcast", { scope, text }, { tool: "broadcast", detail: `broadcast to the galaxy: ${text}`, undoable: false }, signal);
      }
      const player = playerArg(p.player, "player (the broadcast is centred on this character)");
      const range = scope === "area" ? wholeIn(p.range, "range (m)", 1, 256, 64) : undefined;
      const where = scope === "area" ? `within ${range} m of ${player}` : `on ${player}'s planet`;
      return asyncVerb("broadcast", { player, scope, text, range }, { tool: "broadcast", player, detail: `broadcast ${where}: ${text}`, undoable: false }, signal);
    },

    /** The ruleset refused a placement before any role's limits or policy can ask for approval. */
    async placementLootPreflight(p: Record<string, unknown>): Promise<string | undefined> {
      if (p.loot !== "stock") return undefined;
      const { rule, label } = await stockLootNow();
      return rule === "refused" ? stockLootPlacementWords(label) : undefined;
    },

    /**
     * world action=remove of a war-points change (kind gcw) is refused before any approval (#596): the game counted the
     * points into its score, and nothing takes them back. A push the other way is a new change.
     */
    async worldRemovePreflight(p: Record<string, unknown>): Promise<string | undefined> {
      if (p.action !== "remove" || typeof p.change !== "string" || !WORLD_ID.test(p.change.trim())) return undefined;
      const c = await (await stories()).getWorldChange(p.change.trim());
      return c && c.state !== "removed" && specOf(c)?.kind === "gcw" ? warPointsStay(c.id) : undefined;
    },

    /** The same rule for starting or scheduling an arc with stored world changes. */
    async arcLootPreflight(p: Record<string, unknown>): Promise<string | undefined> {
      if (p.action !== "start" && p.action !== "schedule") return undefined;
      if (typeof p.arc !== "string" || !CONTENT_ID.test(p.arc.trim())) return undefined;
      const arc = await (await stories()).getContent(p.arc.trim());
      if (arc?.kind === "arc") return arcStockLootRefusal(arc.title, phasesOf(arc));
      return undefined;
    },

    async spawn(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      if (typeof p.mobile !== "string" || !ITEM_NAME.test(p.mobile.trim())) {
        throw new Refusal("mobile: a creature name from creatures.tab (catalog kind=creature)");
      }
      const mobile = p.mobile.trim();
      const count = wholeIn(p.count, "count", 1, SPAWN_MAX, 1);
      const radius = wholeIn(p.radius, "radius (m)", 1, SPAWN_RADIUS_MAX, 15);
      const level = p.level === undefined || p.level === null ? undefined : wholeIn(p.level, "level", 1, 90);
      const pay = payoutArgs(p);
      guardProtected(player, `a spawn at ${player}`);
      const detail = `${count} x ${mobile} within ${radius} m of ${player}${level ? ` at level ${level}` : ""}${pay.loot !== "none" || pay.xp !== "stock" ? `, ${payoutWords(pay)}` : ""}`;
      const xp = await holdCreaturePay(player, count, mobile, level, pay, signal);
      const sent = await sentVerb("spawn", { player, mobile, count, radius, level, loot: pay.loot, xp: pay.xp }, { tool: "spawn", player, detail, undoable: true }, signal);
      const note = await recordCreaturePay(player, mobile, pay, xp, count, sent, `${count} x ${mobile} spawned for ${player}`, "spawn");
      return note ? `${sent.text}\n${note}` : sent.text;
    },

    async undo(id: unknown, signal?: AbortSignal): Promise<string> {
      const wanted = typeof id === "string" && id.trim() ? id.trim() : undefined;
      if (wanted) {
        const entry = journal.find((e) => e.id === wanted);
        if (!entry) return `nothing to undo: ${wanted} is not in the journal (${kept})`;
        if (!entry.undoable && entry.tool === "eval") {
          return `${wanted} (eval mode=${entry.mode ?? "?"}) has no undo body${entry.ok === false ? " (and it failed)" : ""}. Reverse it with another eval if needed.`;
        }
        if (!entry.undoable) {
          return `${wanted} (${entry.tool} ${entry.detail}) is not undoable: credits, skills, xp, buffs, player actions, tells and QA tool commands have no inverse. Reverse it by hand if needed.`;
        }
      }
      const target = undoTarget(journal, wanted);
      if (!target) return "nothing to undo: no journalled grant, spawn or eval with an undo that has not been undone";
      if (target.tool === "eval") {
        if (target.ok === undefined) applyResult(target, await d.findResult(target.id, signal));
        if (target.ok === false) return `${target.id} failed on the server; nothing to undo`;
        if (target.ok === undefined) return `cannot undo ${target.id} yet: its result has not arrived (events types=result). Try again shortly.`;
        const r = await runEval(target.undoCode ?? "", { mode: "undo", player: target.player, args: target.args ?? {}, undoes: target.id }, signal);
        record({
          t: d.iso(),
          id: r.id,
          tool: "undo",
          player: target.player,
          detail: `eval undo of ${target.id} (${target.detail})${r.compiled ? "" : ": did not compile"}`,
          ok: r.ok,
          undoable: false,
          undoes: target.id,
          code: target.undoCode,
        });
        return `${evalHead(r, `undo of ${target.id}, eval`)}\n${clipResult(r.text)}`;
      }
      if (target.loot) {
        const drops = target.loot.drops;
        if (!drops) return `cannot undo ${target.id} until its loot result is checked. Repeat the original grant to read the result without rolling again.`;
        const repeated = new Set<string>();
        const seen = new Set<string>();
        for (const { id } of drops) {
          if (seen.has(id)) repeated.add(id);
          seen.add(id);
        }
        const refused: string[] = [];
        const safe: string[] = [];
        for (const { id, outcome, units, stacks } of drops) {
          if (id === "0") refused.push(`Cannot undo ${outcome} (${units} unit(s)): the game could not find the drop after stacking.`);
          else if (repeated.has(id) || stacks || units > 1) refused.push(`Cannot undo ${outcome} (${units} unit(s) at ${id}): the bridge cannot remove just the units from this grant.`);
          else safe.push(id);
        }
        if (safe.length) {
          const oids = safe.join(",");
          const undone = await sentVerb("destroy", { oids }, { tool: "undo", player: target.player, detail: `destroy ${oids} (loot grant ${target.id})`, undoable: false, undoes: target.id }, signal);
          refused.push(undone.text);
        }
        return refused.join("\n");
      }
      if (!target.objects?.length) {
        applyResult(target, await d.findResult(target.id, signal));
      }
      if (target.ok === false) return `${target.id} failed on the server; nothing to undo`;
      if (!target.objects?.length) {
        return `cannot undo ${target.id} yet: no result with object ids has arrived for it (events types=result). Try again shortly.`;
      }
      // A waypoint is taken out of the datapad by the verb that put it there, not destroyed as an object.
      if (target.tool === "waypoint") return verbs.waypointUndo(target, signal);
      const oids = target.objects.join(",");
      const undone = await sentVerb("destroy", { oids }, { tool: "undo", player: target.player, detail: `destroy ${oids} (${target.detail})`, undoable: false, undoes: target.id }, signal);
      // a scene's actors taken out: whom they were placed for goes with them (#543)
      if (target.tool === "scene" && undone.ok !== false) await forgetActors(target.objects);
      return undone.text;
    },

    async history(limit: unknown, signal?: AbortSignal): Promise<string> {
      const n = Math.min(Math.max(1, Math.floor(num(limit) ?? 20)), 200);
      const recent = journal.slice(-n);
      if (!recent.length) return `the journal is empty (${kept})`;
      for (const e of recent) {
        if (e.ok === undefined && e.tool !== "tell") applyResult(e, await d.findResult(e.id, signal));
      }
      return recent.map(formatJournalEntry).join("\n");
    },

    sendTell,

    async tell(to: unknown, text: unknown, signal?: AbortSignal): Promise<string> {
      const r = await sendTell(to, text, signal);
      record({ t: d.iso(), id: r.ids[0] ?? "-", tool: "tell", player: r.to, detail: `${r.parts.length} tell(s) from ${s.agentChatName}`, ok: true, undoable: false });
      return `sent ${r.parts.length} tell(s) to ${r.to} from ${s.agentChatName}`;
    },

    async qatool(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      if (!s.staffCharacters.length) {
        throw new Refusal("qatool is off: config staffCharacters is empty (the characters it may run /qatool as)");
      }
      if (!isNamed(s.staffCharacters, player)) {
        throw new Refusal(`${player} is not in config staffCharacters (${s.staffCharacters.join(", ")}); qatool runs only as a listed staff character`);
      }
      const command = typeof p.command === "string" ? p.command.trim().replace(/^\/?qatool\s+/i, "") : "";
      if (!command) throw new Refusal("command: the /qatool subcommand and its arguments, e.g. `heal`");
      if (/[\r\n]/.test(command)) throw new Refusal("command must be one line");
      if (command.length > 500) throw new Refusal("command is longer than 500 characters");
      return asyncVerb("qatool", { player, command }, { tool: "qatool", player, detail: `/qatool ${command}`, undoable: false }, signal);
    },

    /** lore: the approved content that applies now, a kind of it, or one piece in full. Read-only. */
    async lore(p: Record<string, unknown>): Promise<string> {
      const store = await stories();
      const drafts = p.drafts === true;
      // planet=: what applies there, those for everywhere and those for it (#197). Every line says where it applies.
      const planet = p.planet === undefined || p.planet === null || p.planet === "" ? undefined : oneOf(typeof p.planet === "string" ? p.planet.trim().toLowerCase() : p.planet, CHRONICLE_PLANETS, "planet");
      const here = (c: Content) => planet === undefined || inScope(c, planet);
      const states = drafts ? (["draft", ...CANON_STATES] as const) : CANON_STATES;
      if (p.id !== undefined && p.id !== null && p.id !== "") {
        const c = await store.getContent(nameArg(p.id, CONTENT_ID, "id: a content id from lore"));
        if (!c || !(states as readonly string[]).includes(c.state)) throw new Refusal("no such content in the lore (lore lists it; drafts=true includes drafts)");
        return formatContentFull(c);
      }
      if (p.kind !== undefined && p.kind !== null && p.kind !== "") {
        const kind = oneOf(p.kind, CONTENT_KINDS, "kind");
        const rows = (await store.listContent({ kind, states })).filter(here);
        if (!rows.length) return `(no ${kind} in the lore${drafts ? " or in draft" : ""}${planet ? ` that applies on ${planet}` : ""})`;
        return rows.map((c) => `${formatContentLine(c)}${c.state === "draft" ? "  (DRAFT: not approved)" : ""}`).join("\n");
      }
      const now = Date.parse(d.iso());
      const all = (await store.listContent({ states: CANON_STATES })).filter(here);
      const of = (kind: ContentKind) => all.filter((c) => c.kind === kind);
      const out: string[] = planet ? [`ON ${planet} (and everywhere): what does not apply there is left out`, "SETTING"] : ["SETTING"];
      const head = out.length;
      // the configuration's line is the fallback only: told while the lore has no approved setting for everywhere (#482, D1)
      if (s.setting && configSettingTold(all)) out.push(s.setting);
      for (const c of of("setting")) out.push(`${c.title}${whereLabel(c)}: ${c.text}`);
      if (out.length === head) out.push("(nothing written yet)");
      out.push("THEMES");
      // only the themes in force (themes.ts: approved, switched on, their time has come, and room for them), each with
      // until when; one whose time begins within seven days is told as coming, so that a story can lead into it (#486)
      const themes = (await themesNow(store, now, await arcFacts())).filter((t) => here(t.theme)).flatMap((t) => {
        const told = themeTold(t, now);
        const c = t.theme;
        // its whole text, as a setting's: one rule for how much of either is told (#482, D5)
        return told ? [`${told.as === "coming" ? "coming: " : ""}${c.title}${toldDates(told)}: ${c.text}${whereLabel(c)}  (${c.id})`] : [];
      });
      out.push(...(themes.length ? themes : [of("theme").length ? "(none in force)" : "(none)"]));
      out.push("SERVER EVENTS");
      // by its time (when.ts): running in its window, upcoming two weeks before one, each year's for one that comes back
      const events = of("event").flatMap((c) => {
        const force = inForce(c, now);
        const at = toldAs(force, now);
        return at ? [`${at}: ${formatContentLine(c, windowNow(force))}`] : [];
      });
      out.push(...(events.length ? events : ["(none running or near)"]));
      out.push("ARCS");
      const arcs = await arcLines(store, now, 400, here);
      out.push(...(arcs.length ? arcs : ["(none running)"]));
      // what starts within seven days: its title and summary, never its phases (#191)
      out.push(...(await comingFor(store, now, here)));
      const running = new Set((await store.listArcRuns(["running", "suspended"])).map((r) => r.arc));
      const waiting = of("arc").filter((c) => c.state === "approved" && !running.has(c.id));
      out.push(...waiting.map((c) => labelled(patternOf(c) ? `pattern (never started; drafts are written from it): ${c.title}  (${c.id})` : `approved, not started: ${c.title}: ${c.summary}  (${c.id})`, whereLabel(c))));
      const rest = CONTENT_KINDS.filter((k) => !["setting", "theme", "event", "arc"].includes(k)).map((k) => `${k}: ${of(k).length}`);
      out.push("ALSO IN THE LORE (lore kind=<kind> lists them, id=<id> reads one)", rest.join(", "));
      return out.join("\n");
    },

    /** draft: write a draft piece of content, or a new version of a draft. A person approves it. */
    async draft(p: Record<string, unknown>): Promise<string> {
      const store = await stories();
      const given = p.id !== undefined && p.id !== null && p.id !== "";
      const id = given ? nameArg(p.id, CONTENT_ID, "id: the id of a draft to rewrite") : storyId(typeof p.title === "string" ? p.title : "content", Math.random());
      const old = given ? await store.getContent(id) : undefined;
      if (given && !old) throw new Refusal(`no content ${id}: leave id out to write a new draft`);
      if (old && old.state !== "draft") throw new Refusal(`${id} is ${old.state}, not a draft: only the owner changes approved content. Write a new draft and say which piece it replaces.`);
      let input;
      try {
        // who and where (#197, #496): each word as given (none is everywhere, every side, every level), or as it was when it is left out
        const was = old?.scope;
        const named = (v: unknown) => v !== undefined;
        const scope =
          !named(p.sides) && !named(p.levels) && !namesWho(was)
            ? named(p.planets)
              ? p.planets
              : was
            : { planets: named(p.planets) ? p.planets : (was?.planets ?? []), sides: named(p.sides) ? p.sides : was?.sides, levels: named(p.levels) ? p.levels : was?.levels };
        input = checkContent({ ...p, kind: old ? old.kind : p.kind, scope }, id, CHRONICLE_PLANETS);
      } catch (e) {
        if (e instanceof ContentProblem) throw new Refusal(e.message);
        throw e;
      }
      if (!old) {
        // one piece, one draft: writing it again makes a copy nobody asked for
        const twin = (await store.listContent({ kind: input.kind, states: ["draft"] })).find((c) => c.title.trim().toLowerCase() === input.title.toLowerCase());
        if (twin) throw new Refusal(`a draft called "${twin.title}" already exists: ${twin.id}. To change it, send it again with id=${twin.id}; for a different piece, give it a different title.`);
      }
      let checked = "";
      if (input.kind === "story") {
        // a story that names no level is held to the table for level 1 when it is written (#314)
        const problems = [...((await capsNow()) ? unlevelledRewardProblems(JSON.parse(input.data) as Plan) : []), ...(await verifyPlan(JSON.parse(input.data) as Plan))];
        if (problems.length) throw new Refusal(`the story is not complete: it names something this game does not have, a place where no player can stand, or a reward above the table for its level (level 1 when it names none). Nothing was saved.\n${problems.map((x, i) => `${i + 1}. ${x}`).join("\n")}\nFix these and save again${old ? ` with id=${id}` : ""}.`);
        checked = ` Every creature, item, relic and planet in it was checked against the game. So was the place of every scene and thing to find, on a planet that runs.${await notUpNote(planRefs(JSON.parse(input.data) as Plan).planets)}`;
      }
      if (input.kind === "arc") {
        let phases: ReturnType<typeof checkPhases> = [];
        try {
          phases = checkPhases(JSON.parse(input.data));
        } catch {
          phases = []; // checkContent has said what is wrong with them
        }
        const problems = [...(await verifyWorld(phases)), ...(await untilProblems(phases))];
        if (problems.length) throw new Refusal(`the arc names something this game does not have, or puts something where no player can stand. Nothing was saved.\n${problems.map((x, i) => `${i + 1}. ${x}`).join("\n")}\nFix these and save again${old ? ` with id=${id}` : ""}.`);
        const timing = await scheduleProblemsIn(store, { id, data: input.data, starts: input.starts, ends: input.ends }, false);
        if (timing.length) throw new Refusal(`${scheduleRefusal(input.title, timing)}\nNothing was saved. Fix these and save again${old ? ` with id=${id}` : ""}.`);
        if (phases.some((ph) => ph.world?.some((w) => w.kind !== "gcw"))) checked = " The place of each of its world changes on a planet that runs was checked against the game.";
        checked += await notUpNote(phases.flatMap((ph) => (ph.world ?? []).map(zoneOf)));
      }
      if (input.kind === "theme") {
        const problems = await themeUntilProblems(input);
        if (problems.length) throw new Refusal(`the theme names something this game does not have. Nothing was saved.\n${problems.map((x, i) => `${i + 1}. ${x}`).join("\n")}\nFix these and save again${old ? ` with id=${id}` : ""}.`);
      }
      if (input.kind === "event") {
        const hc = await holidayCheck(input.data);
        if (hc.problems.length) throw new Refusal(`${hc.problems.join("\n")}\nNothing was saved.`);
        checked += hc.note;
      }
      if (input.kind === "cast") {
        const problems = await names.problems(worldRefs(JSON.parse(input.data || "{}")));
        if (problems.length) throw new Refusal(`${problems.join("\n")}\nNothing was saved. Give the cast entry a creature the game has (data.mobile).`);
      }
      // where it applies (#197): an arc's world changes inside its planets, a character placed only on theirs
      const outside = await scopeProblemsIn(store, input);
      if (outside.length) throw new Refusal(`it is placed outside where it applies. Nothing was saved.\n${outside.map((x, i) => `${i + 1}. ${x}`).join("\n")}\nMove what is outside, or change planets${old ? `, and save again with id=${id}` : ""}.`);
      // the playable stories an arc's phases name (#497): approved stories of the lore, inside where the arc applies
      const named = await storyProblemsIn(store, input);
      if (named.length) throw new Refusal(`a phase names a story that is not an approved playable story of the lore inside where the arc applies. Nothing was saved.\n${named.map((x, i) => `${i + 1}. ${x}`).join("\n")}\nName approved stories (lore kind=story), or leave stories out${old ? `, and save again with id=${id}` : ""}.`);
      const saved = await store.saveContent({ ...input, author: old && old.author !== "ai" ? "both" : "ai" }, "agent", d.iso());
      // an arc's dates against what runs or is on the roadmap (#318): a warning on the draft, never a refusal
      const overlaps = saved.kind === "arc" ? await draftWarnings(store, saved, Date.parse(d.iso())) : [];
      const warned = overlaps.length
        ? `\nWARNING: ITS DATES OVERLAP WHAT IS PLANNED. It was saved all the same, and a person sees this on the Server lore and Roadmap pages before approving it:\n${overlaps.map((x) => `- ${x}`).join("\n")}\nUnless the person asked for these dates, choose others: read arc action=roadmap with from and to around the dates you want, then send the draft again with id=${saved.id}. Otherwise tell the person it overlaps.`
        : "";
      // what was saved, read back from the store: tell the person this, and nothing the draft does not hold (#314)
      const stored = saved.kind === "story" ? await store.getContent(saved.id) : undefined;
      const savedPlan = stored ? (JSON.parse(stored.data) as Plan) : undefined;
      const kept = stored && savedPlan ? `\nWHAT WAS SAVED (read back from the lore: tell the person what this says, and nothing it does not)\n${planOutline(savedPlan, await castTitles(savedPlan, (cid) => store.getContent(cid)))}` : "";
      return `draft ${saved.id} saved (${saved.kind}, version ${saved.version}): "${saved.title}", ${appliesWords(saved)}.${checked} It is not approved lore yet: ${saved.kind === "story" ? "a person approves it on the Server lore page, and then it can be started for a character" : "in-game agents see it only after a person approves it"}.${kept}${warned}`;
    },

    /** activity: the tool calls agents have made through this server, newest first. Read-only. */
    async activity(p: Record<string, unknown>): Promise<string> {
      const store = await stories();
      const text = (v: unknown, what: string, pattern: RegExp) => (v === undefined || v === null || v === "" ? undefined : nameArg(v, pattern, what).toLowerCase());
      let since: string | undefined;
      if (p.since !== undefined && p.since !== null && p.since !== "") {
        const m = typeof p.since === "string" ? /^(\d+)([mhd])$/.exec(p.since.trim()) : null;
        if (!m) throw new Refusal("since: a duration such as 30m, 6h or 2d");
        since = new Date(Date.parse(d.iso()) - Number(m[1]) * { m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "m" | "h" | "d"]).toISOString();
      }
      const calls = await store.calls({
        tool: text(p.tool, "tool: a tool name", /^[a-z_]{1,60}$/),
        role: text(p.role, "role: developer, operator, qa, support, gamemaster, author or narrator", /^[a-z]{1,20}$/),
        story: text(p.story, "story: a story id", STORY_ID),
        player: p.player === undefined || p.player === null || p.player === "" ? undefined : playerArg(p.player),
        errorsOnly: p.errors_only === true,
        since,
        limit: p.limit === undefined || p.limit === null ? 20 : wholeIn(p.limit, "limit", 1, 200),
      });
      if (!calls.length) return "(no calls match)";
      const full = p.full === true;
      const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s).replace(/\s*\n\s*/g, " ⏎ ");
      return calls
        .map((c) => `${c.ts} ${c.agentName ? `${c.agentName}, ` : ""}${c.role}${c.client ? `/${c.client}` : ""} ${c.tool} ${c.isError ? "FAILED" : "ok"} ${c.ms} ms${c.story ? ` story=${c.story}` : ""}\n  args: ${full ? c.args : short(c.args, 300)}\n  result: ${full ? c.result : short(c.result, 300)}`)
        .join("\n");
    },

    /** story: the plan and the log of a story, kept by this server. Changes nothing in the game. */
    async story(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const action = oneOf(p.action, STORY_ACTIONS, "action");
      const store = await stories();
      if (action === "open") {
        const player = playerArg(p.player);
        const title = oneLine(p.title, "title", 60);
        if (typeof p.brief !== "string" || !p.brief.trim() || p.brief.trim().length > STORY_BRIEF_MAX) throw new Refusal(`brief: your plan for the story, 1 to ${STORY_BRIEF_MAX} characters`);
        if ((await store.countOpen(player)) >= STORY_OPEN_MAX) throw new Refusal(`${player} already has ${STORY_OPEN_MAX} open stories: close one first (story action=list player=${player})`);
        const story = await store.openStory({ id: storyId(title, Math.random()), player, title, brief: p.brief.trim() }, d.iso());
        return `story ${story.id} opened for ${player}: "${title}". Pass story=${story.id} to scene and chronicle, and note what happens.`;
      }
      if (action === "start") {
        const plan = nameArg(p.plan, CONTENT_ID, "plan: the id of an approved story of the lore (lore kind=story)");
        const player = p.player === undefined || p.player === null || p.player === "" ? undefined : playerArg(p.player);
        return runner.start(plan, player, signal);
      }
      if (action === "cancel") {
        return runner.cancel(nameArg(p.plan, CONTENT_ID, "plan: the id of the queued story"), playerArg(p.player));
      }
      if (action === "restage") {
        const id = nameArg(p.story, STORY_ID, "story: a story id from story");
        // a protected character's running story is set up again only with a person behind it (#543)
        const run = await runner.run(id);
        if (run && run.state === "running" && !run.rehearsal) guardProtected(run.player, `restaging story ${id} for ${run.player}`);
        return runner.restage(id);
      }
      // A rehearsal (#334): a story of the lore, a draft too, played for one test or team character, nothing paid or kept.
      if (action === "rehearse") {
        const plan = nameArg(p.plan, CONTENT_ID, "plan: the id of a story of the lore, a draft too (lore kind=story drafts=true)");
        const player = playerArg(p.player);
        const alone = p.quest !== undefined || p.step !== undefined;
        const step = alone ? { quest: wholeIn(p.quest ?? 1, "quest (from 1)", 1, 5) - 1, step: wholeIn(p.step ?? 1, "step (from 1)", 1, 10) - 1 } : undefined;
        await rehearsalAllowed(player, signal);
        return runner.rehearse(plan, player, whoAsks(), step);
      }
      if (action === "rehearsal") {
        const player = playerArg(p.player);
        const move = oneOf(p.move, REHEARSAL_MOVES, "move");
        // ending one is always allowed: it only takes things out
        if (move !== "end") await rehearsalAllowed(player, signal);
        return runner.steer(player, move, whoAsks());
      }
      if (action === "list") {
        const player = p.player === undefined || p.player === null || p.player === "" ? undefined : playerArg(p.player);
        const status = p.status === undefined || p.status === null ? "open" : oneOf(p.status, ["open", "closed", "all", "archived"] as const, "status");
        const rows = await store.listStories(status === "archived" ? { player, archived: "only" } : { player, status: status === "all" ? undefined : status });
        const queued = status === "open" || status === "all"
          ? await store.queuedStoryStarts(player, storyStartCutoff(d.iso()))
          : [];
        if (!rows.length && !queued.length) return `(no ${status === "all" ? "" : `${status} `}stories${player ? ` for ${player}` : ""})`;
        const online = new Map<string, string>();
        for (const name of new Set(rows.filter((r) => r.status === "open").map((r) => r.player))) {
          try {
            const reply = await d.bridge("whois", { player: name }, signal);
            online.set(name, reply.ok ? (/online=1/.test(reply.text) ? "online now" : "offline") : "unknown");
          } catch {
            online.set(name, "unknown");
          }
        }
        return [...rows.map((r) => `${r.id}  ${r.status}${r.result ? ` (${r.result})` : ""}  ${r.player}${online.has(r.player) && r.status === "open" ? ` (${online.get(r.player)})` : ""}  "${r.title}"  ${r.notes} note(s), last activity ${r.lastNote ?? r.updated}`),
          ...queued.map((q) => `${q.plan}  queued  ${q.player}  waiting for login (expires after ${STORY_START_DAYS} days, queued ${q.ts})`),
        ].join("\n");
      }
      if (action === "read") {
        const id = nameArg(p.story, STORY_ID, "story: a story id from story");
        const story = await store.getStory(id);
        if (!story) throw new Refusal(`no story ${id} (story action=list status=all shows them)`);
        // a story whose steps watch what the game notices about its player (#556, #558) is theirs: in a turn about another
        // player it is not read, so nothing the game noticed about one player reaches a turn about another
        const asker = callerNow()?.asker;
        if (asker && asker !== story.player) {
          const watched = await runner.run(id).catch(() => undefined);
          if (watched && everyQuest(watched.plan).some((q) => q.steps.some((st) => st.kind === "notice"))) {
            throw new Refusal(`story ${id} is ${story.player}'s and watches what the game notices about them (a notice step): in a turn about ${asker}, only ${asker}'s own such story is read`, 4);
          }
        }
        const notes = await store.notes(id, 40);
        return [
          `story ${story.id} (${story.status}${story.result ? `, ${story.result}` : ""}${story.archived ? ", archived" : ""}) for ${story.player}: "${story.title}"`,
          `opened ${story.created}, last activity ${story.updated}`,
          ...(await runner.status(id)),
          "BRIEF",
          await runner.shownBrief(id, story.brief),
          `LOG (${notes.length} newest)`,
          ...(notes.length ? notes.map((n) => `${n.ts} [${n.kind}] ${n.text}`) : ["(nothing logged yet)"]),
        ].join("\n");
      }
      if (action === "archive") {
        const id = nameArg(p.story, STORY_ID, "story: a story id from story");
        const closed = await store.getStory(id);
        if (!closed) throw new Refusal(`no story ${id} (story action=list status=all shows them)`);
        if (closed.status === "open") throw new Refusal(`story ${id} is open: close it first, with its outcome`);
        const away = p.restore !== true;
        await store.archiveStory(id, away, d.iso());
        return away ? `story ${id} archived: it is kept, and left out of lists (status=archived shows it)` : `story ${id} is back in the lists`;
      }
      const story = await openStory(p.story);
      if (action === "brief") {
        if (typeof p.brief !== "string" || !p.brief.trim() || p.brief.trim().length > STORY_BRIEF_MAX) throw new Refusal(`brief: 1 to ${STORY_BRIEF_MAX} characters`);
        await store.setBrief(story.id, p.brief.trim(), d.iso());
        await store.addNote(story.id, "plan", "the brief was rewritten", d.iso());
        return `brief of ${story.id} replaced`;
      }
      if (typeof p.text !== "string" || !p.text.trim() || p.text.trim().length > STORY_NOTE_MAX) throw new Refusal(`text: 1 to ${STORY_NOTE_MAX} characters`);
      if (action === "note") {
        await store.addNote(story.id, "note", p.text.trim(), d.iso());
        return `noted in ${story.id}`;
      }
      const result = p.result === undefined || p.result === null || p.result === "" ? "done" : oneOf(p.result, STORY_RESULTS, "result");
      // closing a story the server runs stops it: the Game master, the developer and a person do that; a role that only
      // keeps a story's notebook (the Writer, the narrator) closes its own notes, never a player's running story (#543)
      const by = callerNow();
      const stops = isService() || !by || by.person !== undefined || by.role === DEVELOPER_NAME || by.role === "gamemaster";
      const running = await runner.run(story.id);
      if (!stops && running && running.state === "running" && !running.rehearsal) throw new Refusal(`story ${story.id} is run by this server for ${running.player}: closing it stops it, which only the Game master or a person does. Write a note instead`);
      // stopping a protected character's running story waits for a person, as starting one does (#543)
      if (running && running.state === "running" && !running.rehearsal) guardProtected(running.player, `closing story ${story.id} of ${running.player}, which stops it`);
      await store.addNote(story.id, "outcome", p.text.trim(), d.iso());
      // a story the server runs ends through its runner (#543): what it placed is taken out and its quest leaves the
      // journal, so that nothing more is paid; its record is closed as abandoned, whatever outcome was given
      const ended = await runner.end(story.id, `closed before its end: ${p.text.trim()}`);
      if (ended) return ended;
      await store.closeStory(story.id, d.iso(), result);
      return `story ${story.id} closed (${result})`;
    },

    /**
     * arc: a server-wide story in phases. The arc is lore a person approved; this runs it:
     * start, count, advance, suspend, cancel. It changes nothing in the game by itself.
     */
    async arc(p: Record<string, unknown>): Promise<string> {
      const action = oneOf(p.action, ARC_ACTIONS, "action");
      const store = await stories();
      const nowIso = d.iso();
      const now = Date.parse(nowIso);
      // What runs and what is planned in a window, the next ninety days unless asked (#191, #318): what a new arc should not overlap.
      if (action === "roadmap") {
        let window;
        try {
          window = roadmapWindow(p.from, p.to, now);
        } catch (e) {
          throw new Refusal(e instanceof Error ? e.message : String(e));
        }
        const given = (v: unknown) => v !== undefined && v !== null && v !== "";
        const asked = given(p.from) || given(p.to);
        const day = (t: number) => new Date(t).toISOString().slice(0, 10);
        const arcs = await roadmapArcs(store);
        const lines = roadmapLines(roadmapBars(arcs, now), arcs, window);
        const coming = comingLines(arcs, now);
        const span = asked ? `from ${day(window.from)} to ${day(window.to)}` : `the next ${ROADMAP_DAYS} days, to ${day(window.to)} (from and to read other dates, up to a year and a half ahead)`;
        return [
          `ROADMAP, ${span} (the Roadmap page has the year; dates marked "about" are estimates, never dates the service keeps):`,
          ...(lines.length ? lines : [`(nothing runs, and nothing is on the roadmap, ${asked ? "in these dates" : `in the next ${ROADMAP_DAYS} days`})`]),
          ...(coming.length ? ["Announced to agents now (seven days before):", ...coming] : []),
        ].join("\n");
      }
      const news = await newsOptions();
      const facts = await arcFacts();
      await tickArcs(store, now, news, facts);
      if (action === "list") {
        const runs = await store.listArcRuns(p.all === true ? undefined : ["running", "suspended"]);
        const lines: string[] = [];
        for (const run of runs) {
          const arc = await store.getContent(run.arc);
          lines.push(`${run.arc}  ${arc ? `"${arc.title}"` : "(its content is gone)"}  ${arc ? standing(run, phasesOf(arc), now, facts) : run.state}`);
        }
        const waiting = (await store.listContent({ kind: "arc", states: ["approved"] })).filter((c) => !runs.some((r) => r.arc === c.id));
        for (const c of waiting) {
          const pattern = patternOf(c);
          const row = await store.getArcSchedule(c.id);
          const place = roadmapState(row, c, now);
          lines.push(
            pattern
              ? `${c.id}  "${c.title}"  a pattern: ${patternText(pattern)}; it is never started itself`
              : place && row
                ? `${c.id}  "${c.title}"  approved, ${place === "missed" ? `missed: ${row.status}` : `on the roadmap (${place}): ${row.status}`}`
                : `${c.id}  "${c.title}"  approved, not started (action=start or action=schedule, with the owner's yes)`,
          );
        }
        return lines.length ? lines.join("\n") : "(no arcs running, and none approved and waiting)";
      }
      if (action === "release") {
        const held = scheduleSettings(await store.settings()).held;
        if (!held) return "the schedule is not held: it starts, ends and misses arcs by their schedules";
        needsPerson("releasing the schedule lets arcs start and end by themselves again, for the whole server");
        await store.setSetting(SCHEDULE_HELD_KEY, undefined, callerNow()?.person ?? callerNow()?.agent?.name ?? callerNow()?.role ?? "the service", nowIso);
        return `the schedule is released (it was held since ${held.since} by ${held.by}: ${held.why}). Within a minute what was due meanwhile starts, late, if its window is still open, and is missed if not.`;
      }
      const id = nameArg(p.arc, CONTENT_ID, "arc: an arc's id (arc action=list, or lore kind=arc)");
      const arc = await store.getContent(id);
      if (!arc || arc.kind !== "arc") throw new Refusal(`no arc ${id} (lore kind=arc lists them)`);
      if (action === "schedule" || action === "unschedule") {
        const by = callerNow()?.person ?? callerNow()?.agent?.name ?? callerNow()?.role ?? "the service";
        if (action === "unschedule") {
          // The safe direction: nobody is asked, and the log says who.
          const was = await store.getArcSchedule(id);
          if (was?.state !== "armed") throw new Refusal(`arc ${id} is not on the roadmap${was ? ` (${was.state}: ${was.status})` : ""}`);
          await disarmArc(store, arc, by, nowIso);
          return `arc ${id} is off the roadmap: it no longer starts by itself. A person can start it by hand, or put it on the roadmap again.`;
        }
        // The refusals first, so a request that could never be kept does not wait for a person.
        const refused = await armProblem(store, arc);
        if (refused) throw new Refusal(refused);
        const problems = await scheduleProblemsIn(store, arc, true);
        if (problems.length) throw new Refusal(scheduleRefusal(arc.title, problems));
        const loot = await arcStockLootRefusal(arc.title, phasesOf(arc));
        if (loot) throw new Refusal(loot);
        needsPerson(`putting the arc "${arc.title}" on the roadmap lets the service start it by itself, for the whole server, when its schedule allows`);
        await armArc(store, arc, by, nowIso);
        const problem = await startProblem(store, arc, await arcBudgetNow(), await arcLootWorth(phasesOf(arc)).catch(() => undefined));
        const when = await wouldRun(store, arc, now);
        const settings = scheduleSettings(await store.settings());
        return [
          `arc ${id} is on the roadmap: the service starts it by itself when its schedule allows, within a minute.`,
          when ? `It starts ${when.words.filter((w) => w.startsWith("starts ")).map((w) => w.slice("starts ".length)).join("; ") || "as soon as it can"}.` : "Its schedule says nothing: it starts as soon as it can.",
          when?.would?.what === "wait" ? `Now it waits: ${when.would.why.join("; ")}.` : "",
          when?.would?.what === "missed" ? `It is too late: ${when.would.why}, so the clock marks it missed within a minute. An arc runs once: take it off the roadmap now, or write it again with new dates.` : "",
          problem ? `It cannot start yet: ${problem.replace(/^arc \S+ (cannot start: )?/, "")}.` : "",
          !settings.on ? "The schedule is switched off on the Settings page: nothing starts by itself until it is on." : "",
          settings.held ? `The schedule is held (${settings.held.why}): nothing starts by itself until a person releases it.` : "",
        ]
          .filter(Boolean)
          .join(" ");
      }
      const phases = phasesOf(arc);
      const run = await store.getArcRun(id);
      if (action === "read") {
        const log = await store.arcLog(id, 30);
        return [
          `arc ${arc.id}: "${arc.title}" (${arc.state}); ${run ? standing(run, phases, now, facts) : "not started"}`,
          arc.summary,
          // who it is for, as the service holds it (its sides and levels, #496); a line written before those is told as written
          `FOR: ${namesWho(arc.scope) ? `${whoWords(arc.scope)}${audienceOf(arc) ? `. As written: ${audienceOf(arc)}` : ""}` : (audienceOf(arc) ?? "everyone on the server")}`,
          "PREMISE",
          arc.text,
          ...(outcomesOf(arc).length
            ? [`OUTCOMES (the last phase ends with one; advance it with outcome=<id>): ${outcomesOf(arc).map((o) => `${o.id} (${o.label})`).join(", ")}${phases.at(-1)?.onCount ? `. On its count: ${phases.at(-1)?.onCount}` : ""}${phases.at(-1)?.onTime ? `. When its days run out: ${phases.at(-1)?.onTime}` : ""}`]
            : []),
          ...(run?.outcome ? [`ENDED WITH: ${outcomeLabel(outcomesOf(arc), run.outcome)} (${run.outcome})`] : []),
          ...(await (async () => {
            const when = await wouldRun(store, arc, now);
            const row = await store.getArcSchedule(id);
            const place = roadmapState(row, arc, now);
            const where = place && row ? (place === "started" || place === "missed" ? `${place}: ${row.status}` : `on the roadmap, ${place}: ${row.status}`) : "not on the roadmap: it starts only when a person starts it, or puts it on the roadmap";
            return when || place ? [`WHEN IT RUNS (written with the arc; ${where})${when ? `: ${when.words.join("; ")}` : ""}`] : [];
          })()),
          "PHASES",
          ...phases.map(
            (ph, i) =>
              `${run && run.phase === i && (run.state === "running" || run.state === "suspended") ? "NOW " : "    "}${i + 1}. ${ph.title}${ph.days ? `, ${ph.days} day(s)` : ""}${ph.count ? `, until ${ph.count} ${ph.counts}${ph.countBy === "story" ? " (counted by its stories)" : ""}` : ""}${ph.until ? `, until ${conditionText(ph.until)}` : ""}${!ph.days && !ph.count && !ph.until ? ", until advanced" : ""}${ph.rewards?.length ? `; pays those who took part: ${ph.rewards.map(rewardText).join(", ")}` : ""}\n       ${ph.text}${ph.world?.length ? `\n       while it runs, the world holds: ${ph.world.map((w) => worldText(w)).join("; ")}` : ""}${ph.stories?.length ? `\n       its stories (finishing one puts the character in the ledger): ${ph.stories.join(", ")}` : ""}`,
          ),
          // a story a phase names that is no longer approved (#497): runs in play still count, no new one starts
          ...(await storiesGone(store, arc)).map((g) => `STORY NOT IN THE LORE: phase ${g.phase + 1} "${g.phaseTitle}" names ${g.story}${g.title ? ` ("${g.title}")` : ""}, which is ${g.gone}. Runs of it in play still count; no new one can be started.`),
          ...(run ? [`IN THE LEDGER FOR THIS PHASE: ${[...new Set((await store.participation({ arc: id, phase: run.phase })).map((r) => r.player))].join(", ") || "nobody yet"}`] : []),
          await (async () => {
            const spent = await store.budgetGiftSum({ arc: id }, undefined, d.iso());
            const worth = await arcLootWorth(phases).catch(() => undefined);
            if (!(await capsNow())) return `BUDGET: ${fmt(spent)} credits' worth given or promised by this arc. ${arcBudgetLine(phases, Number.POSITIVE_INFINITY, worth) ?? "Its phases pay nothing."}`;
            return `BUDGET: ${fmt(spent)} of ${fmt(budgets.arc)} credits' worth given or promised by this arc; ${fmt(left(budgets.arc, spent))} left. ${arcBudgetLine(phases, budgets.arc, worth) ?? "Its phases pay nothing."}`;
          })(),
          ...(await store.worldChanges({ arc: id, states: ["wanted"] })).filter((c) => isWaiting(c.result)).map((c) => `WAITING: ${worldText(specOf(c) ?? { kind: "object" })}: ${c.result}. The phase runs; this is placed when the zone is up.`),
          `LOG (${log.length} newest)`,
          ...(log.length ? log.map((l) => `${l.ts} [${l.kind}] ${l.text}`) : ["(nothing yet)"]),
        ].join("\n");
      }
      if (action === "start") {
        // It runs once, it is approved, it has phases, it needs no zone a person switched off (asked of
        // the store, not of the game: nothing is sent before a person said yes), and it can pay one
        // character all it promises. The same checks the schedule makes (packages/core/arc-clock.ts).
        // a loot reward's table is checked, and counted at its worth per roll, before anything starts (#392)
        const worth = await arcLootWorth(phases);
        const problem = await startProblem(store, arc, await arcBudgetNow(), worth);
        if (problem) throw new Refusal(problem);
        const loot = await arcStockLootRefusal(arc.title, phases);
        if (loot) throw new Refusal(loot);
        needsPerson(`starting the arc "${arc.title}" changes the story for the whole server (its first phase is "${phases[0]?.title}")`);
        const pays = await startArc(store, arc, { now: nowIso, by: "agent", budgetArc: await arcBudgetNow(), worth });
        const row = await store.getArcSchedule(id);
        if (row?.state === "armed") await store.putArcSchedule({ ...row, state: "started", status: `started by hand, ${nowIso.slice(0, 16).replace("T", " ")} UTC`, updated: nowIso });
        void api.syncNews();
        void api.syncWorld();
        return `arc ${id} started: phase 1 of ${phases.length} "${phases[0]?.title}". situation and lore now tell every agent what this phase says.${phases[0]?.world?.length ? ` Its ${phases[0].world.length} world change(s) are being placed (world action=list).` : ""}${pays ? ` ${pays}` : ""}`;
      }
      if (!run) throw new Refusal(`arc ${id} has not been started (action=start)`);
      if (run.state === "ended" || run.state === "cancelled") throw new Refusal(`arc ${id} is ${run.state}`);
      if (action === "resume") {
        if (run.state !== "suspended") throw new Refusal(`arc ${id} is not suspended`);
        // The time it stood still does not count against the phase.
        const stood = run.suspendedAt ? Math.max(0, now - Date.parse(run.suspendedAt)) : 0;
        await store.updateArcRun(id, { state: "running", phaseStarted: new Date(Date.parse(run.phaseStarted) + stood).toISOString(), suspendedAt: null, suspendedBy: null }, nowIso);
        await store.addArcLog(id, "resumed", "the arc runs again", nowIso);
        return `arc ${id} runs again: ${standing({ ...run, state: "running", phaseStarted: new Date(Date.parse(run.phaseStarted) + stood).toISOString() }, phases, now)}`;
      }
      if (action === "cancel") {
        needsPerson(`cancelling the arc "${arc.title}" ends it for the whole server`);
        const why = typeof p.text === "string" && p.text.trim() ? p.text.trim().slice(0, ARC_NOTE_MAX) : "no reason given";
        await store.updateArcRun(id, { state: "cancelled", ended: nowIso, endCause: "cancelled" }, nowIso);
        await store.addArcLog(id, "cancelled", `the arc was cancelled: ${why}`, nowIso);
        if (arc.state !== "ended") await store.setContentState(id, "ended", "agent", nowIso);
        void api.syncWorld();
        return `arc ${id} cancelled. What it put into the world is being taken out (world action=list). What scenes and quests it left in the game are still there: end scenes with undo, and abandon chronicles with chronicle.`;
      }
      if (action === "note") {
        if (typeof p.text !== "string" || !p.text.trim() || p.text.trim().length > ARC_NOTE_MAX) throw new Refusal(`text: what happened, 1 to ${ARC_NOTE_MAX} characters`);
        await store.addArcLog(id, "note", p.text.trim(), nowIso);
        return `noted in arc ${id}`;
      }
      if (run.state === "suspended") throw new Refusal(`arc ${id} is suspended: action=resume first`);
      if (action === "suspend") {
        // A person's pause (or an agent's): never resumed by a rule.
        await store.updateArcRun(id, { state: "suspended", suspendedAt: nowIso, suspendedBy: "person" }, nowIso);
        await store.addArcLog(id, "suspended", typeof p.text === "string" && p.text.trim() ? `suspended: ${p.text.trim().slice(0, ARC_NOTE_MAX)}` : "suspended", nowIso);
        return `arc ${id} suspended: its clock stands still and agents are told so. action=resume continues it.`;
      }
      const phase = phases[run.phase];
      // who did it: written to the ledger, which decides who is paid when the phase ends
      const who = p.player === undefined || p.player === null || p.player === "" ? undefined : playerArg(p.player);
      const why = typeof p.text === "string" && p.text.trim() ? p.text.trim().slice(0, 200) : "";
      // A line in the ledger is a payout later. It needs a reason the service can see for itself, or a person's yes.
      const ledgerLine = async (name: string) => {
        if (await ledgerReason(store, name, id, run)) return;
        needsApproval(
          `${name} would be put in the ledger of "${arc.title}" for phase ${run.phase + 1}${phase?.rewards?.length ? ` and paid ${phase.rewards.map(rewardText).join(", ")} when it ends` : ""}, and this server knows of nothing ${name} did in that phase: the game reported no scene event, quest task or find of theirs since it began, and they completed no quest written for the arc`,
        );
      };
      if (action === "credit") {
        if (!who) throw new Refusal("credit needs player: the character who took part");
        await heldToWho(arc, who, `putting ${who} in the ledger of`, "Nothing was put in its ledger.");
        await ledgerLine(who);
        await store.addParticipation({ ts: nowIso, player: who, arc: id, phase: run.phase, what: "credit", amount: 0, text: why });
        return `${who} is in the ledger for phase ${run.phase + 1} "${phase?.title}"${phase?.rewards?.length ? "; they are paid when it ends" : ""}`;
      }
      if (action === "count") {
        if (!phase?.count) throw new Refusal(`phase ${run.phase + 1} "${phase?.title}" counts nothing: it ends ${phase?.days ? "by time" : "when advanced"}. To record that a player took part, use action=credit`);
        // a phase that counts by its stories is counted by the service, when a character finishes one (#497)
        if (phase.countBy === "story") throw new Refusal(`phase ${run.phase + 1} "${phase.title}" counts by its stories: each character's first finished story of the phase counts one, by rule, and nothing else moves its count. Start one for a character with story action=start plan=<id> (${(phase.stories ?? []).join(", ")}); to put someone in its ledger for something else they did, use action=credit`);
        const n = wholeIn(p.n, "n", 1, 1000, 1);
        const total = run.count + n;
        if (who) await heldToWho(arc, who, `counting for ${who} in`, "Nothing was counted. To count what was done without naming who did it, leave player out.");
        if (who) await ledgerLine(who);
        if (who) await store.addParticipation({ ts: nowIso, player: who, arc: id, phase: run.phase, what: "counted", amount: n, text: why });
        await store.updateArcRun(id, { count: total }, nowIso);
        await store.addArcLog(id, "count", `+${n} ${phase.counts} (${Math.min(total, phase.count)} of ${phase.count})${typeof p.text === "string" && p.text.trim() ? `: ${p.text.trim().slice(0, 200)}` : ""}`, nowIso);
        if (passedHalf(run.count, total, phase.count)) await report(store, { what: "count_half", arc: id, title: arc.title, index: run.phase, count: total, of: phase.count, counts: phase.counts ?? "counted" }, arcPlanet(phases, arc.scope), true);
        const moved = await tickArcs(store, now, news, await arcFacts());
        if (moved.length) void api.payPending();
        if (moved.length) void api.syncWorld();
        if (moved.length) void api.syncNews();
        return moved.length ? `counted: ${total} of ${phase.count} ${phase.counts}. ${moved.map((m) => m.text).join(" ")}` : `counted: ${total} of ${phase.count} ${phase.counts}`;
      }
      // advance
      if (typeof p.text !== "string" || !p.text.trim() || p.text.trim().length > ARC_NOTE_MAX) throw new Refusal(`text: why the phase is over (the outcome), 1 to ${ARC_NOTE_MAX} characters`);
      // The last phase of an arc that names outcomes ends with one of them: it is what the arcs that follow read.
      const outcomes = outcomesOf(arc);
      const last = run.phase === phases.length - 1;
      const given = typeof p.outcome === "string" && p.outcome.trim() ? p.outcome.trim() : undefined;
      if (given !== undefined && !outcomes.length) throw new Refusal(`arc ${id} names no outcomes: advance it with text only`);
      if (given !== undefined && !last) throw new Refusal(`outcome is for the last phase: phase ${run.phase + 1} of ${phases.length} is not, so advance it with text only`);
      if (last && outcomes.length && given === undefined) throw new Refusal(`this is the last phase of arc ${id}, which names its outcomes: give outcome, one of ${outcomes.map((o) => `${o.id} (${o.label})`).join(", ")}`);
      if (given !== undefined && !outcomes.some((o) => o.id === given)) throw new Refusal(`${given} is not an outcome of arc ${id}: one of ${outcomes.map((o) => `${o.id} (${o.label})`).join(", ")}`);
      const moved = await advanceArc(store, arc, run, phases, p.text.trim(), nowIso, { news, ...(given ? { outcome: given } : {}) });
      void api.payPending();
      void api.syncWorld();
      void api.syncNews();
      return moved.text;
    },

    /**
     * The lore's part of the clock, every minute. The arcs (packages/core/arc-clock.ts): what the schedule
     * expires, the phases that end, what it starts and what it misses; an arc it starts has its world
     * changes placed. Then the events (packages/core/when-clock.ts): one whose time cannot come again is
     * ended. Then the themes (packages/core/themes.ts), after the arcs and the events they may depend on: each
     * that came into force or went out of it gets its line in the activity and its headline, and one whose time
     * cannot come again is ended. Throws only when the store cannot be read.
     */
    async clock(nowMs?: number): Promise<{ moves: ArcMove[]; schedule: ScheduleMove[]; lore: LoreMove[]; themes: ThemeMove[] }> {
      const store = await stories();
      const at = nowMs ?? Date.parse(d.iso());
      await store.sweepStoryOffers(new Date(at).toISOString());
      const done = await clockArcs(store, at, {
        budgetArc: await arcBudgetNow(),
        news: await newsOptions(),
        facts: await arcFacts(),
        // Nothing starts while the game does not answer: there is nobody to tell, and the news could not be set.
        gameUp: async () => {
          const view = await zones.look(false);
          return view.known ? view.boot !== undefined : (await d.gameBoot?.().catch(() => undefined)) !== undefined;
        },
        started: () => {
          void api.syncWorld();
          void api.syncNews();
        },
        // who is online, for an arc that needs players or has a hold rule (#191): unknown when the game does not say
        ...(d.onlineCount ? { online: () => (d.onlineCount as () => Promise<number | undefined>)() } : {}),
        cannotStart: (arc) => arcStockLootRefusal(arc.title, phasesOf(arc)),
        // a loot reward's table checked and its worth read before the schedule starts the arc (#392); a table that cannot be read waits
        lootWorth: (arc) => arcLootWorth(phasesOf(arc)).catch((e: unknown) => (e instanceof Error ? e.message : String(e))),
      });
      if (done.schedule.some((m) => m.what === "expired")) {
        void api.payPending();
        void api.syncWorld();
      }
      const lore = await endOver(store, at);
      const themes = await clockThemes(store, at, await arcFacts());
      // a theme's headline is news like any other: the terminals get the edition
      if (themes.length) void api.syncNews();
      // the countdown bar of a phase's last hour, after the phases moved: shown, or closed when its phase ended early (#396)
      await phaseBar.tick();
      return { ...done, lore, themes };
    },

    /**
     * Pay what is owed for arc phases that have ended, to each player who is online now. Called
     * when a phase ends, when a player logs in, and by the clock. Never throws; each payout is
     * claimed before its grants are sent, so nothing is paid twice.
     */
    payPending(only?: string, signal?: AbortSignal): Promise<number> {
      paying = paying.then(() => api.payNow(only, signal));
      return paying;
    },

    async payNow(only?: string, signal?: AbortSignal): Promise<number> {
      let paid = 0;
      try {
        const store = await stories();
        const pending = await store.payouts({ pending: true, ...(only ? { player: only } : {}) });
        const online = new Map<string, boolean>();
        for (const due of pending) {
          if (!online.has(due.player)) {
            const reply = await d.bridge("whois", { player: due.player }, signal).catch(() => undefined);
            online.set(due.player, reply?.ok === true && /online=1/.test(reply.text));
          }
          if (!online.get(due.player)) continue;
          const written = JSON.parse(due.rewards) as ChronicleReward[];
          // a loot reward counts at its table's worth per roll, read now (#392): a table that cannot be read leaves the
          // payout pending for the next try (a login, the clock); nothing is paid on a guess
          let worth: LootWorth;
          try {
            worth = await lootWorth(lootNames(written), signal);
          } catch (e) {
            console.error(`[swg-gamemaster] payout ${due.n} for ${due.player} waits: ${e instanceof Error ? e.message : String(e)}`);
            continue;
          }
          // an event's attendance (#325) is paid the same way, with the event's id where an arc's is: counted to the event
          const event = (await store.getEventRun(due.arc)) !== undefined;
          const what = event ? "event" : "arc";
          const log = async (kind: string, text: string) => (event ? undefined : store.addArcLog(due.arc, kind, text, d.iso()));
          // Held to the reward table for this character's level, like any other gift (#268): what is above it is cut,
          // and the record says so. A level that cannot be read is taken as level 1.
          // Not while the ruleset's reward caps and budgets are off (#426): then it is paid as written, and recorded.
          const capped = await capsNow();
          const level = rewardTable(await levelOf(due.player, signal));
          const { pay: rewards, cut } = capped ? payoutAt(written, level) : { pay: written, cut: [] as string[] };
          const cutNote = cut.length ? `cut to the reward table for ${level.known ? `level ${level.level}` : "level 1 (the level could not be read)"}: ${cut.join("; ")}` : "";
          const items = rewardGifts(rewards, worth);
          const value = totalValue(items);
          const ref = `payout:${due.n}`;
          const base: GiftFrom = event ? { source: "event", arc: due.arc, text: "attended" } : { source: "arc", arc: due.arc, phase: due.phase, text: `phase ${due.phase + 1}${cut.length ? `, cut to the reward table for level ${level.level}` : ""}` };
          // The payout is closed, its budget checked and each reward promised and written as owed in ONE store step under
          // the arc's and the character's locks (#392): of two services that read it pending, one writes it and the other
          // does nothing; the arc's budget is checked against what is given and promised at that moment, with no other
          // reservation between the check and this one; a stop part way leaves the payout pending and nothing written. A
          // closed payout is never opened again, so nothing is promised twice for what was already paid.
          const step = await store.atomically([`arc:${due.arc}`, `character:${due.player.toLowerCase()}`, ref], async (tx) => {
            const there = await owedFrom(tx, due.player, ref);
            if (there.length) return (await tx.closePayout(due.n, "written as owed (earned.ts)", d.iso())) ? { owed: there } : undefined;
            // The arc's budget is for all of it: what its phases paid and what the quests written for it pay.
            const spent = await tx.budgetGiftSum({ arc: due.arc }, undefined, d.iso());
            if (capped && spent + value > budgets.arc) {
              const why = `NOT paid: the ${what}'s budget is ${fmt(budgets.arc)} credits, ${fmt(spent)} of it are given or promised, and this payout is worth ${fmt(value)}`;
              return (await tx.closePayout(due.n, why, d.iso())) ? { why } : undefined;
            }
            if (!(await tx.closePayout(due.n, "written as owed (earned.ts)", d.iso()))) return undefined;
            // Each reward is owed on its own (earned.ts), promised now at what it is worth now: one the game gives nothing
            // for (a full inventory, a logout since the look above) is paid at the next login or when asked; a stop after
            // this step leaves the rows, paid then too. The arc was approved by a person, rewards and all: paying them is
            // not asked about again.
            const list: Array<Omit<Earned, "state" | "since" | "tries">> = [];
            for (const [i, r] of rewards.entries()) {
              const item = items[i]!;
              const promise = await tx.addGift(giftRow(due.player, item, "promised", { ...base, ref, giver: { role: "service", client: "" } }));
              list.push({ origin: `${ref}:${i}`, player: due.player, reward: r, text: rewardText(r), from: { ...base, ref, promise }, reserved: totalValue([item]) });
            }
            return { owed: await oweIn(tx, list, d.iso()) };
          });
          if (!step) continue;
          if (step.why) {
            await log("budget", `${due.player}, for phase ${due.phase + 1}: ${step.why}. Nothing more is paid from this ${what} while it would go over; a person can give it by hand (grant), or raise the setting budgetArc`);
            continue;
          }
          const owed = step.owed ?? [];
          const paidNow = owed.length ? await earned.pay(due.player, { origins: owed.map((o) => o.origin), log: false }, signal) : [];
          const done = owed.map((o) => `${o.text} ${paidWords(paidNow.find((x) => x.earned.origin === o.origin)?.delivery ?? { status: "uncertain", text: "being paid" })}`);
          if (cutNote) done.push(cutNote);
          if (!rewards.length && !cutNote) done.push("nothing to pay");
          await store.markPayoutPaid(due.n, done.join(", "), d.iso());
          await log("payout", `${due.player}, for phase ${due.phase + 1}: ${done.join(", ")}`);
          paid += 1;
        }
        // what a character earned and was not given yet (a full inventory, a logout, a stop): paid at their login (#392)
        if (only && online.get(only) !== false) await earned.pay(only, {}, signal);
      } catch (e) {
        console.error(`[swg-gamemaster] payouts could not be paid: ${e instanceof Error ? e.message : String(e)}`);
      }
      return paid;
    },

    /**
     * stop: the stop switch. Every running arc is suspended and every live scene is ended.
     * What stays: world changes (they belong to the suspended arcs), quests in journals, stories.
     */
    async stop(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      needsPerson("the stop switch suspends every arc and ends every live scene for every player");
      const why = typeof p.text === "string" && p.text.trim() ? p.text.trim().slice(0, ARC_NOTE_MAX) : "the stop switch";
      const store = await stories();
      const now = d.iso();
      const out: string[] = [];
      const runs = await store.listArcRuns(["running"]);
      for (const run of runs) {
        await store.updateArcRun(run.arc, { state: "suspended", suspendedAt: now, suspendedBy: "stop" }, now);
        await store.addArcLog(run.arc, "suspended", `suspended: ${why}`, now);
      }
      out.push(runs.length ? `suspended ${runs.length} arc(s): ${runs.map((r) => r.arc).join(", ")}. arc action=resume continues each.` : "no arc was running");
      // The schedule would start the next arc a minute later: it is held until a person releases it.
      const holder = callerNow()?.person ?? callerNow()?.agent?.name ?? callerNow()?.role ?? "the service";
      await store.setSetting(SCHEDULE_HELD_KEY, heldValue(`Stop everything: ${why}`), holder, now);
      out.push("held the schedule: no arc starts, ends or is missed by its schedule until a person releases it (arc action=release, the Now page or the Settings page).");
      // Nothing more runs with nobody asked: every mode that may act alone is paused until a person resumes it.
      const alone = MODES.filter((r) => r.autonomy);
      const who = callerNow()?.person ?? callerNow()?.agent?.name ?? callerNow()?.role ?? "the service";
      for (const r of alone) await store.setSetting(pausedKey(r.name), pauseValue(`Stop everything: ${why}`), who, now);
      if (alone.length) out.push(`paused what ${alone.map((r) => `the ${r.name} mode`).join(" and ")} may do alone: a person resumes it on the Agents page or the Now page.`);
      // #539: the game master is switched off in the game. The lease is given up on every game server: no player is
      // observed there, and what the bridge placed removes itself within 30 seconds; the weather and the
      // login message it set are given back. A person switches it on again.
      out.push(...(await switchOffInGame(`Stop everything: ${why}`, who, signal)));
      // every scene that can still be alive: staged in the last three hours, and not ended since
      const ended = new Set(journal.filter((e) => e.tool === "undo" && e.ok !== false && e.undoes).map((e) => e.undoes));
      // Its own minutes are in what was journalled ("…, 30 min"); an actor the game reported gone is not counted.
      const life = (e: JournalEntry) => Math.min(SCENE_LIFE_MAX_MS, Number(/, (\d+) min$/.exec(e.detail)?.[1] ?? 180) * 60 * 1000);
      const standing = (e: JournalEntry) => !e.objects?.length || e.objects.some((oid) => !d.actorGone?.(oid));
      const live = journal.filter((e) => e.tool === "scene" && e.undoable && e.ok !== false && !ended.has(e.id) && Date.parse(now) - Date.parse(e.t) < life(e) && standing(e));
      let actors = 0;
      const failed: string[] = [];
      for (const scene of live) {
        if (!scene.objects?.length) applyResult(scene, await d.findResult(scene.id, signal));
        if (!scene.objects?.length) continue;
        try {
          await asyncVerb("destroy", { oids: scene.objects.join(",") }, { tool: "undo", player: scene.player, detail: `destroy ${scene.objects.join(",")} (${scene.detail}; ${why})`, undoable: false, undoes: scene.id }, signal);
          await forgetActors(scene.objects);
          actors += scene.objects.length;
        } catch (e) {
          failed.push(`${scene.id} (${e instanceof Error ? e.message : String(e)})`);
        }
      }
      out.push(live.length ? `ended ${live.length - failed.length} scene(s), ${actors} actor(s)${failed.length ? `; NOT ended: ${failed.join("; ")}` : ""}` : "no scene was live");
      out.push("left as they are: what arcs put into the world (world), quests in players' journals, and every story's memory.");
      return out.join("\n");
    },

    /**
     * Bring the game in line with what the store says the world should hold: place what a running
     * arc's phase lists, put back what a restart took, and take out what belongs to a phase that is
     * over. Called by the clock every minute and after anything that changes what is wanted. Never
     * throws; answers one line for each thing it did.
     */
    syncWorld(signal?: AbortSignal): Promise<string[]> {
      syncing = syncing.then(
        () => api.syncWorldNow(signal),
        () => api.syncWorldNow(signal),
      );
      return syncing;
    },

    async syncWorldNow(signal?: AbortSignal): Promise<string[]> {
      const did: string[] = [];
      try {
        const store = await stories();
        const now = d.iso();
        // 1. what every arc that is running wants in the phase it is in
        const wanted = new Set<string>();
        for (const run of await store.listArcRuns(["running", "suspended"])) {
          const arc = await store.getContent(run.arc);
          const specs = arc ? (phasesOf(arc)[run.phase]?.world ?? []) : [];
          for (const [i, spec] of specs.entries()) {
            const key = `${run.arc}:${run.phase}:${i}`;
            wanted.add(key);
            await store.addWorldChange({ id: worldIdFor(spec), key, arc: run.arc, phase: run.phase, kind: spec.kind, spec: JSON.stringify(spec) }, now);
          }
        }
        const every = await store.worldChanges();
        // What is over and never reached the game needs no game to be dropped.
        const all: WorldChange[] = [];
        for (const c of every) {
          const over = c.arc !== undefined && !wanted.has(c.key);
          if (over && c.state !== "applied") did.push(await takeOut(store, c, specOf(c), "", signal));
          else all.push(c);
        }
        if (!all.length) return did;
        // switched off in the game: nothing is placed or set again (the weather was given back), and
        // nothing placed is looked at (the game removes it by itself without the lease)
        if (await offInGame()) return did;
        const view = await zones.look(true, signal);
        const boot = view.known ? view.boot : await d.gameBoot?.(signal);
        if (!boot) return [...did, "the game is not up: nothing was placed or removed"];
        const markOf = (spec: WorldSpec | undefined) => markFor(view, boot, zoneOf(spec));
        // 2. which of the things placed in this start of the game are still there: a planet's server can restart alone
        const alive = new Set<string>();
        const unknown = new Set<string>();
        const placed = new Map<string, string[]>();
        for (const c of all) {
          const spec = specOf(c);
          if (c.state !== "applied" || !spec?.planet || spec.kind === "gcw" || view.wait(spec.planet) || !placedIn(c.boot, markOf(spec))) continue;
          placed.set(spec.planet, [...(placed.get(spec.planet) ?? []), ...objectsOf(c)]);
        }
        for (const [planet, oids] of placed) {
          try {
            for (let i = 0; i < oids.length; i += 100) {
              const reply = await worldCall(planet, { action: "check", oids: oids.slice(i, i + 100).join(",") }, signal);
              if (!reply.ok) throw new Refusal(reply.text);
              for (const oid of (/alive=([0-9,]*)/.exec(reply.text)?.[1] ?? "").split(",")) if (oid) alive.add(oid);
            }
          } catch {
            unknown.add(planet); // not answered: left alone this time
          }
        }
        // 3. each change
        for (const c of all) {
          const spec = specOf(c);
          if (!spec || (c.arc !== undefined && !wanted.has(c.key))) {
            did.push(await takeOut(store, c, spec, boot, signal));
            continue;
          }
          if (c.state === "applied" && spec.kind === "gcw") continue; // the game keeps the score over a restart
          // Its zone is not up, or a person switched it off: nothing is tried and nothing fails. It waits, and says so once.
          const wait = view.wait(zoneOf(spec));
          if (wait) {
            const line = await park(store, c, spec, wait, view, signal);
            if (line) did.push(line);
            continue;
          }
          // a character that only offers a story is placed again when the switch changed how it should listen (#500)
          const heedsNow = offerOnly(spec) && c.state === "applied" ? (await store.kvGet(HEEDS_KEY(c.id))) === ((await offersOnNow()) ? "1" : "0") : true;
          if (c.state === "applied" && heedsNow && placedIn(c.boot, markOf(spec)) && (unknown.has(spec.planet ?? "") || objectsOf(c).every((o) => alive.has(o)))) {
            // still there: its place on the map is looked at with it, and put back when the game no longer has it
            if (spec.onMap && !unknown.has(spec.planet ?? "")) {
              const { on, back } = await verbs.mapKeep(spec.planet, objectsOf(c)[0], spec.onMap, signal);
              if (back) did.push(back);
              // what the page says of the map is what was seen last, and when (#298)
              await store.kvSet(MAP_LOOK_KEY(c.id), JSON.stringify({ on: on ?? null, at: now } satisfies MapLook));
              const seen = on === true && c.result ? mapSeen(c.result) : c.result;
              if (seen !== c.result) await store.updateWorldChange(c.id, { result: seen }, now);
            }
            continue;
          }
          // Refused by the game: tried again after ten minutes. A planet whose game server is not up
          // (yet, after a restart) is asked for again at every look.
          if (c.state === "failed" && placedIn(c.boot, markOf(spec)) && Date.parse(now) - Date.parse(c.updated) < WORLD_RETRY_MS && !/^no game server runs /.test(c.result ?? "")) continue;
          // A lair is never placed twice in one run of its zone: one that is gone (its den destroyed by players, its
          // creatures spent, left unvisited, or gone at once in a town) waits for the next start of its zone.
          if (spec.kind === "lair" && placedIn(c.boot, markOf(spec))) {
            if (c.state === "failed" && (c.result ?? "").startsWith(LAIR_GONE)) continue;
            if (c.state === "applied") {
              const why = `${LAIR_GONE}: the game no longer has the lair (its den destroyed by players, its creatures spent, or left unvisited); it is placed again after the next start of ${spec.planet}`;
              await store.updateWorldChange(c.id, { state: "failed", objects: "[]", boot: c.boot ?? "", result: why }, now);
              if (c.arc) await store.addArcLog(c.arc, "world", `${why}: ${worldText(spec)}`, now);
              did.push(`${c.id} ${why}: ${worldText(spec)}`);
              continue;
            }
          }
          did.push(await putIn(store, c, spec, markOf(spec), signal));
        }
      } catch (e) {
        console.error(`[swg-gamemaster] the world could not be brought in line: ${e instanceof Error ? e.message : String(e)}`);
      }
      return did;
    },

    /** What the rules that write news need to know about this server (for the arcs' clock, which runs outside a tool call). */
    newsOptions: (): Promise<NewsOptions> => newsOptions(),

    /** The clock's part for the holidays (main.ts, every minute): each named by an approved event runs while one is in force. */
    syncHolidays: (signal?: AbortSignal) => holidays.sync(signal),
    /** The clock's part for the events that count attendance (main.ts, every minute): open, keep, read accounts, close (events.ts). */
    syncEvents: (signal?: AbortSignal) => eventsOf.sync(signal),
    /** The tool audit: the report as lines. Read only. */
    async audit(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const days = p.days === undefined || p.days === null || p.days === "" ? undefined : Number(p.days);
      return auditLines(await audit.report(days, signal, { housekeeping: p.housekeeping === true }));
    },
    /** The Audit page's report (behind the password, asked again), with the client's housekeeping lines for the page to show on request. */
    auditReport: (days?: number, signal?: AbortSignal) => audit.report(days, signal, { housekeeping: true }),
    /** A person closes an event that counts attendance before its end; a second close pays nothing. */
    closeEvent: (id: string, signal?: AbortSignal) => eventsOf.close(id, signal),
    /** What the Server lore page shows of an event's attendance: by character, never by account. */
    eventView: (id: string) => eventsOf.view(id),
    /** The Settings page's holidays: the keys this game was started with, what runs, the events that name each. */
    holidaysView: (signal?: AbortSignal) => holidays.view(signal),
    /** An event's fields that name a holiday this game cannot start: what is wrong, for the data API's save and approval. */
    checkEvent: async (data: string, signal?: AbortSignal) => (await holidayCheck(data, signal)).problems,

    /** The facts the clock of the arcs checks a phase's `until` against (main.ts asks every minute). */
    arcFacts,

    /**
     * Arc patterns (packages/core/pattern.ts): for each approved pattern, the first live type of the
     * resource report's newest reading that fits, and that this pattern has not drafted before, is
     * filled in and saved as a draft for a person. One draft of a pattern waits at a time. A pattern
     * that uses the richest point asks the planet's game server for it, and tries again at the next
     * reading when it cannot be had now. What was done is in the pattern's log. Returns the drafts written.
     */
    draftFromPatterns(signal?: AbortSignal): Promise<string[]> {
      // one look at a time: a reading and a person asking at once must not write the same draft twice
      drafting ??= api.draftPatternsOnce(signal).finally(() => (drafting = undefined));
      return drafting;
    },

    /** One look of draftFromPatterns; call that one. */
    async draftPatternsOnce(signal?: AbortSignal): Promise<string[]> {
      const store = await stories();
      const patterns = (await store.listContent({ kind: "arc", states: ["approved", "active"] })).filter((a) => patternOf(a));
      if (!patterns.length || !d.resourceViews) return [];
      const views = await d.resourceViews();
      if (!views.length) return [];
      const drafts = await store.listContent({ kind: "arc", states: ["draft"] });
      const written: string[] = [];
      const nowIso = d.iso();
      /** A line in the pattern's log, once for each type and reason. */
      const note = async (arc: string, key: string, text: string) => {
        if ((await store.kvGet(key)) === text) return;
        await store.kvSet(key, text);
        await store.addArcLog(arc, "pattern", text, nowIso);
      };
      for (const arc of patterns) {
        const pattern = patternOf(arc);
        if (!pattern) continue;
        const waiting = drafts.find((c) => filledFrom(c)?.pattern === arc.id);
        if (waiting) continue;
        for (const view of views) {
          const planet = fits(pattern, view);
          if (!planet) continue;
          const done = `pattern:${arc.id}:${view.name.toLowerCase()}`;
          if (await store.kvGet(done)) continue;
          const slots: Parameters<typeof fillPattern>[1] = { type: view.name, class: view.label, planet };
          if (usesPlace(arc)) {
            try {
              const { reading } = await ground.richest(planet, view.name, signal);
              if (reading.density <= 0) {
                await store.kvSet(done, "no ground");
                await store.addArcLog(arc.id, "pattern", `${view.name} fits, and the game reads no ground of it on ${planet}: no draft`, nowIso);
                continue;
              }
              Object.assign(slots, { x: reading.x, z: reading.z, density: reading.density });
            } catch (e) {
              await note(arc.id, `${done}:why`, `${view.name} on ${planet} fits; its draft waits for its richest point, which cannot be read now: ${e instanceof Error ? e.message : String(e)}. Tried again at the next reading`);
              continue;
            }
          }
          const filled = fillPattern(arc, slots);
          const id = storyId(filled.title, Math.random());
          // Where the draft applies (#197): the pattern's own planets, or else the planet its slots were filled with.
          // A pattern for everywhere whose world changes lie on other planets keeps its drafts for everywhere, as before.
          // the pattern's own planets; with none, the type's planet when everything it places is there. Its sides and levels are kept
          const scope = arc.scope?.planets.length || arcOutside(filled.data, { planets: [planet] }).length ? arc.scope : { ...arc.scope, planets: [planet] };
          let input;
          try {
            input = checkContent({ kind: "arc", ...filled, title: filled.title.slice(0, 80), summary: filled.summary.slice(0, 300), scope }, id, CHRONICLE_PLANETS);
            const outside = await scopeProblemsIn(store, input);
            if (outside.length) throw new ContentProblem(`it is placed outside where it applies: ${outside.join("; ")}`);
          } catch (e) {
            await store.kvSet(done, "refused");
            await store.addArcLog(arc.id, "pattern", `${view.name} on ${planet} fits, and the arc it makes is not valid: ${e instanceof Error ? e.message : String(e)}. No draft; change the pattern`, nowIso);
            continue;
          }
          const saved = await store.saveContent({ ...input, author: "both" }, "resource report", nowIso);
          await store.kvSet(done, saved.id);
          // a field the pattern holds and an arc does not have is not carried into its drafts (fillPattern, #494): the log says which
          const left = strayFields("arc", JSON.parse(arc.data));
          const leftOut = left.length ? `. Left out of the draft: ${left.map((key) => `data.${key.slice(0, 40)}`).join(", ")}, which the pattern holds and an arc does not have; the pattern is refused at its next save until it is taken out on the Server lore page` : "";
          await store.addArcLog(arc.id, "pattern", `drafted ${saved.id} "${saved.title}" for ${view.name} on ${planet}${slots.x !== undefined ? ` (its richest point ${slots.x}, ${slots.z})` : ""}: it waits for a person on the Server lore page${leftOut}`, nowIso);
          written.push(saved.id);
          break;
        }
      }
      return written;
    },

    /**
     * news: the server's news. read: the edition a player on a planet reads, or every headline
     * that is news now. add: a headline of an agent's own, which waits for a person. remove: take one out.
     */
    async news(p: Record<string, unknown>): Promise<string> {
      const action = oneOf(p.action ?? "read", NEWS_ACTIONS, "action");
      if (action.startsWith("login_")) return verbs.loginMessage(p);
      const store = await stories();
      const nowIso = d.iso();
      const now = Date.parse(nowIso);
      try {
        if (action === "read") {
          const all = await store.listNews({ states: ["published"] });
          const line = (h: Headline) => `${h.id}  ${h.text}  (${newsFrom(h)}; news until ${h.expires.slice(0, 10)})`;
          if (p.planet !== undefined && p.planet !== null && checkPlanet(p.planet)) {
            const planet = checkPlanet(p.planet);
            const lines = edition(all, planet, now).map(line);
            return lines.length ? [`${editionTitle(planet)}: what a player on ${planet} reads, newest first`, ...lines].join("\n") : `(no news on ${planet}: a NewsNet terminal there shows the game's own war headline)`;
          }
          const out: string[] = [];
          const everywhere = edition(all, undefined, now, 50);
          if (everywhere.length) out.push("EVERYWHERE (in every planet's edition)", ...everywhere.map(line));
          for (const planet of newsPlanets(all, now)) out.push(`${planet.toUpperCase()} (only in this planet's edition)`, ...edition(all, planet, now, 50).filter((h) => h.planet === planet).map(line));
          return out.length ? [...out, `An edition is the newest ${EDITION_SIZE} of a planet's own and those for everywhere: planet=<name> shows one.`].join("\n") : "(no news: nothing an arc or a story did lately, and nothing written by hand)";
        }
        if (action === "add") {
          const text = checkHeadline(p.text);
          const planet = checkPlanet(p.planet);
          const days = checkDays(p.days);
          // Words for every player there, like a broadcast: an agent's go out only with a person behind them.
          needsPerson(`a headline is read by every player ${planet ? `on ${planet}` : "on every planet"}, from characters and on NewsNet: "${text}"`);
          const id = newsId();
          await store.addNews({ id, text, planet, sourceKind: "agent", sourceId: "", expires: expiresFrom(nowIso, days) }, nowIso);
          void api.syncNews();
          return `headline ${id} is published ${planet ? `on ${planet}` : "everywhere"}, news for ${days} day(s): ${text}\nPlayers hear it from characters that answer, and agents read it in situation. news action=remove id=${id} takes it out.`;
        }
        const id = nameArg(p.id, NEWS_ID, "id: a headline's id (news action=read shows them)");
        const old = await store.getNews(id);
        if (!old || old.state === "removed") throw new Refusal(`no headline ${id} (news action=read shows them)`);
        await store.updateNews(id, { state: "removed" }, nowIso);
        void api.syncNews();
        return `headline ${id} removed: ${old.text}`;
      } catch (e) {
        if (e instanceof NewsProblem) throw new Refusal(e.message);
        throw e;
      }
    },

    /**
     * Send each running planet the edition its NewsNet terminals show, with bridge 9's `ttl`
     * (NEWS_TTL_S): when it changed, when the planet's server restarted (it keeps an edition in
     * memory only), and every NEWS_RESEND_MS besides, so it does not run out while the service
     * runs. A planet with nothing to show is asked once for each run of its server what it holds
     * (`news action=get`), and cleared when that is an edition: one a crash or an earlier run left,
     * also on a planet that was down at the service's start and came up later. A planet switched
     * off is cleared while its zone is up. A zone that is down is not asked. Called by the clock
     * every minute and after anything that changes the news. A game whose bridge is older than 9 is
     * not sent the news, and that is said once for each of its starts. Never throws; answers what
     * it did.
     */
    syncNews(signal?: AbortSignal): Promise<string[]> {
      newsSyncing = newsSyncing.then(
        () => api.syncNewsNow(signal),
        () => api.syncNewsNow(signal),
      );
      return newsSyncing;
    },

    async syncNewsNow(given?: AbortSignal): Promise<string[]> {
      const did: string[] = [];
      try {
        if (newsStopping || !d.bridgeAt || !d.scenes) return did;
        // a graceful stop ends a send under way
        const signal = given ? AbortSignal.any([given, newsHalt.signal]) : newsHalt.signal;
        const now = Date.parse(d.iso());
        const all = (await (await stories()).listNews({ states: ["published"] })).filter((h) => Date.parse(h.expires) > now);
        // asked afresh: a planet's server that was started again alone has lost its edition, and one that came up is looked at
        const view = await zones.look(true, signal);
        const boot = view.known ? view.boot : await d.gameBoot?.(signal);
        if (!boot) return did;
        // What the bridge said it is (hello): a game before bridge 9 is not sent the news, and that is said once for each start of the game.
        const bridge = await verbs.bridgeInfo(signal);
        if (!bridge) return did;
        const none = noNewsTerminals(bridge);
        if (none) {
          // with no news there is nothing it misses: said only when there is news to send
          if (!all.length || noNewsSaid === boot) return did;
          noNewsSaid = boot;
          console.error(`[swg-gamemaster] the game has no news terminals (${none}); the news is told by characters and to agents only`);
          did.push(`this game has no news terminals: ${none}`);
          return did;
        }
        const scenes = view.known ? [] : await d.scenes(signal);
        for (const planet of planetsUp(view, scenes)) {
          if (signal.aborted || newsStopping) break;
          // switched off, and still up: the terminals go back to the game's headline. Nothing is sent to a zone that is down.
          const off = !view.usable(planet);
          const heads = off ? [] : edition(all, planet, now);
          const text = off ? "" : editionForGame(planet, heads);
          // the newest headline's id: a NewsNet terminal calls out a stamp once to each player who passes (bridge 10, #395)
          const stamp = heads[0]?.id;
          const last = newsSent.get(planet);
          // held by this run of the planet's own server: one that was started again alone has lost its edition
          const mark = markFor(view, boot, planet);
          const held = last?.boot === mark ? last : undefined;
          let left = false;
          if (!text) {
            // this run of the planet's server already shows the game's own headline
            if (held && !held.text) continue;
            if (!held) {
              // the first look at this run of the planet's server: what does it hold?
              let got: BridgeReply;
              try {
                got = await d.bridgeAt(planet, "news", { action: "get", scene: planet }, signal);
              } catch (e) {
                did.push(`${planet}: what its terminals show could not be read (${e instanceof Error ? e.message : String(e)})`);
                continue;
              }
              if (!got.ok) {
                did.push(`${planet}: what its terminals show could not be read (${got.text})`);
                continue;
              }
              if (!/(?:^| )set=1(?: |$)/.test(got.text)) {
                newsSent.set(planet, { boot: mark, text: "", at: now });
                continue;
              }
              left = true;
            }
          } else if (held && held.text === text && held.stamp === stamp && now - held.at < NEWS_RESEND_MS) continue;
          let reply: BridgeReply;
          try {
            reply = await d.bridgeAt(planet, "news", text ? { action: "set", scene: planet, title: editionTitle(planet), text, ttl: NEWS_TTL_S, stamp } : { action: "clear", scene: planet }, signal);
          } catch (e) {
            did.push(`${planet}: the edition was not sent (${e instanceof Error ? e.message : String(e)})`);
            continue;
          }
          if (!reply.ok) {
            did.push(`${planet}: the game refused the edition (${reply.text})`);
            continue;
          }
          newsSent.set(planet, { boot: mark, text, ...(stamp !== undefined ? { stamp } : {}), at: now });
          did.push(
            text
              ? `${planet}: the edition was sent to its terminals`
              : off
                ? `${planet}: switched off, its terminals show the game's own headline`
                : left
                  ? `${planet}: an edition this service does not hold was cleared, its terminals show the game's own headline`
                  : `${planet}: no news any more, its terminals show the game's own headline`,
          );
        }
      } catch (e) {
        console.error(`[swg-gamemaster] the news could not be sent to the game: ${e instanceof Error ? e.message : String(e)}`);
      }
      return did;
    },

    /**
     * A graceful stop, by one deadline (from the signal; NEWS_CLEAR_WAIT_MS from now unless given).
     * No send starts any more, and one under way is told to give up; the wait for it ends at the
     * deadline. Then, in the time that is left, every planet that is up and may hold an edition is
     * cleared, so its terminals show the game's own headline without waiting for its `ttl` to run
     * out. Answers a line for every planet, and a line that says why when nothing was cleared. Never
     * throws, and returns by the deadline.
     */
    async clearNews(signal?: AbortSignal, deadline = Date.now() + NEWS_CLEAR_WAIT_MS): Promise<string[]> {
      newsStopping = true;
      newsHalt.abort();
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), Math.max(0, deadline - Date.now()));
      const onAbort = () => ac.abort();
      if (signal?.aborted) ac.abort();
      else signal?.addEventListener("abort", onAbort, { once: true });
      try {
        const waited = await inTime(
          newsSyncing.catch(() => []),
          deadline,
        );
        const before = waited === LATE ? ["a send already under way did not end in time"] : [];
        return [...before, ...(await asService(() => clearEditions(ac.signal, deadline)))];
      } catch (e) {
        return [`the editions could not be cleared: ${e instanceof Error ? e.message : String(e)}`];
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    },

    /**
     * While the News page's switch is on, a model writes each new rule-made headline again in a
     * bulletin's voice, and what it writes waits for a person on the News page. Called by the clock
     * every minute; a few headlines a look, each tried a few times. Never throws; answers what it did.
     */
    rewriteNews(signal?: AbortSignal): Promise<string[]> {
      rewriting = rewriting.then(
        () => rewriteNewsNow(signal),
        () => rewriteNewsNow(signal),
      );
      return rewriting;
    },

    /** world: what the game master has put into the world for everyone; place and remove by hand. */
    async world(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const store = await stories();
      const action = oneOf(p.action ?? "list", WORLD_ACTIONS, "action");
      if (action === "gcw_status") return warStatus(p, signal);
      if (action === "sync") {
        const did = await api.syncWorld(signal);
        return did.length ? did.join("\n") : "nothing to do: the game holds what the store says it should";
      }
      if (action === "list") {
        const only = p.arc === undefined || p.arc === null || p.arc === "" ? undefined : nameArg(p.arc, CONTENT_ID, "arc: an arc's id");
        const rows = (await store.worldChanges(p.all === true ? { states: ["wanted", "applied", "failed", "removed"], limit: 200 } : {})).filter((c) => !only || c.arc === only);
        if (!rows.length) return only ? `(arc ${only} has nothing in the world${p.all === true ? "" : " now"})` : "(the game master has put nothing into the world; all=true lists what it took out again)";
        const states = { wanted: "waiting to be placed", applied: "in the game", failed: "NOT placed", removed: "removed" } as const;
        return rows
          .map((c) => {
            const spec = specOf(c);
            return `${c.id}  ${states[c.state]}  ${c.arc ? `arc ${c.arc}, phase ${(c.phase ?? 0) + 1}` : c.key.startsWith("story:") ? `story ${c.key.split(":")[1]}` : "placed by hand"}  ${spec ? worldText(spec) : c.kind}${c.result && c.state !== "removed" ? `  [${c.result}]` : ""}`;
          })
          .join("\n");
      }
      if (action === "remove") {
        const id = nameArg(p.change, WORLD_ID, "change: a change's id (action=list)");
        const c = await store.getWorldChange(id);
        if (!c || c.state === "removed") throw new Refusal(`no world change ${id} (action=list)`);
        if (c.arc) throw new Refusal(`${id} belongs to arc ${c.arc}, phase ${(c.phase ?? 0) + 1}: it leaves when that phase ends (arc action=advance, or cancel)`);
        if (c.key.startsWith("story:")) throw new Refusal(`${id} belongs to story ${c.key.split(":")[1]}: it leaves when that step is done`);
        if (specOf(c)?.kind === "gcw") throw new Refusal(warPointsStay(id));
        needsPerson(`removing the world change ${id} takes it away from every player there`);
        const boot = await d.gameBoot?.(signal);
        if (!boot) throw new Refusal("the game is not up: it cannot be removed now", 3);
        const out = await takeOut(store, c, specOf(c), boot, signal);
        if (out.startsWith("could not")) throw new Refusal(out, 4);
        return out;
      }
      // place
      let spec: WorldSpec;
      try {
        spec = checkWorldSpec(p, "the change");
      } catch (e) {
        if (e instanceof WorldProblem) throw new Refusal(e.message);
        throw e;
      }
      // a character that offers a story is a phase's (#500): its story is one the phase names, approved with the arc
      if (spec.offers) throw new Refusal("offers is for a character of an arc's phase: write it into the phase's world on the Server lore page, with a story the phase names. A character placed by hand offers nothing");
      const zone = zoneOf(spec);
      // asked of the store, not of the game: nothing is sent to the game before a person said yes
      if (zone && parseOff(await store.kvGet(ZONES_OFF_KEY)).includes(zone)) throw new Refusal(switchedOff(zone));
      if (spec.kind === "weather") {
        await verbs.need("weather", signal);
        const held = (await store.worldChanges()).find((o) => o.kind === "weather" && o.state !== "removed" && specOf(o)?.planet === spec.planet);
        if (held) throw new Refusal(`${spec.planet}'s weather is already held by world change ${held.id} (${specOf(held)?.weather ?? "?"}): world action=remove change=${held.id} first`);
      }
      if (spec.kind === "lair") {
        // offered only when the game's bridge has the verb, and with a lair type the game's tables have
        await verbs.need("lair", signal);
        await names.need(worldRefs({ lair: spec.lair }), signal);
        const town = await lairTownProblem(spec.planet ?? "", spec.x ?? 0, spec.z ?? 0);
        if (town) throw new Refusal(town);
      }
      // a character of the cast written for some planets is placed only there (#197, decision 6): refused before anything is kept
      if (spec.cast) {
        const cast = await store.getContent(spec.cast);
        if (cast?.kind === "cast" && cast.scope?.planets.length && spec.planet && !cast.scope.planets.includes(spec.planet)) {
          throw new Refusal(`the character ${spec.cast} is for ${cast.scope.planets.join(", ")}, not ${spec.planet}: nothing was placed. Place them on one of their planets, or change where the cast entry applies on the Server lore page`);
        }
      }
      // creatures that drop their own loot under a ruleset that refuses them: refused here, before anything is kept or asked (#566)
      if (spec.loot === "stock") {
        const { rule, label } = await stockLootNow();
        if (rule === "refused") throw new Refusal(stockLootPlacementWords(label));
      }
      // Inside the running phase of an approved arc, on a planet it uses and of a kind it places, a
      // change by hand is a risky reason that a mode's autonomy may waive. Anywhere else it is held.
      const phase = await phaseThatPlaces(store, spec);
      if (phase) needsApproval(`a world change is seen by every player there and stays until it is removed: ${worldText(spec)} (inside phase ${phase.n} "${phase.title}" of the running arc "${phase.arc}", which places ${spec.kind === "npc" ? "characters" : "objects"} on ${spec.planet})`);
      else needsPerson(`a world change is seen by every player there and stays until it is removed: ${worldText(spec)}`);
      // creatures that drop their own loot come back after every kill: what they pay has no bound (GM bridge 10, #566).
      // Refused where the ruleset gives only what was earned; while it holds caps, only with a person behind it, every role
      // included; the person is kept with the change, so that a put-back after a restart knows one stood behind it.
      const lootBy = spec.loot === "stock" ? await stockLootPerson(worldText(spec)) : undefined;
      const id = worldId(Math.random, spec.answers === true);
      // the developer's working object keeps its template's scripts, now and when it is placed again after a restart
      const developer = spec.kind === "object" && callerNow()?.role === DEVELOPER_NAME;
      // a template with scripts of its own is refused here, before anything is kept, unless this caller may keep them
      const keep = spec.kind === "object" && spec.template ? (await scriptsOf(spec.template, developer, signal)) === "keep" && developer : false;
      await store.addWorldChange({ id, key: id, kind: spec.kind, spec: JSON.stringify({ ...spec, ...(developer ? { developer: true } : {}), ...(lootBy ? { lootBy } : {}) }) }, d.iso());
      await api.syncWorld(signal);
      const c = await store.getWorldChange(id);
      if (c?.state === "applied" && spec.kind === "gcw") {
        return `world change ${id}: ${worldText(spec)}\nPoints submitted to the game (${c.result}). The game applies them on its own clock. Read the score with world action=gcw_status.`;
      }
      if (c?.state === "applied") return `world change ${id}: ${worldText(spec)}\nin the game now${c.result && c.result !== "placed" ? ` (${c.result.replace(/^placed; /, "")})` : ""}${keep ? ", with its template's scripts kept (the developer's mode): it works as its template says" : ""}. It is put back after a restart and stays until world action=remove change=${id}`;
      if (zone && isWaiting(c?.result)) return `world change ${id}: ${worldText(spec)}\n${notPlacedYet(zone)}. world action=remove change=${id} gives it up`;
      return `world change ${id}: ${worldText(spec)}\nNOT in the game: ${c?.result ?? "the game is not up"}. It is tried again every few minutes; world action=remove change=${id} gives it up`;
    },

    /** history: what the game master knows a player has done, or who took part in an arc. Read-only. */
    async playerHistory(p: Record<string, unknown>): Promise<string> {
      const store = await stories();
      if (p.arc !== undefined && p.arc !== null && p.arc !== "") {
        const id = nameArg(p.arc, CONTENT_ID, "arc: an arc's id (arc action=list all=true)");
        const arc = await store.getContent(id);
        if (!arc || arc.kind !== "arc") throw new Refusal(`no arc ${id}`);
        const phases = phasesOf(arc);
        const rows = await store.participation({ arc: id, limit: 2000 });
        const payouts = await store.payouts({ arc: id });
        const out = [`arc ${id}: "${arc.title}" (${arc.state})`];
        phases.forEach((ph, i) => {
          const mine = rows.filter((r) => r.phase === i);
          const totals = new Map<string, number>();
          for (const r of mine) totals.set(r.player, (totals.get(r.player) ?? 0) + r.amount);
          const names = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => (n ? `${name} (${n})` : name));
          const paid = payouts.filter((x) => x.phase === i);
          out.push(`phase ${i + 1} "${ph.title}": ${names.length ? names.join(", ") : "nobody in the ledger"}${paid.length ? `; payouts: ${paid.filter((x) => x.paid).length} settled, ${paid.filter((x) => !x.paid).length} waiting for the player to be online` : ""}`);
        });
        return out.join("\n");
      }
      const player = playerArg(p.player);
      const out: string[] = [`what the game master knows of ${player}`];
      const all = await store.listStories({ player, archived: "with" });
      out.push("STORIES", ...(all.length ? all.map((st) => `${st.id}  ${st.status}${st.result ? ` (${st.result})` : ""}  "${st.title}"  opened ${st.created.slice(0, 10)}, ${st.notes} note(s)`) : ["(none)"]));
      // What a rehearsal of a draft put into the game is not the character's history (#357): its quest and its finds are left out.
      const rehearsed = async (raw: string): Promise<boolean> => {
        const oid = title(raw, "oid");
        return oid !== "?" && (await store.kvGet(REHEARSED(oid))) !== undefined;
      };
      const ours = async (rows: GameEvent[]): Promise<GameEvent[]> => {
        const out: GameEvent[] = [];
        for (const e of rows) if (!(await rehearsed(e.raw))) out.push(e);
        return out;
      };
      const quests = await ours((await store.events({ type: "chronicle", player, limit: 400 })).filter((e) => e.kind === "complete" || e.kind === "abandoned"));
      function title(raw: string, key: string): string {
        try {
          return String((JSON.parse(raw) as Record<string, unknown>)[key] ?? "?");
        } catch {
          return "?";
        }
      }
      out.push("QUESTS OF YOURS", ...(quests.length ? quests.slice(0, 20).map((e) => `${e.ts.slice(0, 16)}Z ${e.kind}: "${title(e.raw, "title")}"`) : ["(none finished or abandoned)"]));
      const finds = await ours((await store.events({ type: "prop", player, limit: 200 })).filter((e) => e.kind === "found"));
      if (finds.length) out.push("FOUND", ...finds.slice(0, 10).map((e) => `${e.ts.slice(0, 16)}Z "${title(e.raw, "name")}"`));
      const logins = await store.events({ type: "login", player, limit: 400 });
      const planets = new Map<string, { times: number; last: string }>();
      for (const e of logins) {
        const planet = title(e.raw, "scene");
        const seen = planets.get(planet);
        planets.set(planet, { times: (seen?.times ?? 0) + 1, last: seen?.last ?? e.ts });
      }
      out.push("PLANETS (arrivals the game reported)", ...(planets.size ? [...planets.entries()].map(([planet, v]) => `${planet}: ${v.times} time(s), last ${v.last.slice(0, 16)}Z`) : ["(none reported)"]));
      const ledger = await store.participation({ player, limit: 1000 });
      if (ledger.length) {
        const per = new Map<string, number>();
        for (const r of ledger) per.set(`${r.arc} phase ${r.phase + 1}`, (per.get(`${r.arc} phase ${r.phase + 1}`) ?? 0) + Math.max(r.amount, 0));
        out.push("ARCS (the ledger)", ...[...per.entries()].map(([where, n]) => `${where}${n ? `: counted ${n}` : ": took part"}`));
      }
      const owed = await store.payouts({ player });
      if (owed.length) out.push("PAYOUTS", ...owed.map((x) => `${x.arc} phase ${x.phase + 1}: ${x.paid ? `settled ${x.paid.slice(0, 16)}Z: ${x.result ?? ""}` : "waiting until they are online"}`));
      // What they were given, and what is left of their day: a reward that goes over it waits for a person.
      const given = await store.gifts({ player, limit: 20 });
      const what = (g: Gift) => (g.kind === "credits" ? `${fmt(g.amount)} credits` : g.kind === "xp" ? `${fmt(g.amount)} ${g.name ?? ""} xp` : `${g.kind} ${g.name ?? ""}${g.amount > 1 ? ` x${g.amount}` : ""}`.trim());
      const whence = (g: Gift) => (g.source === "arc" ? `arc ${g.arc} phase ${(g.phase ?? 0) + 1}` : g.source === "quest" ? `quest "${g.text}"${g.arc ? ` of arc ${g.arc}` : ""}` : `a grant by ${g.person ?? g.agentName ?? g.role}`);
      out.push(
        "GIVEN (newest first; promised = a quest reward or a grant awaiting its result)",
        ...(given.length ? given.map((g) => `${g.ts.slice(0, 16)}Z ${g.state}: ${what(g)}, worth ${fmt(g.value)}, from ${whence(g)}${g.approval !== undefined ? `, approval ${g.approval}` : ""}`) : ["(nothing)"]),
      );
      // a grant by hand's claim, an owed reward's try and a pick's try whose result is not known (#392)
      const byHand = (await store.kvPrefix(grantPrefix(player))).map(({ v }) => JSON.parse(v) as UnsettledGrant);
      const owedTries = (await earned.list(player)).filter((e) => e.state === "paying" && e.attempt?.sent);
      const unsettled = [
        ...byHand.map((g) => `${g.t}: ${g.detail}, request ${g.id} (${activeGrants.has(g.id) ? "in progress" : g.sent ? "result unknown" : "claimed, never sent"})`),
        ...owedTries.map((e) => `${e.attempt!.sent}: ${e.attempt!.detail ?? e.text}, request ${e.attempt!.id} (result unknown) for the owed reward ${e.origin}`),
        ...(await choices.unsettled(player)),
      ];
      if (unsettled.length) out.push("UNSETTLED GRANTS", ...unsettled);
      // what they earned and were not given yet (#392): paid at their next login, or with grant action=pay_owed
      const stillOwed = await earned.pending(player);
      if (stillOwed.length) out.push("OWED REWARDS", ...stillOwed);
      const toChoose = await choices.pending(player);
      if (toChoose.length) out.push("REWARDS TO CHOOSE (promised at the worth of the most valuable option until they pick)", ...toChoose);
      const today = await store.giftSum({ player, since: dayStart(Date.parse(d.iso())) });
      out.push(
        (await capsNow())
          ? `BUDGET TODAY: ${fmt(today)} of ${fmt(budgets.characterDay)} credits' worth given or promised; ${fmt(left(budgets.characterDay, today))} left. A grant or a quest's rewards beyond that waits for a person's approval.`
          : `GIVEN TODAY: ${fmt(today)} credits' worth given or promised. This server's ruleset holds no reward cap and no budget; everything given is recorded.`,
      );
      return out.join("\n");
    },

    /** situation: where a player is, the war there, who they are and who is near, with the server's setting note. */
    async situation(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const player = playerArg(p.player);
      const range = p.range === undefined || p.range === null ? undefined : wholeIn(p.range, "range (m)", 16, 128);
      const report = await readVerb("situation", { player, range, full: p.full === true ? 1 : undefined }, signal);
      // What the people who run the server have decided is in force, so an agent that only looks here still sees it.
      const world: string[] = [];
      // Where the character is, as a ground planet (its space zone counts as it): what applies elsewhere is not told
      // (#197). Not known: nothing is hidden, and each line says where it applies.
      const onPlanet = groundOf(/^planet: ([a-z][a-z0-9_]*)/m.exec(report)?.[1], CHRONICLE_PLANETS);
      // Who the character is, from the same report: the side and the level (#496). An entry for another side or other
      // levels is not told. A word the report does not give is not known: nothing is hidden by it.
      const who: Who = { ...(onPlanet ? { planet: onPlanet } : {}), ...whoInSituation(report) };
      const here = (c: Content) => fitsWho(c, who);
      // whether anything in force names a side or levels: only then does the heading speak of them
      let someFor = false;
      // the configuration's line, told while the lore has no approved setting for everywhere (#482, D1); with no store, as it was
      let fallback = true;
      try {
        const now = Date.parse(d.iso());
        const canon = await (await stories()).listContent({ states: CANON_STATES });
        someFor = canon.some((c) => namesWho(c.scope));
        const lore = canon.filter(here);
        fallback = configSettingTold(canon);
        // every setting that applies where the character is, for everywhere and for its planet, by its summary; its whole
        // text is in lore (#482, D5: one rule for a setting and a theme)
        for (const c of lore.filter((c) => c.kind === "setting")) world.push(`setting: ${c.title}${whereLabel(c)}: ${c.summary}`);
        // the themes in force where the character is, each with until when; one that begins within seven days as coming (#486)
        for (const t of (await themesNow(await stories(), now, await arcFacts())).filter((t) => here(t.theme))) {
          const told = themeTold(t, now);
          if (told) world.push(`${told.as === "coming" ? "coming theme" : "theme"}: ${t.theme.title}${toldDates(told)}${whereLabel(t.theme)}: ${t.theme.summary}`);
        }
        world.push(...(await arcLines(await stories(), now, 300, here)).map((l) => `arc: ${l}`));
        // an arc on the roadmap that starts within seven days: foreshadow it, its phases are not given yet (#191)
        world.push(...(await comingFor(await stories(), now, here)));
        for (const c of lore.filter((c) => c.kind === "event")) {
          const force = inForce(c, now);
          const at = toldAs(force, now);
          if (at) world.push(`${at === "upcoming" ? "upcoming event" : "event"}: ${c.title}${datesLabel(c, windowNow(force))}${whereLabel(c)}: ${c.summary}`);
        }
        // The news as a player on this planet reads it; what is news everywhere when the report names no planet.
        for (const h of await editionFor(/^planet: ([a-z][a-z0-9_]*)/m.exec(report)?.[1])) world.push(`news: ${h.text}`);
      } catch {
        // No store: the report stands without it.
      }
      // What is rare on the character's planet and what is about to leave it, from the resource report.
      const planet = /^planet: ([a-z][a-z0-9_]*)/m.exec(report)?.[1];
      const ground = planet && d.resourceLines ? await d.resourceLines(planet).catch(() => []) : [];
      // Which zones are up: a story is not sent where nothing can be placed now.
      const view = await zones.look(false, signal);
      const up = view.known && view.boot !== undefined ? ["ZONES", ...zoneLines(view, CHRONICLE_PLANETS).map((l) => l.replace(/^zones /, ""))] : [];
      const head = someFor ? inForceHead(who) : onPlanet ? `IN FORCE on ${onPlanet} (lore has the rest; what applies only elsewhere is left out)` : "IN FORCE (lore has the rest; the planet is not known, so everything is listed with where it applies)";
      return [report, ...(world.length ? [head, ...world] : []), ...up, ...ground, ...(s.setting && fallback ? ["SETTING", s.setting] : [])].join("\n");
    },

    /**
     * Where a player is now: the WHERE lines of the game's situation report, for a turn of the runner before it answers
     * (issue #218). Undefined when the game cannot say. Never throws.
     */
    async whereNow(player: string, signal?: AbortSignal): Promise<string | undefined> {
      try {
        return whereLines(await readVerb("situation", { player: playerArg(player) }, signal));
      } catch {
        return undefined;
      }
    },

    /** scene: spawn the actors of a scene next to a player. Journalled; undo removes them. */
    async scene(p: Record<string, unknown>, signal?: AbortSignal, out?: Partial<Placed>): Promise<string> {
      const player = playerArg(p.player);
      const scene = nameArg(p.scene, SCENE_ID, "scene: a short id of a-z, 0-9, _ and - (up to 32), e.g. cantina-ambush");
      if (typeof p.mobile !== "string" || !ITEM_NAME.test(p.mobile.trim())) {
        throw new Refusal("mobile: a creature name from creatures.tab (catalog kind=creature)");
      }
      const mobile = p.mobile.trim();
      const name = p.name === undefined || p.name === null ? undefined : oneLine(p.name, "name", 40);
      const count = wholeIn(p.count, "count", 1, SCENE_ACTORS_MAX, 1);
      const radius = wholeIn(p.radius, "radius (m)", 0, 60, 6);
      const level = p.level === undefined || p.level === null ? undefined : wholeIn(p.level, "level", 1, 90);
      const minutes = wholeIn(p.minutes, "minutes", 1, 180, 30);
      const hold = p.hold === false ? 0 : 1;
      const toughness = p.toughness === undefined || p.toughness === null ? undefined : oneOf(p.toughness, TOUGHNESS, "toughness");
      const story = p.story === undefined || p.story === null || p.story === "" ? undefined : (await openStory(p.story)).id;
      const pay = payoutArgs(p);
      guardProtected(player, `a scene at ${player}`);
      const detail = `scene ${scene}: ${count} x ${mobile}${name ? ` named "${name}"` : ""} within ${radius} m of ${player}, ${level ? `level ${level}` : "at the character's level"}${toughness ? ` ${toughness}` : ""}, ${minutes} min${pay.loot !== "none" || pay.xp !== "stock" ? `, ${payoutWords(pay)}` : ""}`;
      const xp = await holdCreaturePay(player, count, mobile, level ?? (toughness && toughness !== "normal" ? undefined : "player"), pay, signal);
      const placedAt = d.iso();
      const sent = await sentVerb("scene", { player, scene, mobile, name, count, radius, level, toughness, minutes, hold, loot: pay.loot, xp: pay.xp }, { tool: "scene", player, detail, undoable: true }, signal);
      const note = await recordCreaturePay(player, mobile, pay, xp, count, sent, `scene ${scene}: ${count} x ${mobile} for ${player}`, "scene");
      const cast = note ? { ...sent, text: `${sent.text}\n${note}` } : sent;
      await logToStory(story, "scene", `cast ${detail}; ${cast.text.split("\n").find((l) => l.startsWith("result:")) ?? "no result yet"}`);
      // whom each actor was placed for, and the story it serves (#543): read when an actor is directed and when a turn its
      // moment wakes is queued. The objects are the game's result's own, never read out of the text (the name is a
      // model's); each row holds for this run of the game and the scene's minutes, and goes when the actor does.
      if (cast.objects.length) {
        try {
          const boot = await d.gameBoot?.(signal).catch(() => undefined);
          const row: ActorRow = { player, scene, ...(story ? { story } : {}), ...(boot ? { boot } : {}), until: new Date(Date.parse(placedAt) + minutes * 60_000).toISOString() };
          const store = await stories();
          for (const oid of cast.objects) await store.kvSet(ACTOR_KEY(oid), JSON.stringify(row));
        } catch (e) {
          console.error(`[swg-gamemaster] scene ${scene}: whom its actors were placed for was not kept: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      return into(out, cast);
    },

    /** The planets' maps as the game has them: for the web application's place picker. */
    maps: (refresh?: boolean, signal?: AbortSignal) => maps(refresh === true, signal),

    /** The map's places that match a search, as lines for an agent (catalog kind=place). */
    async mapSearch(query: string, max: number, signal?: AbortSignal): Promise<string[]> {
      let have: PlanetMap[];
      try {
        have = await maps(false, signal);
      } catch {
        return [];
      }
      const found = searchMaps(have, query);
      if (!found.length) return [];
      return [
        `[map] ${found.length} place(s) on the planets' own maps (what a player sees on the map in game); use as a story step's, a quest task's or a world change's planet, x and z`,
        ...found.slice(0, max).map((p) => `  ${placeLine(p)}`),
        ...(found.length > max ? [`  (${found.length - max} more not shown; add a word, such as the town's name, or raise max)`] : []),
      ];
    },

    /** actor: one action for one actor. Not journalled: a scene is many small actions. */
    async actor(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const oid = nameArg(p.actor, OBJECT_ID, "actor: the actor's object id, from scene's result");
      const action = oneOf(p.do, ACTOR_ACTIONS, "do");
      const gone = d.actorGone?.(oid);
      if (gone) {
        const why = gone === "left_scene" ? "it was removed" : gone === "expired" ? "its time ran out" : "it was defeated";
        if (action === "leave") return `actor ${oid} is already gone (${why}); nothing to remove`;
        throw new Refusal(`actor ${oid} is gone (${why}); nothing was sent`);
      }
      const target = p.target === undefined || p.target === null || p.target === "" ? undefined : playerArg(p.target, "target");
      if (ACTOR_NEEDS_TARGET.includes(action) && !target) throw new Refusal(`do=${action} needs target (an online character near the actor)`);
      if (action === "attack" && target) guardProtected(target, `an attack on ${target}`);
      const params: Record<string, string | number | undefined> = { oid, do: action, target };
      if (action === "say" || action === "name") params.text = oneLine(p.text, "text", action === "name" ? 40 : ACTOR_TEXT_MAX);
      if (action === "emote" || action === "mood") params.text = nameArg(p.text, /^[a-z0-9_]{1,40}$/, `text: the ${action === "emote" ? "animation" : "mood"} name (a-z, 0-9, _)`);
      if (action === "move") {
        if (!target) {
          params.dx = wholeIn(p.dx, "dx (m east)", -100, 100, 0);
          params.dz = wholeIn(p.dz, "dz (m north)", -100, 100, 0);
          if (params.dx === 0 && params.dz === 0) throw new Refusal("move needs target (walk to that character) or dx/dz (metres from where the actor stands)");
        }
        params.run = p.run === true ? 1 : 0;
      }
      if (action === "react") {
        params.when = oneOf(p.when, REACT_WHEN, "when");
        if (p.then !== undefined && p.then !== null && p.then !== "") params.then = oneOf(p.then, REACT_THEN, "then");
        if (p.text !== undefined && p.text !== null && p.text !== "") params.text = oneLine(p.text, "text", ACTOR_TEXT_MAX);
        if (!params.then && !params.text) throw new Refusal("react needs text (the line to say), then (the action to take), or both");
        if (params.when === "defeated" && params.then) throw new Refusal("when=defeated takes only text: a defeated actor cannot act");
        // bridge 10 (#549): a reaction that attacks names the one character it may attack. target names them; without it,
        // the character the actor's scene was placed for. An actor placed for nobody in particular gets no attacking reaction.
        if (params.then === "attack") {
          const only = target ?? (await actorPlaced(oid, signal))?.player;
          if (!only) throw new Refusal(`then=attack needs the one character the reaction may attack, and actor ${oid} was not placed for one character by a scene of this server (a world change's character, or one placed in an earlier run of the game): give target=<that character's first name>, or start the fight with do=attack target=<the character>. Nothing was sent`);
          guardProtected(only, `a reaction of actor ${oid} that attacks ${only}`);
          params.only = only;
        }
        // the bridge takes only the fields of the action (bridge 10): a reaction has no target of its own
        delete params.target;
      }
      return readVerb("actor", params, signal, `actor ${oid} did not answer: it no longer exists (defeated, expired or removed) or the id is not an actor's. Nothing happened.`);
    },

    /** narrate: free text to one player. Journalled like a tell. `out`: what the game answered the countdown bar, typed. */
    async narrate(p: Record<string, unknown>, signal?: AbortSignal, out?: { timer?: TimerAnswer; close?: CloseAnswer; held?: { lease: string; pid?: string } }): Promise<string> {
      const player = playerArg(p.player);
      const how = oneOf(p.how, NARRATE_HOW, "how");
      if (how === "timer" || how === "timer_close") return countdown(player, how, p, signal, out);
      if (typeof p.text !== "string" || !p.text.trim() || p.text.trim().length > NARRATE_MAX[how]) {
        throw new Refusal(`text: 1 to ${NARRATE_MAX[how]} characters for how=${how}`);
      }
      const text = p.text.trim();
      if (how === "message" && /[\r\n]/.test(text)) throw new Refusal("a system message is one line");
      const title = p.title === undefined || p.title === null ? undefined : oneLine(p.title, "title", 60);
      const params: Record<string, string | number | undefined> = { player, how, text, title };
      if (how === "comm") {
        if (p.portrait !== undefined && p.portrait !== null) params.portrait = nameArg(p.portrait, /^object\/[a-z0-9_/]{1,120}\.iff$/, "portrait: a server object template, object/….iff");
        params.seconds = wholeIn(p.seconds, "seconds", 3, 60, 12);
      }
      if (how === "mail") params.from = nameArg(p.from ?? s.agentChatName, /^[A-Za-z][A-Za-z '-]{1,30}$/, "from: a sender name of letters, 2 to 31 characters");
      return asyncVerb("narrate", params, { tool: "narrate", player, detail: `${how} to ${player}: ${text.length > 120 ? `${text.slice(0, 120)}…` : text}`, undoable: false }, signal);
    },

    /**
     * chronicle: a Chronicles quest written from outside. create sends the draft, each task and
     * the start as separate bridge calls (one console line cannot hold a whole quest); the game checks
     * every relic before anything is created.
     */
    async chronicle(p: Record<string, unknown>, signal?: AbortSignal, as?: Giver, out?: Partial<Placed>, charged?: string, reserved?: Reserved): Promise<string> {
      const player = playerArg(p.player);
      const action = oneOf(p.action, CHRONICLE_ACTIONS, "action");
      if (action === "status") return readVerb("chronicle", { player, action }, signal);
      if (action === "advance" || action === "abandon") {
        const oid = nameArg(p.chronicle, OBJECT_ID, "chronicle: the chronicle's object id, from action=status");
        guardProtected(player, `${action === "advance" ? "completing a chronicle task" : "abandoning a chronicle"} for ${player}`);
        const task = action === "advance" && p.task !== undefined && p.task !== null ? wholeIn(p.task, "task (the number of the task to complete)", 1, CHRONICLE_TASKS_MAX) : undefined;
        // an advance may complete the last task, and the game pays (#543): what a quest of this server's pays was held and
        // promised when it was written; one it did not write pays what it cannot read
        if (action === "advance" && !(await (await stories()).kvGet(`chronicle:${oid}`)) && (await capsNow())) {
          needsPerson(`chronicle advance may complete ${oid}, a quest this server did not write, and the game then pays its experience and its rewards, which cannot be read`);
        }
        const sent = await sentVerb("chronicle", { player, action, oid, task }, { tool: "chronicle", player, detail: `chronicle ${action} ${oid}${task ? ` task ${task}` : ""} for ${player}`, undoable: false }, signal);
        if (action === "abandon" && sent.ok === true) await (await stories()).dropPromises(`chronicle:${oid}`, d.iso());
        return into(out, sent);
      }
      const tables = await readChronicleXpTables(d, signal);
      const spec = chronicleSpec(p, 0, await capsNow(), tables.relics);
      const { title, text, by, tasks } = spec;
      const story = p.story === undefined || p.story === null || p.story === "" ? undefined : (await openStory(p.story)).id;
      let forArc: string | undefined;
      if (p.arc !== undefined && p.arc !== null && p.arc !== "") {
        forArc = nameArg(p.arc, CONTENT_ID, "arc: an arc's id (arc action=list)");
        const run = await (await stories()).getArcRun(forArc);
        if (!run || run.state !== "running") throw new Refusal(`arc ${forArc} is not running, so a quest cannot count for it (arc action=list)`);
        // finishing it puts the character in the arc's ledger: an arc for some sides or levels takes no such quest for another (#496)
        const its = await (await stories()).getContent(forArc);
        if (its) await heldToWho(its, player, `a quest for ${player} that counts for`, "No quest was written. Leave arc out for a quest that does not count for it.", signal);
      }
      guardProtected(player, `a chronicle for ${player}`);
      // What the quest pays, and what the quests after it pay: each inside the table, all of it inside the budgets. The
      // game pays its own quest experience for each one completed too, whatever its rewards say (#543): counted beside.
      const chain: ChronicleSpec[] = [];
      for (let q: ChronicleSpec | undefined = spec; q; q = q.then) chain.push(q);
      if (chain.some((q) => q.tasks.some((task) => task.what !== undefined))) {
        const info = await verbs.bridgeInfo(signal);
        if (!info?.chroniclePerform || !hasVerb(info, "chronicle")) {
          const installed = info ? `the game runs ${bridgeName(info)}` : "the installed bridge could not be read";
          throw new Refusal(`a perform relic needs a game bridge that reports chroniclePerform=1 (${installed}). No quest was written.`, 4);
        }
      }
      // `charged`: the arc the story run counts against, never a call's argument
      const budgetArc = forArc ?? charged;
      const rates = await nativeXpRates(player, signal);
      const bounds = chain.map((q) => chronicleXp(q.tasks, tables.relics, tables.tierOne, rates));
      const [firstXp, ...laterXp] = bounds;
      const ownXp = xpItems(firstXp!);
      // a loot reward (#392): the one check every place runs (lootRewardProblems: the table, its own most rolls, the level
      // rule for this character, a bridge that rolls), for every reward, choice and chained quest, before anything is
      // sent; then counted at its table's worth per roll, read as grant kind=loot reads it
      const lootAt = chain.flatMap((q, qi) => {
        const where = qi ? `quest ${qi + 1} of the chain: ` : "";
        const one = (r: ChronicleReward, what: string): LootRewardAt[] => (r.kind === "loot" && r.name ? [{ name: r.name, count: r.count ?? 1, ...(r.level !== undefined ? { level: r.level } : {}), at: [], what }] : []);
        return [...q.rewards.flatMap((r, ri) => one(r, `${where}reward ${ri + 1}`)), ...(q.choose ?? []).flatMap((r, ri) => one(r, `${where}choose ${ri + 1}`))];
      });
      if (lootAt.length) {
        const problems = await lootRewardProblems(lootAt, signal, { bridge: true, recipient: { player, level: await levelOf(player, signal) } });
        if (problems.length) throw new Refusal(`${[...new Set(problems.map((x) => x.text))].join("; ")}. No quest was written.`, problems.some((x) => x.text.includes("lootGrant=1")) ? 4 : 2);
      }
      const worth = await lootWorth([...new Set(lootAt.map((r) => r.name))], signal);
      await holdToBudget(player, chain.flatMap((q, i) => [{ what: `the quest "${q.title}"`, gifts: rewardGifts(q.rewards, worth), options: chooseGifts(q.choose, worth) }, nativeQuestXp(q.title, bounds[i]!)]), budgetArc, signal, undefined, true);
      if (!isService()) await holdUnknownChronicleXp(bounds);
      const asker = as ?? giver();
      // Every promise it will hold, in the order they are paid (#543, #392): its rewards; its reward to choose, at the worth
      // of its most valuable option (#402), kept by number: the pick is recorded as given when it is paid, and this
      // promise let go; the game's own experience for completing it; then what the quests after it pay, kept apart until
      // the next is written (the whole chain is reserved, not its first quest alone).
      const worst = mostValuable(chooseGifts(spec.choose, worth));
      const promises: Array<{ item: GiftItem; then?: true; choice?: true; text: string }> = [
        ...rewardGifts(spec.rewards, worth).map((item) => ({ item, text: spec.title })),
        ...(worst?.gifts[0] ? [{ item: worst.gifts[0], choice: true as const, text: `${spec.title}: the reward to choose` }] : []),
        ...ownXp.map((item) => ({ item, text: firstXp!.unknown.length ? `estimated game experience for completing "${spec.title}"` : `the game's own experience for completing "${spec.title}"` })),
        ...chain.slice(1).flatMap((q, i) => {
          const choice = mostValuable(chooseGifts(q.choose, worth))?.gifts[0];
          return [...rewardGifts(q.rewards, worth), ...(choice ? [choice] : []), ...xpItems(laterXp[i]!)].map((item) => ({ item, then: true as const, text: `"${q.title}", after "${spec.title}"` }));
        }),
      ];
      const worthOf = (item: GiftItem) => item.value ?? creditValue(item.kind, item.amount, item.name);
      // What was reserved for it when what it follows was approved (#392): the quest before it in a chain, or the story
      // run's reservation. The service writes it without asking again, so what it can pay now above that (a loot table
      // that can make more) is reserved first, in one store step under the budgets' locks, before anything is sent: no
      // room, and it is not written. Its own promises then take that reservation's place in one step.
      let rise: { ref: string; value: number } | undefined;
      if (reserved && isService()) {
        const store = await stories();
        const have = reserved.then ? (await store.gifts({ ref: reserved.then, states: ["promised"], limit: 200 })).reduce((sum, g) => sum + g.value, 0) : reserved.story ? await store.storyReservation(reserved.story) : 0;
        const needed = promises.reduce((sum, x) => sum + worthOf(x.item), 0);
        if (needed > have && (await capsNow())) {
          rise = { ref: `rise:${d.newId()}`, value: needed - have };
          await reserveRise(store, player, asker, budgetArc, rise, `what "${spec.title}" can pay now`);
        }
      }
      let remembered = false;
      try {
      // Something is put, or a scene is played, at the waypoint of a find task and of a scene's task:
      // a bad one is moved to the good point nearby (with every task that shares it), or the quest is refused.
      const movedNotes: string[] = [];
      for (const t of tasks) {
        if (typeof t.planet !== "string" || typeof t.x !== "number" || typeof t.z !== "number") continue;
        if (!(t.relic === RELIC_FIND && (t.target === FIND_TARGET || t.target === SCENE_TARGET))) continue;
        const from = { planet: t.planet, x: t.x, z: t.z };
        const at = await placeFor(from.planet, from.x, from.z, signal);
        if (at.action === "refused") throw new Refusal(`task "${t.title}" was refused, so nothing was created: ${at.text}`);
        if (at.action === "unchecked" && !movedNotes.includes(at.text)) movedNotes.push(at.text);
        if (at.action !== "moved") continue;
        for (const other of tasks) if (other.planet === from.planet && other.x === from.x && other.z === from.z) Object.assign(other, { x: at.x, z: at.z });
        movedNotes.push(`the waypoint of "${t.title}" was ${at.text}`);
      }
      const movedText = movedNotes.length ? `\n${movedNotes.join("\n")}` : "";
      await readVerb("chronicle", { player, action: "draft", title, text, by }, signal);
      for (const [i, t] of tasks.entries()) {
        try {
          await readVerb("chronicle", { player, action: "task", ...t }, signal);
        } catch (e) {
          throw new Refusal(`task ${i + 1} (${t.relic}) was refused, so nothing was created: ${e instanceof Error ? e.message : String(e)}`, 4);
        }
      }
      const detail = `chronicle "${title}" by ${by} for ${player}, ${tasks.length} task(s)`;
      const sent = await sentVerb("chronicle", { player, action: "start" }, { tool: "chronicle", player, detail, undoable: false }, signal);
      if (out) Object.assign(out, sent);
      const started = sent.text;
      await logToStory(story, "chronicle", `${detail}: ${tasks.map((t, i) => `${i + 1}. ${t.title}`).join("; ")}; ${started.split("\n").find((l) => l.startsWith("result:")) ?? "no result yet"}`);
      // Remember it by the quest's object id: the game's events about it are matched to this. The id is the game's
      // result's own (#543), never read out of the text, which carries the title a model wrote.
      const oid = sent.objects[0];
      const promised =
        spec.rewards.length || spec.choose || spec.then
          ? `\nwhen it completes this server ${[spec.rewards.length ? `pays ${spec.rewards.map(rewardText).join(", ")}` : "", spec.choose ? `asks ${player} in a list window to choose one of ${spec.choose.map((c) => `"${c.label}" (${rewardText(c)})`).join(", ")}, and pays the one chosen` : "", spec.then ? `starts "${spec.then.title}"` : ""].filter(Boolean).join(" and ")}, with no agent needed`
          : "";
      if (!oid) {
        if (sent.ok !== false) for (const item of ownXp) await recordGift(player, item, "given", { source: "quest", story, arc: budgetArc, giver: asker, text: `${firstXp!.unknown.length ? "estimated experience" : "experience bound"} for "${title}": the game accepted it without returning an id` });
        return `${started}${movedText}${promised ? "\nno object id came back, so its rewards and the quest that follows are NOT set up: pay and continue by hand when it completes" : ""}`;
      }
      try {
        const record: ChronicleRecord = { player, ...(story ? { story } : {}), ...(forArc ? { arc: forArc } : budgetArc ? { paysFor: budgetArc } : {}), asker, spec: { title: spec.title, rewards: spec.rewards, ...(spec.choose ? { choose: spec.choose } : {}), ...(spec.then ? { then: spec.then } : {}) } };
        const store = await stories();
        const now = d.iso();
        const from: GiftFrom = { source: "quest", ...(story ? { story } : {}), ...(budgetArc ? { arc: budgetArc } : {}), giver: asker };
        // The record and every promise it holds, in ONE store step (#392), taking the place of what was reserved for it
        // (the quest before it, the story run's reservation, the rise reserved above): ten quests in ten journals are ten
        // rewards, counted once. A quest with this object id before (an id is reused in a test, never in the game) has
        // nothing more to pay.
        await store.atomically([`chronicle:${oid}`], async (tx) => {
          await tx.dropPromises(`chronicle:${oid}`, now);
          await tx.dropPromises(THEN_REF(oid), now);
          if (rise) await tx.dropPromises(rise.ref, now);
          if (reserved?.then) await tx.dropPromises(reserved.then, now);
          let choice: number | undefined;
          for (const x of promises) {
            const n = await tx.addGift(giftRow(player, x.item, "promised", { ...from, ref: x.then ? THEN_REF(oid) : `chronicle:${oid}`, text: x.text }));
            if (x.choice) choice = n;
          }
          if (reserved?.story) await tx.useStoryReservation(reserved.story, promises.filter((x) => !x.then).reduce((sum, x) => sum + worthOf(x.item), 0));
          await tx.kvSet(`chronicle:${oid}`, JSON.stringify(choice !== undefined ? { ...record, choice: { promise: choice } } : record));
        });
        remembered = true;
      } catch (e) {
        return `${started}${movedText}\nit could not be remembered (${e instanceof Error ? e.message : String(e)}): its progress will not reach the story${promised ? ", and its rewards and the quest that follows are NOT set up" : ""}`;
      }
      return `${started}${movedText}${promised}`;
      } finally {
        // a rise reserved for a quest that was not written is let go
        if (rise && !remembered) await (await stories()).dropPromises(rise.ref, d.iso()).catch(() => undefined);
      }
    },

    /** prop: place an object for one player to find. Journalled; undo removes it. */
    async prop(p: Record<string, unknown>, signal?: AbortSignal, got?: Partial<Placed>): Promise<string> {
      const player = playerArg(p.player);
      const name = oneLine(p.name, "name (what the object is called, e.g. A dusty crate)", 40);
      const text = p.text === undefined || p.text === null || p.text === "" ? "" : block(p.text, "text (what the finder is told)", 300);
      const template = p.template === undefined || p.template === null || p.template === "" ? PROP_TEMPLATE : nameArg(p.template, PROP_TEMPLATE_PATTERN, "template: a server object template under object/static/ or object/tangible/, ending in .iff");
      const minutes = wholeIn(p.minutes, "minutes", 1, PROP_MINUTES_MAX, 60);
      const params: Record<string, string | number | undefined> = { player, template, name, text, minutes };
      const placed = [p.x, p.z].filter((v) => v !== undefined && v !== null).length;
      if (placed === 1) throw new Refusal("give both x and z (a place on the character's planet), or neither (a few metres from the character)");
      if (placed === 2) {
        params.x = wholeIn(p.x, "x", -8000, 8000);
        params.z = wholeIn(p.z, "z", -8000, 8000);
      }
      const quest = p.chronicle !== undefined && p.chronicle !== null && p.chronicle !== "";
      if (quest) {
        params.chronicle = nameArg(p.chronicle, OBJECT_ID, "chronicle: the quest's object id, from chronicle");
        params.task = wholeIn(p.task, "task (the number of the find task in that quest)", 1, CHRONICLE_TASKS_MAX);
      } else if (p.task !== undefined && p.task !== null) {
        throw new Refusal("task needs chronicle: the quest whose task this object completes");
      }
      const story = p.story === undefined || p.story === null || p.story === "" ? undefined : (await openStory(p.story)).id;
      guardProtected(player, `an object placed for ${player}`);
      if (callerNow()?.role !== DEVELOPER_NAME) await needObjectFit(template, "place", signal);
      // The bridge places a prop on the player's planet. Pass explicit coordinates so the checked point is the point used.
      const where = await readVerb("inspect", { player }, signal).catch(() => "");
      const location = /\bscene=([a-z0-9_]+)\s+x=(-?\d+)\s+y=-?\d+\s+z=(-?\d+)\s+indoors=(true|false|[01])/.exec(where);
      const planet = location?.[1];
      if (!planet) throw new Refusal(`not known: refused (place: the game did not say where ${player} stands)`);
      if (typeof p.planet === "string" && p.planet !== planet) throw new Refusal(`refused (place: ${player} is on ${planet}, and the prop is for ${p.planet})`);
      if (placed === 0) {
        if (location?.[4] === "true" || location?.[4] === "1") throw new Refusal("not known: refused (place: the game cannot check a point beside a player indoors; supply outdoor x and z)");
        const x = Number(location?.[2]);
        params.x = x > 7998 ? x - 2 : x + 2;
        params.z = Number(location?.[3]);
      }
      await needSite(planet, Number(params.x), Number(params.z), signal);
      // bridge 10 refuses a template with scripts of its own unless they are kept: decided before sending (scriptsOf)
      if (await scriptsOf(template, !isService() && callerNow()?.role === DEVELOPER_NAME, signal)) params.scripts = "keep";
      const detail = `prop "${name}" for ${player} at ${params.x} ${params.z}${quest ? `, completing task ${params.task} of chronicle ${params.chronicle}` : ""}, ${minutes} min${params.scripts ? ", its template's scripts kept" : ""}`;
      const sent = await sentVerb("prop", params, { tool: "prop", player, detail, undoable: true }, signal);
      if (got) Object.assign(got, sent);
      const out = sent.text;
      // the game's result's own object, never read out of the text, which carries the name a model wrote (#543)
      const oid = sent.objects[0];
      if (oid && story) {
        try {
          await (await stories()).kvSet(`prop:${oid}`, JSON.stringify({ story, name, player }));
        } catch {
          // the find is still reported as an event; it just will not reach the story's log
        }
      }
      await logToStory(story, "prop", `placed ${detail}`);
      return out;
    },

    /**
     * What the game reports about chronicles this server wrote (the bridge's "chronicle" events):
     * progress goes into the story's log, and a completed chronicle pays its rewards and starts the
     * quest that follows it, once. Called by the event intake; never throws.
     */
    async gameEvents(events: readonly AgentEvent[], signal?: AbortSignal): Promise<void> {
      // the answers read are known at once: an answer already read wins over a question's "no answer" (verbs.ts reconcile)
      verbs.heard(events);
      // A login is ONE window transition for the player (bridge 10, windows.ts): a new session; every reward opening of an
      // earlier one retired and nothing of theirs offered (loginBegin); the questions and story windows of the earlier
      // session ended, and the story windows restaged (runner.onEvents); then one reward offered, once (loginEnd).
      const logins: string[] = [];
      try {
        for (const ev of events) {
          if (ev.type !== "login" || !ev.player) continue;
          const who = ev.player.toLowerCase();
          sessions.begin(who, ev.ts);
          // where they are now: the game server process their windows open on
          if (ev.scene) planets.set(who, ev.scene);
          await choices.loginBegin(who);
          logins.push(who);
        }
        // an event's herald and every logout: presences at the events that count attendance (#325)
        await eventsOf.seen(events);
        // a logout drops the character's interests in the game, and an interest event is spent there: kept so here too
        await interests.seen(events);
        for (const ev of events) {
          if (ev.type === "answer") {
            // a chronicle's reward with a choice (rc-<oid>) is answered here and nowhere else
            if (await choices.answered(ev, signal)) continue;
            await verbs.answered(ev); // an agent's question or a ticket's; a story's choice is the runner's, below
            continue;
          }
          if (ev.type === "report") {
            await reportTaken(ev, signal);
            continue;
          }
          // an actor defeated or gone: whom it was placed for goes with it (#543), so an id the game gives again is nobody's
          if (ev.type === "scene" && ev.actor && (ev.kind === "defeated" || ev.kind === "expired")) await forgetActors([ev.actor]);
          // a phase's character that offers a story (#500): its word opens the offer's window, and walking away from it is kept
          if (ev.type === "scene" && ev.kind === "left") await offers.heard(ev, signal);
          if (ev.type === "scene" && ev.kind === "heard") {
            const word = await offers.heard(ev, signal);
            // not waited for: a model takes seconds, and the events behind this one are not held up by it.
            // A placed character's is answered here, but not its offer's word (the window answers that); a story's scene is the runner's, below.
            if (voice && !word && ANSWERS_ID.test(ev.scene ?? "")) void voice.heard(ev);
            // Speaking near one of this server's characters brings up what they are still owed.
            if (ev.who) {
              await earned.pay(ev.who, {}, signal);
              await choices.reopen(ev.who, "spoke", signal);
            }
            continue;
          }
          if (ev.type === "logout" && ev.player) phaseBar.logout(ev.player);
          // a clean's end in handback mode, and a login that ends what was said of a cleaned character (bridge 10, #566)
          if (ev.type === "handback" || ev.type === "login" || ev.type === "result") tens.heard(ev);
          if (ev.type === "handback") {
            // a handback clean closed the character's windows and countdown bar (bridge 10): what was open is ended here too
            // (not waited for: handback mode's events come for every character of a game server at once; none of these throws).
            // Only a clean that ended `cleaned` closed them: a `stopped` one may never have begun and a `failed` one keeps the
            // observer and may leave a window up, so their records stay open, an answer still counts, and their time or
            // lease ends them with a close the observer answers (#596)
            const clean = parseHandbackClean(ev.detail ?? "");
            const who = clean?.how === "cleaned" ? clean.player.split(" ")[0] : undefined;
            if (who) void cleanedWindows(who, ev.ts);
            continue;
          }
          if (ev.type === "result") {
            // an operator's clean of ONE character ends in a result, not a handback event, at once or after the request's
            // wait: a confirmed clean closed their windows and bar too (bridge 10)
            const clean = parseHandbackClean(ev.detail ?? "");
            const who = clean?.how === "cleaned" ? clean.player.split(" ")[0] : undefined;
            if (who) void cleanedWindows(who, ev.ts);
            // a confirmed close of a window this service did not send (one typed at the game's console): the window is
            // closed, and nothing says who closed it (#596)
            const shut = ev.ok !== false ? closedAsk(ev.detail) : undefined;
            if (shut && !verbs.sentClose(ev.id)) void closedInGame(shut);
            continue;
          }
          if (ev.type === "login" && ev.player) {
            // the logout dropped every window, and a planet change (also a login) closes what it carried over: the
            // questions asked before this login end with no answer (a story's are the runner's, a reward's below)
            await verbs.windowsGone(ev.player, ev.ts, "login");
            await api.payPending(ev.player.toLowerCase(), signal); // what an arc owes them from while they were away
            await phaseBar.login(ev.player, signal); // the countdown bar went with the logout: shown again with the time already gone
            // the windows to choose a reward: one is offered once the whole login is handled (choices.loginEnd)
            continue;
          }
          if (ev.type === "prop" && ev.oid && (ev.kind === "found" || ev.kind === "expired")) {
            try {
              const saved = await (await stories()).kvGet(`prop:${ev.oid}`);
              const prop = saved ? (JSON.parse(saved) as { story?: string; name?: string; player?: string }) : undefined;
              if (prop?.story) await logToStory(prop.story, "prop", ev.kind === "found" ? `${prop.player} found "${prop.name}"` : `"${prop.name}" was never found and is gone`);
            } catch (e) {
              console.error(`[swg-gamemaster] a prop event was not handled: ${e instanceof Error ? e.message : String(e)}`);
            }
            continue;
          }
          if (ev.type !== "chronicle" || !ev.oid || !ev.kind) continue;
          try {
            const store = await stories();
            const key = `chronicle:${ev.oid}`;
            const saved = await store.kvGet(key);
            if (!saved) continue; // not one of ours, or written before this server remembered them
            const record = JSON.parse(saved) as ChronicleRecord;
            const title = record.spec.title;
            if (record.ended) {
              if (record.ended === "abandoned") {
                if (ev.kind === "complete") {
                  for (const gift of await store.gifts({ ref: key, states: ["promised"] })) {
                    if (gift.name === GAME_QUEST_XP) await store.settleGift(gift.n, "given", d.iso());
                  }
                } else if (ev.kind === "abandoned" || ev.kind === "destroyed") await store.dropPromises(key, d.iso());
              }
              continue;
            }
            if (ev.kind === "task") {
              const raw = JSON.parse(ev.raw) as { task?: number; tasks?: number };
              await logToStory(record.story, "chronicle", `"${title}": task ${raw.task ?? "?"} of ${raw.tasks ?? "?"} done`);
              continue;
            }
            if (ev.kind === "abandoned" || ev.kind === "destroyed") {
              await store.kvSet(key, JSON.stringify({ ...record, ended: "abandoned" }));
              await store.dropPromises(key, d.iso());
              await store.dropPromises(THEN_REF(ev.oid), d.iso());
              await logToStory(record.story, "chronicle", `"${title}" was abandoned${record.spec.rewards.length || record.spec.then ? "; nothing was paid and the quest that would follow was not started" : ""}`);
              continue;
            }
            if (ev.kind !== "complete") continue;
            // The completion and everything it owes, in ONE store step (#392): it is marked complete (one handler wins:
            // two reports of the same completion handled at once pay it once), each reward is written as owed with its
            // own promise, the game's own experience is kept, the arc's ledger is written, the reward to choose is made
            // due and the quest after it is marked due. A stop or a store failure part way leaves none of it, and the
            // completion is handled again; a stop after it leaves every obligation written, and each is finished by the
            // clock (earned.ts, reward-choice.ts, the chain's sweep). Nothing is paid before the step is written.
            const charged = record.arc ?? record.paysFor;
            const done = await store.atomically([key], async (tx) => {
              for (let tries = 0; tries < 8; tries++) {
                const raw = await tx.kvGet(key);
                if (!raw) return undefined;
                const was = JSON.parse(raw) as ChronicleRecord;
                if (was.ended) return undefined;
                const at = d.iso();
                const marked: ChronicleRecord = { ...was, ended: "complete", ...(was.spec.then ? { next: { stage: "due" as const, since: at } } : {}) };
                const next = { ...marked, ...(await choiceDueIn(tx, ev.oid!, marked, at)) } as ChronicleRecord;
                if (!(await tx.kvSwap(key, raw, JSON.stringify(next)))) continue;
                // Each reward is owed on its own (earned.ts), with its own promise, by where it comes from: one the
                // game gives nothing for now (a full inventory, a logout) is paid at the next login or when asked, and
                // one paid is never paid again because a sibling was not. The promise of a reward with a choice is kept
                // apart: it is let go when the player picks (reward-choice.ts).
                const promisedAll = (await tx.gifts({ ref: key, states: ["promised"], limit: 20 })).reverse().filter((g) => g.n !== was.choice?.promise);
                const promised = promisedAll.filter((g) => !(g.kind === "xp" && g.name === GAME_QUEST_XP));
                const owed = await oweIn(
                  tx,
                  was.spec.rewards.map((r, i) => {
                    // its own promise: the first still unclaimed one of the same kind and name, written in the same order
                    const found = promised.findIndex((g) => g.kind === r.kind && (g.name ?? "") === (r.name ?? ""));
                    const promise = found >= 0 ? promised.splice(found, 1)[0] : undefined;
                    const from: GiftFrom = { source: "quest", ...(was.story ? { story: was.story } : {}), ...(charged ? { arc: charged } : {}), ref: key, text: title, ...(promise ? { promise: promise.n } : {}), ...(was.asker ? { giver: was.asker } : {}) };
                    return { origin: `chronicle:${ev.oid}:${i}`, player: was.player, reward: r, text: rewardText(r), from, ...(promise ? { reserved: promise.value } : {}) };
                  }),
                  at,
                );
                // the game paid its own experience for it (#543): that promise is kept
                for (const g of promisedAll) if (g.kind === "xp" && g.name === GAME_QUEST_XP) await tx.settleGift(g.n, "given", at);
                // A quest written for an arc: finishing it is taking part in the phase the arc is in now.
                if (was.arc) {
                  const run = await tx.getArcRun(was.arc);
                  if (run?.state === "running") await tx.addParticipation({ ts: at, player: was.player, arc: was.arc, phase: run.phase, what: "quest", amount: 0, text: `completed "${title}"` });
                }
                // the quest after it, found by the clock if this process stops before it is written
                if (was.spec.then) await tx.kvSet(CHAIN_ROW(ev.oid!), was.player.toLowerCase());
                return { owed };
              }
              throw new Error(`the record of chronicle ${ev.oid} kept changing while its completion was written`);
            });
            if (!done) continue;
            // What a quest pays was decided when it was written: a reward above the table or over a budget waited for a person then.
            const paidNow = done.owed.length ? await earned.pay(record.player, { origins: done.owed.map((o) => o.origin), log: false }, signal) : [];
            const paid = done.owed.map((o) => `${o.text} ${paidWords(paidNow.find((x) => x.earned.origin === o.origin)?.delivery ?? { status: "uncertain", text: "being paid" })}`);
            // a reward with a choice: the window, once the fixed rewards are paid
            const chose = record.spec.choose?.length ? await choices.due(ev.oid, signal) : "";
            // the quest that follows is written as the service's own work: what was reserved for it when this one was
            // approved is what its promises take the place of (chronicle's `reserved`), and a rise above it is budgeted
            const next = record.spec.then ? await startNext(ev.oid, signal) : "";
            await logToStory(record.story, "chronicle", `"${title}" complete${paid.length ? `; rewards: ${paid.join(", ")}` : ""}${chose}${next}`);
          } catch (e) {
            console.error(`[swg-gamemaster] a chronicle event was not handled: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
        // After the rewards are paid: stories the server runs move on (the next step, the next quest, the end).
        await runner.onEvents(events);
        // A story's window, or a reward's, answered or closed: a reward's window it held back opens now (one of ours at a time)
        const answeredBy = new Set(events.filter((e) => e.type === "answer" && e.player).map((e) => (e.player as string).toLowerCase()));
        for (const player of answeredBy) await choices.reopen(player, "freed", signal);
      } finally {
        for (const who of logins) await choices.loginEnd(who, signal);
      }
    },

    /** ask: a question to a player in a window, and its answer (verbs.ts). */
    ask: (p: Record<string, unknown>, signal?: AbortSignal): Promise<string> => verbs.ask(p, signal),
    /** What the game's bridge is (hello): for status, the Now page, and every path that needs a verb. */
    bridgeInfo: verbs.bridgeInfo,
    bridgeStatus: verbs.bridgeStatus,
    /**
     * The bridge for the Now page and the overview. Its lease is the one the service last confirmed with the game (each
     * renewal's answer, with when it came: lease.ts `leaseConfirmed`), never the start-up hello's, which is not asked again.
     */
    bridgeView: async (signal?: AbortSignal) => {
      const view = await verbs.bridgeView(signal);
      if (!view) return view;
      const confirmed = d.lease ? leaseConfirmed(await d.lease.view().catch(() => ({ on: false, processes: [] }))) : undefined;
      return { ...view, ...(confirmed ?? {}) };
    },
    /** The clock's part: questions nobody answered, and the login message of a running arc. */
    sweepAsks: verbs.sweepAsks,
    /** The clock's part of a reward with a choice: one not made in time lapses (reward-choice.ts). */
    sweepChoices: () => choices.sweep(),
    /**
     * The clock's part of what characters are owed (earned.ts, #392): late results read, old ones lapsed, the quest after
     * one started, and what a character in the world is owed paid (a stop before its payment), with a reward's window
     * never shown offered.
     */
    sweepEarned: async () => (await earned.sweep()) + (await sweepChains()) + (await payOnline()),
    syncLogin: verbs.syncLogin,
    /** The login message for the News page, and its switch. */
    loginView: verbs.loginView,
    setLoginArc: verbs.setLoginArc,
    /** The switch "Characters that offer stories" (#500): off until a person turns it on, on the World page. */
    offersOn: offers.on,
    /** Set it, and place again the characters that only offer, so that they listen while it is on and only then. */
    async setOffers(value: boolean): Promise<void> {
      await offers.set(value);
      await api.syncWorld();
    },
    loginMessage: verbs.loginMessage,

    /** Which zones are up now, and which a person switched off. `fresh` asks the game again. */
    zones: (fresh = false, signal?: AbortSignal): Promise<ZoneView> => zones.look(fresh, signal),
    /** The same as lines for an agent (status, situation). */
    zoneLines: async (signal?: AbortSignal): Promise<string[]> => zoneLines(await zones.look(false, signal), CHRONICLE_PLANETS),
    /** A person switched a zone off or on: what that changes is done now, not at the next minute. */
    async zonesChanged(): Promise<void> {
      await zones.look(true);
      void api.syncWorld();
      void api.syncNews();
      void runner.onZones([{ kind: "game_up" }]);
    },
    /** The stories the server is running, for the pages. */
    storyRuns: () => runner.runs(),
    /** The roles' decision for a call the service makes by itself about one character: the countdown bar (#396). */
    onServiceCheck: (check: typeof serviceCheck, off?: typeof serviceOff) => {
      serviceCheck = check;
      serviceOff = off;
    },

    /** The graceful stop's part: every countdown bar the service opened is closed, by the deadline (#396). Never throws. */
    closeBars: (signal?: AbortSignal, deadline?: number): Promise<string[]> => phaseBar.stop(signal, deadline),

    /** The countdown bars the service has open now, by player (#396). */
    barsOpen: () => phaseBar.open(),

    onStoryStartApproval: (park: Approvals["park"], refresh: typeof refreshStoryCaller) => {
      parkStoryStart = park;
      refreshStoryCaller = refresh;
    },

    /** The rehearsals that are not over, with their own logs (#334). */
    rehearsals: () => runner.rehearsals(),
    /** The rehearsals that ended, newest first, with their own logs (#379). */
    endedRehearsals: () => runner.endedRehearsals(),

    /**
     * The line a turn of a mode that steers rehearsals (the Game master, the developer) is given when the player who asked
     * has one running (#357), so that "again" and "over here" are read as the rehearsal. Undefined: none, or another mode.
     */
    async rehearsalAside(player: string, mode: string): Promise<string | undefined> {
      if (mode !== "gamemaster" && mode !== "developer") return undefined;
      const who = player.toLowerCase();
      const run = (await runner.rehearsals()).find((r) => r.player === who);
      if (!run?.rehearsal) return undefined;
      const quest = run.plan.quests[run.quest] as PlanQuest | undefined;
      const at = quest ? stepOfTask(quest, Math.max(1, run.task)) : undefined;
      const title = (await (await stories()).getContent(run.content))?.title ?? quest?.title ?? "a draft";
      const where = run.rehearsal.mode === "step" ? `step ${(at?.index ?? 0) + 1} of quest ${run.quest + 1} alone${at ? ` (${at.step.kind}: ${at.step.title})` : ""}` : "the whole story, its quest in their journal";
      const moves = run.rehearsal.mode === "step" ? "again, next, back or end" : "again, next or end";
      return `${who} has a rehearsal of the draft story "${title}" running for them now: ${where}. When they say "again", "once more", "here", "over here" or "where I stand", they mean this rehearsal: story action=rehearsal player=${who} move=again sets the step up again where they stand now. "next", "back" and "stop" or "end" are the other moves (${moves}).`;
    },

    /** A rehearsal's own log, newest last. */
    rehearsalLog: (story: string) => runner.rehearsalLog(story),

    /** The clock: a rehearsal past its time is ended. Never throws. */
    rehearsalTick: () => runner.tick(),
    storyRun: (story: string) => runner.run(story),
    /** Does the game have each of these names? One verdict for each, in order, from the tables every tool's names are checked against. Never throws. */
    checkNames: (refs: readonly NameRef[], signal?: AbortSignal) => Promise.all(refs.map((ref) => names.check(ref.kind, ref.name, signal))),
    /** What is wrong with a story's plan against the game as it is now. */
    checkStory: (plan: Plan) => verifyPlan(plan),
    /** The same, each problem with the parts of the story it is about (#590). */
    checkStoryAt: (plan: Plan) => verifyPlanAt(plan),
    /** What is wrong with the places of an arc's world changes; none when the game cannot be asked. */
    /** What is wrong with a theme's time as the game is now: a war region its table does not have (#499). */
    checkTheme: (theme: Pick<Content, "kind" | "data" | "starts" | "ends">): Promise<string[]> => themeUntilProblems(theme),
    checkArc: async (phases: ReadonlyArray<{ title: string; world?: WorldSpec[]; rewards?: readonly unknown[]; until?: ArcPhase["until"] }>) => [...(await verifyWorld(phases)), ...(await untilProblems(phases))],
    /** What one roll of each of these reviewed loot tables is worth at most (#392); rejects with the reason when one cannot be checked. */
    lootWorth: (tables: readonly string[], signal?: AbortSignal) => lootWorth(tables, signal),
    /** The same, each problem with its phases (#590). */
    checkArcAt: async (phases: ReadonlyArray<{ title: string; world?: WorldSpec[]; rewards?: readonly unknown[]; until?: ArcPhase["until"] }>) => [...(await verifyWorldAt(phases)), ...(await untilProblemsAt(phases))],
    /** The game's names by kind, for the forms' selects and for a check of one name that saves nothing (#432). */
    lookup,
    /** Whether a player can stand at a point, as the planet's game server says now. Never throws. */
    async checkPlace(planet: string, x: number, z: number, signal?: AbortSignal): Promise<PlaceVerdict> {
      const [verdict] = await checkPlaces(planet, [{ x: Math.round(x), z: Math.round(z) }], signal);
      return verdict ?? unchecked(x, z, "the game did not answer for this point");
    },
    /**
     * Good points beside an online character, for an agent (catalog kind=place query="beside <name>"):
     * points a few metres around where the character stands, each checked like any other, and each
     * one the character can see from where it stands, so none is inside a wall or behind one.
     */
    async besideLines(name: string, signal?: AbortSignal): Promise<string> {
      const player = playerArg(name);
      const who = await d.bridge("whois", { player }, signal);
      const oid = /\boid=(\d+)/.exec(who.text)?.[1];
      if (!who.ok || !oid || /\bonline=0\b/.test(who.text)) return `[place] beside ${player}: ${player} is not online, so where they stand is not known. A point beside a character is found while they are in the world.`;
      const asked = await d.bridge("inspect", { player }, signal);
      const ev = asked.ok ? await d.waitResult(asked.id, s.resultWaitMs, signal) : undefined;
      const detail = ev?.detail ?? "";
      const field = (k: string) => new RegExp(`(?:^|\\s)${k}=(\\S+)`).exec(detail)?.[1];
      const scene = field("scene");
      const x = Number(field("x"));
      const z = Number(field("z"));
      if (!scene || !Number.isFinite(x) || !Number.isFinite(z)) return `[place] beside ${player}: the game did not say where ${player} stands.`;
      if (["true", "1"].includes(field("indoors") ?? "")) return `[place] beside ${player}: ${player} is inside a building. Points are checked in the open world: ask again when they stand outside.`;
      const around = BESIDE_RINGS.flatMap((r) => COMPASS_STEPS.map(([dx, dz]) => ({ x: Math.round(x + dx * r), z: Math.round(z + dz * r) })));
      const verdicts = await checkPlaces(scene, around, signal, oid);
      const good = verdicts.filter((v) => v.state === "ok");
      const head = `[place] beside ${player} on ${scene}, who stands at ${Math.round(x)}, ${Math.round(z)}`;
      if (verdicts.every((v) => v.state === "unchecked")) return `${head}: not checked: ${verdicts[0]?.state === "unchecked" ? verdicts[0].why : "the game did not answer"}`;
      if (!good.length) return `${head}: no good point within ${BESIDE_RINGS.at(-1)} m. Ask again when they stand in the open.`;
      // what the line of sight did not prove (bridge 6): an answer it shared with another point, or a point within a building's bounds
      const unproved = (v: PlaceVerdict) => (v.state !== "ok" ? "" : v.notChecked?.length ? "; whether it is in their sight was not checked" : v.cautions?.length ? "; within a building's bounds, where the game's sight is not counted: look in game" : "");
      const marked = good.some((v) => unproved(v));
      return [
        `${head}: good points, nearest first, each in their sight${marked ? " unless it says otherwise" : ""} (use one as x and z):`,
        ...good.map((v) => `  ${scene} ${v.x} ${v.z}  (${Math.round(Math.hypot(v.x - x, v.z - z))} m ${direction(v.x - x, v.z - z)}${unproved(v)})`),
      ].join("\n");
    },

    /** The lore's approved places that match a search, good spots first (catalog kind=place). Never throws. */
    async canonPlaces(query: string): Promise<string[]> {
      try {
        return canonPlaceLines(await (await stories()).listContent({ kind: "place", states: ["approved"] }), query);
      } catch {
        return [];
      }
    },

    /** The same as lines for an agent (catalog kind=place with a point as the query). */
    async placeLines(planet: string, x: number, z: number, signal?: AbortSignal): Promise<string> {
      const verdict = await api.checkPlace(planet, x, z, signal);
      return `[place] ${planet} ${verdict.x}, ${verdict.z}: ${placeSentence(verdict)}`;
    },

    /** effect (#542): one of the game's immediate storyteller effects at a player or a place, or the list of them. */
    effect: (p: Record<string, unknown>, signal?: AbortSignal): Promise<string> => tens.effect(p, signal),

    /** handback (#540): what the bridge left, server-wide or on one character. Read only. */
    handback: async (p: Record<string, unknown>, signal?: AbortSignal): Promise<string> => (await tens.handback(p, signal)).text,

    /** handback for the Setup page (#540): what was read, typed. */
    handbackView: (p: Record<string, unknown>, signal?: AbortSignal) => tens.handback(p, signal),
    /** The operator's handback acts for the Setup page (#566): clean or resume handback mode, or clean one character. Never an agent's tool. */
    handbackAct: async (p: Record<string, unknown>, signal?: AbortSignal) => {
      try {
        return await tens.handbackAct(p, signal);
      } finally {
        verbs.forgetHello(); // hello says handbackMode: the overview asks again
      }
    },
    /** The last clean of each character since this service started (#566), for the Setup page. */
    handbackCleans: () => tens.cleans(),
    /** Each game server's handback mode: its jobs counted against what it queued, and what is unaccounted for (#566). */
    handbackSweeps: () => tens.sweeps(),

    /** The lease of the bridge on each game server process (#539), and what the last switch-off gave back: the Setup page and the overview. */
    leaseView: async (): Promise<LeaseView | undefined> => {
      const view = await d.lease?.view();
      if (!view) return undefined;
      const back = await lastGiveBack();
      return back ? { ...view, giveBack: back } : view;
    },

    /**
     * The game master switched on or off in the game (#539), by a person on the Setup page. Off: the latch, so no renewal
     * starts, then the lease given up on every game server process (the game observes no player and removes what the
     * bridge placed within 30 s), and the weather and the login message this service set given back. On:
     * the lease taken again, and what was given back set again. Answers the lease as it is after, with what was and was
     * not given back.
     */
    async setLease(on: boolean, why: string | undefined, by: string, signal?: AbortSignal): Promise<LeaseView | undefined> {
      if (!on && !why?.trim()) throw new Refusal("why: say why the game master is switched off in the game");
      if (on) {
        await (await stories()).setSetting(LEASE_OFF_KEY, undefined, by, d.iso());
        await d.lease?.switchOn(signal);
        void api.syncWorld();
        void verbs.syncLogin();
      } else await switchOffInGame(why ?? "", by, signal);
      return api.leaseView();
    },

    /**
     * A graceful stop of the service (stop.ts), within its one deadline: the weather and the login message
     * this service set given back, as the off contract says. One line for each, and for what could not be.
     */
    async giveBackAtStop(signal: AbortSignal, deadline: number): Promise<string[]> {
      const back = await giveBack(signal, deadline);
      return giveBackLines(back);
    },

    /** The notice steps the game is not confirmed to watch, set again now: a game server holds the lease again (lease.ts). */
    retryNotices: () => runner.retryNotices(NOTICE_RETRY_SOON_MS),

    /**
     * eval: compile and run a Java method body on the live server. Modes and
     * guards as eval: change needs an undo body; dangerous and destructive
     * wait for a person's approval and take a backup first; so does a change to a
     * protected character. Every eval is journalled.
     */
    async eval(p: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
      const code = typeof p.code === "string" ? p.code : "";
      if (!code.trim()) throw new Refusal('code is required: the body of a Java method run(obj_id self, dictionary args) that returns a String, e.g. return "hello";');
      if (Buffer.byteLength(code, "utf8") > EVAL_CODE_MAX) throw new Refusal(`code is longer than ${EVAL_CODE_MAX} bytes`);
      const mode = parseEvalMode(p.mode);
      const undo = typeof p.undo === "string" && p.undo.trim() ? p.undo : undefined;
      if (undo && Buffer.byteLength(undo, "utf8") > EVAL_CODE_MAX) throw new Refusal(`undo is longer than ${EVAL_CODE_MAX} bytes`);
      if (mode === "read" && undo) throw new Refusal("mode=read takes no undo: a read changes nothing. For a change use mode=change.");
      if (mode === "change" && !undo) {
        throw new Refusal(
          'mode=change needs `undo`: another method body that reverses this change (undo runs it the same way). For a lookup use mode=read; for a change that cannot be reversed use undo `return "cannot undo: <why>";`.',
        );
      }
      const player = p.player === undefined || p.player === null || p.player === "" ? undefined : playerArg(p.player);
      checkEvalCode(code, mode, "code");
      if (undo) checkEvalCode(undo, mode, "undo");
      const args = evalArgs(p.args);
      const summary = typeof p.summary === "string" && p.summary.trim() ? p.summary.trim().slice(0, 200) : firstLine(code);
      // What could not be put back, and any change to a protected character, waits for a person who reads the code.
      if (mode === "dangerous" || mode === "destructive") needsPerson(`a ${mode} eval runs code in the game server that ${mode === "dangerous" ? "can reach the process, files, the network or the script loader" : "deletes objects"}: ${summary}`);
      if (mode !== "read" && player) guardProtected(player, `an eval that changes the game, run on ${player}`);
      const named = namedProtected(`${code}\n${undo ?? ""}`, s.protectedCharacters);
      if (mode !== "read" && named.length) needsPerson(`the code of this eval names the protected character(s) ${named.join(", ")}`);
      let backupNote = "";
      if (mode === "dangerous" || mode === "destructive") {
        const b = await d.backup(`pre-eval-${mode}`, signal);
        if (!b.ok) throw new Refusal(`refused: the backup before a ${mode} eval did not complete, so nothing ran:\n${b.text}`, 4);
        backupNote = `backup first: ${b.text.split("\n")[0]}\n`;
      }
      const r = await runEval(code, { mode, player, args }, signal);
      const undoable = mode !== "read" && !!undo && r.compiled && r.ok !== false;
      record({
        t: d.iso(),
        id: r.id,
        tool: "eval",
        ...(player ? { player } : {}),
        detail: r.compiled ? summary : `${summary} (did not compile)`,
        ...(r.ok === undefined ? {} : { ok: r.ok }),
        undoable,
        mode,
        code,
        ...(undo ? { undoCode: undo } : {}),
        ...(Object.keys(args).length ? { args } : {}),
      });
      const where = player ? `on ${player}` : "console context";
      const tail = undoable ? `journalled; undo with undo id=${r.id}` : `journalled${undo ? " (failed, nothing to undo)" : " (no undo)"}`;
      return `${backupNote}${evalHead(r, `eval (${mode}, ${where})`)}\n${clipResult(r.text)}\n${tail}`;
    },
  };
  // Every function that names game data asks the game's tables first (names.ts).
  guardNames(api, names);
  if (!s.journalFile) return api;
  // Entries change after they are recorded (a result arrives, an undo marks them): save after every call.
  const calls = api as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const key of Object.keys(calls)) {
    const fn = calls[key];
    if (typeof fn !== "function" || key === "journalEntries") continue;
    calls[key] = (...a: unknown[]) => {
      const r = fn(...a);
      return r instanceof Promise ? r.finally(save) : r;
    };
  }
  return api;
}

/** The journal file's entries; a missing or unreadable file is an empty journal, a torn line is skipped. */
export function loadJournal(file: string | undefined): JournalEntry[] {
  if (!file) return [];
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return [];
  }
  const out: JournalEntry[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const e = JSON.parse(line) as JournalEntry;
      if (e && typeof e.id === "string" && typeof e.t === "string" && typeof e.tool === "string") out.push(e);
    } catch {
      // torn line
    }
  }
  return out.slice(-JOURNAL_MAX);
}

export type Gm = ReturnType<typeof createGm>;
