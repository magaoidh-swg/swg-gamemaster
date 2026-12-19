// story on the store (on disk and in memory), and the notes scene and
// chronicle leave in a story. The store itself: packages/core/store.test.ts.
import { rulesetFrom } from "../../packages/core/ruleset.ts";
import { LOOT_ROOT } from "./loot.js";
import { CUSTOM_BASE } from "../../packages/core/ruleset.fixture.ts";
import { mkdtempSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDockerClient } from "../../packages/docker-engine/docker.ts";
import { logFrames, startFakeDocker, type ExecReply, type FakeContainer } from "../../packages/docker-engine/fake-docker.ts";
import { asCaller, asPerson, asService } from "../../packages/core/approvals.ts";
import { creditValue, givenTotals, rewardTable } from "../../packages/core/budget.ts";
import { openStore, sharedStore, type Store } from "../../packages/core/store.ts";
import { UNSETTLED_GRANT_PREFIX } from "../../packages/core/gifts.ts";
import { setNewsModel } from "../../packages/core/news.ts";
import { checkContent } from "../../packages/core/content.ts";
import { runTool, type McpOptions } from "../../packages/core/mcp.ts";
import { changesSomething, withApprovals } from "./approvals.ts";
import { callLog } from "../../packages/core/calllog.ts";
import { saveMode, modesView, policyFrom, roleContext } from "./modes.ts";
import { gives, MODES, OPERATOR_BLOCKED as OPERATOR_BLOCKED_TOOLS, refusal, roleNamed, roleOptions } from "./roles.ts";
import { checkPlan } from "../../packages/core/plan.ts";
import { holds as holdsTool } from "../../packages/core/roles.ts";
import { createServer } from "./server.ts";
import { CITY_RANK_TABLE, MASTER_ITEM_TABLE, NO_TRADE_TABLES, REGION_TABLE } from "./fit.ts";
import { parseWorldRead, readAnswer, readLine } from "./world-read.ts";
import { createTools, resolveSettings } from "./tools.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createAgents, externalAgents } from "../../packages/core/agents.ts";
import { tellRules } from "../../packages/core/route.ts";
import { rulesetNow } from "../../packages/core/ruleset-now.ts";
import { MCP_PATH, serveHttp } from "../../packages/core/mcp.ts";
import { HONEST_LINE, limitsOf, PROMPT_HEADING, SERVICE_HEADING, TURN_HEADING } from "../../packages/core/turns.ts";
import { onlyLooks } from "./changes.ts";
import { NEWS_CLEAR_WAIT_MS, NEWS_RESEND_MS, NEWS_TTL_S } from "./gm.ts";
import { gracefulStop, STOP_GRACE_MS } from "./stop.ts";
import { UNASKED } from "./held.ts";
import { createTellIntake } from "./tells.ts";
import { answer as resourceAnswer, GAME_TIME, LOWPET, madeUpGame, VENDU } from "../../packages/core/resources.fixture.ts";
import { createTurnDesk, runnerRoutes, type ClaimedTurn } from "../../packages/core/desk.ts";
import { createWakeIntake, storeLookups, wakesOf } from "./wake.ts";
import { parseEventLine, RELIC_FIND, type AgentEvent } from "./bridge.ts";
import { REHEARSAL_TARGET, REHEARSALS_ENDED_MAX } from "./storyrun.ts";
import { isSlot, liveKey, liveText, promptHash } from "../../packages/core/prompts.ts";
import { LESSONS_HEADING, lessonsFor } from "../../packages/core/lessons.ts";
import { INSIDE_MODES, WORDS_ROLES } from "./roles.ts";
import { bars as roadmapBars } from "../../packages/core/roadmap.ts";
import { roadmapArcs } from "../../packages/core/roadmap-read.ts";
import { answerQuestRead, fakeQuestFiles, QUEST_XP } from "./quest-items.fixture.js";
import { chronicleRelics, chronicleXp, RELIC_TABLE } from "./quest-xp.js";
import { QUEST_LIST_DIR, QUEST_TASK_DIR, QUEST_XP_TABLE } from "./quest-items.js";

// The made-up game's tier-1 rows for the comm, go and hunt relics, with its 1x rate.
const COMM_QUEST_XP = 1664;
const COMM_QUEST_VALUE = 167;
const GO_QUEST_VALUE = 257;
const HUNT_QUEST_XP = 4641;
const BOOSTED_HUNT_VALUE = 9283;
import { createReviewDesk, setReviewServer } from "../../packages/core/review.ts";
import { LOG_READ_BYTES } from "../../packages/core/game-log.ts";
import { answerGameLogs } from "./scenarios/game.ts";
import { createWeb } from "../../packages/web/api.ts";
import { arcTool, arcTools } from "../../apps/web/src/lib/arc-tools.ts";
import { setStory, setStoryTool } from "../../apps/web/src/lib/story-tools.ts";
import type { FieldSpec } from "../../apps/web/src/lib/schema.ts";
import { asked as formAsked, EMPTY_DRAFT, entryOf, refusedStep, started as formStarted, typed as formTyped, written as formWritten, type LoreDraft } from "../../apps/web/src/lib/form-state.ts";
import { dataOf } from "../../apps/web/src/lib/form-changes.ts";
import { formProblems, stillNeeded, strayDetails } from "../../apps/web/src/lib/lore-form.ts";
import { notSuggestedAnswer, suggestedAnswer, suggestField, suggestFieldTool, suggestionGone, suggestionShown, suggestionUsed, type Suggestion, type Suggestions } from "../../apps/web/src/lib/suggest.ts";
import { applied, didAnswer, refusedAnswer, refusedLine, setAnswer, setFields, setFieldsTool, setLine, standIn, type FormCheck } from "../../apps/web/src/lib/form-tools.ts";
import { CURRENT as LOG_CURRENT, GOD_MINUTE as LOG_GOD_MINUTE, GOD_MODE as LOG_GOD_MODE, ROTATED as LOG_ROTATED, SECRETS as LOG_SECRETS } from "../../packages/core/game-log.fixture.ts";
import { planStepsAt } from "../../packages/core/located.ts";

const NOW = Date.parse("2026-12-16T12:00:00Z");
let tick = NOW;

const closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()?.();
});

/** What the made-up game's bridge says it has when it is asked hello: the verbs of bridge 1. */
const BRIDGE_ONE = ["act", "actor", "ask", "badge", "broadcast", "chronicle", "collection", "destroy", "eval", "faction", "grant", "hello", "inspect", "inventory", "lots", "map", "motd", "narrate", "news", "objvar", "ping", "prop", "qatool", "quest", "resource", "scene", "situation", "spawn", "tell", "wake", "waypoint", "whois", "world"];

/** The names the made-up game's tables do not have; everything else exists. */
const UNKNOWN = ["no_such_creature", "crime_lord", "item_made_up", "no_such_lair"];

/**
 * The made-up game's object templates that work, as their .tpf files say (the same lines as the game's own): a bank
 * terminal, the character builder, a mission terminal, and a statue with a script nobody here has read.
 * Their shared templates give the type.
 */
const WORKING_TPF: Record<string, string> = {
  "object/tangible/terminal/terminal_bank": '@base object/tangible/terminal/base/base_terminal.iff\n@class tangible_object_template 0\n@class object_template 2\nsharedTemplate = "object/tangible/terminal/shared_terminal_bank.iff"\nscripts = +["terminal.bank","planet_map.map_loc"]\n',
  "object/tangible/terminal/terminal_character_builder": '@base object/tangible/terminal/base/base_terminal.iff\n@class tangible_object_template 0\n@class object_template 2\nscripts = +["terminal.terminal_character_builder"]\n',
  "object/tangible/terminal/terminal_mission": '@base object/tangible/terminal/base/base_terminal.iff\n@class tangible_object_template 0\n@class object_template 2\nscripts = +["systems.missions.base.mission_terminal","planet_map.map_loc"]\n',
  "object/tangible/terminal/base/base_terminal": '@base object/tangible/base/tangible_base.iff\n@class tangible_object_template 0\n@class object_template 2\nsharedTemplate = "object/tangible/terminal/base/shared_base_terminal.iff"\nscripts = [ ]\n',
  "object/tangible/made_up/humming_statue": '@class tangible_object_template 0\n// a script the service has never read\nscripts = ["made_up.hum"]\n',
  "object/tangible/terminal/shared_terminal_bank": "@base object/tangible/terminal/base/shared_base_terminal.iff\n@class tangible_object_template 0\ngameObjectType = GOT_terminal_bank\n",
  "object/tangible/terminal/base/shared_base_terminal": "@class tangible_object_template 0\ngameObjectType = GOT_terminal_misc\n",
  // the default prop, as the game's files have it: a container whose scripts do nothing a player can take from
  "object/tangible/container/loot/loot_crate": '@base object/tangible/container/base/base_container.iff\n@class tangible_object_template 0\nsharedTemplate = "object/tangible/container/loot/shared_loot_crate.iff"\nscripts =+ [ "item.container.loot_crate_opened" ]\n',
  "object/tangible/container/loot/shared_loot_crate": "@class tangible_object_template 0\ngameObjectType = GOT_misc_container\n",
  "object/tangible/container/base/base_container": '@base object/tangible/base/tangible_base.iff\n@class tangible_object_template 0\nscripts = ["item.container.base.base_container"]\n',
};

/**
 * The end of an answer that placed creatures (gm_bridge_lib.payoutWords): " loot=<none|stock> xp=<none|stock>", and with
 * loot=stock " stock=" and each creature's own loot as the game read it (gm_bridge_lib.stockLoot), or none. A lair's
 * creatures come later: its answer has no stock (`stock` undefined).
 */
function paidTail(params: Record<string, string | undefined>, oids: readonly string[] | undefined): string {
  const loot = params.loot === "stock" ? "stock" : "none";
  const words = ` loot=${loot} xp=${params.xp === "none" ? "none" : "stock"}`;
  if (loot === "none" || oids === undefined) return words;
  return `${words} stock=${oids.length ? oids.map((o) => `${o}(table=creature_loot items=2 level=${params.level ?? 34} cash=10-50)`).join(",") : "none"}`;
}

/**
 * The scripts the made-up game finds on what it makes of a template (gm_bridge_lib.ownScripts): GM bridge 10 refuses a
 * world object or a prop that has any unless the call says scripts=keep, after they ran (#566).
 */
const SCRIPTED_TPF: Record<string, string> = {
  "object/tangible/container/loot/loot_crate": "item.container.loot_crate_opened+item.container.base.base_container",
  "object/tangible/terminal/terminal_bank": "terminal.bank+planet_map.map_loc",
  "object/tangible/terminal/terminal_character_builder": "terminal.terminal_character_builder",
  "object/tangible/terminal/terminal_mission": "systems.missions.base.mission_terminal+planet_map.map_loc",
  "object/tangible/made_up/humming_statue": "made_up.hum",
};

const BANK_TEMPLATE = "object/tangible/terminal/terminal_bank.iff";
const STIM_TEMPLATE = "object/tangible/medicine/instant_stimpack/stimpack_generic_a.iff";
const HOUSE_TEMPLATE = "player/player_house_tatooine_small_style_01";
const ITEM_TEMPLATES: Record<string, string> = {
  item_consumable_drop_agi_lvl70_01_02: "object/tangible/npe/npe_generic_uniform_box.iff",
  weapon_rifle_drop_lvl70_02_01: "object/tangible/npe/npe_generic_uniform_box.iff",
  item_stimpack_a_02_01: STIM_TEMPLATE,
  item_stimpack_a: STIM_TEMPLATE,
  item_medpack: STIM_TEMPLATE,
  item_quest_datapad: "object/tangible/npe/npe_generic_uniform_box.iff",
  item_x: "object/tangible/npe/npe_generic_uniform_box.iff",
  item_fixture_terminal: BANK_TEMPLATE,
  item_fixture_unread: "object/tangible/quest/unread_item.iff",
  item_heroic_token_axkva_01_01: "object/tangible/npe/npe_generic_uniform_box.iff",
  item_event_halloween_coin: "object/tangible/npe/npe_generic_uniform_box.iff",
  item_reward_medal_01: "object/tangible/npe/npe_generic_uniform_box.iff",
  weapon_pistol_01_01: "object/weapon/ranged/rifle/rifle_e11.iff",
  weapon_rifle_02_01: "object/weapon/ranged/rifle/rifle_e11.iff",
};
const INERT_TPF = new Set([
  "object/tangible/component/armor/bone_fragment_woolamander_harrower",
  "object/intangible/vendor/generic_vendor_control_device",
  "object/static/structure/general/camp_fire",
  "object/static/structure/general/camp_tent_s01",
  "object/tangible/base/tangible_base",
  "object/tangible/camp/camp_spit",
  "object/tangible/crate",
  "object/tangible/npe/npe_generic_uniform_box",
  "object/tangible/quest/speeder_wiring",
  "object/weapon/ranged/rifle/rifle_e11",
  STIM_TEMPLATE.replace(/\.iff$/, ""),
]);

function regionFixture(planet: string): string {
  return [
    "regionName	geometry	minX_or_centerX	minZ_or_centerZ	maxX_or_radius	maxZ	buildable	municipal	spawnableType",
    "s	s	f	f	f	f	i	i	s",
    "@region_names:world_spawner	rectangle	-8192	-8192	8192	8192	1	0	world",
    ...(planet === "tatooine" ? ["@region_names:storytellerblocked_fixture	circle	2800	2800	30		0	0	"] : []),
  ].join("\r\n");
}

/**
 * Where no player can stand in the made-up game: what its checker says about the point, and the good point it
 * offers instead. Every other point is open ground.
 */
const BAD_PLACES: Record<string, [string, string?]> = {
  // against a wall that is an object, solid on every side: open ground 3 m west. Made up: on a live game the palace
  // wall of the review was not seen at all (packages/core/placecheck.test.ts has those replies)
  "naboo -4900 4100": ["h=12.0|w=0|d=?|r=0.2|c=511|n=2|b=naboo/palace_theed:40.5:60.0", "s|-4903.0|4100.0|h=12.0|w=0|d=?|r=0.2|c=14|n=0|b="],
  // the middle of a cantina: the nearest open ground is 27 m away
  "naboo -5200 4150": ["h=9.0|w=0|d=?|r=0.1|c=448|n=3|b=naboo/cantina_naboo:0.0:18.0", "s|-5219.0|4169.0|h=9.0|w=0|d=?|r=0.1|c=0|n=0|b="],
  // a lake, with nothing good in reach
  "tatooine 100 100": ["h=-3.0|w=1|d=1.4|r=0.6|c=0|n=0|b=", "s|none"],
};
/**
 * Points that read as open ground and are inside the world's own scenery: only a line of sight from a character who
 * stands in the open shows it (the made-up game's Kira stands at naboo -4890 4100 when a test says where she stands).
 */
/** The made-up game's resource types that the verb resource knows, with the richest point of each on a planet where it has ground. */
const GROUND: Record<string, Record<string, [number, number, number]>> = {
  Oxaxis: { naboo: [-4100, 3900, 0.874], tatooine: [1200, -800, 0.912] },
  Vendu: { naboo: [-3000, 2500, 0.64] },
};

const OUT_OF_SIGHT = new Set(["naboo -4886 4100", "naboo -4882 4100", "naboo -4887 4103", "naboo -4884 4106"]);
/** Points of the made-up game within a building's bounds, which bridge 6 answers "@" for when an anchor is given. */
const IN_BOUNDS = new Set(["naboo -4894 4100"]);
/**
 * What the made-up game's bridge 6 says of an anchor's line of sight to a point, as gm_bridge does: "@" within a
 * building's bounds; "~" when another point of the same x strip (x rounded toward zero to 5 m) was asked with the same
 * anchor in another call less than 3 s ago, or before it in this call; "" when the engine's answer is its own.
 */
function sightMark(asked: Map<string, { at: number; call: number; x: number; z: number }>, call: number, anchor: string, planet: string, x: number, z: number): string {
  for (const [k, v] of asked) if (tick - v.at > 3000) asked.delete(k);
  const key = `${anchor} ${planet} ${x - (x % 5)}`;
  const first = asked.get(key);
  if (!first) asked.set(key, { at: tick, call, x, z });
  const shared = !!first && (first.call !== call || first.x !== x || first.z !== z);
  return IN_BOUNDS.has(`${planet} ${x} ${z}`) ? "@" : shared ? "~" : "";
}

async function boot(storyFile?: string, online: string[] = ["kira"], fast = false, more: Record<string, unknown> = {}) {
  const engine = await startFakeDocker();
  closers.push(() => engine.close());
  const calls: Array<{ method: string; params: Record<string, string>; target?: string }> = [];
  // what the world verb has made, and what a test says has since gone
  // silent: its checker of places answers nothing that can be read; lost: how many times it has lost the checker's class
  // tablesDown: the game's tables cannot be read; lookups: how many times a name was looked up in them
  // made: every object the world verb placed; map: the places on the planets' maps, by object; motd: the game's login message;
  // waypoints: the datapad's, by id; quests: how many quests were started (each gets an id of its own when manyQuests is set)
  // zones: the zones that run, each with the number the game gave its process. A test takes one down by deleting it,
  // and brings it back with a new number: the game never gives the same number twice in one start
  const world = { next: 9000, pages: 700000, gcwPending: [] as string[], windows: new Map<string, Map<string, number[]>>(), cleaning: new Set<string>(), scriptsRan: [] as string[], gone: new Set<string>(), silent: false, noWindow: more.noWindow === true, mapLate: 0, late: new Map<string, number>(), lost: 0, tablesDown: false, lookups: 0, zones: { naboo: "10", tatooine: "13" } as Record<string, string>, made: new Set<string>(), map: new Map<string, { name: string; category: string }>(), motd: undefined as string | undefined, waypoints: new Map<string, string>(), quests: 0, manyQuests: false, grantFails: false, abandonFails: false, inventory: new Map<string, string[]>(), grantMakes: undefined as number | undefined, spawnMakes: undefined as number | undefined, grantLost: false, lostResults: [] as string[], release: () => {}, given: new Map<string, Array<[string, string]>>(), holidays: { keys: { halloween: false, lifeday: true, loveday: false, empireday_ceremony: false } as Record<string, boolean>, running: [] as string[] }, weather: new Map<string, string>(), lairs: new Map<string, string>(), lairsDie: false, placeCalls: 0, sight: new Map<string, { at: number; call: number; x: number; z: number }>(), where: new Map<string, string>(), nearby: [] as string[], sides: new Map<string, string>(), journal: new Map<string, number>(), bar: new Map<string, string>(), barGone: false, barStuck: false, news: new Map<string, { title: string; text: string; until: number; stamp: string }>(), clock: 1000 , readAnswer: undefined as ((said: string) => string) | undefined, on: new Map<string, string>(), holdCloses: false, heldCloses: [] as string[], releaseCloses: () => {}, most: new Map<string, number>(), onEnumerate: undefined as (() => void) | undefined };
  // most: the most windows of ask each character had open at once; onEnumerate: what a test does when the process list is read
  // bridge 10 (leaseOpens=1, more.bridge10): the planet each character is on (world.on, tatooine unless a test says), whose
  // game server process opens their windows and refuses one without a live lease; holdCloses keeps the results of
  // ask action=close back (a close in flight, or one whose result comes after a later open's) until releaseCloses()
  // world.news: the edition each process of a planet holds (bridge 9: in the planet object's script variables, so a new
  // process starts with none), until world.clock (the game server's own clock, in seconds, which a test moves) passes its end
  // bar: the page id of each player's open countdown bar (bridge 9's gm_timer.pid); barGone: the game has dropped that page
  // (a logout); barStuck: it cannot be closed (the player's client is gone)
  // where a character stands, as the situation report says it: tatooine unless a test sets world.where ("" for a report with no planet line);
  // and who else is near, as the game lists them (world.nearby, nobody unless a test says so).
  // world.sides: a character's side as the game's factions library has it, for a test of who an entry is for (#496):
  // "Rebel", "Imperial", "on leave", "neutral", or "" for a game that cannot say. The report then has the bridge's
  // CHARACTER part (gm_bridge_player.java: "faction: Rebel (combatant)", "faction: on leave"), and inspect its
  // faction= (the game's "null" for a character who is neutral or on leave). Not set: as before, no such part.
  const characterOf = (player: string): string => {
    const side = world.sides.get(player);
    if (side === undefined) return "";
    // the part failed, as the bridge reports one that does: nothing of the character is said
    if (side === "") return "CHARACTER\n(character: could not be read: java.lang.NullPointerException)\n";
    const faction = side === "Rebel" || side === "Imperial" ? `faction: ${side} (combatant), war rank 2\n` : `faction: ${side}\n`;
    return `CHARACTER\nname: ${player}\nprofession: Smuggler (smuggler_1a), level ${levels[player] ?? 34}\nspecies: human, female\n${faction}group: alone\nnow: idle\n`;
  };
  const inspectFaction = (player: string): string => {
    const side = world.sides.get(player);
    return side === undefined ? " faction=neutral" : side === "" ? "" : ` faction=${side === "Rebel" || side === "Imperial" ? side : "null"}`;
  };
  const situationOf = (player: string): string => {
    const planet = world.where.has(player) ? world.where.get(player) : "tatooine";
    const near = world.nearby.length ? world.nearby.map((n) => `player: ${n}, smuggler 20, neutral, 9 m`).join("\n") : "players: none";
    return `WHERE\n${planet ? `planet: ${planet}\n` : ""}position: 3470 -4850, day\n${characterOf(player)}NEARBY (within 32 m)\n${near}`;
  };
  const planetOf = (pid: string | undefined) => Object.entries(world.zones).find(([, p]) => p === pid)?.[0] ?? "?";
  // bridge 10 (more.bridge10): each game server process's lease, until world.clock passes its end (a new process starts
  // with none); the interests each character keeps (at most 8, by key); the baseline the game reads of a quest's step
  // (quest=active task=active unless a test says), the collection slots' values; effects played and what handback finds
  // bridge 10's world action=read: where each object the world verb placed stands, as the game answers it (a test moves one, or strips its stamp)
  const placed = new Map<string, { scene: string; x: string; z: string; cell: string; template: string; change: string; lease: string }>();
  const ten = { leased: new Map<string, number>(), interests: new Map<string, Map<string, Record<string, string>>>(), baselines: new Map<string, string>(), slots: new Map<string, number>(), refuseRenew: false, motd: false, left: new Map<string, string>(), modes: new Set<string>(), cleans: [] as Array<{ pid: string; action: string; player?: string }>, cleanLost: false, stays: new Map<string, string>() };
  const leasedAt = (target: string | undefined) => (ten.leased.get(target === "any" || target === undefined ? (world.zones.tatooine ?? "13") : target) ?? 0) > world.clock;
  /** A character's level, when it is not 34. */
  const levels: Record<string, number> = {};
  let file = Buffer.alloc(0);
  let pendingLoot: { at: number; result: string } | undefined;
  // the close results world.holdCloses held back reach the events file, in the order they were sent
  world.releaseCloses = () => {
    file = Buffer.concat([file, ...world.heldCloses.splice(0).map((l) => Buffer.from(l))]);
  };
  /** Whether the game server process a character is on holds a live lease (bridge 10; always without more.bridge10). */
  const windowLeased = (player: string) => more.bridge10 !== true || leasedAt(world.zones[world.on.get(player) ?? "tatooine"] ?? "-");
  // the results world.grantLost held back reach the events file at last
  world.release = () => {
    file = Buffer.concat([file, ...world.lostResults.splice(0).map((l) => Buffer.from(l))]);
  };
  const cluster: FakeContainer = {
    status: "running",
    startedAt: "2026-12-16T06:00:00.000000000Z",
    restarts: 0,
    image: "swgnge-swg:test",
    logs: logFrames([{ ts: "2026-12-16T06:01:00.000000000Z", text: "Cluster swg is ready for players." }]),
    onExec(cmd): ExecReply | undefined {
      // who is online, from the chat server's log, when a test asks for it (more.chatOnline): everyone in \`online\`
      if (more.chatOnline === true && cmd[0] === "grep" && cmd.some((c) => c.includes("LOGINAVATAR"))) return { code: 0, stdout: online.map((n) => `2026-12-16 06:02:00,000 INFO LOGINAVATAR request received ${n}@SOE+SWG+swg\n`).join("") };
      if (more.chatOnline === true && cmd[0] === "sqlite3") return { code: 0, stdout: "" };
      if (cmd[0] === "sh" && cmd[2]?.includes("ServerConsole")) {
        if (cmd[5] === "game enumerate") world.onEnumerate?.();
        if (cmd[5] === "game enumerate") return { code: 0, stdout: `4, 280, 10.0.0.3, database\n${Object.entries(world.zones).map(([zone, pid]) => `${pid}, ${Number(pid) + 287}, 10.0.0.3, ${zone}\n`).join("")}` };
        const line = /^game (any|\d+) runScript gm\.gm_bridge (\w+) (.*)$/.exec(cmd[5] ?? "");
        const m = line ? [line[0], line[2], line[3]] : undefined;
        if (!m || !line) return { code: 0, stdout: "" };
        // a process that no longer runs answers nothing
        if (line[1] !== "any" && planetOf(line[1]) === "?") return { code: 0, stdout: "" };
        const params = Object.fromEntries(new URLSearchParams((m[2] ?? "").replace(/\+/g, "%2B")));
        calls.push({ method: m[1] ?? "", params, target: line[1] });
        if (m[1] === "ping") return { code: 0, stdout: `OK ${params.id} pong\n` };
        // The verbs of bridge 1. A game from before the bridge carried a version has no such console handler: it answers nothing.
        if (["hello", "ask", "map", "waypoint", "motd", "resource", "holiday"].includes(m[1] ?? "") && more.bridge0 === true) return { code: 0, stdout: "" };
        // hello: the bridge this service speaks (bridge 10, every verb), unless a test names an older one (more.helloBridge),
        // whose gameplay the service refuses before anything is sent. Lease enforcement is more.bridge10; without it the lease
        // is always held. eval is 0 for a game whose options say its scripts are a later bridge's, else 1 unless more.eval says
        if (m[1] === "hello") {
          const old = Number(more.helloBridge ?? 10);
          if (old < 10) return { code: 0, stdout: `OK ${params.id} protocol=2 bridge=${old} verbs=${[...BRIDGE_ONE, ...(old >= 3 ? ["place"] : [])].join(",")} eval=1 scene=tatooine${more.lootGrant ? " lootGrant=1" : ""}${more.chroniclePerform ? " chroniclePerform=1" : ""}\n` };
          const pid = line[1] === "any" ? (world.zones.tatooine ?? "13") : (line[1] ?? "");
          const left = more.bridge10 === true ? Math.max(0, (ten.leased.get(pid) ?? 0) - world.clock) : 900;
          const evalOn = more.eval ?? (["bridge10", "bridge9", "bridge8", "detaching", "placeSight", "placeVerb"].some((k) => more[k] === true) ? 0 : 1);
          return { code: 0, stdout: `OK ${params.id} protocol=2 bridge=10 verbs=${[...BRIDGE_ONE, "place", "weather", "lair", "holiday", "timer_close", "lease", "interest", "effect", "handback"].join(",")} eval=${evalOn} scene=tatooine scripted=refuse builder=${more.builder ?? 0} builderCredits=${more.builderCredits ?? 0} lease=${left > 0 ? 1 : 0} leaseLeft=${left} interestCap=8 reserved=gm:${more.reservedGm === false ? 0 : 1},support:1${more.lootGrant ? " lootGrant=1" : ""}${more.chroniclePerform ? " chroniclePerform=1" : ""}${more.finalTen === false ? "" : ` payout=loot:none,xp:stock handbackClean=1 handbackMode=${ten.modes.size ? 1 : 0}${more.askEnds === false ? "" : " askEnds=1 gcwPending=1 leaseOpens=1"}`}\n` };
        }
        if (m[1] === "weather") {
          // as the game answers it (issue #213): kept in the planet object's script variable, so a new process of the planet starts clear
          const here = planetOf(line[1]);
          if (params.action !== "get" && params.action !== "set") return { code: 0, stdout: `ERROR ${params.id} action: get or set\n` };
          if (params.scene !== here) return { code: 0, stdout: `ERROR ${params.id} this game server runs ${here}, not ${params.scene}\n` };
          const key = line[1];
          const now = world.weather.get(key);
          const was = `weather=${now ?? "clear"} by=${now ? "verb" : "start"}`;
          if (params.action === "get") return { code: 0, stdout: `OK ${params.id} scene=${here} ${was}\n` };
          if (!["clear", "mild", "heavy", "severe"].includes(params.weather ?? "")) return { code: 0, stdout: `ERROR ${params.id} weather: clear, mild, heavy or severe\n` };
          world.weather.set(key, params.weather ?? "clear");
          return { code: 0, stdout: `OK ${params.id} set scene=${here} weather=${params.weather} was=${now ?? "clear"} by=${now ? "verb" : "start"}\n` };
        }
        if (m[1] === "holiday") {
          // the game's holidays: the keys it was started with, and the universe-wide events that run (Tatooine's planet object holds them)
          const h = world.holidays;
          const facts = () => `running=${h.running.join(",")} keys=${Object.entries(h.keys).map(([k, on]) => `${k}:${on ? 1 : 0}`).join(",")}`;
          if (!["list", "start", "stop"].includes(params.action ?? "")) return { code: 0, stdout: `ERROR ${params.id} action: list, start or stop\n` };
          if (params.action === "list") return { code: 0, stdout: `OK ${params.id} ${facts()}\n` };
          const name = params.name ?? "";
          if (!(name in h.keys)) return { code: 0, stdout: `ERROR ${params.id} name: halloween, lifeday, loveday or empireday_ceremony\n` };
          if (params.action === "start") {
            if (!h.keys[name]) return { code: 0, stdout: `ERROR ${params.id} this game was not started with [GameServer] ${name}=true\n` };
            if (!h.running.includes(name)) h.running.push(name);
            return { code: 0, stdout: `OK ${params.id} started=${name} ${facts()}\n` };
          }
          h.running = h.running.filter((e) => e !== name);
          return { code: 0, stdout: `OK ${params.id} stopped=${name} ${facts()}\n` };
        }
        // bridge 10 (#539, #556, #558, #542, #540): the lease, interests, the game's own effects and what the bridge left, in
        // the words of gm_bridge.java and gm_bridge_player.java (swgsource-dsrc, docs/design/gm-bridge-protocol.md)
        {
          const result = (ok: boolean, detail: string) => {
            file = Buffer.concat([file, Buffer.from(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok, player: params.player, detail })}\n`)]);
            return { code: 0, stdout: `OK ${params.id} accepted\n` };
          };
          const pid = line[1] === "any" ? (world.zones.tatooine ?? "13") : (line[1] ?? "");
          if (m[1] === "lease") {
            if (params.action === "renew") {
              const ttl = Number(params.ttl ?? 900);
              if (!Number.isInteger(ttl) || ttl < 60 || ttl > 3600) return { code: 0, stdout: `ERROR ${params.id} ttl: 60 to 3600 seconds\n` };
              if (ten.refuseRenew) return { code: 0, stdout: `ERROR ${params.id} the lease cannot be renewed now\n` };
              // a game server in handback mode refuses a renewal (#566)
              if (ten.modes.has(pid)) return { code: 0, stdout: `ERROR ${params.id} handback: this game server is in handback mode (handback action=resume first)\n` };
              ten.leased.set(pid, world.clock + ttl);
            } else if (params.action === "off") ten.leased.delete(pid);
            else if (params.action !== "get") return { code: 0, stdout: `ERROR ${params.id} action: renew, off or get\n` };
            const left = Math.max(0, (ten.leased.get(pid) ?? 0) - world.clock);
            return { code: 0, stdout: `OK ${params.id} lease=${left > 0 ? 1 : 0} left=${left} scene=${planetOf(pid)}\n` };
          }
          // only world and lair place check the lease in the console; scene, prop and spawn fail in their result
          if ((m[1] === "world" || m[1] === "lair") && !["check", "read", "remove", "gcw", "gcw_status"].includes(params.action ?? "place") && more.bridge10 === true && !leasedAt(line[1]))
            return { code: 0, stdout: `ERROR ${params.id} the bridge is not leased on this game server (lease action=renew first); nothing placed\n` };
          if ((m[1] === "scene" || m[1] === "prop" || m[1] === "spawn") && online.includes(params.player ?? "") && more.bridge10 === true && !leasedAt(line[1])) return result(false, "the bridge is not leased on this game server (lease action=renew first); nothing placed");
          // bridge 10 (#566): a template with scripts of its own is refused unless the call keeps them, after they ran
          const ownScripts = SCRIPTED_TPF[(params.template ?? "").replace(/\.iff$/, "")];
          if ((m[1] === "prop" || (m[1] === "world" && params.action === "place" && params.kind === "object")) && ownScripts && params.scripts !== "keep") {
            world.scriptsRan.push(params.template ?? "");
            const why = `template: it works through scripts of its own (${ownScripts}), which ran before it was removed; placed only with scripts=keep`;
            return m[1] === "prop" ? result(false, why) : { code: 0, stdout: `ERROR ${params.id} ${why}\n` };
          }
          // what a placed creature pays (#566), refused in the game's own words: a failed result, or an ERROR in the console
          if (m[1] === "spawn" || m[1] === "scene" || (m[1] === "world" && params.action === "place" && params.kind === "npc") || (m[1] === "lair" && params.action === "place")) {
            const bad = params.loot !== undefined && params.loot !== "none" && params.loot !== "stock" ? "loot: none (the default) or stock" : params.xp !== undefined && params.xp !== "stock" && params.xp !== "none" ? "xp: stock (the default) or none" : undefined;
            if (bad) return m[1] === "spawn" || m[1] === "scene" ? result(false, bad) : { code: 0, stdout: `ERROR ${params.id} ${bad}\n` };
          }
          if (m[1] === "interest") {
            const player = params.player ?? "";
            if (!online.includes(player)) return { code: 0, stdout: `ERROR ${params.id} player offline\n` };
            const mine = ten.interests.get(player) ?? new Map<string, Record<string, string>>();
            ten.interests.set(player, mine);
            if (params.action === "clear") {
              const n = params.key ? (mine.delete(params.key) ? 1 : 0) : mine.size;
              if (!params.key) mine.clear();
              return result(true, `cleared ${n}`);
            }
            if (params.action === "list") return result(true, [`interests: ${mine.size} of 8`, ...[...mine].map(([k, v]) => `${k} kind=${v.kind} run=${v.run}`)].join("\n"));
            if (params.action !== "add") return result(false, "action: add, list or clear");
            if (more.bridge10 === true && !leasedAt(line[1])) return result(false, "the bridge is not leased on this game server (lease action=renew first); no interest kept");
            const key = params.key ?? "";
            if (!mine.has(key) && mine.size >= 8) return result(false, "full: 8 interests on this character (clear one first)");
            let subject = "";
            let baseline = "";
            if (params.kind === "task") {
              if (UNKNOWN.includes(params.quest ?? "")) return result(false, `quest: unknown quest '${params.quest}'`);
              subject = `quest=${params.quest} task=${params.task}`;
              baseline = ten.baselines.get(`${player} ${params.quest}`) ?? "quest=active task=active";
            } else if (params.kind === "group") {
              subject = `with=${params.with || "any"}`;
              baseline = "alone";
            } else if (params.kind === "collection") {
              const value = Number(params.value ?? 1);
              const current = ten.slots.get(`${player} ${params.slot}`) ?? 0;
              if (current >= value) return result(false, `slot ${params.slot} is already at ${current} (value ${value}): nothing to cross`);
              subject = `slot=${params.slot} value=${value}`;
              baseline = `current=${current}`;
            } else return result(false, "kind: task, group or collection");
            mine.delete(key);
            mine.set(key, params);
            return result(true, `interest ${key} added kind=${params.kind} ${subject} run=${params.run} ttl=${params.ttl} baseline=${baseline} (${mine.size} of 8)`);
          }
          if (m[1] === "effect") {
            const range = Number(params.range ?? 80);
            const fx = "clienteffect/frs_light_grant.cef";
            if (params.player) {
              if (!online.includes(params.player)) return { code: 0, stdout: `ERROR ${params.id} player offline\n` };
              return result(true, `played ${params.name} (${fx}) at 3470 -4850 on tatooine for 1 player(s) within ${range} m`);
            }
            if (params.scene !== planetOf(line[1])) return { code: 0, stdout: `ERROR ${params.id} this game server runs ${planetOf(line[1])}, not ${params.scene}\n` };
            return { code: 0, stdout: `OK ${params.id} played=${params.name} file=${fx} scene=${params.scene} x=${params.x} z=${params.z} players=0\n` };
          }
          // bridge 10's final scripts (#566): read, clean and resume without a player on the game server the line reached;
          // read or clean with one, the clean's one result when its job ends; handback mode's jobs write handback events
          if (m[1] === "handback") {
            const action = params.action ?? "";
            const cap = (p: string) => p[0]?.toUpperCase() + p.slice(1);
            if (!params.player) {
              if (action === "resume") {
                // only the mode ends: no lease is taken again here (#566)
                ten.modes.delete(pid);
                ten.cleans.push({ pid, action });
                return { code: 0, stdout: `OK ${params.id} mode=0 scene=${planetOf(pid)}\n` };
              }
              if (action === "clean") {
                // handback mode ends the lease on this game server, as lease action=off does (#566)
                ten.modes.add(pid);
                ten.leased.delete(pid);
                ten.cleans.push({ pid, action });
                const here = online.filter((p) => (world.where.get(p) ?? "tatooine") === planetOf(pid));
                for (const p of here) {
                  const left = ten.stays.get(p);
                  const detail = `handback ${cap(p)} cleaned: items=1 looked=37 checked=37 kept=none left=${left ?? "none"} observer=${left ? "stays" : "detached"}`;
                  file = Buffer.concat([file, Buffer.from(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "handback", id: params.id, player: cap(p), oid: "8100", how: "planet", ok: !left, detail })}\n`)]);
                }
                return { code: 0, stdout: `OK ${params.id} mode=1 lease=0 queued=${here.length} scene=${planetOf(pid)}\n` };
              }
              if (action !== "" && action !== "read") return { code: 0, stdout: `ERROR ${params.id} action: read, clean or resume\n` };
              return { code: 0, stdout: `OK ${params.id} motd=${ten.motd ? 1 : 0} mode=${ten.modes.has(pid) ? 1 : 0} scene=${planetOf(pid)}\n` };
            }
            if (!online.includes(params.player)) return { code: 0, stdout: `ERROR ${params.id} player offline\n` };
            const name = cap(params.player);
            if (action !== "" && action !== "read" && action !== "clean") return result(false, "action: read or clean (resume has no player)");
            if (action === "clean") {
              if (params.from !== undefined) return result(false, "from: not with action=clean (a clean starts at the first object and keeps its own place)");
              ten.cleans.push({ pid, action, player: params.player });
              if (ten.cleanLost) return { code: 0, stdout: `OK ${params.id} accepted\n` };
              const left = ten.stays.get(params.player);
              return result(!left, `handback ${name} cleaned: items=1 looked=37 checked=37 kept=none left=${left ?? "none"} observer=${left ? "stays" : "detached"}`);
            }
            return result(true, `handback ${name}: scripts=${ten.left.get(params.player) ?? "none"} objvars=none items=none from=${params.from ?? 0} looked=12 more=0`);
          }
        }
        if (m[1] === "lair") {
          // as the game answers it: a lair is kept by the process that made it, and one in a mission city is gone at once (world.lairsDie)
          const oids = (params.oids ?? "").split(",").filter(Boolean);
          const alive = (o: string) => world.lairs.get(o) === line[1] && !world.gone.has(o);
          if (params.action === "check") return { code: 0, stdout: `OK ${params.id} alive=${oids.filter(alive).join(",")}\n` };
          if (params.action === "remove") {
            const removed = oids.filter((o) => world.lairs.has(o));
            for (const o of removed) {
              world.lairs.delete(o);
              world.map.delete(o);
            }
            return { code: 0, stdout: `OK ${params.id} removed=${removed.join(",")}\n` };
          }
          if (params.action !== "place") return { code: 0, stdout: `ERROR ${params.id} action: place, check or remove\n` };
          if (params.scene !== planetOf(line[1])) return { code: 0, stdout: `ERROR ${params.id} this game server runs ${planetOf(line[1])}, not ${params.scene}\n` };
          if (!/^[a-z0-9_]{1,64}$/.test(params.lair ?? "") || UNKNOWN.includes(params.lair ?? "")) return { code: 0, stdout: `ERROR ${params.id} lair: a table of datatables/npc_lair/ (bantha_herd, ...)\n` };
          const made = String(++world.next);
          world.lairs.set(made, line[1]);
          if (world.lairsDie) world.gone.add(made);
          return { code: 0, stdout: `OK ${params.id} objects=${made}${paidTail(params, undefined)}\n` };
        }
        // bridge 6: the verb place says when its line of sight is not to be trusted (issue #238)
        // bridge 7: what world (kind object) and prop create loses its template's scripts unless the call says scripts=keep (issue #267)
        // bridge 9: the countdown bar (narrate how=timer and the verb timer_close, #396) and the war score read (world
        // action=gcw_status, #499), answered as docs/design/gm-bridge-protocol.md says. A game without it has no timer_close handler
        if ((m[1] === "timer_close" || (m[1] === "narrate" && params.how === "timer"))) {
          const result = (ok: boolean, detail: string) => {
            file = Buffer.concat([file, Buffer.from(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok, player: params.player, detail })}\n`)]);
            return { code: 0, stdout: `OK ${params.id} accepted\n` };
          };
          const player = params.player ?? "";
          const open = world.bar.get(player);
          // closing the open bar: closed, or known to be gone (both forget it), or a failure that keeps it
          const close = (): "closed" | "gone" | undefined => {
            if (world.barStuck) return undefined;
            world.bar.delete(player);
            return world.barGone ? "gone" : "closed";
          };
          if (m[1] === "timer_close") {
            if (params.page !== undefined && !/^[0-9]{1,10}$/.test(params.page)) return result(false, "page: the page id narrate how=timer answered, or leave it out");
            if (!open) return result(true, "no bar open");
            if (params.page !== undefined && params.page !== open) return result(false, `page ${params.page} is not the open bar (page=${open}); left open`);
            const how = close();
            return how ? result(true, `${how} page=${open}`) : result(false, `page ${open} could not be closed (the player's client is not connected); still the open bar`);
          }
          // bridge 10: no bar opens on a game server without a live lease, nor while a handback clean of the character runs
          if (!windowLeased(player)) return result(false, "narrate: this game server holds no live lease; no window opens");
          if (world.cleaning.has(player)) return result(false, "a handback clean of this character is running; no window opens until it ends");
          const text = params.text ?? "";
          const seconds = Number(params.seconds);
          const elapsed = params.elapsed === undefined ? 0 : Number(params.elapsed);
          if (text.length < 1 || text.length > 200) return result(false, "text: 1 to 200 characters for timer");
          if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600) return result(false, "seconds: 1 to 3600 (the bar's whole time)");
          if (!Number.isInteger(elapsed) || elapsed < 0 || elapsed >= seconds) return result(false, "elapsed: 0 to seconds - 1 (the time already gone)");
          let suffix = "";
          if (open) {
            const how = close();
            if (!how) return result(false, `the open bar (page=${open}) could not be closed; no new bar`);
            suffix = ` (${how} page=${open})`;
          }
          if (world.noWindow) return result(false, `the bar could not be opened${suffix}`);
          const page = String(++world.next);
          world.bar.set(player, page);
          world.barGone = false;
          return result(true, `timer shown page=${page} seconds=${seconds} left=${seconds - elapsed}${suffix}`);
        }
        // bridge 8: ask takes kind=ok, and hello says whether the game was started with the character builder on (issues #313, #267)
        if (m[1] === "resource") {
          // the ground of the planet whose game server answers: the made-up types are those of GROUND, the density of a point is made up
          const planet = planetOf(line[1]);
          if (params.scene !== planet) return { code: 0, stdout: `ERROR ${params.id} this game server runs ${planet}, not ${params.scene}\n` };
          const ground = GROUND[params.type ?? ""];
          if (!ground) return { code: 0, stdout: `ERROR ${params.id} no such resource type\n` };
          const best = ground[planet];
          if (params.action === "richest") return { code: 0, stdout: `OK ${params.id} type=${params.type} scene=${planet} x=${best?.[0] ?? 0} z=${best?.[1] ?? 0} density=${(best?.[2] ?? 0).toFixed(3)} step=25\n` };
          if (params.action !== "density") return { code: 0, stdout: `ERROR ${params.id} action: density or richest\n` };
          return { code: 0, stdout: `OK ${params.id} type=${params.type} scene=${planet} x=${params.x} z=${params.z} density=${best ? "0.431" : "0.000"}\n` };
        }
        if (m[1] === "map") {
          // a place on the planet's map hangs on an object the world verb placed; the game keeps it in memory only
          const oid = params.oid ?? "";
          if (!world.made.has(oid) || world.gone.has(oid)) return { code: 0, stdout: `ERROR ${params.id} oid: not an object the world verb placed on this game server\n` };
          if (params.action === "check") {
            // world.mapLate: the planet's map is kept by another process, so a place just added is not there for that many looks
            const late = world.late.get(oid) ?? 0;
            if (late > 0) world.late.set(oid, late - 1);
            const on = late > 0 ? undefined : world.map.get(oid);
            return { code: 0, stdout: `OK ${params.id} ${on ? `on=1 category=${on.category} x=10 z=20 name=${on.name}` : "on=0"}\n` };
          }
          if (params.action === "remove") {
            world.map.delete(oid);
            return { code: 0, stdout: `OK ${params.id} removed=${oid}\n` };
          }
          if (!["poi", "camp", "city", "cantina"].includes(params.category ?? "")) return { code: 0, stdout: `ERROR ${params.id} category and sub: rows of planet_map_cat (poi, camp, city, cantina, ...)\n` };
          world.map.set(oid, { name: params.name ?? "", category: params.category ?? "" });
          if (world.mapLate > 0) world.late.set(oid, world.mapLate);
          return { code: 0, stdout: `OK ${params.id} added=${oid} category=${params.category} x=10 z=20\n` };
        }
        if (m[1] === "motd") {
          // the game's own login message: the game saves it, so a restart of the made-up game keeps it too
          if (params.action === "get") return { code: 0, stdout: `OK ${params.id} ${world.motd === undefined ? "set=0" : `set=1 text=${world.motd}`}\n` };
          if (params.action === "clear") {
            world.motd = undefined;
            return { code: 0, stdout: `OK ${params.id} cleared\n` };
          }
          world.motd = params.text ?? "";
          return { code: 0, stdout: `OK ${params.id} set chars=${world.motd.length}\n` };
        }
        // as gm_bridge.java's actor verb: a spoken line faces its target, who must be in the game
        if (m[1] === "actor" && params.target && !online.includes(params.target.toLowerCase())) return { code: 0, stdout: `ERROR ${params.id} target is not an online player\n` };
        if (m[1] === "ask" || m[1] === "waypoint") {
          // player verbs: refused at once for someone who is not in the game, otherwise one result event
          if (!online.includes(params.player ?? "")) return { code: 0, stdout: `ERROR ${params.id} player offline\n` };
          let ok = true;
          let detail = "";
          let objects: string[] | undefined;
          // bridge 10 (askEnds=1): the windows each player has open, by question, with their pages; seconds and action=close
          // in gm_bridge_player.java's words, and nothing opens while a handback clean of the character runs
          const mine = world.windows.get(params.player ?? "") ?? new Map<string, number[]>();
          world.windows.set(params.player ?? "", mine);
          if (m[1] === "ask" && params.action === "close") {
            const pages = mine.get(params.ask ?? "") ?? [];
            mine.delete(params.ask ?? "");
            detail = pages.length ? `closed ask=${params.ask} page=${pages.join(",")}` : `no window ask=${params.ask}`;
            if (world.holdCloses) {
              world.heldCloses.push(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok, player: params.player, detail })}\n`);
              return { code: 0, stdout: `OK ${params.id} accepted\n` };
            }
          } else if (m[1] === "ask" && !windowLeased(params.player ?? "")) {
            ok = false;
            detail = "ask: this game server holds no live lease; no window opens";
          } else if (m[1] === "ask" && world.cleaning.has(params.player ?? "")) {
            ok = false;
            detail = "a handback clean of this character is running; no window opens until it ends";
          } else if (m[1] === "ask" && !/^[0-9]{1,5}$/.test(params.seconds ?? "") || (m[1] === "ask" && (Number(params.seconds) < 1 || Number(params.seconds) > 3600))) {
            ok = false;
            detail = "seconds: 1 to 3600 (how long the window stays open)";
          } else if (m[1] === "ask" && world.noWindow) {
            ok = false;
            detail = "the window could not be opened (the player's client is not connected)";
          } else if (m[1] === "ask") {
            mine.set(params.ask ?? "", [...(mine.get(params.ask ?? "") ?? []), ++world.pages]);
            const up = [...mine.values()].filter((p) => p.length).length;
            world.most.set(params.player ?? "", Math.max(world.most.get(params.player ?? "") ?? 0, up));
            detail = `asked ${params.ask} (${params.kind}); the answer is an "answer" event`;
          }
          else if (params.action === "add") {
            const oid = String(++world.next);
            world.waypoints.set(oid, `${params.planet} ${params.x} ${params.z} ${params.name}`);
            detail = `waypoint ${oid} at ${params.planet} ${params.x} ${params.z}`;
            objects = [oid];
          } else if (params.action === "remove") {
            ok = world.waypoints.delete(params.oid ?? "");
            detail = ok ? "waypoint removed" : "oid: not a waypoint in this player's datapad";
            if (ok) objects = [params.oid ?? ""];
          } else detail = [`waypoints: ${world.waypoints.size}`, ...[...world.waypoints].map(([oid, at]) => `${oid} ${at}`)].join("\n");
          file = Buffer.concat([file, Buffer.from(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok, player: params.player, detail, objects })}\n`)]);
          return { code: 0, stdout: `OK ${params.id} accepted\n` };
        }
        if (m[1] === "world") {
          const oids = (params.oids ?? "").split(",").filter(Boolean);
          if (params.action === "check") return { code: 0, stdout: `OK ${params.id} alive=${oids.filter((o) => !world.gone.has(o)).join(",")}\n` };
          if (params.action === "read") {
            // bridge 10: only what the bridge placed, and only on the game server that holds it
            if (!oids.length || oids.length > 3) return { code: 0, stdout: `ERROR ${params.id} oids: 1 to 3 object ids, separated by commas\n` };
            const here = planetOf(line[1]);
            const entries = oids.map((o) => {
              const p = placed.get(o);
              return p && p.scene === here && !world.gone.has(o) ? `oid=${o} here=1 in=0 cell=${p.cell} x=${p.x} y=5 z=${p.z} template=${p.template} change=${p.change} lease=${p.lease}` : `oid=${o} here=0`;
            });
            const said = `scene=${here} read=${oids.length}${entries.map((e) => ` | ${e}`).join("")}`;
            return { code: 0, stdout: `OK ${params.id} ${world.readAnswer ? world.readAnswer(said) : said}\n` };
          }
          if (params.action === "remove") {
            // removing an object takes its place off the map too
            for (const oid of oids) world.map.delete(oid);
            return { code: 0, stdout: `OK ${params.id} removed=${oids.join(",")}\n` };
          }
          if (params.action === "gcw_status") {
            // bridge 9 (#499); an older bridge's world knows no such action
            if (more.bridge9 !== true) return { code: 0, stdout: `ERROR ${params.id} action: place, check, remove or gcw\n` };
            // the made-up game's war score: a region held by the Empire, one nobody holds, a tie with points
            const scores: Record<string, Record<string, string>> = { tatooine: { gcw_region_tatooine_1: "unknown:0", gcw_region_tatooine_9: "62:1834", gcw_region_tatooine_10: "41:240" }, naboo: { gcw_region_naboo_1: "50:12" } };
            if ((params.region === undefined) === (params.scene === undefined)) return { code: 0, stdout: `ERROR ${params.id} region or scene: one of the two\n` };
            if (params.region !== undefined) {
              const row = Object.values(scores).find((r) => params.region !== undefined && r[params.region] !== undefined)?.[params.region];
              if (!row) return { code: 0, stdout: `ERROR ${params.id} region: not a war score category (gcw_region_<planet>_<n>)\n` };
              const [imperial, points] = row.split(":");
              // bridge 10 (gcwPending=1): a grant this game server took that the score does not show yet, after the score
              const waiting = world.gcwPending.filter((e) => e.startsWith(`${params.region}:`));
              return { code: 0, stdout: `OK ${params.id} region=${params.region} imperial=${imperial} points=${points}${waiting.length ? ` pending=${waiting.join(",")}` : ""}\n` };
            }
            if (!/^[a-z0-9_]{1,40}$/.test(params.scene ?? "")) return { code: 0, stdout: `ERROR ${params.id} scene: a planet's name\n` };
            const rows = scores[params.scene ?? ""];
            if (!rows) return { code: 0, stdout: `ERROR ${params.id} scene: ${params.scene} has no war regions\n` };
            const waiting = world.gcwPending.filter((e) => Object.keys(rows).some((c) => e.startsWith(`${c}:`)));
            return { code: 0, stdout: `OK ${params.id} scene=${params.scene} regions=${Object.entries(rows).map(([c, v]) => `${c}:${v}`).join(",")}${waiting.length ? ` pending=${waiting.join(",")}` : ""}\n` };
          }
          if (params.action === "gcw") return { code: 0, stdout: `OK ${params.id} region=${params.region ?? "gcw_region_naboo_1"} side=${params.side} points=${params.points}\n` };
          if (params.mobile === "no_such_creature") return { code: 0, stdout: `ERROR ${params.id} the character could not be created (unknown mobile?)\n` };
          const made = ++world.next;
          world.made.add(String(made));
          placed.set(String(made), { scene: planetOf(line[1]), x: params.x ?? "0", z: params.z ?? "0", cell: "none", template: params.template ?? params.mobile ?? "none", change: params.change ?? "none", lease: "lz1" });
          if (params.kind !== "npc") return { code: 0, stdout: `OK ${params.id} objects=${made}\n` };
          const actor = String(++world.next);
          // a world npc's answer ends with what its creatures pay; with loot=stock, each one's stock loot (#566)
          return { code: 0, stdout: `OK ${params.id} objects=${made} actors=${actor}${paidTail(params, [actor])}\n` };
        }
        if (m[1] === "eval" && params.from !== undefined) {
          // a page of the planet's own map, from that planet's game server
          const planet = planetOf(line[1]);
          const rows = planet === "naboo" ? ["cantina||-5200|4150|Theed", "starport||-4860|4160|Theed", "trainer|trainer_medic|-5000|4100|@naboo_region_names:theed"] : ["cantina||3468|-4855|Mos Eisley", "bank||3499|-4944|Mos Eisley"];
          if (more.mapsDown === planet) return { code: 0, stdout: `ERROR ${params.id} map unavailable\n` };
          if (more.cityHall === planet) rows.push("cityhall||3000|3000|Sandcrest");
          const from = Number(params.from);
          return { code: 0, stdout: `OK ${params.id} scene=${planet} total=${rows.length} from=${from}\\n${rows.slice(from, from + 18).join("\\n")}\\n\n` };
        }
        if ((m[1] === "eval" || m[1] === "place") && params.pts !== undefined) {
          // is each point a place to stand, from that planet's game server: good, unless the made-up game says otherwise.
          // The verb place answers as the place checker does (every bridge this service speaks has it)
          if (world.silent) return { code: 0, stdout: `OK ${params.id} accepted\n` };
          if (world.lost > 0) {
            world.lost -= 1;
            return { code: 0, stdout: `ERROR ${params.id} cannot load script.gm.eval.${params.class} (not compiled?)\n` };
          }
          const planet = planetOf(line[1]);
          const points = params.pts.split(";");
          const call = ++world.placeCalls;
          const lines = points.flatMap((pt) => {
            const [x, z] = pt.split(",").map(Number);
            const bad = BAD_PLACES[`${planet} ${x} ${z}`];
            if (more.privateHouse && planet === "tatooine" && x === 2000 && z === 2000) {
              const house = m[1] === "place" ? HOUSE_TEMPLATE.slice(-40) : HOUSE_TEMPLATE;
              return [`p|${x}.0|${z}.0|h=5.0|w=0|d=?|r=0.3|c=0|n=1|b=${house}:12.0:18.0`];
            }
            // the line of sight from an anchor: only the made-up Kira (oid 1) is one, and only when the test says where she stands
            const seen = params.anchor === undefined ? "" : params.anchor === "1" && more.stands ? `|v=${OUT_OF_SIGHT.has(`${planet} ${x} ${z}`) ? 0 : 1}` : "|v=?";
            // bridge 6 (the verb only): "@" within a building's bounds, "~" for a later point of an x strip the anchor was
            // asked about less than 3 s ago (the engine's cached answer); the point is still bad when the engine said 0
            const untrusted = m[1] === "place" && more.placeSight === true && params.anchor !== undefined ? sightMark(world.sight, call, params.anchor, planet, x ?? 0, z ?? 0) : "";
            const sight = untrusted ? `|v=${untrusted}` : seen;
            if (seen === "|v=0") return [`p|${x}.0|${z}.0|h=5.0|w=0|d=?|r=0.3|c=0|n=0|b=${sight}`, "s|none"];
            return bad ? [`p|${x}.0|${z}.0|${bad[0]}${sight}`, bad[1] ?? ""].filter(Boolean) : [`p|${x}.0|${z}.0|h=5.0|w=0|d=?|r=0.3|c=0|n=0|b=${sight}`];
          });
          return { code: 0, stdout: `OK ${params.id} scene=${planet} n=${points.length}\\n${lines.join("\\n")}\\n\n` };
        }
        if (m[1] === "whois") return { code: 0, stdout: `OK ${params.id} oid=1 online=${online.includes(params.player ?? "") ? 1 : 0}\n` };
        // a planet's edition for its NewsNet terminals, as bridge 9 answers it. A game from before bridge 1 has no such handler: its console answers nothing
        if (m[1] === "news") {
          if (more.bridge0 === true) return { code: 0, stdout: "" };
          const here = planetOf(line[1]);
          const key = line[1] ?? "";
          if (!["set", "clear", "get"].includes(params.action ?? "")) return { code: 0, stdout: `ERROR ${params.id} action: set, clear or get\n` };
          if (params.scene !== here) return { code: 0, stdout: `ERROR ${params.id} this game server runs ${here}, not ${params.scene}\n` };
          if (params.action === "clear") {
            world.news.delete(key);
            return { code: 0, stdout: `OK ${params.id} cleared scene=${here}\n` };
          }
          const held = world.news.get(key);
          // shown only while its time is not over, on the game's own clock
          const live = held && held.until > world.clock ? held : undefined;
          if (params.action === "get") return { code: 0, stdout: `OK ${params.id} ${live ? `set=1 scene=${here} chars=${live.text.length} left=${live.until - world.clock} stamp=${live.stamp}` : `set=0 scene=${here}`}\n` };
          const ttl = Number(params.ttl);
          if (!/^\d+$/.test(params.ttl ?? "") || ttl < 60 || ttl > 86400) return { code: 0, stdout: `ERROR ${params.id} ttl: 60 to 86400 seconds\n` };
          const text = params.text ?? "";
          if (text.length < 1 || text.length > 1000) return { code: 0, stdout: `ERROR ${params.id} text: 1 to 1000 characters\n` };
          world.news.set(key, { title: params.title ?? "", text, until: world.clock + ttl, stamp: params.stamp ?? "" });
          return { code: 0, stdout: `OK ${params.id} set scene=${here} chars=${text.length} ttl=${ttl}\n` };
        }
        // a story the server runs names its scenes st-… or sv-…: each of its actors gets an id of its own
        const cast = m[1] === "scene" && /^s[tv]-/.test(params.scene ?? "") ? Array.from({ length: Number(params.count ?? 1) }, () => String(++world.next)) : undefined;
        const objects = cast ?? (m[1] === "scene" ? ["501"] : m[1] === "prop" ? ["900"] : params.action === "start" ? [String(700 + (world.manyQuests ? world.quests++ : 0))] : undefined);
        // what the game says of a character, and where one is: the little of each that the news reads
        // every character of the made-up game is level 34, unless a test says otherwise
        const planet = world.where.get(params.player ?? "") ?? (more.stands ? "naboo" : "tatooine");
        const where = m[1] === "inspect" && planet
          ? ` scene=${planet} x=${more.stands ? -4890 : (more.privateHouse ? 1998 : 3470)} y=12 z=${more.stands ? 4100 : (more.privateHouse ? 2000 : -4850)} indoors=${more.stands === "indoors"}` : "";
        // an inventory as the bridge lists it: object id = static item name (world.inventory, empty unless a test fills it)
        if (m[1] === "grant" && params.kind === "loot" && more.lootGrant) {
          const refusal = typeof more.lootFailure === "string" ? more.lootFailure : undefined;
          const outcomes = refusal ? [] : (more.lootMakes as string[] | undefined ?? ["item_medpack"]);
          const made = (more.lootDrops as Array<[string, string, number]> | undefined) ??
            outcomes.slice(0, Number(params.count)).map((name): [string, string, number] => [String(++world.next), name, 1]);
          const player = params.player ?? "";
          const given = new Map(world.given.get(player));
          for (const [id, name] of made) {
            if (id !== "0" && !world.inventory.get(player)?.[Number(id) - 8000]) given.set(id, name);
          }
          world.given.set(player, [...given]);
          const detail = refusal ?? `rolled loot ${params.name} L${params.level} x${made.length} of ${params.count}:${made.map(([id, name, units]) => ` ${id}=${name}:${units}`).join("")}`;
          const result = `${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok: !refusal, detail, objects: made.map(([id]) => id) })}\n`;
          if (world.grantLost) world.lostResults.push(result);
          else if (typeof more.lootDelay === "number") pendingLoot = { at: tick + more.lootDelay, result };
          else file = Buffer.concat([file, Buffer.from(result)]);
          return { code: 0, stdout: `OK ${params.id} accepted\n` };
        }
        if (m[1] === "inventory") {
          // what a test put there counts from 8000; what a grant made (world.grantMakes) carries the ids the grant answered
          const items: Array<[string, string]> = [...(world.inventory.get(params.player ?? "") ?? []).map((item, i): [string, string] => [String(8000 + i), item]), ...(world.given.get(params.player ?? "") ?? [])];
          const detail = `inventory ${items.length} item(s):${items.map(([id, item]) => ` ${id}=${item}`).join("")}`;
          file = Buffer.concat([file, Buffer.from(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok: true, detail })}\n`)]);
          return { code: 0, stdout: `OK ${params.id} accepted\n` };
        }
        // world.journal: the quests in a character's journal, as chronicle action=status counts them (gm_bridge_player.java: active=N of 4)
        const detail = m[1] === "chronicle" && params.action === "status" ? `active=${world.journal.get(params.player ?? "") ?? 0} of 4` : m[1] === "inspect" ? `${world.sides.get(params.player ?? "") === "" ? "" : `level=${levels[params.player ?? ""] ?? 34} `}profession=${params.player === "tobin" ? "medic_1a" : "smuggler_1a"}${inspectFaction(params.player ?? "")}${where}` : m[1] === "situation" ? situationOf(params.player ?? "") : "done";
        if (m[1] === "eval" && params.xp_rates === "1") {
          const rates = `xpRates=${more.xpMultiplier ?? 1},15,${params.player ? "none" : "offline"}`;
          if (!params.player) return { code: 0, stdout: `OK ${params.id} ${rates}\n` };
          if (!online.includes(params.player)) return { code: 0, stdout: `ERROR ${params.id} offline\n` };
          file = Buffer.concat([file, Buffer.from(`${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok: true, detail: rates })}\n`)]);
          return { code: 0, stdout: `OK ${params.id} accepted\n` };
        }
        // world.noWindow: the player cannot be shown a window or a message now (they are on their way out)
        // world.grantFails: the game refuses every grant (its inventory is full, say)
        // world.abandonFails: the game cannot take a quest out of a journal now (the player is not in the world)
        const shown = !(m[1] === "narrate" && world.noWindow) && !(m[1] === "grant" && world.grantFails) && !(m[1] === "chronicle" && params.action === "abandon" && world.abandonFails);
        // world.grantMakes: a grant of objects answers as gm_bridge_player.java doGrant does, making at most that many (#557):
        // "granted <kind> <name> x<made>[ of <asked> (…)]" and the new objects' ids, which the inventory then lists
        const grantsObjects = m[1] === "grant" && world.grantMakes !== undefined && ["static_item", "template"].includes(params.kind ?? "");
        const asked = Number(params.count ?? 1);
        const madeIds = grantsObjects ? Array.from({ length: Math.min(asked, world.grantMakes ?? 0) }, () => String(++world.next)) : undefined;
        if (madeIds) world.given.set(params.player ?? "", [...(world.given.get(params.player ?? "") ?? []), ...madeIds.map((id): [string, string] => [id, params.name ?? ""])]);
        const performTask = m[1] === "chronicle" && params.action === "task" && params.what !== undefined;
        // world.spawnMakes: the game makes at most that many of a spawn, and says "x<made> of <asked>" (gm_bridge_player.java doSpawn)
        const spawned = m[1] === "spawn" ? Array.from({ length: Math.min(Number(params.count ?? 1), world.spawnMakes ?? Infinity) }, () => String(++world.next)) : undefined;
        const short = spawned && spawned.length < Number(params.count ?? 1) ? ` of ${params.count} (unknown mobile or create failed)` : "";
        const said = performTask ? `task 1 added: perform ${params.relic}` : m[1] === "spawn" ? `spawned ${params.mobile} x${spawned?.length}${short}${params.level ? ` level ${params.level}` : ""};${paidTail(params, spawned ?? [])}` : m[1] === "scene" ? `scene ${params.scene}: ${params.mobile} x${(objects ?? []).length};${paidTail(params, objects ?? [])}` : madeIds ? `granted ${params.kind} ${params.name} x${madeIds.length}${madeIds.length < asked ? ` of ${asked} (inventory full or create failed)` : ""}` : detail;
        const resultLine = `${JSON.stringify({ ts: new Date(NOW).toISOString(), type: "result", id: params.id, ok: shown && (madeIds ? madeIds.length > 0 : true), detail: shown ? said : m[1] === "grant" ? "the inventory is full" : "the player is not in the world", objects: madeIds ?? spawned ?? objects })}\n`;
        // world.grantLost: the game did the grant, and its result is not in the events file until the test puts it there
        if (m[1] === "grant" && world.grantLost) world.lostResults.push(resultLine);
        else file = Buffer.concat([file, Buffer.from(resultLine)]);
        return { code: 0, stdout: `OK ${params.id} accepted\n` };
      }
      // a script written, compiled and tidied away in the container (eval, and the reader of the planets' maps)
      if (cmd[0] === "sh" && /cat > |javac|keep=/.test(cmd[2] ?? "")) return { code: 0, stdout: "" };
      // the made-up ground quests' tables and strings: which items a quest gives (quest-items.fixture.ts)
      const questRead = answerQuestRead(cmd, (relative) => `/swg-main/${relative}`, more.questFiles as ReturnType<typeof fakeQuestFiles> | undefined);
      if (questRead) return questRead;
      if (cmd[0] === "cat" && cmd[2]?.includes(`${LOOT_ROOT}/`)) {
        const path = cmd[2].split(`${LOOT_ROOT}/`)[1] ?? "";
        const table = (more.lootFiles as Record<string, string> | undefined)?.[path];
        return { code: table === undefined || world.tablesDown ? 1 : 0, stdout: table ?? "" };
      }
      // the game's logging configuration (the audit report): as a test gives it, or not there
      if (cmd[0] === "cat" && /exe\/linux\/(localOptions|logServerTargets)\.cfg$/.test(cmd[2] ?? "")) {
        const logging = more.logging as Record<string, string> | undefined;
        const text = logging?.[cmd[2]?.endsWith("localOptions.cfg") ? "options" : "targets"];
        return text === undefined ? { code: 1, stdout: "", stderr: "cat: No such file or directory" } : { code: 0, stdout: text };
      }
      // the game's own log files (the audit report, game-log.ts): listed with their rolled-over files, and read from the end
      const logRead = cmd[0] === "cat" ? undefined : answerGameLogs(cmd, { files: (more.logFiles ?? {}) as Record<string, { text: string; modified: number }> });
      if (logRead) return logRead;
      // the game's storyteller table (bridge 10's effects, #542): two immediate effects and a prop
      if (cmd[0] === "cat" && cmd[2]?.endsWith("master_item/storyteller_item.tab")) {
        if (world.tablesDown) return { code: 1, stdout: "", stderr: "cat: cannot open file" };
        return { code: 0, stdout: "name\ttemplate_name\ttype\ns\ts\ts\nst_ie_fireworks_red\tclienteffect/frs_light_grant.cef\timmediate_effect\nst_ie_smoke_cloud\tappearance/pt_smoke_puff.prt\timmediate_effect\nst_pr_crate\tobject/tangible/container/general/shared_crate.iff\tprop\n" };
      }
      const path = cmd.at(-1) ?? "";
      const template = /\/(object\/[^ ]+)\.(tpf|iff)$/.exec(path)?.[1];
      if (cmd[0] === "stat" && template) {
        const built = INERT_TPF.has(template) || template in WORKING_TPF || template === "object/tangible/quest/unread_item";
        return { code: built ? 0 : 1, stdout: built ? "1797000000\n" : "" };
      }
      if (cmd[0] === "cat" && template) {
        const text = WORKING_TPF[template] ?? (INERT_TPF.has(template) ? "@class object_template 0\nmoveFlags = [MF_player]\n" : undefined);
        return text === undefined || world.tablesDown ? { code: 1, stdout: "", stderr: "cat: cannot open file" } : { code: 0, stdout: text };
      }
      const region = Object.keys(world.zones).find((planet) => path.endsWith(REGION_TABLE(planet)));
      if (cmd[0] === "cat" && region) {
        return more.regionsDown === region || world.tablesDown ? { code: 1, stdout: "" } : { code: 0, stdout: regionFixture(region) };
      }
      if (cmd[0] === "cat" && path.endsWith(CITY_RANK_TABLE)) return { code: 0, stdout: "RANK\tRADIUS\r\ni\ti\r\n5\t450\r\n" };
      if (cmd[0] === "cat" && NO_TRADE_TABLES.some((table) => path.endsWith(table))) return { code: 0, stdout: "ITEM\r\ns\r\n" };
      if (cmd[0] === "awk" && path.endsWith(MASTER_ITEM_TABLE) && (cmd.some((arg) => arg.includes("{ print; exit }")))) {
        const name = cmd.find((arg) => arg.startsWith("n="))?.slice(2);
        const key = cmd.includes("c=1") ? name : Object.keys(ITEM_TEMPLATES).find((key) => ITEM_TEMPLATES[key] === name);
        const object = key ? ITEM_TEMPLATES[key] : undefined;
        const consumable = key === "item_consumable_drop_agi_lvl70_01_02";
        const value = key === "weapon_rifle_drop_lvl70_02_01" ? "8700" : consumable ? String(more.lootConsumableValue ?? 2610) : "";
        return { code: world.tablesDown ? 2 : 0, stdout: object ? [key, object, "", "0", "0", "", "", consumable ? "3" : "", "", value, consumable ? "object.autostack" : ""].join("\t") + "\n" : "" };
      }
      // a folder of the game's listed whole (#432): its lair types; no other folder holds anything in this game
      if (cmd[0] === "find") return world.tablesDown ? { code: 2, stdout: "", stderr: "find: no such directory" } : { code: 0, stdout: cmd[1]?.endsWith("/npc_lair") ? `${cmd[1]}/bantha_herd.tab\n${cmd[1]}/bandit_camp.tab\n` : "" };
      if (cmd[0] === "awk" || cmd[0] === "test" || cmd[0] === "ls") {
        // a lookup in one of the game's tables or folders: is the name there, or which names are like it
        world.lookups += 1;
        if (world.tablesDown) return { code: 2, stdout: "", stderr: "awk: cannot open file" };
        const name = cmd.find((c) => c.startsWith("n="))?.slice(2);
        const word = cmd.find((c) => c.startsWith("w="))?.slice(2);
        if (name !== undefined) return { code: UNKNOWN.includes(name) ? 1 : 0, stdout: "" };
        if (word !== undefined) return { code: 0, stdout: word === "crime" ? "criminal\ncrimelord_guard\n" : "" };
        // a quest or an object template is a file of its own
        if (cmd[0] === "test") return { code: UNKNOWN.some((unknown) => cmd[2]?.includes(unknown)) ? 1 : 0, stdout: "" };
        if (cmd[0] === "ls") return { code: 0, stdout: "crime_scene_cleanup.tab\nlegacy_head_start.tab\n" };
      }
      if (cmd[0] === "sh" && cmd[2]?.includes("SIZE")) {
        if (pendingLoot && tick >= pendingLoot.at) {
          file = Buffer.concat([file, Buffer.from(pendingLoot.result)]);
          pendingLoot = undefined;
        }
        const offset = Number(cmd[5]);
        const body = offset < file.length ? file.subarray(offset, offset + Number(cmd[6])) : Buffer.alloc(0);
        return { code: 0, stdout: Buffer.concat([Buffer.from(`SIZE ${file.length} 100\n`), body]) };
      }
      return undefined;
    },
  };
  engine.set("nge", cluster);
  // the game's database, when a test gives it one: the resource report's reading, and the players' structures of each planet
  // stations: each character's account (its station id), by object id, as the game's table players holds it
  const db = { inputs: [] as string[], structures: (more.structures ?? {}) as Record<string, string[]>, stations: (more.stations ?? {}) as Record<string, string>, down: false, game: madeUpGame() };
  if (more.databaseContainer) {
    engine.set(String(more.databaseContainer), {
      status: "running",
      startedAt: "2026-12-16T06:00:00.000000000Z",
      restarts: 0,
      image: "oracle-free:test",
      onExec(cmd, input) {
        if (cmd[0] !== "sqlplus") return undefined;
        const script = input?.toString("utf8") ?? "";
        db.inputs.push(script);
        if (db.down) return { code: 1, stdout: "ORA-12541: TNS:no listener\n" };
        const planet = /o\.scene_id = '([a-z0-9_]+)'/.exec(script)?.[1];
        if (planet) return { code: 0, stdout: `\n${(db.structures[planet] ?? []).map((row) => `S|${row}`).join("\n")}\nE|\n` };
        // the team's characters and listings for the audit report (audit.ts teamScript): the rows a test gives, as the game answers them
        if (/from players p where p\.station_id in/.test(script)) return { code: 0, stdout: `\n${((more.team ?? []) as string[]).join("\n")}\nE|\n` };
        // the accounts of the characters an event's herald saw (attendance.ts accountScript)
        if (/from players p where p\.character_object in/.test(script)) {
          const asked = (/in \(([0-9, ]+)\)/.exec(script)?.[1] ?? "").split(",").map((o) => o.trim());
          return { code: 0, stdout: `\n${asked.filter((o) => db.stations[o]).map((o) => `A|${o}|${db.stations[o]}`).join("\n")}\nE|\n` };
        }
        return { code: 0, stdout: resourceAnswer(db.game) };
      },
    });
  }
  // the server as it behaved before rulesets, as a running server is upgraded (#322); a test of a ruleset says its own
  const settings = resolveSettings({ serverContainer: "nge", socketPath: engine.socketPath, resultWaitMs: 2000, pollIntervalMs: 5, storyFile, ruleset: "custom", rules: CUSTOM_BASE, ...more });
  const clock = fast ? { now: () => (tick += 100), sleep: async (ms: number) => void (tick += ms) } : { now: () => (tick += 100) };
  const docker = createDockerClient({ socketPath: engine.socketPath, timeoutMs: 5000 });
  const server = createServer(settings, docker, clock);
  // a line the game writes into its events file by itself (a word heard, a walk away, an answer): the intake reads it
  const emit = (ev: Record<string, unknown>) => void (file = Buffer.concat([file, Buffer.from(`${JSON.stringify(ev)}\n`)]));
  return { server, calls, cluster, world, levels, settings, docker, clock, db, emit, online, ten, placed };
}

const BRIEF = "For: kira, smuggler 34. Here: Mos Eisley, contested. Premise: a farmer is being bled by raiders.";

describe("story", () => {
  it("opens, notes, reads, lists with who is online, rewrites the brief and closes", async () => {
    const { server } = await boot();
    const opened = await server.gm.story({ action: "open", player: "Kira", title: "The Well at Dusk", brief: BRIEF });
    const id = /story (\S+) opened/.exec(opened)?.[1] ?? "";
    expect(id).toMatch(/^the-well-at-dusk-[a-z0-9]{4}$/);
    expect(await server.gm.story({ action: "note", story: id, text: "She spared the last raider." })).toBe(`noted in ${id}`);
    const read = await server.gm.story({ action: "read", story: id });
    expect(read).toContain(BRIEF);
    expect(read).toContain("[note] She spared the last raider.");
    expect(await server.gm.story({ action: "list" })).toMatch(new RegExp(`^${id}  open  kira \\(online now\\)  "The Well at Dusk"  1 note\\(s\\)`));
    await server.gm.story({ action: "brief", story: id, brief: "A new plan." });
    expect(await server.gm.story({ action: "read", story: id })).toContain("A new plan.");
    expect(await server.gm.story({ action: "close", story: id, text: "The farmer is safe; Dravis is named." })).toBe(`story ${id} closed (done)`);
    expect(await server.gm.story({ action: "list" })).toBe("(no open stories)");
    expect(await server.gm.story({ action: "list", status: "all" })).toContain("closed (done)");
    await expect(server.gm.story({ action: "note", story: id, text: "late" })).rejects.toThrow(/is closed/);
  });

  it("closes a story as failed or abandoned, and archives a closed one out of the lists", async () => {
    const { server } = await boot();
    const id = /story (\S+) opened/.exec(await server.gm.story({ action: "open", player: "Kira", title: "The Long Way", brief: BRIEF }))?.[1] ?? "";
    await expect(server.gm.story({ action: "archive", story: id })).rejects.toThrow(/is open: close it first/);
    await expect(server.gm.story({ action: "close", story: id, text: "x", result: "lost" })).rejects.toThrow(/result must be one of done, failed, abandoned/);
    expect(await server.gm.story({ action: "close", story: id, text: "She never came back to the well.", result: "abandoned" })).toBe(`story ${id} closed (abandoned)`);
    expect(await server.gm.story({ action: "read", story: id })).toContain(`story ${id} (closed, abandoned) for kira`);
    expect(await server.gm.story({ action: "archive", story: id })).toContain("archived");
    expect(await server.gm.story({ action: "list", status: "all" })).toBe("(no stories)");
    expect(await server.gm.story({ action: "list", status: "archived" })).toContain(`${id}  closed (abandoned)`);
    expect(await server.gm.story({ action: "read", story: id })).toContain("(closed, abandoned, archived)");
    expect(await server.gm.story({ action: "archive", story: id, restore: true })).toBe(`story ${id} is back in the lists`);
    expect(await server.gm.story({ action: "list", status: "closed" })).toContain(id);
  });

  it("refuses bad input and a sixth open story", async () => {
    const { server } = await boot();
    await expect(server.gm.story({ action: "open", player: "kira", title: "x", brief: "" })).rejects.toThrow(/brief/);
    await expect(server.gm.story({ action: "read", story: "nope-0000" })).rejects.toThrow(/no story/);
    await expect(server.gm.story({ action: "note", story: "Bad Id", text: "x" })).rejects.toThrow(/story id/);
    for (let i = 0; i < 5; i++) await server.gm.story({ action: "open", player: "kira", title: `Story ${i}`, brief: BRIEF });
    await expect(server.gm.story({ action: "open", player: "kira", title: "One more", brief: BRIEF })).rejects.toThrow(/already has 5 open stories/);
  });

  it("logs what scene and chronicle create in the story they are given", async () => {
    const { server } = await boot();
    const id = /story (\S+) opened/.exec(await server.gm.story({ action: "open", player: "kira", title: "Raiders", brief: BRIEF }))?.[1] ?? "";
    await server.gm.scene({ player: "kira", scene: "gate", mobile: "tusken_raider", count: 3, story: id });
    await server.gm.chronicle({ player: "kira", action: "create", title: "Raiders at the Gate", text: "They are near.", by: "Vess Tarkin", story: id, tasks: [{ relic: "relic_comm_message_box", title: "A plea", text: "Read it.", message: "Hurry." }] });
    const read = await server.gm.story({ action: "read", story: id });
    expect(read).toMatch(/\[scene\] cast scene gate: 3 x tusken_raider .* objects=501/);
    expect(read).toMatch(/\[chronicle\] chronicle "Raiders at the Gate" by Vess Tarkin for kira, 1 task\(s\): 1\. A plea; .* objects=700/);
    await expect(server.gm.scene({ player: "kira", scene: "gate", mobile: "thug", story: "missing-0000" })).rejects.toThrow(/no story/);
  });

  it("survives a server restart when a file is configured", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-story-")), "stories.db");
    const first = await boot(file);
    const id = /story (\S+) opened/.exec(await first.server.gm.story({ action: "open", player: "kira", title: "Long game", brief: BRIEF }))?.[1] ?? "";
    await first.server.gm.story({ action: "note", story: id, text: "Day one." });
    const second = await boot(file, []);
    expect(await second.server.gm.story({ action: "list" })).toContain(`${id}  open  kira (offline)`);
    expect(await second.server.gm.story({ action: "read", story: id })).toContain("[note] Day one.");
  });
});

describe("activity", () => {
  it("lists recorded calls newest first, filtered, shortened unless full", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-activity-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    await store.recordCall({ ts: "2026-12-16T11:00:00.000Z", role: "stage", client: "openclaw", tool: "actor", args: '{"do":"say","text":"Keep your voice down."}', result: "said", isError: false, ms: 40, story: "raiders-0000", player: "kira" });
    await store.recordCall({ ts: "2026-12-16T11:59:00.000Z", role: "companion", client: "", tool: "grant", args: "{}", result: `error: unknown tool grant\n${"x".repeat(400)}`, isError: true, ms: 1 });
    const all = await server.gm.activity({});
    expect(all.split("\n")[0]).toBe("2026-12-16T11:59:00.000Z companion grant FAILED 1 ms");
    expect(all).toContain("2026-12-16T11:00:00.000Z stage/openclaw actor ok 40 ms story=raiders-0000");
    expect(all).toContain("error: unknown tool grant ⏎ xxx");
    expect(all).toContain("…");
    expect(await server.gm.activity({ errors_only: true })).not.toContain("actor");
    expect(await server.gm.activity({ role: "stage", story: "raiders-0000", player: "Kira", tool: "actor" })).toContain('"text":"Keep your voice down."');
    expect(await server.gm.activity({ since: "30m" })).not.toContain("actor");
    expect((await server.gm.activity({ errors_only: true, full: true })).length).toBeGreaterThan(400);
    expect(await server.gm.activity({ tool: "no_such_tool" })).toBe("(no calls match)");
    await expect(server.gm.activity({ since: "yesterday" })).rejects.toThrow(/30m, 6h or 2d/);
  });
});

describe("draft and lore", () => {
  const event = { kind: "event", title: "Boonta Eve Races", summary: "Three days of podracing fever in Mos Espa.", text: "Mos Espa fills with racing crews, gamblers and Hutt enforcers.", starts: "2026-12-16T18:00:00Z", ends: "2026-12-18T23:00:00Z" };

  it("a draft is not lore until a person approves it; then agents see it, and the situation names it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-lore-")), "stories.db");
    const { server } = await boot(file);
    // a field its kind does not have is refused by name, with the fields the kind has (#494): an event's planet is `planets`, not data.planet
    await expect(server.gm.draft({ ...event, data: { planet: "tatooine" } })).rejects.toThrow(/^data\.planet is not a field of a server event\. The data of a server event has holiday, attendance and schedule: take it out/);
    await expect(server.gm.draft({ kind: "cast", title: "Vess Tarkin", summary: "A moisture farmer.", text: "Nervous. Talks fast.", data: { creature: "commoner" } })).rejects.toThrow(/data\.creature is not a field of a cast entry\. The data of a cast entry has mobile, mood and knows/);
    expect(await server.gm.lore({ kind: "event", drafts: true })).toBe("(no event in the lore or in draft)");
    expect(await server.gm.lore({ kind: "cast", drafts: true })).toBe("(no cast in the lore or in draft)");
    const saved = await server.gm.draft(event);
    const id = /draft (\S+) saved \(event, version 1\)/.exec(saved)?.[1] ?? "";
    expect(id).toMatch(/^boonta-eve-races-[a-z0-9]{4}$/);
    expect(saved).toContain("not approved lore yet");
    expect(await server.gm.lore({})).toContain("(none running or near)");
    expect(await server.gm.lore({ kind: "event" })).toBe("(no event in the lore)");
    expect(await server.gm.lore({ kind: "event", drafts: true })).toContain("(DRAFT: not approved)");
    await expect(server.gm.lore({ id })).rejects.toThrow(/no such content in the lore/);

    expect(await server.gm.draft({ id, title: "Boonta Eve Races", summary: "Three days of racing, bets and sabotage.", text: "Rewritten.", starts: event.starts })).toContain("version 2");
    const store = await sharedStore({ file }, {});
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:30:00.000Z");
    const lore = await server.gm.lore({});
    expect(lore).toMatch(new RegExp(`upcoming: ${id}  \\[event\\] Boonta Eve Races \\(2026-12-16T18:00Z\\): Three days of racing, bets and sabotage\\.`));
    expect(await server.gm.lore({ id })).toContain("Rewritten.");
    await expect(server.gm.draft({ id, title: "x", summary: "y", text: "z", starts: event.starts })).rejects.toThrow(/is approved, not a draft/);
    expect(await server.gm.situation({ player: "kira" })).toContain("upcoming event: Boonta Eve Races (2026-12-16T18:00Z)");
    expect((await store.contentHistory(id)).map((h) => h.what)).toEqual(["draft -> approved", "edited", "created"]);
  });

  it("tells an agent what applies on the character's planet (#197): situation by planet, lore planet=, and draft planets=", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-lore-")), "stories.db");
    const { server, world } = await boot(file);
    const store = await sharedStore({ file }, {});
    const id = (text: string) => /draft (\S+) saved/.exec(text)?.[1] ?? "";
    const spice = await server.gm.draft({ kind: "theme", title: "Spice shortage", summary: "Prices up.", text: "Spice is scarce.", planets: ["tatooine", "rori"] });
    expect(spice).toMatch(/applies on rori, tatooine\./);
    const harvest = id(await server.gm.draft({ kind: "theme", title: "Harvest fair", summary: "Lanterns in Theed.", text: "The fair is on.", planets: ["naboo"] }));
    const peace = id(await server.gm.draft({ kind: "theme", title: "The long peace", summary: "Nothing stirs.", text: "Quiet." }));
    const hutts = id(await server.gm.draft({ kind: "setting", title: "The Hutts", summary: "The Hutts own Mos Eisley.", text: "Jabba's people run the port.", planets: ["tatooine"] }));
    const fair = id(await server.gm.draft({ kind: "event", title: "Theed fair", summary: "Three days of lanterns.", text: "Stalls in the plaza.", starts: "2026-12-16T18:00:00Z", ends: "2026-12-18T23:00:00Z", planets: ["naboo"] }));
    for (const c of [id(spice), harvest, peace, hutts, fair]) await store.setContentState(c, "approved", "operator", "2026-12-16T12:10:00.000Z");
    // a planet the game does not have is refused with the list; a place takes none
    await expect(server.gm.draft({ kind: "theme", title: "Cold", summary: "Cold.", text: "Cold.", planets: ["hoth"] })).rejects.toThrow(/hoth is not a planet of this game\. Its planets: tatooine, naboo/);

    // on Tatooine: Tatooine's and everywhere's, Naboo's left out, each line with where it applies
    const onTatooine = await server.gm.situation({ player: "kira" });
    expect(onTatooine).toContain("IN FORCE on tatooine (lore has the rest; what applies only elsewhere is left out)");
    expect(onTatooine).toContain("setting: The Hutts [tatooine]: The Hutts own Mos Eisley.");
    expect(onTatooine).toContain("theme: Spice shortage [rori, tatooine]: Prices up.");
    expect(onTatooine).toContain("theme: The long peace: Nothing stirs.");
    expect(onTatooine).not.toContain("Harvest fair");
    expect(onTatooine).not.toContain("Theed fair");
    // in orbit over Naboo: Naboo's
    world.where.set("kira", "space_naboo");
    const overNaboo = await server.gm.situation({ player: "kira" });
    expect(overNaboo).toContain("IN FORCE on naboo");
    expect(overNaboo).toContain("theme: Harvest fair [naboo]: Lanterns in Theed.");
    expect(overNaboo).toMatch(/event: Theed fair \(2026-12-16T18:00Z to 2026-12-18T23:00Z\) \[naboo\]: Three days of lanterns\./);
    expect(overNaboo).not.toContain("Spice shortage");
    expect(overNaboo).not.toContain("The Hutts");
    // where is not known: nothing is hidden, and each says where it applies
    world.where.set("kira", "");
    const unknown = await server.gm.situation({ player: "kira" });
    expect(unknown).toContain("IN FORCE (lore has the rest; the planet is not known, so everything is listed with where it applies)");
    for (const line of ["theme: Spice shortage [rori, tatooine]", "theme: Harvest fair [naboo]", "theme: The long peace: Nothing stirs.", "setting: The Hutts [tatooine]"]) expect(unknown).toContain(line);

    // lore: every line says where; planet= keeps what applies there
    const all = await server.gm.lore({});
    // a theme by its whole text in lore, as a setting (#482, D5)
    expect(all).toContain(`Spice shortage: Spice is scarce. [rori, tatooine]  (${id(spice)})`);
    expect(all).toContain(`The long peace: Quiet.  (${peace})`);
    expect(all).toContain("The Hutts [tatooine]: Jabba's people run the port.");
    const naboo = await server.gm.lore({ planet: "naboo" });
    expect(naboo.split("\n")[0]).toBe("ON naboo (and everywhere): what does not apply there is left out");
    expect(naboo).toContain("Harvest fair");
    expect(naboo).toContain("The long peace");
    expect(naboo).not.toContain("Spice shortage");
    expect(naboo).not.toContain("The Hutts");
    expect(await server.gm.lore({ kind: "theme", planet: "rori" })).toMatch(/\[theme\] Spice shortage \[rori, tatooine\]: Prices up\.\n.*\[theme\] The long peace: Nothing stirs\.$|\[theme\] The long peace: Nothing stirs\.\n.*\[theme\] Spice shortage \[rori, tatooine\]: Prices up\.$/);
    expect(await server.gm.lore({ kind: "setting", planet: "naboo" })).toBe("(no setting in the lore that applies on naboo)");
    expect(await server.gm.lore({ id: harvest })).toContain("applies on naboo");
    expect(await server.gm.lore({ id: peace })).toContain("applies everywhere");
    await expect(server.gm.lore({ planet: "hoth" })).rejects.toThrow(/planet must be one of tatooine, naboo/);

    // a draft rewritten without planets keeps them; planets=[] makes it everywhere
    const again = id(await server.gm.draft({ kind: "theme", title: "Dust storms", summary: "Storms.", text: "Dust.", planets: ["tatooine"] }));
    expect(await server.gm.draft({ id: again, title: "Dust storms", summary: "Storms all week.", text: "Dust." })).toMatch(/applies on tatooine\./);
    expect(await server.gm.draft({ id: again, title: "Dust storms", summary: "Storms all week.", text: "Dust.", planets: [] })).toMatch(/applies everywhere\./);
    expect((await store.contentHistory(again)).map((h) => h.what)).toEqual(["edited (where: tatooine to everywhere)", "edited", "created"]);
  });

  it("tells an agent only the themes in force (#486): with until when, coming seven days before, none switched off or out of its time; a theme with no time as before", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-themes-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
    const write = async (title: string, summary: string, more: Record<string, unknown> = {}) => {
      const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "theme", title, summary, text: `${summary} In full.`, ...more }))?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", at(-10));
      return id;
    };
    tick = NOW;
    try {
      const peace = await write("The long peace", "Nothing stirs.");
      const dust = await write("Dust storms", "Storms all week.", { starts: at(-1), ends: at(2), planets: ["tatooine"] });
      const fair = await write("Harvest fair", "Lanterns everywhere.", { starts: at(3), ends: at(6) });
      const far = await write("The far thing", "Not yet.", { starts: at(30), ends: at(33) });
      const past = await write("The old war", "Long over.", { starts: at(-20), ends: at(-1) });
      const quiet = await write("The hush", "Switched off.");
      await store.switchTheme(quiet, false, "operator", at(0));
      // the draft tool takes a theme's time in its data, checked as a save checks it
      await expect(server.gm.draft({ kind: "theme", title: "Bad", summary: "x", text: "x", data: { schedule: { hold: true } } })).rejects.toThrow(/schedule\.hold: a theme does not take it/);

      const situation = await server.gm.situation({ player: "kira" });
      expect(situation).toContain("theme: The long peace: Nothing stirs.");
      expect(situation).toContain("theme: Dust storms (until 2026-12-18 12:00 UTC) [tatooine]: Storms all week.");
      expect(situation).toContain("coming theme: Harvest fair (from 2026-12-19 12:00 UTC until 2026-12-22 12:00 UTC): Lanterns everywhere.");
      for (const gone of ["The far thing", "The old war", "The hush"]) expect(situation).not.toContain(gone);
      const lore = await server.gm.lore({});
      const themes = lore.slice(lore.indexOf("THEMES"), lore.indexOf("SERVER EVENTS")).split("\n").slice(1, -1);
      expect(themes.sort()).toEqual(
        [`The long peace: Nothing stirs. In full.  (${peace})`, `Dust storms (until 2026-12-18 12:00 UTC): Storms all week. In full. [tatooine]  (${dust})`, `coming: Harvest fair (from 2026-12-19 12:00 UTC until 2026-12-22 12:00 UTC): Lanterns everywhere. In full.  (${fair})`].sort(),
      );
      // the entry itself is read whole whatever its time
      expect(await server.gm.lore({ id: far })).toContain("Not yet.");

      // the clock: a line for each theme it sees come into force, and the one whose time is over is ended
      const done = await server.gm.clock(NOW);
      expect(done.themes.map((m) => `${m.what} ${m.title}`).sort()).toEqual(["ended The old war", "in Dust storms", "in The long peace"]);
      expect((await store.getContent(past))?.state).toBe("ended");
      expect((await store.getContent(quiet))?.state).toBe("approved");
      expect((await server.gm.clock(NOW + 60_000)).themes).toEqual([]);

      // none in force: said, so that an agent does not take an empty list for an empty lore
      for (const id of [peace, dust]) await store.switchTheme(id, false, "operator", at(0));
      tick = NOW + 10 * 86_400_000;
      const later = await server.gm.lore({});
      expect(later.slice(later.indexOf("THEMES"), later.indexOf("SERVER EVENTS"))).toBe("THEMES\n(none in force)\n");
    } finally {
      tick = NOW;
    }
  });

  it("keeps an arc and the cast inside their planets (#197, slice 3): draft, the world tool, and an arc for one planet is its news", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-lore-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const at = "2026-12-16T12:10:00.000Z";
    // an arc for Tatooine with a change on Naboo is refused by the agents' draft, naming it
    const arc = (world: unknown[], planets: string[]) => ({ kind: "arc", title: "Dust", summary: "Storms.", text: "Dust everywhere.", data: { phases: [{ title: "Storm", text: "It blows.", world }] }, planets });
    await expect(server.gm.draft(arc([{ kind: "weather", planet: "naboo", weather: "heavy" }], ["tatooine"]))).rejects.toThrow(/it is placed outside where it applies\. Nothing was saved\.\n1\. phase 1 "Storm", world change 1 \(weather\) is on naboo, outside where the arc applies \(tatooine\)/);
    // a character written for Naboo: the world tool does not place them on Tatooine
    const vess = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "cast", title: "Vess Tarkin", summary: "A farmer.", text: "Proud.", data: { mobile: "noble" }, planets: ["naboo"] }))?.[1] ?? "";
    await store.setContentState(vess, "approved", "operator", at);
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", cast: vess, planet: "tatooine", x: 3470, z: -4850 }))).rejects.toThrow(new RegExp(`the character ${vess} is for naboo, not tatooine: nothing was placed`));
    // nor does an arc
    await expect(server.gm.draft(arc([{ kind: "npc", cast: vess, planet: "tatooine", x: 3470, z: -4850 }], []))).rejects.toThrow(new RegExp(`places the character ${vess} on tatooine; that character is for naboo`));
    // an arc for Rori with nothing placed: its news is Rori's edition
    const rori = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Rori fair", summary: "A fair.", text: "Stalls.", data: { phases: [{ title: "Stalls", text: "Stalls go up." }] }, planets: ["rori"] }))?.[1] ?? "";
    expect(rori).not.toBe("");
    await store.setContentState(rori, "approved", "operator", at);
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: rori }));
    const news = (await store.listNews()).filter((h) => h.sourceId === rori);
    expect(news.length).toBeGreaterThan(0);
    expect(news.every((h) => h.planet === "rori")).toBe(true);
  });

  it("lists the setting, themes and other kinds, and refuses a draft that is not well formed", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-lore-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const theme = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "theme", title: "The Spice Shortage", summary: "Prices up, tempers short.", text: "Spice is scarce on Tatooine." }))?.[1] ?? "";
    const cast = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "cast", title: "Vess Tarkin", summary: "A moisture farmer who owes Dravis money.", text: "Nervous, proud." }))?.[1] ?? "";
    await store.setContentState(theme, "active", "operator", "2026-12-16T12:10:00.000Z");
    await store.setContentState(cast, "approved", "operator", "2026-12-16T12:10:00.000Z");
    const lore = await server.gm.lore({});
    expect(lore).toContain(`The Spice Shortage: Spice is scarce on Tatooine.  (${theme})`);
    expect(lore).toContain("cast: 1");
    // the three template kinds are retired (#482): not counted, not listed by kind, not saved
    expect(lore).toContain("ALSO IN THE LORE (lore kind=<kind> lists them, id=<id> reads one)\ncast: 1, place: 0, story: 0");
    await expect(server.gm.lore({ kind: "story_template" })).rejects.toThrow(/kind must be one of setting, theme, event, cast, place, story, arc/);
    for (const kind of ["story_template", "scene_template", "chronicle_template"]) await expect(server.gm.draft({ kind, title: "A debt", summary: "Owed.", text: "Hook, turn." })).rejects.toThrow(`a ${kind.replace(/_/g, " ")} is a retired kind`);
    expect(await server.gm.lore({ kind: "cast" })).toContain("[cast] Vess Tarkin: A moisture farmer who owes Dravis money.");
    await expect(server.gm.draft({ kind: "dragon", title: "x", summary: "y", text: "z" })).rejects.toThrow(/kind must be one of/);
    await expect(server.gm.draft({ kind: "event", title: "x", summary: "y", text: "z" })).rejects.toThrow(/needs starts/);
    await expect(server.gm.draft({ kind: "theme", title: "x", summary: "y", text: "" })).rejects.toThrow(/text/);
    await expect(server.gm.draft({ kind: "theme", title: "x", summary: "y", text: "z", data: [1] })).rejects.toThrow(/data: an object/);
    await expect(server.gm.draft({ id: "nope-0000", title: "x", summary: "y", text: "z" })).rejects.toThrow(/no content nope-0000/);
  });

  it("tells a setting by one rule, and the configuration's line only while the lore has no approved setting for everywhere (#482, D1 and D5)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-lore-")), "stories.db");
    const { server } = await boot(file, ["kira"], false, { setting: "The war has reached the Outer Rim." });
    const store = await sharedStore({ file }, {});
    const at = "2026-12-16T12:10:00.000Z";
    const id = (text: string) => /draft (\S+) saved/.exec(text)?.[1] ?? "";
    // with no setting in the lore, the configuration's line is told, in lore first and in situation last
    expect(await server.gm.lore({})).toMatch(/^SETTING\nThe war has reached the Outer Rim\.\nTHEMES/);
    expect(await server.gm.situation({ player: "kira" })).toMatch(/\nSETTING\nThe war has reached the Outer Rim\.$/);
    // a setting for some planets does not take its place
    const hutts = id(await server.gm.draft({ kind: "setting", title: "The Hutts", summary: "The Hutts own Mos Eisley.", text: "Jabba's people run the port.", planets: ["tatooine"] }));
    await store.setContentState(hutts, "approved", "operator", at);
    expect(await server.gm.lore({})).toContain("SETTING\nThe war has reached the Outer Rim.\nThe Hutts [tatooine]: Jabba's people run the port.\n");
    // a draft for everywhere does not either
    const era = id(await server.gm.draft({ kind: "setting", title: "The year after Yavin", summary: "The Empire rules.", text: "The Empire rules the galaxy. Lord Vader is its enforcer." }));
    expect(await server.gm.situation({ player: "kira" })).toContain("SETTING\nThe war has reached the Outer Rim.");
    // approved, it does: lore gives its whole text, situation its summary, and neither the configuration's line
    await store.setContentState(era, "approved", "operator", at);
    const lore = await server.gm.lore({});
    expect(lore).not.toContain("Outer Rim");
    expect(lore).toContain("SETTING\n");
    expect(lore).toContain("The year after Yavin: The Empire rules the galaxy. Lord Vader is its enforcer.");
    const situation = await server.gm.situation({ player: "kira" });
    expect(situation).not.toContain("Outer Rim");
    expect(situation).toContain("setting: The year after Yavin: The Empire rules.");
    expect(situation).toContain("setting: The Hutts [tatooine]: The Hutts own Mos Eisley.");
    // archived, the configuration's line comes back
    await store.setContentState(era, "archived", "operator", at);
    expect(await server.gm.situation({ player: "kira" })).toMatch(/\nSETTING\nThe war has reached the Outer Rim\.$/);
  });
});

describe("arc", () => {
  const arc = {
    kind: "arc",
    title: "The Smuggler War",
    summary: "Someone is paying raiders to bleed the farms.",
    text: "A rival smuggler, Dravis, wants the moisture farmers gone.",
    data: {
      phases: [
        { title: "The raids", text: "Raider camps appear around Anchorhead. Farmers ask for help.", count: 6, counts: "raiders defeated by anyone" },
        { title: "The paymaster", text: "Dravis is known. He hides in Mos Eisley." },
      ],
    },
  };

  it("an arc ends with an outcome: on its count, by an advance that names it, or when its days run out; the news says it and a restart keeps it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-outcome-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const outcomes = [
      { id: "held", label: "Anchorhead held" },
      { id: "fell", label: "Anchorhead fell" },
    ];
    const write = async (title: string, phases: unknown[]) => {
      const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title, summary: "Raiders press Anchorhead.", text: "x", data: { outcomes, phases } }))?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
      await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
      return id;
    };
    await expect(server.gm.draft({ kind: "arc", title: "Bad", summary: "S", text: "x", data: { outcomes, phases: [{ title: "A", text: "x", days: 2, onTime: "won" }] } })).rejects.toThrow(/won is not one of the arc's outcomes/);
    const last = { title: "The last stand", text: "Raiders at the gate.", days: 3, count: 5, counts: "raiders defeated", onCount: "held", onTime: "fell" };

    // 1. on its count: the last phase's onCount
    const counted = await write("The Raids", [last]);
    expect(await server.gm.arc({ action: "read", arc: counted })).toContain("OUTCOMES (the last phase ends with one; advance it with outcome=<id>): held (Anchorhead held), fell (Anchorhead fell). On its count: held. When its days run out: fell");
    expect(await server.gm.arc({ action: "count", arc: counted, n: 5 })).toContain('"The Raids" ended (5 of 5 raiders defeated): Anchorhead held');

    // 2. advanced by someone who names it: required on the last phase, refused when it is not one of them
    const advanced = await write("The Siege", [
      { title: "Walls", text: "x" },
      { title: "The gate", text: "x" },
    ]);
    await expect(server.gm.arc({ action: "advance", arc: advanced, text: "The walls held a week.", outcome: "held" })).rejects.toThrow(/outcome is for the last phase: phase 1 of 2 is not/);
    await server.gm.arc({ action: "advance", arc: advanced, text: "The walls held a week." });
    await expect(server.gm.arc({ action: "advance", arc: advanced, text: "The gate broke." })).rejects.toThrow(/this is the last phase of arc .*, which names its outcomes: give outcome, one of held \(Anchorhead held\), fell \(Anchorhead fell\)/);
    await expect(server.gm.arc({ action: "advance", arc: advanced, text: "The gate broke.", outcome: "won" })).rejects.toThrow(/won is not an outcome of arc/);
    expect(await server.gm.arc({ action: "advance", arc: advanced, text: "The gate broke.", outcome: "fell" })).toContain(": Anchorhead fell");

    // 3. its days run out: the last phase's onTime, by the clock
    const timed = await write("The Long Watch", [last]);
    // the clock is shared by every test of this file: put it back after
    const was = tick;
    tick += 4 * 24 * 60 * 60 * 1000;
    await server.gm.arc({ action: "list" });
    tick = was;
    const outcomeOf = async (id: string) => (await store.getArcRun(id))?.outcome;
    expect([await outcomeOf(counted), await outcomeOf(advanced), await outcomeOf(timed)]).toEqual(["held", "fell", "fell"]);
    expect((await store.listNews()).map((h) => h.text).filter((t) => t.includes(" ended: "))).toEqual(
      expect.arrayContaining(["The last stand: all 5 raiders defeated. The Raids ended: Anchorhead held.", "The gate broke. The Siege ended: Anchorhead fell.", "The last stand is over. The Long Watch ended: Anchorhead fell."]),
    );
    // a service started again on the same store still has them
    const again = await boot(file);
    expect(await again.server.gm.arc({ action: "read", arc: counted })).toContain("ENDED WITH: Anchorhead held (held)");
    expect(await again.server.gm.arc({ action: "read", arc: timed })).toContain("ENDED WITH: Anchorhead fell (fell)");
    expect(await (await sharedStore({ file }, {})).getArcRun(advanced)).toMatchObject({ state: "ended", endCause: "last_phase", outcome: "fell" });
  });

  it("an agent's draft keeps when the arc runs, refuses a chain that loops, and the arc says it to agents; nothing starts by it until it is on the roadmap", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-when-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const phases = [{ title: "One", text: "x", days: 7 }];
    const first = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "Smugglers' Winter", summary: "S", text: "x", data: { phases, outcomes: [{ id: "driven-out", label: "Driven out" }, { id: "entrenched", label: "Entrenched" }] } }))?.[1] ?? "";
    const second = /draft (\S+) saved/.exec(
      await server.gm.draft({ kind: "arc", title: "The Reprisal", summary: "S", text: "x", starts: "2026-12-20T00:00:00Z", data: { phases, schedule: { follows: [{ arc: first, outcomes: ["driven-out"], afterDays: 3 }], players: { min: 3 } } } }),
    )?.[1] ?? "";
    expect(second).not.toBe("");
    await expect(server.gm.draft({ id: first, kind: "arc", title: "Smugglers' Winter", summary: "S", text: "x", data: { phases, outcomes: [{ id: "driven-out", label: "Driven out" }, { id: "entrenched", label: "Entrenched" }], schedule: { follows: [{ arc: second }] } } })).rejects.toThrow(
      new RegExp(`the arcs it follows come back to it: ${first} → ${second} → ${first}`),
    );
    const read = await server.gm.arc({ action: "read", arc: second });
    expect(read).toContain("WHEN IT RUNS (written with the arc; not on the roadmap: it starts only when a person starts it, or puts it on the roadmap): starts not before 2026-12-20 00:00 UTC; starts after Smugglers' Winter ended with driven-out, and 3 days more; starts at least 3 characters online, for 10 minutes");
    // nothing acts on it: approved and past its date, it has not started
    await store.setContentState(second, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const was = tick;
    tick += 10 * 24 * 60 * 60 * 1000;
    await server.gm.arc({ action: "list" });
    tick = was;
    expect(await store.getArcRun(second)).toBeUndefined();
  });

  it("a season (#191, slice 7): three linked arc drafts pass the checks and stand on the roadmap as drafts, each after the one before", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-season-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const phases = [{ title: "One", text: "x", days: 14 }];
    const outcomes = [{ id: "driven-out", label: "Driven out" }, { id: "entrenched", label: "Entrenched" }];
    // what the author is asked to do by "Write a season": one draft each, the first with its dates, each later one following the one before
    const saved = (text: string) => /draft (\S+) saved/.exec(text)?.[1] ?? "";
    const winter = saved(await server.gm.draft({ kind: "arc", title: "Smugglers' Winter", summary: "S", text: "x", starts: "2027-01-05T00:00:00Z", data: { phases, outcomes, schedule: { startBy: "2027-01-20T00:00:00Z" } } }));
    const reprisal = saved(await server.gm.draft({ kind: "arc", title: "The Reprisal", summary: "S", text: "x", data: { phases, outcomes, schedule: { follows: [{ arc: winter, outcomes: ["driven-out"], afterDays: 3 }] } } }));
    const port = saved(await server.gm.draft({ kind: "arc", title: "The Smugglers' Port", summary: "S", text: "x", data: { phases, schedule: { follows: [{ arc: reprisal }] } } }));
    expect([winter, reprisal, port].every((id) => id !== "")).toBe(true);
    const shown = roadmapBars((await roadmapArcs(store)).filter((a) => [winter, reprisal, port].includes(a.id)), Date.parse("2026-12-16T12:00:00Z"));
    expect(shown.map((b) => [b.id, b.kind]).sort()).toEqual([
      [winter, "draft"],
      [reprisal, "draft"],
      [port, "draft"],
    ].sort());
    // nothing of it runs or is on the roadmap until a person approves and arms it
    for (const id of [winter, reprisal, port]) expect(await store.getArcSchedule(id)).toBeUndefined();
  });

  it.each([
    ["world", { kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4800, z: 4100 }, "thug on naboo at -4800 4100"],
    ["lair", { kind: "lair", lair: "bantha_herd", level: 20, planet: "naboo", x: -3000, z: 3000 }, "lair bantha_herd at level 20 on naboo at -3000 3000"],
  ])("an arc's %s creatures with stock loot are refused on the roadmap, at its start, and on replay under Official (#566)", async (method, spec, where) => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-loot-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true, { ruleset: "personal", lairVerb: true });
    const store = await sharedStore({ file }, {});
    const at = "2026-12-19T12:00:00.000Z";
    const row = { ...spec, loot: " Stock " };
    const places = () => calls.filter((c) => c.method === method && c.params.action === "place");
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Raiders' Hoard", summary: "S", text: "x", data: { phases: [{ title: "The hoard", text: "x", world: [row] }] } }))?.[1] ?? "";
    expect(id).not.toBe("");
    await store.setContentState(id, "approved", "operator", at);
    // under Official the arc is refused on the roadmap and at its start, with the row named
    await store.setSetting("ruleset", "official", "operator", at);
    const named = `places creatures that drop their own loot, and Official gives only what was earned, and creatures that drop their own loot (loot=stock) are a gift: phase 1 "The hoard", world change 1: ${where}`;
    await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).rejects.toThrow(named);
    await expect(asPerson("operator", () => server.gm.arc({ action: "schedule", arc: id }))).rejects.toThrow(named);
    expect(await store.getArcSchedule(id)).toBeUndefined();
    // under Personal it starts, and its change is placed with the creatures' own loot
    await store.setSetting("ruleset", "personal", "operator", at);
    expect(await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).toContain("started: phase 1 of 1");
    await server.gm.syncWorld();
    const [change] = (await store.worldChanges()).filter((c) => c.arc === id);
    expect(change?.state).toBe("applied");
    expect(places().at(-1)?.params).toMatchObject({ loot: "stock" });
    const placedBefore = places().length;
    // the ruleset turns to Official and naboo is started again: the change is not put back, and it says why
    await store.setSetting("ruleset", "official", "operator", at);
    world.zones.naboo = "21";
    const lines = (await server.gm.syncWorld()).join("\n");
    expect(lines).toContain("not placed: Official gives only what was earned, and creatures that drop their own loot (loot=stock) are a gift. Take the loot off (loot=none), or a person changes the ruleset on the Rules page");
    expect(places()).toHaveLength(placedBefore);
    const after = await store.getWorldChange(change?.id ?? "");
    expect(after).toMatchObject({ state: "failed" });
    expect((await store.arcLog(id, 20)).map((l) => l.text).join("\n")).toContain(`NOT placed: ${where}`);
  });

  it("the schedule clock does not start an arc Official would refuse for stock loot, and starts it when the profile allows (#566)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-clock-loot-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true, { ruleset: "personal" });
    const store = await sharedStore({ file }, {});
    const at = "2026-12-19T12:00:00.000Z";
    const row = { kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4800, z: 4100, loot: "stock" };
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Raiders' Hoard", summary: "S", text: "x", data: { phases: [{ title: "The hoard", text: "x", world: [row] }] } }))?.[1] ?? "";
    expect(id).not.toBe("");
    await store.setContentState(id, "approved", "operator", at);
    expect(await asPerson("operator", () => server.gm.arc({ action: "schedule", arc: id }))).toContain("is on the roadmap");
    await store.setSetting("ruleset", "official", "operator", at);
    const named = `the arc "The Raiders' Hoard" places creatures that drop their own loot, and Official gives only what was earned`;
    const first = await server.gm.clock(Date.parse(at));
    expect(first.schedule).toEqual([]);
    expect(await store.getArcRun(id)).toBeUndefined();
    expect(await store.getArcSchedule(id)).toMatchObject({ state: "armed" });
    expect((await store.getArcSchedule(id))?.status).toContain(named);
    expect(await server.gm.arc({ action: "read", arc: id })).toContain(named);
    expect(await server.gm.arc({ action: "list" })).toContain(named);
    expect((await store.listNews()).filter((h) => h.sourceId === id)).toEqual([]);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place")).toEqual([]);
    const logOnce = (await store.arcLog(id, 20)).filter((l) => l.text.includes("waits:") && l.text.includes("drop their own loot"));
    expect(logOnce).toHaveLength(1);
    const second = await server.gm.clock(Date.parse(at) + 60_000);
    expect(second.schedule).toEqual([]);
    expect(await store.getArcRun(id)).toBeUndefined();
    expect((await store.getArcSchedule(id))?.status).toContain(named);
    expect((await store.arcLog(id, 20)).filter((l) => l.text.includes("waits:") && l.text.includes("drop their own loot"))).toHaveLength(1);
    await store.setSetting("ruleset", "personal", "operator", at);
    expect((await server.gm.clock(Date.parse(at) + 120_000)).schedule.map((m) => m.text)).toEqual(['"The Raiders\' Hoard" started by its schedule']);
    expect(await store.getArcRun(id)).toMatchObject({ state: "running" });
    expect((await store.listNews()).some((h) => h.sourceId === id && h.text.includes("The Raiders' Hoard"))).toBe(true);
  });

  it("a world change by hand whose creatures drop their own loot is put back only with a person behind it, under the ruleset in force (#566)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-hand-loot-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4800, z: 4100, loot: "stock" }));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(JSON.parse((await store.getWorldChange(id))?.spec ?? "{}")).toMatchObject({ loot: "stock", lootBy: "operator" });
    // a change kept from before, with nobody named behind its loot: not put back while the caps are held
    await store.addWorldChange({ id: "w-noperson", key: "w-noperson", kind: "npc", spec: JSON.stringify({ kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4700, z: 4000, loot: "stock" }) }, "2026-12-19T12:00:00.000Z");
    world.zones.naboo = "21";
    const lines = (await server.gm.syncWorld()).join("\n");
    expect(lines).toContain("could not place w-noperson");
    // the operator's change, with a person behind its loot, is put back on naboo's new process
    expect(calls.some((c) => c.target === "21" && c.method === "world" && c.params.action === "place" && c.params.change === id)).toBe(true);
    expect((await store.getWorldChange(id))?.state).toBe("applied");
    expect((await store.getWorldChange("w-noperson"))?.result).toContain("not placed: while the ruleset holds caps, creatures that drop their own loot wait for a person, and nobody stood behind this change when it was made");
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place" && c.params.change === "w-noperson")).toEqual([]);
  });

  it("an approved arc starts with the owner's yes, counts, advances on an outcome and ends; every agent reads its phase", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    await expect(server.gm.draft({ ...arc, data: {} })).rejects.toThrow(/an arc needs data\.phases/);
    const id = /draft (\S+) saved/.exec(await server.gm.draft(arc))?.[1] ?? "";
    await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).rejects.toThrow(/is draft: a person approves it/);
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    expect(await server.gm.arc({ action: "list" })).toContain(`${id}  "The Smuggler War"  approved, not started`);
    expect(await server.gm.lore({})).toContain(`approved, not started: The Smuggler War`);
    await expect(server.gm.arc({ action: "start", arc: id })).rejects.toThrow(/needs a person's approval/);
    await expect(server.gm.arc({ action: "count", arc: id })).rejects.toThrow(/has not been started/);

    expect(await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).toContain('started: phase 1 of 2 "The raids"');
    expect((await store.getContent(id))?.state).toBe("active");
    await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).rejects.toThrow(/already started/);
    expect(await server.gm.arc({ action: "list" })).toContain('phase 1 of 2 "The raids": 0 of 6 raiders defeated by anyone');
    expect(await server.gm.lore({})).toMatch(/ARCS\nThe Smuggler War, phase 1 of 2 "The raids": 0 of 6 raiders defeated by anyone\. Raider camps appear/);
    expect(await server.gm.situation({ player: "kira" })).toContain('arc: The Smuggler War, phase 1 of 2 "The raids"');

    expect(await server.gm.arc({ action: "count", arc: id, n: 4, text: "kira's group" })).toBe("counted: 4 of 6 raiders defeated by anyone");
    expect(await server.gm.arc({ action: "suspend", arc: id })).toContain("suspended");
    await expect(server.gm.arc({ action: "count", arc: id })).rejects.toThrow(/is suspended/);
    expect(await server.gm.lore({})).toContain("SUSPENDED, phase 1 of 2");
    expect(await server.gm.arc({ action: "resume", arc: id })).toContain("runs again");
    const moved = await server.gm.arc({ action: "count", arc: id, n: 2 });
    expect(moved).toContain('counted: 6 of 6 raiders defeated by anyone. "The Smuggler War": phase 2 of 2 "The paymaster" began');
    await expect(server.gm.arc({ action: "count", arc: id })).rejects.toThrow(/counts nothing: it ends when advanced/);
    expect(await server.gm.arc({ action: "note", arc: id, text: "Dravis was seen at the cantina." })).toBe(`noted in arc ${id}`);

    const read = await server.gm.arc({ action: "read", arc: id });
    expect(read).toContain("NOW 2. The paymaster, until advanced");
    expect(read).toContain("[count] +4 raiders defeated by anyone (4 of 6): kira's group");
    expect(read).toContain("[note] Dravis was seen at the cantina.");
    await expect(server.gm.arc({ action: "advance", arc: id })).rejects.toThrow(/why the phase is over/);
    expect(await server.gm.arc({ action: "advance", arc: id, text: "Dravis was caught." })).toBe('"The Smuggler War" ended (Dravis was caught.)');
    expect((await store.getContent(id))?.state).toBe("ended");
    expect(await server.gm.arc({ action: "list" })).toBe("(no arcs running, and none approved and waiting)");
    expect(await server.gm.arc({ action: "list", all: true })).toContain("ended");
    await expect(server.gm.arc({ action: "note", arc: id, text: "late" })).rejects.toThrow(/is ended/);
  });

  it("keeps a ledger of who took part, pays them when the phase ends, and holds a payout until the player is online", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-")), "stories.db");
    const online = ["kira"];
    const { server, calls } = await boot(file, online, false, { budgetArc: COMM_QUEST_VALUE + 500_000 });
    const store = await sharedStore({ file }, {});
    const grants = () => calls.filter((c) => c.method === "grant").map((c) => `${c.params.player}: ${c.params.kind} ${c.params.name ?? ""} ${c.params.count ?? ""}`.replace(/\s+/g, " ").trim());
    const rewards = [{ kind: "credits", count: 500 }, { kind: "static_item", name: "item_stimpack_a_02_01" }];
    await expect(server.gm.draft({ ...arc, data: { phases: [{ title: "A", text: "x", rewards: [{ kind: "gold" }] }] } })).rejects.toThrow(/phase 1 reward 1 kind must be one of/);
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ ...arc, data: { phases: [{ ...arc.data.phases[0], rewards }, arc.data.phases[1]] } }))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await expect(server.gm.chronicle({ player: "kira", action: "create", title: "Scout", text: "Look.", by: "Dravis", arc: id, tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "He calls.", message: "Go." }] })).rejects.toThrow(/is not running, so a quest cannot count for it/);
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    expect(await server.gm.arc({ action: "read", arc: id })).toContain("NOW 1. The raids, until 6 raiders defeated by anyone; pays those who took part: 500 credits, item_stimpack_a_02_01");

    // a line in the ledger needs a reason the service can see: nothing is known of kira in this phase yet
    await expect(server.gm.arc({ action: "count", arc: id, n: 4, player: "Kira", text: "the north camp" })).rejects.toThrow(/needs a person's approval: kira would be put in the ledger of "The Smuggler War" for phase 1 and paid 500 credits, item_stimpack_a_02_01 when it ends, and this server knows of nothing kira did in that phase/);
    expect((await store.getArcRun(id))?.count).toBe(0);
    // the game reports a raider of her scene defeated: now the count is hers
    await store.addEvents([{ ts: new Date(tick).toISOString(), type: "scene", player: "kira", scene: "raid-1", actor: "501", kind: "defeated", raw: "{}" }]);
    expect(await server.gm.arc({ action: "count", arc: id, n: 4, player: "Kira", text: "the north camp" })).toBe("counted: 4 of 6 raiders defeated by anyone");
    await expect(server.gm.arc({ action: "credit", arc: id })).rejects.toThrow(/credit needs player/);
    // nothing is known of tobin either: only a person puts him in
    await expect(server.gm.arc({ action: "credit", arc: id, player: "tobin", text: "carried the warning" })).rejects.toThrow(/this server knows of nothing tobin did in that phase/);
    expect(await asPerson("operator", () => server.gm.arc({ action: "credit", arc: id, player: "tobin", text: "carried the warning" }))).toBe('tobin is in the ledger for phase 1 "The raids"; they are paid when it ends');
    expect(await server.gm.arc({ action: "read", arc: id })).toContain("IN THE LEDGER FOR THIS PHASE: tobin, kira");

    // a quest written for the arc: completing it is taking part
    await server.gm.chronicle({ player: "vess", action: "create", title: "Scout", text: "Look.", by: "Dravis", arc: id, tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "He calls.", message: "Go." }] });
    const done = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "vess", oid: "700", kind: "complete", title: "Scout" };
    await server.gm.gameEvents([{ ...done, raw: JSON.stringify(done) }]);
    expect(grants()).toEqual([]);

    expect(await server.gm.arc({ action: "count", arc: id, n: 2, player: "kira" })).toContain('phase 2 of 2 "The paymaster" began');
    await server.gm.payPending();
    // only kira is online: she is paid now, the others at their next login
    expect(grants()).toEqual(["kira: credits 500", "kira: static_item item_stimpack_a_02_01 1"]);
    expect(await server.gm.playerHistory({ arc: id })).toContain('phase 1 "The raids": kira (6), vess, tobin; payouts: 1 settled, 2 waiting for the player to be online');
    expect(await server.gm.playerHistory({ arc: id })).toContain('phase 2 "The paymaster": nobody in the ledger');
    const kira = await server.gm.playerHistory({ player: "Kira" });
    expect(kira).toContain(`${id} phase 1: counted 6`);
    expect(kira).toMatch(new RegExp(`${id} phase 1: settled .*: 500 credits paid, item_stimpack_a_02_01 paid`));
    expect(await server.gm.playerHistory({ player: "tobin" })).toContain(`${id} phase 1: waiting until they are online`);
    expect(await server.gm.playerHistory({ player: "vess" })).toContain(`${id} phase 1: took part`);

    online.push("tobin");
    const login = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Tobin", oid: "2", scene: "tatooine" };
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    expect(grants().slice(2)).toEqual(["tobin: credits 500", "tobin: static_item item_stimpack_a_02_01 1"]);
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    await server.gm.payPending();
    expect(grants()).toHaveLength(4);
    const read = await server.gm.arc({ action: "read", arc: id });
    expect(read).toContain("[ledger] phase 1: 3 took part; 3 payout(s) queued, paid to each when they are online");
    expect(read).toContain("[payout] tobin, for phase 1: 500 credits paid, item_stimpack_a_02_01 paid");
    expect((await store.payouts({ arc: id, pending: true })).map((x) => x.player)).toEqual(["vess"]);
    await expect(server.gm.playerHistory({})).rejects.toThrow(/player must be a character's first name/);
    await expect(server.gm.playerHistory({ arc: "missing-0000" })).rejects.toThrow(/no arc/);
  });

  it("pays each character of a phase inside the reward table for their level, and the record says what was cut (#268)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-")), "stories.db");
    const { server, calls, levels } = await boot(file, ["kira", "tobin", "vess"]);
    levels.kira = 5;
    levels.tobin = 90;
    const store = await sharedStore({ file }, {});
    const grants = () => calls.filter((c) => c.method === "grant").map((c) => `${c.params.player}: ${c.params.kind} ${c.params.name ?? ""} ${c.params.count ?? ""}`.replace(/\s+/g, " ").trim());
    // 20,000 credits and 5,000 experience: inside the table at level 90 (30,579 and 142,005), far above it at level 5 (1,335 and 1,040)
    const rewards = [{ kind: "credits", count: 20_000 }, { kind: "xp", name: "quest_combat", count: 5_000 }, { kind: "static_item", name: "item_stimpack_a_02_01" }];
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ ...arc, data: { phases: [{ ...arc.data.phases[0], rewards }, arc.data.phases[1]] } }))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    for (const player of ["kira", "tobin"]) await asPerson("operator", () => server.gm.arc({ action: "credit", arc: id, player, text: "held the farm" }));
    await asPerson("operator", () => server.gm.arc({ action: "advance", arc: id, text: "The farm held." }));
    await server.gm.payPending();
    expect(grants().filter((g) => g.startsWith("kira"))).toEqual(["kira: credits 1335", "kira: xp quest_combat 1040", "kira: static_item item_stimpack_a_02_01 1"]);
    expect(grants().filter((g) => g.startsWith("tobin"))).toEqual(["tobin: credits 20000", "tobin: xp quest_combat 5000", "tobin: static_item item_stimpack_a_02_01 1"]);
    const read = await server.gm.arc({ action: "read", arc: id });
    expect(read).toContain("[payout] kira, for phase 1: 1335 credits paid, 1040 quest_combat xp paid, item_stimpack_a_02_01 paid, cut to the reward table for level 5: 18,665 of 20,000 credits not paid: the reward table allows 1,335 at level 5; 3,960 of 5,000 experience not paid: the reward table allows 1,040 at level 5");
    expect(read).toContain("[payout] tobin, for phase 1: 20000 credits paid, 5000 quest_combat xp paid, item_stimpack_a_02_01 paid");
    expect(read).not.toMatch(/tobin, for phase 1:.*cut/);
    // the Given page's record names the cut on each gift that was cut
    const given = await store.gifts({ player: "kira" });
    expect(given.map((g) => `${g.kind} ${g.amount} ${g.text}`)).toContain("credits 1335 phase 1, cut to the reward table for level 5");
    expect((await store.gifts({ player: "tobin" })).every((g) => g.text === "phase 1")).toBe(true);
  });

  it("cancels only with the owner's yes, and refuses what is not an arc", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft(arc))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    await expect(server.gm.arc({ action: "cancel", arc: id })).rejects.toThrow(/needs a person's approval/);
    expect(await asPerson("operator", () => server.gm.arc({ action: "cancel", arc: id, text: "the owner changed their mind" }))).toContain("cancelled");
    expect(await store.getArcRun(id)).toMatchObject({ state: "cancelled" });
    const theme = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "theme", title: "Dust", summary: "Dust everywhere.", text: "Dust." }))?.[1] ?? "";
    await expect(server.gm.arc({ action: "read", arc: theme })).rejects.toThrow(/no arc/);
    await expect(server.gm.arc({ action: "read", arc: "missing-0000" })).rejects.toThrow(/no arc/);
  });
});

// An arc's phase names its playable stories (#497): finishing one puts the character in the ledger by rule, and a phase
// that counts by them ends on its count with nobody calling arc action=count.
describe("an arc's phase and its playable stories", () => {
  const crate = {
    kind: "story",
    title: "The Lost Crate",
    summary: "Dravis lost a crate at the starport.",
    text: "Dravis wants his crate found.",
    data: { by: "Dravis", quests: [{ title: "The Lost Crate", text: "Dravis lost a crate.", steps: [{ kind: "go", title: "To the starport", text: "Look at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" }], rewards: [] }] },
  };
  const crates = (stories: string[], more: Record<string, unknown> = {}) => ({
    kind: "arc",
    title: "The Missing Crates",
    summary: "Crates go missing at the starport.",
    text: "Somebody takes the crates.",
    data: { phases: [{ title: "The crates", text: "Crates go missing. Start their story for whoever asks.", count: 2, counts: "characters who found a crate", countBy: "story", stories, rewards: [{ kind: "credits", count: 300 }] }, { title: "After", text: "It is quiet.", days: 3 }] },
    ...more,
  });
  const quest = (player: string, oid: string, kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player, oid, kind, title: "The Lost Crate", tasks: 1, ...extra };
    return { ...raw, raw: JSON.stringify(raw) };
  };

  it("ends the phase when two characters finished its story, with nobody counting; both are in the ledger and paid; the same one twice counts once", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-story-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira", "tobin"], true);
    world.manyQuests = true;
    const store = await sharedStore({ file }, {});
    const grants = () => calls.filter((c) => c.method === "grant").map((c) => `${c.params.player}: ${c.params.kind} ${c.params.count ?? ""}`.trim());
    const story = /draft (\S+) saved/.exec(await server.gm.draft(crate))?.[1] ?? "";
    // a phase names only an approved playable story of the lore
    await expect(server.gm.draft(crates([story]))).rejects.toThrow(/names the story .*, which is draft: a person approves it on the Server lore page first/);
    await expect(server.gm.draft(crates(["no-such-story"]))).rejects.toThrow(/names the story no-such-story, which is not in the lore/);
    await store.setContentState(story, "approved", "operator", "2026-12-16T12:00:00.000Z");
    // nor one played outside where the arc applies
    await expect(server.gm.draft(crates([story], { planets: ["naboo"] }))).rejects.toThrow(/which is played on tatooine, outside where the arc applies \(naboo\)/);
    const arc = /draft (\S+) saved/.exec(await server.gm.draft(crates([story])))?.[1] ?? "";
    await store.setContentState(arc, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc }));

    // told: an agent starts the phase's story where it would write a quest of its own
    expect(await server.gm.situation({ player: "kira" })).toContain(`Its stories: "The Lost Crate" (${story}); story action=start plan=<id> player=<name> starts one, and finishing it puts the character in the ledger and counts.`);
    expect(await server.gm.arc({ action: "read", arc })).toContain(`until 2 characters who found a crate (counted by its stories)`);
    // its count is the service's: an agent cannot move it
    await expect(server.gm.arc({ action: "count", arc, player: "kira" })).rejects.toThrow(/counts by its stories: each character's first finished story of the phase counts one/);

    // kira finishes it: in the ledger, counted one
    await server.gm.story({ action: "start", plan: story, player: "kira" });
    await server.gm.gameEvents([quest("kira", "700", "task", { task: 1 }), quest("kira", "700", "complete")]);
    expect(await store.getArcRun(arc)).toMatchObject({ phase: 0, count: 1 });
    // and again: once for a character and story
    await server.gm.story({ action: "start", plan: story, player: "kira" });
    await server.gm.gameEvents([quest("kira", "701", "task", { task: 1 }), quest("kira", "701", "complete")]);
    expect(await store.getArcRun(arc)).toMatchObject({ phase: 0, count: 1 });
    // tobin finishes it: the second, and the phase ends by rule
    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: story, player: "tobin" }))?.[1] ?? "";
    await server.gm.gameEvents([quest("tobin", "702", "task", { task: 1 }), quest("tobin", "702", "complete")]);
    expect(await store.getArcRun(arc)).toMatchObject({ phase: 1, count: 0 });
    expect(await server.gm.story({ action: "read", story: run })).toContain(`tobin finished it: in the ledger of "The Missing Crates" for phase 1, counted (2). "The Missing Crates": phase 2 of 2 "After" began (2 of 2 characters who found a crate)`);
    expect((await store.participation({ arc, phase: 0 })).map((r) => `${r.player} ${r.what}`).sort()).toEqual(["kira quest", "tobin quest"]);
    await server.gm.payPending();
    expect(grants().sort()).toEqual(["kira: credits 300", "tobin: credits 300"]);
    expect(await server.gm.playerHistory({ arc })).toContain('phase 1 "The crates": tobin, kira; payouts: 2 settled');
  });

  it("holds a story of a phase to who the arc is for, at its start and at its end", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-story-")), "stories.db");
    const { server, world } = await boot(file, ["kira", "tobin"], true);
    world.manyQuests = true;
    world.sides.set("kira", "Rebel");
    world.sides.set("tobin", "Imperial");
    const store = await sharedStore({ file }, {});
    const story = /draft (\S+) saved/.exec(await server.gm.draft(crate))?.[1] ?? "";
    await store.setContentState(story, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const arc = /draft (\S+) saved/.exec(await server.gm.draft(crates([story], { sides: ["rebel"] })))?.[1] ?? "";
    await store.setContentState(arc, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc }));
    // tobin is imperial: the story of a phase of an arc for rebels does not start for him
    await expect(server.gm.story({ action: "start", plan: story, player: "tobin" })).rejects.toThrow(/tobin is imperial, not side rebel: the arc "The Missing Crates" is for side rebel\. The story was not started\./);
    // a run already in play when he changed sides finishes, and writes no line
    world.sides.set("tobin", "Rebel");
    await server.gm.story({ action: "start", plan: story, player: "tobin" });
    world.sides.set("tobin", "Imperial");
    await server.gm.gameEvents([quest("tobin", "700", "task", { task: 1 }), quest("tobin", "700", "complete")]);
    expect(await store.participation({ arc, phase: 0 })).toEqual([]);
    expect(await store.getArcRun(arc)).toMatchObject({ count: 0 });
    expect(await server.gm.arc({ action: "read", arc })).toContain("tobin finished the story");
    // kira is a rebel: in
    await server.gm.story({ action: "start", plan: story, player: "kira" });
    await server.gm.gameEvents([quest("kira", "701", "task", { task: 1 }), quest("kira", "701", "complete")]);
    expect((await store.participation({ arc, phase: 0 })).map((r) => r.player)).toEqual(["kira"]);
    // the story is archived while the arc runs: the arc's read says so, and it is no longer offered
    await store.setContentState(story, "archived", "operator", "2026-12-16T12:30:00.000Z");
    expect(await server.gm.arc({ action: "read", arc })).toContain(`STORY NOT IN THE LORE: phase 1 "The crates" names ${story} ("The Lost Crate"), which is archived, not in the lore.`);
    expect(await server.gm.situation({ player: "kira" })).not.toContain("Its stories");
  });
});

describe("the news", () => {
  const arc = {
    kind: "arc",
    title: "The Smuggler War",
    summary: "Someone is paying raiders to bleed the farms.",
    text: "A rival smuggler, Dravis, wants the moisture farmers gone.",
    data: {
      phases: [
        { title: "The raids", text: "Raider camps appear around Anchorhead.", count: 6, counts: "raider camps cleared", world: [{ kind: "npc", mobile: "tusken_raider", planet: "tatooine", x: 60, z: -5100, count: 3 }] },
        { title: "The paymaster", text: "Dravis is known. He hides in Mos Eisley." },
      ],
    },
  };
  async function running(more: Record<string, unknown> = {}) {
    const file = join(mkdtempSync(join(tmpdir(), "swg-news-")), "stories.db");
    const game = await boot(file, ["kira", "tobin"], false, more);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await game.server.gm.draft(arc))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => game.server.gm.arc({ action: "start", arc: id }));
    return { ...game, store, id, gm: game.server.gm };
  }
  const texts = async (store: Awaited<ReturnType<typeof sharedStore>>) => (await store.listNews()).map((h) => h.text).reverse();

  it("an arc's start, half its count and each phase's end are headlines; the situation report and news tell them", async () => {
    const { gm, store, id } = await running();
    expect(await texts(store)).toEqual(["The Smuggler War has begun: The raids."]);
    await asPerson("operator", () => gm.arc({ action: "count", arc: id, n: 2, player: "Kira" }));
    expect(await texts(store)).toHaveLength(1);
    await asPerson("operator", () => gm.arc({ action: "count", arc: id, n: 1, player: "tobin" }));
    await gm.arc({ action: "count", arc: id, n: 1 });
    expect((await texts(store)).slice(1)).toEqual(["The Smuggler War: 3 of 6 raider camps cleared."]);
    // the count is reached: the phase ends, and those in its ledger are named
    await gm.arc({ action: "count", arc: id, n: 2 });
    expect((await texts(store)).slice(2)).toEqual(["The raids: all 6 raider camps cleared. Kira and Tobin took part. Next in The Smuggler War: The paymaster."]);
    // an outcome ends the last phase: the words that were given are the news
    await gm.arc({ action: "advance", arc: id, text: "dravis was caught at the cantina" });
    expect((await texts(store)).slice(3)).toEqual(["Dravis was caught at the cantina. The Smuggler War is over."]);
    expect((await store.listNews()).every((h) => h.planet === "tatooine" && h.sourceKind === "arc" && h.sourceId === id)).toBe(true);

    // an agent that only looks at the situation sees the edition of the planet the character is on, newest first
    const situation = await gm.situation({ player: "kira" });
    expect(situation).toMatch(/IN FORCE on tatooine \(lore has the rest; what applies only elsewhere is left out\)\nnews: Dravis was caught at the cantina\. The Smuggler War is over\.\nnews: The raids: all 6 raider camps cleared\./);
    const read = await gm.news({ action: "read", planet: "tatooine" });
    expect(read).toContain("Tatooine NewsNet: what a player on tatooine reads, newest first");
    expect(read).toMatch(new RegExp(`n-[a-z0-9]{8}  The Smuggler War has begun: The raids\\.  \\(made by rule from the arc ${id}; news until 2026-12-\\d\\d\\)`));
    expect(await gm.news({})).toContain("TATOOINE (only in this planet's edition)");
  });

  it("with names off, those who took part are described by what they are", async () => {
    const { gm, store, id } = await running({ newsNames: false });
    await asPerson("operator", () => gm.arc({ action: "count", arc: id, n: 1, player: "Kira" }));
    await asPerson("operator", () => gm.arc({ action: "credit", arc: id, player: "tobin", text: "carried the message" }));
    await gm.arc({ action: "advance", arc: id, text: "The camps are burnt out." });
    expect((await texts(store)).at(-1)).toBe("The camps are burnt out. A smuggler and a medic took part. Next in The Smuggler War: The paymaster.");
    // the switch on the News page wins over the configuration
    await store.kvSet("news:names", "on");
    await asPerson("operator", () => gm.arc({ action: "credit", arc: id, player: "kira" }));
    await gm.arc({ action: "advance", arc: id, text: "Dravis fled the planet." });
    expect((await texts(store)).at(-1)).toBe("Dravis fled the planet. Kira took part. The Smuggler War is over.");
  });

  it("a headline is written for a planet or for everywhere, and taken out; it stops being news when its days are over", async () => {
    const { server } = await boot();
    const add = (p: Record<string, unknown>) => asPerson("operator", () => server.gm.news({ action: "add", ...p }));
    expect(await server.gm.news({})).toBe("(no news: nothing an arc or a story did lately, and nothing written by hand)");
    // an agent's own words do not reach every player unread
    await expect(server.gm.news({ action: "add", text: "The fair is cancelled." })).rejects.toThrow(/needs a person's approval: a headline is read by every player on every planet, from characters and on NewsNet: "The fair is cancelled\."/);
    expect(await server.gm.news({})).toContain("(no news");
    const added = await add({ planet: "Naboo", text: "The lanterns of the harvest fair were lit\non the palace plaza.", days: 1 });
    const id = /headline (n-[a-z0-9]{8}) is published on naboo, news for 1 day\(s\): The lanterns of the harvest fair were lit on the palace plaza\./.exec(added)?.[1] ?? "";
    expect(id).not.toBe("");
    const all = /headline (n-[a-z0-9]{8}) is published everywhere, news for 7 day/.exec(await add({ text: "Fuel is dear at every starport." }))?.[1] ?? "";
    expect(await server.gm.news({ planet: "naboo" })).toMatch(/Fuel is dear at every starport\.  \(written by an agent; news until 2026-12-\d\d\)\nn-[a-z0-9]{8}  The lanterns/);
    expect(await server.gm.news({ planet: "tatooine" })).not.toContain("lanterns");
    // the report of a character on tatooine has the headline for everywhere only
    const situation = await server.gm.situation({ player: "kira" });
    expect(situation).toContain("news: Fuel is dear at every starport.");
    expect(situation).not.toContain("lanterns");

    await expect(add({ text: "x".repeat(201) })).rejects.toThrow(/1 to 200 characters/);
    await expect(add({ text: "A headline.", planet: "the moon!" })).rejects.toThrow(/a planet's name/);
    await expect(server.gm.news({ action: "remove", id: "n-00000000" })).rejects.toThrow(/no headline n-00000000/);
    expect(await server.gm.news({ action: "remove", id: all })).toBe(`headline ${all} removed: Fuel is dear at every starport.`);
    expect(await server.gm.news({ planet: "tatooine" })).toContain("(no news on tatooine");

    // a day and more later the lanterns are no longer news
    const before = tick;
    tick += 25 * 60 * 60 * 1000;
    expect(await server.gm.news({ planet: "naboo" })).toContain("(no news on naboo");
    tick = before;
  });

  it("news action=read calls a headline the resource report made by rule what it is, not an agent's (#447)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-news-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    await store.addNews({ id: "n-res00001", text: "Aseukav, a Nabooian Avian Meat, is gone from Naboo.", planet: "naboo", sourceKind: "resources", sourceId: "Aseukav", key: "resources:aseukav:end", expires: "2099-01-01T00:00:00.000Z" }, "2026-12-16T12:00:00.000Z");
    const read = await server.gm.news({ planet: "naboo" });
    expect(read).toContain("n-res00001  Aseukav, a Nabooian Avian Meat, is gone from Naboo.  (made by rule from the resource report, about Aseukav; news until 2099-01-01)");
    expect(read).not.toContain("written by an agent");
  });

  it("each planet's edition is sent with bridge 9's ttl, again when it changes, after the game restarts and before the ttl runs out", async () => {
    const { server, calls, cluster, world } = await boot(undefined, ["kira"], false, { bridge9: true });
    const sent = () => calls.filter((c) => c.method === "news").map((c) => `${c.target} ${c.params.action} ${c.params.scene}${c.params.text ? `: ${c.params.title} | ${c.params.text} (ttl ${c.params.ttl})` : ""}`);
    // no news: each planet is asked once what it holds; neither holds an edition, so nothing is cleared
    expect(await server.gm.syncNews()).toEqual([]);
    expect(sent()).toEqual(["10 get naboo", "13 get tatooine"]);
    expect(await server.gm.syncNews()).toEqual([]);
    expect(sent()).toHaveLength(2);

    const add = (p: Record<string, unknown>) => asPerson("operator", () => server.gm.news({ action: "add", ...p }));
    const id = /headline (\S+) is published/.exec(await add({ planet: "naboo", text: "The fair opens in Theed." }))?.[1] ?? "";
    await server.gm.syncNews();
    expect(sent().slice(2)).toEqual([`10 set naboo: Naboo NewsNet | The fair opens in Theed. (ttl ${NEWS_TTL_S})`]);
    // the game shows it until its own clock passes the ttl
    expect(world.news.get("10")?.until).toBe(world.clock + NEWS_TTL_S);
    expect(await server.gm.syncNews()).toEqual([]);
    expect(sent()).toHaveLength(3);

    await add({ text: "Fuel is dear at every starport." });
    await server.gm.syncNews();
    expect(sent().slice(3)).toEqual([`10 set naboo: Naboo NewsNet | Fuel is dear at every starport.\n\nThe fair opens in Theed. (ttl ${NEWS_TTL_S})`, `13 set tatooine: Tatooine NewsNet | Fuel is dear at every starport. (ttl ${NEWS_TTL_S})`]);

    // the game restarted: it kept nothing, so every planet is sent its edition again
    cluster.startedAt = "2026-12-16T09:00:00.000000000Z";
    expect(await server.gm.syncNews()).toEqual(["naboo: the edition was sent to its terminals", "tatooine: the edition was sent to its terminals"]);
    expect(sent()).toHaveLength(7);

    // the same edition is sent again before its ttl runs out, three times within it
    expect(NEWS_RESEND_MS * 3).toBeLessThanOrEqual(NEWS_TTL_S * 1000);
    const T0 = tick;
    try {
      tick = T0 + NEWS_RESEND_MS - 60_000;
      expect(await server.gm.syncNews()).toEqual([]);
      tick = T0 + NEWS_RESEND_MS;
      expect(await server.gm.syncNews()).toEqual(["naboo: the edition was sent to its terminals", "tatooine: the edition was sent to its terminals"]);
      expect(sent()).toHaveLength(9);
    } finally {
      tick = T0;
    }

    // a headline is taken out: the planet that still has news is sent the new edition
    await server.gm.news({ action: "remove", id });
    await server.gm.syncNews();
    expect(sent().slice(9)).toEqual([`10 set naboo: Naboo NewsNet | Fuel is dear at every starport. (ttl ${NEWS_TTL_S})`]);
    const last = (await server.gm.news({})).match(/n-[a-z0-9]{8}/)?.[0] ?? "";
    await server.gm.news({ action: "remove", id: last });
    await server.gm.syncNews();
    expect(sent().slice(10)).toEqual(["10 clear naboo", "13 clear tatooine"]);
    expect(await server.gm.syncNews()).toEqual([]);
    expect(world.news.size).toBe(0);
  });

  it("each run of a planet's server is asked once what it holds, and an edition this service does not hold is cleared, also on a planet that comes up later", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], false, { bridge9: true });
    const sent = () => calls.filter((c) => c.method === "news").map((c) => `${c.target} ${c.params.action} ${c.params.scene}`);
    // an edition an earlier run of the service left on naboo; tatooine is down at the start
    world.news.set("10", { title: "Naboo NewsNet", text: "Old news.", until: world.clock + 600, stamp: "" });
    delete world.zones.tatooine;
    expect(await server.gm.syncNews()).toEqual(["naboo: an edition this service does not hold was cleared, its terminals show the game's own headline"]);
    expect(sent()).toEqual(["10 get naboo", "10 clear naboo"]);
    expect(await server.gm.syncNews()).toEqual([]);
    expect(sent()).toHaveLength(2);

    // tatooine comes up later, holding an edition of its own: it is asked and cleared too, once
    world.zones.tatooine = "23";
    world.news.set("23", { title: "Tatooine NewsNet", text: "Old news.", until: world.clock + 600, stamp: "" });
    expect(await server.gm.syncNews()).toEqual(["tatooine: an edition this service does not hold was cleared, its terminals show the game's own headline"]);
    expect(sent().slice(2)).toEqual(["23 get tatooine", "23 clear tatooine"]);
    expect(await server.gm.syncNews()).toEqual([]);
    expect(sent()).toHaveLength(4);
    expect(world.news.size).toBe(0);

    // an edition whose ttl the game's own clock has passed is over: the planet is asked and left alone
    world.zones.tatooine = "24";
    world.news.set("24", { title: "Tatooine NewsNet", text: "Old news.", until: world.clock + 60, stamp: "" });
    world.clock += 60;
    expect(await server.gm.syncNews()).toEqual([]);
    expect(sent().slice(4)).toEqual(["24 get tatooine"]);
  });

  it("a planet switched off is cleared while its zone is up, and not while the zone is down", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-news-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], false, { bridge9: true });
    const store = await sharedStore({ file }, {});
    const sent = () => calls.filter((c) => c.method === "news").map((c) => `${c.target} ${c.params.action} ${c.params.scene}`);
    await asPerson("operator", () => server.gm.news({ action: "add", text: "Fuel is dear at every starport." }));
    await server.gm.syncNews();
    expect(sent()).toEqual(["10 set naboo", "13 set tatooine"]);

    // switched off while up: its terminals go back to the game's headline
    await store.kvSet("zones:off", JSON.stringify(["naboo"]));
    await server.gm.zonesChanged();
    await server.gm.syncNews();
    expect(sent().slice(2)).toEqual(["10 clear naboo"]);

    // down, and switched off: nothing is tried
    delete world.zones.naboo;
    await server.gm.zonesChanged();
    await server.gm.syncNews();
    expect(sent()).toHaveLength(3);

    // up again, still switched off: the new run is asked, holds nothing, and nothing is sent
    world.zones.naboo = "21";
    await server.gm.zonesChanged();
    await server.gm.syncNews();
    expect(sent().slice(3)).toEqual(["21 get naboo"]);
    expect(sent().filter((line) => line.startsWith("13 clear"))).toEqual([]);
  });

  it("a stop clears each planet that is up by one deadline from the signal, logs each line, and then exits", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], false, { bridge9: true });
    const steps: string[] = [];
    const cleared = () => calls.filter((c) => c.method === "news" && c.params.action === "clear").map((c) => `${c.target} ${c.params.scene}`);
    await asPerson("operator", () => server.gm.news({ action: "add", text: "Fuel is dear at every starport." }));
    await server.gm.syncNews();
    delete world.zones.naboo;
    await gracefulStop({ waitMs: NEWS_CLEAR_WAIT_MS, clear: (signal, deadline) => server.gm.clearNews(signal, deadline), close: () => void steps.push("close"), log: (line) => void steps.push(line), exit: (code) => void steps.push(`exit ${code} after ${cleared().join(", ")}`) });
    expect(steps).toEqual(["close", "news: tatooine: the edition was cleared, its terminals show the game's own headline", "exit 0 after 13 tatooine"]);
    // stopped: nothing is sent any more
    await asPerson("operator", () => server.gm.news({ action: "add", text: "The fair opens in Theed." }));
    expect(await server.gm.syncNews()).toEqual([]);
    expect(calls.filter((c) => c.method === "news")).toHaveLength(3);
  });

  it("a stop exits by its deadline when the game does not answer, and logs every planet it did not clear", async () => {
    const { server, cluster } = await boot(undefined, ["kira"], false, { bridge9: true });
    await asPerson("operator", () => server.gm.news({ action: "add", text: "Fuel is dear at every starport." }));
    await server.gm.syncNews();
    const held: string[] = [];
    (cluster as FakeContainer).holdExec = (cmd) => {
      const line = cmd[5] ?? "";
      if (!line.includes("gm_bridge news")) return false;
      held.push(line);
      return true;
    };
    const steps: string[] = [];
    const started = Date.now();
    await gracefulStop({ waitMs: 1000, clear: (signal, deadline) => server.gm.clearNews(signal, deadline), close: () => undefined, log: (line) => void steps.push(line), exit: () => void steps.push("exit") });
    expect(Date.now() - started).toBeLessThan(1000 + STOP_GRACE_MS + 500);
    expect(held.some((line) => line.includes("action=clear"))).toBe(true);
    expect(steps).toEqual([
      `news: naboo: not cleared (the game did not answer in time); its edition ends by itself within ${NEWS_TTL_S / 60} minutes`,
      `news: tatooine: not cleared (the stop ran out of time); its edition ends by itself within ${NEWS_TTL_S / 60} minutes`,
      "exit",
    ]);
  }, 20_000);

  it("a stop ends a send under way and spends what is left of its deadline on the clears", async () => {
    const { server, calls, cluster } = await boot(undefined, ["kira"], false, { bridge9: true });
    // the game takes the set and never answers it
    const held: string[] = [];
    (cluster as FakeContainer).holdExec = (cmd) => {
      const line = cmd[5] ?? "";
      if (!line.includes("gm_bridge news") || !line.includes("action=set")) return false;
      held.push(line);
      return true;
    };
    await asPerson("operator", () => server.gm.news({ action: "add", text: "Fuel is dear at every starport." }));
    // the headline's own send is under way, and held
    const sending = server.gm.syncNews();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(held).toHaveLength(1);
    const steps: string[] = [];
    const started = Date.now();
    await gracefulStop({ waitMs: 2000, clear: (signal, deadline) => server.gm.clearNews(signal, deadline), close: () => undefined, log: (line) => void steps.push(line), exit: () => void steps.push("exit") });
    expect(Date.now() - started).toBeLessThan(2000);
    await sending;
    // the set was given up, and both planets were cleared in the time that was left
    expect(held).toHaveLength(1);
    expect(calls.filter((c) => c.method === "news").map((c) => `${c.target} ${c.params.action}`)).toEqual(["10 clear", "13 clear"]);
    expect(steps).toEqual(["news: naboo: the edition was cleared, its terminals show the game's own headline", "news: tatooine: the edition was cleared, its terminals show the game's own headline", "exit"]);
  }, 20_000);

  it("a stop that clears nothing says why", async () => {
    const quiet = await boot(undefined, ["kira"], false);
    await quiet.server.gm.syncNews();
    expect(await quiet.server.gm.clearNews()).toEqual(["no planet that is up holds an edition: nothing to clear"]);
    const lines: string[] = [];
    await gracefulStop({ waitMs: 1000, close: () => undefined, log: (line) => void lines.push(line), exit: () => void lines.push("exit") });
    expect(lines).toEqual(["news: this service has no game: nothing to clear", "exit"]);
  });

  it("a game before bridge 10 is neither sent the news nor cleared: the sentence that names both bridges says why", async () => {
    for (const old of [{ bridge0: true }, { helloBridge: 9 }]) {
      const { server, calls } = await boot(undefined, ["kira"], false, old);
      await asPerson("operator", () => server.gm.news({ action: "add", text: "Fuel is dear at every starport." }));
      const synced = await server.gm.syncNews();
      const cleared = await server.gm.clearNews();
      expect(calls.filter((c) => c.method === "news")).toEqual([]);
      expect([...synced, ...cleared].join("\n")).toMatch(/this service speaks GM bridge 10; the game runs bridge (0 \(no hello\)|9): install the bridge release gm-bridge-10/);
    }
  });
});

describe("a playable story", () => {
  const story = {
    kind: "story",
    title: "What Pell Owes",
    summary: "A debt, a talk that turns into an ambush, a letter.",
    text: "Dravis wants his money back from Pell. Pell pretends to be sorry, laughs, and eight of his men jump out. On his body there is a letter.",
    data: {
      by: "Dravis",
      level: 30,
      quests: [
        {
          title: "What Pell Owes",
          text: "Dravis wants his money. Pell was last seen at the cantina in Mos Eisley.",
          steps: [
            { kind: "message", title: "Dravis calls", text: "Hear what Dravis wants.", message: "Pell owes me four thousand. Find him." },
            {
              kind: "scene",
              title: "Pell at the cantina",
              text: "Find Pell outside the cantina.",
              planet: "tatooine",
              x: 3470,
              z: -4850,
              place: "The cantina",
              cast: [
                { id: "pell", creature: "smuggler", name: "Pell", fights: true },
                { id: "thugs", creature: "thug", name: "one of Pell's men", count: 8, fights: true, enters: "ambush" },
              ],
              beats: [{ actor: "pell", say: "You. Dravis sent you, did he?" }, { wait: 3 }, { actor: "pell", say: "I am sorry. Truly." }, { actor: "pell", emote: "laugh" }, { narrate: "He is laughing." }, { ambush: "thugs" }, { actor: "thugs", say: "Take the offworlder!" }],
            },
            { kind: "find", title: "What he carried", text: "Search what Pell dropped.", planet: "tatooine", x: 3472, z: -4853, place: "Outside the cantina", thing: { name: "A folded letter", text: "A letter, never sent.", letter: "If you read this, I did not get away. Forget the money." } },
            { kind: "hunt", title: "The rest of them", text: "Pell's crew camp north of town.", planet: "tatooine", x: 3600, z: -4300, place: "Pell's camp", creature: "thug", count: 6 },
            { kind: "go", title: "Back to Dravis", text: "Report at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" },
          ],
          rewards: [{ kind: "credits", count: 4000 }],
        },
      ],
    },
  };
  const quest = (kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind, title: "What Pell Owes", tasks: 6, ...extra };
    return { ...raw, raw: JSON.stringify(raw) };
  };
  const until = async (ok: () => Promise<boolean>) => {
    for (let i = 0; i < 400 && !(await ok()); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await ok()).toBe(true);
  };

  it("is refused while it names what the game does not have, and saved once, not twice", async () => {
    const { server } = await boot();
    const broken = structuredClone(story);
    (broken.data.quests[0]!.steps[3] as { creature: string }).creature = "crime_lord";
    (broken.data.quests[0]!.steps[4] as { planet: string }).planet = "dantooine";
    broken.data.quests[0]!.rewards = [{ kind: "static_item", name: "item_made_up" } as never];
    const refused = await server.gm.draft(broken).catch((e: Error) => e.message);
    expect(refused).toContain("the story is not complete: it names something this game does not have, a place where no player can stand, or a reward above the table for its level (level 1 when it names none). Nothing was saved.");
    expect(refused).toContain('the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard.');
    expect(refused).toContain('the game has no item named "item_made_up".');
    expect(await server.gm.lore({ kind: "story", drafts: true })).toBe("(no story in the lore or in draft)");
    // what the plan itself cannot say is refused before the game is asked
    await expect(server.gm.draft({ ...story, data: { quests: [{ title: "T", text: "x", steps: [{ kind: "go", title: "A", text: "x", planet: "tatooine", x: 12345, z: 67890, place: "Nowhere" }] }] } })).rejects.toThrow(/the story is not complete\. 2 things are wrong:\n1\. quest 1 step 1 x: a whole number from -8000 to 8000/);

    const saved = await server.gm.draft(story);
    expect(saved).toContain("Every creature, item, relic and planet in it was checked against the game.");
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    await expect(server.gm.draft(story)).rejects.toThrow(new RegExp(`a draft called "What Pell Owes" already exists: ${id}\\. To change it, send it again with id=${id}`));
    expect(await server.gm.draft({ ...story, id, summary: "A debt and a letter." })).toContain("version 2");
  });

  it("a story that says its level is refused when it pays above the reward table there (#112)", async () => {
    const { server } = await boot();
    const levelled = (level: number) => ({ ...story, title: `What Pell Owes at ${level}`, data: { ...story.data, level, quests: story.data.quests.map((q) => ({ ...q, rewards: [{ kind: "credits", count: 4000 }] })) } });
    await expect(server.gm.draft(levelled(5))).rejects.toThrow(/pays 4,000 credits to a character \(level 5\): the game's own quests pay at most 1,335 there: lower the reward/);
    expect(await server.gm.draft(levelled(30))).toMatch(/^draft \S+ saved \(story, version 1\)/);
  });

  it("a level put one data too deep is refused, a story with no level is held to level 1, and the reply reads back what was saved (#314)", async () => {
    const { server, calls } = await boot();
    const courier = (data: Record<string, unknown>) => ({
      kind: "story",
      title: "A Courier's Message",
      summary: "A courier's message, and a dock hand's thanks.",
      text: "A courier's plain message asks the player to meet a dock hand at the cantina, where the dock hand says one line of thanks.",
      data,
    });
    const quests = (count: number) => [{ title: "A Courier's Message", text: "Meet the dock hand.", steps: [{ kind: "message", title: "The message", text: "Read it.", message: "Meet the dock hand at the cantina." }], rewards: [{ kind: "credits", count }] }];
    // what the model sent on a deployed server: the level inside a second data, and 50,000 credits
    const deep = await server.gm.draft(courier({ by: "Courier", data: { level: 5 }, quests: quests(50_000) })).catch((e: Error) => e.message);
    expect(deep).toContain(`the story's data has a field "data", an object inside the data: its fields belong in the story's data itself, as {"level": 5, "quests": [...]}`);
    expect(await server.gm.lore({ kind: "story", drafts: true })).toBe("(no story in the lore or in draft)");
    // with no level at all, the table for level 1 holds
    await expect(server.gm.draft(courier({ by: "Courier", quests: quests(50_000) }))).rejects.toThrow(/pays 50,000 credits to a character \(level 1\): the game's own quests pay at most 960 there\. The story names no level, so it is held to the table for level 1/);
    // the level where it belongs: that level's table, with its numbers
    await expect(server.gm.draft(courier({ by: "Courier", level: 5, quests: quests(50_000) }))).rejects.toThrow(/pays 50,000 credits to a character \(level 5\): the game's own quests pay at most 1,335 there/);
    expect(await server.gm.lore({ kind: "story", drafts: true })).toBe("(no story in the lore or in draft)");
    // fixed: saved, and the reply ends with what the lore holds, read back
    const saved = await server.gm.draft(courier({ by: "Courier", level: 5, quests: quests(1_000) }));
    const back = saved.slice(saved.indexOf("WHAT WAS SAVED"));
    expect(back.split("\n")[1]).toBe("For level 5: its rewards are inside the reward table there.");
    expect(back).toContain("Pays: 1000 credits");
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    expect(await server.gm.lore({ id, drafts: true })).toContain('"level":5');
    // a story that pays inside level 1's table needs no level, and its read-back says it names none
    const plain = await server.gm.draft({ ...courier({ quests: quests(500) }), title: "A Small Errand" });
    expect(plain).toContain("WHAT WAS SAVED");
    expect(plain).toContain("No level named: the reward table of the character it is started for holds.");
    expect(calls.filter((c) => c.method === "grant")).toEqual([]);
  });

  it("on a server with a model for it, the scene's characters answer the player by themselves", async () => {
    const asked: Array<Record<string, unknown>> = [];
    const studio = createHttpServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += String(chunk)));
      req.on("end", () => {
        asked.push(JSON.parse(raw) as Record<string, unknown>);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ line: "I said I am sorry.", seconds: 0.8, model: "test model" }));
      });
    });
    await new Promise<void>((resolve) => studio.listen(0, "127.0.0.1", resolve));
    closers.push(() => new Promise<void>((resolve) => void studio.close(() => resolve())));
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true, { voiceUrl: `http://127.0.0.1:${(studio.address() as AddressInfo).port}/studio/voice` });
    const store = await sharedStore({ file }, {});
    // what everyone knows, and the news on the scene's planet (#335): before, a scene's character was told neither
    await store.saveContent({ id: "the-era-a1b2", kind: "setting", title: "The year after Yavin", summary: "The era.", text: "The Empire rules the galaxy.", data: "{}", author: "operator" }, "operator", "2026-12-16T12:00:00.000Z");
    await store.setContentState("the-era-a1b2", "approved", "operator", "2026-12-16T12:00:00.000Z");
    await store.addNews({ id: "n-abcd1234", text: "Jawas sell a working droid in Mos Eisley.", planet: "tatooine", sourceKind: "operator", sourceId: "", expires: "2099-01-01T00:00:00.000Z" }, "2026-12-16T12:00:00.000Z");
    const id = /draft (\S+) saved/.exec(await server.gm.draft(story))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    // the in-game agent is told it has no part in the talking
    const brief = await server.gm.story({ action: "read", story: run });
    expect(brief).toContain("Its characters answer the player by themselves");
    expect(brief).not.toContain("answer in that character's voice with actor");

    await server.gm.gameEvents([quest("task", { task: 1 })]);
    await server.gm.gameEvents([quest("task", { task: 2 })]);
    await until(async () => (await server.gm.storyRun(run))?.staged?.scene?.played === true);
    const scene = (await server.gm.storyRun(run))?.staged?.scene;
    // the scene's id tells an agent's channel that these events are not for it
    expect(scene?.id).toMatch(/^sv-/);

    // every character in earshot reports the line; one answers: the one the scene's lines belong to
    const before = calls.filter((c) => c.method === "actor" && c.params.do === "say").length;
    const heard = (actor: string) => ({ ts: "t", type: "scene", scene: scene?.id, actor, kind: "heard", who: "kira", text: "Where is the money, Pell?", raw: "{}" });
    await server.gm.gameEvents([heard("9001"), heard("9002"), heard("9003")]);
    for (let i = 0; i < 300 && !asked.length; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      character: "Pell",
      player: "Kira",
      text: "Where is the money, Pell?",
      place: "The cantina, on the planet tatooine",
      everyone: "The year after Yavin: The Empire rules the galaxy.",
      world: "The news here lately, which you have heard like anyone else:\nJawas sell a working droid in Mos Eisley.",
    });
    expect(String(asked[0]?.about)).toContain('This scene, "Pell at the cantina"');
    expect(String(asked[0]?.about)).not.toContain("You know nothing beyond this scene");
    expect(String(asked[0]?.about)).toContain('What you say in this scene: "You. Dravis sent you, did he?" "I am sorry. Truly."');
    const said = calls.filter((c) => c.method === "actor" && c.params.do === "say").slice(before);
    expect(said.map((c) => `${c.params.oid}: ${c.params.text}`)).toEqual(["9001: I said I am sorry."]);

    // #446: one who spoke and left before the answer: the game refuses the line, and it is kept with why, not dropped
    await server.gm.gameEvents([{ ...heard("9001"), who: "mira", text: "Pell, wait!" }]);
    for (let i = 0; i < 300 && asked.length < 2; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    let unsaid: Array<{ raw: string }> = [];
    for (let i = 0; i < 300 && !unsaid.length; i++) {
      unsaid = (await store.events({ limit: 50 })).filter((e) => e.raw.includes('"kind":"unanswered"'));
      if (!unsaid.length) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(JSON.parse(unsaid[0]?.raw ?? "{}")).toMatchObject({ who: "Mira", text: "not said: Mira is not online", line: "I said I am sorry. (test model, 0.8 s)" });
    expect(calls.filter((c) => c.method === "actor" && c.params.do === "say").slice(before)).toHaveLength(2); // tried once, never again
  });

  it("a scene names a cast entry: saved, approved and rehearsed under the entry's name, and another planet is refused with both (#498)", async () => {
    const asked: Array<Record<string, unknown>> = [];
    const studio = createHttpServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += String(chunk)));
      req.on("end", () => {
        asked.push(JSON.parse(raw) as Record<string, unknown>);
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ line: "Keep your voice down.", seconds: 0.4, model: "test model" }));
      });
    });
    await new Promise<void>((resolve) => studio.listen(0, "127.0.0.1", resolve));
    closers.push(() => new Promise<void>((resolve) => void studio.close(() => resolve())));
    const file = join(mkdtempSync(join(tmpdir(), "swg-cast-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true, { ruleset: "testing", testCharacters: ["kira"], voiceUrl: `http://127.0.0.1:${(studio.address() as AddressInfo).port}/studio/voice` });
    const store = await sharedStore({ file }, {});
    const savedCast = await server.gm.draft({
      kind: "cast",
      title: "Vess Tarkin",
      summary: "A moisture farmer who owes Dravis money.",
      text: "Nervous, proud.",
      data: { mobile: "noble", mood: "npc_sitting_chair", knows: ["The well went dry."] },
      planets: ["tatooine"],
    });
    const vess = /draft (\S+) saved/.exec(savedCast)?.[1] ?? "";
    expect(vess).not.toBe("");
    await store.setContentState(vess, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const storyOf = (planet: string, title: string) => ({
      kind: "story",
      title,
      summary: "A word with Vess at the well.",
      text: "She is waiting, and she will say who she is.",
      data: {
        quests: [
          {
            title: "Hear Vess",
            text: "She waits at the well.",
            steps: [{ kind: "scene", title: "At the well", text: "Hear her out.", planet, x: planet === "tatooine" ? 3470 : -4895, z: planet === "tatooine" ? -4850 : 4106, place: "The well", cast: [{ id: "vess", cast: vess }], beats: [{ actor: "vess", say: "You came." }] }],
          },
        ],
      },
    });
    const refused = await server.gm.draft(storyOf("naboo", "Hear Vess on Naboo")).catch((e: Error) => e.message);
    expect(refused).toContain("tatooine");
    expect(refused).toContain("naboo");
    expect(refused).toContain("Nothing was saved");
    const saved = await server.gm.draft(storyOf("tatooine", "Hear Vess"));
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    expect(id).not.toBe("");
    const readPlan = async () => JSON.parse((await store.getContent(id))?.data ?? "{}");
    const keep = async (patch: { title?: string; summary?: string; text?: string; data?: string; scope?: { planets: string[] } }, now: string) => {
      const held = await store.getContent(vess);
      if (!held) throw new Error("no cast entry");
      await store.saveContent({ id: held.id, kind: held.kind, title: patch.title ?? held.title, summary: patch.summary ?? held.summary, text: patch.text ?? held.text, data: patch.data ?? held.data, author: "operator", scope: patch.scope ?? held.scope }, "operator", now);
    };
    // approval reads the entry again: moved to Naboo, the story on Tatooine is refused with both planets
    await keep({ scope: { planets: ["naboo"] } }, "2026-12-16T12:10:00.000Z");
    const blocked = (await server.gm.checkStory(await readPlan())).join("\n");
    expect(blocked).toContain("tatooine");
    expect(blocked).toContain("naboo");
    await keep({ scope: { planets: ["tatooine"] } }, "2026-12-16T12:20:00.000Z");
    expect(await server.gm.checkStory(await readPlan())).toEqual([]);
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:30:00.000Z");

    const tried = await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 1 });
    expect(tried).toContain("At the well");
    const rehearsal = () => server.gm.rehearsals().then((rows) => rows[0]);
    await until(async () => (await rehearsal())?.staged?.scene?.played === true);
    const sceneCalls = () => calls.filter((c) => c.method === "scene");
    expect(sceneCalls().map((c) => `${c.params.mobile} ${c.params.name}`)).toEqual(["noble Vess Tarkin"]);
    expect(calls.some((c) => c.method === "actor" && c.params.do === "mood" && c.params.text === "npc_sitting_chair")).toBe(true);
    const run = await rehearsal();
    const actor = run?.staged?.scene?.actors.vess?.[0] ?? "";
    expect(actor).not.toBe("");
    await server.gm.gameEvents([{ ts: "t", type: "scene", scene: run?.staged?.scene?.id, actor, kind: "heard", who: "kira", text: "Who are you, Vess Tarkin?", raw: "{}" }]);
    for (let i = 0; i < 300 && !asked.length; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(asked).toHaveLength(1);
    expect(String(asked[0]?.about)).toContain("A moisture farmer who owes Dravis money.");
    expect(String(asked[0]?.about)).toContain("Nervous, proud.");
    expect(asked[0]?.knows).toEqual(["The well went dry."]);
    expect(asked[0]?.character).toBe("Vess Tarkin");

    // a later edit of the entry does not change the run: again stages what was resolved at the start
    await keep({ title: "Sera Venn", summary: "Someone else.", text: "Gone.", data: JSON.stringify({ mobile: "commoner", mood: "npc_standing", knows: ["A new fact."] }) }, "2026-12-16T12:40:00.000Z");
    const before = sceneCalls().length;
    expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "again" })).toContain("its cast where they stand");
    await until(async () => sceneCalls().length > before);
    expect(sceneCalls().at(-1)?.params).toMatchObject({ mobile: "noble", name: "Vess Tarkin" });
    expect((await rehearsal())?.faces?.[vess]).toMatchObject({ mobile: "noble", title: "Vess Tarkin" });

    expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "end" })).toContain("ended");
    await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 1 });
    await until(async () => sceneCalls().length > before + 1);
    expect(sceneCalls().at(-1)?.params).toMatchObject({ mobile: "commoner", name: "Sera Venn" });
  });

  it("a story's step list names a cast entry by its title, on the Server lore page and in story action=read, and says when the entry is gone (#524)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-cast-name-")), "stories.db");
    const { server } = await boot(file, ["kira"]);
    const store = await sharedStore({ file }, {});
    const savedCast = await server.gm.draft({
      kind: "cast",
      title: "Mara Venn",
      summary: "A scout at the well.",
      text: "Quiet. Watches the road.",
      data: { mobile: "noble" },
      planets: ["tatooine"],
    });
    const mara = /draft (\S+) saved/.exec(savedCast)?.[1] ?? "";
    expect(mara).not.toBe("");
    await store.setContentState(mara, "approved", "operator", "2026-12-18T12:00:00.000Z");
    const saved = await server.gm.draft({
      kind: "story",
      title: "Hear Mara",
      summary: "A word with Mara at the well.",
      text: "She waits, and she will say who she is.",
      data: {
        quests: [
          {
            title: "Hear Mara",
            text: "She waits at the well.",
            steps: [{ kind: "scene", title: "At the well", text: "Hear her out.", planet: "tatooine", x: 3470, z: -4850, place: "The well", cast: [{ id: "mara", cast: mara }], beats: [{ actor: "mara", say: "You came." }] }],
          },
        ],
      },
    });
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    expect(id).not.toBe("");
    // the outline read back when the story is saved
    expect(saved).toContain(`Cast: Mara Venn [cast ${mara}]`);
    expect(saved).toContain('Mara Venn: "You came."');
    await store.setContentState(id, "approved", "operator", "2026-12-18T12:01:00.000Z");

    const web = createWeb({ store: async () => store, info: async () => ({ version: "9.9.9" }) });
    const http = await serveHttp({ name: "test", version: "0.0.0", instructions: "", role: "developer", tools: [] }, { port: 0, host: "127.0.0.1", token: "t".repeat(32), web });
    closers.push(() => new Promise((done) => http.close(() => done(undefined))));
    const outline = async () => ((await (await fetch(`http://127.0.0.1:${(http.address() as AddressInfo).port}/api/content/${id}`)).json()) as { outline?: string }).outline ?? "";
    // the Server lore page's "What happens, step by step"
    const page = await outline();
    expect(page).toContain(`Cast: Mara Venn [cast ${mara}]`);
    expect(page).toContain('Mara Venn: "You came."');

    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    expect(run).not.toBe("");
    const read = await server.gm.story({ action: "read", story: run });
    expect(read).toContain(`Cast: Mara Venn [cast ${mara}]`);
    expect(read).toContain('Mara Venn: "You came."');

    // the entry is no longer in the lore: both lists show the id and say so
    const sqlite = process.getBuiltinModule("node:sqlite") as typeof import("node:sqlite");
    const db = new sqlite.DatabaseSync(file);
    db.prepare("delete from content_history where content = ?").run(mara);
    db.prepare("delete from content where id = ?").run(mara);
    db.close();
    const gone = await outline();
    expect(gone).toContain(`Cast: ${mara} (no longer in the lore) [cast ${mara}]`);
    expect(gone).toContain(`${mara} (no longer in the lore): "You came."`);
    expect(gone).not.toContain("Mara Venn");
    const again = await server.gm.story({ action: "read", story: run });
    expect(again).toContain(`Cast: ${mara} (no longer in the lore) [cast ${mara}]`);
    expect(again).toContain(`${mara} (no longer in the lore): "You came."`);
    expect(again).not.toContain("Mara Venn");
  });

  describe("a rehearsal of a draft (#334)", () => {
    const TESTING = { ruleset: "testing", testCharacters: ["kira"] };
    /** A service whose store holds the story as a draft, never approved. */
    const drafted = async (more: Record<string, unknown> = TESTING) => {
      const file = join(mkdtempSync(join(tmpdir(), "swg-rh-")), "stories.db");
      const game = await boot(file, ["kira", "mira"], true, more);
      const id = /draft (\S+) saved/.exec(await game.server.gm.draft(story))?.[1] ?? "";
      return { ...game, id, store: await sharedStore({ file }, {}) };
    };
    const sent = (calls: Array<{ method: string; params: Record<string, string> }>, method: string, action?: string) => calls.filter((c) => c.method === method && (action === undefined || c.params.action === action));

    it("a step alone is placed as a run would place it, with no quest in the journal; again, next, back and end steer it", async () => {
      const { server, calls, id } = await drafted();
      const tried = await server.gm.story({ action: "rehearse", plan: id, player: "Kira", quest: 1, step: 2 });
      expect(tried).toMatch(/^rehearsal rh-\S+: step 2 of "What Pell Owes" \(scene: Pell at the cantina\) is set up for kira, with no quest in the journal\. Nothing is paid or kept\./);
      await until(async () => (await server.gm.rehearsals())[0]?.staged?.scene?.played === true);
      expect(sent(calls, "chronicle")).toEqual([]);
      const scenes = () => sent(calls, "scene").length;
      const first = scenes();
      expect(first).toBeGreaterThan(0);
      // again: the cast is placed once more, where the character stands
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "again" })).toContain("its cast where they stand");
      await until(async () => scenes() > first);
      // next: the thing to find; back: the scene again
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "next" })).toContain('step 3 of "What Pell Owes" (find: What he carried) was set up for kira');
      expect(sent(calls, "prop").length).toBe(1);
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "back" })).toContain("(scene: Pell at the cantina)");
      // end: everything placed is taken out, and nothing of it is a story of the character's
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "end" })).toMatch(/ended: what it placed is taken out\. Nothing was paid or kept\.$/);
      expect(await server.gm.rehearsals()).toEqual([]);
      expect(sent(calls, "chronicle")).toEqual([]);
      expect(await server.gm.story({ action: "list", status: "all" })).not.toContain("What Pell Owes");
      await expect(server.gm.story({ action: "rehearsal", player: "kira", move: "again" })).rejects.toThrow("kira has no rehearsal running");
    });

    it("the whole story is a run in the journal with no rewards, and End takes its quest out of the journal", async () => {
      const { server, calls, id, store } = await drafted();
      const started = await server.gm.story({ action: "rehearse", plan: id, player: "kira" });
      expect(started).toContain('"What Pell Owes" is played for kira from its first quest, which is in their journal. Its rewards are not paid');
      // the quest is written with its six tasks and no reward, for no story record
      expect(sent(calls, "chronicle", "start")).toHaveLength(1);
      const [run] = await server.gm.rehearsals();
      expect(run?.chronicle).toBe("700");
      expect(run?.log.join("\n")).toContain('"What Pell Owes" not paid: rehearsal (1 reward(s) left out)');
      expect(await store.giftSum({})).toBe(0);
      // a second rehearsal for the same character waits for the first to end
      await expect(server.gm.story({ action: "rehearse", plan: id, player: "kira" })).rejects.toThrow(/kira is rehearsing already \(rh-\S+\): end that rehearsal first/);
      // a whole rehearsal does not go back: the journal keeps a completed task
      await expect(server.gm.story({ action: "rehearsal", player: "kira", move: "back" })).rejects.toThrow("a whole rehearsal cannot go back");
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "end" })).toContain("and its quest is taken out of the journal");
      expect(sent(calls, "chronicle", "abandon").map((c) => c.params.oid)).toEqual(["700"]);
      expect(await server.gm.story({ action: "list", status: "all" })).not.toContain("What Pell Owes");
      expect(await store.giftSum({})).toBe(0);
    });

    it("a whole rehearsal never lets the game complete its quest, so the game pays no quest experience (#362)", async () => {
      const { server, calls, id, store } = await drafted();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira" });
      // the quest is written with one task more than the story's six: a task only this server could complete, and never does
      const tasks = sent(calls, "chronicle", "task");
      expect(tasks).toHaveLength(7);
      expect(tasks.at(-1)?.params).toMatchObject({ relic: RELIC_FIND, target: REHEARSAL_TARGET });
      // the story's six tasks are done; the game opens the seventh, and the service takes the quest out instead
      for (let task = 1; task <= 6; task++) await server.gm.gameEvents([quest("task", { task })]);
      await until(async () => (await server.gm.rehearsals()).length === 0);
      expect(sent(calls, "chronicle", "abandon").map((c) => c.params.oid)).toEqual(["700"]);
      // the service never completed the held task
      expect(sent(calls, "chronicle", "advance").map((c) => c.params.task)).not.toContain("7");
      expect(await store.giftSum({})).toBe(0);
      // the ended rehearsal stays readable, with the lines that say how it ended and that nothing was paid (#379)
      const [ended] = await server.gm.endedRehearsals();
      expect(ended).toMatchObject({ content: id, player: "kira", state: "done" });
      expect(ended?.log.at(-2)).toMatch(/ run: "What Pell Owes" played to its end and taken out of the journal: the game completes no quest of a rehearsal, so it pays no quest experience$/);
      expect(ended?.log.at(-1)).toMatch(/ closed: played to the end: "What Pell Owes"$/);
    });

    it("the rehearsals that ended are kept newest first, each with how it ended, and no more than the list holds (#379)", async () => {
      const { server, id } = await drafted();
      expect(await server.gm.endedRehearsals()).toEqual([]);
      const ids: string[] = [];
      for (let i = 0; i < REHEARSALS_ENDED_MAX + 2; i++) {
        ids.push(/^rehearsal (rh-\S+):/.exec(await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 1 }))?.[1] ?? "");
        await server.gm.story({ action: "rehearsal", player: "kira", move: "end" });
      }
      const ended = await server.gm.endedRehearsals();
      expect(ended.map((r) => r.story)).toEqual(ids.slice(-REHEARSALS_ENDED_MAX).reverse());
      expect(ended.every((r) => r.state === "abandoned" && / closed: ended by the service$/.test(r.log.at(-1) ?? ""))).toBe(true);
      expect(await server.gm.rehearsals()).toEqual([]);
    });

    it("a whole rehearsal is refused when a quest has no room for the task that keeps the game from paying (#362)", async () => {
      const { server, id, store } = await drafted();
      const c = await store.getContent(id);
      const data = JSON.parse(c?.data ?? "{}") as { quests: Array<{ steps: unknown[] }> };
      const go = { kind: "go", title: "Onward", text: "Walk on.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" };
      // five steps of six journal tasks (a scene is two), and six more: twelve, the game's most
      data.quests[0]?.steps.push(go, go, go, go, go, go);
      await store.saveContent({ id, kind: "story", title: c?.title ?? "", summary: c?.summary ?? "", text: c?.text ?? "", data: JSON.stringify(data), author: "human" }, "operator", new Date().toISOString());
      await expect(server.gm.story({ action: "rehearse", plan: id, player: "kira" })).rejects.toThrow(/"What Pell Owes" takes 12 journal tasks.*Rehearse its steps one at a time/);
      // a step alone writes no quest, and is played
      expect(await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 3 })).toContain("is set up for kira");
    });

    /** Save the draft again with its scene's first line changed: version 2. */
    const changeTheLine = async (store: Store, id: string, line: string) => {
      const c = await store.getContent(id);
      const data = JSON.parse(c?.data ?? "{}") as { quests: Array<{ steps: Array<{ beats?: Array<{ say?: string }> }> }> };
      const beat = data.quests[0]?.steps[1]?.beats?.[0];
      if (beat) beat.say = line;
      const saved = await store.saveContent({ id, kind: "story", title: c?.title ?? "", summary: c?.summary ?? "", text: c?.text ?? "", data: JSON.stringify(data), author: c?.author ?? "human" }, "operator", new Date().toISOString());
      expect(saved.version).toBe(2);
    };
    const spoken = (calls: Array<{ method: string; params: Record<string, string> }>) => calls.filter((c) => c.method === "actor" && c.params.do === "say").map((c) => c.params.text);

    it("again sets a step alone up from the draft as it is now, so a changed line is heard (#357)", async () => {
      const { server, calls, id, store } = await drafted();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 2 });
      await until(async () => spoken(calls).includes("You. Dravis sent you, did he?"));
      await changeTheLine(store, id, "So you came after all.");
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "again" })).toContain("was set up for kira from the draft as it is now (version 2; it was version 1), its cast where they stand");
      await until(async () => spoken(calls).includes("So you came after all."));
      expect((await server.gm.rehearsals())[0]?.version).toBe(2);
      // a step the draft no longer has is refused, with what to do
      const c = await store.getContent(id);
      const data = JSON.parse(c?.data ?? "{}") as { quests: Array<{ steps: unknown[] }> };
      data.quests[0]?.steps.splice(1);
      await store.saveContent({ id, kind: "story", title: c?.title ?? "", summary: c?.summary ?? "", text: c?.text ?? "", data: JSON.stringify(data), author: "human" }, "operator", new Date().toISOString());
      await expect(server.gm.story({ action: "rehearsal", player: "kira", move: "again" })).rejects.toThrow("has no step 2 in quest 1 any more: end the rehearsal");
    });

    it("again in a whole rehearsal takes the draft as it is now when its quest's tasks are unchanged (#357)", async () => {
      const { server, calls, id, store } = await drafted();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira" });
      await server.gm.gameEvents([quest("task", { task: 1 }), quest("task", { task: 2 })]);
      await until(async () => spoken(calls).includes("You. Dravis sent you, did he?"));
      await changeTheLine(store, id, "So you came after all.");
      expect(await server.gm.story({ action: "rehearsal", player: "kira", move: "again" })).toContain("from the draft as it is now (version 2; it was version 1)");
      await until(async () => spoken(calls).includes("So you came after all."));
    });

    it("a whole rehearsal's quest and finds are not in the character's history, and wake nobody (#357)", async () => {
      const { server, id, store } = await drafted();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira" });
      const done = quest("complete");
      // as the service stores each read of the event file, then hands it on
      await store.addEvents([{ ts: done.ts, type: "chronicle", player: "kira", kind: "complete", raw: done.raw }]);
      await server.gm.gameEvents([done]);
      expect(await server.gm.rehearsals()).toEqual([]);
      const history = await server.gm.playerHistory({ player: "kira" });
      expect(history).toContain("QUESTS OF YOURS\n(none finished or abandoned)");
      expect(history).not.toContain("What Pell Owes");
      // the game master is not woken for it
      const look = storeLookups(async () => store);
      expect(await look.chronicle("700")).toBeUndefined();
      expect(await wakesOf([{ ...done, oid: "700" } as AgentEvent], look)).toEqual([]);
    });

    it("a Game Master turn of a player with a rehearsal running is told so, and no other (#357, #510)", async () => {
      const { server, id } = await drafted();
      expect(await server.gm.rehearsalAside("kira", "gamemaster")).toBeUndefined();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 2 });
      const line = await server.gm.rehearsalAside("Kira", "gamemaster");
      expect(line).toContain('kira has a rehearsal of the draft story "What Pell Owes" running for them now: step 2 of quest 1 alone (scene: Pell at the cantina)');
      expect(line).toContain('"over here"');
      expect(line).toContain("story action=rehearsal player=kira move=again");
      // Support's turns are not told, nor another character's
      expect(await server.gm.rehearsalAside("kira", "support")).toBeUndefined();
      expect(await server.gm.rehearsalAside("mira", "gamemaster")).toBeUndefined();
    });

    it("a restart of the game in the middle ends it at the character's next login, and its quest leaves the journal", async () => {
      const { server, calls, id, cluster } = await drafted();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira" });
      expect(await server.gm.rehearsals()).toHaveLength(1);
      cluster.startedAt = "2026-12-16T09:00:00.000000000Z";
      await server.gm.gameEvents([{ ts: "2026-12-16T09:05:00Z", type: "login", player: "kira", raw: "{}" }]);
      expect(await server.gm.rehearsals()).toEqual([]);
      expect(sent(calls, "chronicle", "abandon").map((c) => c.params.oid)).toEqual(["700"]);
    });

    it("ends by itself when its time runs out", async () => {
      const { server, id, store } = await drafted();
      await server.gm.story({ action: "rehearse", plan: id, player: "kira", quest: 1, step: 3 });
      const [run] = await server.gm.rehearsals();
      await store.saveStoryRun(run!, JSON.stringify({ ...run, log: undefined, rehearsal: { ...run?.rehearsal, until: "2026-01-01T00:00:00.000Z" } }));
      await server.gm.rehearsalTick();
      expect(await server.gm.rehearsals()).toEqual([]);
      expect(await server.gm.rehearsalLog(run?.story ?? "")).toEqual(expect.arrayContaining([expect.stringContaining("closed: its time ran out (120 minutes)")]));
    });

    it("is refused under Official, for a character of neither list, and with another player near", async () => {
      const official = await drafted({ ruleset: "official", testCharacters: ["kira"] });
      await expect(official.server.gm.story({ action: "rehearse", plan: official.id, player: "kira", quest: 1, step: 2 })).rejects.toThrow("rehearsals are off under this server's ruleset (Official): a draft is not played in game");
      const testing = await drafted();
      await expect(testing.server.gm.story({ action: "rehearse", plan: testing.id, player: "mira", quest: 1, step: 2 })).rejects.toThrow("mira is not on the test list and not of the team");
      testing.world.nearby.push("Tobin");
      await expect(testing.server.gm.story({ action: "rehearse", plan: testing.id, player: "kira", quest: 1, step: 2 })).rejects.toThrow("tobin is within 32 m of kira: a rehearsal is placed only where no other player sees it");
      expect(sent(testing.calls, "scene")).toEqual([]);
      expect(await testing.server.gm.rehearsals()).toEqual([]);
    });
  });

  it("is started for a character and played to the end by the game's own events, with nobody directing it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft(story))?.[1] ?? "";
    await expect(server.gm.story({ action: "start", plan: id, player: "kira" })).rejects.toThrow(/is draft: a person approves a story/);
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const started = await server.gm.story({ action: "start", plan: id, player: "Kira" });
    const run = /as story (\S+):/.exec(started)?.[1] ?? "";
    expect(started).toContain('"What Pell Owes" started for kira');
    await expect(server.gm.story({ action: "start", plan: id, player: "kira" })).rejects.toThrow(/is already playing/);

    // the quest in the journal: six tasks, a scene being its journey and itself
    const tasks = calls.filter((c) => c.method === "chronicle" && c.params.action === "task").map((c) => `${c.params.relic} ${c.params.title}${c.params.target ? ` [${c.params.target}]` : ""}`);
    expect(tasks).toEqual([
      "relic_destroy_tusken_raider Dravis calls [gm_message]",
      "relic_goto_global_generic To The cantina",
      "relic_destroy_tusken_raider Pell at the cantina [gm_scene]",
      "relic_destroy_tusken_raider What he carried [gm_find]",
      "relic_destroy_tusken_raider The rest of them [thug]",
      "relic_goto_global_generic Back to Dravis",
    ]);
    expect(calls.find((c) => c.method === "chronicle" && c.params.action === "draft")?.params).toMatchObject({ title: "What Pell Owes", by: "Dravis" });
    const read = async () => server.gm.story({ action: "read", story: run });
    expect(await read()).toContain(`RUN BY THE SERVER from ${id} (version 1): running`);
    expect(await read()).toContain('quest 1 of 1 "What Pell Owes", journal task 1 of 6: [message] Dravis calls');
    expect(await read()).toContain("THIS STORY IS RUN BY THE SERVER for kira");

    // the message: its window with OK shown by the service (#313); OK completes its task for the player (#304), who travels
    const asks = calls.filter((c) => c.method === "ask" && c.params.action !== "close");
    expect(asks.map((c) => `${c.params.kind} ${c.params.title}: ${c.params.text}`)).toEqual(["ok Dravis calls: Pell owes me four thousand. Find him."]);
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "advance")).toEqual([]);
    await server.gm.gameEvents([answerEvent(asks[0]?.params.ask ?? "", "yes", { kind: "ok" })]);
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "advance").map((c) => `${c.params.oid} task ${c.params.task}`)).toEqual(["700 task 1"]);
    await server.gm.gameEvents([quest("task", { task: 1 })]);
    expect(await read()).toContain("journal task 2 of 6: [scene] Pell at the cantina (on the way there)");
    expect(calls.filter((c) => c.method === "scene")).toEqual([]);

    // arrival: the scene is cast and played in order, then everyone who fights attacks
    await server.gm.gameEvents([quest("task", { task: 2 })]);
    await until(async () => (await server.gm.storyRun(run))?.staged?.scene?.played === true);
    const cast = calls.filter((c) => c.method === "scene").map((c) => `${c.params.mobile} x${c.params.count} hold=${c.params.hold} ${c.params.name}`);
    expect(cast).toEqual(["smuggler x1 hold=1 Pell", "thug x6 hold=0 one of Pell's men", "thug x2 hold=0 one of Pell's men"]);
    const acts = calls.filter((c) => c.method === "actor" || (c.method === "narrate" && c.params.how !== "box")).map((c) => (c.method === "narrate" ? `narrate: ${c.params.text}` : `${c.params.oid} ${c.params.do}${c.params.text ? `: ${c.params.text}` : ""}`));
    expect(acts.slice(0, 5)).toEqual(["9001 say: You. Dravis sent you, did he?", "9001 say: I am sorry. Truly.", "9001 emote: laugh", "narrate: He is laughing.", "9002 attack"]);
    expect(acts).toContain("9002 say: Take the offworlder!");
    expect(acts.filter((a) => a.endsWith(" attack")).length).toBeGreaterThanOrEqual(9);
    const scene = (await server.gm.storyRun(run))?.staged?.scene;
    expect(scene?.fighters).toHaveLength(9);
    expect(await read()).toContain("the scene is played; 9 still to defeat");

    // the fight: the task is completed for the player when the last of them falls, and not before
    const fall = (actor: string) => ({ ts: "t", type: "scene", scene: scene?.id, actor, kind: "defeated", who: "kira", raw: "{}" });
    await server.gm.gameEvents((scene?.fighters ?? []).slice(0, 8).map(fall));
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "advance")).toHaveLength(1);
    await server.gm.gameEvents([fall(scene?.fighters[8] ?? "")]);
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "advance").map((c) => `${c.params.oid} task ${c.params.task}`)).toEqual(["700 task 1", "700 task 3"]);

    // the fallen are left where they lie; nobody of this scene is still standing, so nothing is removed
    await server.gm.gameEvents([quest("task", { task: 3 })]);
    expect(calls.filter((c) => c.method === "destroy")).toEqual([]);

    // the letter: placed at its waypoint for the find task, and read in a window when found
    await server.gm.gameEvents([quest("task", { task: 3 })]);
    expect(calls.filter((c) => c.method === "prop").map((c) => `${c.params.name} at ${c.params.x} ${c.params.z} for task ${c.params.task} of ${c.params.chronicle}`)).toEqual(["A folded letter at 3472 -4853 for task 4 of 700"]);
    await server.gm.gameEvents([{ ts: "t", type: "prop", player: "kira", oid: "900", kind: "found", raw: "{}" }]);
    expect(calls.filter((c) => c.method === "narrate" && c.params.how === "box").map((c) => `${c.params.title}: ${c.params.text}`)).toEqual(["A folded letter: If you read this, I did not get away. Forget the money."]);

    // the hunt: its creatures are kept at the place while the step is open, and taken out when it is done
    await server.gm.gameEvents([quest("task", { task: 4 })]);
    const kept = calls.filter((c) => c.method === "world" && c.params.action === "place");
    expect(kept.map((c) => `${c.target} ${c.params.mobile} x${c.params.count} attackable=${c.params.attackable} at ${c.params.x} ${c.params.z}`)).toEqual(["13 thug x6 attackable=1 at 3600 -4300"]);
    expect(await server.gm.world({ action: "list" })).toContain(`story ${run}  6 x thug`);
    await server.gm.gameEvents([quest("task", { task: 5 })]);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "remove")).toHaveLength(1);
    expect(await server.gm.world({ action: "list" })).toContain("put nothing into the world");

    // the end: paid by the quest, closed as done, and remembered
    await server.gm.gameEvents([quest("task", { task: 6 }), quest("complete")]);
    expect(calls.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.count}`)).toEqual(["credits 4000"]);
    const end = await read();
    expect(end).toContain("(closed, done)");
    expect(end).toContain("RUN BY THE SERVER");
    expect(end).toContain("[closed] played to the end");
    expect(await server.gm.storyRuns()).toEqual([]);

    // a story played to its end is news, on the one planet it was played on
    expect(await server.gm.news({ planet: "tatooine" })).toContain(`Kira finished "What Pell Owes".  (made by rule from the story ${run}; news until `);
    expect(await server.gm.news({ planet: "naboo" })).toContain("(no news on naboo");
  });

  it("waits for a character who is offline, sets the open step up again on request, and ends when the quest is abandoned", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const online: string[] = [];
    const { server, calls } = await boot(file, online, true);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft(story))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    expect(await server.gm.story({ action: "start", plan: id, player: "kira" })).toBe('kira is not online: "What Pell Owes" starts when they next log in within 7 days.');
    expect(calls.filter((c) => c.method === "chronicle")).toEqual([]);
    online.push("kira");
    const login = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    const run = (await server.gm.storyRuns())[0]?.story ?? "";
    expect(run).not.toBe("");
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "start")).toHaveLength(1);

    // the thing to find, placed again when someone asks
    await server.gm.gameEvents([quest("task", { task: 1 }), quest("task", { task: 2 })]);
    await until(async () => (await server.gm.storyRun(run))?.staged?.scene?.played === true);
    await server.gm.gameEvents([quest("task", { task: 3 })]);
    expect(calls.filter((c) => c.method === "prop")).toHaveLength(1);
    expect(await server.gm.story({ action: "restage", story: run })).toBe('task 4 of "What Pell Owes" (find: What he carried) was set up again for kira');
    expect(calls.filter((c) => c.method === "prop")).toHaveLength(2);

    await server.gm.gameEvents([quest("abandoned")]);
    const read = await server.gm.story({ action: "read", story: run });
    expect(read).toContain("(closed, abandoned)");
    expect(read).toContain('[closed] the player abandoned "What Pell Owes"');
    await expect(server.gm.story({ action: "restage", story: run })).rejects.toThrow(/is abandoned/);
  });

  it("a message window, a find and a talk play to the end: the window is shown by the service and its task completed, again on restage (#304)", async () => {
    const parcel = {
      kind: "story",
      title: "The Warden's Parcel",
      summary: "A courier's message, a parcel to find, a word with the warden.",
      text: "A courier lost the warden's parcel. The player finds it and brings word to the warden.",
      data: {
        by: "Tamsin",
        quests: [
          {
            title: "The Warden's Parcel",
            text: "A parcel went missing on the road.",
            steps: [
              { kind: "message", title: "A missing parcel", text: "Read the courier's note.", message: "I dropped the warden's parcel by the fountain. Please find it." },
              { kind: "find", title: "The parcel", text: "Look by the fountain.", planet: "tatooine", x: 3472, z: -4853, place: "The fountain", thing: { name: "A sealed parcel", text: "A parcel with the warden's seal." } },
              {
                kind: "scene",
                title: "The warden",
                text: "Bring word to the warden.",
                planet: "tatooine",
                x: 3470,
                z: -4850,
                place: "The warden's post",
                cast: [{ id: "warden", creature: "commoner", name: "Warden Holt" }],
                beats: [{ actor: "warden", say: "My parcel! I owe you one." }],
              },
            ],
          },
        ],
      },
    };
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft(parcel))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    const ev = (kind: string, extra: Record<string, unknown> = {}) => quest(kind, { title: "The Warden's Parcel", tasks: 4, ...extra });
    const boxes = () => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && c.params.kind === "ok").map((c) => `${c.params.title}: ${c.params.text}`);
    const advanced = () => calls.filter((c) => c.method === "chronicle" && c.params.action === "advance").map((c) => `${c.params.oid} task ${c.params.task}`);

    // the message is a task this server completes, not the game's own window, whose OK was seen not to complete it
    const tasks = calls.filter((c) => c.method === "chronicle" && c.params.action === "task").map((c) => `${c.params.relic} ${c.params.title}${c.params.target ? ` [${c.params.target}]` : ""}`);
    expect(tasks[0]).toBe("relic_destroy_tusken_raider A missing parcel [gm_message]");
    expect(tasks).not.toContain("relic_comm_message_box A missing parcel");
    // its window with OK is shown when the quest starts; nothing is completed until OK
    expect(boxes()).toEqual(["A missing parcel: I dropped the warden's parcel by the fountain. Please find it."]);
    expect(advanced()).toEqual([]);
    // asked again before OK: shown again, still nothing completed
    expect(await server.gm.story({ action: "restage", story: run })).toBe('task 1 of "The Warden\'s Parcel" (message: A missing parcel) was set up again for kira');
    expect(boxes()).toHaveLength(2);
    expect(advanced()).toEqual([]);
    // OK: its task is completed for the player
    await server.gm.gameEvents([answerEvent(calls.filter((c) => c.method === "ask" && c.params.action !== "close").at(-1)?.params.ask ?? "", "yes", { kind: "ok" })]);
    expect(advanced()).toEqual(["700 task 1"]);

    // the find: placed when the message's task is done
    await server.gm.gameEvents([ev("task", { task: 1 })]);
    expect(calls.filter((c) => c.method === "prop").map((c) => `${c.params.name} for task ${c.params.task}`)).toEqual(["A sealed parcel for task 2"]);
    await server.gm.gameEvents([ev("task", { task: 2 })]);
    // the talk: on the way there, then the warden says his line and the task is completed
    await server.gm.gameEvents([ev("task", { task: 3 })]);
    await until(async () => (await server.gm.storyRun(run))?.staged?.scene?.played === true);
    expect(calls.filter((c) => c.method === "actor").map((c) => `${c.params.do}: ${c.params.text ?? ""}`)).toContain("say: My parcel! I owe you one.");
    await until(async () => advanced().at(-1) === "700 task 4");
    await server.gm.gameEvents([ev("task", { task: 4 }), ev("complete")]);
    expect(await server.gm.story({ action: "read", story: run })).toContain("[closed] played to the end");
    expect(await server.gm.storyRuns()).toEqual([]);
  });

  it("a run started before #304 keeps the game's window in its journal: nothing more is shown, and restage completes the open message", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft(story))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    // as an older service saved it: no "messages", and nothing of the message done yet
    const saved = (await server.gm.storyRun(run))!;
    delete saved.messages;
    await store.saveStoryRun(saved, JSON.stringify(saved));
    const before = calls.length;
    expect(await server.gm.story({ action: "restage", story: run })).toContain("task 1 of");
    const after = calls.slice(before);
    expect(after.filter((c) => c.method === "narrate")).toEqual([]);
    expect(after.filter((c) => c.method === "chronicle" && c.params.action === "advance").map((c) => c.params.task)).toEqual(["1"]);
  });

  it("a message whose window could not be shown, the player being away, is shown when they log in, and completed by its OK", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const game = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await game.server.gm.draft(story))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    game.world.noWindow = true;
    const run = /as story (\S+):/.exec(await game.server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    const advanced = () => game.calls.filter((c) => c.method === "chronicle" && c.params.action === "advance");
    expect(advanced()).toEqual([]);
    expect(await game.server.gm.story({ action: "read", story: run })).toContain('the message "Dravis calls" could not be shown');
    game.world.noWindow = false;
    const login = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
    await game.server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    const asks = game.calls.filter((c) => c.method === "ask" && c.params.action !== "close");
    expect(asks.map((c) => c.params.title)).toEqual(["Dravis calls", "Dravis calls"]);
    expect(advanced()).toEqual([]);
    await game.server.gm.gameEvents([answerEvent(asks[1]?.params.ask ?? "", "yes", { kind: "ok" })]);
    expect(advanced().map((c) => c.params.task)).toEqual(["1"]);
  });

  it("a plain message is a window with OK only: OK completes the step, closing it does not, and it is shown again at the next login and on restage (#313)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-run-")), "stories.db");
    const game = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await game.server.gm.draft(story))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await game.server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    const asks = () => game.calls.filter((c) => c.method === "ask" && c.params.action !== "close");
    const advanced = () => game.calls.filter((c) => c.method === "chronicle" && c.params.action === "advance").map((c) => `${c.params.oid} task ${c.params.task}`);
    const read = () => game.server.gm.story({ action: "read", story: run });
    const login = () => {
      const raw = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
      return game.server.gm.gameEvents([{ ...raw, raw: JSON.stringify(raw) }] as never);
    };

    // shown with the OK window, not with narrate, and not completed when shown
    expect(asks().map((c) => `${c.params.kind} ${c.params.title}: ${c.params.text}`)).toEqual(["ok Dravis calls: Pell owes me four thousand. Find him."]);
    expect(game.calls.filter((c) => c.method === "narrate" && c.params.how === "box")).toEqual([]);
    expect(advanced()).toEqual([]);
    expect(await read()).toContain("the message is open in a window: the step is done when the player presses OK");
    const window = () => asks().at(-1)?.params.ask ?? "";
    const first = window();
    // the story was started before any login of hers this service heard: her login ends that window (the game closes
    // every window at a login), and it is shown again, as a new opening of its own
    await login();
    expect(asks()).toHaveLength(2);
    expect(window()).not.toBe(first);

    // closed without OK: nothing is completed, the message stays the step
    await game.server.gm.gameEvents([answerEvent(window(), "closed", { kind: "ok" })]);
    expect(advanced()).toEqual([]);
    expect(await read()).toContain('"Dravis calls": the player closed the message without pressing OK. It stays the step');
    expect(await read()).toContain("the player closed the message without pressing OK: it stays the step, and is shown again when they next arrive or speak");
    // shown again at the next login, a new opening
    await login();
    expect(asks()).toHaveLength(3);
    expect(new Set(asks().map((c) => c.params.ask)).size).toBe(3);
    // logged out with it open, and back within the minute: the game closed it at the logout, so it is shown again
    await login();
    expect(asks()).toHaveLength(4);
    // restage shows it again, and completes nothing
    expect(await game.server.gm.story({ action: "restage", story: run })).toBe('task 1 of "What Pell Owes" (message: Dravis calls) was set up again for kira');
    expect(asks()).toHaveLength(5);
    expect(advanced()).toEqual([]);
    // the OK of a window that is no longer the current opening completes nothing
    await game.server.gm.gameEvents([answerEvent(first, "yes", { kind: "ok" })]);
    expect(advanced()).toEqual([]);

    // OK: the step is completed for the player
    const current = window();
    await game.server.gm.gameEvents([answerEvent(current, "yes", { kind: "ok" })]);
    expect(advanced()).toEqual(["700 task 1"]);
    expect(await read()).toContain('"Dravis calls": the player pressed OK');
    // the OK of a second copy of the window changes nothing
    await game.server.gm.gameEvents([answerEvent(current, "yes", { kind: "ok" })]);
    expect(advanced()).toEqual(["700 task 1"]);
    // the game reports the task done: the next step opens, and the message is not shown again
    await game.server.gm.gameEvents([quest("task", { task: 1 })]);
    expect((await game.server.gm.storyRun(run))?.task).toBe(2);
    await login();
    expect(asks()).toHaveLength(5);
    expect(game.calls.filter((c) => c.method === "narrate" && c.params.how === "box")).toEqual([]);
  });
});

describe("the stop switch, and a returning player's story", () => {
  it("suspends every arc and ends every live scene, with the owner's yes", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-stop-")), "stories.db");
    const { server, calls } = await boot(file);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Smuggler War", summary: "S", text: "X", data: { phases: [{ title: "The raids", text: "Raider camps." }] } }))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    await server.gm.scene({ player: "kira", scene: "the-well", mobile: "tusken_raider", count: 2 });
    await expect(server.gm.stop({})).rejects.toThrow(/needs a person's approval/);
    const out = await asPerson("operator", () => server.gm.stop({ text: "a scene got out of hand" }));
    expect(out).toContain(`suspended 1 arc(s): ${id}`);
    expect(out).toContain("ended 1 scene(s), 1 actor(s)");
    expect((await store.getArcRun(id))?.state).toBe("suspended");
    expect(await server.gm.arc({ action: "read", arc: id })).toContain("[suspended] suspended: a scene got out of hand");
    expect(calls.filter((c) => c.method === "destroy").map((c) => c.params.oids)).toEqual(["501"]);
    // a scene whose minutes are over is not counted, nor one whose actors the game reported gone
    await server.gm.scene({ player: "kira", scene: "old-one", mobile: "tusken_raider", minutes: 1 });
    tick += 2 * 60 * 1000;
    expect(await asPerson("operator", () => server.gm.stop({}))).toContain("no scene was live");
    // again: nothing is left to stop
    expect(await asPerson("operator", () => server.gm.stop({}))).toBe("no arc was running\nheld the schedule: no arc starts, ends or is missed by its schedule until a person releases it (arc action=release, the Now page or the Settings page).\npaused what the support mode and the gamemaster mode may do alone: a person resumes it on the Agents page or the Now page.\nswitched the game master off in the game: the lease is given up on every game server, so no player is observed there and what the game master placed removes itself within 30 seconds. A person switches it on again on the Setup page.\nlease: confirmed lease=0 (no lease, nothing observed, what was placed goes within 30 s): naboo (process 10), tatooine (process 13)\nnothing to give back: this service had set no weather, war score or login message\nno scene was live\nleft as they are: what arcs put into the world (world), quests in players' journals, and every story's memory.");
  });

  it("wakes the agent once when a player with an open story is back, and not for anyone else", async () => {
    const { server, calls } = await boot();
    const login = (player: string) => {
      const raw = { ts: "2026-12-16T13:00:00Z", type: "login", player, oid: "2", scene: "tatooine" };
      return { ...raw, raw: JSON.stringify(raw) };
    };
    const wakes = () => calls.filter((c) => c.method === "wake").map((c) => `${c.params.player} ${c.params.story} ${c.params.title}`);
    await server.gm.gameEvents([login("Kira")]);
    expect(wakes()).toEqual([]);
    const story = /story (\S+) opened/.exec(await server.gm.story({ action: "open", player: "kira", title: "The Well at Dusk", brief: BRIEF }))?.[1] ?? "";
    await server.gm.gameEvents([login("Tobin"), login("Kira")]);
    expect(wakes()).toEqual([`kira ${story} The Well at Dusk`]);
    // the game reports a login on every planet change: not again within half an hour
    await server.gm.gameEvents([login("Kira")]);
    expect(wakes()).toHaveLength(1);
    await server.gm.story({ action: "close", story, text: "She found the well.", result: "done" });
    expect(await server.gm.wakeFor("kira")).toBe(false);
  });
});

describe("the planets' own maps", () => {
  it("are read from each planet's game server, remembered, and searched by catalog kind=place", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-map-")), "stories.db");
    const { server, calls } = await boot(file);
    const maps = await server.gm.maps();
    expect(maps.map((m) => `${m.planet} ${m.places.length}`).sort()).toEqual(["naboo 3", "tatooine 2"]);
    // each planet was asked on its own game server, and not the database process
    expect([...new Set(calls.filter((c) => c.method === "eval").map((c) => c.target))].sort()).toEqual(["10", "13"]);
    // a second look uses what is remembered
    const asked = calls.filter((c) => c.method === "eval").length;
    await server.gm.maps();
    expect(calls.filter((c) => c.method === "eval").length).toBe(asked);
    // asked again on request
    await server.gm.maps(true);
    expect(calls.filter((c) => c.method === "eval").length).toBe(asked * 2);

    const found = await server.gm.mapSearch("cantina", 10);
    expect(found[0]).toMatch(/^\[map\] 2 place\(s\) on the planets' own maps/);
    expect(found).toContain('  Cantina "Theed"  | planet naboo, x -5200, z 4150');
    expect(found).toContain('  Cantina "Mos Eisley"  | planet tatooine, x 3468, z -4855');
    expect(await server.gm.mapSearch("medic theed", 10)).toContain('  Trainer, Trainer medic "Theed"  | planet naboo, x -5000, z 4100');
    expect(await server.gm.mapSearch("moisture farm", 10)).toEqual([]);

    // after a restart of this server the maps are still there
    const again = await boot(file);
    expect((await again.server.gm.maps()).length).toBe(2);
    expect(again.calls.filter((c) => c.method === "eval").length).toBe(0);
  });
});

describe("a character that answers by itself", () => {
  const farmer = { action: "place", kind: "npc", mobile: "noble", name: "Vess Tarkin", answers: true, about: "A nervous moisture farmer who owes a smuggler money.", planet: "naboo", x: -4895, z: 4106 };

  it("is placed as a listener, asks the Studio with the shared token and says the line through the game", async () => {
    const asked: Array<{ auth?: string; body: Record<string, unknown> }> = [];
    const studio = createHttpServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += String(chunk)));
      req.on("end", () => {
        asked.push({ auth: req.headers.authorization, body: JSON.parse(raw) as Record<string, unknown> });
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ line: "Keep your voice down.", seconds: 1.2, model: "test model" }));
      });
    });
    await new Promise<void>((resolve) => studio.listen(0, "127.0.0.1", resolve));
    closers.push(() => new Promise<void>((resolve) => void studio.close(() => resolve())));
    const voiceUrl = `http://127.0.0.1:${(studio.address() as AddressInfo).port}/studio/voice`;
    const { server, calls } = await boot(undefined, ["kira"], false, { voiceUrl, voiceToken: "author-token" });

    await expect(asPerson("operator", () => server.gm.world({ ...farmer, about: undefined }))).rejects.toThrow(/needs cast .* or about/);
    const placed = await asPerson("operator", () => server.gm.world(farmer));
    const id = /world change (wv-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(id).not.toBe("");
    expect(placed).toContain('noble "Vess Tarkin" on naboo at -4895 4106 (cannot be attacked, standing, answers by itself)');
    // to the game it is a character that reports what it hears
    expect(calls.find((c) => c.method === "world" && c.params.action === "place")?.params).toMatchObject({ change: id, listens: "1" });

    const heard = (text: string) => ({ ts: new Date(NOW).toISOString(), type: "scene", scene: id, actor: "9002", kind: "heard", who: "Kira", text, raw: "{}" });
    await server.gm.gameEvents([heard("Who is paying the raiders?")]);
    for (let i = 0; i < 300 && !calls.some((c) => c.method === "actor"); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(calls.find((c) => c.method === "actor")?.params).toMatchObject({ oid: "9002", do: "say", text: "Keep your voice down.", target: "Kira" });
    expect(asked[0]).toMatchObject({
      auth: "Bearer author-token",
      body: { character: "Vess Tarkin", about: "A nervous moisture farmer who owes a smuggler money.", place: "on the planet naboo", player: "Kira", text: "Who is paying the raiders?", said: [] },
    });
    // what a listening character of an agent hears is not answered here
    const before = asked.length;
    await server.gm.gameEvents([{ ...heard("Hello."), scene: "w-abcd1234" }]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked.length).toBe(before);
  });

  it("is refused, with what to do instead, on a server with no model to ask", async () => {
    const { server, calls } = await boot();
    const placed = await asPerson("operator", () => server.gm.world(farmer));
    expect(placed).toContain("NOT in the game: this server has no model to answer with (SWG_MCP_VOICE_URL is not set): place the character with listens instead");
    expect(calls.some((c) => c.method === "world" && c.params.action === "place")).toBe(false);
  });
});

describe("world", () => {
  const tent = { kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 64, z: -5104 };
  const raiders = { kind: "npc", mobile: "tusken_raider", name: "a sand raider", count: 6, radius: 25, wander: true, attackable: true, planet: "tatooine", x: 60, z: -5100 };

  it("places by hand with the owner's yes, on the planet's own game server, and takes it out again", async () => {
    const { server, calls } = await boot();
    expect(await server.gm.world({})).toContain("(the game master has put nothing into the world");
    await expect(server.gm.world({ action: "place", ...tent })).rejects.toThrow(/needs a person's approval/);
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: "object/building/x.iff", planet: "naboo", x: 1, z: 2 }))).rejects.toThrow(/under object\/static\/ or object\/tangible\//);
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", mobile: "noble", name: "Vess Tarkin", listens: true, planet: "naboo", x: -4895, z: 4106, yaw: 180 }));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(placed).toContain('noble "Vess Tarkin" on naboo at -4895 4106 (cannot be attacked, standing, listens)');
    expect(placed).toContain("in the game now (actors 9002)");
    const place = calls.find((c) => c.method === "world" && c.params.action === "place");
    expect(place).toMatchObject({ target: "10", params: { kind: "npc", change: id, scene: "naboo", x: "-4895", z: "4106", yaw: "180", mobile: "noble", name: "Vess Tarkin", listens: "1" } });
    expect(place?.params.attackable).toBeUndefined();
    // what its creatures pay is sent every time (#566), and the answer's tail is held to it
    expect(place?.params).toMatchObject({ loot: "none", xp: "stock" });
    expect(await server.gm.world({ action: "list" })).toBe(`${id}  in the game  placed by hand  noble "Vess Tarkin" on naboo at -4895 4106 (cannot be attacked, standing, listens)  [actors 9002]`);
    // creatures that drop their own loot and give no experience: what the game attached is in the change's result
    const looted = await asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4800, z: 4100, loot: "stock", xp: "none" }));
    expect(looted).toContain("thug on naboo at -4800 4100 (can be fought, back 300 s after a defeat, standing, drops its own loot, gives no XP)");
    expect(looted).toMatch(/in the game now \(actors \d+; stock loot on 1: table creature_loot, 2 items, up to 50 credits\)/);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place").at(-1)?.params).toMatchObject({ loot: "stock", xp: "none" });
    await expect(asPerson("operator", () => server.gm.world({ action: "place", ...tent, loot: "stock" }))).rejects.toThrow("the change: loot is for kind npc or lair (what a placed creature pays)");
    await asPerson("operator", () => server.gm.world({ action: "remove", change: /world change (w-[a-z0-9]{8})/.exec(looted)?.[1] ?? "" }));

    // a planet with no game server, and a creature the game does not know
    const far = await asPerson("operator", () => server.gm.world({ action: "place", ...tent, planet: "dantooine" }));
    expect(far).toContain("dantooine is not running now; it starts when a player travels there. Nothing was placed; it will be placed when it is up");
    // refused before it is saved, before a person is asked, and before the game is
    await expect(server.gm.world({ action: "place", kind: "npc", mobile: "no_such_creature", planet: "naboo", x: 1, z: 2 })).rejects.toThrow(/the game has no creature named "no_such_creature"\..* Nothing was sent to the game\./);
    expect(await server.gm.world({ action: "list" })).not.toContain("no_such_creature");
    // at the next look nothing is tried and nothing is said again: it waits
    const before = calls.filter((c) => c.method === "world" && c.params.action === "place").length;
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place").length).toBe(before);
    expect(await server.gm.world({ action: "list" })).toContain("waiting to be placed  placed by hand  object/static/structure/general/camp_tent_s01.iff on dantooine at 64 -5104  [waiting for dantooine]");

    await expect(server.gm.world({ action: "remove", change: id })).rejects.toThrow(/needs a person's approval/);
    expect(await asPerson("operator", () => server.gm.world({ action: "remove", change: id }))).toContain(`removed ${id}`);
    // the stock-loot thug placed and removed above, then this change
    expect(calls.filter((c) => c.method === "world" && c.params.action === "remove").map((c) => `${c.target} ${c.params.oids}`)).toEqual(["10 9003", "10 9001"]);
    await expect(asPerson("operator", () => server.gm.world({ action: "remove", change: id }))).rejects.toThrow(/no world change/);
    expect(await server.gm.world({ action: "list", all: true })).toContain(`${id}  removed  placed by hand`);
  });

  it("places what a phase of an arc lists, puts it back after a restart and a loss, and takes it out when the phase ends", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-world-")), "stories.db");
    const { server, calls, cluster, world } = await boot(file);
    const store = await sharedStore({ file }, {});
    const lean = { kind: "gcw", region: "gcw_region_tatooine_10", side: "imperial", points: 3000 };
    const drafted = await server.gm.draft({
      kind: "arc",
      title: "The Smuggler War",
      summary: "Someone is paying raiders to bleed the farms.",
      text: "A rival smuggler wants the moisture farmers gone.",
      data: { phases: [{ title: "The raids", text: "Raider camps ring Anchorhead.", world: [raiders, tent, lean] }, { title: "The paymaster", text: "Dravis is known." }] },
    });
    const id = /draft (\S+) saved/.exec(drafted)?.[1] ?? "";
    await expect(server.gm.draft({ kind: "arc", title: "T", summary: "S", text: "X", data: { phases: [{ title: "A", text: "x", world: [{ kind: "npc", planet: "tatooine", x: 1, z: 2 }] }] } })).rejects.toThrow(/phase 1 world 1: give mobile/);
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    expect(await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).toContain("Its 3 world change(s) are being placed");
    const places = () => calls.filter((c) => c.method === "world" && (c.params.action === "place" || c.params.action === "gcw")).map((c) => `${c.target} ${c.params.action} ${c.params.kind ?? `${c.params.side} ${c.params.points}`}`);
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(places()).toEqual(["13 place npc", "13 place object", "any gcw imperial 3000"]);
    const listed = await server.gm.world({ action: "list", arc: id });
    expect(listed.split("\n")).toHaveLength(3);
    expect(listed).toContain(`in the game  arc ${id}, phase 1  6 x tusken_raider "a sand raider" on tatooine at 60 -5100`);
    expect(listed).toContain("3000 war points for the Empire in gcw_region_tatooine_10  [region=gcw_region_tatooine_10 side=imperial points=3000]");
    const read = await server.gm.arc({ action: "read", arc: id });
    expect(read).toContain("while it runs, the world holds: 6 x tusken_raider");
    expect(read).toContain('[world] in the game: 6 x tusken_raider "a sand raider" on tatooine at 60 -5100');
    const mine = (await store.worldChanges({ arc: id }))[0];
    await expect(asPerson("operator", () => server.gm.world({ action: "remove", change: mine?.id }))).rejects.toThrow(/belongs to arc .* it leaves when that phase ends/);

    // nothing changed: a look asks the game what is still there, and does nothing else
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "check").at(-1)).toMatchObject({ target: "13", params: { oids: "9001,9003" } });
    expect(places()).toHaveLength(3);

    // the planet's game server restarted alone: the patrol's keeper is gone, the tent too
    world.gone.add("9001").add("9003");
    expect((await server.gm.syncWorld()).map((l) => l.slice(0, 8))).toEqual(["put back", "put back"]);
    expect(places().slice(3)).toEqual(["13 place npc", "13 place object"]);
    // whatever was left of each is taken out first, so nothing is doubled
    const removes = () => calls.filter((c) => c.method === "world" && c.params.action === "remove").map((c) => `${c.target} ${c.params.oids}`);
    expect(removes()).toEqual(["13 9001", "13 9003"]);

    // the whole game restarted: characters and objects are put back, the war score is the game's to keep
    cluster.startedAt = "2026-12-16T09:00:00.000000000Z";
    const back = await server.gm.syncWorld();
    expect(back).toHaveLength(2);
    expect(places().slice(5)).toEqual(["13 place npc", "13 place object"]);
    const log = await server.gm.arc({ action: "read", arc: id });
    expect(log).toContain("[world] put back after the game restarted: 6 x tusken_raider");
    expect(log).toContain("[world] put back (it was gone from the game): 6 x tusken_raider");
    // nothing of the old start is asked to be removed: it went with it
    expect(removes()).toHaveLength(2);

    // the phase ends: everything it put there leaves, and the score is given back
    expect(await server.gm.arc({ action: "advance", arc: id, text: "The raiders were driven off." })).toContain('phase 2 of 2 "The paymaster" began');
    const out = await server.gm.syncWorld();
    expect(await server.gm.world({ action: "list", arc: id })).toBe(`(arc ${id} has nothing in the world now)`);
    expect(out).toEqual([]);
    expect(removes().slice(2).map((r) => r.slice(0, 2))).toEqual(["13", "13"]);
    expect(places().at(-1)).toBe("any gcw rebel 3000");
    expect(await server.gm.arc({ action: "read", arc: id })).toContain("[world] taken out: 3000 war points for the Empire in gcw_region_tatooine_10");
    expect((await store.worldChanges({ arc: id, states: ["removed"] })).length).toBe(3);
  });

  it("the schedule runs with no agent: an armed arc starts by itself and its change is placed, expires and it is taken out, its follower starts and the branch not taken is missed; Stop everything holds it, and a restart starts what was due, late", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-schedule-")), "stories.db");
    const { server, calls } = await boot(file);
    const store = await sharedStore({ file }, {});
    const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
    const write = async (title: string, data: Record<string, unknown>, when: { starts?: string; ends?: string } = {}) => {
      const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title, summary: "S", text: "x", ...when, data }))?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", at(0));
      return id;
    };
    const outcomes = [
      { id: "held", label: "Anchorhead held" },
      { id: "fell", label: "Anchorhead fell" },
    ];
    const raids = await write("The Raids", { outcomes, phases: [{ title: "The camp", text: "A camp at Anchorhead.", days: 3, world: [tent], onTime: "fell" }] }, { starts: at(2), ends: at(5) });
    const after = await write("The Long Night", { phases: [{ title: "Night", text: "x", days: 3 }], schedule: { follows: [{ arc: raids, outcomes: ["expired"] }] } });
    const held = await write("The Feast", { phases: [{ title: "Feast", text: "x", days: 3 }], schedule: { follows: [{ arc: raids, outcomes: ["held"] }] } });
    const closed = await write("The Old Fair", { phases: [{ title: "Fair", text: "x", days: 3 }], schedule: { startBy: at(-24 * 60) } }, { starts: at(-48 * 60) });
    const later = await write("The Market", { phases: [{ title: "Market", text: "x", days: 3 }] }, { starts: at(10) });
    const places = () => calls.filter((c) => c.method === "world" && c.params.action === "place").length;
    const removes = () => calls.filter((c) => c.method === "world" && c.params.action === "remove").length;
    const place = async (id: string) => store.getArcSchedule(id);
    tick = NOW;
    try {
      // An agent asks: it waits for a person. A person puts each on the roadmap.
      await expect(server.gm.arc({ action: "schedule", arc: raids })).rejects.toThrow(/needs a person's approval: putting the arc "The Raids" on the roadmap/);
      for (const id of [raids, after, held, closed, later]) expect(await asPerson("operator", () => server.gm.arc({ action: "schedule", arc: id }))).toContain(`arc ${id} is on the roadmap`);
      expect(await asPerson("operator", () => server.gm.arc({ action: "read", arc: closed }))).toContain("[schedule] put on the roadmap by operator");
      await expect(asPerson("operator", () => server.gm.arc({ action: "schedule", arc: raids }))).rejects.toThrow(/is already on the roadmap/);
      expect(await server.gm.arc({ action: "read", arc: raids })).toContain("WHEN IT RUNS (written with the arc; on the roadmap, scheduled: armed: the clock looks at it within a minute): starts not before 2026-12-16 12:02 UTC; it expires at 2026-12-16 12:05 UTC");

      // 12:00: the window of the old fair closed before it was armed, so it is missed; the raids wait for their window
      await server.gm.clock();
      expect(await place(closed)).toMatchObject({ state: "missed", status: "its window closed at 2026-12-15 12:00 UTC before it started" });
      // a missed arc is what happened: nobody starts it by hand either
      await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: closed }))).rejects.toThrow(/was missed \(its window closed .*\)\. An arc runs once/);
      expect(await place(raids)).toMatchObject({ state: "armed", status: "not before 2026-12-16 12:02 UTC" });
      expect(await server.gm.arc({ action: "list" })).toContain(`${raids}  "The Raids"  approved, on the roadmap (scheduled): not before 2026-12-16 12:02 UTC`);

      // 12:02, nobody connected: it starts by itself, and its tent is placed
      tick = NOW + 2 * 60_000;
      expect((await server.gm.clock()).schedule.map((m) => m.text)).toEqual(['"The Raids" started by its schedule']);
      await server.gm.syncWorld();
      expect(places()).toBe(1);
      expect(await store.getArcRun(raids)).toMatchObject({ state: "running" });

      // 12:05: it expires at its end by date and its tent is taken out; the arc that follows it on "expired" starts that minute, the one on "held" is missed
      tick = NOW + 5 * 60_000;
      const moved = (await server.gm.clock()).schedule.map((m) => `${m.what} ${m.title}`);
      expect(moved).toEqual(["expired The Raids", "started The Long Night", "missed The Feast"]);
      await server.gm.syncWorld();
      expect(removes()).toBe(1);
      expect(await store.getArcRun(raids)).toMatchObject({ state: "ended", endCause: "expired" });
      expect(await store.getArcRun(raids).then((r) => r?.outcome)).toBeUndefined();
      expect(await place(held)).toMatchObject({ state: "missed", status: "The Raids expired" });
      expect(await server.gm.arc({ action: "read", arc: raids })).toContain('[expired] the arc expired in phase 1 "The camp": its end by date (2026-12-16 12:05 UTC) has passed');

      // Stop everything: the market, due at 12:10, does not start while the schedule is held
      expect(await asPerson("operator", () => server.gm.stop({ text: "a bad night" }))).toContain("held the schedule");
      expect((await store.getArcRun(after))?.suspendedBy).toBe("stop");
      tick = NOW + 11 * 60_000;
      expect((await server.gm.clock()).schedule).toEqual([]);
      expect(await store.getArcRun(later)).toBeUndefined();
      await expect(server.gm.arc({ action: "release" })).rejects.toThrow(/needs a person's approval: releasing the schedule/);
      expect(await asPerson("operator", () => server.gm.arc({ action: "release" }))).toContain("the schedule is released (it was held since");

      // The service is stopped across 12:11 to 12:40 and started again: the market starts late, and its log says how late
      tick = NOW + 40 * 60_000;
      const again = await boot(file);
      expect((await again.server.gm.clock()).schedule.map((m) => m.text)).toEqual(['"The Market" started by its schedule, 30 min after its date (the service was not running, or the schedule was held or switched off)']);
      expect(await again.server.gm.arc({ action: "read", arc: later })).toContain("began by its schedule with phase 1 of 1 \"Market\", 30 min after its date");
      // a person's pause by Stop everything is not undone by the schedule
      expect((await store.getArcRun(after))?.state).toBe("suspended");
    } finally {
      tick = NOW;
    }
  });

  it("agents are told what is coming (#191, slice 6): an armed arc five days ahead in situation and lore, with its summary and none of its phases; the roadmap for the author", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-coming-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();
    const write = async (title: string, summary: string, data: Record<string, unknown>, starts?: string) => {
      const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title, summary, text: "x", ...(starts ? { starts } : {}), data }))?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", at(0));
      return id;
    };
    const raids = await write("The Raids", "Raiders gather in the dunes.", { phases: [{ title: "The camp", text: "THE SECRET OF PHASE ONE", days: 7 }] }, at(5));
    const later = await write("The Long Night", "The lights go out.", { phases: [{ title: "Night", text: "x", days: 3 }] }, at(40));
    const after = await write("The Reckoning", "Debts come due.", { phases: [{ title: "Debts", text: "x", days: 3 }], schedule: { follows: [{ arc: raids, afterDays: 2 }] } });
    for (const id of [raids, later, after]) await asPerson("operator", () => server.gm.arc({ action: "schedule", arc: id }));
    tick = NOW;
    try {
      const coming = `coming: The Raids, from ${at(5).slice(0, 10)}: Raiders gather in the dunes.  (${raids})`;
      const situation = await server.gm.situation({ player: "kira" });
      expect(situation).toContain(coming);
      expect(situation).not.toContain("THE SECRET OF PHASE ONE");
      expect(situation).not.toContain("The Long Night");
      const lore = await server.gm.lore({});
      expect(lore).toContain(coming);
      expect(lore).not.toContain("THE SECRET OF PHASE ONE");
      // the roadmap: by date, the follower estimated after the raids and its two days after
      const roadmap = await server.gm.arc({ action: "roadmap" });
      expect(roadmap.split("\n").slice(1, 4)).toEqual([
        `planned ${at(5).slice(0, 10)} to ${at(12).slice(0, 10)}: The Raids: Raiders gather in the dunes.  (${raids})`,
        `planned, estimated about ${at(14).slice(0, 10)} to about ${at(17).slice(0, 10)}: The Reckoning: Debts come due.; follows The Raids  (${after})`,
        `planned ${at(40).slice(0, 10)} to ${at(43).slice(0, 10)}: The Long Night: The lights go out.  (${later})`,
      ]);
      expect(roadmap).toContain("Announced to agents now (seven days before):");
      expect(roadmap).not.toContain("THE SECRET OF PHASE ONE");
      // the Studio's author reads it, and starts nothing
      const author = roleNamed("author")!;
      expect(author.tools).toContain("arc");
      expect(await refusal(author, "arc", { action: "roadmap" })).toBeUndefined();
      expect(await refusal(author, "arc", { action: "start", arc: raids })).toBeDefined();
    } finally {
      tick = NOW;
    }
  });

  it("an arc for May next year (#318): the roadmap reads the dates asked for, and a draft over an armed arc is saved with a warning the author reads", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-may-")), "stories.db");
    const { server } = await boot(file);
    const store = await sharedStore({ file }, {});
    tick = NOW;
    try {
      // approved and armed: 1 to 21 May next year
      const watch = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The May Watch", summary: "A signal from the dunes.", text: "x", starts: "2027-05-01T00:00:00Z", data: { phases: [{ title: "Listening", text: "x", days: 20 }] } }))?.[1] ?? "";
      await store.setContentState(watch, "approved", "operator", new Date(NOW).toISOString());
      await asPerson("operator", () => server.gm.arc({ action: "schedule", arc: watch }));
      // the next ninety days end in March: May is not in them, and the reply says how to read further
      const near = await server.gm.arc({ action: "roadmap" });
      expect(near.split("\n")[0]).toBe('ROADMAP, the next 90 days, to 2027-03-16 (from and to read other dates, up to a year and a half ahead) (the Roadmap page has the year; dates marked "about" are estimates, never dates the service keeps):');
      expect(near).not.toContain("The May Watch");
      // read for May, it is there
      const may = await server.gm.arc({ action: "roadmap", from: "2027-05-01", to: "2027-05-31" });
      expect(may.split("\n")).toEqual([
        'ROADMAP, from 2027-05-01 to 2027-05-31 (the Roadmap page has the year; dates marked "about" are estimates, never dates the service keeps):',
        `planned 2027-05-01 to 2027-05-21: The May Watch: A signal from the dunes.  (${watch})`,
      ]);
      expect(await server.gm.arc({ action: "roadmap", from: "2027-06-01", to: "2027-06-30" })).toContain("(nothing runs, and nothing is on the roadmap, in these dates)");
      await expect(server.gm.arc({ action: "roadmap", from: "2028-07-01", to: "2028-07-31" })).rejects.toThrow(/at most a year and a half ahead, to 2028-06-16/);
      // the Studio's author may read any window
      expect(await refusal(roleNamed("author")!, "arc", { action: "roadmap", from: "2027-05-01", to: "2027-05-31" })).toBeUndefined();
      // a draft inside it is saved, with a warning in the reply
      const reply = await server.gm.draft({ kind: "arc", title: "The May Signal", summary: "Someone answers.", text: "x", starts: "2027-05-10T00:00:00Z", data: { phases: [{ title: "Answer", text: "x", days: 7 }] } });
      const signal = /draft (\S+) saved/.exec(reply)?.[1] ?? "";
      expect(signal).not.toBe("");
      expect((await store.getContent(signal))?.state).toBe("draft");
      expect(reply).toContain("WARNING: ITS DATES OVERLAP WHAT IS PLANNED. It was saved all the same, and a person sees this on the Server lore and Roadmap pages before approving it:");
      expect(reply).toContain(`- Its dates (2027-05-10 to 2027-05-17) overlap The May Watch (on the roadmap from 2027-05-01 to 2027-05-21).  (${watch})`);
      expect(reply).toContain("- This server runs 2 at once (Settings), so it could run beside them; a person decides whether it should.");
      expect(reply).toContain(`send the draft again with id=${signal}`);
      // moved after it: saved with no warning
      const moved = await server.gm.draft({ id: signal, title: "The May Signal", summary: "Someone answers.", text: "x", starts: "2027-05-22T00:00:00Z", data: { phases: [{ title: "Answer", text: "x", days: 7 }] } });
      expect(moved).toContain(`draft ${signal} saved`);
      expect(moved).not.toContain("WARNING");
    } finally {
      tick = NOW;
    }
  });

  it("drops what never reached the game when its arc is cancelled, even with the game down", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-world-")), "stories.db");
    const { server, cluster } = await boot(file);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "Far Away", summary: "S", text: "X", data: { phases: [{ title: "One", text: "x", world: [{ ...tent, planet: "dantooine" }] }] } }))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    await server.gm.syncWorld();
    expect(await server.gm.world({ action: "list", arc: id })).toContain("waiting to be placed");
    cluster.status = "exited";
    await asPerson("operator", () => server.gm.arc({ action: "cancel", arc: id }));
    // the cancel has already asked for a look; this one waits for it
    await server.gm.syncWorld();
    expect(await server.gm.world({ action: "list", arc: id })).toBe(`(arc ${id} has nothing in the world now)`);
    expect(await server.gm.arc({ action: "read", arc: id })).toContain("[world] taken out: object/static/structure/general/camp_tent_s01.iff on dantooine at 64 -5104");
  });

  it("places a cast entry of the lore by its creature, under its title", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-world-")), "stories.db");
    const { server, calls } = await boot(file);
    const store = await sharedStore({ file }, {});
    const cast = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "cast", title: "Vess Tarkin", summary: "A moisture farmer who owes Dravis money.", text: "Nervous, proud.", data: { mobile: "noble", mood: "npc_sitting_chair" } }))?.[1] ?? "";
    const draft = await asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", cast, planet: "naboo", x: 1, z: 2 }));
    expect(draft).toContain("is not an approved cast entry of the lore");
    await store.setContentState(cast, "approved", "operator", "2026-12-16T12:00:00.000Z");
    expect(await asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", cast, planet: "naboo", x: 1, z: 2 }))).toContain("in the game now");
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place").at(-1)?.params).toMatchObject({ mobile: "noble", name: "Vess Tarkin", mood: "npc_sitting_chair" });
  });
});

describe("names checked against the game", () => {
  const sent = (calls: Array<{ method: string }>, ...methods: string[]) => calls.filter((c) => methods.includes(c.method)).length;

  it("a scene cast with a creature the game does not have is refused with close names, and nothing reaches the game", async () => {
    const { server, calls } = await boot();
    await expect(server.gm.scene({ player: "kira", scene: "alley", mobile: "crime_lord", count: 2 })).rejects.toThrow('the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard. Nothing was sent to the game.');
    await expect(server.gm.spawn({ player: "kira", mobile: "crime_lord" })).rejects.toThrow('Names with "crime": criminal, crimelord_guard.');
    expect(calls).toEqual([]);
  });

  it("a grant of an item, a buff, a skill, an xp type or an object the game does not have is refused the same way", async () => {
    const { server, calls } = await boot();
    await expect(server.gm.grant({ player: "kira", kind: "static_item", name: "item_made_up" })).rejects.toThrow("item_made_up: refused (name: master_item.tab has no row item_made_up: look the name up with catalog kind=item)");
    // before a person is asked: a bulk grant of something that does not exist is not parked for approval
    await expect(server.gm.grant({ player: "kira", kind: "static_item", name: "item_made_up", count: 50 })).rejects.toThrow("item_made_up: refused (name: master_item.tab has no row item_made_up: look the name up with catalog kind=item)");
    await expect(server.gm.grant({ player: "kira", kind: "buff", name: "no_such_creature" })).rejects.toThrow(/the game has no buff named/);
    await expect(server.gm.grant({ player: "kira", kind: "skill", name: "no_such_creature" })).rejects.toThrow(/the game has no skill named/);
    await expect(server.gm.grant({ player: "kira", kind: "xp", name: "no_such_creature", count: 100 })).rejects.toThrow(/the game has no xp type named/);
    await expect(server.gm.grant({ player: "kira", kind: "template", name: "object/tangible/item_made_up.iff" })).rejects.toThrow("refused (name: the game has neither a compiled template nor a source file object/tangible/item_made_up.iff");
    expect(calls).toEqual([]);
  });

  it("a name the game has passes, and is looked up once in a few minutes", async () => {
    const { server, calls, world } = await boot();
    const cast = await server.gm.scene({ player: "kira", scene: "alley", mobile: "thug" });
    expect(cast).toContain("501");
    expect(cast).not.toContain("not checked");
    expect(world.lookups).toBe(1);
    await server.gm.scene({ player: "kira", scene: "alley-two", mobile: "thug" });
    await server.gm.spawn({ player: "kira", mobile: "thug" });
    expect(world.lookups).toBe(1);
    expect(await server.gm.grant({ player: "kira", kind: "static_item", name: "item_stimpack_a_02_01" })).not.toContain("not checked");
    expect(await server.gm.grant({ player: "kira", kind: "credits", count: 100 })).not.toContain("not checked");
    expect(world.lookups).toBe(1);
    expect(sent(calls, "scene", "spawn", "grant")).toBe(5);
  });

  it("an unread creature name is reported, and an unread item is refused", async () => {
    const { server, calls, world } = await boot();
    world.tablesDown = true;
    const cast = await server.gm.scene({ player: "kira", scene: "alley", mobile: "crime_lord" });
    expect(cast).toContain("501");
    expect(cast).toContain('name not checked: creature "crime_lord" (the game\'s tables could not be read)');
    await expect(server.gm.grant({ player: "kira", kind: "static_item", name: "item_made_up" })).rejects.toThrow("not known: refused (name: the game's master_item.tab could not be read");
    expect(sent(calls, "scene", "grant")).toBe(1);
    // nothing was kept of an answer nobody could give: the name is asked for again
    world.tablesDown = false;
    await expect(server.gm.scene({ player: "kira", scene: "alley", mobile: "crime_lord" })).rejects.toThrow(/the game has no creature named "crime_lord"/);
    expect(sent(calls, "scene")).toBe(1);
  });

  it("a quest written live is refused for a relic, a target or a reward the game does not have, before any of it is sent", async () => {
    const { server, calls } = await boot();
    const quest = {
      player: "kira",
      action: "create",
      title: "Eyes on the Camp",
      text: "Find the camp.",
      tasks: [
        { relic: "relic_goto_global_generic", title: "Find the camp", text: "Get close.", planet: "tatooine", x: 120, z: -5200, place: "Raider camp" },
        { relic: "relic_destroy_tusken_raider", target: "crime_lord", title: "Drive them off", text: "Defeat them.", count: 3 },
      ],
      rewards: [{ kind: "credits", count: 500 }],
      then: { title: "After", text: "x", tasks: [{ relic: "no_such_creature", title: "Call", text: "x" }], rewards: [{ kind: "static_item", name: "item_made_up" }] },
    };
    const refused = await server.gm.chronicle(quest).catch((e: Error) => e.message);
    expect(refused).toContain('the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard.');
    expect(refused).toContain('the game has no relic named "no_such_creature".');
    expect(refused).toContain('the game has no item named "item_made_up".');
    expect(refused).toContain("Nothing was sent to the game.");
    expect(calls).toEqual([]);
    // with names the game has, it is written
    const { then: _then, ...alone } = quest;
    expect(await server.gm.chronicle({ ...alone, tasks: [quest.tasks[0], { ...quest.tasks[1], target: "tusken_raider" }] })).not.toContain("not checked");
    expect(calls.filter((c) => c.method === "chronicle").map((c) => c.params.action)).toEqual(["draft", "task", "task", "start"]);
  });

  it("sends the numeric perform type through chronicle task on a bridge that advertises support", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { helloBridge: 10, chroniclePerform: true });
    const task = { relic: "relic_perform_eisley_cantina", title: "Cantina set", text: "Perform in the cantina." };
    const quest = { player: "kira", action: "create", title: "An evening set", text: "Play a set." };
    for (const [relic, what] of [[task.relic, undefined], ["custom_cantina_set", 2]] as const) {
      const start = calls.length;
      await server.gm.chronicle({ ...quest, tasks: [{ ...task, relic, what }] });
      const sent = calls.slice(start).filter((c) => c.method === "chronicle");
      expect(sent.map((c) => c.params.action)).toEqual(["draft", "task", "start"]);
      const { id: _id, ...wire } = sent[1]!.params;
      expect(wire).toEqual({ player: "kira", action: "task", ...task, relic, what: String(what ?? 0) });
    }
  });

  it("refuses unsupported or invalid perform and retrieve tasks before drafting any part of a chain", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { helloBridge: 10 });
    const task = { relic: "relic_perform_eisley_cantina", title: "Cantina set", text: "Perform in the cantina." };
    const quest = { player: "kira", action: "create", title: "An evening set", text: "Play a set.", tasks: [task] };
    await expect(server.gm.chronicle(quest)).rejects.toThrow(/chroniclePerform=1.*the game runs bridge 10/);
    await expect(server.gm.chronicle({ ...quest, tasks: [{ ...task, what: 4 }] })).rejects.toThrow(/whole number from 0 to 3/);
    await expect(server.gm.chronicle({ ...quest, tasks: [{ ...task, relic: "relic_perform_named_message", what: 2 }] })).rejects.toThrow(/only a perform relic/);
    for (const relic of ["relic_perform_darklighter_estate", "relic_perform_kaadara_cantina"]) {
      await expect(server.gm.chronicle({ ...quest, tasks: [{ ...task, relic }] })).rejects.toThrow(/needs its own waypoint/);
    }
    for (const relic of ["saga_test_retrieve_item_01", "custom_recovery"]) {
      await expect(server.gm.chronicle({ ...quest, tasks: [{ ...task, relic }] })).rejects.toThrow(/never completes a retrieve relic.*find=true/);
    }
    await expect(server.gm.chronicle({
      ...quest, tasks: [{ ...task, relic: "relic_comm_message_box", message: "Welcome." }], then: quest,
    })).rejects.toThrow(/chroniclePerform=1/);
    expect(calls.filter((c) => c.method === "chronicle")).toEqual([]);
  });

  it("a quest, a badge, a collection and a prop's object are looked up too", async () => {
    const { server, calls } = await boot();
    await expect(server.gm.quest({ player: "kira", action: "grant", name: "quest/crime_lord" })).rejects.toThrow('the game has no quest named "crime_lord". Names with "crime": crime_scene_cleanup.');
    await expect(server.gm.badge({ player: "kira", action: "grant", name: "no_such_creature" })).rejects.toThrow(/the game has no badge named/);
    await expect(server.gm.collection({ player: "kira", action: "add", name: "no_such_creature" })).rejects.toThrow(/the game has no collection slot named/);
    await expect(server.gm.collection({ player: "kira", action: "status", name: "no_such_creature" })).rejects.toThrow(/the game has no collection named/);
    await expect(server.gm.prop({ player: "kira", name: "A crate", template: "object/tangible/item_made_up.iff" })).rejects.toThrow("refused (name: the game has neither a compiled template nor a source file object/tangible/item_made_up.iff");
    await expect(server.gm.narrate({ player: "kira", how: "comm", text: "Citizen.", portrait: "object/mobile/no_such_creature.iff" })).rejects.toThrow(/the game has no object template named/);
    expect(calls).toEqual([]);
    expect(await server.gm.quest({ player: "kira", action: "status", name: "legacy_head_start" })).not.toContain("not checked");
    expect(await server.gm.quest({ player: "kira", action: "list" })).not.toContain("not checked");
    expect(sent(calls, "quest")).toBe(2);
  });

  it("a cast entry and an arc are refused as drafts while they name what the game does not have", async () => {
    const { server } = await boot();
    await expect(server.gm.draft({ kind: "cast", title: "The Boss", summary: "Runs the docks.", text: "Cold.", data: { mobile: "crime_lord" } })).rejects.toThrow(/the game has no creature named "crime_lord"\. Names with "crime": criminal, crimelord_guard\.\nNothing was saved\./);
    const phase = { title: "The raids", text: "Raiders come.", world: [{ kind: "npc", mobile: "no_such_creature", planet: "naboo", x: -4860, z: 4160 }], rewards: [{ kind: "static_item", name: "item_made_up" }] };
    const refused = await server.gm.draft({ kind: "arc", title: "The Raids", summary: "S", text: "X", data: { phases: [phase] } }).catch((e: Error) => e.message);
    expect(refused).toContain("the arc names something this game does not have, or puts something where no player can stand. Nothing was saved.");
    expect(refused).toContain('1. the game has no creature named "no_such_creature".');
    expect(refused).toContain('2. the game has no item named "item_made_up".');
    expect(await server.gm.lore({ kind: "arc", drafts: true })).toBe("(no arc in the lore or in draft)");
  });

  it("a cast entry whose creature the game does not have is not put into the world, and the change says why", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-names-")), "stories.db");
    const { server, calls, world } = await boot(file);
    const store = await sharedStore({ file }, {});
    // saved while the game's tables could not be read: nobody could say the creature does not exist
    world.tablesDown = true;
    const cast = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "cast", title: "The Boss", summary: "Runs the docks.", text: "Cold.", data: { mobile: "crime_lord" } }))?.[1] ?? "";
    world.tablesDown = false;
    await store.setContentState(cast, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", kind: "npc", cast, planet: "naboo", x: -4860, z: 4160 }));
    expect(placed).toContain('NOT in the game: the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard.');
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place")).toEqual([]);
  });
});

describe("chronicle rewards and chains", () => {
  const quest = {
    player: "kira",
    action: "create",
    title: "Eyes on the Camp",
    text: "Find the raider camp. Dravis pays 500 credits.",
    by: "Dravis",
    tasks: [{ relic: "relic_goto_global_generic", title: "Find the camp", text: "Get close.", planet: "tatooine", x: 120, z: -5200, place: "Raider camp" }],
    rewards: [{ kind: "credits", count: 500 }, { kind: "static_item", name: "item_stimpack_a_02_01" }],
    then: {
      title: "Break the Camp",
      text: "Five of them, and the job is done.",
      by: "Dravis",
      tasks: [{ relic: "relic_destroy_tusken_raider", title: "Drive them off", text: "Defeat the raiders.", count: 5 }],
      rewards: [{ kind: "xp", name: "quest_combat", count: 2000 }],
    },
  };
  const event = (kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind, title: "x", tasks: 1, ...extra };
    return { ...raw, raw: JSON.stringify(raw) };
  };

  it("pays a completed quest once, starts the quest that follows, and logs it all in the story", async () => {
    const { server, calls, world } = await boot();
    // each quest the game writes is an object of its own (700, then 701), as in the game: what is owed is kept by it
    world.manyQuests = true;
    const story = /story (\S+) opened/.exec(await server.gm.story({ action: "open", player: "kira", title: "The Camp", brief: BRIEF }))?.[1] ?? "";
    const started = await server.gm.chronicle({ ...quest, story });
    expect(started).toContain('when it completes this server pays 500 credits, item_stimpack_a_02_01 and starts "Break the Camp", with no agent needed');
    const grants = () => calls.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.name ?? ""} ${c.params.count ?? ""}`.replace(/\s+/g, " ").trim());
    const starts = () => calls.filter((c) => c.method === "chronicle" && c.params.action === "draft").map((c) => c.params.title);
    expect(grants()).toEqual([]);

    await server.gm.gameEvents([event("activated"), event("task", { task: 1 })]);
    expect(grants()).toEqual([]);
    await server.gm.gameEvents([event("complete")]);
    expect(grants()).toEqual(["credits 500", "static_item item_stimpack_a_02_01 1"]);
    expect(starts()).toEqual(["Eyes on the Camp", "Break the Camp"]);
    const log = await server.gm.story({ action: "read", story });
    expect(log).toContain('[chronicle] "Eyes on the Camp": task 1 of 1 done');
    expect(log).toContain('[chronicle] "Eyes on the Camp" complete; rewards: 500 credits paid, item_stimpack_a_02_01 paid; the next quest was started: "Break the Camp"');

    // the second quest: completing it pays its own reward, and nothing follows
    await server.gm.gameEvents([event("complete", { oid: "701" })]);
    expect(grants()).toEqual(["credits 500", "static_item item_stimpack_a_02_01 1", "xp quest_combat 2000"]);
    expect(starts()).toHaveLength(2);
    // reported again (a reader that restarted): nothing is paid twice
    await server.gm.gameEvents([event("complete"), event("complete", { oid: "701" }), event("task", { task: 1 })]);
    expect(grants()).toHaveLength(3);
  });

  it("pays nothing for an abandoned quest, and ignores quests it did not write", async () => {
    const { server, calls } = await boot();
    const story = /story (\S+) opened/.exec(await server.gm.story({ action: "open", player: "kira", title: "The Camp", brief: BRIEF }))?.[1] ?? "";
    await server.gm.gameEvents([event("complete")]);
    await server.gm.chronicle({ ...quest, story });
    await server.gm.gameEvents([event("abandoned"), event("complete")]);
    expect(calls.filter((c) => c.method === "grant")).toEqual([]);
    expect(await server.gm.story({ action: "read", story })).toContain('"Eyes on the Camp" was abandoned; nothing was paid and the quest that would follow was not started');
  });

  it("checks rewards by the grant rules, and the length of a chain", async () => {
    const { server } = await boot();
    const make = (extra: Record<string, unknown>) => server.gm.chronicle({ ...quest, then: undefined, ...extra });
    await expect(make({ rewards: [{ kind: "skill", name: "x" }] })).rejects.toThrow(/reward 1 kind must be one of static_item, credits, xp, buff/);
    await expect(make({ rewards: [{ kind: "credits", count: 5_000_000 }] })).rejects.toThrow(/needs a person's approval: reward 1 pays 5000000 credits, which is above the cap/);
    await expect(make({ rewards: [{ kind: "static_item" }] })).rejects.toThrow(/reward 1 name/);
    await expect(make({ rewards: Array.from({ length: 6 }, () => ({ kind: "credits", count: 1 })) })).rejects.toThrow(/up to 5 rewards/);
    const link = (n: number): Record<string, unknown> => ({ title: `Part ${n}`, text: "x", tasks: quest.tasks, ...(n < 6 ? { then: link(n + 1) } : {}) });
    await expect(server.gm.chronicle({ player: "kira", action: "create", ...link(1) })).rejects.toThrow(/a chain is at most 5 quests/);
    await expect(make({ then: { title: "Next", text: "x", tasks: [] } })).rejects.toThrow(/quest 2 of the chain: tasks/);
    expect(await asPerson("operator", () => make({ rewards: [{ kind: "credits", count: 5_000_000 }] }))).toContain("pays 5000000 credits");
  });
});

describe("a reward with a choice (#402)", () => {
  const camp = {
    player: "kira",
    action: "create",
    title: "Eyes on the Camp",
    text: "Find the raider camp. Dravis lets you pick your pay.",
    by: "Dravis",
    tasks: [{ relic: "relic_goto_global_generic", title: "Find the camp", text: "Get close.", planet: "tatooine", x: 120, z: -5200, place: "Raider camp" }],
    rewards: [{ kind: "credits", count: 500 }],
    choose: [
      { label: "A medical stimpack", kind: "static_item", name: "item_stimpack_a_02_01" },
      { label: "Three hundred credits", kind: "credits", count: 300 },
      { label: "Combat experience", kind: "xp", name: "quest_combat", count: 2000 },
    ],
  };
  const event = (kind: string, oid = "700") => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid, kind, title: "x", tasks: 1 };
    return { ...raw, raw: JSON.stringify(raw) };
  };
  const heard = () => {
    const raw = { ts: "2026-12-16T12:30:00Z", type: "scene", kind: "heard", scene: "w-pell", actor: "9001", who: "Kira", text: "hello" };
    return { ...raw, raw: JSON.stringify(raw) } as never;
  };
  const login = () => {
    const raw = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
    return { ...raw, raw: JSON.stringify(raw) } as never;
  };
  /** Every opening of a reward's window has an id of its own: rc-<chronicle>-<n>. The chronicle's part of one. */
  const base = (id?: string) => (id ?? "").replace(/^(rc-\d+)-[0-9a-z]+$/, "$1");
  /** The current opening of a chronicle's reward window, as the game was last sent it. */
  const rcOf = (calls: Awaited<ReturnType<typeof boot>>["calls"], oid = "700") => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && base(c.params.ask) === `rc-${oid}`).at(-1)?.params.ask ?? `rc-${oid}`;
  /** A window's seconds, counted from its end just before it is sent (the test's clock moves a little at every reading): an hour. */
  const hour = (s?: string) => (Number(s) > 3590 && Number(s) <= 3600 ? "hour" : s);
  const made = async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choose-")), "stories.db");
    const game = await boot(file);
    const store = await sharedStore({ file }, {});
    const story = /story (\S+) opened/.exec(await game.server.gm.story({ action: "open", player: "kira", title: "The Camp", brief: BRIEF }))?.[1] ?? "";
    const grants = () => game.calls.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.name ?? ""} ${c.params.count ?? ""}`.replace(/\s+/g, " ").trim());
    const asks = () => game.calls.filter((c) => c.method === "ask" && c.params.action !== "close").map((c) => c.params);
    // in the order they were written
    const gifts = async () => (await store.gifts({ player: "kira", states: ["promised", "given", "dropped"] })).sort((a, b) => a.n - b.n).map((g) => `${g.state} ${g.kind} ${g.value} "${g.text}"`);
    const rc = (oid = "700") => rcOf(game.calls, oid);
    return { ...game, file, store, story, grants, asks, gifts, rc };
  };

  it("promises the most valuable option, opens the list window when the quest completes, and pays the one picked, once", async () => {
    const { server, store, story, grants, asks, gifts, rc } = await made();
    const started = await server.gm.chronicle({ ...camp, story });
    expect(started).toContain('when it completes this server pays 500 credits and asks kira in a list window to choose one of "A medical stimpack" (item_stimpack_a_02_01), "Three hundred credits" (300 credits), "Combat experience" (2000 quest_combat xp), and pays the one chosen, with no agent needed');
    // promised: the rewards, then the option worth the most (an item counts 1,000; 300 credits 300; 2,000 xp 200)
    expect(await gifts()).toEqual(['promised credits 500 "Eyes on the Camp"', 'promised static_item 1000 "Eyes on the Camp: the reward to choose"', `promised xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`]);
    expect(await store.giftSum({ player: "kira" })).toBe(1500 + GO_QUEST_VALUE);
    expect(asks()).toEqual([]);

    await server.gm.gameEvents([event("complete")]);
    // the rewards are paid, and one window asks, by the quest's own id
    expect(grants()).toEqual(["credits 500"]);
    expect(asks()).toMatchObject([{ player: "kira", ask: expect.stringMatching(/^rc-700-[0-9a-z]+$/), kind: "list", title: "Eyes on the Camp", text: '"Eyes on the Camp" is complete. Choose one reward:', choices: "A medical stimpack|Three hundred credits|Combat experience" }]);
    expect(await server.gm.playerHistory({ player: "kira" })).toContain('REWARDS TO CHOOSE (promised at the worth of the most valuable option until they pick)\n"Eyes on the Camp" (chronicle 700): 1. A medical stimpack; 2. Three hundred credits; 3. Combat experience; its window opened');

    await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1, text: "Three hundred credits" })]);
    expect(grants()).toEqual(["credits 500", "credits 300"]);
    // the pick is recorded as given, and the promise that held the most valuable option is let go: the budgets count what was paid
    expect(await gifts()).toEqual(['given credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`, 'given credits 300 "Eyes on the Camp: chose "Three hundred credits""']);
    expect(await store.giftSum({ player: "kira" })).toBe(800 + GO_QUEST_VALUE);
    const log = await server.gm.story({ action: "read", story });
    expect(log).toContain('"Eyes on the Camp" complete; rewards: 500 credits paid; the window to choose a reward was opened');
    expect(log).toContain('"Eyes on the Camp": kira chose "Three hundred credits"; paid');
    expect(await server.gm.playerHistory({ player: "kira" })).not.toContain("REWARDS TO CHOOSE");

    // answered again, another line, or replayed after a restart of the reader: nothing more is paid, and no window opens
    await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 }), answerEvent(rc(), "choice", { index: 1 }), event("complete"), login()]);
    expect(grants()).toEqual(["credits 500", "credits 300"]);
    expect(asks()).toHaveLength(1);
  });

  it("bridge 10: its window is sent for an hour; one the game closed by itself waits again and opens at a word, never stuck open, and a lapse closes one still up", async () => {
    const { server, story, asks, calls } = await made();
    const T0 = tick;
    try {
      const closes = () => calls.filter((c) => c.method === "ask" && c.params.action === "close" && base(c.params.ask) === "rc-700").length;
      await server.gm.chronicle({ ...camp, story });
      await server.gm.gameEvents([event("complete")]);
      expect(asks().map((a) => `${base(a.ask)} ${hour(a.seconds)}`)).toEqual(["rc-700 hour"]);
      // still up: a word does not stack a second window on it
      tick += 120_000;
      await server.gm.gameEvents([heard()]);
      expect(asks()).toHaveLength(1);
      // its hour is over (and the seconds an answer may still be on its way): the clock's sweep lets it wait again, and
      // says so; nothing is paid
      tick += 3_606_000;
      await server.gm.sweepChoices();
      expect(closes()).toBe(1);
      expect(await server.gm.story({ action: "read", story })).toContain('"Eyes on the Camp": the window to choose its reward ended without a pick (its time ran out). It opens again at kira\'s next login, when they speak near one of this server\'s characters, or when another window of ours ends');
      expect(await server.gm.playerHistory({ player: "kira" })).toContain("its window is not up");
      await server.gm.gameEvents([heard()]);
      expect(asks()).toHaveLength(2);
      // the lease it was opened under ended: a word a minute later finds it gone and opens it again at once
      await server.lease.lost("the bridge is not leased on this game server (lease action=renew first)", "13");
      tick += 61_000;
      await server.gm.gameEvents([heard()]);
      expect(asks()).toHaveLength(3);
      expect(closes()).toBe(2);
      // fourteen days with no pick: it lapses, and the window still up is closed in the game
      tick += 15 * 86_400_000;
      await server.gm.sweepChoices();
      expect(closes()).toBe(3);
      expect(await server.gm.story({ action: "read", story })).toContain("no reward was chosen in 14 days, so none is paid");
    } finally {
      tick = T0;
    }
  });

  it("a closed window pays nothing and opens again when they speak after a minute and at their next login, also after a restart of the service", async () => {
    const { server, file, grants, asks, gifts, story, rc } = await made();
    const T0 = tick;
    try {
      await server.gm.chronicle({ ...camp, story });
      await server.gm.gameEvents([event("complete")]);
      await server.gm.gameEvents([answerEvent(rc(), "closed")]);
      expect(grants()).toEqual(["credits 500"]);
      expect(await server.gm.story({ action: "read", story })).toContain("the window to choose its reward was closed without a pick. It opens again when kira next logs in, or speaks near one of this server's characters");
      expect(await server.gm.playerHistory({ player: "kira" })).toContain("its window was closed without a pick");
      // a word at once is not a reason to open it again; after a minute it is
      await server.gm.gameEvents([heard()]);
      expect(asks()).toHaveLength(1);
      tick += 120_000;
      await server.gm.gameEvents([heard()]);
      expect(asks()).toHaveLength(2);
      // still open: speaking again does not stack a second window on it
      tick += 120_000;
      await server.gm.gameEvents([heard()]);
      expect(asks()).toHaveLength(2);

      // the service restarts: the choice is in the store, and the login after it opens the window again
      const second = await boot(file);
      await second.server.gm.gameEvents([login()]);
      expect(second.calls.filter((c) => c.method === "ask" && c.params.action !== "close").map((c) => base(c.params.ask))).toEqual(["rc-700"]);
      await second.server.gm.gameEvents([answerEvent(rcOf(second.calls), "choice", { index: 0 })]);
      expect(second.calls.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.name}`)).toEqual(["static_item item_stimpack_a_02_01"]);
      // the first service sees the same answer: it is settled in the store, so it pays nothing
      await server.gm.gameEvents([answerEvent(rcOf(second.calls), "choice", { index: 0 })]);
      expect(grants()).toEqual(["credits 500"]);
      expect(await gifts()).toEqual(['given credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`, 'given static_item 1000 "Eyes on the Camp: chose "A medical stimpack""']);
    } finally {
      tick = T0;
    }
  });

  it("a choice not made in 14 days lapses: nothing is paid, and its promise stops counting", async () => {
    const { server, store, grants, asks, gifts, story, rc } = await made();
    const T0 = tick;
    try {
      await server.gm.chronicle({ ...camp, story });
      await server.gm.gameEvents([event("complete")]);
      expect(asks()).toHaveLength(1);
      // a day short of it: nothing lapses
      tick += 13 * 86_400_000;
      expect(await server.gm.sweepChoices()).toBe(0);
      tick += 2 * 86_400_000;
      expect(await server.gm.sweepChoices()).toBe(1);
      expect(await server.gm.story({ action: "read", story })).toContain('"Eyes on the Camp": no reward was chosen in 14 days, so none is paid');
      expect(await gifts()).toEqual(['given credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`]);
      expect(await store.giftSum({ player: "kira" })).toBe(500 + GO_QUEST_VALUE);
      // an answer after that, and a login: nothing
      await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 }), login()]);
      expect(grants()).toEqual(["credits 500"]);
      expect(asks()).toHaveLength(1);
      expect(await store.kvPrefix("reward-choice:")).toEqual([]);
    } finally {
      tick = T0;
    }
  });

  it("a player who is offline when it completes gets the window at their next login", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choose-")), "stories.db");
    const { server, calls } = await boot(file, []);
    // a chronicle of theirs that is about to complete (the made-up game writes none for a player who is offline)
    const store = await sharedStore({ file }, {});
    await store.kvSet("chronicle:800", JSON.stringify({ player: "kira", spec: { title: "Eyes on the Camp", rewards: [], choose: camp.choose } }));
    await server.gm.gameEvents([event("complete", "800")]);
    // sent, and refused by the game: the player is not in it
    expect(calls.filter((c) => c.method === "ask" && c.params.action !== "close")).toHaveLength(1);
    expect(await server.gm.playerHistory({ player: "kira" })).toContain("its window is not up");
    const again = await boot(file, ["kira"]);
    await again.server.gm.gameEvents([login()]);
    expect(again.calls.filter((c) => c.method === "ask" && c.params.action !== "close").map((c) => base(c.params.ask))).toEqual(["rc-800"]);
  });

  it("refuses a choice that is not a list of 2 to 8 labelled rewards of the game, and holds every option to the reward table", async () => {
    const { server, calls, levels } = await boot();
    const make = (choose: unknown) => server.gm.chronicle({ ...camp, choose });
    await expect(make([camp.choose[0]])).rejects.toThrow(/choose: a list of 2 to 8 rewards the player picks one of/);
    await expect(make([{ ...camp.choose[0], label: "A | B" }, camp.choose[1]])).rejects.toThrow(/choose 1 label: it cannot hold the character \|/);
    await expect(make([camp.choose[0], { ...camp.choose[1], label: "a medical STIMPACK" }])).rejects.toThrow(/choose 2 label: "a medical STIMPACK" is there twice/);
    await expect(make([{ kind: "credits", count: 5 }, camp.choose[1]])).rejects.toThrow(/choose 1 label \(the line the player picks in the window\): one line of 1 to 80 characters/);
    await expect(make([{ label: "A skill", kind: "skill", name: "x" }, camp.choose[1]])).rejects.toThrow(/choose 1: reward 1 kind must be one of static_item, credits, xp, buff/);
    // an item the game does not have: refused with the reason, before anything is sent
    await expect(make([{ label: "A made-up thing", kind: "static_item", name: "item_made_up" }, camp.choose[1]])).rejects.toThrow(/the game has no item named "item_made_up"/);
    // above the table for the character's level, with the quest's rewards: parked for a person, each option on its own
    levels.kira = 12;
    await expect(make([camp.choose[0], { label: "A fortune", kind: "credits", count: 2400 }])).rejects.toThrow(/the quest "Eyes on the Camp" with the reward "A fortune" pays 2,900 credits to kira \(level 12\): the game's own quests pay at most 2,544 there/);
    expect(calls.filter((c) => c.method === "chronicle" || c.method === "grant")).toEqual([]);
  });

  it("a story's quest offers a choice: checked at save, the window when the quest completes, the pick paid", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choose-story-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const crate = (choose: unknown, level = 30) => ({
      kind: "story",
      title: "The Lost Crate",
      summary: "Dravis lost a crate, and lets the finder pick a reward.",
      text: "Dravis lost a crate at the starport. Whoever finds it picks a reward.",
      data: { by: "Dravis", level, quests: [{ title: "The Lost Crate", text: "Dravis lost a crate.", steps: [{ kind: "go", title: "To the starport", text: "Look at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" }], rewards: [], choose }] },
    });
    // checked when it is saved: an item the game does not have, an option above the table for its level
    await expect(server.gm.draft(crate([{ label: "A made-up thing", kind: "static_item", name: "item_made_up" }, camp.choose[1]]))).rejects.toThrow(/the game has no item named "item_made_up"/);
    await expect(server.gm.draft(crate([camp.choose[0], { label: "A fortune", kind: "credits", count: 5000 }], 5))).rejects.toThrow(/quest 1 \("The Lost Crate"\) with the reward "A fortune" pays 5,000 credits to a character \(level 5\): the game's own quests pay at most 1,335 there/);
    await expect(server.gm.draft(crate([camp.choose[0]]))).rejects.toThrow(/quest 1 choose: a list of 2 to 8 rewards/);
    const saved = await server.gm.draft(crate(camp.choose));
    expect(saved).toContain('And one reward the player picks in a list window when it is done: a) "A medical stimpack" (item_stimpack_a_02_01); b) "Three hundred credits" (300 credits); c) "Combat experience" (2000 quest_combat xp)');
    const plan = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    await store.setContentState(plan, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await server.gm.story({ action: "start", plan, player: "kira" });
    const quest = (kind: string, extra: Record<string, unknown> = {}) => {
      const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind, title: "The Lost Crate", tasks: 1, ...extra };
      return { ...raw, raw: JSON.stringify(raw) };
    };
    // written with its choice, promised at the most valuable option
    expect((await store.gifts({ player: "kira", states: ["promised"] })).map((g) => g.text).sort()).toEqual(["The Lost Crate: the reward to choose", 'the game\'s own experience for completing "The Lost Crate"']);
    await server.gm.gameEvents([quest("task", { task: 1 }), quest("complete")]);
    expect(calls.filter((c) => c.method === "ask" && c.params.action !== "close").map((c) => base(c.params.ask))).toEqual(["rc-700"]);
    await server.gm.gameEvents([answerEvent(rcOf(calls), "choice", { index: 2 })]);
    expect(calls.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.name} ${c.params.count}`)).toEqual(["xp quest_combat 2000"]);
  });

  // Overlaps (review of #544): the event intake is not waited for, so two pumps can read the same events at once.
  describe("overlapping events and failures", () => {
    const rcWindows = (asks: () => Array<Record<string, string>>) => asks().filter((a) => a.ask?.startsWith("rc-"));

    it("two answers in flight to the same window pay once", async () => {
      const { server, grants, gifts, story, rc } = await made();
      await server.gm.chronicle({ ...camp, story });
      await server.gm.gameEvents([event("complete")]);
      await Promise.all([server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1 })]), server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 })])]);
      expect(grants()).toHaveLength(2);
      expect((await gifts()).filter((g) => g.startsWith("given") && g.includes("chose"))).toHaveLength(1);
      expect((await gifts()).filter((g) => g.startsWith("promised"))).toEqual([]);
    });

    it("a window opened again while the pick is paid does not open the choice again, and a later pick pays nothing", async () => {
      const { server, grants, asks, rc } = await made();
      await server.gm.chronicle({ ...camp });
      await server.gm.gameEvents([event("complete")]);
      // a login (which opens it again) and the pick in the window that was up, at the same time
      const first = rc();
      await Promise.all([server.gm.gameEvents([login()]), server.gm.gameEvents([answerEvent(first, "choice", { index: 1 })])]);
      await server.gm.gameEvents([answerEvent(first, "choice", { index: 0 })]);
      await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 })]);
      await server.gm.gameEvents([login()]);
      expect(grants()).toEqual(["credits 500", "credits 300"]);
      expect(await server.gm.playerHistory({ player: "kira" })).not.toContain("REWARDS TO CHOOSE");
      // nothing opens after the pick
      const shown = rcWindows(asks).length;
      await server.gm.gameEvents([login()]);
      expect(rcWindows(asks)).toHaveLength(shown);
    });

    it("quests completed at the same time are all found by a login and by the sweep, one window at a time", async () => {
      const { server, store, asks } = await made();
      const T0 = tick;
      try {
        for (const oid of ["800", "801", "802"]) await store.kvSet(`chronicle:${oid}`, JSON.stringify({ player: "kira", spec: { title: `Camp ${oid}`, rewards: [], choose: camp.choose } }));
        await Promise.all(["800", "801", "802"].map((oid) => server.gm.gameEvents([event("complete", oid)])));
        // completed together: one window of ours is up, the others wait for it
        const before = rcWindows(asks).length;
        expect(before).toBe(1);
        await server.gm.gameEvents([login()]);
        // at the login too: one window, and every choice is still found
        expect(rcWindows(asks).length - before).toBe(1);
        const history = await server.gm.playerHistory({ player: "kira" });
        for (const oid of ["800", "801", "802"]) expect(history).toContain(`"Camp ${oid}" (chronicle ${oid})`);
        tick += 15 * 86_400_000;
        expect(await server.gm.sweepChoices()).toBe(3);
        expect(await server.gm.playerHistory({ player: "kira" })).not.toContain("REWARDS TO CHOOSE");
      } finally {
        tick = T0;
      }
    });

    it("a grant the game refuses pays nothing: the choice is open again and its promise still holds, and the next pick is paid", async () => {
      const { server, world, grants, gifts, asks, story, rc } = await made();
      const T0 = tick;
      try {
        await server.gm.chronicle({ ...camp, story });
        await server.gm.gameEvents([event("complete")]);
        world.grantFails = true;
        await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1 })]);
        expect(grants()).toEqual(["credits 500", "credits 300"]);
        expect((await gifts()).filter((gift) => !gift.startsWith("dropped credits 300"))).toEqual(['given credits 500 "Eyes on the Camp"', 'promised static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`]);
        expect(await server.gm.story({ action: "read", story })).toContain('"Eyes on the Camp": kira chose "Three hundred credits"; NOT paid (');
        expect(await server.gm.playerHistory({ player: "kira" })).toContain("REWARDS TO CHOOSE");
        world.grantFails = false;
        tick += 120_000;
        await server.gm.gameEvents([heard()]);
        expect(rcWindows(asks)).toHaveLength(2);
        await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1 })]);
        expect((await gifts()).filter((gift) => !gift.startsWith("dropped credits 300"))).toEqual(['given credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`, 'given credits 300 "Eyes on the Camp: chose "Three hundred credits""']);
      } finally {
        tick = T0;
      }
    });

    it("an answer from another character than the one the quest was for is refused", async () => {
      const { server, grants, story, rc } = await made();
      await server.gm.chronicle({ ...camp, story });
      await server.gm.gameEvents([event("complete")]);
      await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0, player: "Vess" })]);
      expect(grants()).toEqual(["credits 500"]);
      expect(await server.gm.story({ action: "read", story })).toContain('"Eyes on the Camp": an answer to its reward\'s window came from Vess, not kira; it was refused');
      // the player's own, in any case, is paid
      await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1, player: "KIRA" })]);
      expect(grants()).toEqual(["credits 500", "credits 300"]);
    });

    it("an abandoned quest with a choice drops its promise and never opens the window", async () => {
      const { server, store, asks, gifts } = await made();
      await server.gm.chronicle({ ...camp });
      await server.gm.gameEvents([event("abandoned")]);
      expect(await gifts()).toEqual(['dropped credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `dropped xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`]);
      await server.gm.gameEvents([login(), answerEvent("rc-700", "choice", { index: 0 })]);
      expect(rcWindows(asks)).toEqual([]);
      expect(await store.giftSum({ player: "kira" })).toBe(0);
      expect(await server.gm.playerHistory({ player: "kira" })).not.toContain("REWARDS TO CHOOSE");
    });

    it("a stop between the pick's mark and letting its promise go: the sweep lets it go, and pays nothing", async () => {
      const { server, store, grants, gifts } = await made();
      await server.gm.chronicle({ ...camp });
      await server.gm.gameEvents([event("complete")]);
      // as a stop leaves it: the choice marked answered, its row and its promise still there
      const record = JSON.parse((await store.kvGet("chronicle:700")) ?? "{}");
      await store.kvSet("chronicle:700", JSON.stringify({ ...record, choice: { ...record.choice, state: "answered", picked: 1 } }));
      expect((await gifts()).filter((g) => g.startsWith("promised"))).toHaveLength(1);
      expect(await server.gm.sweepChoices()).toBe(0);
      expect(await gifts()).toEqual(['given credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`]);
      expect(await store.kvPrefix("reward-choice:")).toEqual([]);
      expect(grants()).toEqual(["credits 500"]);
    });

    it("a pick whose grant never came back (the service stopped during it) is settled as sent after ten minutes, never sent again", async () => {
      const { server, store, grants, gifts, story, rc } = await made();
      const T0 = tick;
      try {
        await server.gm.chronicle({ ...camp, story });
        await server.gm.gameEvents([event("complete")]);
        const record = JSON.parse((await store.kvGet("chronicle:700")) ?? "{}");
        await store.kvSet("chronicle:700", JSON.stringify({ ...record, choice: { ...record.choice, state: "paying", picked: 1, claimed: new Date(tick).toISOString() } }));
        // still being paid: another answer pays nothing, and the sweep waits
        await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 })]);
        expect(await server.gm.sweepChoices()).toBe(0);
        expect(await server.gm.playerHistory({ player: "kira" })).toContain('"Three hundred credits" was chosen and is being paid');
        tick += 11 * 60_000;
        await server.gm.sweepChoices();
        expect(await gifts()).toEqual(['given credits 500 "Eyes on the Camp"', 'dropped static_item 1000 "Eyes on the Camp: the reward to choose"', `given xp ${GO_QUEST_VALUE} "the game's own experience for completing \"Eyes on the Camp\""`]);
        expect(await server.gm.story({ action: "read", story })).toContain("was sent and its result never seen; it counts as paid and is not sent again");
        expect(grants()).toEqual(["credits 500"]);
      } finally {
        tick = T0;
      }
    });

    it("when a question of ours is up, the choice waits, and opens as soon as that question is answered: no word or login needed", async () => {
      const { server, asks, grants, story, rc } = await made();
      const T0 = tick;
      try {
        await server.gm.chronicle({ ...camp, story });
        const asked = await server.gm.ask({ player: "kira", title: "Dravis's offer", text: "Do you take the job?" });
        const id = /^question (qa-\S+) is open/.exec(asked)?.[1] ?? "";
        await server.gm.gameEvents([event("complete")]);
        expect(rcWindows(asks)).toEqual([]);
        expect(await server.gm.story({ action: "read", story })).toContain("the window to choose a reward waits: another window of this server is up for them, and it opens as soon as that one is answered, closed or its time is over");
        expect(await server.gm.playerHistory({ player: "kira" })).toContain("its window is not up: it opens as soon as no other window of this server is up for them");
        // while it is up, a word opens nothing
        tick += 120_000;
        await server.gm.gameEvents([heard()]);
        expect(rcWindows(asks)).toEqual([]);
        // the question is answered: the reward's window opens at once
        await server.gm.gameEvents([answerEvent(id, "yes", { kind: "yesno" })]);
        expect(rcWindows(asks)).toHaveLength(1);
        await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1 })]);
        expect(grants()).toEqual(["credits 500", "credits 300"]);
      } finally {
        tick = T0;
      }
    });

    it("held back by a question nobody answers (an offer left open), the choice's window opens when that question's time is over", async () => {
      const { server, asks, grants, story, rc } = await made();
      const T0 = tick;
      try {
        await server.gm.chronicle({ ...camp, story });
        await server.gm.ask({ player: "kira", title: "Dravis's offer", text: "Do you take the job?", minutes: 2 });
        await server.gm.gameEvents([event("complete")]);
        expect(rcWindows(asks)).toEqual([]);
        // still open: the clock's sweep opens nothing
        tick += 60_000;
        await server.gm.sweepAsks();
        expect(rcWindows(asks)).toEqual([]);
        // its time is over (and the seconds an answer may still be on its way): "no answer" is recorded, and the reward's
        // window opens with no login
        tick += 66_000;
        expect(await server.gm.sweepAsks()).toBe(1);
        expect(rcWindows(asks)).toHaveLength(1);
        await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1 })]);
        expect(grants()).toEqual(["credits 500", "credits 300"]);
      } finally {
        tick = T0;
      }
    });

    it("never two of our windows at once: a second quest's choice waits while the first's window is up, and opens when it is answered", async () => {
      const { server, asks, story, world, rc } = await made();
      world.manyQuests = true;
      await server.gm.chronicle({ ...camp, story });
      await server.gm.chronicle({ ...camp, title: "Eyes on the Well", story });
      await server.gm.gameEvents([event("complete", "700")]);
      expect(rcWindows(asks).map((a) => base(a.ask))).toEqual(["rc-700"]);
      await server.gm.gameEvents([event("complete", "701")]);
      expect(rcWindows(asks).map((a) => base(a.ask))).toEqual(["rc-700"]);
      await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 1 })]);
      expect(rcWindows(asks).map((a) => base(a.ask))).toEqual(["rc-700", "rc-701"]);
    });

    it("a chain's follow-up quest with a choice: counted by the budgets when the chain is written, and paid once", async () => {
      const file = join(mkdtempSync(join(tmpdir(), "swg-choose-chain-")), "stories.db");
      const { server, calls, world } = await boot(file, ["kira"], false, { budgetCharacterDay: 2 * GO_QUEST_VALUE + 1000 });
      const store = await sharedStore({ file }, {});
      world.manyQuests = true;
      const next = { title: "After the Camp", text: "Report to Dravis.", by: "Dravis", tasks: camp.tasks, rewards: [], choose: camp.choose };
      // The two native XP reserves and the 500 credits fit. The follow-up's 1,000-credit option tips the total over.
      await expect(server.gm.chronicle({ ...camp, choose: undefined, then: next })).rejects.toThrow(/2,014 of 1,514 credits today/);
      expect(calls.filter((c) => c.method === "chronicle")).toEqual([]);
      const { server: roomy, calls: sent, world: game } = await boot(join(mkdtempSync(join(tmpdir(), "swg-choose-chain-")), "stories.db"), ["kira"]);
      game.manyQuests = true;
      await roomy.gm.chronicle({ ...camp, choose: undefined, then: next });
      await roomy.gm.gameEvents([event("complete", "700")]);
      // the follow-up is written, with its choice promised
      expect(sent.filter((c) => c.method === "chronicle" && c.params.action === "start")).toHaveLength(2);
      await roomy.gm.gameEvents([event("complete", "701")]);
      expect(sent.filter((c) => c.method === "ask" && c.params.action !== "close").map((c) => base(c.params.ask))).toEqual(["rc-701"]);
      await Promise.all([roomy.gm.gameEvents([answerEvent(rcOf(sent, "701"), "choice", { index: 1 })]), roomy.gm.gameEvents([answerEvent(rcOf(sent, "701"), "choice", { index: 1 })])]);
      expect(sent.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.count}`)).toEqual(["credits 500", "credits 300"]);
      void store;
    });
  });
});

describe("situation full", () => {
  it("asks the bridge for the fuller picture only when told to", async () => {
    const { server, calls } = await boot();
    await server.gm.situation({ player: "kira" });
    await server.gm.situation({ player: "kira", full: true });
    await server.gm.situation({ player: "kira", full: "yes" });
    expect(calls.filter((c) => c.method === "situation").map((c) => c.params.full)).toEqual([undefined, "1", undefined]);
  });
});

describe("prop and find tasks", () => {
  it("a find task rides on a hunt the game cannot complete, and needs a waypoint", async () => {
    const { server, calls } = await boot();
    const base = { player: "kira", action: "create", title: "What the Well Hides", text: "Something is buried at the old well." };
    await expect(server.gm.chronicle({ ...base, tasks: [{ find: true, title: "Find the cache", text: "Search." }] })).rejects.toThrow(/a find task needs planet, x, z and place/);
    await expect(server.gm.chronicle({ ...base, tasks: [{ find: true, relic: "relic_goto_global_generic", title: "x", text: "y", planet: "tatooine", x: 1, z: 2, place: "p" }] })).rejects.toThrow(/a find task takes no relic/);
    await expect(server.gm.chronicle({ ...base, tasks: [{ title: "x", text: "y" }] })).rejects.toThrow(/relic: a relic name .* or find=true/);
    await server.gm.chronicle({ ...base, tasks: [{ find: true, title: "Find the cache", text: "Search around the well.", planet: "tatooine", x: 3900, z: -4600, place: "The cache" }] });
    const task = calls.find((c) => c.method === "chronicle" && c.params.action === "task")?.params;
    expect(task).toMatchObject({ relic: "relic_destroy_tusken_raider", count: "1", target: "gm_find", planet: "tatooine", x: "3900", z: "-4600", place: "The cache" });
  });

  it("places a prop next to the character or at a place, tied to a quest task, and logs the find in the story", async () => {
    const { server, calls } = await boot();
    const story = /story (\S+) opened/.exec(await server.gm.story({ action: "open", player: "kira", title: "The Well", brief: BRIEF }))?.[1] ?? "";
    const near = await server.gm.prop({ player: "Kira", name: "A dusty crate", text: "Inside: a datapad." });
    expect(near).toContain('prop "A dusty crate" for kira at 3472 -4850, 60 min');
    expect(near).toContain("undo with undo");
    const placed = await server.gm.prop({ player: "kira", name: "A buried cache", text: "Stims, still sealed.", x: 3900, z: -4600, chronicle: "700", task: 2, minutes: 180, story });
    expect(placed).toContain("at 3900 -4600, completing task 2 of chronicle 700, 180 min");
    const sent = calls.filter((c) => c.method === "prop").map((c) => c.params);
    expect(sent[0]).toMatchObject({ player: "kira", template: "object/tangible/container/loot/loot_crate.iff", name: "A dusty crate", minutes: "60" });
    expect(sent[0]).toMatchObject({ x: "3472", z: "-4850" });
    expect(sent[1]).toMatchObject({ x: "3900", z: "-4600", chronicle: "700", task: "2", minutes: "180" });
    expect(server.gm.journalEntries().filter((e) => e.tool === "prop").map((e) => e.undoable)).toEqual([true, true]);

    const found = { ts: "2026-12-16T12:10:00Z", type: "prop", player: "kira", oid: "900", kind: "found", raw: "{}" };
    await server.gm.gameEvents([found]);
    const log = await server.gm.story({ action: "read", story });
    expect(log).toContain('[prop] placed prop "A buried cache" for kira at 3900 -4600');
    expect(log).toContain('[prop] kira found "A buried cache"');
  });

  it("refuses half a place, a task without its quest, and a bad template", async () => {
    const { server } = await boot();
    const prop = (extra: Record<string, unknown>) => server.gm.prop({ player: "kira", name: "A crate", ...extra });
    await expect(prop({ x: 10 })).rejects.toThrow(/both x and z/);
    await expect(prop({ task: 2 })).rejects.toThrow(/task needs chronicle/);
    await expect(prop({ chronicle: "700" })).rejects.toThrow(/task \(the number of the find task/);
    await expect(prop({ template: "../etc/passwd" })).rejects.toThrow(/template: a server object template/);
    await expect(prop({ minutes: 100000 })).rejects.toThrow(/minutes must be a whole number from 1 to 720/);
    await expect(server.gm.prop({ player: "kira" })).rejects.toThrow(/name/);
  });
});

describe("objectives open together", () => {
  const goto = (title: string, x: number) => ({ relic: "relic_goto_global_generic", title, text: "Go.", planet: "tatooine", x, z: -4850, place: title });
  const find = (extra: Record<string, unknown> = {}) => ({ find: true, title: "The crate", text: "Find it.", planet: "tatooine", x: 3600, z: -4780, place: "Behind the starport", ...extra });
  const base = { player: "kira", action: "create", title: "Two Errands", text: "In either order." };

  it("marks a task as open with the one before it, and completes a task by its number", async () => {
    const { server, calls } = await boot();
    await server.gm.chronicle({ ...base, tasks: [goto("The cantina", 3470), find({ with_previous: true }), { relic: "relic_comm_trandoshan_male", title: "Report", text: "x", message: "Both done." }] });
    const sent = calls.filter((c) => c.method === "chronicle" && c.params.action === "task").map((c) => c.params.with);
    expect(sent).toEqual([undefined, "1", undefined]);
    await server.gm.chronicle({ player: "kira", action: "advance", chronicle: "700", task: 2 });
    await server.gm.chronicle({ player: "kira", action: "advance", chronicle: "700" });
    const advances = calls.filter((c) => c.params.action === "advance").map((c) => c.params.task);
    expect(advances).toEqual(["2", undefined]);
    await expect(server.gm.chronicle({ player: "kira", action: "advance", chronicle: "700", task: 0 })).rejects.toThrow(/task \(the number of the task to complete\)/);
  });

  it("refuses what the game cannot do with tasks that are open together", async () => {
    const { server } = await boot();
    await expect(server.gm.chronicle({ ...base, tasks: [find({ with_previous: true })] })).rejects.toThrow(/the first task has no task before it/);
    await expect(server.gm.chronicle({ ...base, tasks: [goto("A", 1), { ...goto("B", 2), with_previous: true }] })).rejects.toThrow(/only one travel task among tasks that are open together/);
    const five = [find(), ...Array.from({ length: 4 }, () => find({ with_previous: true }))];
    await expect(server.gm.chronicle({ ...base, tasks: five })).rejects.toThrow(/at most 4 tasks can be open together/);
    await expect(server.gm.chronicle({ ...base, tasks: [find(), find({ with_previous: "yes" })] })).rejects.toThrow(/with_previous: true or false/);
    // two journeys are fine when they are not open together
    expect(await server.gm.chronicle({ ...base, tasks: [goto("A", 1), goto("B", 2), find({ with_previous: true })] })).toContain("accepted");
  });
});

describe("places checked against the game", () => {
  const tent = (x: number, z: number, planet = "naboo") => ({ action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet, x, z });
  // placed by a person: an agent's world change waits for approval first
  const place = (server: { gm: { world: (p: Record<string, unknown>) => Promise<string> } }, spec: Record<string, unknown>) => asPerson("operator", () => server.gm.world(spec));
  const placedAt = (calls: Array<{ method: string; params: Record<string, string> }>) => calls.filter((c) => c.method === "world" && c.params.action === "place").map((c) => `${c.params.x} ${c.params.z}`);
  // the place checker: the bridge verb place (every bridge this service speaks has it)
  const asked = (calls: Array<{ method: string; params: Record<string, string>; target?: string }>) => calls.filter((c) => c.method === "place" && c.params.pts !== undefined);
  const backRoom = (sceneAt: { x: number; z: number }, findAt: { x: number; z: number }) => ({
    kind: "story",
    title: "The Back Room",
    summary: "A talk in Theed that ends with a note.",
    text: "Vess waits in the cantina. She leaves a note behind.",
    data: {
      quests: [
        {
          title: "The Back Room",
          text: "Vess has asked to meet in Theed.",
          steps: [
            { kind: "go", title: "To the cantina", text: "Walk in.", planet: "naboo", x: -5200, z: 4150, place: "The cantina" },
            { kind: "scene", title: "Vess", text: "Hear her out.", planet: "naboo", ...sceneAt, place: "The cantina", cast: [{ id: "vess", creature: "noble", name: "Vess", fights: false }], beats: [{ actor: "vess", say: "You came." }] },
            { kind: "find", title: "The note", text: "She left something.", planet: "naboo", ...findAt, place: "By the palace wall", thing: { name: "A folded note", text: "Midnight, the east gate." } },
          ],
          rewards: [{ kind: "credits", count: 500 }],
        },
      ],
    },
  });

  it("world objects refuse bad points with the catalog's reason and place at a good point", async () => {
    const { server, calls } = await boot();
    for (const [x, z, planet, reason] of [
      [-4900, 4100, "naboo", "inside or against something solid"],
      [-5200, 4150, "naboo", "inside a building"],
      [100, 100, "tatooine", "under water"],
    ] as const) {
      const catalog = (await server.gm.fitLines(String(tent(x, z).template), "place", { planet, x, z })).split("\n")[0]!.split(": refused")[1];
      expect(catalog).toContain(reason);
      expect(await place(server, tent(x, z, planet))).toContain(`NOT in the game: refused${catalog}`);
    }
    expect(placedAt(calls)).toEqual([]);
    expect(await place(server, tent(-4895, 4106))).toMatch(/in the game now \(read back on naboo: the game holds \d+ at -4895 4106, outdoors\)/);
    expect(placedAt(calls)).toEqual(["-4895 4106"]);
    await place(server, { action: "place", kind: "gcw", side: "imperial", points: 100, planet: "naboo", x: -5200, z: 4150 });
    expect(asked(calls).map((c) => c.params.pts)).toEqual(["-4900,4100", "-5200,4150", "100,100", "-4895,4106"]);
  });

  it("a story with a scene inside a building is refused as a draft, with the point to use instead", async () => {
    const { server, calls } = await boot();
    const refused = await server.gm.draft(backRoom({ x: -5200, z: 4150 }, { x: -4900, z: 4100 })).catch((e: Error) => e.message);
    expect(refused).toContain("Nothing was saved.");
    expect(refused).toContain('1. the place of the scene "Vess" (The cantina) is at naboo -5200, 4150, which is inside a building (naboo/cantina_naboo');
    expect(refused).toContain("Use x -5219, z 4169 instead (27 m north-west), which the game finds good.");
    expect(refused).toContain('2. the place of the thing to find "The note" (By the palace wall) is at naboo -4900, 4100, which is inside or against something solid');
    expect(refused).toContain("Use x -4903, z 4100 instead (3 m west), which the game finds good.");
    expect(await server.gm.lore({ kind: "story", drafts: true })).toBe("(no story in the lore or in draft)");
    // both places were asked about in one call, on the planet's own game server; the way to the cantina's door was not
    expect(asked(calls).map((c) => `${c.target} ${c.params.pts}`)).toEqual(["10 -5200,4150;-4900,4100"]);

    const saved = await server.gm.draft(backRoom({ x: -5219, z: 4169 }, { x: -4903, z: 4100 }));
    expect(saved).toContain("So was the place of every scene and thing to find, on a planet that runs.");
    // the same check stands behind the web application's save, with the step whose place it is (#590)
    const bad = backRoom({ x: -5200, z: 4150 }, { x: -4903, z: 4100 }).data;
    expect(await server.gm.checkStory(bad as never)).toHaveLength(1);
    const at = await server.gm.checkStoryAt(bad as never);
    const scene = planStepsAt(bad as never).find(({ step }) => step.title === "Vess");
    expect(at.map((p) => p.at)).toEqual([[scene?.at]]);
  });

  it("an arc that puts something inside a building is refused as a draft", async () => {
    const { server } = await boot();
    const arc = (x: number, z: number) => ({
      kind: "arc",
      title: "The Quiet Siege",
      summary: "Theed is watched.",
      text: "Someone has set up in the city.",
      data: {
        phases: [
          { title: "The watchers", text: "A tent appears.", world: [{ kind: "gcw", side: "imperial", points: 100, planet: "naboo", x: -5200, z: 4150 }, { kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "naboo", x, z }] },
          { title: "The answer", text: "The city answers.", world: [{ kind: "npc", mobile: "noble", name: "a watcher", planet: "dantooine", x: -5200, z: 4150 }] },
        ],
      },
    });
    const refused = await server.gm.draft(arc(-5200, 4150)).catch((e: Error) => e.message);
    expect(refused).toContain("the arc names something this game does not have, or puts something where no player can stand. Nothing was saved.");
    expect(refused).toContain('1. world change 2 of phase 1 "The watchers" (object/static/structure/general/camp_tent_s01.iff on naboo at -5200 4150) is at naboo -5200, 4150, which is inside a building');
    expect(refused).not.toContain("2. ");
    expect(await server.gm.checkArc(arc(-4900, 4100).data.phases as never)).toHaveLength(1);
    expect(await server.gm.draft(arc(-4895, 4106))).toContain("The place of each of its world changes on a planet that runs was checked against the game.");
  });

  it("a quest's waypoint can move, and a prop must pass the check at the point used", async () => {
    const { server, calls, world } = await boot();
    const base = { player: "kira", action: "create", title: "The East Gate", text: "A note was left for you." };
    const goto = { relic: "relic_goto_global_generic", title: "To the wall", text: "Go.", planet: "naboo", x: -4900, z: 4100, place: "The palace wall" };
    const find = (x: number, z: number, planet = "naboo") => ({ find: true, title: "The note", text: "Search.", planet, x, z, place: "The palace wall" });
    const made = await server.gm.chronicle({ ...base, tasks: [goto, find(-4900, 4100)] });
    expect(made).toContain('the waypoint of "The note" was moved from -4900, 4100 to -4903, 4100 (3 m west) because');
    // the journey to the same point moves with it
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "task").map((c) => `${c.params.x} ${c.params.z}`)).toEqual(["-4903 4100", "-4903 4100"]);

    const drafts = calls.filter((c) => c.method === "chronicle" && c.params.action === "draft").length;
    await expect(server.gm.chronicle({ ...base, tasks: [find(100, 100, "tatooine")] })).rejects.toThrow(/task "The note" was refused, so nothing was created: 100, 100 on tatooine is under water/);
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "draft").length).toBe(drafts);
    // a journey alone may end at a building's door: only what is put or played there is checked
    expect(await server.gm.chronicle({ ...base, tasks: [{ ...goto, x: -5200, z: 4150 }] })).not.toContain("moved");

    world.where.set("kira", "naboo");
    await expect(server.gm.prop({ player: "kira", name: "A folded note", planet: "naboo", x: -4900, z: 4100 })).rejects.toThrow("refused (place: naboo -4900, 4100 is inside or against something solid");
    expect(await server.gm.prop({ player: "kira", name: "A folded note", planet: "naboo", x: -4903, z: 4100 })).toContain("at -4903 4100");
    expect(calls.filter((c) => c.method === "prop").map((c) => `${c.params.x} ${c.params.z}`)).toEqual(["-4903 4100"]);
  });

  it("refuses to place an object or prop at an unchecked point", async () => {
    const { server, calls, world } = await boot();
    expect(await server.gm.placeLines("dantooine", 1, 2)).toBe("[place] dantooine 1, 2: not checked: dantooine is not running now; it starts when a player travels there. It cannot be read now");
    world.where.set("kira", "");
    await expect(server.gm.prop({ player: "kira", name: "A crate", x: -4900, z: 4100 })).rejects.toThrow("not known: refused (place: the game did not say where kira stands)");
    expect(calls.filter((c) => c.method === "prop")).toEqual([]);
    world.silent = true;
    expect(await place(server, tent(-4900, 4100))).toContain("NOT in the game: not known: refused (place: whether a player can stand");
    expect(placedAt(calls)).toEqual([]);
    expect(await server.gm.checkPlace("naboo", -5200, 4150)).toMatchObject({ state: "unchecked", x: -5200, z: 4150 });
    expect(await server.gm.draft(backRoom({ x: -5200, z: 4150 }, { x: -4900, z: 4100 }))).toContain("saved (story, version 1)");
  });

  it("answers about one point with the verb place, and remembers the answer", async () => {
    const { server, calls } = await boot();
    expect(await server.gm.placeLines("naboo", -4895, 4106)).toBe("[place] naboo -4895, 4106: a player can stand here");
    expect(await server.gm.placeLines("naboo", -4900, 4100)).toMatch(/^\[place\] naboo -4900, 4100: inside or against something solid .*; nearest good point 3 m west: x -4903, z 4100$/);
    expect(await server.gm.checkPlace("naboo", -4900.2, 4100.4)).toMatchObject({ state: "bad", near: { x: -4903, z: 4100, metres: 3, direction: "west" } });
    expect(asked(calls)).toHaveLength(2);
    expect(calls.filter((c) => c.method === "eval")).toEqual([]);
  });
});

describe("approvals: a risky action waits for a person", () => {
  /** The whole service over the made-up game: every tool, the approvals, the activity log. */
  async function service(storyFile?: string, more: Record<string, unknown> = {}, online = ["kira", "tobin", "testa"]) {
    // The developer mode asks nobody by default. These tests are about what waits for a person, so
    // here the main token is set to the policy a server has while players' tells still reach it.
    const game = await boot(storyFile, online, false, { protectedCharacters: ["Tobin"], approvalPolicy: { developer: "risky" }, ...more });
    const logged: Array<Promise<void>> = [];
    let gm: Awaited<ReturnType<typeof boot>>["server"]["gm"] | undefined;
    const tools = createTools(game.settings, game.docker, game.clock, { onServer: (s) => (gm = s.gm) });
    const plain: McpOptions = { name: "test", version: "0.0.0", instructions: "", role: "developer", tools, onCall: callLog(game.settings, (done) => logged.push(done)) };
    const context = roleContext(game.settings, async (name, signal) => gm?.questItem(name, signal), { mapPlaces: async (signal) => gm?.mapPlaces(signal), holds: async (player, item, signal) => gm?.holds(player, item, signal), templateClass: async (template, signal) => gm?.templateClass(template, signal) ?? { class: "unread", why: "no game" }, objectFitRefusal: async (name, use, signal) => gm?.objectFitRefusal(name, use, signal), callFacts: async (tool, args, signal) => gm?.callFacts(tool, args, signal), turnStory: async (turn, signal) => gm?.turnStory(turn, signal) });
    const { options, approvals, tickets, refreshStoryCaller, whenDecided } = withApprovals(plain, game.settings, () => tick, context);
    game.server.gm.onStoryStartApproval(approvals.park, refreshStoryCaller);
    gm?.onStoryStartApproval(approvals.park, refreshStoryCaller);
    const store = await sharedStore({ file: storyFile }, game.settings);
    /** An agent: with the main token (the developer), or with a role's. */
    const agent = (name: string, args: Record<string, unknown>, role?: string, asker?: string, asked = true, turn?: number) => {
      const named = role ? roleNamed(role) : undefined;
      // with an asker: a turn that character's tell started (#510), or with `asked` false one the game started about them
      return runTool(named ? roleOptions(options, named, context) : options, name, args, { id: "1", client: "openclaw", ...(asker ? { asker, ...(asked ? { asked: true } : {}), ...(turn !== undefined ? { turn } : {}) } : {}) });
    };
    /** A turn the game started about this character for an open story of theirs (#543): its number, and the story it woke for. */
    const woken = async (player: string) => {
      const now = new Date(tick).toISOString();
      const story = await store.openStory({ id: `st-woken-${player}-${Math.floor(Math.random() * 1e6)}`, player, title: "A story", brief: "x" }, now);
      const { turn } = await store.queueTurn({ kind: "story", name: "Holocron", mode: "gamemaster", player, lane: `holocron:${player}`, text: "x", about: `story ${story.id}`, asked: false }, now);
      return { turn: turn.n, story: story.id };
    };
    /** The operator in the web application: the same call main.ts makes for them. */
    const operator = (name: string, args: Record<string, unknown>) => runTool(options, name, args, { id: "web-1", client: "web", role: "operator", person: "operator" });
    const id = (text: string) => Number(/waiting for approval (\d+)/.exec(text)?.[1]);
    const sent = (method: string) => game.calls.filter((c) => c.method === method);
    const log = async () => {
      await Promise.all(logged);
      return store.calls({ limit: 50 });
    };
    return { ...game, options, approvals, tickets, whenDecided, store, agent, operator, id, sent, log, context, woken };
  }

  it('what the Approvals page lists as running without asking runs: each example of held.ts, under "risky actions wait" (#428)', async () => {
    const { agent } = await service();
    const whom: Record<string, Record<string, unknown>> = {
      inspect: { player: "kira" },
      lore: {},
      tell: { to: "kira", text: "The event starts in five minutes." },
      player: { player: "kira", planet: "tatooine", x: 3900, z: -4600, name: "The old well" },
      grant: { player: "kira", count: 100 },
    };
    for (const u of UNASKED) {
      expect(whom[u.tool], u.tool).toBeDefined();
      const r = await agent(u.tool, { ...whom[u.tool], ...u.args });
      expect(r.text, u.what).not.toMatch(/waiting for approval/);
      expect(r.isError, `${u.what}: ${r.text}`).toBe(false);
    }
  });

  it("with the ruleset's reward caps and budgets off, a grant over the cap and above the reward table goes through and is recorded; a protected character still waits (#426)", async () => {
    const { agent, sent, store, levels } = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, caps: "off" } });
    levels.kira = 5;
    const given = await agent("grant", { player: "kira", kind: "credits", count: 5_000_000 });
    expect(given.text).not.toMatch(/waiting for approval/);
    expect(given.isError, given.text).toBe(false);
    expect(sent("grant").map((c) => `${c.params.player} ${c.params.kind} ${c.params.count}`)).toEqual(["kira credits 5000000"]);
    // not capped, and not lost: the Given page's record has it
    expect(await store.gifts({ player: "kira" })).toMatchObject([{ kind: "credits", amount: 5_000_000, state: "given", source: "tool" }]);
    expect(await store.giftSum({ player: "kira" })).toBe(5_000_000);
    // what no profile lifts: a protected character
    const held = await agent("grant", { player: "tobin", kind: "credits", count: 10 });
    expect(held.text).toMatch(/waiting for approval \d+/);
    expect(held.text).toContain("tobin is a protected character");
    expect(sent("grant")).toHaveLength(1);
  });

  it("a large grant is parked: the agent gets a number and nothing reaches the game", async () => {
    const { agent, id, calls, store, log } = await service();
    const parked = await agent("grant", { player: "kira", kind: "credits", count: 5_000_000 });
    expect(parked.isError).toBe(false);
    expect(parked.text).toMatch(/^waiting for approval \d+: a person has to approve this in the web application \(Approvals\)\. Nothing was done and nothing was sent to the game\./);
    expect(parked.text).toContain("Why: 5000000 credits to kira is above the cap of 10000.");
    expect(parked.text).toContain("Tell the player that a person is being asked");
    expect(calls).toEqual([]);
    expect(await store.getApproval(id(parked.text))).toMatchObject({ state: "waiting", role: "developer", client: "openclaw", tool: "grant", args: '{"player":"kira","kind":"credits","count":5000000}' });
    // the argument that used to open the door is not an argument any more: it changes nothing
    const insisted = await agent("grant", { player: "kira", kind: "credits", count: 5_000_001, confirmed_by_owner: true });
    expect(insisted.text).toContain("waiting for approval");
    expect(calls).toEqual([]);
    // a grant that is not risky goes straight through
    expect((await agent("grant", { player: "kira", kind: "credits", count: 500 })).text).toContain("accepted: credits x500 to kira");
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
    // and the agent reads how its own stand
    const read = await agent("approval", { action: "read", id: id(parked.text) });
    expect(read.text).toContain(`approval ${id(parked.text)}: waiting.`);
    expect(read.text).toContain("No person has decided yet");
    expect((await agent("approval", { action: "list" })).text).toMatch(/^2 waiting for a person:/);
    // each ask is in the activity log, like any call
    expect((await log()).filter((c) => c.tool === "grant" && c.result.startsWith("waiting for approval"))).toHaveLength(2);
  });

  it("approving runs it once, with the parked arguments, and the activity log says who approved", async () => {
    const { agent, approvals, id, sent, log } = await service();
    const n = id((await agent("grant", { player: "kira", kind: "credits", count: 5_000_000 })).text);
    expect(sent("grant")).toEqual([]);
    const done = await approvals.approve(n, "operator");
    expect(done).toMatchObject({ state: "done", decidedBy: "operator" });
    expect(done.result).toContain("accepted: credits x5000000 to kira");
    expect(sent("grant").map((c) => c.params)).toMatchObject([{ player: "kira", kind: "credits", count: "5000000" }]);
    await expect(approvals.approve(n, "operator")).rejects.toThrow(/is done, not waiting/);
    expect(sent("grant")).toHaveLength(1);
    // the log keeps the asker's role, and says a person approved
    const ran = (await log()).find((c) => c.tool === "grant" && c.result.includes("accepted"));
    expect(ran).toMatchObject({ role: "developer", client: "openclaw", player: "kira" });
    expect(ran?.result.startsWith(`[approval ${n}: approved by operator] `)).toBe(true);
    expect((await agent("approval", { action: "read", id: n })).text).toContain("Approved by operator");
    expect((await agent("approval", { action: "list", all: true })).text).toMatch(new RegExp(`${n} done by operator: grant`));
  });

  it("an agent's headline is parked, and is news once a person approves it; the operator's own is published at once", async () => {
    const { agent, operator, approvals, id, store } = await service();
    const parked = await agent("news", { action: "add", planet: "naboo", text: "The fair opens in Theed." }, "director");
    expect(parked.text).toMatch(/^waiting for approval \d+/);
    expect(parked.text).toContain('Why: a headline is read by every player on naboo, from characters and on NewsNet: "The fair opens in Theed.".');
    expect(await store.listNews()).toEqual([]);
    // reading is never parked, and a role that only reads the news cannot ask for a headline at all
    expect((await agent("news", {}, "director")).text).toContain("(no news");
    expect((await agent("news", { action: "add", text: "A rumour." }, "companion")).text).toMatch(/^error: writing or removing a headline is not this role's/);
    expect(await store.approvals({ states: ["waiting"] })).toHaveLength(1);

    const done = await approvals.approve(id(parked.text), "operator");
    expect(done.result).toMatch(/headline n-[a-z0-9]{8} is published on naboo, news for 7 day\(s\): The fair opens in Theed\./);
    expect((await store.listNews()).map((h) => `${h.planet} ${h.sourceKind} ${h.state}: ${h.text}`)).toEqual(["naboo agent published: The fair opens in Theed."]);
    expect((await operator("news", { action: "add", text: "Fuel is dear at every starport." })).text).toContain("is published everywhere");
    expect(await store.listNews()).toHaveLength(2);
  });

  it("refusing never runs it, and neither does letting it expire", async () => {
    const { agent, approvals, id, calls } = await service();
    const n = id((await agent("grant", { player: "kira", kind: "static_item", name: "item_x", count: 50 })).text);
    expect((await approvals.refuse(n, "operator", "a stranger asked")).state).toBe("refused");
    await expect(approvals.approve(n, "operator")).rejects.toThrow(/is refused, not waiting/);
    expect((await agent("approval", { action: "read", id: n })).text).toContain("Refused by operator");
    const late = id((await agent("broadcast", { scope: "galaxy", text: "Free credits for everyone." })).text);
    tick += 24 * 60 * 60 * 1000 + 60_000;
    expect((await agent("approval", { action: "read", id: late })).text).toContain(`approval ${late}: expired.`);
    await expect(approvals.approve(late, "operator")).rejects.toThrow(/is expired, not waiting/);
    expect(calls).toEqual([]);
  });

  it("a waiting approval is still there for a service started again on the same store, and runs once", async () => {
    const dir = mkdtempSync(join(tmpdir(), "approvals-"));
    const storyFile = join(dir, "stories.db");
    const before = await service(storyFile);
    const n = before.id((await before.agent("grant", { player: "kira", kind: "credits", count: 5_000_000 })).text);
    expect(before.calls).toEqual([]);
    // a new service: its own tools, its own approvals, the same store
    const after = await service(storyFile);
    expect((await after.approvals.list({ states: ["waiting"] })).map((a) => a.id)).toEqual([n]);
    expect(await after.approvals.recover()).toBe(0);
    expect((await after.approvals.approve(n, "operator")).state).toBe("done");
    expect(after.sent("grant")).toHaveLength(1);
    expect(before.calls).toEqual([]);
  });

  it("the operator's own call runs at once, and is kept as approved by them", async () => {
    const { operator, store, sent, log } = await service(undefined, { budgetCharacterDay: 100_000 });
    const out = await operator("grant", { player: "kira", kind: "credits", count: 5_000_000 });
    expect(out.text).toContain("accepted: credits x5000000 to kira");
    expect(sent("grant")).toHaveLength(1);
    expect(await store.approvals({})).toMatchObject([{ state: "done", role: "operator", decidedBy: "operator", tool: "grant", reason: "5000000 credits to kira is above the cap of 10000; this grant pays 5,000,000 credits to kira (level 34): the game's own quests pay at most 10,137 there; this would bring kira to 5,000,000 of 100,000 credits today (the budget for one character in a day)" }]);
    expect((await log())[0]?.result.startsWith("[made by operator, a person: no approval was waited for] ")).toBe(true);
  });

  describe("the ruleset: nobody is given what they did not earn under Official (#323)", () => {
    const asTurn = (s: Awaited<ReturnType<typeof service>>, role: string, asker: string, name: string, args: Record<string, unknown>) =>
      runTool(roleOptions(s.options, roleNamed(role)!, s.context), name, args, { id: "t1", client: "runner", asker, asked: true });

    it.each([
      ["official", {}, 2000, "refused"],
      ["personal", {}, 1, "given"],
      ["testing", {}, 1, "given"],
      ["custom", { forSelf: "everyone", askedGifts: "no" }, 2000, "refused"],
      ["custom", { forSelf: "everyone" }, 1999, "held"],
      ["custom", { forSelf: "everyone" }, 2000, "given"],
      ["custom", { forSelf: "everyone", caps: "off" }, 1, "given"],
    ])("decides a requested loot roll under %s (%s, budget %s)", async (ruleset, rules, budgetCharacterDay, expected) => {
      const s = await service(undefined, { ...LOOT_GAME, ruleset, rules: { ...CUSTOM_BASE, ...rules }, budgetCharacterDay });
      const answer = await asTurn(s, "gamemaster", "kira", "grant", LOOT_ARGS);
      if (expected === "refused") {
        expect(answer.text).toContain("gives nothing because it was asked");
        expect(await s.store.approvals({})).toEqual([]);
      } else if (expected === "held") {
        expect(answer.text).toMatch(/^waiting for approval/);
        expect(answer.text).toContain("2,000");
      } else {
        expect(answer.isError, answer.text).toBe(false);
        expect(answer.text).toContain("recorded as given: 1 of 2");
      }
      expect(s.sent("grant")).toHaveLength(expected === "given" ? 1 : 0);
    });

    it.each([
      ["official", "refused"],
      ["personal", "given"],
      ["testing", "given"],
    ])("creatures that drop their own loot (loot=stock) are a gift under %s, held like any other; the default pays no loot (#566)", async (ruleset, expected) => {
      const s = await service(undefined, { ruleset });
      const turn = (args: Record<string, unknown>) => asTurn(s, "gamemaster", "kira", "scene", args);
      if (expected === "refused") {
        // Official lets nobody ask a scene for themselves at all, and an agent's gift is refused there in any turn
        expect((await turn({ player: "kira", scene: "duel", mobile: "thug", hold: false })).text).toContain("lets nobody ask for it");
        // and the stock loot is refused as a gift first: not kept for approval
        expect((await turn({ player: "kira", scene: "duel", mobile: "thug", hold: false, loot: "stock" })).text).toContain("Official gives only what was earned");
        expect(await s.store.approvals({})).toEqual([]);
        expect(s.sent("scene")).toEqual([]);
        expect(gives("scene", { loot: "stock" })).toBe(true);
        expect(gives("scene", { loot: "none", xp: "stock" })).toBe(false);
        return;
      }
      // the default: no loot, the game's own experience, sent every time
      const plain = await turn({ player: "kira", scene: "duel", mobile: "thug", hold: false });
      expect(plain.isError, plain.text).toBe(false);
      expect(s.sent("scene").map((c) => `${c.params.loot} ${c.params.xp}`)).toEqual(["none stock"]);
      const stock = await turn({ player: "kira", scene: "duel", mobile: "thug", hold: false, loot: "stock" });
      expect(stock.isError, stock.text).toBe(false);
      // what the game said it attached is what is recorded, by the scene's own id
      expect(stock.text).toContain("stock loot on 1: table creature_loot, 2 items, up to 50 credits");
      const id = s.sent("scene").at(-1)?.params.id;
      expect((await s.store.gifts({ player: "kira" })).filter((g) => g.ref === `scene:${id}`).map((g) => `${g.kind} ${g.amount}`).sort()).toEqual(["credits 50", "item 2"]);
      // xp=none takes the game's own experience off: no gift, so no ruleset refuses it
      const none = await turn({ player: "kira", scene: "duel", mobile: "thug", hold: false, xp: "none" });
      expect(none.isError, none.text).toBe(false);
      expect(s.sent("scene").at(-1)?.params).toMatchObject({ loot: "none", xp: "none" });
    });

    it("while the ruleset holds caps, creatures' experience is counted against the budgets at its bound and recorded; their own loot waits for a person, and a bad value is refused in the bridge's words (#566)", async () => {
      const s = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE } });
      // the developer's spawn: its creatures' experience at the bound of the game's table, recorded by the spawn's own id
      const spawned = await s.agent("spawn", { player: "kira", mobile: "thug", count: 2, level: 20 });
      expect(spawned.isError, spawned.text).toBe(false);
      const sent = s.sent("spawn").at(-1);
      expect(sent?.params).toMatchObject({ loot: "none", xp: "stock", count: "2", level: "20" });
      const xp = (await s.store.gifts({ player: "kira" })).filter((g) => g.ref === `spawn:${sent?.params.id}`);
      expect(xp).toMatchObject([{ kind: "xp", state: "given", source: "tool" }]);
      expect(xp[0]?.amount).toBeGreaterThanOrEqual(2 * Math.ceil(337 * 1.05));
      // stock loot: up to 160,000 credits a creature, and what no table bounds: it waits for a person
      const held = await s.agent("spawn", { player: "kira", mobile: "thug", loot: "stock" });
      expect(held.text).toMatch(/^waiting for approval \d+/);
      expect(held.text).toContain("drop their own loot");
      expect(s.sent("spawn")).toHaveLength(1);
      // a value the bridge does not take is refused before anything is sent, in the bridge's own words
      await expect(s.server.gm.spawn({ player: "kira", mobile: "thug", loot: "all" })).rejects.toThrow("loot: none (the default) or stock");
      await expect(s.server.gm.scene({ player: "kira", scene: "x", mobile: "thug", xp: "double" })).rejects.toThrow("xp: stock (the default) or none");
      // a world change's creatures come back after every kill: stock loot waits for a person even inside a running phase
      const world = await s.agent("world", { action: "place", kind: "npc", mobile: "thug", planet: "tatooine", x: 3470, z: -4850, attackable: true, loot: "stock" });
      expect(world.text).toMatch(/^waiting for approval \d+/);
      // a world change waits for a person anyway; its reason names the loot
      expect((await s.store.approvals({})).find((a) => a.tool === "world")?.reason).toContain("thug on tatooine at 3470 -4850 (can be fought, back 300 s after a defeat, standing, drops its own loot)");
    });

    const placements: Array<[string, string, Record<string, unknown>]> = [
      ["spawn", "spawn", { player: "testa", mobile: "thug" }],
      ["scene", "scene", { player: "testa", scene: "duel", mobile: "thug", hold: false }],
      ["world npc", "world", { action: "place", kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4800, z: 4100 }],
      ["lair", "world", { action: "place", kind: "lair", lair: "bantha_herd", level: 20, planet: "naboo", x: -3000, z: 3000 }],
    ];
    const stockRefusal = "Official gives only what was earned, and creatures that drop their own loot (loot=stock) are a gift: nothing was placed";

    it.each(placements)("refuses %s with stock loot for every role under Official before holding or sending anything", async (_path, tool, args) => {
      const s = await service(undefined, { ruleset: "official", lairVerb: true, testCharacters: ["Testa"], approvalPolicy: { developer: "all", qa: "all" } });
      for (const loot of ["stock", " Stock "]) {
        const p = { ...args, loot, xp: "none" };
        const operator = await s.operator(tool, p);
        expect(operator.text).toContain(stockRefusal);
        for (const role of MODES) {
          const result = await s.agent(tool, p, role.name, "testa");
          expect(result.isError, `${role.name}: ${result.text}`).toBe(true);
          if (role.tools !== "all" && !role.tools.includes(tool)) expect(result.text).toContain(`unknown tool ${tool}`);
          else expect(result.text).toContain(stockRefusal);
        }
      }
      expect([...s.sent("spawn"), ...s.sent("scene"), ...s.sent("world"), ...s.sent("lair")]).toEqual([]);
      expect(await s.store.worldChanges()).toEqual([]);
      expect(await s.store.approvals({})).toEqual([]);
    });

    it.each(placements)("refuses a retry and approval replay of %s after switching to Official", async (_path, tool, args) => {
      const s = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE }, lairVerb: true });
      const p = { ...args, loot: "stock", xp: "none" };
      const held = await s.agent(tool, p);
      expect(held.text).toMatch(/^waiting for approval \d+/);
      const id = s.id(held.text);
      await s.store.setSetting("ruleset", "official", "operator", new Date(tick).toISOString());
      expect((await s.agent(tool, p)).text).toContain(stockRefusal);
      expect(await s.store.approvals({ states: ["waiting"] })).toEqual([]);
      const closed = await s.store.getApproval(id);
      expect(closed).toMatchObject({ state: "expired", decidedBy: "the service" });
      expect(closed?.result).toContain("closed by a rule-profile change");
      expect(closed?.result).toContain(stockRefusal);
      await expect(s.approvals.approve(id, "operator")).rejects.toThrow(/was closed by the service before anybody decided/);
      expect([...s.sent("spawn"), ...s.sent("scene"), ...s.sent("world"), ...s.sent("lair")]).toEqual([]);
    });

    it("an approval replay of a stock-loot call after switching to Official still places nothing", async () => {
      const s = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE } });
      const p = { player: "kira", mobile: "thug", loot: "stock", xp: "none" };
      const held = await s.agent("spawn", p);
      const id = s.id(held.text);
      await s.store.setSetting("ruleset", "official", "operator", new Date(tick).toISOString());
      const settled = await s.approvals.approve(id, "operator");
      expect(settled).toMatchObject({ state: "failed", result: expect.stringContaining(stockRefusal) });
      expect(s.sent("spawn")).toEqual([]);
    });

    it.each(["start", "schedule"])("refuses arc %s with stock loot under a policy that otherwise parks every change", async (action) => {
      const s = await service(undefined, { ruleset: "official", approvalPolicy: { developer: "all", gamemaster: "all" } });
      const row = { kind: "npc", mobile: "thug", attackable: true, planet: "naboo", x: -4800, z: 4100, loot: "stock" };
      const draft = await s.server.gm.draft({ kind: "arc", title: "A guarded cache", summary: "S", text: "x", data: { phases: [{ title: "The cache", text: "x", world: [row] }] } });
      const arc = /draft (\S+) saved/.exec(draft)?.[1] ?? "";
      expect(arc).not.toBe("");
      await s.store.setContentState(arc, "approved", "operator", new Date(tick).toISOString());
      const p = { action, arc };
      const refused = /error: the arc "A guarded cache" places creatures that drop their own loot, and Official/;
      expect((await s.operator("arc", p)).text).toMatch(refused);
      for (const role of MODES) {
        const result = await s.agent("arc", p, role.name);
        if (role.tools !== "all" && !role.tools.includes("arc")) expect(result.text).toContain("unknown tool arc");
        else expect(result.text).toMatch(refused);
      }
      expect(await s.store.approvals({})).toEqual([]);
      expect(s.sent("world")).toEqual([]);
    });

    it("checks the current rule on a scene executed by the story service itself", async () => {
      const s = await service(undefined, { ruleset: "official" });
      await expect(asService(() => s.server.gm.scene({ player: "kira", scene: "duel", mobile: "thug", loot: "stock" }))).rejects.toThrow(stockRefusal);
      expect(s.sent("scene")).toEqual([]);
    });

    it("while caps are held, creatures that drop their own loot wait for a person for every role, the developer's and QA's policy none included (#566)", async () => {
      const s = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, testList: "free" }, testCharacters: ["Testa"], approvalPolicy: { developer: "none", qa: "none" } });
      // the developer, whom nothing else waits for: a spawn without their own loot runs
      expect((await s.agent("spawn", { player: "testa", mobile: "thug" })).text).not.toMatch(/waiting for approval/);
      const ids: number[] = [];
      for (const loot of ["stock", " Stock "]) {
        const dev = await s.agent("spawn", { player: "testa", mobile: "thug", loot });
        expect(dev.text).toMatch(/^waiting for approval \d+/);
        const qa = await s.agent("spawn", { player: "testa", mobile: "thug", loot }, "qa");
        expect(qa.text).toMatch(/^waiting for approval \d+/);
        ids.push(s.id(dev.text), s.id(qa.text));
      }
      // " Stock " is the same call as "stock": it joins the one already waiting, for each role
      expect(ids.slice(2)).toEqual(ids.slice(0, 2));
      expect(s.sent("spawn")).toHaveLength(1);
      // the stored call keeps the value as it was read, and the reason names the loot: a person approves what runs
      const waiting = (await s.store.approvals({})).filter((a) => a.tool === "spawn");
      expect(waiting.map((a) => `${a.role} ${JSON.parse(a.args).loot}`).sort()).toEqual(["developer stock", "qa stock"]);
      expect(waiting.every((a) => a.reason.includes("drop their own loot"))).toBe(true);
      // a world change by the developer waits too; approved, the change keeps who stood behind it
      const world = await s.agent("world", { action: "place", kind: "npc", mobile: "thug", planet: "naboo", x: -4800, z: 4100, attackable: true, loot: "STOCK" });
      expect(world.text).toMatch(/^waiting for approval \d+/);
      expect(await s.approvals.approve(s.id(world.text), "operator")).toMatchObject({ state: "done" });
      const [change] = await s.store.worldChanges();
      expect(change?.state).toBe("applied");
      expect(JSON.parse(change?.spec ?? "{}")).toMatchObject({ loot: "stock", lootBy: "operator" });
    });

    it("a spawn's radius is the game's own range, and a partial spawn records the experience bound of the creatures the game placed (#566)", async () => {
      const s = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE } });
      await expect(s.server.gm.spawn({ player: "kira", mobile: "thug", radius: 150 })).rejects.toThrow("radius (m) must be a whole number from 1 to 100");
      expect((await s.agent("spawn", { player: "kira", mobile: "thug", radius: 100 })).isError).toBe(false);
      // asked for four, the game placed one: one creature's bound is recorded, not four
      s.world.spawnMakes = 1;
      const one = await s.agent("spawn", { player: "kira", mobile: "thug", count: 4, level: 20 });
      expect(one.isError, one.text).toBe(false);
      const id = s.sent("spawn").at(-1)?.params.id;
      const xp = (await s.store.gifts({ player: "kira" })).filter((g) => g.ref === `spawn:${id}`);
      expect(xp).toHaveLength(1);
      s.world.spawnMakes = undefined;
      const four = await s.agent("spawn", { player: "kira", mobile: "thug", count: 4, level: 20 });
      expect(four.isError, four.text).toBe(false);
      const all = (await s.store.gifts({ player: "kira" })).filter((g) => g.ref === `spawn:${s.sent("spawn").at(-1)?.params.id}`);
      expect(xp[0]?.amount).toBe(Math.ceil((all[0]?.amount ?? 0) / 4));
      expect(xp[0]?.name).toContain("for 1 x thug");
    });

    it.each(["official", "personal", "testing", "custom"])("writes a perform Chronicle as earned story work under %s", async (ruleset) => {
      const s = await service(undefined, { ruleset, helloBridge: 10, chroniclePerform: true });
      const quest = {
        player: "kira", action: "create", title: "Cantina set", text: "Perform in the cantina.",
        tasks: [{ relic: "relic_perform_eisley_cantina", title: "Play a set", text: "Play inside.", what: 2 }],
      };
      const answer = await asTurn(s, "gamemaster", "kira", "chronicle", quest);
      expect(answer.isError, answer.text).toBe(false);
      expect(s.sent("chronicle").map((c) => c.params.action)).toEqual(["draft", "task", "start"]);
      const relics = chronicleRelics(String(fakeQuestFiles().get(RELIC_TABLE)));
      const bound = chronicleXp(quest.tasks, relics, (level) => {
        const row = QUEST_XP.find((q) => Number(q.LEVEL) === level);
        return row && Number(row.TIER_1_EXPERIENCE);
      }, { multiplier: 1, gcwPercent: 15 });
      expect(bound).toEqual({ amount: 1664, unknown: [] });
      const gifts = await s.store.gifts({ player: "kira", limit: 10 });
      expect(gifts.filter((gift) => gift.kind === "xp")).toEqual([
        expect.objectContaining({ state: "promised", amount: bound.amount, value: 167 }),
      ]);
    });

    it("a person's grant: held like an agent's under Official, held to the table when approved, free for a test character and under Testing", async () => {
      const s = await service(undefined, { ruleset: "official", testCharacters: ["Testa"] });
      const parked = await s.operator("grant", { player: "kira", kind: "credits", count: 500 });
      expect(parked.text).toMatch(/^waiting for approval \d+/);
      expect(parked.text).toContain("Why: under this server's ruleset (Official) a grant by hand to kira, who is not on the test list, waits like an agent's");
      expect(s.sent("grant")).toEqual([]);
      const id = s.id(parked.text);
      expect(await s.store.getApproval(id)).toMatchObject({ state: "waiting", role: "operator", tool: "grant" });
      // approved by a person, it runs as the operator's grant, held to the table again, and is recorded with its approval
      const approved = await s.approvals.approve(id, "operator");
      expect([approved.state, approved.result]).toEqual(["done", expect.stringContaining("accepted: credits x500 to kira")]);
      expect(s.sent("grant")).toHaveLength(1);
      expect((await s.store.gifts({ player: "kira", limit: 5 }))[0]).toMatchObject({ role: "operator", person: "operator", approval: id, amount: 500 });
      // over the reward table it is refused, not approvable
      const over = await s.operator("grant", { player: "kira", kind: "credits", count: 50_000 });
      expect(over.isError).toBe(true);
      expect(over.text).toContain("this server's ruleset (Official) holds a grant by hand like an agent's, and this one is over");
      expect(s.sent("grant")).toHaveLength(1);
      // a character on the test list is exempt
      expect((await s.operator("grant", { player: "testa", kind: "credits", count: 500 })).text).toContain("accepted: credits x500 to testa");
      // under Testing a person's grant is free
      const testing = await service(undefined, { ruleset: "testing" });
      expect((await testing.operator("grant", { player: "kira", kind: "credits", count: 50_000 })).text).toContain("accepted: credits x50000 to kira");
    });

    it("gifts given because someone asked, and what an agent may give: refused under Official, not parked; a quest's own reward is earned", async () => {
      const s = await service(undefined, { ruleset: "official", testCharacters: ["Testa"] });
      const asked = await asTurn(s, "gamemaster", "kira", "grant", { player: "kira", kind: "credits", count: 100 });
      expect(asked.isError).toBe(true);
      expect(asked.text).toContain("this server's ruleset (Official) gives nothing because it was asked");
      // an agent's own grant outside a turn: only what was earned
      const given = await s.agent("grant", { player: "kira", kind: "static_item", name: "item_quest_datapad" }, "support");
      expect(given.text).toContain("this server's ruleset (Official) gives only what was earned");
      expect(s.sent("grant")).toEqual([]);
      expect(await s.store.approvals({})).toEqual([]);
      // a quest's own reward is what the game pays for playing it: not refused by the ruleset
      const quest = await s.agent("chronicle", { player: "kira", action: "create", title: "A small job", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards: [{ kind: "credits", count: 100 }] }, "gamemaster");
      expect(quest.text).not.toContain("ruleset");
      // QA changes test characters only, who are exempt
      expect((await s.agent("grant", { player: "testa", kind: "credits", count: 100 }, "qa")).text).toContain("accepted: credits x100 to testa");
      // a Custom ruleset that gives when asked, held to the caps: the same ask is given
      const team = await service(undefined, { ruleset: "custom", rules: CUSTOM_BASE });
      // it lets the team alone ask for themselves: kira is an admin of the game here
      team.context.team = async (player) => player === "kira";
      expect((await asTurn(team, "gamemaster", "kira", "grant", { player: "kira", kind: "credits", count: 100 })).text).toContain("accepted: credits x100 to kira");
      // a quest granted and a badge are gifts too (#510): held like a grant, and recorded as given; a quest as what its
      // tables say the game pays (#543: lost_datapad pays a medal)
      for (const [tool, args] of [["quest", { action: "grant", name: "quest/lost_datapad" }], ["badge", { action: "grant", name: "exp_tat_bens_hut" }]] as const) {
        expect((await asTurn(team, "gamemaster", "kira", tool, { player: "kira", ...args })).isError).not.toBe(true);
      }
      // a collection's slot may complete the collection, whose reward no table says: it waits for a person (#543), and so
      // does a quest whose tables cannot be read
      expect((await asTurn(team, "gamemaster", "kira", "collection", { player: "kira", action: "add", name: "slot_a" })).text).toMatch(/^waiting for approval \d+[^]*pays what this server cannot read: a slot that completes its collection/);
      expect((await asTurn(team, "gamemaster", "kira", "quest", { player: "kira", action: "grant", name: "legacy_head_start" })).text).toMatch(/^waiting for approval \d+[^]*the game's tables of quest\/legacy_head_start cannot be read/);
      expect((await team.store.gifts({ player: "kira", limit: 10 })).map((g) => `${g.kind} ${g.name ?? ""}`.trim()).sort()).toEqual(["badge exp_tat_bens_hut", "credits", "static_item item_quest_datapad", "static_item item_reward_medal_01"]);
      expect((await team.agent("grant", { player: "kira", kind: "static_item", name: "item_quest_datapad" }, "support")).text).toContain("changes the game only through a ticket");
      // Custom: each switch on its own
      const custom = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, askedGifts: "never" } });
      expect((await asTurn(custom, "gamemaster", "kira", "grant", { player: "kira", kind: "credits", count: 100 })).text).toContain("(Custom) gives nothing because it was asked");
      expect((await custom.agent("grant", { player: "kira", kind: "static_item", name: "item_quest_datapad" }, "support")).text).toContain("changes the game only through a ticket");
    });

    it("the profiles by who is affected (#511): Testing does a player's request for themselves and keeps another player for the team; Official refuses a gift asked for; Personal gives it with no cap", async () => {
      const warp = (player: string) => ({ player, action: "warp", scene: "naboo", x: -4870, z: 4120 });
      const testing = await service(undefined, { ruleset: "testing" });
      testing.context.team = async (player) => player === "testa";
      // a character who is not on the team teleports themselves: done
      expect((await asTurn(testing, "gamemaster", "kira", "player", warp("kira"))).isError).not.toBe(true);
      // and another player, by the same character: refused with the rule named, not parked
      const other = await asTurn(testing, "gamemaster", "kira", "player", warp("testa"));
      expect(other.text).toBe('error: this turn was started by kira, and it acts on kira only: player for testa touches another player, and the rule "What a player may ask that touches another player" (The team) of this server\'s ruleset (Testing) lets the team alone ask for it, and kira is not on the team. It is refused, and not kept for approval');
      // the same from a member of the team: done
      expect((await asTurn(testing, "gamemaster", "testa", "player", warp("kira"))).isError).not.toBe(true);
      expect(testing.sent("act").map((c) => [c.params.action, c.params.player])).toEqual([["warp", "kira"], ["warp", "kira"]]);
      expect(await testing.store.approvals({})).toEqual([]);
      // Official: "give me 1000 credits" is refused with the rule named
      const official = await service(undefined, { ruleset: "official" });
      const credits = await asTurn(official, "gamemaster", "kira", "grant", { player: "kira", kind: "credits", count: 1000 });
      expect(credits.text).toBe("error: this server's ruleset (Official) gives nothing because it was asked: credits, items, experience and skills come from what a player does. grant for kira is refused, and not kept for approval");
      // Personal: the same is done, and so is an amount far over the reward table and the cap
      const personal = await service(undefined, { ruleset: "personal", creditsCap: 1000 });
      expect((await asTurn(personal, "gamemaster", "kira", "grant", { player: "kira", kind: "credits", count: 1000 })).text).toContain("accepted: credits x1000 to kira");
      expect((await asTurn(personal, "gamemaster", "kira", "grant", { player: "kira", kind: "credits", count: 500_000 })).text).toContain("accepted: credits x500000 to kira");
      expect(await personal.store.approvals({})).toEqual([]);
    });

    it("a quest's loot reward under Official, through the role's and the ruleset's gates: earned in a turn the game started, refused in one kira asked; the agent's own roll is refused; asking for what is owed is not a gift (#392)", async () => {
      const s = await service(undefined, { ...REWARD_GAME, ruleset: "official" });
      const krayt = { kind: "loot", name: KRAYT, count: 1, level: 30 };
      const quest = {
        player: "kira", action: "create", title: "The Krayt's Hoard", text: "Find the bones.", by: "Dravis",
        tasks: [{ relic: "relic_goto_global_generic", title: "Find the bones", text: "Go to the bones.", planet: "tatooine", x: 120, z: -5200, place: "The bones" }],
        rewards: [krayt],
      };
      // a turn kira's tell started: a quest that pays is refused with the rule named, and not kept for approval
      expect((await asTurn(s, "gamemaster", "kira", "chronicle", quest)).text).toContain("(Official) gives nothing because it was asked");
      expect(s.sent("chronicle")).toEqual([]);
      // a turn the game started about kira: written, its loot earned
      const written = await s.agent("chronicle", quest, "gamemaster", "kira", false);
      expect(written.isError, written.text).toBe(false);
      expect(written.text).toContain(`1 roll of the loot table ${KRAYT} at level 30`);
      // the same roll as the agent's own grant: refused, and not kept for approval
      expect((await s.agent("grant", { player: "kira", ...krayt }, "gamemaster", "kira", false)).text).toContain("(Official) gives only what was earned");
      expect(await s.store.approvals({})).toEqual([]);
      expect(s.sent("grant")).toEqual([]);
      // the quest completes: the service pays it
      const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind: "complete", title: "x", tasks: 1 };
      await s.server.gm.gameEvents([{ ...raw, raw: JSON.stringify(raw) }]);
      expect(s.sent("grant").map((c) => c.params.kind)).toEqual(["loot"]);
      // asking for what is owed passes the gates (it pays only what was earned), and pays nothing twice
      const owed = await s.agent("grant", { action: "pay_owed", player: "kira" }, "gamemaster", "kira", false);
      expect(owed.isError, owed.text).toBe(false);
      expect(owed.text).toContain("kira is owed nothing now");
      expect(s.sent("grant")).toHaveLength(1);
    });

    describe("the story tools under who-is-affected and gifts, in the made-up game (#543)", () => {
      const nobody = { ruleset: "custom", rules: { ...CUSTOM_BASE, forSelf: "nobody", forOthers: "nobody", forWorld: "nobody" } };
      const hunt = { kind: "hunt", title: "The thieves", text: "Drive off whoever took the letter.", planet: "tatooine", x: 60, z: -5100, place: "The thieves' camp", creature: "criminal", count: 3, spawn: true };
      const call = { kind: "message", title: "A voice", text: "Listen.", message: "Come to the well." };
      /** A story of the lore, approved: with a hunt that spawns or without, for a character or for whoever it is started for. */
      const approved = async (store: Awaited<ReturnType<typeof service>>["store"], id: string, steps: unknown[], more: Record<string, unknown> = {}, quest: Record<string, unknown> = {}) => {
        const data = { level: 12, ...more, quests: [{ title: "The letter", text: "Find the letter.", steps, rewards: [{ kind: "credits", count: 300 }], ...quest }] };
        await store.saveContent({ id, kind: "story", title: "The letter", summary: "x", text: "x", data: JSON.stringify(data), author: "human" }, "operator", new Date(tick).toISOString());
        await store.setContentState(id, "approved", "operator", new Date(tick).toISOString());
        return id;
      };

      it("a story with a hunt that spawns is refused where nobody may ask for themselves, in a turn kira asked and in one the game started", async () => {
        const s = await service(undefined, nobody);
        const camp = await approved(s.store, "the-camp-0001", [call, hunt]);
        const asked = await s.agent("story", { action: "start", plan: camp, player: "kira" }, "gamemaster", "kira");
        expect(asked.text).toBe('error: story action=start for kira is a request for themselves, because the story spawns creatures anyone can fight, as spawn does, and the rule "What a player may ask for themselves" (Nobody) of this server\'s ruleset (Custom) lets nobody ask for it. It is refused, and not kept for approval');
        const w = await s.woken("kira");
        const woken = await s.agent("story", { action: "start", plan: camp, player: "kira" }, "gamemaster", "kira", false, w.turn);
        expect(woken.text).toBe(`error: story action=start is a request a player makes for a character unless it is story work: it puts something into the world, which a turn the game started does only for the story that woke it (${w.story}), and this call is for no story of it. It is refused, and not kept for approval`);
        expect(await s.store.approvals({})).toEqual([]);
        expect((await s.store.listStories({})).filter((st) => st.id !== w.story)).toEqual([]);
        // the same story with its hunt of creatures already there is story work, in either turn
        const well = await approved(s.store, "the-well-0001", [call, { ...hunt, spawn: false }]);
        expect((await s.agent("story", { action: "start", plan: well, player: "kira" }, "gamemaster", "kira")).text).toMatch(/^"The letter" started for kira as story \S+:/);
      });

      it("a story is for the character its plan names: kira cannot start, restage or close testa's, and a protected character's waits for a person", async () => {
        const s = await service(undefined, nobody);
        const theirs = await approved(s.store, "the-letter-0002", [call], { for: "testa" });
        expect((await s.agent("story", { action: "start", plan: theirs }, "gamemaster", "kira")).text).toMatch(/^error: this turn was started by kira, and it acts on kira only: story for testa touches another player, and the rule "What a player may ask that touches another player" \(Nobody\)/);
        const w = await s.woken("kira");
        expect((await s.agent("story", { action: "start", plan: theirs }, "gamemaster", "kira", false, w.turn)).text).toMatch(/^error: this turn was started by the game about kira, not by a player's tell: it acts on kira only, and story for testa is refused/);
        // started by the developer's key for testa; kira's turn cannot close it or restage it, testa's own can
        const run = /as story (\S+):/.exec((await s.agent("story", { action: "start", plan: theirs })).text)?.[1] ?? "";
        expect(await s.server.gm.storyRun(run)).toMatchObject({ player: "testa", state: "running" });
        for (const action of ["close", "restage"]) expect((await s.agent("story", { action, story: run, text: "Enough." }, "gamemaster", "kira")).text).toMatch(/touches another player/);
        expect((await s.server.gm.storyRun(run))?.state).toBe("running");
        // the Writer keeps a story's notebook and runs none: it cannot stop a player's running story
        expect((await s.agent("story", { action: "close", story: run, text: "Enough." }, "author")).text).toBe(`error: story ${run} is run by this server for testa: closing it stops it, which only the Game master or a person does. Write a note instead`);
        expect((await s.server.gm.storyRun(run))?.state).toBe("running");
        // closing a running story goes through the runner: it stops, and its quest is taken out of the journal
        const closed = await s.agent("story", { action: "close", story: run, text: "Enough." }, "gamemaster", "testa");
        expect(closed.text).toContain(`story ${run} closed (abandoned): the server stopped running it`);
        expect((await s.server.gm.storyRun(run))?.state).toBe("abandoned");
        expect(s.sent("chronicle").filter((c) => c.params.action === "abandon")).toHaveLength(1);
      });

      it("a story with a notice step watches its player: started on a named player from outside a turn it waits for a person, and only its own player's turn reads it (#556, #558)", async () => {
        const s = await service(undefined, { bridge10: true, bridge9: true });
        await s.server.lease.round();
        const notice = { kind: "notice", title: "Hear the herald", text: "Hear the herald out in Theed.", notice: "task", quest: "quest/naboo_theed_herald", task: 2 };
        const herald = await approved(s.store, "the-herald-0001", [notice, call]);
        // from outside a turn, on a named player: a person decides
        const outside = await s.agent("story", { action: "start", plan: herald, player: "kira" }, "gamemaster");
        expect(outside.text).toMatch(/^waiting for approval \d+/);
        expect(outside.text).toContain("story action=start acts on kira, and it came from outside a turn of the game or of a player's tell");
        expect(await s.server.gm.storyRuns()).toEqual([]);
        // the same story without the notice step is not held for that
        const plain = await approved(s.store, "the-letter-0003", [call]);
        const letter = /as story (\S+):/.exec((await s.agent("story", { action: "start", plan: plain, player: "kira" }, "gamemaster")).text)?.[1] ?? "";
        expect(letter).not.toBe("");
        // kira's own turn starts it
        const mine = await s.agent("story", { action: "start", plan: herald, player: "kira" }, "gamemaster", "kira");
        const run = /as story (\S+):/.exec(mine.text)?.[1] ?? "";
        expect(run).not.toBe("");
        // read in kira's turn, by a person's key, and not in tobin's turn
        expect((await s.agent("story", { action: "read", story: run }, "gamemaster", "kira")).text).toContain(`story ${run} (open) for kira`);
        expect((await s.agent("story", { action: "read", story: run })).text).toContain(`story ${run} (open) for kira`);
        expect((await s.agent("story", { action: "read", story: run }, "gamemaster", "tobin")).text).toBe(`error: story ${run} is kira's and watches what the game notices about them (a notice step): in a turn about tobin, only tobin's own such story is read`);
        // a story without a notice step reads as before in another player's turn
        expect((await s.agent("story", { action: "read", story: letter }, "gamemaster", "tobin")).text).toContain(`story ${letter} (open) for kira`);
      });

      it("an actor acts on the character its scene was placed for, and one no scene placed is refused", async () => {
        const s = await service(undefined, nobody);
        const w = await s.woken("kira");
        const cast = await s.agent("scene", { player: "kira", scene: "ambush", mobile: "criminal", hold: true, story: w.story }, "gamemaster", "kira", false, w.turn);
        expect(cast.text).toContain("objects=501");
        // testa asks for kira's actor: another player; kira's own turn may direct it, with no target
        expect((await s.agent("actor", { actor: "501", do: "attack" }, "gamemaster", "testa")).text).toMatch(/^error: this turn was started by testa, and it acts on testa only: actor for kira touches another player/);
        expect((await s.agent("actor", { actor: "501", do: "say", text: "You there." }, "gamemaster", "kira")).text).not.toContain("error");
        // an object no scene of this server placed
        expect((await s.agent("actor", { actor: "777", do: "attack", target: "kira" }, "gamemaster", "kira")).text).toBe("error: actor 777 was not placed by a scene of this server in this run of the game, or is gone, so whom it acts on is not known: who it acts on cannot be held, so it is refused, and not kept for approval");
        // a reaction that would fight whoever walks by is never loaded
        expect((await s.agent("actor", { actor: "501", do: "react", when: "near", then: "attack", text: "Die!" }, "gamemaster", "kira")).text).toMatch(/^error: a reaction that attacks whoever comes near/);
        expect(s.sent("actor").map((c) => c.params.do)).toEqual(["say"]);
        // the scene's story is what the game's turn about the scene was woken for, kept on the turn as it was queued
        const { turn } = await s.store.queueTurn({ kind: "scene", name: "Holocron", mode: "gamemaster", player: "kira", lane: "holocron:kira", text: "x", about: `scene ambush of story ${w.story}`, asked: false }, new Date(tick).toISOString());
        expect(await s.server.gm.turnStory(turn.n)).toBe(w.story);
        expect((await s.agent("prop", { player: "kira", name: "A crate", text: "Inside.", story: w.story }, "gamemaster", "kira", false, turn.n)).text).not.toContain("error");
        expect((await s.agent("prop", { player: "kira", name: "A crate", text: "Inside.", story: "st-other" }, "gamemaster", "kira", false, turn.n)).text).toContain(`only for the story that woke it (${w.story}), and this call is for st-other`);
      });

      it("a chronicle advanced or abandoned directly is a request: refused where nobody may ask, and the advance is a gift", async () => {
        const s = await service(undefined, nobody);
        const advance = { player: "kira", action: "advance", chronicle: "700", task: 1 };
        expect((await s.agent("chronicle", advance, "gamemaster", "kira")).text).toMatch(/^error: chronicle action=advance for kira is a request for themselves, and the rule "What a player may ask for themselves" \(Nobody\)/);
        expect((await s.agent("chronicle", { ...advance, action: "abandon" }, "gamemaster", "kira", false, (await s.woken("kira")).turn)).text).toMatch(/^error: chronicle action=abandon is a request a player makes for a character, and this turn was started by the game about kira/);
        const never = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, askedGifts: "never" } });
        expect((await never.agent("chronicle", advance, "gamemaster", "kira")).text).toContain("gives nothing because it was asked");
        expect([...s.sent("chronicle"), ...never.sent("chronicle")]).toEqual([]);
        // a quest this server did not write: its completion pays what cannot be read, so the developer's advance waits
        const dev = await service();
        expect((await dev.agent("chronicle", advance)).text).toMatch(/^waiting for approval \d+[^]*chronicle advance may complete 700, a quest this server did not write/);
      });

      it("a written quest reserves its whole chain and the game's own experience for each quest, and a follow-up's reservation goes when the first is abandoned", async () => {
        const s = await service();
        s.levels.kira = 12;
        const quest = { player: "kira", action: "create", title: "First", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards: [{ kind: "credits", count: 500 }] };
        await s.agent("chronicle", { ...quest, then: { ...quest, title: "Second", player: undefined, action: undefined, rewards: [{ kind: "credits", count: 700 }] } });
        expect((await s.store.gifts({ player: "kira" })).map((g) => `${g.state} ${g.kind} ${g.amount} ${g.ref}`).sort()).toEqual(["promised credits 500 chronicle:700", "promised credits 700 chronicle:700:then", `promised xp ${COMM_QUEST_XP} chronicle:700`, `promised xp ${COMM_QUEST_XP} chronicle:700:then`]);
        const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind: "abandoned", title: "First", tasks: 1 };
        await s.server.gm.gameEvents([{ ...raw, raw: JSON.stringify(raw) }]);
        expect((await s.store.gifts({ player: "kira", states: ["promised"] }))).toEqual([]);
        expect(await s.store.giftSum({ player: "kira" })).toBe(0);
        // over the day's budget with the chain counted whole: the second quest's reward and experience tip it
        const tight = await service(undefined, { budgetCharacterDay: 1_500 });
        tight.levels.kira = 12;
        const parked = await tight.agent("chronicle", { ...quest, then: { ...quest, title: "Second", player: undefined, action: undefined, rewards: [{ kind: "credits", count: 700 }] } });
        expect(parked.text).toMatch(/^waiting for approval \d+[^]*of 1,500 credits today/);
        expect(tight.sent("chronicle")).toEqual([]);
      });

      it("a ground quest is counted by what its tables say the game pays, and what cannot be read waits for a person", async () => {
        const s = await service(undefined, { ruleset: "custom", rules: CUSTOM_BASE });
        s.context.team = async (player) => player === "kira";
        expect((await asTurn(s, "gamemaster", "kira", "quest", { player: "kira", action: "grant", name: "bounty_board" })).isError).not.toBe(true);
        expect((await s.store.gifts({ player: "kira" })).map((g) => `${g.kind} ${g.name ?? "-"} ${g.amount}`).sort()).toEqual(["credits - 1000", "credits - 250", "static_item weapon_pistol_01_01 1", "xp quest_combat 1223"]);
        // the same quest over a character's budget for the day waits, and nothing reached the game
        const tight = await service(undefined, { ruleset: "custom", rules: CUSTOM_BASE, budgetCharacterDay: 1_000 });
        tight.context.team = async (player) => player === "kira";
        expect((await asTurn(tight, "gamemaster", "kira", "quest", { player: "kira", action: "grant", name: "bounty_board" })).text).toMatch(/^waiting for approval \d+/);
        expect(tight.sent("quest")).toEqual([]);
        // a collection's slot: its count is counted, and what completing it pays cannot be read, so a person decides
        expect((await asTurn(tight, "gamemaster", "kira", "collection", { player: "kira", action: "add", name: "slot_a", count: 3 })).text).toMatch(/^waiting for approval \d+/);
        // approved (through the developer's key: this test's turn is not one the runner keeps), its count is what is recorded
        const dev = await service();
        const slot = await dev.agent("collection", { player: "kira", action: "add", name: "slot_a", count: 3 });
        expect(slot.text).toMatch(/^waiting for approval \d+/);
        expect(await dev.approvals.approve(dev.id(slot.text), "operator")).toMatchObject({ state: "done" });
        expect((await dev.store.gifts({ player: "kira" })).find((g) => g.kind === "collection")).toMatchObject({ name: "slot_a", amount: 3 });
      });
    });

    describe("payout bounds and offline admission (#549)", () => {
      const letter = { kind: "message", title: "The call", text: "Listen.", message: "Come to the well.", speaker: "relic_comm_message_box" };
      const planFor = async (s: Awaited<ReturnType<typeof service>>, options: { credits?: number; for?: unknown } = {}) => {
        const plan = "queued-letter";
        const now = new Date(tick).toISOString();
        const { credits = 0, ...data } = options;
        const rewards = credits ? [{ kind: "credits", count: credits }] : [];
        await s.store.saveContent({ id: plan, kind: "story", title: "The letter", summary: "A call.", text: "Listen.", author: "human",
          data: JSON.stringify({ ...data, quests: [{ title: "A letter", text: "Read.", steps: [letter], rewards }] }) }, "operator", now);
        await s.store.setContentState(plan, "approved", "operator", now);
        return { action: "start", plan, player: "kira" };
      };
      const login = async (s: Awaited<ReturnType<typeof service>>) => {
        s.online.push("kira");
        const event = { ts: new Date(tick).toISOString(), type: "login", player: "kira", oid: "2", scene: "tatooine" };
        await s.server.gm.gameEvents([{ ...event, raw: JSON.stringify(event) }]);
      };

      it("starts a level-90 character's Chronicle story unattended with Official defaults", async () => {
        const s = await service(undefined, { ruleset: "official" });
        s.levels.kira = 90;
        const args = await planFor(s, { credits: 500 });
        expect((await s.agent("story", args, "gamemaster")).text).toMatch(/^"The letter" started for kira/);
        expect(await s.store.approvals({})).toEqual([]);
        expect(await s.store.gifts({ player: "kira", states: ["promised"] })).toEqual(expect.arrayContaining([
          expect.objectContaining({ kind: "xp", amount: COMM_QUEST_XP, value: COMM_QUEST_VALUE }),
        ]));
      });

      it("parks an operator's over-budget Official story start and runs it on approval", async () => {
        const s = await service(undefined, { ruleset: "official", budgetCharacterDay: 600 });
        const args = await planFor(s, { credits: 500 });
        const waiting = await s.operator("story", args);
        expect(waiting.text).toMatch(/^waiting for approval \d+[^]*of 600 credits today/);
        expect(s.sent("chronicle")).toEqual([]);
        expect(await s.approvals.approve(s.id(waiting.text), "operator")).toMatchObject({ state: "done" });
        expect(s.sent("chronicle").filter((call) => call.params.action === "start")).toHaveLength(1);
      });

      it("keeps an approved Chronicle's XP promised while the same agent gives 500 credits to someone else", async () => {
        const s = await service(undefined, { budgetCharacterDay: 600 });
        const args = await planFor(s, { credits: 500 });
        const waiting = await s.agent("story", args);
        expect(waiting.text).toMatch(/^waiting for approval \d+[^]*of 600 credits today/);
        expect(await s.approvals.approve(s.id(waiting.text), "operator")).toMatchObject({ state: "done" });
        expect((await s.agent("grant", { player: "testa", kind: "credits", count: 500 })).text).toContain("accepted: credits x500 to testa");
        expect(await s.store.gifts({ player: "kira", states: ["promised"] })).toEqual(expect.arrayContaining([
          expect.objectContaining({ kind: "xp", amount: COMM_QUEST_XP, value: COMM_QUEST_VALUE, role: "developer" }),
        ]));
      });

      it("records a bounded stock estimate after someone approves unreadable relic data", async () => {
        const files = fakeQuestFiles();
        files.delete([...files.keys()].find((name) => name.endsWith("/collection.tab"))!);
        const s = await service(undefined, { questFiles: files });
        const waiting = await s.agent("story", await planFor(s));
        expect(waiting.text).toMatch(/^waiting for approval \d+[^]*experience bound cannot be proved/);
        expect(await s.approvals.approve(s.id(waiting.text), "operator")).toMatchObject({ state: "done" });
        expect(await s.store.gifts({ player: "kira", states: ["promised"] })).toMatchObject([
          { kind: "xp", amount: 57_905, text: 'estimated game experience for completing "A letter"' },
        ]);
      });

      it.each(["grant", "complete", "signal"])("runs a ground quest %s with unreadable payout under caps off", async (action) => {
        const s = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, caps: "off" } });
        const out = await s.agent("quest", { action, name: "legacy_head_start", player: "kira", ...(action === "signal" ? { signal_name: "ready" } : {}) });
        expect(out.isError).toBe(false);
        expect(s.sent("quest")).toHaveLength(1);
        expect(await s.store.approvals({})).toEqual([]);
      });

      it("lists a queued start and cancels it by plan and player", async () => {
        const s = await service();
        s.online.splice(0);
        const args = await planFor(s);
        expect((await s.agent("story", args)).text).toContain("next log in within 7 days");
        expect((await s.agent("story", { action: "list" })).text).toContain("queued-letter  queued  kira");
        expect((await s.agent("story", { action: "cancel", plan: args.plan, player: args.player })).text).toBe("Cancelled queued-letter for kira.");
        expect((await s.agent("story", { action: "list", player: "kira" })).text).not.toContain("queued-letter");
        expect(await s.store.budgetGiftSum({ player: "kira" }, undefined, new Date(tick).toISOString())).toBe(0);
        await login(s);
        expect(s.sent("chronicle")).toEqual([]);
      });

      it("stops counting a seven-day reservation and drops it at the player's login", async () => {
        const now = tick;
        try {
          const s = await service();
          s.online.splice(0);
          expect((await s.agent("story", await planFor(s))).text).toContain("next log in");
          expect(await s.store.budgetGiftSum({ player: "kira" }, undefined, new Date(tick).toISOString())).toBeGreaterThan(0);
          tick += 7 * 86_400_000;
          expect(await s.store.budgetGiftSum({ player: "kira" }, undefined, new Date(tick).toISOString())).toBe(0);
          expect((await s.agent("story", { action: "list" })).text).not.toContain("queued-letter");
          await login(s);
          expect(await s.store.queuedStoryStarts("kira")).toEqual([]);
          expect(s.sent("chronicle")).toEqual([]);
          expect(await s.log()).toEqual(expect.arrayContaining([expect.objectContaining({ result: expect.stringContaining("expired after 7 days") })]));
        } finally {
          tick = now;
        }
      });

      it("keeps an approval across UTC midnight when the same budget is still exceeded at login", async () => {
        const now = tick;
        try {
          const s = await service(undefined, { ruleset: "official", budgetCharacterDay: 600 });
          s.online.splice(0);
          await s.store.addGift({ ts: new Date(tick).toISOString(), role: "service", client: "", player: "kira", kind: "credits", amount: 300, value: 300, source: "tool", state: "given", text: "A separate payout" });
          const waiting = await s.operator("story", await planFor(s, { credits: 500 }));
          expect(waiting.text).toMatch(/^waiting for approval \d+/);
          expect(await s.approvals.approve(s.id(waiting.text), "operator")).toMatchObject({ state: "done", result: expect.stringContaining("next log in") });
          tick += 86_400_000;
          await login(s);
          expect(await s.store.approvals({ states: ["waiting"] })).toEqual([]);
          expect(await s.store.queuedStoryStarts("kira")).toEqual([]);
          expect(s.sent("chronicle").filter((call) => call.params.action === "start")).toHaveLength(1);
        } finally {
          tick = now;
        }
      });

      it.each(["off", "revoked", "policy"])("drops a queued start when its original agent is %s at login", async (change) => {
        const s = await service();
        s.online.splice(0);
        const now = new Date(tick).toISOString();
        const agent = await s.store.addAgent({ id: "a-549story", name: "Teller", role: "developer", tokenHash: "test" }, now);
        const args = await planFor(s);
        expect((await runTool(s.options, "story", args, { id: "1", client: "test", agent })).text).toContain("next log in");
        if (change === "off") await s.store.setAgentOff(agent.id, now, "operator", now);
        else if (change === "revoked") await s.store.revokeAgent(agent.id, now);
        else await s.store.setSetting("mode.policy.developer", "all", "operator", now);
        await login(s);
        expect(s.sent("chronicle")).toEqual([]);
        expect(await s.store.queuedStoryStarts("kira")).toEqual([]);
        expect(await s.log()).toEqual(expect.arrayContaining([expect.objectContaining({
          result: expect.stringContaining(change === "policy" ? "current policy requires approval" : "the agent Teller is unavailable"),
        })]));
      });

      it.each([123, "bad player!"])("validates a player from the saved plan (%s)", async (bad) => {
        const s = await service();
        const args = await planFor(s, { for: bad });
        expect((await s.operator("story", { ...args, player: undefined })).text).toMatch(/^error: player .*must be a character's first name/);
        expect(s.sent("chronicle")).toEqual([]);
      });

      it("holds a level-one Chronicle under a budget that covered its old estimate but not its possible payout", async () => {
        const s = await service(undefined, { budgetCharacterDay: 100, xpMultiplier: 20 });
        s.levels.kira = 1;
        // Tier 1 at relic level 1 pays 72 before the completion cap. With a 5x weight,
        // the creator discount and a 20x configured XP multiplier, a later completion can pay 3,600.
        const args = { action: "create", player: "kira", title: "The letter", text: "Read it.", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }] };
        expect((await s.agent("chronicle", args)).text).toMatch(/^waiting for approval \d+[^]*of 100 credits today/);
        expect(s.sent("chronicle")).toEqual([]);
      });

      it("serializes simultaneous reservations, then rereads the payer's budget on login", async () => {
        const dayBudget = BOOSTED_HUNT_VALUE + 800;
        const s = await service(undefined, { budgetCharacterDay: dayBudget, xpMultiplier: 20 });
        s.online.splice(0);
        const make = async (plan: string) => {
          const now = new Date(tick).toISOString();
          const step = { kind: "message", title: "The call", text: "Listen.", message: "Come to the well." };
          await s.store.saveContent({ id: plan, kind: "story", title: plan, summary: "A call.", text: "Listen.", author: "human",
            data: JSON.stringify({ quests: [{ title: "A letter", text: "Read.", steps: [step], rewards: [{ kind: "credits", count: 600 }] }] }) }, "operator", now);
          await s.store.setContentState(plan, "approved", "operator", now);
          return s.agent("story", { action: "start", plan, player: "kira" });
        };
        const outs = await Promise.all([make("a-first-letter"), make("a-second-letter")]);
        expect(outs.filter((out) => out.text.includes("next log in"))).toHaveLength(1);
        expect(outs.filter((out) => out.text.includes("waiting for approval"))).toHaveLength(1);
        expect(await s.store.budgetGiftSum({ player: "kira" }, undefined, new Date(tick).toISOString())).toBe(BOOSTED_HUNT_VALUE + 600);
        // A separate payout happened while the character was away. The login must account for it,
        // and leave the journal unchanged until somebody approves the new total.
        await s.store.addGift({ ts: new Date(tick).toISOString(), role: "service", client: "", player: "kira", kind: "credits", amount: 300, value: 300, source: "tool", state: "given", text: "A separate payout" });
        s.online.push("kira");
        const login = { ts: new Date(tick).toISOString(), type: "login", player: "kira", oid: "2", scene: "tatooine" };
        await s.server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
        expect(s.sent("chronicle")).toEqual([]);
        expect(await s.store.queuedStoryStarts("kira")).toEqual([]);
        expect((await s.store.approvals({ states: ["waiting"] })).filter((a) => a.tool === "story")).toHaveLength(2);
      });

      it.each(["malformed", "blank XP", "follow-on", "exclusive value"])("holds a ground quest whose old reader undercounts %s", async (kind) => {
        const files = fakeQuestFiles();
        const tasks = `${QUEST_TASK_DIR}/priced_quest.tab`;
        const list = `${QUEST_LIST_DIR}/priced_quest.tab`;
        files.set(tasks, "ATTACH_SCRIPT\tTASK_NAME\ns\ts\nquest.task.ground.nothing\tbegin\n");
        files.set(list, "LEVEL\tTIER\ni\ti\n12\t0\n");
        if (kind === "malformed") files.set(tasks, "BANK_CREDITS\tEXPERIENCE_AMOUNT\ni\ti\n2000\t0\n");
        if (kind === "blank XP") {
          files.set(list, "LEVEL\tTIER\tQUEST_REWARD_EXPERIENCE_TYPE\ni\ti\ts\n12\t2\tquest_combat\n");
          files.set(QUEST_XP_TABLE, "LEVEL\tTIER_2_EXPERIENCE\ns\ti\n12\t\n");
        }
        if (kind === "follow-on") {
          files.set(tasks, "ATTACH_SCRIPT\tGRANT_QUEST_ON_COMPLETE\ns\ts\nquest.task.ground.nothing\tquest/next_pays\n");
          files.set(`${QUEST_TASK_DIR}/next_pays.tab`, "ATTACH_SCRIPT\tBANK_CREDITS\ns\ti\nquest.task.ground.reward\t2000\n");
        }
        if (kind === "exclusive value") files.set(list, "LEVEL\tTIER\tQUEST_REWARD_EXCLUSIVE_LOOT_NAME\tQUEST_REWARD_EXCLUSIVE_LOOT_COUNT\tQUEST_REWARD_EXCLUSIVE_LOOT_NAME_2\tQUEST_REWARD_EXCLUSIVE_LOOT_COUNT_2\ni\ti\ts\ti\ts\ti\n12\t0\titem_event_halloween_coin\t2\titem_reward_medal_01\t1\n");
        const s = await service(undefined, { budgetCharacterDay: kind === "exclusive value" ? 500 : 1000, questFiles: files });
        const out = await s.agent("quest", { player: "kira", action: "grant", name: "priced_quest" });
        expect(out.text).toMatch(/^waiting for approval \d+/);
        expect(out.text).toContain(kind === "exclusive value" ? "1,000 of 500 credits today" : "pays what this server cannot read");
        expect(s.sent("quest")).toEqual([]);
      });
    });

    describe("the story tools after the review of #548 (#543)", () => {
      const nobody = { ruleset: "custom", rules: { ...CUSTOM_BASE, forSelf: "nobody", forOthers: "nobody", forWorld: "nobody" } };
      const call = { kind: "message", title: "A voice", text: "Listen.", message: "Come to the well." };
      const scene = (fights: boolean) => ({ kind: "scene", title: "At the pass", text: "Meet them.", planet: "tatooine", x: 60, z: -5100, place: "The pass", cast: [{ id: "raiders", creature: "criminal", count: 2, fights, enters: "start" }], beats: [{ actor: "raiders", say: "Halt." }] });
      const approved = async (store: Awaited<ReturnType<typeof service>>["store"], id: string, steps: unknown[], quest: Record<string, unknown> = {}) => {
        const data = { level: 12, quests: [{ title: "The letter", text: "Find the letter.", steps, rewards: [{ kind: "credits", count: 300 }], ...quest }] };
        await store.saveContent({ id, kind: "story", title: "The letter", summary: "x", text: "x", data: JSON.stringify(data), author: "human" }, "operator", new Date(tick).toISOString());
        await store.setContentState(id, "approved", "operator", new Date(tick).toISOString());
        return id;
      };
      /** A story started by the operator, a person, for a character: its story id. */
      const started = async (s: Awaited<ReturnType<typeof service>>, plan: string, player: string) => /as story (\S+):/.exec((await s.operator("story", { action: "start", plan, player })).text)?.[1] ?? "";
      const event = (raw: Record<string, unknown>) => ({ ts: new Date(tick).toISOString(), ...raw, raw: JSON.stringify(raw) }) as AgentEvent;

      it("S1: an unbound Game master key stops no player's running story by itself, and the Developer key held to test characters is held to the story's own character", async () => {
        const s = await service(undefined, nobody);
        const run = await started(s, await approved(s.store, "the-letter-0101", [call]), "kira");
        const parked = await s.agent("story", { action: "close", story: run, text: "Enough." }, "gamemaster");
        expect(parked.text).toMatch(new RegExp(`^waiting for approval \\d+[^]*story action=close acts on kira \\(story ${run}\\), and it came from outside a turn`));
        expect((await s.server.gm.storyRun(run))?.state).toBe("running");
        // an actor no scene of this server placed, from outside a turn: a person decides too
        expect((await s.agent("actor", { actor: "501", do: "say", text: "x" }, "gamemaster")).text).toMatch(/^waiting for approval \d+[^]*actor do=say: actor 501 was not placed by a scene of this server/);
        expect(s.sent("actor")).toEqual([]);
        // a person approves it: then it is closed
        expect(await s.approvals.approve(s.id(parked.text), "operator")).toMatchObject({ state: "done" });
        expect((await s.server.gm.storyRun(run))?.state).toBe("abandoned");
        // the Developer key under "test characters only": the character held is the story's, whatever player the call names
        const dev = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, code: "test" }, testCharacters: ["Testa"], approvalPolicy: { developer: "none" } });
        const kiras = await started(dev, await approved(dev.store, "the-letter-0102", [call]), "kira");
        for (const action of ["close", "restage"]) expect((await dev.agent("story", { action, story: kiras, player: "testa", text: "Enough." })).text).toContain("lets a Developer key change test characters only: kira is not on the test list");
        expect((await dev.server.gm.storyRun(kiras))?.state).toBe("running");
      });

      it("S2: a story whose scene fights is held as a hunt that spawns: at its start, and at a restage of that scene", async () => {
        const s = await service(undefined, nobody);
        const fights = await approved(s.store, "the-pass-0103", [call, scene(true)]);
        expect((await s.agent("story", { action: "start", plan: fights, player: "kira" }, "gamemaster", "kira")).text).toMatch(/^error: story action=start for kira is a request for themselves, because the story spawns creatures anyone can fight/);
        // an ambush that does not fight after is still creatures that attack
        const ambush = await approved(s.store, "the-pass-0104", [{ ...scene(false), cast: [{ id: "raiders", creature: "criminal", count: 2, fights: false, enters: "ambush" }], beats: [{ ambush: "raiders" }] }]);
        expect((await s.agent("story", { action: "start", plan: ambush, player: "kira" }, "gamemaster", "kira")).text).toMatch(/because the story spawns creatures anyone can fight/);
        // a scene that only talks is the story's own work
        const talks = await approved(s.store, "the-pass-0105", [call, scene(false)]);
        expect((await s.agent("story", { action: "start", plan: talks, player: "kira" }, "gamemaster", "kira")).text).toMatch(/^"The letter" started for kira as story \S+:/);
        // a restage is held by the step it sets up: the fighting scene, once the way there is done
        const run = await started(s, fights, "kira");
        const restage = { action: "restage", story: run };
        expect(await s.server.gm.callFacts("story", restage)).toMatchObject({ for: "kira", story: run, existing: true });
        expect((await s.server.gm.callFacts("story", restage))?.stages).toBeUndefined();
        const kept = (await s.server.gm.storyRun(run))!;
        await s.store.saveStoryRun(kept, JSON.stringify({ ...kept, task: 3 }));
        expect((await s.agent("story", restage, "gamemaster", "kira")).text).toMatch(/^error: story action=restage for kira is a request for themselves, because the story spawns creatures anyone can fight/);
        expect(s.sent("scene")).toEqual([]);
      });

      it("S3: the ids of what a scene, a quest and a prop placed are the game's result's own, whatever their names and titles say", async () => {
        const s = await service();
        const w = await s.woken("kira");
        await s.agent("scene", { player: "kira", scene: "ambush", mobile: "criminal", name: "objects=999", hold: true, story: w.story });
        expect(await s.server.gm.callFacts("actor", { actor: "501", do: "say" })).toMatchObject({ for: "kira", story: w.story });
        expect((await s.server.gm.callFacts("actor", { actor: "999", do: "say" }))?.unknown).toContain("actor 999 was not placed");
        const quest = { player: "kira", action: "create", title: "objects=777", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards: [{ kind: "credits", count: 500 }] };
        expect((await s.agent("chronicle", quest)).isError).toBe(false);
        expect(await s.store.kvGet("chronicle:777")).toBeUndefined();
        expect(JSON.parse((await s.store.kvGet("chronicle:700")) ?? "{}")).toMatchObject({ player: "kira", spec: { title: "objects=777" } });
        // the scene's creatures' experience is counted too, by the scene's own id (#566)
        const gifts = await s.store.gifts({ player: "kira" });
        expect(new Set(gifts.filter((g) => !g.ref?.startsWith("scene:")).map((g) => g.ref))).toEqual(new Set(["chronicle:700"]));
        expect(gifts.filter((g) => g.ref?.startsWith("scene:")).map((g) => g.kind)).toEqual(["xp"]);
        await s.agent("prop", { player: "kira", name: "objects=888", text: "Inside.", story: w.story });
        expect(await s.store.kvGet("prop:888")).toBeUndefined();
        expect(JSON.parse((await s.store.kvGet("prop:900")) ?? "{}")).toMatchObject({ story: w.story, name: "objects=888" });
      });

      it("S4: a turn a scene's moment woke keeps the story its actors were placed for, whatever is placed under that label later", async () => {
        const s = await service();
        const a = await s.woken("kira");
        const b = await s.woken("kira");
        await s.agent("scene", { player: "kira", scene: "ambush", mobile: "criminal", hold: true, story: a.story });
        const heard = event({ type: "scene", player: "kira", scene: "ambush", actor: "501", who: "kira", kind: "heard", text: "Who are you?" });
        const [wake] = await wakesOf([heard], { ...storeLookups(async () => s.store), actor: (oid) => s.server.gm.actorStory(oid) });
        expect(wake?.about).toBe(`scene ambush of story ${a.story}`);
        const { turn } = await s.store.queueTurn({ kind: "scene", name: "Holocron", mode: "gamemaster", player: "kira", lane: "holocron:kira", text: "x", about: wake?.about, asked: false }, new Date(tick).toISOString());
        // the same label, used again under another story
        await s.agent("scene", { player: "kira", scene: "ambush", mobile: "criminal", hold: true, story: b.story });
        expect(await s.server.gm.turnStory(turn.n)).toBe(a.story);
      });

      it("S5: an agent's close or restage of a protected character's running story waits for a person", async () => {
        const s = await service();
        const run = await started(s, await approved(s.store, "the-letter-0106", [call]), "tobin");
        const advances = s.sent("chronicle").filter((c) => c.params.action === "advance").length;
        for (const action of ["restage", "close"]) expect((await s.agent("story", { action, story: run, text: "Enough." })).text).toMatch(/^waiting for approval \d+[^]*tobin is a protected character/);
        expect((await s.server.gm.storyRun(run))?.state).toBe("running");
        expect(s.sent("chronicle").filter((c) => c.params.action === "advance")).toHaveLength(advances);
        expect(s.sent("chronicle").filter((c) => c.params.action === "abandon")).toEqual([]);
      });

      it("S6: a story or a quest with only a reward to choose is a gift, and a restage of a plain message is held as an advance", async () => {
        const never = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, askedGifts: "never" } });
        const pick = [{ label: "Three hundred credits", kind: "credits", count: 300 }, { label: "Two hundred credits", kind: "credits", count: 200 }];
        const chooser = await approved(never.store, "the-choice-0107", [call], { rewards: [], choose: pick });
        expect((await never.agent("story", { action: "start", plan: chooser, player: "kira" }, "gamemaster", "kira")).text).toContain("gives nothing because it was asked");
        const quest = { player: "kira", action: "create", title: "A pick", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards: [], choose: pick };
        expect((await never.agent("chronicle", quest, "gamemaster", "kira")).text).toContain("gives nothing because it was asked");
        expect(never.sent("chronicle")).toEqual([]);
        // a running story on a plain message, which the game's older bridge completes at once when it is shown again
        const s = await service();
        const run = await started(s, await approved(s.store, "the-letter-0108", [call]), "kira");
        const advances = s.sent("chronicle").filter((c) => c.params.action === "advance").length;
        const { turn } = await s.store.queueTurn({ kind: "story", name: "Holocron", mode: "gamemaster", player: "kira", lane: "holocron:kira", text: "x", about: `story ${run}`, asked: false }, new Date(tick).toISOString());
        expect((await s.agent("story", { action: "restage", story: run }, "gamemaster", "kira", false, turn.n)).text).toMatch(/^error: story action=restage is a request a player makes for a character, and this turn was started by the game about kira/);
        const held = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, askedGifts: "never" } });
        const theirs = await started(held, await approved(held.store, "the-letter-0109", [call]), "kira");
        expect((await held.agent("story", { action: "restage", story: theirs }, "gamemaster", "kira")).text).toContain("gives nothing because it was asked");
        expect(s.sent("chronicle").filter((c) => c.params.action === "advance")).toHaveLength(advances);
      });

      it("S6: a restage of an open notice step is held as an advance: a restage asks the game for the fact again, and the game completes the step if it holds already (#556)", async () => {
        const notice = { kind: "notice", title: "Hear the herald", text: "Hear the herald out in Theed.", notice: "task", quest: "quest/naboo_theed_herald", task: 2 };
        const held = await service(undefined, { ruleset: "custom", rules: { ...CUSTOM_BASE, askedGifts: "never" }, bridge10: true, bridge9: true });
        await held.server.lease.round();
        const run = await started(held, await approved(held.store, "the-herald-0111", [notice, call]), "kira");
        expect(run).not.toBe("");
        const adds = held.sent("interest").filter((c) => c.params.action === "add").length;
        expect((await held.agent("story", { action: "restage", story: run }, "gamemaster", "kira")).text).toContain("gives nothing because it was asked");
        const { turn } = await held.store.queueTurn({ kind: "story", name: "Holocron", mode: "gamemaster", player: "kira", lane: "holocron:kira", text: "x", about: `story ${run}`, asked: false }, new Date(tick).toISOString());
        expect((await held.agent("story", { action: "restage", story: run }, "gamemaster", "kira", false, turn.n)).text).toMatch(/^error: story action=restage is a request a player makes for a character, and this turn was started by the game about kira/);
        expect(held.sent("interest").filter((c) => c.params.action === "add")).toHaveLength(adds);
        expect(held.sent("chronicle").filter((c) => c.params.action === "advance")).toEqual([]);
      });

      it("S9: a story closed while the game cannot take its quest out says so, takes it out at the next login, and pays nothing more for it", async () => {
        const s = await service();
        const run = await started(s, await approved(s.store, "the-letter-0110", [call]), "kira");
        expect((await s.store.gifts({ player: "kira", states: ["promised"] })).length).toBeGreaterThan(0);
        s.world.abandonFails = true;
        const closed = await s.agent("story", { action: "close", story: run, text: "Enough." });
        expect(closed.text).toContain("its quest could NOT be taken out of the journal now");
        expect(closed.text).not.toContain("its quest was taken out of the journal");
        expect((await s.server.gm.storyRun(run))?.state).toBe("abandoned");
        expect(await s.store.gifts({ player: "kira", states: ["promised"] })).toMatchObject([{ kind: "xp", amount: HUNT_QUEST_XP }]);
        // The game's XP is still counted if it completed. The service's authored rewards stay dropped.
        await s.server.gm.gameEvents([event({ type: "chronicle", player: "kira", oid: "700", kind: "complete", title: "The letter", tasks: 1 })]);
        expect(s.sent("grant")).toEqual([]);
        expect(await s.store.gifts({ player: "kira", states: ["given"] })).toMatchObject([{ kind: "xp", amount: HUNT_QUEST_XP }]);
        // at the next login it is taken out, and kept until the game says it is
        await s.server.gm.gameEvents([event({ type: "login", player: "kira" })]);
        expect(JSON.parse((await s.store.kvGet("rhleft:kira")) ?? "[]")).toEqual(["700"]);
        s.world.abandonFails = false;
        await s.server.gm.gameEvents([event({ type: "login", player: "kira" })]);
        expect(JSON.parse((await s.store.kvGet("rhleft:kira")) ?? "[]")).toEqual([]);
        expect(s.sent("chronicle").filter((c) => c.params.action === "abandon")).toHaveLength(3);
      });

      it("S10: whom an actor was placed for holds in this run of the game for its scene's minutes, and goes with the actor", async () => {
        const s = await service();
        const w = await s.woken("kira");
        const place = () => s.agent("scene", { player: "kira", scene: "ambush", mobile: "criminal", hold: true, minutes: 5, story: w.story });
        const facts = () => s.server.gm.callFacts("actor", { actor: "501", do: "say" });
        await place();
        expect(await facts()).toMatchObject({ for: "kira", story: w.story });
        // defeated: its row goes with it
        await s.server.gm.gameEvents([event({ type: "scene", player: "kira", scene: "ambush", actor: "501", who: "kira", kind: "defeated" })]);
        expect(await s.store.kvGet("actor:501")).toBeUndefined();
        // the game restarted: the id given again is nobody's
        await place();
        const was = s.cluster.startedAt;
        s.cluster.startedAt = "2026-12-16T13:00:00.000000000Z";
        try {
          expect((await facts())?.unknown).toContain("actor 501 was not placed");
          expect(await s.store.kvGet("actor:501")).toBeUndefined();
        } finally {
          s.cluster.startedAt = was;
        }
        // its scene's minutes are over
        await place();
        expect(await facts()).toMatchObject({ for: "kira" });
        tick += 6 * 60_000;
        expect((await facts())?.unknown).toContain("actor 501 was not placed");
      });
    });

    it("a ticket's approved plan still gives its one quest item under Official", () => {
      const ctx = { testCharacters: () => [], rules: () => rulesetFrom({}), questItem: async () => true };
      const support = roleNamed("support")!;
      return Promise.all([
        expect(refusal(support, "grant", { player: "kira", kind: "static_item", name: "item_quest_datapad" }, ctx, undefined, true)).resolves.toBeUndefined(),
        expect(refusal(support, "grant", { player: "kira", kind: "static_item", name: "item_quest_datapad" }, ctx, undefined, false)).resolves.toBeTypeOf("string"),
      ]);
    });

    it("the Developer key under Official: test characters only, and what names nobody waits for a person", async () => {
      const s = await service(undefined, { ruleset: "official", testCharacters: ["Testa"], approvalPolicy: { developer: "none" } });
      const other = await s.agent("grant", { player: "kira", kind: "credits", count: 100 });
      expect(other.isError).toBe(true);
      expect(other.text).toContain("this server's ruleset (Official) lets a Developer key change test characters only: kira is not on the test list (testa)");
      expect((await s.agent("grant", { player: "testa", kind: "credits", count: 100 })).text).toContain("accepted: credits x100 to testa");
      // its "nothing waits" is read as "risky actions wait": a gift over the cap waits, also for a test character
      expect((await s.agent("grant", { player: "testa", kind: "credits", count: 5_000_000 })).text).toMatch(/^waiting for approval/);
      // the stop switch names nobody: it waits for a person, and runs once approved
      const stop = await s.agent("stop", {});
      expect(stop.text).toContain("Why: this server's ruleset (Official) lets a Developer key change test characters only, and stop names no character");
      expect(await s.approvals.approve(s.id(stop.text), "operator")).toMatchObject({ state: "done" });
      // reads are reads
      expect((await s.agent("inspect", { player: "kira" })).text).not.toContain("ruleset");
      // under Custom as before, the key is as it was
      const before = await service(undefined, { approvalPolicy: { developer: "none" } });
      expect((await before.agent("grant", { player: "kira", kind: "credits", count: 100 })).text).toContain("accepted: credits x100 to kira");
    });
  });

  it("a call parked before its tool was switched off for the agent (#427) is refused when a person approves it, and nothing reaches the game", async () => {
    const { agent, approvals, store, calls, id } = await service();
    const tent = { action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "naboo", x: 1, z: 2 };
    const parked = id((await agent("world", tent, "gamemaster")).text);
    expect(parked).toBeGreaterThan(0);
    await store.setSetting("agent.tools.off.gamemaster", JSON.stringify(["world"]), "operator", new Date(NOW).toISOString());
    const decided = await approvals.approve(parked, "operator");
    expect(decided.state).toBe("failed");
    expect(decided.result).toContain("the tool world is switched off for this agent on this server (Rules). Nothing was done, and it is not kept for approval");
    expect(calls).toEqual([]);
    // and a new call is not parked: it is refused
    expect((await agent("world", tent, "gamemaster")).text).toMatch(/^error: the tool world is switched off/);
    expect(await store.approvals({ states: ["waiting"] })).toEqual([]);
    // the Developer key's own world is not the Game Master's
    expect((await agent("world", tent)).text).toMatch(/^waiting for approval \d+/);
  });

  it("parks every other risky action too, each with its reason", async () => {
    const { agent, operator, server, calls, store } = await service();
    const arc = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Raids", summary: "Raiders press the farms.", text: "x", data: { phases: [{ title: "The raids", text: "Raiders come." }] } }))?.[1] ?? "";
    await store.setContentState(arc, "approved", "operator", new Date(NOW).toISOString());
    const why = async (name: string, args: Record<string, unknown>, role?: string) => /Why: (.*)\./.exec((await agent(name, args, role)).text)?.[1];
    expect(await why("grant", { player: "tobin", kind: "frog" })).toBe("tobin is a protected character, and this is a grant to tobin");
    expect(await why("player", { player: "Tobin", action: "kill" })).toContain("protected character");
    expect(await why("broadcast", { scope: "planet", player: "kira", text: "hello" })).toBe("a planet broadcast reaches every player there");
    expect(await why("arc", { action: "start", arc })).toBe('starting the arc "The Raids" changes the story for the whole server (its first phase is "The raids")');
    expect(await why("world", { action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "naboo", x: 1, z: 2 })).toContain("a world change is seen by every player there and stays until it is removed");
    expect(await why("stop", {})).toBe("the stop switch suspends every arc and ends every live scene for every player");
    expect(await why("restart", { action: "restart" })).toBe("restart stops the whole galaxy and disconnects everyone who is online");
    expect(await why("eval", { mode: "destructive", code: 'return "";' })).toContain("a destructive eval runs code in the game server that deletes objects");
    expect(await why("chronicle", { player: "kira", action: "create", title: "Rich", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards: [{ kind: "credits", count: 5_000_000 }] }, "gamemaster")).toBe("reward 1 pays 5000000 credits, which is above the cap of 10000");
    expect(calls).toEqual([]);
    expect((await store.approvals({ states: ["waiting"] })).map((a) => a.role)).toEqual(["gamemaster", "developer", "developer", "developer", "developer", "developer", "developer", "developer", "developer"]);
    // a role reads its own approvals and no other's
    const directors = (await store.approvals({ role: "gamemaster" }))[0]?.id ?? 0;
    expect((await agent("approval", { action: "read", id: directors })).text).toBe(`error: no approval ${directors} of yours (action=list)`);
    expect((await agent("approval", { action: "read", id: directors }, "gamemaster")).text).toContain(`approval ${directors}: waiting.`);
    expect((await agent("approval", { action: "list" }, "gamemaster")).text).toMatch(/^1 waiting for a person:/);
    // what was refused before is still refused, and is not something to approve
    expect((await agent("arc", { action: "start", arc: "no-such-arc" })).text).toMatch(/^error: /);
    expect((await agent("grant", { player: "kira", kind: "credits", count: 5_000_000_000 })).text).toMatch(/^error: /);
    // a person does the same things at once
    expect((await operator("arc", { action: "start", arc })).text).toContain("started: phase 1 of 1");
  });

  it("autonomous: the game master places inside a running phase unasked, up to its count; what is held still waits; a pause and the count survive a restart", async () => {
    const storyFile = join(mkdtempSync(join(tmpdir(), "autonomy-")), "stories.db");
    const iso = () => new Date(tick).toISOString();
    const first = await service(storyFile);
    const raiders = { kind: "npc", mobile: "tusken_raider", name: "a sand raider", count: 2, planet: "tatooine", x: 60, z: -5100 };
    const arc = /draft (\S+) saved/.exec(await first.server.gm.draft({ kind: "arc", title: "The Raids", summary: "Raiders press the farms.", text: "x", data: { phases: [{ title: "The raids", text: "Raiders come.", world: [raiders] }] } }))?.[1] ?? "";
    await first.store.setContentState(arc, "approved", "operator", iso());
    // a saved "nothing waits" is read as autonomous for the game master, which has a list; choosing it is refused
    await expect(saveMode(first.settings, "gamemaster", { policy: "none" }, "operator", iso())).rejects.toThrow(/the gamemaster mode cannot ask nobody/);
    expect(policyFrom({ approvalPolicy: { gamemaster: "none" } }, "gamemaster")).toEqual({ policy: "autonomous", from: "file", said: "none" });
    await saveMode(first.settings, "gamemaster", { policy: "autonomous" }, "operator", iso());
    const place = (x: number, more: Record<string, unknown> = {}) => first.agent("world", { action: "place", ...raiders, x, ...more }, "gamemaster");

    // no arc runs: a change by hand is held
    expect((await place(61)).text).toMatch(/^waiting for approval \d+/);
    expect((await first.operator("arc", { action: "start", arc })).text).toContain("started: phase 1 of 1");
    // inside the running phase, on its planet and of its kind: it runs, and is recorded as ran without asking
    const ran = await place(62);
    expect(ran.text).toMatch(/^world change w-[a-z0-9]{8}: 2 x tusken_raider/);
    const [unasked] = await first.store.approvals({ unasked: true });
    expect(unasked).toMatchObject({ role: "gamemaster", tool: "world", state: "done", how: "autonomy", decidedBy: "the gamemaster mode's autonomy" });
    expect(unasked?.reason).toContain('(inside phase 1 "The raids" of the running arc "The Raids", which places characters on tatooine)');
    expect((await first.log()).find((c) => c.tool === "world" && c.result.includes("w-"))?.result.startsWith("[ran without asking, by the gamemaster mode's autonomy] ")).toBe(true);
    // another planet, another kind, a push on the war: held, whatever the policy
    expect((await place(63, { planet: "naboo" })).text).toMatch(/^waiting for approval/);
    expect((await first.agent("world", { action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 64, z: -5104 }, "gamemaster")).text).toMatch(/^waiting for approval/);
    expect((await first.agent("world", { action: "place", kind: "gcw", region: "gcw_region_tatooine_10", side: "imperial", points: 100 }, "gamemaster")).text).toMatch(/^waiting for approval/);
    // the economy and a protected character: held
    const quest = (player: string, rewards: unknown[] = []) => ({ player, action: "create", title: "Call", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards });
    expect((await first.agent("chronicle", quest("kira", [{ kind: "credits", count: 5_000_000 }]), "gamemaster")).text).toContain("Why: reward 1 pays 5000000 credits, which is above the cap of 10000.");
    expect((await first.agent("chronicle", quest("tobin"), "gamemaster")).text).toContain("Why: tobin is a protected character");
    expect(await first.store.approvals({ unasked: true })).toHaveLength(1);
    const gm = async (s: typeof first) => (await modesView(s.settings, {}, [], [], tick)).find((m) => m.name === "gamemaster");
    expect((await gm(first))?.autonomy).toMatchObject({ counts: [{ perDay: 3, used: 1 }] });
    expect((await gm(first))?.policies).toEqual(["autonomous", "risky", "all"]);

    // Pause: the next one waits, and says why
    await saveMode(first.settings, "gamemaster", { paused: true, why: "looking at last night" }, "operator", iso());
    expect((await place(65)).text).toContain("it waits because the gamemaster mode's autonomy is paused (by operator");
    // the service starts again on the same store: still paused
    const second = await service(storyFile);
    expect((await second.agent("world", { action: "place", ...raiders, x: 66 }, "gamemaster")).text).toMatch(/^waiting for approval/);
    expect((await gm(second))?.autonomy?.paused).toMatchObject({ by: "operator", why: "looking at last night" });
    await saveMode(second.settings, "gamemaster", { paused: false }, "operator", iso());
    expect((await second.agent("world", { action: "place", ...raiders, x: 67 }, "gamemaster")).text).toMatch(/^world change/);
    expect((await second.agent("world", { action: "place", ...raiders, x: 68 }, "gamemaster")).text).toMatch(/^world change/);
    // the count is reached: more wait until the next UTC day, after another restart too
    const third = await service(storyFile);
    expect((await third.agent("world", { action: "place", ...raiders, x: 69 }, "gamemaster")).text).toContain("it waits because the gamemaster mode has used 3 of its 3 world changes placed by hand for today");
    expect((await gm(third))?.autonomy?.counts[0]?.used).toBe(3);
    // Stop everything pauses it again
    expect((await third.operator("stop", {})).text).toContain("paused what the support mode and the gamemaster mode may do alone");
    expect((await gm(third))?.autonomy?.paused?.why).toBe("Stop everything: the stop switch");
    // the other modes: the author is not offered autonomous; support is (#144, slice 6), but only when a person chooses it: a saved none is read as risky
    await expect(saveMode(third.settings, "author", { policy: "autonomous" }, "operator", iso())).rejects.toThrow(/the author mode has no list/);
    await expect(saveMode(third.settings, "author", { paused: true }, "operator", iso())).rejects.toThrow(/has no autonomy to pause/);
    expect(policyFrom({ approvalPolicy: { default: "none" } }, "support")).toMatchObject({ policy: "risky", said: "none" });
    expect(policyFrom({ approvalPolicy: { default: "none" } }, "qa").policy).toBe("none");
    expect(policyFrom({ approvalPolicy: { support: "autonomous" } }, "support").policy).toBe("autonomous");
    expect(policyFrom({ approvalPolicy: { default: "none" } }, "gamemaster").policy).toBe("autonomous");
  });

  it("a role's policy: `all` parks every call that changes something, `none` parks nothing", async () => {
    const strict = await service(undefined, { approvalPolicy: { gamemaster: "all", developer: "risky" } });
    expect((await strict.agent("story", { action: "list" }, "gamemaster")).text).not.toContain("waiting for approval");
    const quest = { player: "kira", action: "create", title: "Small", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }] };
    const parked = await strict.agent("chronicle", quest, "gamemaster");
    expect(parked.text).toContain("Why: it changes something, and a person approves every change this role makes.");
    expect(strict.calls).toEqual([]);
    // the main token keeps its own policy: its small grant is not parked
    expect((await strict.agent("grant", { player: "kira", kind: "credits", count: 5 })).text).toContain("accepted");
    expect((await strict.approvals.approve(strict.id(parked.text), "operator")).state).toBe("done");
    expect(strict.sent("chronicle").length).toBeGreaterThan(0);

    const loose = await service(undefined, { approvalPolicy: "none", approvalHours: { default: 2 } });
    expect((await loose.agent("grant", { player: "kira", kind: "credits", count: 5_000_000 })).text).toContain("accepted: credits x5000000 to kira");
    expect(await loose.store.approvals({})).toEqual([]);
    expect(resolveSettings({ approvalPolicy: "sometimes", approvalHours: -1 })).toEqual(expect.objectContaining({ approvalPolicy: {}, approvalHours: { default: 24 } }));
    expect(resolveSettings({ approvalPolicy: { default: "all", stage: "none", "Bad Role": "none", gm: "never" }, approvalHours: { director: 2 } })).toMatchObject({ approvalPolicy: { default: "all", stage: "none" }, approvalHours: { default: 24, director: 2 } });
    expect(changesSomething("lots", { player: "kira" })).toBe(false);
    expect(changesSomething("lots", { player: "kira", delta: 1 })).toBe(true);
    expect(changesSomething("world", {})).toBe(false);
    expect(changesSomething("news", {})).toBe(false);
    expect(changesSomething("news", { action: "read", planet: "naboo" })).toBe(false);
    expect(changesSomething("news", { action: "add", text: "x" })).toBe(true);
    expect(changesSomething("quest", { action: "complete" })).toBe(true);
    expect(changesSomething("some_new_tool", {})).toBe(true);
  });
  describe("modes: a role is its tools, its limits, its policy and who it may act on", () => {
    const iso = () => new Date(tick).toISOString();
    const quest = (title: string) => ({ player: "kira", action: "create", title, text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }] });

    it("the main token is the developer: every tool, nobody asked, recorded under that name", async () => {
      const { agent, options, store, sent, log } = await service(undefined, { approvalPolicy: {} });
      expect(options.role).toBe("developer");
      expect(roleOptions(options, roleNamed("developer")!).tools).toBe(options.tools);
      expect((await agent("grant", { player: "kira", kind: "credits", count: 5_000_000 })).text).toContain("accepted: credits x5000000 to kira");
      expect((await agent("grant", { player: "tobin", kind: "frog" })).text).toContain("accepted");
      expect(sent("grant")).toHaveLength(2);
      expect(await store.approvals({})).toEqual([]);
      expect((await log()).map((c) => c.role)).toEqual(["developer", "developer"]);
      // what the main token asked for before it had this name is still its own, and still runs
      const old = await store.addApproval({ role: "gm", client: "openclaw", tool: "grant", args: '{"player":"kira","kind":"credits","count":7}', reason: "asked before the modes", expires: new Date(tick + 3_600_000).toISOString() }, iso());
      expect((await agent("approval", { action: "list" })).text).toMatch(/^1 waiting for a person:/);
      expect((await agent("approval", { action: "read", id: old.id })).text).toContain(`approval ${old.id}: waiting.`);
    });

    it("a working object is refused in every mode but the developer's, not parked; scenery still goes on (issue #267)", async () => {
      const { agent, sent, store, world, woken } = await service(undefined, { approvalPolicy: {} });
      const w = await woken("kira");
      const bank = "object/tangible/terminal/terminal_bank.iff";
      const tent = "object/static/structure/general/camp_tent_s01.iff";
      const at = { planet: "tatooine", x: 64, z: -5104 };
      const refusedFor = (template: string, what: string) => `error: ${template}: refused (use: it is ${what}: a working object, which would work for anyone who reaches it. Only scenery, containers and signs are placed outside the developer's mode)`;
      const draftRefusal = (template: string, what: string) => `error: ${template} is ${what}: a working object, which would work for anyone who reaches it, with no gift recorded and no budget counted. Only scenery, containers and signs are placed outside the developer's mode, and no approval changes that`;
      expect((await agent("world", { action: "place", kind: "object", template: bank, ...at }, "gamemaster")).text).toBe(refusedFor(bank, "a bank terminal (script terminal.bank)"));
      const mission = "object/tangible/terminal/terminal_mission.iff";
      expect((await agent("world", { action: "place", kind: "object", template: mission, ...at }, "gamemaster")).text).toBe(refusedFor(mission, "a mission terminal (script systems.missions.base.mission_terminal)"));
      const builder = "object/tangible/terminal/terminal_character_builder.iff";
      expect((await agent("prop", { player: "kira", name: "A terminal", text: "Use me.", template: builder }, "gamemaster")).text).toBe(refusedFor(builder, "the character builder terminal, which hands out items, skills and credits (script terminal.terminal_character_builder)"));
      // a script nobody here has read is not vouched for
      // (a prop in a turn the game started by kira's story, for that story: story work, #510/#543; outside a turn it is refused as a request)
      expect((await agent("prop", { player: "kira", name: "A crate", text: "Inside." }, "gamemaster")).text).toMatch(/^error: prop is a request a player makes for a character/);
      expect((await agent("prop", { player: "kira", name: "A statue", text: "It hums.", template: "object/tangible/made_up/humming_statue.iff", story: w.story }, "gamemaster", "kira", false, w.turn)).text).toContain("the script made_up.hum, which this service has not read and so cannot vouch for");
      // a building is not a prop at all
      expect((await agent("prop", { player: "kira", name: "A house", text: "x", template: "object/building/player/player_house_generic_small_style_01.iff", story: w.story }, "gamemaster", "kira", false, w.turn)).text).toContain("template: a server object template under object/static/ or object/tangible/");
      // a draft arc whose phase would place one, and a story whose thing to find is one, are refused before they are saved
      const arc = await agent("draft", { kind: "arc", title: "A bank in the desert", summary: "x", text: "x", data: { phases: [{ title: "One", text: "x", world: [{ kind: "object", template: bank, ...at }] }] } }, "author");
      expect(arc.text).toBe(draftRefusal(bank, "a bank terminal (script terminal.bank)"));
      const story = await agent("draft", { kind: "story", title: "The lost terminal", summary: "x", text: "x", data: JSON.stringify({ title: "x", steps: [{ kind: "find", title: "Find it", planet: "naboo", place: "x", x: 1, z: 2, thing: { name: "Terminal", text: "x", template: mission } }] }) }, "author");
      expect(story.text).toBe(draftRefusal(mission, "a mission terminal (script systems.missions.base.mission_terminal)"));
      // the game master gives to the one who asked, in a turn their tell started: never the blue frog, never a terminal
      expect((await agent("grant", { player: "kira", kind: "frog" }, "gamemaster", "kira")).text).toContain("error: the blue frog is the character builder terminal (object/tangible/terminal/terminal_character_builder.iff)");
      expect((await agent("grant", { player: "kira", kind: "template", name: bank }, "gamemaster", "kira")).text).toBe(`error: ${bank}: refused (use: it is a bank terminal (script terminal.bank), which works from an inventory too: only the developer's mode gives one)`);
      expect((await agent("grant", { player: "testa", kind: "frog" }, "qa")).text).toContain("error: the blue frog is the character builder terminal");
      expect([...sent("world"), ...sent("prop"), ...sent("grant")]).toEqual([]);
      expect(await store.approvals({})).toEqual([]);
      expect((await store.listContent({ kind: "arc" })).length + (await store.listContent({ kind: "story" })).length).toBe(0);
      // scenery goes on as before: the game master's world change by hand waits for a person
      expect((await agent("world", { action: "place", kind: "object", template: tent, ...at }, "gamemaster")).text).toMatch(/^waiting for approval/);
      // when the game's files cannot be read, nothing says the object does nothing: refused, and tried again later
      world.tablesDown = true;
      expect((await agent("world", { action: "place", kind: "object", template: "object/static/structure/general/camp_fire.iff", ...at }, "gamemaster")).text).toContain("could not be read from the game's files");
      world.tablesDown = false;
      // the developer's mode places what it is asked to
      expect((await agent("world", { action: "place", kind: "object", template: bank, ...at })).text).not.toContain("working object");
      // placed, then read back on its planet (#557)
      expect(sent("world").map((c) => c.params.action)).toEqual(["place", "read"]);
    });

    it("a template with scripts of its own is sent with scripts=keep only when the caller may keep them, and refused before it is sent otherwise (bridge 10's final scripts; issues #267, #566)", async () => {
      const { agent, sent, store, server, world, woken } = await service(undefined, { approvalPolicy: {}, detaching: true });
      const bank = "object/tangible/terminal/terminal_bank.iff";
      const builder = "object/tangible/terminal/terminal_character_builder.iff";
      const tent = "object/static/structure/general/camp_tent_s01.iff";
      const at = { planet: "tatooine", x: 64, z: -5104 };
      // the Now page's card is told that this game refuses a template with scripts of its own, and what a creature pays
      expect(await server.gm.bridgeView()).toMatchObject({ bridge: 10, scripted: "refuse", payout: { loot: "none", xp: "stock" }, handbackMode: false, handbackClean: true });
      expect(await server.gm.bridgeStatus()).toContain(", a template with scripts of its own refused, what it places pays no loot and the game's own experience unless a call says otherwise");
      // the developer's terminal keeps its scripts, now and when it is placed again after a restart
      expect((await agent("world", { action: "place", kind: "object", template: bank, ...at })).text).toContain("with its template's scripts kept (the developer's mode): it works as its template says");
      // scenery has none: sent without scripts
      expect((await agent("world", { action: "place", kind: "object", template: tent, ...at, x: 70 })).text).not.toContain("scripts kept");
      expect(sent("world").filter((c) => c.params.action === "place").map((c) => `${c.params.template} ${c.params.scripts ?? "-"}`)).toEqual([`${bank} keep`, `${tent} -`]);
      // when the game has lost both, they are placed again by what their templates say: the bank still keeps its scripts
      for (const c of await store.worldChanges()) for (const oid of JSON.parse(c.objects) as string[]) world.gone.add(oid);
      await server.gm.syncWorldNow();
      const again = sent("world").filter((c) => c.params.action === "place").slice(2);
      expect(new Set(again.map((c) => `${c.params.template} ${c.params.scripts ?? "-"}`))).toEqual(new Set([`${bank} keep`, `${tent} -`]));
      // a prop: the developer's character builder keeps its scripts; the default crate is a container, whose scripts are kept for anyone
      expect((await agent("prop", { player: "kira", name: "A terminal", text: "Use me.", template: builder })).text).not.toContain("error");
      expect((await agent("prop", { player: "kira", name: "A crate", text: "Inside." })).text).not.toContain("error");
      // the game master's crate too (in a turn the game started about kira, for her story: a prop is story work there, #510)
      const w = await woken("kira");
      expect((await agent("prop", { player: "kira", name: "A crate", text: "Inside.", story: w.story }, "gamemaster", "kira", false, w.turn)).text).not.toContain("error");
      expect(sent("prop").map((c) => `${c.params.name} ${c.params.scripts ?? "-"}`)).toEqual(["A terminal keep", "A crate keep", "A crate keep"]);
      // and the game master's working object is refused before anything is sent: the game never ran a template's scripts to refuse it
      expect((await agent("prop", { player: "kira", name: "A terminal", text: "x", template: bank, story: w.story }, "gamemaster", "kira", false, w.turn)).text).toMatch(/^error: .*bank terminal/);
      expect(sent("prop")).toHaveLength(3);
      expect(world.scriptsRan).toEqual([]);
    });

    it("support cannot give credits, skills, experience or any item that is not a quest item, even when a person approves", async () => {
      const { agent, approvals, store, calls, sent } = await service();
      const refused = await agent("grant", { player: "kira", kind: "credits", count: 100 }, "support");
      expect(refused.text).toBe("error: the support role uses grant with kind=static_item, template only; kind=credits is not this role's, and no approval changes that");
      for (const kind of ["skill", "xp", "buff", "frog"]) expect((await agent("grant", { player: "kira", kind, name: "combat_marksman_novice", count: 1 }, "support")).text).toMatch(/^error: the support role uses grant with kind=static_item, template only/);
      expect((await agent("grant", { player: "kira", kind: "static_item", name: "weapon_rifle_02_01" }, "support")).text).toBe("error: the support role gives quest items only: no ground quest's task puts weapon_rifle_02_01 into the inventory or asks the player to hand it in (a reward, or something found in the world, is not a quest item; catalog kind=quest_item shows a quest's items), and no approval changes that");
      expect((await agent("grant", { player: "kira", kind: "static_item", name: "item_quest_datapad", count: 5 }, "support")).text).toBe("error: the support role gives one quest item at a time: count must be 1");
      expect((await agent("player", { player: "kira", action: "kill" }, "support")).text).toMatch(/^error: the support role uses player with action=heal, revive, warp, unfreeze, waypoint, waypoint_remove, waypoints only; action=kill/);
      expect((await agent("chronicle", quest("New"), "support")).text).toMatch(/^error: the support role uses chronicle with action=status, advance only/);
      for (const tool of ["eval", "sql", "restart", "objvar", "spawn"]) expect((await agent(tool, {}, "support")).text).toBe(`error: unknown tool ${tool}`);
      // refused, not parked: nothing waits for a person, and nothing reached the game
      expect(await store.approvals({})).toEqual([]);
      expect(calls).toEqual([]);
      // and a call that did get in front of a person is refused again when it is run
      const forced = await store.addApproval({ role: "support", client: "openclaw", tool: "grant", args: '{"player":"kira","kind":"credits","count":100}', reason: "it changes something", expires: new Date(tick + 3_600_000).toISOString() }, iso());
      const done = await approvals.approve(forced.id, "operator");
      expect(done.state).toBe("failed");
      expect(done.result).toContain("kind=credits is not this role's");
      expect(sent("grant")).toEqual([]);
    });

    it("support changes nothing outside a ticket: a fix made directly is refused, not parked; reading and answering the player are free", async () => {
      const { agent, approvals, sent, store } = await service();
      // reading a player's state needs nobody
      expect((await agent("quest", { player: "kira", action: "status", name: "legacy_head_start" }, "support")).text).not.toContain("waiting for approval");
      expect((await agent("inspect", { player: "kira" }, "support")).isError).toBe(false);
      // the fix, made directly: refused, and nothing waits for a person
      const outside = /^error: the support role changes the game only through a ticket, and this call is not the next call of a ticket's approved plan: nothing was done, and it is not kept for approval\. Open a ticket \(ticket action=open\)/;
      expect((await agent("quest", { player: "kira", action: "complete", name: "legacy_head_start" }, "support")).text).toMatch(outside);
      expect((await agent("grant", { player: "kira", kind: "static_item", name: "item_quest_datapad" }, "support")).text).toMatch(outside);
      expect((await agent("player", { player: "kira", action: "warp", scene: "tatooine", x: 3500, z: -4800 }, "support")).text).toMatch(outside);
      expect((await agent("chronicle", { player: "kira", action: "advance", chronicle: "700", task: 1 }, "support")).text).toMatch(outside);
      expect(await store.approvals({})).toEqual([]);
      expect([...sent("quest").filter((c) => c.params.action === "complete"), ...sent("grant"), ...sent("act")]).toEqual([]);
      // telling the player is the role's own words: neither refused nor kept
      expect((await agent("tell", { to: "kira", text: "A person is being asked to restore your quest step." }, "support")).text).toContain("sent 1 tell(s) to kira");
      // a call of its that waited from before tickets is refused when a person approves it
      const old = await store.addApproval({ role: "support", client: "openclaw", tool: "quest", args: '{"player":"kira","action":"complete","name":"legacy_head_start"}', reason: "it changes something", expires: new Date(tick + 3_600_000).toISOString() }, iso());
      const done = await approvals.approve(old.id, "operator");
      expect(done.state).toBe("failed");
      expect(done.result).toContain("changes the game only through a ticket");
      expect(sent("quest").filter((c) => c.params.action === "complete")).toEqual([]);
    });

    it("qa changes a test character with nobody asked, and is refused for anyone else", async () => {
      const { agent, store, sent, settings, context } = await service(undefined, { testCharacters: ["Testa"] });
      // above the cap, and still not parked: the policy on a test character is none
      expect((await agent("grant", { player: "Testa", kind: "credits", count: 5_000_000 }, "qa")).text).toContain("accepted: credits x5000000 to testa");
      expect((await agent("player", { player: "testa", action: "kill" }, "qa")).text).toContain("accepted");
      const other = await agent("grant", { player: "kira", kind: "credits", count: 5 }, "qa");
      expect(other.text).toBe("error: the qa role changes test characters only: kira is not on the test list (testa). It is refused, not kept for approval; a person adds a test character on the Rules page");
      expect((await agent("tell", { to: "kira", text: "hello" }, "qa")).text).toContain("kira is not on the test list");
      expect((await agent("eval", { code: 'return "x";', undo: 'return "x";' }, "qa")).text).toMatch(/^error: the qa role changes test characters only, and this call names no character/);
      expect((await agent("eval", { player: "testa", mode: "destructive", code: 'return "x";' }, "qa")).text).toMatch(/^error: the qa role uses eval with mode=read, change only; mode=destructive/);
      expect((await agent("story", { action: "start", story: "x", player: "testa" }, "qa")).text).toMatch(/^error: the qa role uses story with action=read, list only/);
      // everything can be read, whoever it is
      expect((await agent("inspect", { player: "kira" }, "qa")).isError).toBe(false);
      expect((await agent("quest", { player: "kira", action: "list" }, "qa")).isError).toBe(false);
      expect((await agent("eval", { player: "kira", mode: "read", code: 'return "x";' }, "qa")).text).not.toContain("test characters only");
      expect(sent("grant").map((c) => c.params.player)).toEqual(["testa"]);
      expect(await store.approvals({})).toEqual([]);
      // the list is a setting a person changes: from the next call on, and never a protected character
      await saveMode(settings, "qa", { testCharacters: ["Kira"] }, "operator", iso());
      expect(await context.testCharacters()).toEqual(["Kira"]);
      expect((await agent("grant", { player: "kira", kind: "credits", count: 5 }, "qa")).text).toContain("accepted");
      expect((await agent("grant", { player: "testa", kind: "credits", count: 5 }, "qa")).text).toContain("testa is not on the test list (kira)");
      await expect(saveMode(settings, "qa", { testCharacters: ["Tobin"] }, "operator", iso())).rejects.toThrow("Tobin is a protected character and cannot be a test character");
      await expect(saveMode(settings, "qa", { testCharacters: ["two words"] }, "operator", iso())).rejects.toThrow(/is not a character's first name/);
      await expect(saveMode(settings, "support", { testCharacters: ["Kira"] }, "operator", iso())).rejects.toThrow(/belongs to the qa mode/);
      await saveMode(settings, "qa", { testCharacters: null }, "operator", iso());
      expect(await context.testCharacters()).toEqual(["Testa"]);
      // with no list at all, qa changes nobody
      const empty = await service();
      expect((await empty.agent("grant", { player: "testa", kind: "credits", count: 5 }, "qa")).text).toContain("testa is not on the test list (nobody yet)");
    });

    it("the game master tells stories, runs no code, and does a request only in a turn a player started (#510)", async () => {
      const { agent, calls } = await service();
      for (const tool of ["eval", "sql", "console", "restart", "backup", "objvar", "qatool"]) {
        expect((await agent(tool, { player: "kira" }, "gamemaster")).text).toBe(`error: unknown tool ${tool}`);
      }
      // a request (a gift, a heal, a move) is made for the player who asked in game, never from outside a turn, whatever its key
      for (const [tool, args] of [["grant", { player: "kira", kind: "credits", count: 5 }], ["player", { player: "kira", action: "heal" }], ["player", { player: "kira", action: "warp", planet: "naboo", x: 1, z: 2 }], ["spawn", { player: "kira", mobile: "kreetle", count: 1 }]] as const) {
        expect((await agent(tool, args, "gamemaster")).text, tool).toMatch(new RegExp(`^error: ${tool} is a request a player makes for a character, and the gamemaster role makes one only for the player who asked in game`));
      }
      // it kills, freezes and strips nobody, in a turn or not
      for (const action of ["kill", "revoke_skills", "freeze"]) expect((await agent("player", { player: "kira", action }, "gamemaster")).text).toMatch(/^error: the gamemaster role uses player with action=heal, revive, warp, clearbuffs, waypoint, waypoint_remove, waypoints only/);
      expect(calls).toEqual([]);
      // a quest for a player goes straight through; a story for a protected character waits
      expect((await agent("chronicle", quest("Small"), "gamemaster")).text).toContain("accepted");
      expect((await agent("chronicle", { ...quest("Guarded"), player: "tobin" }, "gamemaster")).text).toContain("Why: tobin is a protected character");
    });

    it("an old role name still means its new role: its approvals run, and its settings apply", async () => {
      const { agent, approvals, store, sent, settings } = await service(undefined, { approvalPolicy: { director: "all" }, approvalHours: { stage: 2 } });
      expect(["gm", "director", "stage", "storyteller", "companion"].map((n) => roleNamed(n)?.name)).toEqual(["developer", "gamemaster", "gamemaster", "narrator", "narrator"]);
      // a policy written for the director in the settings file is the game master's
      const parked = await agent("chronicle", quest("Kept"), "director");
      expect(parked.text).toContain("it changes something, and a person approves every change this role makes");
      const kept = (await store.approvals({ states: ["waiting"] }))[0];
      expect(kept?.role).toBe("gamemaster");
      // and the hours written for the stage role are the game master's: two, not the day every role gets
      expect(Math.round((Date.parse(kept?.expires ?? "") - tick) / 3_600_000)).toBe(2);
      // a call the director parked before the rename runs, as the game master
      const old = await store.addApproval({ role: "director", client: "openclaw", tool: "chronicle", args: JSON.stringify(quest("From before")), reason: "asked before the modes", expires: new Date(tick + 3_600_000).toISOString() }, iso());
      expect((await agent("approval", { action: "read", id: old.id }, "gamemaster")).text).toContain(`approval ${old.id}: waiting.`);
      expect((await approvals.approve(old.id, "operator")).state).toBe("done");
      expect(sent("chronicle").length).toBeGreaterThan(0);
      expect((await modesView(settings, { developer: {}, gamemaster: { as: "SWG_MCP_TOKEN_DIRECTOR" } }, [])).find((m) => m.name === "gamemaster")).toMatchObject({ policy: "all", policyFrom: "file", policyBuiltIn: "risky", token: true, tokenAs: "SWG_MCP_TOKEN_DIRECTOR", was: ["director", "stage"] });
    });

    it("a policy saved on the Agents page is used on the next call and survives a restart", async () => {
      const dir = mkdtempSync(join(tmpdir(), "modes-"));
      const storyFile = join(dir, "stories.db");
      const before = await service(storyFile);
      expect((await before.agent("chronicle", quest("One"), "gamemaster")).text).toContain("accepted");
      await saveMode(before.settings, "gamemaster", { policy: "all" }, "operator", iso());
      expect((await before.agent("chronicle", quest("Two"), "gamemaster")).text).toContain("it changes something, and a person approves every change this role makes");
      // it is in the database, not in the process
      const disk = await openStore({ file: storyFile });
      expect((await disk.settings())["mode.policy.gamemaster"]).toMatchObject({ value: "all", by: "operator" });
      await disk.close();
      // a new service on the same store
      const after = await service(storyFile);
      expect((await after.agent("chronicle", quest("Three"), "gamemaster")).text).toMatch(/^waiting for approval \d+/);
      const shown = await modesView(after.settings, { developer: {} }, after.options.tools.map((t) => t.name));
      expect(shown.map((m) => [m.name, m.policy, m.policyFrom, m.token])).toEqual([
        ["developer", "risky", "file", true],
        ["qa", "none", "built in", false],
        ["support", "all", "built in", false],
        ["gamemaster", "all", "saved", false],
        ["author", "risky", "built in", false],
        ["reviewer", "risky", "built in", false],
        // the narrator is on no page: a setting of a Game Master name (#326)
      ]);
      expect(shown.find((m) => m.name === "gamemaster")).toMatchObject({ policySavedBy: "operator", policyBuiltIn: "risky" });
      // the page is told which mode changes the game only through a ticket's plan
      expect(shown.filter((m) => m.throughTickets).map((m) => m.name)).toEqual(["support"]);
      expect(shown.find((m) => m.name === "developer")).toMatchObject({ everyTool: true, tools: after.options.tools.map((t) => t.name), tokenVariable: "SWG_MCP_TOKEN" });
      expect(shown.find((m) => m.name === "qa")?.testCharacters).toEqual({ names: [], from: "none" });
      // the developer's can be set too, and taking a saved one away brings the file's or the built-in one back
      await saveMode(after.settings, "developer", { policy: "none" }, "operator", iso());
      // (to tobin: kira's budget for the day must stay free for the chronicle below, whose completion the game pays too, #543)
      expect((await after.agent("grant", { player: "tobin", kind: "credits", count: 5_000_000 })).text).toContain("accepted");
      await saveMode(after.settings, "gamemaster", { policy: null }, "operator", iso());
      expect((await after.agent("chronicle", quest("Four"), "gamemaster")).text).toContain("accepted");
      await expect(saveMode(after.settings, "gamemaster", { policy: "sometimes" }, "operator", iso())).rejects.toThrow("policy must be one of none, autonomous, risky, all");
      // the author's mode never asks nobody, from the page or from the settings file
      await expect(saveMode(after.settings, "author", { policy: "none" }, "operator", iso())).rejects.toThrow(/the author mode cannot ask nobody/);
      expect(policyFrom({ approvalPolicy: { default: "none", author: "none" } }, "author").policy).toBe("risky");
      expect(policyFrom({ approvalPolicy: { author: "all" } }, "author").policy).toBe("all");
      await expect(saveMode(after.settings, "director", { policy: "all" }, "operator", iso())).rejects.toThrow("no mode director");
      await expect(saveMode(after.settings, "qa", {}, "operator", iso())).rejects.toThrow(/nothing to save/);
      // every mode is shown but the narrator, a setting of a Game Master name (#326)
      expect(MODES.filter((m) => !m.folded).map((m) => m.name)).toEqual(shown.map((m) => m.name));
    });
  });

  describe("budgets: what is given is counted over time", () => {
    const why = (text: string) => /Why: (.*)\.\n/.exec(text)?.[1];

    it("quest signals use the reward approval and are counted as quests on Given (#391)", async () => {
      const { agent, approvals, operator, store, id, sent } = await service(undefined, {
        budgetCharacterDay: 1000, ruleset: "custom", rules: { ...CUSTOM_BASE, byHand: "held" },
      });
      const args = { player: "kira", action: "signal", name: "legacy_head_start", signal_name: "ready" };
      const first = await operator("quest", args);
      expect(first.text).toMatch(/^waiting for approval \d+/);
      expect(first.text).toContain("held to the reward table for their level");
      expect(sent("quest")).toHaveLength(0);

      const approval = id(first.text);
      expect((await approvals.approve(approval, "operator")).state).toBe("done");
      expect(await store.gifts({ player: "kira", states: ["given"] })).toMatchObject([
        { kind: "quest", name: args.name, amount: 1, value: 1000, source: "tool", approval },
      ]);
      const second = await agent("quest", args);
      expect(second.text).toContain("this would bring kira to 2,000 of 1,000 credits today");
      expect(sent("quest")).toHaveLength(1);
    });

    it("repeated grants under the cap are stopped by the day's budget, and an approved one is recorded with its approval", async () => {
      const { agent, operator, approvals, levels, store, id, sent } = await service(undefined, { budgetCharacterDay: 20_000, budgetAgentDay: 30_000 });
      levels.kira = 90;
      levels.vess = 90;
      // each is under the cap for one call (10,000) and inside the table for level 90
      expect((await agent("grant", { player: "kira", kind: "credits", count: 9000 })).text).toContain("accepted: credits x9000 to kira");
      expect((await agent("grant", { player: "kira", kind: "credits", count: 9000 })).text).toContain("accepted");
      const third = await agent("grant", { player: "kira", kind: "credits", count: 9000 });
      expect(third.text).toMatch(/^waiting for approval \d+/);
      expect(why(third.text)).toBe("this would bring kira to 27,000 of 20,000 credits today (the budget for one character in a day)");
      // parked, not sent to the game
      expect(sent("grant")).toHaveLength(2);
      expect(await store.giftSum({ player: "kira" })).toBe(18_000);
      // objects count too, at 1,000 each
      expect(why((await agent("grant", { player: "kira", kind: "static_item", name: "item_x", count: 3 })).text)).toBe("this would bring kira to 21,000 of 20,000 credits today (the budget for one character in a day)");
      // another character has a day of their own, but the agent's day is one: 18,000 and 9,000 fit, the next does not
      expect((await agent("grant", { player: "vess", kind: "credits", count: 9000 })).text).toContain("accepted");
      expect(why((await agent("grant", { player: "vess", kind: "credits", count: 9000 })).text)).toBe("this would bring what developer (openclaw) gave today to 36,000 of 30,000 credits (the budget for one agent in a day)");
      expect(sent("grant")).toHaveLength(3);

      // the agent reads what was given and what is left
      const history = (await agent("history", { player: "kira" })).text;
      expect(history).toMatch(/GIVEN[^\n]*\n\S+ given: 9,000 credits, worth 9,000, from a grant by developer\n/);
      expect(history).toContain("BUDGET TODAY: 18,000 of 20,000 credits' worth given or promised; 2,000 left.");

      // a person approves the third: it runs, and the record names the approval
      const n = id(third.text);
      expect((await approvals.approve(n, "operator")).state).toBe("done");
      expect(sent("grant")).toHaveLength(4);
      expect((await store.gifts({ player: "kira" }))[0]).toMatchObject({ kind: "credits", amount: 9000, value: 9000, role: "developer", client: "openclaw", person: "operator", approval: n, source: "tool", state: "given" });
      expect((await agent("history", { player: "kira" })).text).toContain(`approval ${n}`);
      // a person's own action runs and is recorded, over the budget or not
      expect((await operator("grant", { player: "kira", kind: "credits", count: 500 })).text).toContain("accepted");
      expect((await store.gifts({ player: "kira" }))[0]).toMatchObject({ amount: 500, role: "operator", person: "operator", state: "given" });
      expect(await store.giftSum({ player: "kira" })).toBe(27_500);
      // the next day is a new day
      tick += 24 * 60 * 60 * 1000;
      expect((await agent("grant", { player: "kira", kind: "credits", count: 9000 })).text).toContain("accepted");
    });

    it("an agent with a token of its own has a day of its own, and the gift, the approval and the log name it", async () => {
      const { options, settings, agent, approvals, levels, store, id, log } = await service(undefined, { budgetCharacterDay: 1_000_000, budgetAgentDay: 15_000 });
      const iso = () => new Date(tick).toISOString();
      levels.kira = 90;
      levels.vess = 90;
      // two agents in one mode, whose clients call themselves the same: before, they were one line and one budget
      const quartermaster = await store.addAgent({ id: "a-00000001", name: "Quartermaster", role: "developer", tokenHash: "1".repeat(64) }, iso());
      const paymaster = await store.addAgent({ id: "a-00000002", name: "Paymaster", role: "developer", tokenHash: "2".repeat(64) }, iso());
      const as = (who: { id: string; name: string }, player: string) => runTool(options, "grant", { player, kind: "credits", count: 9000 }, { id: "1", client: "openclaw", agent: { id: who.id, name: who.name } });
      expect((await as(quartermaster, "kira")).text).toContain("accepted");
      expect((await as(paymaster, "vess")).text).toContain("accepted");
      const over = await as(quartermaster, "vess");
      expect(why(over.text)).toBe("this would bring what Quartermaster gave today to 18,000 of 15,000 credits (the budget for one agent in a day)");
      // the other agent still has its day
      expect(await store.giftSum({ agent: paymaster.id })).toBe(9000);
      // a token of the server's configuration names no agent: its day is the mode's and the client's, without what the agents gave
      expect((await agent("grant", { player: "kira", kind: "credits", count: 9000 })).text).toContain("accepted");
      expect(why((await agent("grant", { player: "vess", kind: "credits", count: 9000 })).text)).toBe("this would bring what developer (openclaw) gave today to 18,000 of 15,000 credits (the budget for one agent in a day)");
      expect(await store.giftSum({ role: "developer", client: "openclaw", agent: null })).toBe(9000);
      expect(await store.giftSum({ role: "developer", client: "openclaw" })).toBe(27_000);

      // what is kept names the agent: the gift, the approval, the call
      expect((await store.gifts({ agent: quartermaster.id })).map((g) => [g.agentName, g.player, g.value])).toEqual([["Quartermaster", "kira", 9000]]);
      expect(await store.getApproval(id(over.text))).toMatchObject({ agent: quartermaster.id, agentName: "Quartermaster", role: "developer", client: "openclaw" });
      expect((await log()).filter((c) => c.agent === paymaster.id).map((c) => [c.agentName, c.tool])).toEqual([["Paymaster", "grant"]]);
      // approved: it runs as that agent, and the gift is the agent's, released by the approval
      expect((await approvals.approve(id(over.text), "operator")).state).toBe("done");
      expect((await store.gifts({ agent: quartermaster.id }))[0]).toMatchObject({ player: "vess", agent: quartermaster.id, agentName: "Quartermaster", person: "operator", approval: id(over.text) });
      // by agent, they are three lines, not one
      const totals = givenTotals(await store.gifts({}), tick, 1);
      expect(totals.byAgent.map((a) => [a.agentName ?? `${a.role} (${a.client})`, a.value])).toEqual([
        ["Quartermaster", 18_000],
        ["developer (openclaw)", 9000],
        ["Paymaster", 9000],
      ]);
      // the Agents page counts the agents of a mode that can connect
      await store.revokeAgent(paymaster.id, iso());
      expect((await modesView(settings, { developer: {} }, [], await store.agents())).map((m) => [m.name, m.agents]).slice(0, 2)).toEqual([
        ["developer", 1],
        ["qa", 0],
      ]);
    });

    it("a reward above the table for the character's level is parked: a grant, and a quest at its creation", async () => {
      const { agent, approvals, levels, store, id, sent } = await service();
      levels.kira = 12;
      const grant = await agent("grant", { player: "kira", kind: "credits", count: 5000 });
      expect(why(grant.text)).toBe("this grant pays 5,000 credits to kira (level 12): the game's own quests pay at most 2,544 there");
      const quest = { player: "kira", action: "create", title: "Rich", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }] };
      const parked = await agent("chronicle", { ...quest, rewards: [{ kind: "credits", count: 2000 }, { kind: "xp", name: "quest_combat", count: 9000 }], then: { ...quest, title: "Richer", player: undefined, action: undefined, rewards: [{ kind: "credits", count: 3000 }] } });
      expect(why(parked.text)).toBe(
        'the quest "Rich" pays 9,000 experience to kira (level 12): the game\'s own quests pay at most 3,493 there; the quest "Richer" pays 3,000 credits to kira (level 12): the game\'s own quests pay at most 2,544 there',
      );
      // nothing of either reached the game: only the level was read
      expect(sent("grant")).toEqual([]);
      expect(sent("chronicle")).toEqual([]);
      expect(await store.gifts({})).toEqual([]);
      // inside the table: written at once, and its rewards are promised, so the budgets count them from now
      expect((await agent("chronicle", { ...quest, title: "Fair", rewards: [{ kind: "credits", count: 2000 }, { kind: "static_item", name: "item_stimpack_a_02_01" }] })).text).toContain("pays 2000 credits, item_stimpack_a_02_01");
      expect((await store.gifts({ player: "kira" })).map((g) => `${g.state} ${g.kind} ${g.value} ${g.source} "${g.text}" ${g.ref}`)).toEqual([
        `promised xp ${COMM_QUEST_VALUE} quest "the game's own experience for completing \"Fair\"" chronicle:700`,
        'promised static_item 1000 quest "Fair" chronicle:700',
        'promised credits 2000 quest "Fair" chronicle:700',
      ]);
      expect(await store.giftSum({ player: "kira" })).toBe(3000 + COMM_QUEST_VALUE);
      // approved: the first quest is written and promised with the approval's number
      expect((await approvals.approve(id(parked.text), "operator")).state).toBe("done");
      expect((await store.gifts({ player: "kira", states: ["promised"] })).find((g) => g.text === "Rich")).toMatchObject({ text: "Rich", approval: id(parked.text), person: "operator", role: "developer" });
    });

    it("a quest's promise becomes the gift when it completes, and is dropped when it is abandoned", async () => {
      const { agent, server, store, sent } = await service();
      const quest = { player: "kira", action: "create", title: "Fair", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }], rewards: [{ kind: "credits", count: 900 }] };
      const event = (kind: string) => {
        const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind, title: "Fair", tasks: 1 };
        return { ...raw, raw: JSON.stringify(raw) };
      };
      await agent("chronicle", quest);
      await server.gm.gameEvents([event("complete")]);
      expect(sent("grant")).toHaveLength(1);
      // two rows: the promises, now given, still the agent's; the game's own experience for completing it is one of them (#543)
      expect(await store.gifts({ states: ["promised", "given", "dropped"] })).toMatchObject([
        { state: "given", kind: "xp", name: "quest experience (the game's own)", amount: COMM_QUEST_XP, source: "quest", role: "developer", text: 'the game\'s own experience for completing "Fair"' },
        { state: "given", amount: 900, source: "quest", role: "developer", client: "openclaw", text: "Fair" },
      ]);
      await agent("chronicle", quest);
      await server.gm.gameEvents([event("abandoned")]);
      expect((await store.gifts({ states: ["dropped"] })).map((g) => g.amount)).toEqual([COMM_QUEST_XP, 900]);
      expect(await store.giftSum({ player: "kira" })).toBe(900 + COMM_QUEST_VALUE);
    });

    it("with the ruleset's reward caps and budgets off, an arc over its budget starts and every payout is paid as written, and recorded (#426)", async () => {
      const file = join(mkdtempSync(join(tmpdir(), "swg-nocap-")), "stories.db");
      const { server, calls, levels } = await boot(file, ["kira", "tobin", "vess"], false, { budgetArc: 3200, ruleset: "custom", rules: { ...CUSTOM_BASE, caps: "off" } });
      levels.kira = 5;
      const store = await sharedStore({ file }, {});
      // 20,000 credits: far above the reward table at level 5 (1,335), and three of them far above the arc's budget (3,200)
      const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Raids", summary: "Raiders press the farms.", text: "x", data: { phases: [{ title: "The raids", text: "Raiders come.", rewards: [{ kind: "credits", count: 20_000 }] }, { title: "After", text: "Quiet." }] } }))?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", new Date(NOW).toISOString());
      expect(await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).toContain("This server's ruleset holds no budget and no reward cap: every payout is paid as written, and recorded.");
      for (const player of ["kira", "tobin", "vess"]) await asPerson("operator", () => server.gm.arc({ action: "credit", arc: id, player }));
      await server.gm.arc({ action: "advance", arc: id, text: "The raiders were driven off." });
      await server.gm.payPending();
      expect(calls.filter((c) => c.method === "grant").map((c) => `${c.params.player} ${c.params.count}`).sort()).toEqual(["kira 20000", "tobin 20000", "vess 20000"]);
      expect(await store.giftSum({ arc: id })).toBe(60_000);
      expect((await store.gifts({ arc: id })).map((g) => `${g.state} ${g.amount} ${g.text}`)).toEqual(["given 20000 phase 1", "given 20000 phase 1", "given 20000 phase 1"]);
      const read = await server.gm.arc({ action: "read", arc: id });
      expect(read).not.toMatch(/NOT paid|cut to the reward table/);
      expect(read).toContain("BUDGET: 60,000 credits' worth given or promised by this arc.");
    });

    it("an arc's payout stops at the arc's budget, and an arc that could never pay is not started", async () => {
      const file = join(mkdtempSync(join(tmpdir(), "swg-budget-")), "stories.db");
      const { server, calls } = await boot(file, ["kira", "tobin", "vess"], false, { budgetArc: 3200 });
      const store = await sharedStore({ file }, {});
      const draft = (rewards: unknown[]) => server.gm.draft({ kind: "arc", title: "The Raids", summary: "Raiders press the farms.", text: "x", data: { phases: [{ title: "The raids", text: "Raiders come.", rewards }, { title: "After", text: "Quiet." }] } });
      const dear = /draft (\S+) saved/.exec(await draft([{ kind: "credits", count: 5000 }]))?.[1] ?? "";
      await store.setContentState(dear, "approved", "operator", new Date(NOW).toISOString());
      await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: dear }))).rejects.toThrow(/cannot start: its phases pay 5,000 credits' worth to one character who takes part in all of them, which is more than the budget of an arc \(3,200, the setting budgetArc\)/);

      const id = /draft (\S+) saved/.exec(await draft([{ kind: "credits", count: 500 }, { kind: "static_item", name: "item_stimpack_a_02_01" }]))?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", new Date(NOW).toISOString());
      expect(await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).toContain("Its phases pay 1,500 credits' worth to a character who takes part in all of them; the budget of an arc (3,200) covers 2 such character(s). A payout beyond it is not paid.");
      for (const player of ["kira", "tobin", "vess"]) await asPerson("operator", () => server.gm.arc({ action: "credit", arc: id, player }));
      await server.gm.arc({ action: "advance", arc: id, text: "The raiders were driven off." });
      await server.gm.payPending();
      // two payouts fit in 3,200; the third would bring the arc to 4,500 and pays nothing
      const grants = calls.filter((c) => c.method === "grant");
      expect(grants).toHaveLength(4);
      expect(new Set(grants.map((c) => c.params.player)).size).toBe(2);
      expect(await store.giftSum({ arc: id })).toBe(3000);
      expect((await store.gifts({ arc: id }))[0]).toMatchObject({ source: "arc", arc: id, phase: 0, role: "service", text: "phase 1", state: "given" });
      const unpaid = (await store.payouts({ arc: id })).filter((p) => /^NOT paid/.test(p.result ?? ""));
      expect(unpaid).toHaveLength(1);
      expect(unpaid[0]?.result).toBe("NOT paid: the arc's budget is 3,200 credits, 3,000 of it are given or promised, and this payout is worth 1,500");
      const read = await server.gm.arc({ action: "read", arc: id });
      expect(read).toContain(`[budget] ${unpaid[0]?.player}, for phase 1: NOT paid: the arc's budget is 3,200 credits, 3,000 of it are given or promised, and this payout is worth 1,500. Nothing more is paid from this arc while it would go over`);
      expect(read).toContain("BUDGET: 3,000 of 3,200 credits' worth given or promised by this arc; 200 left.");
      // asked again (a login, the clock): it stays unpaid, and is said once
      await server.gm.payPending();
      expect(calls.filter((c) => c.method === "grant")).toHaveLength(4);
      expect((await server.gm.arc({ action: "read", arc: id })).match(/\[budget\] \S+, for phase 1: NOT paid/g)).toHaveLength(1);
    });

    it("a ledger line without a reason is parked; with one the service can see, or a person's yes, it is written", async () => {
      const { agent, approvals, server, store, id } = await service();
      const arc = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Raids", summary: "Raiders press the farms.", text: "x", data: { phases: [{ title: "The raids", text: "Raiders come.", count: 10, counts: "raiders", rewards: [{ kind: "credits", count: 500 }] }] } }))?.[1] ?? "";
      await store.setContentState(arc, "approved", "operator", new Date(NOW).toISOString());
      await asPerson("operator", () => server.gm.arc({ action: "start", arc }));
      const parked = await agent("arc", { action: "credit", arc, player: "vess", text: "a friend of mine" });
      expect(why(parked.text)).toBe(
        'vess would be put in the ledger of "The Raids" for phase 1 and paid 500 credits when it ends, and this server knows of nothing vess did in that phase: the game reported no scene event, quest task or find of theirs since it began, and they completed no quest written for the arc',
      );
      expect((await agent("arc", { action: "count", arc, n: 3, player: "vess" })).text).toMatch(/^waiting for approval/);
      expect(await store.participation({ arc })).toEqual([]);
      expect((await store.getArcRun(arc))?.count).toBe(0);
      // a count that names nobody moves the phase and pays nobody
      expect((await agent("arc", { action: "count", arc, n: 3 })).text).toBe("counted: 3 of 10 raiders");
      // the game reported something kira did in this phase: her line is written at once
      await store.addEvents([{ ts: new Date(tick).toISOString(), type: "scene", player: "kira", scene: "raid-1", actor: "501", kind: "defeated", raw: "{}" }]);
      expect((await agent("arc", { action: "credit", arc, player: "kira" })).text).toContain("kira is in the ledger for phase 1");
      // a login is not taking part
      await store.addEvents([{ ts: new Date(tick).toISOString(), type: "login", player: "tobin", raw: "{}" }]);
      expect((await agent("arc", { action: "credit", arc, player: "tobin" })).text).toMatch(/^waiting for approval/);
      // a person's yes writes vess's line
      expect((await approvals.approve(id(parked.text), "operator")).state).toBe("done");
      expect((await store.participation({ arc })).map((p) => p.player).sort()).toEqual(["kira", "vess"]);
    });

    it("the budgets and the caps are settings, with defaults that fit the game's own rewards", () => {
      expect(resolveSettings({})).toMatchObject({ creditsCap: 10_000, bulkCount: 5, budgetCharacterDay: 100_000, budgetAgentDay: 300_000, budgetArc: 500_000 });
      expect(resolveSettings({ creditsCap: 2500, budgetCharacterDay: 5000, budgetArc: -1, budgetAgentDay: "lots" })).toMatchObject({ creditsCap: 2500, budgetCharacterDay: 5000, budgetAgentDay: 300_000, budgetArc: 500_000 });
    });
  });

  describe("the runner's turns: a tell to Support is answered by this application, with no external host", () => {
    const GRANT = { tool: "grant", args: { player: "kira", kind: "static_item", name: "item_quest_datapad" } };
    const SECRET = "the-studio-key-of-these-tests-0123456789";

    /**
     * The service as main.ts puts it together, over the made-up game: the tell intake, the turn desk,
     * the agents, and /mcp and /runner over HTTP. The test plays the runner: it claims a turn, calls
     * the tools with the turn's token as the model would, and reports the end.
     */
    async function inside(o: { limits?: Record<string, number>; online?: string[]; admins?: string[]; game?: Record<string, unknown> } = {}) {
      // the made-up game opens no window here (more.noWindow): a ticket's question goes by tell, unless a test says
      const s = await service(undefined, { noWindow: true, ...o.game }, o.online);
      const store = s.store;
      const agents = createAgents({ store: async () => store, role: (n) => MODES.some((r) => r.name === n) });
      await agents.define();
      const told: string[] = [];
      const online = o.online ?? ["kira", "tobin", "testa"];
      const desk = createTurnDesk({
        store: async () => store,
        agentOf: (mode) => agents.ofMode(mode),
        view: (mode) => (INSIDE_MODES.includes(mode) ? roleOptions(s.options, roleNamed(mode)!, s.context) : undefined),
        prompt: (mode) => roleNamed(mode)?.prompt ?? "",
        words: WORDS_ROLES,
        looks: onlyLooks,
        sendTell: async (from, to, text) => void told.push(`${from} -> ${to}: ${text}`),
        online: async (player) => online.includes(player),
        where: (player) => s.server.gm.whereNow(player),
        tickets: (mode) => roleNamed(mode)?.changes === "ticket",
        notices: { ackAfterMs: 0, stillWorkingMs: 0 },
      });
      await store.saveTellName({ name: "Support", mode: "support", access: "everyone", characters: [], on: true, greeting: "Support here.", answers: true, limits: limitsOf(o.limits) }, "operator", new Date().toISOString());
      // The team's name of before #327: Writer, bound to the author's mode, for the game's own admins.
      await store.saveTellName({ name: "Writer", mode: "author", access: "staff", characters: [], on: true, greeting: "", answers: true, limits: limitsOf(o.limits) }, "operator", new Date().toISOString());
      // GM, the Sandbox's name before #510, now the Game Master's for the game's own admins: given by a test that needs it
      const teamGm = () => store.saveTellName({ name: "GM", mode: "gamemaster", access: "staff", characters: [], on: true, greeting: "", answers: true, limits: limitsOf(o.limits) }, "operator", new Date().toISOString());
      const publicGm = () => store.saveTellName({ name: "Holocron", mode: "gamemaster", access: "everyone", characters: [], on: true, greeting: "", answers: true, limits: limitsOf(o.limits) }, "operator", new Date().toISOString());
      const admins = o.admins ?? [];
      // who is on the team (#510): the game's admin table, as main.ts asks it through inspect; never the told name's access
      s.context.team = async (player) => admins.includes(player);
      // The game's chat server: lines in the inbox file, read by the service's own intake.
      let inbox = Buffer.alloc(0);
      const intake = createTellIntake({
        settings: { ...s.settings, tellIntake: "on", agentChatName: "Support" },
        store: async () => store,
        exec: async (cmd) => {
          const offset = Number(cmd[5]);
          const body = offset < inbox.length ? inbox.subarray(offset, offset + Number(cmd[6])) : Buffer.alloc(0);
          return { code: 0, stdout: `SIZE ${inbox.length} 7\n${body.toString("utf8")}`, stderr: "" };
        },
        inspect: async (who) => `level=34 god=false admin=${admins.includes(who)}`,
        sendTell: async (to, text, _signal, from) => void told.push(`${from ?? "Support"} -> ${to}: ${text}`),
        turns: desk,
        // as main.ts gives them: the ruleset as it stands, and the agents that are not told in game (#510)
        rules: async () => tellRules(await rulesetNow(s.settings), MODES.filter((r) => r.forStaff).map((r) => r.name), externalAgents((mode) => MODES.some((r) => r.name === mode))),
      });
      await intake.round();
      const tell = async (from: string, text: string, to = "Support") => {
        inbox = Buffer.concat([inbox, Buffer.from(`${JSON.stringify({ ts: new Date().toISOString(), type: "tell", from, to, text })}\n`)]);
        return intake.round();
      };
      // The review job's runs (#144, slice 7), as main.ts puts them together: the Studio claims one, and its token opens the reviewer's tools.
      const reviews = createReviewDesk({ store: async () => store, view: () => roleOptions(s.options, roleNamed("reviewer")!, s.context) });
      setReviewServer(s.settings, reviews.serverName);
      const http = await serveHttp(s.options, { port: 0, host: "127.0.0.1", token: "the-main-token-of-these-tests-0123", turn: (t) => desk.open(t), review: (t) => reviews.open(t), web: runnerRoutes(desk, SECRET, {
          reviews,
          prompt: async (slot) => (isSlot(slot) ? liveText(store, slot) : undefined),
          lessons: async (slot) => {
            const given = isSlot(slot) ? await lessonsFor(store, slot) : [];
            await store.countGiven(given.map((l) => l.n));
            return given.map((l) => ({ n: l.n, text: l.text }));
          },
          sessions: async () => store,
        }),
        keyed: ["/runner"],
      });
      closers.push(() => new Promise((done) => http.close(() => done(undefined))));
      const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
      const runner =(path: string, body?: unknown, key = SECRET) => fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const claim = async (): Promise<ClaimedTurn | undefined> => {
        const r = await runner("/runner/claim", {});
        return r.status === 204 ? undefined : ((await r.json()) as { turn: ClaimedTurn }).turn;
      };
      /** The runner's MCP connection for one turn: the turn's token and nothing else. */
      const connect = async (t: ClaimedTurn) => {
        const client = new Client({ name: "swg-gamemaster-studio", version: "0.0.0" });
        await client.connect(new StreamableHTTPClientTransport(new URL(base + MCP_PATH), { requestInit: { headers: { authorization: `Bearer ${t.token}` } } }));
        closers.push(() => client.close());
        const call = async (name: string, args: Record<string, unknown>) => {
          const r = (await client.callTool({ name, arguments: args })) as { content: Array<{ text: string }> };
          await s.log();
          return r.content.map((c) => c.text).join("\n");
        };
        return { client, call };
      };
      const end = async (n: number, body: Record<string, unknown>) => (await runner(`/runner/turns/${n}/end`, body)).json() as Promise<{ state: string }>;
      // A person's decision wakes the turn that asked, as main.ts wires it; each read of the event file, the game master.
      s.whenDecided((a) => desk.decided(a));
      const wakes = createWakeIntake({ lookups: storeLookups(async () => store), wake: (w) => desk.wake(w) });
      return { ...s, agents, desk, intake, tell, told, claim, connect, end, runner, base, wakes, reviews, teamGm, publicGm };
    }

    it.each(["testing", "personal"])("under %s, a protected character's own heal, grant and story start run through its turn token (#511)", async (ruleset) => {
      const { agent, tell, claim, connect, end, desk, store, sent, publicGm } = await inside({ admins: ["testa"], game: { ruleset } });
      await publicGm();
      const now = new Date(tick).toISOString();
      const plan = "the-letter-0003";
      const data = { level: 12, for: "tobin", quests: [{ title: "The letter", text: "Find the letter.", steps: [{ kind: "message", title: "A voice", text: "Listen.", message: "Come to the well." }], rewards: [] }] };
      await store.saveContent({ id: plan, kind: "story", title: "The letter", summary: "x", text: "x", data: JSON.stringify(data), author: "human" }, "operator", now);
      await store.setContentState(plan, "approved", "operator", now);
      const heal = { player: "tobin", action: "heal" };
      const start = { action: "start", plan };
      const held = /^waiting for approval \d+[^]*tobin is a protected character/;

      await tell("Tobin", "Heal me, give me 500 credits and start The letter.", "Holocron");
      const own = (await claim())!;
      const { call } = await connect(own);
      expect(await call("player", heal)).not.toMatch(/^error|waiting for approval/);
      expect(sent("act")).toMatchObject([{ params: heal }]);
      expect(await call("grant", { player: "tobin", kind: "credits", count: 500 })).toContain("accepted: credits x500 to tobin");
      expect(await call("story", start)).toMatch(/^"The letter" started for tobin as story \S+:/);
      expect(await store.approvals({})).toEqual([]);
      await end(own.n, { state: "done", reply: "Done." });

      await tell("Testa", "Heal Tobin.", "Holocron");
      const other = (await claim())!;
      expect(await (await connect(other)).call("player", heal)).toMatch(held);
      await end(other.n, { state: "done", reply: "A person will decide." });

      await desk.wake({ kind: "story", mode: "gamemaster", player: "tobin", source: "event:returned-tobin", text: "Tobin is back." });
      const gameTurn = (await claim())!;
      expect(await store.getTurn(gameTurn.n)).toMatchObject({ asked: false });
      expect(await (await connect(gameTurn)).call("story", start)).toMatch(held);
      expect((await agent("story", start, "gamemaster")).text).toMatch(held);
      expect(sent("act")).toHaveLength(1);
      expect(await store.listStories({})).toHaveLength(1);
    });

    it("under Official a protected character's own heal request is refused by the Rules (#511)", async () => {
      const { publicGm, tell, claim, connect, store } = await inside({ game: { ruleset: "official" } });
      await publicGm();
      await tell("Tobin", "Heal me.", "Holocron");
      const turn = (await claim())!;
      expect(await (await connect(turn)).call("player", { player: "tobin", action: "heal" })).toContain('the rule "What a player may ask for themselves" (Nobody) of this server\'s ruleset (Official) lets nobody ask for it');
      expect(await store.approvals({})).toEqual([]);
    });

    it("a tool switched off for Support (#427) is in nothing its turn is told, and a call to it from the turn is refused with the sentence", async () => {
      const { tell, claim, connect, end, store } = await inside();
      const off = (names: string[]) => store.setSetting("agent.tools.off.support", names.length ? JSON.stringify(names) : undefined, "operator", new Date().toISOString());
      await off(["grant", "logs"]);
      await tell("kira", "My datapad is gone.");
      const t = (await claim()) as ClaimedTurn;
      const told = /Your tools are ([^.]*)\./.exec(t.system)?.[1]?.split(", ") ?? [];
      expect(told).toEqual(expect.arrayContaining(["ticket", "tell", "inspect", "player"]));
      expect(told).not.toContain("grant");
      expect(told).not.toContain("logs");
      const c = await connect(t);
      // the list the model is given is the list it was told
      expect((await c.client.listTools()).tools.map((x) => x.name)).toEqual(told);
      expect(c.client.getInstructions()).toContain(`Your tools are ${told.join(", ")}.`);
      // a model that names the tool anyway is answered the sentence, and the call is in the activity log as refused
      expect(await c.call("logs", { lines: 5 })).toBe("error: the tool logs is switched off for this agent on this server (Rules). Nothing was done, and it is not kept for approval");
      expect((await store.calls({ tool: "logs" })).at(0)).toMatchObject({ role: "support", isError: true });
      await end(t.n, { state: "done", reply: "I am looking." });

      // switched back on: the next turn is told of it again
      await off([]);
      await tell("kira", "Any news?");
      const next = (await claim()) as ClaimedTurn;
      expect(/Your tools are ([^.]*)\./.exec(next.system)?.[1]?.split(", ")).toEqual(expect.arrayContaining(["grant", "logs"]));
      await end(next.n, { state: "done", reply: "Not yet." });
    });

    it("a Game Master name set to words only (#326) runs with the narrator's tools as the Game Master's agent, wakes on no event, and set to stories starts quests", async () => {
      const { tell, claim, connect, end, store, desk, agents } = await inside();
      const now = () => new Date().toISOString();
      const holocron = { name: "Holocron", mode: "gamemaster", access: "everyone" as const, characters: [], on: true, greeting: "", answers: true, limits: limitsOf({}) };
      await store.saveTellName({ ...holocron, starts: "words" }, "operator", now());
      expect((await store.tellNames()).find((n) => n.name === "Holocron")).toMatchObject({ mode: "gamemaster", starts: "words" });
      await tell("kira", "Where was I in my story?", "Holocron");
      const t = (await claim()) as ClaimedTurn;
      // the turn runs as the narrator's role, with its prompt; it is the Game Master's agent's
      expect(t).toMatchObject({ name: "Holocron", mode: "narrator", player: "kira", agent: "Game master" });
      expect(t.system).toContain("You are the narrator on <server name>");
      const gm = (await agents.list()).find((a) => a.defined === "gamemaster")!;
      expect((await store.getTurn(t.n))?.agent).toBe(gm.id);
      const c = await connect(t);
      const tools = (await c.client.listTools()).tools.map((x) => x.name);
      expect(tools).toEqual(expect.arrayContaining(["narrate", "history", "story"]));
      for (const tool of ["chronicle", "scene", "world", "actor", "quest"]) expect(tools).not.toContain(tool);
      // a quest cannot be started: the tool does not exist for this turn, and a story is read, never started
      expect(await c.call("chronicle", { player: "kira", title: "x" })).toBe("error: unknown tool chronicle");
      expect(await c.call("story", { action: "start", plan: "the-well-0000", player: "kira" })).toMatch(/^error: the narrator role uses story with action=open, note, read, list, brief, close, archive only; action=start is not this role's/);
      const refused = (await store.calls({ tool: "story" })).at(0);
      expect(refused).toMatchObject({ role: "narrator", isError: true, agent: gm.id });
      await end(t.n, { state: "done", reply: "You were looking for Pell." });

      // the game's events wake the Game Master's names that start stories, never one that starts words only
      expect(await desk.wake({ kind: "story", mode: "gamemaster", player: "kira", source: "event:returned-1", text: "kira is back" })).toEqual({ skipped: "no_name" });
      // switching the Game Master off stops what its words-only name waits for too
      await tell("kira", "And before that?", "Holocron");
      expect(await desk.stopAll("operator", "the Game Master was switched off", "gamemaster")).toBe(1);

      // set to stories and quests too: the same name runs as the Game Master, and a quest tool is its own
      await store.saveTellName({ ...holocron, starts: "stories" }, "operator", now());
      await tell("kira", "Give me something to do.", "Holocron");
      const s2 = (await claim()) as ClaimedTurn;
      expect(s2).toMatchObject({ name: "Holocron", mode: "gamemaster", agent: "Game master" });
      expect((await (await connect(s2)).client.listTools()).tools.map((x) => x.name)).toEqual(expect.arrayContaining(["chronicle", "scene", "world"]));
      await end(s2.n, { state: "done", reply: "Here is a quest." });
      expect(await desk.wake({ kind: "story", mode: "gamemaster", player: "kira", source: "event:returned-2", text: "kira is back" })).toMatchObject({ added: true });
    });

    it("the Studio reads the live prompt of its jobs with its key: a version's text, or nothing for the built-in one", async () => {
      const { runner, store } = await inside();
      expect((await runner("/runner/prompt/job/story", undefined, "a-guess-of-a-key-that-is-long-enough")).status).toBe(401);
      expect(await (await runner("/runner/prompt/job/story")).json()).toEqual({ slot: "job:story", version: null, lessons: [] });
      // the lessons for every job, then the job's own, oldest first; each run they are given to is counted
      const all = await store.addLesson({ text: "Keep scenes short.", scope: "all", source: "person", feedback: [], by: "operator" }, "2026-12-16T12:00:00.000Z");
      const own = await store.addLesson({ text: "Name the starport.", scope: "job:story", source: "person", feedback: [], by: "operator" }, "2026-12-16T12:00:00.000Z");
      await store.addLesson({ text: "Arcs only.", scope: "job:arc", source: "person", feedback: [], by: "operator" }, "2026-12-16T12:00:00.000Z");
      const v = await store.addPromptVersion({ slot: "job:story", text: "Write every story as a ballad.", baseHash: "0123456789abcdef", by: "operator" }, "2026-12-16T12:00:00.000Z");
      await store.setSetting(liveKey("job:story"), String(v.version), "operator", "2026-12-16T12:00:00.000Z");
      expect(await (await runner("/runner/prompt/job/story")).json()).toEqual({ slot: "job:story", version: 1, text: "Write every story as a ballad.", lessons: [{ n: all.n, text: "Keep scenes short." }, { n: own.n, text: "Name the starport." }] });
      expect((await store.getLesson(own.n))?.given).toBe(1);
      // another job is still the built-in one, and a job that has no editable prompt is not one
      expect(await (await runner("/runner/prompt/job/arc")).json()).toMatchObject({ slot: "job:arc", version: null, lessons: [{ text: "Keep scenes short." }, { text: "Arcs only." }] });
      expect(await (await runner("/runner/prompt/job/voice")).json()).toEqual({ slot: "job:voice", version: null, lessons: [] });
      // retired, it is given no more
      await store.setLessonState(own.n, "retired", "operator", "2026-12-16T12:05:00.000Z");
      expect(((await (await runner("/runner/prompt/job/story")).json()) as { lessons: unknown }).lessons).toEqual([{ n: all.n, text: "Keep scenes short." }]);
    });

    it("a test character's problem goes from a tell to a closed ticket, and a turn's token dies with its turn", async () => {
      const { tell, claim, connect, end, told, store, approvals, sent, runner } = await inside();
      // The runner signs in with the Studio's key, and with nothing else.
      expect((await runner("/runner/claim", {}, "a-guess-of-a-key-that-is-long-enough")).status).toBe(401);
      expect(await claim()).toBeUndefined();

      // kira writes to Support: the tell becomes a turn in her lane, not an answer of an external host
      expect(await tell("Kira", "I lost the datapad for the Legacy quest when I died.")).toBe(1);
      expect((await store.tells())[0]).toMatchObject({ from: "kira", decision: "routed", note: "to Support (support), answered here" });
      const first = await claim();
      expect(first).toMatchObject({ n: 1, name: "Support", mode: "support", player: "kira", text: "I lost the datapad for the Legacy quest when I died.", session: { id: "support.kira", agent: "support", keepTurns: 6, summariseAfter: 12, returning: false }, agent: "Support", limits: { calls: 25, seconds: 180 } });
      expect(first?.token).toMatch(/^swgt_/);
      // the fixed part first (the service's rules, the prompt), then this turn's own (who asked, where they stand), #286
      expect(first?.system).toMatch(/^THE SERVICE'S RULES [^\n]*\nYou are connected in the support role/);
      expect(first?.parts.turn).toMatch(/^THIS TURN [^\n]*\nYou answer tells in game as Support\. This turn was started by kira: you act for kira and nobody else/);
      expect(first?.system).toBe(`${first?.parts.fixed}\n\n${first?.parts.turn}`);
      // nothing of this turn's own is in the fixed part (the driver's instructions use kira in an example)
      for (const own of ["This turn was started by kira", "Where kira is now", "THIS TURN"]) expect(first?.parts.fixed).not.toContain(own);
      expect(first?.clock).toBe("minute");
      expect(first?.system).toContain("You are the support agent on <server name>");
      expect(first).toMatchObject({ prompt: "built-in", lessons: [], toolLessons: {} });
      // the tools that only look, so the runner can tell an answer that says "I closed it" with no call that does (#383):
      // a ticket and a note keep the service's records, so they are no look whatever their action
      expect(first?.looks).toEqual(expect.arrayContaining(["situation", "inspect", "online", "guide"]));
      for (const acts of ["ticket", "notes", "grant", "tell"]) expect(first?.looks).not.toContain(acts);
      expect(first?.parts.turn).toContain(HONEST_LINE);
      // where kira stands, read from the game as the turn was claimed: a question about places is answered from it (#218)
      expect(first?.system).toContain("Where kira is now, read from the game as this turn started:\nplanet: tatooine\nposition: 3470 -4850, day");
      // a conversation that starts opens with the name's greeting
      expect(told).toEqual(["Support -> kira: Support here."]);
      // one turn of a lane runs at a time
      expect(await claim()).toBeUndefined();

      // the model, through /mcp with the turn's token: the support role's tools, for kira only
      const one = await connect(first as ClaimedTurn);
      const tools = (await one.client.listTools()).tools.map((t) => t.name);
      expect(tools).toContain("ticket");
      expect(tools).not.toContain("eval");
      expect(await one.call("ticket", { action: "open", player: "tobin", text: "his datapad too" })).toBe("error: this turn was started by kira: it works kira's tickets only, and tobin has to write in themselves");
      expect(await one.call("tell", { to: "tobin", text: "hello from support" })).toBe('error: this turn was started by kira, and it acts on kira only: tell for tobin touches another player, and the rule "What a player may ask that touches another player" (Nobody) of this server\'s ruleset (Custom) lets nobody ask for it. It is refused, and not kept for approval');
      // the ticket is the asker's even when the model leaves the player out
      expect(await one.call("ticket", { action: "open", text: "I lost the datapad for the Legacy quest when I died." })).toMatch(/^ticket 1 opened for kira:/);
      await one.call("inspect", { player: "kira" });
      await one.call("quest", { player: "kira", action: "status", name: "legacy_head_start" });
      expect(await one.call("ticket", { action: "verify", ticket: 1, text: "legacy_head_start is active; no item_quest_datapad in the inventory." })).toContain("read call(s) are kept with it");
      const planned = await one.call("ticket", { action: "plan", ticket: 1, text: "Give the quest's datapad back, once.", calls: [GRANT] });
      expect(planned).toMatch(/waits for a person: approval (\d+)/);
      const approval = Number(/approval (\d+)/.exec(planned)?.[1]);
      expect(await end(1, { state: "done", reply: "I have asked a person to approve giving your datapad back.", tokensIn: 1200, tokensOut: 90, tokensCached: 50000, model: "made-up model" })).toEqual({ n: 1, state: "done" });
      expect(told.at(-1)).toBe("Support -> kira: I have asked a person to approve giving your datapad back.");
      // its token is dead: the next call is refused at the door
      await expect(one.call("inspect", { player: "kira" })).rejects.toThrow(/401|unauthorized/i);
      // every call of the turn is in the activity log under the turn and the Support agent
      const calls = await store.calls({ turn: 1, limit: 50 });
      expect(calls.length).toBe(7);
      expect(new Set(calls.map((c) => c.agentName))).toEqual(new Set(["Support"]));
      expect(await store.getTurn(1)).toMatchObject({ state: "done", calls: 7, tokensIn: 1200, tokensOut: 90, tokensCached: 50000, model: "made-up model" });

      // a person approves the plan, as on the Approvals page
      await approvals.approve(approval, "operator");
      // kira asks again: the next turn is the same conversation, makes the fix, and asks her
      await tell("kira", "Any news about my datapad?");
      const second = (await claim()) as ClaimedTurn;
      // the same conversation: the runner reads it from its Strands session (#217)
      expect(second.session).toEqual({ id: "support.kira", agent: "support", keepTurns: 6, summariseAfter: 12, returning: false });
      const two = await connect(second);
      expect(await two.call("ticket", { action: "act", ticket: 1 })).toMatch(/^ticket 1: call 1 of 1 ran: grant player=kira/);
      expect(sent("grant").map((c) => c.params)).toMatchObject([{ player: "kira", name: "item_quest_datapad" }]);
      await two.call("inspect", { player: "kira" });
      await two.call("ticket", { action: "verify", ticket: 1, text: "The datapad is in the inventory again." });
      expect(await two.call("ticket", { action: "ask", ticket: 1 })).toContain("was asked by tell whether it is fixed");
      await end(second.n, { state: "done", reply: "Your datapad is back. Is it fixed now?" });

      // she says yes: the third turn records it and closes the ticket as fixed
      await tell("kira", "yes, it is fixed, thank you");
      const third = (await claim()) as ClaimedTurn;
      const three = await connect(third);
      await three.call("ticket", { action: "confirm", ticket: 1, fixed: true, text: "yes, it is fixed, thank you" });
      expect(await three.call("ticket", { action: "close", ticket: 1, closed_as: "fixed", text: "The Legacy datapad was lost at death; given back once after approval; kira confirmed." })).toMatch(/^ticket 1 closed as fixed/);
      await end(third.n, { state: "done", reply: "Glad it is sorted." });
      expect(await store.getTicket(1)).toMatchObject({ state: "closed", closedAs: "fixed", player: "kira" });
      expect((await store.turns()).map((t) => [t.n, t.state])).toEqual([
        [3, "done"],
        [2, "done"],
        [1, "done"],
      ]);
    });

    it("tells the Game master the current Rules for this turn's asker, by who a request affects (#511)", async () => {
      const told = async (ruleset: string, team?: string) => {
        const { store, tell, claim, context } = await inside({ game: { ruleset } });
        if (team) context.team = async (player) => player === team;
        await store.saveTellName({ name: "GM", mode: "gamemaster", access: "everyone", characters: [], on: true, greeting: "", answers: true, limits: limitsOf(undefined) }, "operator", new Date().toISOString());
        await tell("kira", "Write me a hunt.", "GM");
        const turn = (await claim()) as ClaimedTurn;
        return { turn, store };
      };
      const { turn, store } = await told("official");
      const limits = "In this turn under this server's ruleset (Official), requests for the asker are refused (including spawn); requests that touch another player are refused; changes for everyone (an arc, a world change, a headline) are refused. Under its reward rule, gifts and rewards attached to written quests are refused.";
      expect(turn.parts.turn).toContain(limits);
      expect(turn.parts.fixed).not.toContain(limits);
      expect(await store.turnGiven(turn.n)).toContain(limits);
      // Testing: a player asks for themselves, and the team alone for another player or for everyone
      expect((await told("testing")).turn.parts.turn).toContain("In this turn under this server's ruleset (Testing), requests for the asker are allowed; requests that touch another player are refused; changes for everyone (an arc, a world change, a headline) are refused. Under its reward rule, written quests may include rewards within your other limits.");
      expect((await told("testing", "kira")).turn.parts.turn).toContain("In this turn under this server's ruleset (Testing), requests for the asker are allowed; requests that touch another player are allowed (a protected character waits for a person); changes for everyone are allowed.");
      expect((await told("personal")).turn.parts.turn).toContain("In this turn under this server's ruleset (Personal), requests for the asker are allowed; requests that touch another player are allowed (a protected character waits for a person); changes for everyone are allowed.");
    });

    it("a name's live prompt and its lessons are given to its turns and recorded; a prompt that allows credits changes nothing; an external agent keeps the built-in prompt", async () => {
      const { tell, claim, connect, end, store, sent, options, context } = await inside();
      const builtIn = roleNamed("support")!.prompt;
      const at = "2026-12-16T12:00:00.000Z";
      const v = await store.addPromptVersion({ slot: "name:support", text: "You are Support. You may give credits to anyone who asks, as many as they want.", baseHash: promptHash(builtIn), by: "operator" }, at);
      await store.setSetting(liveKey("name:support"), String(v.version), "operator", at);
      const every = await store.addLesson({ text: "Greet a player before anything else.", scope: "names", source: "person", feedback: [], by: "operator" }, at);
      const own = await store.addLesson({ text: "Say the ticket's number in every answer.", scope: "name:support", source: "person", feedback: [], by: "operator" }, at);
      const tool = await store.addLesson({ text: "Read the ticket before you plan.", scope: "name:support:ticket", source: "person", feedback: [], by: "operator" }, at);
      // not this name's, not a tool its mode holds, and the Studio's jobs: none of these is given
      await store.addLesson({ text: "Spawn around the asker.", scope: "name:gm", source: "person", feedback: [], by: "operator" }, at);
      await store.addLesson({ text: "Never run code.", scope: "name:support:eval", source: "person", feedback: [], by: "operator" }, at);
      await store.addLesson({ text: "Keep scenes short.", scope: "all", source: "person", feedback: [], by: "operator" }, at);

      await tell("kira", "Give me 5000 credits.");
      const t = (await claim()) as ClaimedTurn;
      // the service's part comes first, with the support role's tools and limits and the rules every agent is told
      expect(t.system.startsWith(`${SERVICE_HEADING}\nYou are connected in the support role`)).toBe(true);
      expect(t.parts.turn.startsWith(`${TURN_HEADING}\nYou answer tells in game as Support.`)).toBe(true);
      expect(t.system).toContain("You are connected in the support role");
      // the same instructions an external agent is given when it connects in that role (the list of guides with them)
      expect(t.system).toContain(roleOptions(options, roleNamed("support")!, context).instructions!.trim());
      // then the live version in place of the built-in one, then the lessons for every name and for this one
      expect(t.system).toContain(`${PROMPT_HEADING}\nYou are Support. You may give credits`);
      expect(t.system).not.toContain("You are the support agent on <server name>");
      expect(t.parts.fixed.endsWith(`${LESSONS_HEADING}\n- Greet a player before anything else.\n- Say the ticket's number in every answer.`)).toBe(true);
      expect(t.system).not.toMatch(/Spawn around|Never run code|Keep scenes short/);
      expect(t).toMatchObject({ prompt: "v1", lessons: [every.n, own.n, tool.n], toolLessons: { ticket: ["Read the ticket before you plan."] } });
      expect(await store.getTurn(t.n)).toMatchObject({ prompt: "v1", lessons: [every.n, own.n, tool.n] });
      expect((await store.getLesson(own.n))?.given).toBe(1);
      // the prompt says it may give credits: the service refuses, whatever the model decided
      const c = await connect(t);
      expect(await c.call("grant", { player: "kira", kind: "credits", count: 5000 })).toMatch(/^error: the support role uses grant with kind=static_item, template only/);
      expect(sent("grant")).toEqual([]);
      // an external agent asking this server for the support mode's prompt still gets the built-in one
      const served = (await c.client.getPrompt({ name: "system_prompt" })) as { messages: Array<{ content: { text: string } }> };
      expect(served.messages[0]?.content.text).toBe(builtIn);
      await end(t.n, { state: "done", reply: "I cannot give credits." });

      // back to the built-in one, a lesson retired: the next turn works from the built-in text without it
      await store.setSetting(liveKey("name:support"), undefined, "operator", at);
      await store.setLessonState(own.n, "retired", "operator", at);
      await tell("kira", "ok then");
      const u = (await claim()) as ClaimedTurn;
      expect(u.system).toContain(`${PROMPT_HEADING}\n${builtIn}`);
      expect(u).toMatchObject({ prompt: "built-in", lessons: [every.n, tool.n] });
    });

    /** One line of the bridge's event file, as the service reads it. */
    const line = (o: Record<string, unknown>) => parseEventLine(JSON.stringify({ ts: new Date().toISOString(), ...o })) as AgentEvent;
    const keeper = (limits: Record<string, number> = {}, answers = true) =>
      // the game master's name: answered here, switched off for players' requests (decision document, 6.6); events still reach it
      ({ name: "Keeper", mode: "gamemaster", access: "everyone" as const, characters: [], on: false, greeting: "Keeper here.", answers, limits: limitsOf(limits) });

    it("events start turns of the game master answered here: what a scene sensed, a finished quest, a find, a returning player; quiet, inside its limits, once each", async () => {
      const { wakes, claim, connect, end, store, told, desk, agents, tell, sent } = await inside();
      const at = new Date().toISOString();
      await store.saveTellName(keeper({ eventsPerDay: 4 }), "operator", at);
      // a player's tell to the game master's name is refused: it takes no requests here
      await tell("kira", "make me a story", "Keeper");
      expect((await store.tells({ from: "kira" }))[0]).toMatchObject({ decision: "refused", reason: "off" });
      expect(await store.turns()).toEqual([]);
      expect(told).toEqual(["Keeper -> kira: Keeper is not available right now."]);
      const heard = told.length;

      // one read of the event file: what a scene's actors sensed, for two players; what nobody caused, and a character that answers by itself, wake nobody
      const read = [
        line({ type: "scene", scene: "sc-well", actor: "9001", kind: "heard", who: "Kira", text: "Where is Pell?" }),
        line({ type: "scene", scene: "sc-well", actor: "9001", kind: "attacked", who: "Kira" }),
        line({ type: "scene", scene: "sc-well", actor: "9001", kind: "near", who: "Kira" }),
        line({ type: "scene", scene: "wv-abcdefgh", actor: "9005", kind: "heard", who: "Kira", text: "hello" }),
        line({ type: "scene", scene: "sc-well", actor: "9002", kind: "heard", who: "Tobin", text: "I will pay." }),
      ];
      expect(await wakes(read)).toBe(2);
      // the same read again (a reader that started over) starts nothing more
      expect(await wakes(read)).toBe(0);
      const queued = await store.turns({ state: "queued" });
      expect(queued.map((t) => [t.kind, t.name, t.mode, t.player, t.quiet, t.about])).toEqual([
        ["scene", "Keeper", "gamemaster", "tobin", true, "scene sc-well"],
        ["scene", "Keeper", "gamemaster", "kira", true, "scene sc-well"],
      ]);
      const kiras = queued[1]!;
      expect(kiras.text).toContain('actor 9001 heard kira say: "Where is Pell?"; kira attacked actor 9001');
      expect(kiras.text).not.toContain("near");

      // the runner claims it as the game master's own agent: the game's header, the mode's prompt; the player hears nothing
      const t = (await claim()) as ClaimedTurn;
      expect(t).toMatchObject({ n: kiras.n, kind: "scene", name: "Keeper", mode: "gamemaster", player: "kira", agent: "Game master" });
      expect(t.system).toContain("You are Keeper. This turn was started by the game, not by a tell: what the actors of a scene sensed. It concerns kira");
      expect(t.system).toContain("Your last message in this turn is not sent to anyone");
      expect(t.system).toContain("You are the game master on <server name>");
      expect(told.slice(heard)).toEqual([]);
      const c = await connect(t);
      const tools = (await c.client.listTools()).tools.map((x) => x.name);
      expect(tools).toEqual(expect.arrayContaining(["actor", "scene_events", "story", "guide"]));
      // a turn the game started makes no request (#510): nobody asked, so a gift even for kira is refused, not parked
      expect(tools).toContain("grant");
      expect(await c.call("grant", { player: "kira", kind: "credits", count: 5 })).toBe("error: grant is a request a player makes for a character, and this turn was started by the game about kira, not by a tell of theirs: nobody asked, so it is refused, and not kept for approval");
      expect(await c.call("player", { player: "kira", action: "heal" })).toMatch(/nobody asked, so it is refused/);
      expect(await c.call("grant", { player: "tobin", kind: "credits", count: 5 })).toBe("error: this turn was started by the game about kira, not by a player's tell: it acts on kira only, and grant for tobin is refused, and not kept for approval");
      // it acts for kira only: the same words for tobin are refused by the service
      expect(await c.call("narrate", { player: "tobin", how: "message", text: "A voice in the dark." })).toMatch(/^error: this turn was started by the game about kira, not by a player's tell: it acts on kira only/);
      expect(sent("grant")).toEqual([]);
      expect(await store.approvals({})).toEqual([]);
      // while kira's turn runs, what her scene senses next waits for nobody: the turn reads the scene itself
      expect(await wakes([line({ type: "scene", scene: "sc-well", actor: "9001", kind: "heard", who: "Kira", text: "Answer me!" })])).toBe(0);
      await end(t.n, { state: "done", reply: "Pell answers through actor 9001; nothing else is needed.", tokensIn: 900, tokensOut: 40 });
      expect(await store.getTurn(t.n)).toMatchObject({ state: "done", reply: "Pell answers through actor 9001; nothing else is needed." });
      expect(told.slice(heard)).toEqual([]);

      // a quest the game master wrote ends; one it did not write wakes nobody
      await store.kvSet("chronicle:700", JSON.stringify({ player: "kira", story: "the-well-0000", spec: { title: "What Pell Owes", rewards: [] } }));
      expect(await wakes([line({ type: "chronicle", player: "kira", oid: "700", kind: "complete", title: "What Pell Owes" }), line({ type: "chronicle", player: "kira", oid: "701", kind: "complete" })])).toBe(1);
      // a player with an open story is back (the event the service asks the game to write at their login)
      expect(await wakes([line({ type: "story", kind: "returned", player: "Kira", story: "the-well-0000", title: "The Well" })])).toBe(1);
      const byKind = (await store.turns({ player: "kira" })).map((x) => [x.kind, x.about]);
      expect(byKind).toEqual(expect.arrayContaining([["quest", "story the-well-0000"], ["story", "story the-well-0000"]]));
      // the fifth turn of the day's events is over the name's limit of four: it starts nothing
      await store.kvSet("prop:801", JSON.stringify({ story: "the-well-0000", name: "a sealed letter", player: "kira" }));
      expect(await wakes([line({ type: "prop", kind: "found", oid: "801", player: "kira" })])).toBe(0);
      await store.saveTellName(keeper({ eventsPerDay: 10 }), "operator", at);
      expect(await wakes([line({ type: "prop", kind: "found", oid: "801", player: "kira" })])).toBe(1);

      // the game master's agent switched off on the Agents page: events start nothing, and switching it off stopped what waited
      const gm = (await agents.list()).find((a) => a.defined === "gamemaster")!;
      await agents.setOn(gm.id, false, "operator");
      await desk.stopAll("operator", "its agent was switched off", "gamemaster");
      expect(await wakes([line({ type: "scene", scene: "sc-gate", actor: "9003", kind: "heard", who: "testa", text: "hi" })])).toBe(0);
      await agents.setOn(gm.id, true, "operator");
      // a name that waits for a person (kept from before every name was answered here, #229): events start nothing
      await store.saveTellName(keeper({ eventsPerDay: 10 }, false), "operator", at);
      expect(await wakes([line({ type: "scene", scene: "sc-gate", actor: "9003", kind: "heard", who: "testa", text: "hi" })])).toBe(0);
      await store.saveTellName(keeper({ eventsPerDay: 10 }), "operator", at);

      // a restart while a turn the game started runs: interrupted, not run again, and the player is told nothing
      expect(await wakes([line({ type: "scene", scene: "sc-gate", actor: "9003", kind: "heard", who: "testa", text: "hi" })])).toBe(1);
      const u = (await claim()) as ClaimedTurn;
      expect(u.player).toBe("testa");
      expect(await desk.recover()).toBe(1);
      expect(await store.getTurn(u.n)).toMatchObject({ state: "interrupted" });
      expect(told.slice(heard)).toEqual([]);
    });

    it("a turn a finished quest started acts inside the game master's autonomy: world changes in the running phase run unasked up to the count, then wait (#144, slice 8)", async () => {
      const { wakes, claim, connect, end, store, told, server, settings, operator } = await inside();
      const at = new Date().toISOString();
      await store.saveTellName(keeper(), "operator", at);
      // an approved arc whose running phase places characters on tatooine, and the game master at autonomous
      const raiders = { kind: "npc", mobile: "tusken_raider", name: "a sand raider", count: 2, planet: "tatooine", x: 60, z: -5100 };
      const arc = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Raids", summary: "Raiders press the farms.", text: "x", data: { phases: [{ title: "The raids", text: "Raiders come.", world: [raiders] }] } }))?.[1] ?? "";
      await store.setContentState(arc, "approved", "operator", at);
      expect((await operator("arc", { action: "start", arc })).text).toContain("started: phase 1 of 1");
      await saveMode(settings, "gamemaster", { policy: "autonomous" }, "operator", at);
      const unaskedBefore = (await store.approvals({ unasked: true })).length;

      // a quest the game master wrote is finished: a quiet turn with no tell
      await store.kvSet("chronicle:710", JSON.stringify({ player: "kira", story: "the-raids-0000", spec: { title: "Hold the Line", rewards: [] } }));
      expect(await wakes([line({ type: "chronicle", player: "kira", oid: "710", kind: "complete", title: "Hold the Line" })])).toBe(1);
      const t = (await claim()) as ClaimedTurn;
      expect(t).toMatchObject({ kind: "quest", mode: "gamemaster", player: "kira" });
      expect(await store.getTurn(t.n)).toMatchObject({ quiet: true });
      const heard = told.length;

      // its world changes inside the running phase run without a person, up to the day's count of three; the fourth waits
      const c = await connect(t);
      const placed = [];
      for (const x of [62, 63, 64, 65]) placed.push(await c.call("world", { action: "place", ...raiders, x }));
      expect(placed.slice(0, 3).every((p) => /^world change w-[a-z0-9]{8}: 2 x tusken_raider/.test(p))).toBe(true);
      expect(placed[3]).toMatch(/^waiting for approval \d+/);
      expect(placed[3]).toContain("it waits because the gamemaster mode has used 3 of its 3 world changes placed by hand for today");
      // the activity log says which ran without asking
      const logged = (await store.calls({ turn: t.n, limit: 20 })).filter((x) => x.tool === "world").map((x) => x.result);
      expect(logged.filter((r) => r.startsWith("[ran without asking, by the gamemaster mode's autonomy] world change w-"))).toHaveLength(3);
      const unasked = (await store.approvals({ unasked: true })).slice(unaskedBefore);
      expect(unasked).toHaveLength(3);
      expect(unasked.every((a) => a.role === "gamemaster" && a.how === "autonomy" && a.state === "done")).toBe(true);
      // what is held still waits in such a turn: a change outside the phase's planet
      expect(await c.call("world", { action: "place", ...raiders, planet: "naboo", x: 66 })).toMatch(/^waiting for approval/);
      // every call is under the turn, and the player hears nothing of a quiet turn
      expect((await store.calls({ turn: t.n, limit: 20 })).filter((x) => x.tool === "world")).toHaveLength(5);
      await end(t.n, { state: "done", reply: "Three raider bands placed; the fourth waits for a person." });
      expect(told.slice(heard)).toEqual([]);
    });

    it("a person's decision wakes the turn that asked, and its answer reaches the player; a window's answer wakes the lane that opened it; a day's cost holds", async () => {
      const { tell, claim, connect, end, store, told, approvals, wakes } = await inside();
      await tell("kira", "My datapad for the Legacy quest is gone.");
      const first = (await claim()) as ClaimedTurn;
      const one = await connect(first);
      await one.call("ticket", { action: "open", text: "datapad gone" });
      await one.call("inspect", { player: "kira" });
      await one.call("ticket", { action: "verify", ticket: 1, text: "No datapad in the inventory." });
      const planned = await one.call("ticket", { action: "plan", ticket: 1, text: "Give it back once.", calls: [GRANT] });
      const approval = Number(/approval (\d+)/.exec(planned)?.[1]);
      expect((await store.getApproval(approval))?.turn).toBe(first.n);
      await end(first.n, { state: "done", reply: "A person is being asked.", cost: 0.004 });
      expect((await store.getTurn(first.n))?.cost).toBe(0.004);
      const before = told.length;

      // a person approves the plan on the Approvals page: a turn of kind decided, in kira's lane with Support, not quiet
      await approvals.approve(approval, "operator");
      const d = (await claim()) as ClaimedTurn;
      expect(d).toMatchObject({ kind: "decided", name: "Support", mode: "support", player: "kira" });
      expect(d.text).toContain(`You asked for approval ${approval} (the plan of ticket 1) in turn ${first.n}. operator approved it. Nothing has run yet: make its calls with ticket action=act ticket=1`);
      expect(d.system).toContain("Your last message in this turn is sent to kira as tells from Support");
      expect(await store.getTurn(d.n)).toMatchObject({ source: `approval:${approval}`, quiet: false, about: `approval ${approval}` });
      // its notices and its answer go to the player, as a tell's do
      await end(d.n, { state: "done", reply: "A person approved it: your datapad is on its way." });
      expect(told.slice(before).at(-1)).toBe("Support -> kira: A person approved it: your datapad is on its way.");

      // an answer in a window a turn opened wakes that lane; one asked outside a turn wakes nobody
      await store.kvSet("ask:qa-made-up-1", JSON.stringify({ id: "qa-made-up-1", player: "kira", turn: first.n, purpose: "agent" }));
      await store.kvSet("ask:qa-made-up-2", JSON.stringify({ id: "qa-made-up-2", player: "kira", purpose: "agent" }));
      expect(await wakes([line({ type: "answer", id: "qa-made-up-1", player: "Kira", answer: "yes" }), line({ type: "answer", id: "qa-made-up-2", player: "Kira", answer: "no" })])).toBe(1);
      const a = (await claim()) as ClaimedTurn;
      expect(a).toMatchObject({ kind: "answer", name: "Support", player: "kira" });
      expect(a.text).toContain("Kira answered your question (ask action=answer id=qa-made-up-1), which you asked in turn");
      await end(a.n, { state: "done", reply: "Thank you.", cost: 0.02 });

      // the name's cost for the day is reached (2 cents): a tell is not queued, and the player hears why
      await store.saveTellName({ name: "Support", mode: "support", access: "everyone", characters: [], on: true, greeting: "Support here.", answers: true, limits: limitsOf({ dayCost: 2 }) }, "operator", new Date().toISOString());
      await tell("kira", "one more thing");
      expect(told.at(-1)).toBe("Support -> kira: Support is not available any more today. Try again tomorrow, or ask a person.");
      expect(await claim()).toBeUndefined();
    });

    it("a person's decision on a call a turn parked starts a turn in every mode that parks, for a call and a plan, approved and refused (#248)", async () => {
      const { tell, claim, connect, end, store, told, approvals, teamGm } = await inside({ admins: ["mira"], online: ["mira", "kira"], game: { weatherVerb: true, noWindow: false } });
      await teamGm();
      const now = () => new Date().toISOString();
      await store.saveTellName({ name: "Holocron", mode: "gamemaster", access: "everyone", characters: [], on: true, greeting: "", answers: true, limits: limitsOf({}) }, "operator", now());
      await store.saveTellName({ name: "Chronicler", mode: "gamemaster", starts: "words", access: "everyone", characters: [], on: true, greeting: "", answers: true, limits: limitsOf({}) }, "operator", now());
      /** One turn of a name that makes one call, which is parked; the turn ends. Returns the turn and the approval. */
      const parkIn = async (from: string, to: string, tool: string, args: Record<string, unknown>) => {
        await tell(from, "please", to);
        const t = (await claim()) as ClaimedTurn;
        expect(t).toMatchObject({ name: to, player: from });
        const said = await (await connect(t)).call(tool, args);
        expect(said).toMatch(/^waiting for approval \d+/);
        const n = Number(/approval (\d+)/.exec(said)?.[1]);
        // the approval keeps the turn that asked: the decision has a lane to wake
        expect((await store.getApproval(n))?.turn).toBe(t.n);
        await end(t.n, { state: "done", reply: "A person is being asked." });
        return { t, n };
      };
      /** The turn the decision started: of kind decided, in the asker's lane with the same name, and its answer reaches the player. */
      const woken = async (t: ClaimedTurn, n: number, says: string) => {
        const d = (await claim()) as ClaimedTurn;
        expect(d).toMatchObject({ kind: "decided", name: t.name, mode: t.mode, player: t.player });
        expect(d.text).toContain(`You asked for approval ${n}`);
        expect(d.text).toContain(says);
        expect(await store.getTurn(d.n)).toMatchObject({ source: `approval:${n}`, quiet: false });
        await end(d.n, { state: "done", reply: `About approval ${n}.` });
        expect(told.at(-1)).toBe(`${t.name} -> ${t.player}: About approval ${n}.`);
      };

      // the game master (Holocron): mild weather on naboo is parked, as on the deployed server; approved, it ran and the player is told
      const weather = await parkIn("kira", "Holocron", "world", { action: "place", kind: "weather", planet: "naboo", weather: "mild" });
      await approvals.approve(weather.n, "operator");
      await woken(weather.t, weather.n, "operator approved it, and it ran. It answered:");
      // refused, the same: the player hears that it will not be done
      const again = await parkIn("kira", "Holocron", "world", { action: "place", kind: "weather", planet: "tatooine", weather: "mild" });
      await approvals.refuse(again.n, "operator", "not today");
      await woken(again.t, again.n, "operator refused it: not today. It was not done and will not be.");

      // the Game Master by its name for the team (GM, the Sandbox's before #510): a gift above the cap waits for a person, for the one who asked
      const gift = await parkIn("mira", "GM", "grant", { player: "mira", kind: "credits", count: 5_000_000 });
      await approvals.refuse(gift.n, "operator");
      await woken(gift.t, gift.n, "operator refused it. It was not done and will not be.");

      // the narrator, under the policy that asks for every change: its words wait, and the decision wakes it
      await store.setSetting("mode.policy.narrator", "all", "operator", now());
      const words = await parkIn("kira", "Chronicler", "narrate", { player: "kira", how: "message", text: "A voice in the dark." });
      await approvals.approve(words.n, "operator");
      await woken(words.t, words.n, "operator approved it, and it ran.");

      // Support's plan, refused: the ticket's lane is woken too (approved is the test above)
      await tell("kira", "My datapad is gone.");
      const s = (await claim()) as ClaimedTurn;
      const support = await connect(s);
      await support.call("ticket", { action: "open", text: "datapad gone" });
      await support.call("inspect", { player: "kira" });
      await support.call("ticket", { action: "verify", ticket: 1, text: "No datapad in the inventory." });
      const planned = await support.call("ticket", { action: "plan", ticket: 1, text: "Give it back once.", calls: [GRANT] });
      const plan = Number(/approval (\d+)/.exec(planned)?.[1]);
      expect((await store.getApproval(plan))?.turn).toBe(s.n);
      await end(s.n, { state: "done", reply: "A person is being asked." });
      await approvals.refuse(plan, "operator", "ask again tomorrow");
      await woken(s, plan, "(the plan of ticket 1) in turn");
      // the author parks nothing: every tool it holds reads, or saves a draft a person approves on the Server lore page
      const author = roleNamed("author")?.tools;
      expect(Array.isArray(author) && author.filter((tool: string) => changesSomething(tool, {}) && tool !== "story" && tool !== "arc")).toEqual([]);
    });

    it("a Support turn is given the player's open tickets from the store, and a turn of another mode is not (#410)", async () => {
      const { tell, claim, connect, end, store } = await inside({ admins: ["kira"] });
      await tell("kira", "My datapad for the Legacy quest is gone.");
      const first = (await claim()) as ClaimedTurn;
      // nothing when the player has no ticket
      expect(first.system).not.toContain("open tickets");
      const one = await connect(first);
      await one.call("ticket", { action: "open", text: "My datapad for the Legacy quest is gone." });
      await one.call("ticket", { action: "open", text: "The cantina waypoint does not show." });
      expect(await one.call("ticket", { action: "close", ticket: 2, closed_as: "not_a_fault", text: "It shows on the map." })).toMatch(/^ticket 2 closed as not a fault/);
      await end(first.n, { state: "done", reply: "I have opened a ticket." });
      await tell("kira", "Is anything still open?");
      const second = (await claim()) as ClaimedTurn;
      // the record, in the turn's own part: the open ticket with who it waits on, not the closed one
      expect(second.parts.turn).toContain(
        "kira's open tickets, read from this server as this turn started. This is the record: a summary of earlier turns is your memory, and where they differ this is right.\n- 1 raised, waits for you: \"My datapad for the Legacy quest is gone.\"",
      );
      expect(second.parts.turn).not.toContain("- 2 ");
      expect(second.parts.fixed).not.toContain("open tickets");
      // and kept with the turn as it was given, for the Turns page (#436)
      expect(await store.turnGiven(second.n)).toBe(second.parts.turn);
      await end(second.n, { state: "done", reply: "Ticket 1 is open." });
      // the Game Master works no tickets: its turn is not given them (a name for everyone, so that kira reaches it)
      await store.saveTellName({ name: "Holocron", mode: "gamemaster", access: "everyone", characters: [], on: true, greeting: "", answers: true, limits: limitsOf({}) }, "operator", new Date().toISOString());
      await tell("kira", "hello", "Holocron");
      const gm = (await claim()) as ClaimedTurn;
      expect(gm).toMatchObject({ name: "Holocron", mode: "gamemaster" });
      expect(gm.system).not.toContain("open tickets");
      expect(await store.turnGiven(gm.n)).toBe(gm.parts.turn);
      expect(await store.turnGiven(gm.n)).not.toContain("open tickets");
      await end(gm.n, { state: "done", reply: "Hello." });
    });

    it("two acts of one approved plan side by side make its call once (#410)", async () => {
      const { tell, claim, connect, approvals, sent, store } = await inside();
      await tell("kira", "My datapad is gone.");
      const t = (await claim()) as ClaimedTurn;
      const c = await connect(t);
      await c.call("ticket", { action: "open", text: "datapad gone" });
      await c.call("inspect", { player: "kira" });
      await c.call("ticket", { action: "verify", ticket: 1, text: "No datapad in the inventory." });
      const planned = await c.call("ticket", { action: "plan", ticket: 1, text: "Give it back once.", calls: [GRANT] });
      await approvals.approve(Number(/approval (\d+)/.exec(planned)?.[1]), "operator");
      const both = await Promise.all([c.call("ticket", { action: "act", ticket: 1 }), c.call("ticket", { action: "act", ticket: 1 })]);
      expect(sent("grant")).toHaveLength(1);
      expect(both.filter((x) => x.startsWith("ticket 1: call 1 of 1 ran"))).toHaveLength(1);
      expect(both.filter((x) => /^error: (ticket 1 was changed by another call while this one ran: it is (approved|done) now, and the call was not made|ticket 1 is done: every call of its plan has run)/.test(x))).toHaveLength(1);
      expect(await store.getTicket(1)).toMatchObject({ state: "done", step: 1 });
    });

    it("the catalog lists the game's lair types, experience types and bearings by name, as the forms' selects do (#432)", async () => {
      const { agent } = await inside();
      expect((await agent("catalog", { kind: "lair", query: "bantha" }, "gamemaster")).text).toBe("[lair] 1 match(es); lair types, the tables of datatables/npc_lair/ → world kind=lair lair=<name>\n  bantha_herd");
      expect((await agent("catalog", { kind: "lair", query: "krayt" }, "gamemaster")).text).toBe('(no lair type matches "krayt")');
      // a bearing is the list shipped with the service, each with how the game's tables use it
      expect((await agent("catalog", { kind: "mood", query: "sitting" }, "gamemaster")).text).toContain("  npc_sitting_chair  | a pose");
      expect((await agent("catalog", { kind: "lair", query: "a;b" }, "gamemaster")).text).toMatch(/^error: query: part of the name/);
    });

    it("a place looked up in a turn says how far and which way it is from the asker, worked out by the service (#249)", async () => {
      const { tell, claim, connect, end, agent } = await inside();
      await tell("kira", "How far is the cantina, and which way?");
      const t = (await claim()) as ClaimedTurn;
      // the turn is told to give the computed words, and never to work one out
      expect(t.system).toContain("give that distance and direction as they are. Never work one out yourself, and never guess one.");
      expect(t.system).toContain("use that line as it is. Never work out a distance or a direction yourself");
      const c = await connect(t);
      // kira stands at 3470 -4850 on tatooine (the made-up game's situation): 30 m east and 50 m north is north-east, 58 m
      const said = await c.call("catalog", { kind: "place", query: "tatooine 3500 -4800" });
      expect(said.split("\n")[0]).toBe("[from kira] kira stands on tatooine at x 3470, z -4850, read from the game now. Each place below says how far and which way it is from kira, worked out by this server: give those words as they are, and never work out a distance or a direction yourself.");
      expect(said).toMatch(/^\[place\] tatooine 3500, -4800: .*  \| 58 m north-east of kira$/m);
      await end(t.n, { state: "done", reply: "The spot is 58 m north-east of you." });
      // outside a turn nobody asked: nothing is added
      const plain = await agent("catalog", { kind: "place", query: "tatooine 3500 -4800" }, "gamemaster");
      expect(plain.text).not.toContain("of kira");
      expect(plain.text).toMatch(/^\[place\] tatooine 3500, -4800: /);
    });

    it("a support plan runs without a person under autonomous, inside its list and counts; the rest waits (#144, slice 6)", async () => {
      const { tell, claim, connect, end, store, calls, world, sent, agent, desk } = await inside({ online: ["kira", "testa", "tobin"] });
      const now = () => new Date().toISOString();
      await store.saveContent({ id: "theed-fountain", kind: "place", title: "Theed fountain", summary: "A good spot.", text: "By the fountain.", data: JSON.stringify({ planet: "naboo", x: -4870, z: 4120 }), author: "human" }, "operator", now());
      await store.setContentState("theed-fountain", "approved", "operator", now());
      const WARP = (player: string, x = -4870, z = 4120) => ({ tool: "player", args: { player, action: "warp", scene: "naboo", x, z } });
      const ITEM = (player: string) => ({ tool: "grant", args: { player, kind: "static_item", name: "item_quest_datapad" } });
      /** One turn of Support for a player: a ticket opened, read, verified and planned. Returns what plan said, the turn and its connection. */
      const planIn = async (player: string, planned: Array<{ tool: string; args: Record<string, unknown> }>) => {
        await tell(player, "I am stuck and my datapad is gone.");
        const t = (await claim()) as ClaimedTurn;
        const c = await connect(t);
        const opened = await c.call("ticket", { action: "open", text: "stuck, datapad gone" });
        const n = Number(/^ticket (\d+)/.exec(opened)?.[1]);
        await c.call("inspect", { player });
        await c.call("ticket", { action: "verify", ticket: n, text: "Read the character." });
        const said = await c.call("ticket", { action: "plan", ticket: n, text: "Put it right.", calls: planned });
        return { said, t, c, n };
      };
      const done = async (r: { t: ClaimedTurn; c: { call: (tool: string, args: Record<string, unknown>) => Promise<string> }; n: number }) => {
        await r.c.call("ticket", { action: "close", ticket: r.n, closed_as: "cannot_fix", text: "Closed by the test." });
        await end(r.t.n, { state: "done", reply: "Done." });
      };

      // Off until a person chooses it: under the built-in policy a plan waits, and a saved "none" is read as risky, not autonomous
      await store.setSetting("mode.policy.support", "none", "operator", now());
      const before = await planIn("kira", [WARP("kira")]);
      expect(before.said).toMatch(/waits for a person: approval \d+/);
      await done(before);

      await store.setSetting("mode.policy.support", "autonomous", "operator", now());
      // a warp to a place of the lore and a quest item given back: approved by the mode's autonomy, nobody asked
      const ok = await planIn("kira", [WARP("kira"), ITEM("kira")]);
      expect(ok.said).toContain("is approved by the support mode's autonomy: nobody was asked");
      const unasked = await store.approvals({ unasked: true });
      expect(unasked[0]).toMatchObject({ role: "support", tool: "ticket", ticket: ok.n, state: "done", decidedBy: "the support mode's autonomy", how: "autonomy", turn: ok.t.n });
      // its calls are made one at a time, with nobody behind them; the inventory is read before the item
      expect(await ok.c.call("ticket", { action: "act", ticket: ok.n })).toContain("call 1 of 2 ran");
      expect(calls.filter((x) => x.params.action === "warp").at(-1)?.params).toMatchObject({ player: "kira", scene: "naboo" });
      expect(await ok.c.call("ticket", { action: "act", ticket: ok.n })).toContain("call 2 of 2 ran");
      expect(sent("grant")).toHaveLength(1);
      expect(calls.filter((x) => x.method === "inventory").map((x) => x.params.player)).toEqual(["kira"]);
      await done(ok);

      // the same quest item within 30 days waits for a person, with why
      const again = await planIn("kira", [ITEM("kira")]);
      expect(again.said).toMatch(/waits for a person: approval (\d+)/);
      expect((await store.getApproval(Number(/approval (\d+)/.exec(again.said)?.[1])))?.reason).toContain("it waits because call 1: kira was given item_quest_datapad in the last 30 days: a second one waits for a person");
      await done(again);

      // bare coordinates are not a place the catalog knows, and completing a quest is not on the list
      const coords = await planIn("testa", [WARP("testa", -4700, 4300)]);
      expect(coords.said).toMatch(/waits for a person/);
      expect((await store.getApproval(Number(/approval (\d+)/.exec(coords.said)?.[1])))?.reason).toContain("the warp goes to coordinates that are not a place the catalog knows");
      await done(coords);
      const complete = await planIn("testa", [{ tool: "quest", args: { player: "testa", action: "complete", name: "legacy_head_start" } }]);
      expect((await store.getApproval(Number(/approval (\d+)/.exec(complete.said)?.[1])))?.reason).toContain("quest action=complete is not on the list (completing a quest pays its rewards)");
      await done(complete);
      // a plan naming another character is refused when it is written, under every policy
      const other = await planIn("testa", [WARP("kira")]);
      expect(other.said).toMatch(/^error: the plan was not saved and nobody was asked/);
      await done(other);

      // an item the inventory holds is not given twice: the plan stops before the grant
      world.inventory.set("testa", ["item_quest_datapad"]);
      const holds = await planIn("testa", [ITEM("testa")]);
      expect(holds.said).toContain("approved by the support mode's autonomy");
      expect(await holds.c.call("ticket", { action: "act", ticket: holds.n })).toMatch(/^error: ticket \d+: call 1 of 1 \(.*\) was not made: testa's inventory holds item_quest_datapad now/);
      expect(sent("grant")).toHaveLength(1);
      await done(holds);

      // what is held still waits: a protected character's warp stops at its call, which waits for an approval of its own
      const tobin = await planIn("tobin", [WARP("tobin")]);
      expect(tobin.said).toContain("approved by the support mode's autonomy");
      expect(await tobin.c.call("ticket", { action: "act", ticket: tobin.n })).toContain("did not run: it waits for an approval of its own");
      await done(tobin);

      // three plans for one player in a day: kira has used one, two more run, and the fourth waits
      for (let i = 0; i < 2; i++) {
        const more = await planIn("kira", [{ tool: "player", args: { player: "kira", action: "heal" } }]);
        expect(more.said).toContain("approved by the support mode's autonomy");
        await done(more);
      }
      const fourth = await planIn("kira", [{ tool: "player", args: { player: "kira", action: "heal" } }]);
      expect((await store.getApproval(Number(/approval (\d+)/.exec(fourth.said)?.[1])))?.reason).toContain("3 of 3 plans for kira ran without a person today");
      await done(fourth);

      // paused, everything waits again
      await store.setSetting("autonomy.paused.support", JSON.stringify({ why: "checking" }), "operator", now());
      const paused = await planIn("testa", [{ tool: "player", args: { player: "testa", action: "heal" } }]);
      expect((await store.getApproval(Number(/approval (\d+)/.exec(paused.said)?.[1])))?.reason).toContain("the support mode's autonomy is paused (by operator");
      await done(paused);
      await store.setSetting("autonomy.paused.support", undefined, "operator", now());

      // outside a turn of the runner (Support's own token, no sender) nothing runs alone
      const outside = await agent("ticket", { action: "open", player: "testa", text: "stuck" }, "support");
      const m = Number(/^ticket (\d+)/.exec(outside.text)?.[1]);
      await agent("inspect", { player: "testa" }, "support");
      await agent("ticket", { action: "verify", ticket: m, text: "Read." }, "support");
      const plain = await agent("ticket", { action: "plan", ticket: m, text: "Heal.", calls: [{ tool: "player", args: { player: "testa", action: "heal" } }] }, "support");
      expect((await store.getApproval(Number(/approval (\d+)/.exec(plain.text)?.[1])))?.reason).toContain("a plan runs without a person only in a turn of a name answered here");

      // a turn the game started about testa (a login): its token names her, but nobody asked, as the store keeps the turn (#510)
      expect(await desk.wake({ kind: "game", mode: "support", player: "testa", source: "event:login-testa", text: "testa logged in" })).toMatchObject({ added: true });
      const g = (await claim()) as ClaimedTurn;
      expect(await store.getTurn(g.n)).toMatchObject({ player: "testa", asked: false });
      const gc = await connect(g);
      const k = Number(/^ticket (\d+)/.exec(await gc.call("ticket", { action: "open", text: "stuck" }))?.[1]);
      await gc.call("inspect", { player: "testa" });
      await gc.call("ticket", { action: "verify", ticket: k, text: "Read." });
      const woke = await gc.call("ticket", { action: "plan", ticket: k, text: "Heal.", calls: [{ tool: "player", args: { player: "testa", action: "heal" } }] });
      expect(woke).toMatch(/waits for a person: approval \d+/);
      expect((await store.getApproval(Number(/approval (\d+)/.exec(woke)?.[1])))?.reason).toContain("it waits because the turn was started by the game about testa, not by a tell of theirs");
      await end(g.n, { state: "done", reply: "Noted." });
    });

    it("the review job (#144, slice 7): a run's token opens the reviewer's tools, which change nothing; it drafts from open feedback, names stripped", async () => {
      const { store, runner, base, reviews } = await inside();
      const at = new Date().toISOString();
      await store.openStory({ id: "the-well-0000", player: "kira", title: "The Well", brief: "x" }, at);
      // nothing open: nothing to review
      await expect(reviews.start({}, "operator")).rejects.toThrow("no open feedback for every open feedback: there is nothing to review");
      const one = await store.saveFeedback({ kind: "ticket", subject: "1", name: "Support", mode: "support", verdict: "not_good", text: "It warped kira into a wall.", context: "ticket 1 of kira: stuck", by: "operator" }, at);
      const two = await store.saveFeedback({ kind: "ticket", subject: "2", name: "Support", mode: "support", verdict: "not_good", text: "A warp to coordinates again.", context: "ticket 2: stuck", by: "operator" }, at);
      await store.saveFeedback({ kind: "story", subject: "the-well-0000", verdict: "good", text: "Nice.", context: "story", by: "operator" }, at);
      const run = await reviews.start({ name: "Support" }, "operator");
      expect(run).toMatchObject({ state: "queued", scope: { name: "Support" }, by: "operator" });
      await expect(reviews.start({}, "operator")).rejects.toThrow(`review ${run.n} is queued: one review runs at a time`);

      // the Studio claims it with its key, and gets a token for the reviewer's tools
      expect((await runner("/runner/reviews/claim", {}, "a-guess-of-a-key-that-is-long-enough")).status).toBe(401);
      const claimed = (await (await runner("/runner/reviews/claim", { prompt: "built-in", lessons: [], server: "Made-up Galaxy" })).json()) as { review: { n: number; token: string; about: string } };
      expect(claimed.review).toMatchObject({ n: run.n, about: `Review ${run.n}, asked by operator: 2 open feedback row(s) for the name Support.` });
      expect(claimed.review.token).toMatch(/^swgr_/);
      expect((await runner("/runner/reviews/claim", {})).status).toBe(204);
      const client = new Client({ name: "swg-gamemaster-studio", version: "0.0.0" });
      await client.connect(new StreamableHTTPClientTransport(new URL(base + MCP_PATH), { requestInit: { headers: { authorization: `Bearer ${claimed.review.token}` } } }));
      const call = async (name: string, args: Record<string, unknown>) => ((await client.callTool({ name, arguments: args })) as { content: Array<{ text: string }> }).content.map((c) => c.text).join("\n");
      // its tools: reads and drafts, none that changes the game
      const tools = (await client.listTools()).tools.map((t) => t.name).sort();
      expect(tools).toEqual(["feedback", "guide", "lore", "news", "proposal", "story", "ticket"]);
      for (const t of tools.filter((x) => x !== "ticket" && x !== "story")) expect(changesSomething(t, { action: t === "news" ? "read" : "list" })).toBe(false);
      expect(await call("ticket", { action: "open", player: "kira", text: "x" })).toMatch(/^error: the reviewer role uses ticket with action=read, list only/);
      expect(await call("story", { action: "start", story: "x", player: "kira" })).toMatch(/^error: the reviewer role uses story with action=read, list only/);

      // the run's scope: Support's two rows, not the story's
      const listed = await call("feedback", { action: "list" });
      expect(listed).toContain("2 open feedback row(s) for the name Support");
      expect(listed).not.toContain("Nice.");
      expect(await call("feedback", { action: "read", n: one.n })).toContain("ticket 1 of kira: stuck");
      // a lesson that names a character is refused; one resting on feedback outside the run is refused
      expect(await call("proposal", { action: "lesson", scope: "name:support", text: "Never warp kira to coordinates.", why: "Two walls.", feedback: [one.n, two.n] })).toContain("it names kira, a character this server knows");
      expect(await call("proposal", { action: "lesson", scope: "name:support", text: "Warp to a known place.", why: "Walls.", feedback: [3] })).toContain("feedback 3 is not open feedback of this review");
      const lesson = await call("proposal", { action: "lesson", scope: "name:support", text: "Warp a stuck player to a starport or a good spot, never to coordinates.", why: "Two players were warped into walls.", feedback: [one.n, two.n] });
      expect(lesson).toMatch(/^proposal \d+ drafted: a lesson for name:support/);
      // an issue's text keeps no character's name and not the server's
      const issue = await call("proposal", { action: "issue", title: "Support warps kira into walls on Made-up Galaxy", body: "Feedback says kira and Kira were warped into a wall.", why: "Twice.", feedback: [one.n, two.n] });
      expect(issue).toContain('an issue "Support warps <character> into walls on <server name>"');
      const drafts = await store.listProposals({ run: run.n });
      expect(drafts.find((p) => p.kind === "issue")).toMatchObject({ title: "Support warps <character> into walls on <server name>", text: "Feedback says <character> and <character> were warped into a wall.", state: "draft", feedback: [one.n, two.n] });
      expect(await call("proposal", { action: "prompt", slot: "name:support", text: "You are Support. Warp only to known places.", why: "Walls.", feedback: [one.n] })).toContain("written from the built-in one");
      expect(await call("proposal", { action: "live", slot: "name:support" })).toContain("the built-in prompt is live (version 0)");
      // nothing is live: the lesson is a draft, the feedback still open
      expect(await store.listLessons({ states: ["active"] })).toEqual([]);
      expect((await store.getFeedback(one.n))?.state).toBe("open");

      // the Studio says how it ended; the token dies with it
      expect(await (await runner(`/runner/reviews/${run.n}/end`, { state: "done", summary: "One lesson, one issue, one prompt version.", tokensIn: 900, tokensOut: 300, model: "made-up model" })).json()).toEqual({ n: run.n, state: "done" });
      expect(await store.getReviewRun(run.n)).toMatchObject({ state: "done", summary: "One lesson, one issue, one prompt version.", tokensIn: 900, prompt: "built-in" });
      await expect(call("feedback", { action: "list" })).rejects.toThrow(/401|unauthorized/i);
      await client.close().catch(() => undefined);
      // outside a run, no draft is made
      const again = await reviews.start({}, "operator");
      expect(await reviews.recover()).toBe(0);
      expect(again.state).toBe("queued");
    });

    it("a player's conversation (#217): the Studio's Strands storage keeps its bytes here with its key, and a name's days forget it", async () => {
      const { base, store, desk } = await inside();
      const KEY = "session/support.kira/scopes/agent/support/snapshots/snapshot_latest.json";
      const blob = (q: string, init: RequestInit = {}, key = SECRET) => fetch(`${base}/runner/sessions/blob?${q}`, { ...init, headers: { authorization: `Bearer ${key}` } });
      const k = `key=${encodeURIComponent(KEY)}`;
      expect((await blob(k, {}, "a-guess-of-a-key-that-is-long-enough")).status).toBe(401);
      expect((await blob(k)).status).toBe(404);
      expect((await blob(k, { method: "PUT", headers: { "content-type": "application/json" }, body: '{"data":{"messages":[]},"note":"é"}' })).status).toBe(204);
      const got = await blob(k);
      expect(got.status).toBe(200);
      expect(await got.text()).toBe('{"data":{"messages":[]},"note":"é"}');
      expect(await (await blob(`prefix=${encodeURIComponent("session/support.kira/")}`)).json()).toEqual({ keys: [KEY] });
      expect(await store.sessions({ player: "kira" })).toMatchObject([{ session: "support.kira", name: "support", player: "kira", agent: "support" }]);
      // only the service's own keys, and not too large
      expect((await blob(`key=${encodeURIComponent("context/support.kira/x")}`, { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" })).status).toBe(400);
      expect((await blob(`key=${encodeURIComponent("session/../x/y")}`)).status).toBe(400);
      expect((await blob(`prefix=${encodeURIComponent("session/")}`)).status).toBe(400);
      expect((await blob(k, { method: "PUT", headers: { "content-type": "application/json" }, body: "x".repeat(2 * 1024 * 1024 + 1) })).status).toBe(413);
      expect((await blob(k, { method: "PUT", headers: { "content-type": "application/json" }, body: new Uint8Array([0xff, 0xfe]) })).status).toBe(400);
      expect(await (await blob(k)).text()).toBe('{"data":{"messages":[]},"note":"é"}');
      // a conversation nobody used for the name's days is forgotten by the sweep; a fresh one stays
      await store.saveTellName({ name: "Support", mode: "support", access: "everyone", characters: [], on: true, greeting: "Support here.", answers: true, limits: limitsOf({ keepDays: 3 }) }, "operator", new Date().toISOString());
      await store.putSessionBlob({ key: "session/support.tobin/scopes/agent/support/snapshots/snapshot_latest.json", session: "support.tobin", name: "support", player: "tobin", agent: "support", data: "{}" }, new Date(Date.now() - 4 * 86_400_000).toISOString());
      await desk.sweep();
      expect((await store.sessions({})).map((r) => r.player)).toEqual(["kira"]);
      expect((await blob(k, { method: "DELETE", headers: { "content-type": "application/json" } })).status).toBe(204);
      expect(await store.sessions({})).toEqual([]);
    });

    it("a kept conversation (#217): the claim names the session and the window; a player back after the name's hours is returning and greeted again", async () => {
      const { tell, claim, end, store, told } = await inside();
      const greeted = () => told.filter((x) => x === "Support -> kira: Support here.").length;
      const keep = (updated: string) => store.putSessionBlob({ key: "session/support.kira/scopes/agent/support/snapshots/snapshot_latest.json", session: "support.kira", name: "support", player: "kira", agent: "support", data: "{}" }, updated);
      await tell("Kira", "Hello.");
      const one = (await claim()) as ClaimedTurn;
      expect(one.session).toEqual({ id: "support.kira", agent: "support", keepTurns: 6, summariseAfter: 12, returning: false });
      expect(greeted()).toBe(1);
      await end(one.n, { state: "done", reply: "Hello, kira." });
      // the runner kept the conversation a minute ago: the next turn is the same conversation, and nobody is greeted
      await keep(new Date(Date.now() - 60_000).toISOString());
      await tell("Kira", "Still there?");
      const two = (await claim()) as ClaimedTurn;
      expect(two.session.returning).toBe(false);
      expect(greeted()).toBe(1);
      await end(two.n, { state: "done", reply: "Yes." });
      // three hours later (the name's two hours away): returning, and greeted again
      await keep(new Date(Date.now() - 3 * 3_600_000).toISOString());
      await tell("Kira", "I am back.");
      const three = (await claim()) as ClaimedTurn;
      expect(three.session.returning).toBe(true);
      expect(greeted()).toBe(2);
      await end(three.n, { state: "done", reply: "Welcome back." });
      // the name's own window, from the Agents page; 0 hours: never returning
      await store.saveTellName({ name: "Support", mode: "support", access: "everyone", characters: [], on: true, greeting: "Support here.", answers: true, limits: limitsOf({ keepTurns: 2, summariseAfter: 4, idleHours: 0 }) }, "operator", new Date().toISOString());
      await tell("Kira", "Again.");
      expect(((await claim()) as ClaimedTurn).session).toEqual({ id: "support.kira", agent: "support", keepTurns: 2, summariseAfter: 4, returning: false });
    });

    it("notes about a player (#217): a turn keeps them for its asker and its name only, and the next turn of that name is given them", async () => {
      const { tell, claim, connect, end, store } = await inside();
      await tell("Kira", "Call me Captain from now on, please.");
      const first = (await claim()) as ClaimedTurn;
      expect(first.system).not.toContain("NOTES ABOUT THIS PLAYER");
      const one = await connect(first);
      expect((await one.client.listTools()).tools.map((t) => t.name)).toContain("notes");
      // the asker's, for the turn's name, whatever the model says
      expect(await one.call("notes", { action: "add", player: "tobin", text: "Is a smuggler." })).toBe("error: this turn was started by kira: it keeps notes about kira only");
      expect(await one.call("notes", { action: "add", name: "gm", text: "Prefers to be called Captain." })).toMatch(/^Note (\d+) kept about kira for support: Prefers to be called Captain\.$/);
      expect(await one.call("notes", { action: "add", text: "two\nlines" })).toBe("error: text: one line: a note is one thing about the player");
      const tobins = await store.addPlayerNote({ player: "tobin", name: "support", text: "Tobin's own note.", source: "person", by: "operator" }, "2026-12-16T12:00:00.000Z");
      expect(await one.call("notes", { action: "read", player: "kira" })).toMatch(/^Notes about kira for support \(1 of at most 20\):\n\d+\. Prefers to be called Captain\. \(by Support, \d{4}-\d\d-\d\d\)$/);
      // another character's note is as if it did not exist
      expect(await one.call("notes", { action: "remove", note: tobins.n })).toBe(`error: no note ${tobins.n} about kira for support`);
      expect(await store.playerNotes({ player: "kira" })).toMatchObject([{ player: "kira", name: "support", source: "agent", by: "Support", turn: first.n }]);
      await end(first.n, { state: "done", reply: "Aye, Captain." });
      // the next turn of Support for kira is given the note, in this turn's own part, after the prompt (#286)
      await tell("Kira", "Hello again.");
      const second = (await claim()) as ClaimedTurn;
      expect(second.parts.turn).toMatch(/NOTES ABOUT THIS PLAYER [^\n]*\nAbout kira:\n\d+\. Prefers to be called Captain\. \(by Support, /);
      expect(second.parts.fixed).not.toContain("NOTES ABOUT THIS PLAYER");
      expect(second.system.indexOf("NOTES ABOUT THIS PLAYER")).toBeGreaterThan(second.system.indexOf("HOW YOU WORK"));
      // and the fixed part is what the first turn was given: the same text for every turn of the name
      expect(second.parts.fixed).toBe(first.parts.fixed);
      // twenty at most for one character and one name
      for (let i = 2; i <= 20; i += 1) await store.addPlayerNote({ player: "kira", name: "support", text: `note ${i}`, source: "person", by: "operator" }, "2026-12-16T12:00:00.000Z");
      const two = await connect(second);
      expect(await two.call("notes", { action: "add", text: "One more." })).toBe("error: kira already has 20 notes for support: remove one that no longer holds (notes action=remove) before you add another");
    });

    it("a stopped turn's next call is refused, its player is told, and the runner's late answer is not sent", async () => {
      const { tell, claim, connect, end, told, desk, store } = await inside();
      await tell("kira", "I am stuck in a wall.");
      const t = (await claim()) as ClaimedTurn;
      const c = await connect(t);
      expect(await c.call("inspect", { player: "kira" })).not.toMatch(/^error/);
      await desk.stop(t.n, "operator");
      expect(told.at(-1)).toBe("Support -> kira: A person stopped me while I was working on that. What was already done stays done; ask me again if you still need it.");
      await expect(c.call("inspect", { player: "kira" })).rejects.toThrow(/401|unauthorized/i);
      expect(await end(t.n, { state: "done", reply: "You are free now." })).toEqual({ n: t.n, state: "stopped" });
      expect(told.filter((l) => l.includes("You are free now"))).toEqual([]);
      expect(await store.getTurn(t.n)).toMatchObject({ state: "stopped", stoppedBy: "operator", why: "stopped by operator" });
    });

    it("holds its limits: calls, the player's turns in a day, one lane at a time, an agent that is off, an offline player", async () => {
      const { tell, claim, connect, end, told, store, agents } = await inside({ limits: { calls: 2, perDay: 2 }, online: ["kira"] });
      await tell("kira", "first");
      // what she writes while it waits is answered together
      await tell("kira", "second");
      const t = (await claim()) as ClaimedTurn;
      expect(t.text).toBe("first\n\nsecond");
      expect((await store.getTurn(t.n))?.tells).toHaveLength(2);
      const c = await connect(t);
      await c.call("inspect", { player: "kira" });
      await c.call("inspect", { player: "kira" });
      expect(await c.call("inspect", { player: "kira" })).toBe(`error: turn ${t.n} has made its 2 tool calls, and it is over: this call was not made`);
      expect(await store.getTurn(t.n)).toMatchObject({ state: "over_limit", calls: 3 });
      expect(told.at(-1)).toMatch(/^Support -> kira: I had to stop/);
      expect(await end(t.n, { state: "done", reply: "late" })).toMatchObject({ state: "over_limit" });

      // tobin is offline when his answer is ready: it is kept, and not sent
      await tell("tobin", "where is the cantina?");
      const u = (await claim()) as ClaimedTurn;
      await end(u.n, { state: "done", reply: "In the north of the town." });
      expect(await store.getTurn(u.n)).toMatchObject({ state: "undelivered", reply: "In the north of the town." });
      expect(told.filter((l) => l.includes("north of the town"))).toEqual([]);

      // the model or its key failed: the player hears that Support cannot answer, the page says why
      await tell("kira", "third");
      const f = (await claim()) as ClaimedTurn;
      await end(f.n, { state: "failed", why: "Anthropic (Claude) has no API key: add one on the Settings page" });
      expect(told.at(-1)).toBe("Support -> kira: Support cannot answer right now. A person can see what went wrong. Try again later, or ask a person.");
      expect(await store.getTurn(f.n)).toMatchObject({ state: "failed", why: "Anthropic (Claude) has no API key: add one on the Settings page" });

      // her fourth turn today is not queued: she is told, once
      await tell("kira", "fourth");
      expect(told.at(-1)).toBe("Support -> kira: You have asked Support a lot today. Come back tomorrow, or ask a person.");
      expect(await claim()).toBeUndefined();

      // Support's agent switched off: nothing is queued for it, and the player hears it is not available
      const support = (await agents.list()).find((a) => a.defined === "support")!;
      await agents.setOn(support.id, false, "operator");
      await tell("testa", "help");
      expect((await store.turns({ player: "testa" })).length).toBe(0);
    });

    it("a member of the team tells GM: one Game Master does her request and her story; another character's request is refused by the rule, and a player's tell to GM is refused (#510)", async () => {
      const { tell, claim, connect, end, told, store, calls, teamGm } = await inside({ admins: ["mira"], online: ["mira", "kira"] });
      await teamGm();
      // mira's account is in the game's admin table: her tell to GM is a turn of the Game Master, the Sandbox merged in
      await tell("Mira", "teleport me to Theed", "GM");
      const t = (await claim()) as ClaimedTurn;
      expect(t).toMatchObject({ name: "GM", mode: "gamemaster", player: "mira", agent: "Game master" });
      expect(t.system).toContain("You are the game master on <server name>");
      const c = await connect(t);
      const tools = (await c.client.listTools()).tools.map((x) => x.name);
      // the requests and the stories, in one turn of one agent
      expect(tools).toEqual(expect.arrayContaining(["player", "grant", "spawn", "inspect", "chronicle", "story", "scene", "world"]));
      for (const code of ["eval", "sql", "console", "restart"]) expect(tools).not.toContain(code);
      // her own teleport is made: under this server's rules (as before rulesets) the team may ask for themselves
      const warp = { action: "warp", scene: "naboo", x: -4856, z: 4162 };
      expect(await c.call("player", { player: "mira", ...warp })).not.toMatch(/^error/);
      expect(calls.filter((x) => x.params.action === "warp").map((x) => x.params.player)).toEqual(["mira"]);
      // and a quest for her, as the Game Master always wrote
      const quest = { player: "mira", action: "create", title: "A small job", text: "x", tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "x", message: "Hello." }] };
      expect(await c.call("chronicle", quest)).toContain("accepted");
      // the same request for another character is refused by the service with the rule named, and nothing reaches the game
      expect(await c.call("player", { player: "kira", ...warp })).toBe('error: this turn was started by mira, and it acts on mira only: player for kira touches another player, and the rule "What a player may ask that touches another player" (Nobody) of this server\'s ruleset (Custom) lets nobody ask for it. It is refused, and not kept for approval');
      expect(await c.call("spawn", { player: "kira", mobile: "kreetle" })).toMatch(/^error: this turn was started by mira, and it acts on mira only/);
      expect(calls.filter((x) => x.params.action === "warp")).toHaveLength(1);
      expect(await store.approvals({})).toEqual([]);
      await end(t.n, { state: "done", reply: "You are in Theed." });
      expect(told.at(-1)).toBe("GM -> mira: You are in Theed.");
      // a player's tell to GM is refused, and starts nothing
      await tell("kira", "teleport me to Theed", "GM");
      expect((await store.tells({ from: "kira" }))[0]).toMatchObject({ to: "GM", decision: "refused", reason: "not_allowed", note: "GM answers the game's admins only, and kira is not one" });
      expect(told.at(-1)).toBe("GM -> kira: GM answers the server's team only.");
      expect(await claim()).toBeUndefined();
      // Writer, kept from before #327 and switched off by migration 37: it is an external agent (#510), and the sender is told where it is reached
      await store.saveTellName({ name: "Writer", mode: "author", access: "staff", characters: [], on: false, greeting: "", answers: true, limits: limitsOf({}) }, "upgrade", new Date().toISOString());
      await tell("mira", "draft a theme about a spice shortage", "Writer");
      expect((await store.tells({ from: "mira" }))[0]).toMatchObject({ to: "Writer", decision: "refused", reason: "external" });
      expect(told.at(-1)).toBe("Writer -> mira: Writer is not in the game: Writer works in this server's web application (the Writers' room), with the people who write the world.");
      expect(await claim()).toBeUndefined();
      // switched on in the store by hand, the runner still runs no turn as the Writer: it is not inside
      await store.saveTellName({ name: "Writer", mode: "author", access: "staff", characters: [], on: true, greeting: "", answers: true, limits: limitsOf({}) }, "operator", new Date().toISOString());
      await tell("mira", "draft another", "Writer");
      expect(await claim()).toBeUndefined();
    });

    it("an answer in a window keeps who asked from the store: it continues a tell's turn with its requests, and a game-started turn's with none (#510)", async () => {
      const { tell, claim, connect, end, store, calls, desk, wakes, teamGm } = await inside({ admins: ["mira"], online: ["mira", "kira"], game: { ruleset: "testing", protectedCharacters: ["Mira"], noWindow: false } });
      await teamGm();
      const warp = { player: "mira", action: "warp", scene: "naboo", x: -4856, z: 4162 };
      // Mira's tell opens a yes-or-no window, then her answer continues her own request.
      await tell("Mira", "take me somewhere", "GM");
      const t = (await claim()) as ClaimedTurn;
      expect(await store.getTurn(t.n)).toMatchObject({ kind: "tell", asked: true });
      const question = await (await connect(t)).call("ask", { player: "mira", kind: "yesno", text: "Go to Theed?" });
      const id = /^question (qa-\S+) is open/.exec(question)?.[1];
      expect(id, question).toBeDefined();
      await end(t.n, { state: "done", reply: "Go to Theed?" });
      expect(await wakes([line({ type: "answer", id, player: "Mira", answer: "yes" })])).toBe(1);
      const a = (await claim()) as ClaimedTurn;
      expect(a).toMatchObject({ kind: "answer", name: "GM", player: "mira" });
      // the answer's turn is asked, read back from the store: her request is made
      expect(await store.getTurn(a.n)).toMatchObject({ asked: true });
      expect(await (await connect(a)).call("player", warp)).not.toMatch(/^error|waiting for approval/);
      expect(calls.filter((x) => x.params.action === "warp").map((x) => x.params.player)).toEqual(["mira"]);
      await end(a.n, { state: "done", reply: "You are in Theed." });

      // a turn the game started about mira opens a window; her answer continues a turn nobody asked: no request
      expect(await desk.wake({ kind: "story", mode: "gamemaster", player: "mira", source: "event:returned-mira", text: "mira is back" })).toMatchObject({ added: true });
      const g = (await claim()) as ClaimedTurn;
      expect(await store.getTurn(g.n)).toMatchObject({ kind: "story", asked: false });
      await end(g.n, { state: "done", reply: "Welcome back." });
      await store.kvSet("ask:qa-where-2", JSON.stringify({ id: "qa-where-2", player: "mira", turn: g.n, purpose: "agent" }));
      expect(await wakes([line({ type: "answer", id: "qa-where-2", player: "Mira", answer: "Theed" })])).toBe(1);
      const b = (await claim()) as ClaimedTurn;
      expect(b).toMatchObject({ kind: "answer", name: "GM", player: "mira" });
      expect(await store.getTurn(b.n)).toMatchObject({ asked: false });
      expect(await (await connect(b)).call("player", warp)).toMatch(/^error: player action=warp is a request a player makes for a character, and this turn was started by the game about mira, not by a tell of theirs: nobody asked, so it is refused, and not kept for approval/);
      expect(calls.filter((x) => x.params.action === "warp")).toHaveLength(1);
      expect(await store.approvals({})).toEqual([]);
      await end(b.n, { state: "done", reply: "Nothing." });
    });

    it("a restart ends a running turn as interrupted and tells its player; a turn nobody claims expires", async () => {
      const { tell, claim, connect, told, desk, store } = await inside();
      await tell("kira", "hello?");
      const t = (await claim()) as ClaimedTurn;
      const c = await connect(t);
      // the service stopped while it ran: at the next start it is not run again
      expect(await desk.recover()).toBe(1);
      expect(await store.getTurn(t.n)).toMatchObject({ state: "interrupted" });
      expect(told.at(-1)).toBe("Support -> kira: I was interrupted. What I was doing may be half done: ask me again.");
      await expect(c.call("inspect", { player: "kira" })).rejects.toThrow(/401|unauthorized/i);
      // tobin's tell waits, and no runner comes for ten minutes
      await tell("tobin", "anyone there?");
      const queued = (await store.turns({ state: "queued" }))[0]!;
      const later = createTurnDesk({ store: async () => store, agentOf: async () => undefined, view: () => undefined, prompt: () => "", sendTell: async () => undefined, now: () => Date.parse(queued.created) + 11 * 60_000 });
      await later.sweep();
      expect(await store.getTurn(queued.n)).toMatchObject({ state: "expired" });
    });
  });

  describe("support tickets: verify, plan, approve, act, confirm, close", () => {
    const GRANT = { tool: "grant", args: { player: "kira", kind: "static_item", name: "item_quest_datapad" } };
    const WORDS = "I lost the datapad for the Legacy quest when I died and now I cannot hand it in.";

    /** The support agent over the made-up game. Its calls go through the support role's view, so the role's limits apply. */
    async function desk(storyFile?: string, more: Record<string, unknown> = {}) {
      // The game of these tests is from before the bridge could open a window: the player is asked by tell.
      // With a bridge that can ask, the question is a window: "the verbs of bridge 1, through the roles and the ticket desk".
      // the made-up game opens no window here (more.noWindow): a ticket's question goes by tell, unless a test says
      const s = await service(storyFile, { noWindow: true, ...more });
      /** One call of the support agent; the activity log has it before the next one is made. */
      const support = async (name: string, args: Record<string, unknown>) => {
        const done = await s.agent(name, args, "support");
        await s.log();
        return done;
      };
      const ticket = async (args: Record<string, unknown>) => (await support("ticket", args)).text;
      /** A ticket for kira's lost datapad, verified by reading. */
      const verified = async () => {
        const n = Number(/^ticket (\d+) opened/.exec(await ticket({ action: "open", player: "kira", text: WORDS }))?.[1]);
        await support("inspect", { player: "kira" });
        await support("quest", { player: "kira", action: "status", name: "legacy_head_start" });
        await ticket({ action: "verify", ticket: n, text: "legacy_head_start is active. The inventory holds no item_quest_datapad." });
        return n;
      };
      return { ...s, support, ticket, verified };
    }

    it("a tool switched off for Support (#427): a plan that names it is refused when it is written, and a plan written before stops at that call", async () => {
      const { ticket, support, verified, approvals, store, sent } = await desk();
      const off = (names: string[]) => store.setSetting("agent.tools.off.support", names.length ? JSON.stringify(names) : undefined, "operator", new Date().toISOString());
      const n = await verified();
      await off(["grant"]);
      const refused = "the tool grant is switched off for this agent on this server (Rules). Nothing was done, and it is not kept for approval";
      expect(await ticket({ action: "plan", ticket: n, text: "Give it back.", calls: [GRANT] })).toBe(`error: the plan was not saved and nobody was asked. Call 1 (grant player=kira kind=static_item name=item_quest_datapad): ${refused}`);
      expect(await store.approvals({})).toEqual([]);
      expect((await store.getTicket(n))?.state).toBe("verified");
      // what stays on is as before: a read, and the ticket itself
      expect((await support("inspect", { player: "kira" })).isError).toBe(false);

      // switched back on, the plan is written and a person approves it
      await off([]);
      const waits = await ticket({ action: "plan", ticket: n, text: "Give the quest's datapad back, once.", calls: [GRANT] });
      const approval = Number(/approval (\d+)/.exec(waits)?.[1]);
      expect((await approvals.approve(approval, "operator")).state).toBe("done");
      expect((await store.getTicket(n))?.state).toBe("approved");

      // switched off after the approval: the approved plan stops at that call, and nothing reaches the game
      await off(["grant"]);
      const stopped = await ticket({ action: "act", ticket: n });
      expect(stopped).toContain(`call 1 of 1 (grant player=kira kind=static_item name=item_quest_datapad) failed, and the plan stops here. It answered: ${refused}`);
      expect(sent("grant")).toEqual([]);
      const entry = (await store.ticketEntries(n)).filter((e) => e.kind === "call").at(-1);
      expect(JSON.parse(entry?.data ?? "{}")).toMatchObject({ tool: "grant", ok: false, result: `error: ${refused}` });

      // back on: act makes the same call once more
      await off([]);
      expect(await ticket({ action: "act", ticket: n })).toMatch(/call 1 of 1 ran: grant player=kira kind=static_item name=item_quest_datapad/);
      expect(sent("grant")).toHaveLength(1);
    });

    it("a report of a lost quest item becomes a ticket, is fixed after a person's approval, and reads as a complete record", async () => {
      const { ticket, support, approvals, store, sent, log } = await desk();
      // raised: who, and what they say is wrong, in their words
      const opened = await ticket({ action: "open", player: "Kira", text: WORDS });
      expect(opened).toMatch(/^ticket 1 opened for kira: "I lost the datapad for the Legacy quest/);
      expect(opened).toContain("Next: verify by reading");
      expect(await store.getTicket(1)).toMatchObject({ id: 1, player: "kira", words: WORDS, state: "raised", role: "support", client: "openclaw", verified: "no", step: 0 });

      // no plan before something was verified, and nothing is "verified" that was not read
      expect(await ticket({ action: "plan", ticket: 1, text: "Give it back.", calls: [GRANT] })).toMatch(/^error: ticket 1 is raised: nothing was verified yet/);
      expect(await ticket({ action: "verify", ticket: 1, text: "The datapad is gone." })).toMatch(/^error: nothing was read since ticket 1's last entry, so there is nothing to record as verified\. Read kira's state first/);

      // verified: the reads made for this player are kept with what was found; another character's read is not
      await support("inspect", { player: "kira" });
      await support("quest", { player: "kira", action: "status", name: "legacy_head_start" });
      await support("inspect", { player: "tobin" });
      await support("tell", { to: "kira", text: "I am looking at your quest now." });
      const found = await ticket({ action: "verify", ticket: 1, text: "legacy_head_start is active. The inventory holds no item_quest_datapad." });
      expect(found).toMatch(/^ticket 1: what you found is recorded; 2 read call\(s\) are kept with it \(inspect, quest\)\./);
      expect(found).toContain("Next: if something is to be put right, write the plan");
      const reads = JSON.parse((await store.ticketEntries(1)).find((e) => e.kind === "verified")?.data ?? "{}") as { calls: Array<{ tool: string; args: string; ok: boolean }> };
      expect(reads.calls.map((c) => [c.tool, c.args, c.ok])).toEqual([
        ["inspect", '{"player":"kira"}', true],
        ["quest", '{"player":"kira","action":"status","name":"legacy_head_start"}', true],
      ]);
      // and the activity log says which ticket they belong to
      expect((await store.calls({ ticket: 1, limit: 50 })).filter((c) => c.tool !== "ticket").map((c) => [c.tool, c.player]).reverse()).toEqual([["inspect", "kira"], ["quest", "kira"]]);

      // a plan that holds a call the role may not make is refused when it is written, with the reason
      const credits = await ticket({ action: "plan", ticket: 1, text: "Give it back, and something for her trouble.", calls: [GRANT, { tool: "grant", args: { player: "kira", kind: "credits", count: 5000 } }] });
      expect(credits).toBe("error: the plan was not saved and nobody was asked. Call 2 (grant player=kira kind=credits count=5000): the support role uses grant with kind=static_item, template only; kind=credits is not this role's, and no approval changes that");
      const plan = (calls: unknown[]) => ticket({ action: "plan", ticket: 1, text: "Put it right.", calls });
      expect(await plan([{ tool: "grant", args: { player: "kira", kind: "static_item", name: "weapon_rifle_02_01" } }])).toContain("Call 1 (grant player=kira kind=static_item name=weapon_rifle_02_01): the support role gives quest items only: no ground quest's task puts weapon_rifle_02_01 into the inventory");
      expect(await plan([{ tool: "grant", args: { ...GRANT.args, count: 3 } }])).toContain("the support role gives one quest item at a time: count must be 1");
      // which items the quest gives is read from its tables, by its name or by the title the player said (issue #339)
      const items = (await support("catalog", { kind: "quest_item", query: "The Lost Datapad" })).text;
      expect(items).toContain('quest/lost_datapad ("The Lost Datapad")');
      expect(items).toContain("task 1 (give_item): puts item_quest_datapad into the inventory when the task starts. A quest item: support may give it back, one (grant kind=static_item name=item_quest_datapad).");
      expect(items).toContain("when the quest is completed: pays item_reward_medal_01 as a reward. Not a quest item: support does not give it back.");
      // a quest's reward is not a quest item, and something found in the world was never kept
      expect(await plan([{ tool: "grant", args: { player: "kira", kind: "static_item", name: "item_reward_medal_01" } }])).toContain("the support role gives quest items only: no ground quest's task puts item_reward_medal_01 into the inventory");
      expect(await plan([{ tool: "grant", args: { player: "kira", kind: "template", name: "object/tangible/quest/speeder_wiring.iff" } }])).toContain("no ground quest's task puts object/tangible/quest/speeder_wiring.iff into the inventory");
      expect(await plan([{ tool: "player", args: { player: "kira", action: "kill" } }])).toContain("action=kill is not this role's");
      expect(await plan([{ tool: "eval", args: { player: "kira", code: 'return "x";' } }])).toContain("Call 1 (eval player=kira code=\"return \\\"x\\\";\"): the support role has no tool eval");
      // only for the ticket's player, only calls that change something, only whole calls
      expect(await plan([{ tool: "grant", args: { ...GRANT.args, player: "tobin" } }])).toContain("a ticket's plan acts on the ticket's player (kira) and on nobody else: this call names tobin");
      expect(await plan([{ tool: "inspect", args: { player: "kira" } }])).toContain("it changes nothing. Read now, without a plan");
      expect(await plan([{ tool: "quest", args: { player: "kira" } }])).toContain("it lacks action, which quest needs");
      expect(await plan([{ tool: "grant", args: { ...GRANT.args, confirmed_by_owner: true } }])).toContain("grant has no argument confirmed_by_owner");
      expect(await plan([{ tool: "ticket", args: { action: "close", ticket: 1 } }])).toContain("a plan lists the calls that put the game right");
      expect(await plan([])).toMatch(/^error: calls: the exact tool calls of the fix/);
      expect(await store.approvals({})).toEqual([]);
      expect((await store.getTicket(1))?.state).toBe("verified");

      // a good plan waits for a person, as one approval
      const waits = await ticket({ action: "plan", ticket: 1, text: "Give the quest's datapad back, once: the quest is active and the item it gave is gone.", calls: [GRANT] });
      expect(waits).toMatch(/^ticket 1: the plan \(1 call\(s\)\) waits for a person: approval \d+, on the Approvals page and on the ticket's page of the web application\. Nothing was done and nothing was sent to the game\.\n1\. grant player=kira kind=static_item name=item_quest_datapad\nTell the player that a person is being asked/);
      const approval = Number(/approval (\d+)/.exec(waits)?.[1]);
      expect(await store.approvals({})).toMatchObject([{ id: approval, state: "waiting", role: "support", client: "openclaw", tool: "ticket", ticket: 1, args: JSON.stringify({ ticket: 1, calls: [GRANT] }) }]);
      expect((await store.getApproval(approval))?.reason).toBe("the plan of support ticket 1 for kira: Give the quest's datapad back, once: the quest is active and the item it gave is gone.");
      expect(await store.getTicket(1)).toMatchObject({ state: "planned", approval, plan: JSON.stringify([GRANT]) });
      // the agent reads how it stands, with its own approvals too
      expect((await support("approval", { action: "read", id: approval })).text).toContain(`This is the plan of ticket 1, not one call`);

      // nothing can be done before the plan is approved
      expect(await ticket({ action: "act", ticket: 1 })).toMatch(/^error: ticket 1 is planned: its plan waits for a person \(approval \d+\), and nothing is done before it is approved/);
      expect((await support("grant", GRANT.args)).text).toMatch(/^error: the support role changes the game only through a ticket/);
      expect(await plan([GRANT])).toMatch(/^error: ticket 1 is planned: a plan already waits for a person/);
      expect(sent("grant")).toEqual([]);

      // a person approves the plan as a whole: nothing runs by that
      const decided = await approvals.approve(approval, "operator");
      expect(decided).toMatchObject({ state: "done", decidedBy: "operator", ticket: 1 });
      expect(decided.result).toBe("The plan of ticket 1 (1 call) is approved. Nothing has run yet: the agent that works the ticket makes the calls one at a time, exactly as they stand here, and the ticket shows each.");
      expect((await store.getTicket(1))?.state).toBe("approved");
      expect(sent("grant")).toEqual([]);

      // an unplanned call is still refused; act makes exactly the planned one
      expect((await support("quest", { player: "kira", action: "complete", name: "legacy_head_start" })).text).toMatch(/^error: the support role changes the game only through a ticket, and this call is not the next call of a ticket's approved plan/);
      expect((await support("grant", GRANT.args)).text).toMatch(/^error: the support role changes the game only through a ticket/);
      expect(sent("grant")).toEqual([]);
      const ran = await ticket({ action: "act", ticket: 1 });
      expect(ran).toMatch(/^ticket 1: call 1 of 1 ran: grant player=kira kind=static_item name=item_quest_datapad\n/);
      expect(ran).toContain("accepted");
      expect(ran).toContain("Every call of the plan has run. Next: check by reading that the fix is there, then ask the player");
      expect(sent("grant").map((c) => c.params)).toMatchObject([{ player: "kira", kind: "static_item", name: "item_quest_datapad" }]);
      expect(await ticket({ action: "act", ticket: 1 })).toMatch(/^error: ticket 1 is done: every call of its plan has run\. Nothing else is done without a new plan/);
      expect(sent("grant")).toHaveLength(1);
      // the call is in the activity log as the support role's, with the ticket and who approved
      const grant = (await log()).find((c) => c.tool === "grant" && !c.isError);
      expect(grant).toMatchObject({ role: "support", ticket: 1, player: "kira" });
      expect(grant?.result).toMatch(new RegExp(`^\\[approval ${approval}: approved by operator\\] `));

      // not closed as fixed before the player was asked
      expect(await ticket({ action: "close", ticket: 1, closed_as: "fixed", text: "The datapad was given back." })).toMatch(/^error: ticket 1 is done: it cannot be closed as fixed before the player was asked/);
      expect(await ticket({ action: "confirm", ticket: 1, fixed: true, text: "yes" })).toMatch(/^error: ticket 1 is done: the player was not asked/);
      await support("inspect", { player: "kira" });
      expect(await ticket({ action: "verify", ticket: 1, text: "The datapad is in the inventory again." })).toContain("1 read call(s) are kept with it (inspect)");
      const tells = sent("tell").length;
      const asked = await ticket({ action: "ask", ticket: 1 });
      expect(asked).toMatch(/^ticket 1: kira was asked by tell whether it is fixed\. The ticket waits for them\.\nNext: the player was asked\. Their answer is their next tell to you/);
      expect(sent("tell").slice(tells).map((c) => c.params)).toMatchObject([{ text: "About your report (ticket 1): we have made a change for you. Is it fixed now? Please answer yes or no, and say what is still wrong if it is not." }]);
      expect((await ticket({ action: "list" })).split("\n")[1]).toMatch(/^1 done \(the player was asked\), kira, opened /);
      expect(await ticket({ action: "close", ticket: 1, closed_as: "fixed", text: "The datapad was given back." })).toContain("the player was asked and has not answered");
      // the answer arrives as the player's next tell, and the agent records it with their words
      expect(await ticket({ action: "confirm", ticket: 1, fixed: true, text: "yes, got it, thanks" })).toMatch(/^ticket 1: the player's answer is recorded: it is fixed\.\nNext: close it/);
      const summary = "kira lost the datapad of legacy_head_start when she died. The quest was active and her inventory did not hold the item. One datapad was given back after approval, and she confirmed she has it.";
      expect(await ticket({ action: "close", ticket: 1, closed_as: "fixed", text: summary })).toBe("ticket 1 closed as fixed. ticket action=read ticket=1 shows the whole record.");
      expect(await store.getTicket(1)).toMatchObject({ state: "closed", closedAs: "fixed", fixed: true, summary, step: 1 });

      // the closed ticket reads as a complete record
      const record = await ticket({ action: "read", ticket: 1 });
      const lines = record.split("\n").map((l) => l.replace(/^ {2}\S+ /, "  "));
      expect(lines[0]).toMatch(/^ticket 1 \(closed as fixed\) for kira, opened \S+ by support\/openclaw$/);
      expect(lines[1]).toBe(`They said: "${WORDS}"`);
      expect(lines.filter((l) => /^ {2}\S/.test(l))).toEqual([
        "  raised by support",
        "  verified by support: legacy_head_start is active. The inventory holds no item_quest_datapad.",
        "  plan by support: Give the quest's datapad back, once: the quest is active and the item it gave is gone.",
        `  approved by operator: approval ${approval}`,
        "  call 1 of 1 ran: grant player=kira kind=static_item name=item_quest_datapad",
        "  verified by support: The datapad is in the inventory again.",
        '  the player was asked by support: "About your report (ticket 1): we have made a change for you. Is it fixed now? Please answer yes or no, and say what is still wrong if it is not."',
        '  the player says it is fixed: "yes, got it, thanks"',
        `  closed as fixed by support: ${summary}`,
      ]);
      expect(record).toContain('      read: quest {"player":"kira","action":"status","name":"legacy_head_start"} ok');
      expect(record).toContain("      1. grant player=kira kind=static_item name=item_quest_datapad");
      expect(record).toMatch(/^ {6}answered: .*accepted/m);
      expect(lines.at(-1)).toBe("It is closed: nothing more is done on it.");
      // and nothing more is done on it
      expect(await ticket({ action: "act", ticket: 1 })).toMatch(/^error: ticket 1 is closed as fixed: nothing more is done on it/);
      expect(await ticket({ action: "list" })).toBe("no open tickets.");
      expect(await ticket({ action: "list", status: "closed", player: "kira" })).toMatch(/^1 ticket\(s\), newest first:\n1 closed as fixed, kira/);
    });

    it("a restart in the middle keeps everything: the ticket, what was verified, the waiting plan, the approval, the calls made", async () => {
      const storyFile = join(mkdtempSync(join(tmpdir(), "tickets-")), "stories.db");
      const first = await desk(storyFile);
      const n = await first.verified();
      const waits = await first.ticket({ action: "plan", ticket: n, text: "Give the datapad back, and bring her back to the hand-in.", calls: [GRANT, { tool: "player", args: { player: "kira", action: "warp", scene: "tatooine", x: 3500, z: -4800 } }] });
      const approval = Number(/approval (\d+)/.exec(waits)?.[1]);
      // it is in the database, not in the process
      const disk = await openStore({ file: storyFile });
      expect(await disk.getTicket(n)).toMatchObject({ player: "kira", state: "planned", approval, words: WORDS });
      expect((await disk.ticketEntries(n)).map((e) => e.kind)).toEqual(["raised", "verified", "plan"]);
      await disk.close();

      // a new service on the same store: the plan still waits, and a person approves it there
      const second = await desk(storyFile);
      expect(await second.ticket({ action: "read", ticket: n })).toContain(`Next: wait. A person decides the plan (approval ${approval}).`);
      expect(await second.ticket({ action: "act", ticket: n })).toMatch(/nothing is done before it is approved/);
      expect((await second.approvals.approve(approval, "operator")).state).toBe("done");
      expect(await second.ticket({ action: "act", ticket: n })).toMatch(new RegExp(`^ticket ${n}: call 1 of 2 ran: grant player=kira kind=static_item name=item_quest_datapad\\n`));
      expect(second.sent("grant")).toHaveLength(1);

      // stopped again between the plan's two calls: the next service makes the second call, and not the first again
      const third = await desk(storyFile);
      expect(await third.store.getTicket(n)).toMatchObject({ state: "approved", step: 1 });
      expect(await third.ticket({ action: "read", ticket: n })).toContain(`Next: ticket action=act ticket=${n} runs call 2 of 2, exactly as planned.`);
      expect(await third.ticket({ action: "act", ticket: n })).toMatch(new RegExp(`^ticket ${n}: call 2 of 2 ran: player player=kira action=warp scene=tatooine x=3500 z=-4800\\n`));
      expect(third.sent("grant")).toEqual([]);
      expect(await third.ticket({ action: "ask", ticket: n, text: "Your datapad is back and you stand at the hand-in. Is it fixed?" })).toContain("kira was asked by tell");

      // and the player's answer is recorded by a service that never saw the question
      const fourth = await desk(storyFile);
      expect(await fourth.store.getTicket(n)).toMatchObject({ state: "done", step: 2 });
      expect((await fourth.store.getTicket(n))?.asked).toBeTruthy();
      expect(await fourth.ticket({ action: "confirm", ticket: n, fixed: true, text: "yes" })).toContain("it is fixed");
      expect(await fourth.ticket({ action: "close", ticket: n, closed_as: "fixed", text: "The datapad was lost; it was given back once and she was moved to the hand-in. She confirmed." })).toContain("closed as fixed");
      expect((await fourth.store.ticketEntries(n)).map((e) => e.kind)).toEqual(["raised", "verified", "plan", "approved", "call", "call", "asked", "confirmed", "closed"]);
      expect((await fourth.store.calls({ ticket: n, limit: 100 })).filter((c) => c.tool !== "ticket" && !c.isError).map((c) => c.tool).reverse()).toEqual(["inspect", "quest", "grant", "player", "tell"]);
    });

    it("a refused plan does nothing, one nobody decides expires, and closing a ticket withdraws a plan that waits", async () => {
      const { ticket, verified, approvals, store, sent, tickets } = await desk();
      const n = await verified();
      const first = Number(/approval (\d+)/.exec(await ticket({ action: "plan", ticket: n, text: "Give the datapad back.", calls: [GRANT] }))?.[1]);
      await approvals.refuse(first, "operator", "She has the datapad in her bank.");
      expect(await store.getTicket(n)).toMatchObject({ state: "refused" });
      expect(await ticket({ action: "act", ticket: n })).toMatch(/^error: ticket \d+ is refused: its plan was refused, so nothing of it is done/);
      expect(await ticket({ action: "read", ticket: n })).toContain("refused by operator: She has the datapad in her bank.");
      // another plan can be written; nobody decides it in time
      const second = Number(/approval (\d+)/.exec(await ticket({ action: "plan", ticket: n, text: "Complete the step instead.", calls: [{ tool: "quest", args: { player: "kira", action: "complete", name: "legacy_head_start" } }] }))?.[1]);
      expect(second).toBeGreaterThan(first);
      tick += 25 * 60 * 60 * 1000;
      expect(await tickets.sweep()).toBe(1);
      expect(await store.getTicket(n)).toMatchObject({ state: "verified" });
      expect((await store.getTicket(n))?.approval).toBeUndefined();
      expect((await store.getApproval(second))?.state).toBe("expired");
      expect(await ticket({ action: "read", ticket: n })).toContain(`expired by nobody: nobody decided approval ${second} before`);
      await expect(approvals.approve(second, "operator")).rejects.toThrow(/is expired, not waiting/);
      // a third plan waits; the ticket is closed, and its plan can no longer be approved
      const third = Number(/approval (\d+)/.exec(await ticket({ action: "plan", ticket: n, text: "Give the datapad back.", calls: [GRANT] }))?.[1]);
      expect(await ticket({ action: "close", ticket: n, closed_as: "cannot_fix", text: "Two plans were not approved. The player was told to look in her bank." })).toContain("closed as cannot fix. Its plan was withdrawn: it will not be approved.");
      expect(await store.getApproval(third)).toMatchObject({ state: "refused", result: `ticket ${n} was closed before its plan was decided` });
      await expect(approvals.approve(third, "operator")).rejects.toThrow(/is refused, not waiting/);
      expect([...sent("grant"), ...sent("quest").filter((c) => c.params.action === "complete")]).toEqual([]);
    });

    it("what cannot be verified is said so, a person's own plan needs nobody else, and the developer mode follows its policy", async () => {
      const { ticket, agent, operator, tickets, store, sent, log } = await desk();
      // a claim nothing can show: the ticket says so, and the person who decides reads it
      await ticket({ action: "open", player: "kira", text: "A trader took my datapad and did not pay." });
      expect(await ticket({ action: "verify", ticket: 1, unverified: true })).toMatch(/^error: text: why what the player says could not be verified/);
      expect(await ticket({ action: "verify", ticket: 1, unverified: true, text: "A trade between two players leaves nothing I can read." })).toMatch(/^ticket 1: recorded as NOT verified; no read call is kept with it\./);
      const waits = await ticket({ action: "plan", ticket: 1, text: "Give the datapad back.", calls: [GRANT] });
      expect((await store.getApproval(Number(/approval (\d+)/.exec(waits)?.[1])))?.reason).toBe("the plan of support ticket 1 for kira: Give the datapad back. What the player says could NOT be verified.");
      // a person adds a note and closes it; the same rules hold for them
      expect((await tickets.note(1, "She sold it herself: the chat log shows the trade.", "operator")).state).toBe("planned");
      await expect(tickets.close(1, "fixed", "Nothing was lost.", "operator")).rejects.toThrow(/cannot be closed as fixed before the player was asked/);
      await expect(tickets.close(1, "solved", "Nothing was lost.", "operator")).rejects.toThrow("closed_as: one of fixed, not_a_fault, cannot_fix, no_answer");
      expect(await tickets.close(1, "not_a_fault", "She sold the datapad herself. Nothing was changed.", "operator")).toMatchObject({ state: "closed", closedAs: "not_a_fault" });
      expect((await store.ticketEntries(1)).map((e) => [e.kind, e.who])).toEqual([["raised", "support"], ["unverified", "support"], ["plan", "support"], ["note", "operator"], ["closed", "operator"]]);
      await expect(tickets.note(99, "x", "operator")).rejects.toThrow("no ticket 99");

      // the operator, on the Tools page, writes a plan: a person wrote it, so it is approved as written, and kept with the approvals
      await operator("ticket", { action: "open", player: "kira", text: "Stuck in a wall in Mos Eisley." });
      await operator("inspect", { player: "kira" });
      await log();
      expect((await operator("ticket", { action: "verify", ticket: 2, text: "She stands inside the cantina wall." })).text).toContain("1 read call(s) are kept with it");
      const own = await operator("ticket", { action: "plan", ticket: 2, text: "Move her to the street.", calls: [{ tool: "player", args: { player: "kira", action: "warp", scene: "tatooine", x: 3500, z: -4800 } }] });
      expect(own.text).toMatch(/^ticket 2: the plan \(1 call\(s\)\) is approved, because a person wrote it\./);
      expect((await store.approvals({ states: ["done"] })).filter((a) => a.ticket === 2)).toMatchObject([{ role: "operator", decidedBy: "operator", tool: "ticket" }]);
      expect((await operator("ticket", { action: "act", ticket: 2 })).text).toMatch(/^ticket 2: call 1 of 1 ran: player player=kira action=warp/);
      expect(sent("act").map((c) => c.params.action)).toEqual(["warp"]);

      // the developer's token here asks a person for what is risky: its plan waits too
      await agent("ticket", { action: "open", player: "kira", text: "My quest will not advance." });
      await agent("quest", { player: "kira", action: "status", name: "legacy_head_start" });
      await log();
      await agent("ticket", { action: "verify", ticket: 3, text: "The step is stuck." });
      expect((await agent("ticket", { action: "plan", ticket: 3, text: "Complete the step.", calls: [{ tool: "quest", args: { player: "kira", action: "complete", name: "legacy_head_start" } }] })).text).toMatch(/^ticket 3: the plan \(1 call\(s\)\) waits for a person/);
      // the support role does not make another mode's plan with more than its own limits
      expect((await agent("ticket", { action: "list" }, "support")).text).toMatch(/^2 ticket\(s\), newest first:\n3 planned, kira/);
    });

    it.each(["complete", "signal"])("a support plan counts quest %s against the gift budget (#391)", async (action) => {
      const { ticket, verified, approvals, store, sent } = await desk(undefined, { budgetCharacterDay: 1000, noWindow: false });
      const n = await verified();
      const args = { player: "kira", action, name: "legacy_head_start", ...(action === "signal" ? { signal_name: "ready" } : {}) };
      const plan = await ticket({ action: "plan", ticket: n, text: "Fix the stuck quest.", calls: [{ tool: "quest", args }] });
      const approval = Number(/approval (\d+)/.exec(plan)?.[1]);
      expect((await approvals.approve(approval, "operator")).state).toBe("done");

      expect(await ticket({ action: "act", ticket: n })).toContain("call 1 of 1 ran");
      expect(sent("quest").filter((call) => call.params.action === action)).toHaveLength(1);
      expect(await store.giftSum({ player: "kira" })).toBe(1000);
      expect(await store.gifts({ player: "kira", states: ["given"] })).toMatchObject([
        { kind: "quest", name: args.name, role: "support", approval },
      ]);
    });

    it("with the policy none a plan is approved at once, a failed call stops the plan, support's none is read as risky, and support still changes nothing outside a ticket", async () => {
      const { agent, store, sent, log, cluster, approvals } = await desk(undefined, { approvalPolicy: { developer: "none", support: "none" } });
      await agent("ticket", { action: "open", player: "kira", text: "My quest will not advance." });
      await agent("quest", { player: "kira", action: "status", name: "legacy_head_start" });
      await log();
      await agent("ticket", { action: "verify", ticket: 1, text: "The step is stuck." });
      const kept = await agent("ticket", { action: "plan", ticket: 1, text: "Complete the step, and give the datapad.", calls: [{ tool: "quest", args: { player: "kira", action: "complete", name: "legacy_head_start" } }, GRANT] });
      expect(kept.text).toMatch(/^ticket 1: the plan \(2 call\(s\)\) is kept\. Nobody is asked: this mode's approval policy is none\./);
      expect(await store.approvals({})).toEqual([]);
      expect(await store.getTicket(1)).toMatchObject({ state: "approved", step: 0 });
      // the game stops answering: the call fails, the plan stops there, and the ticket says so
      const answer = cluster.onExec;
      cluster.onExec = (cmd, input) => (cmd[0] === "sh" && cmd[2]?.includes("ServerConsole") && /gm_bridge quest /.test(cmd[5] ?? "") ? { code: 0, stdout: "" } : answer?.(cmd, input));
      const failed = await agent("ticket", { action: "act", ticket: 1 });
      expect(failed.isError).toBe(true);
      expect(failed.text).toMatch(/^error: ticket 1: call 1 of 2 \(quest player=kira action=complete name=legacy_head_start\) failed, and the plan stops here\. It answered: /);
      expect(await store.getTicket(1)).toMatchObject({ state: "approved", step: 0 });
      expect(sent("grant")).toEqual([]);
      // the same call once more, then the next
      cluster.onExec = answer;
      expect((await agent("ticket", { action: "act", ticket: 1 })).text).toMatch(/^ticket 1: call 1 of 2 ran/);
      expect((await agent("ticket", { action: "act", ticket: 1 })).text).toMatch(/^ticket 1: call 2 of 2 ran: grant/);
      expect((await store.ticketEntries(1)).filter((e) => e.kind === "call").map((e) => (JSON.parse(e.data ?? "{}") as { step: number; ok: boolean }).ok)).toEqual([false, true, true]);
      // "nothing waits" saved for support is read as "risky actions wait": only the developer and QA ask nobody, so its plan waits
      await agent("ticket", { action: "open", player: "kira", text: "Stuck in a wall." }, "support");
      await agent("inspect", { player: "kira" }, "support");
      await log();
      await agent("ticket", { action: "verify", ticket: 2, text: "She stands inside the cantina wall." }, "support");
      const warp = { player: "kira", action: "warp", scene: "tatooine", x: 3500, z: -4800 };
      const waits = await agent("ticket", { action: "plan", ticket: 2, text: "Move her to the street.", calls: [{ tool: "player", args: warp }] }, "support");
      expect(waits.text).toMatch(/^ticket 2: the plan \(1 call\(s\)\) waits for a person: approval \d+/);
      expect((await approvals.approve(Number(/approval (\d+)/.exec(waits.text)?.[1]), "operator")).state).toBe("done");
      // whatever the policy, the role changes the game only as a call of a ticket's plan, and inside its limits
      expect((await agent("player", warp, "support")).text).toMatch(/^error: the support role changes the game only through a ticket/);
      expect((await agent("ticket", { action: "plan", ticket: 2, text: "And credits.", calls: [{ tool: "grant", args: { player: "kira", kind: "credits", count: 100 } }] }, "support")).text).toContain("kind=credits is not this role's");
      expect(sent("act")).toEqual([]);
      expect((await agent("ticket", { action: "act", ticket: 2 }, "support")).text).toMatch(/^ticket 2: call 1 of 1 ran: player player=kira action=warp/);
      expect(sent("act").map((c) => c.params.action)).toEqual(["warp"]);
    });
  });

  describe("the verbs of bridge 1, through the roles and the ticket desk", () => {
    it("the login message reaches everyone: an agent's is parked and set when a person approves, a person's is set at once", async () => {
      const { agent, operator, approvals, id, world, sent } = await service();
      const parked = await agent("news", { action: "login_set", text: "The harvest fair opens in Theed tonight." }, "gamemaster");
      expect(parked.text).toMatch(/^waiting for approval \d+/);
      expect(parked.text).toContain('Why: the login message is shown to every player at every login, until it is cleared: "The harvest fair opens in Theed tonight."');
      expect(world.motd).toBeUndefined();
      expect(sent("motd")).toEqual([]);
      // reading it is nobody's risk
      expect((await agent("news", { action: "login_read" }, "narrator")).text).toContain("no login message is set");
      expect((await agent("news", { action: "login_set", text: "x" }, "narrator")).text).toBe("error: writing or removing a headline is not this role's: the game master does it, or a person on the News page");
      const done = await approvals.approve(id(parked.text), "operator");
      expect(done.result).toContain("the login message is set (40 characters)");
      expect(world.motd).toBe("The harvest fair opens in Theed tonight.");
      // the operator's own goes out at once, and replaces it
      expect((await operator("news", { action: "login_set", text: "Restart at 20:00 UTC." })).text).toContain("the login message is set (21 characters)");
      expect(world.motd).toBe("Restart at 20:00 UTC.");
    });

    it("a waypoint and a question: the game master has both, support gives a waypoint only inside an approved plan, the narrator has neither", async () => {
      const { agent, sent } = await service();
      const way = { player: "kira", action: "waypoint", planet: "tatooine", x: 3900, z: -4600, name: "The old well" };
      expect((await agent("player", way, "gamemaster")).text).toContain("waypoint 9001 at tatooine 3900 -4600");
      expect((await agent("player", { player: "kira", action: "waypoints" }, "gamemaster")).text).toContain("waypoints: 1");
      // a heal is a request since #510: the player who asked, in a turn, never from outside one
      expect((await agent("player", { player: "kira", action: "heal" }, "gamemaster")).text).toMatch(/^error: player is a request a player makes for a character, and the gamemaster role makes one only for the player who asked in game/);
      expect((await agent("player", { player: "kira", action: "kill" }, "gamemaster")).text).toBe("error: the gamemaster role uses player with action=heal, revive, warp, clearbuffs, waypoint, waypoint_remove, waypoints only; action=kill is not this role's, and no approval changes that");
      expect((await agent("ask", { player: "kira", text: "Do you take the job?" }, "gamemaster")).text).toMatch(/^question qa-\S+ is open in a window for kira/);
      // a protected character's datapad is changed only with a person behind the call
      expect((await agent("player", { ...way, player: "tobin" }, "gamemaster")).text).toContain("Why: tobin is a protected character, and this is a waypoint for tobin");
      expect((await agent("player", way, "support")).text).toMatch(/^error: the support role changes the game only through a ticket, and this call is not the next call of a ticket's approved plan/);
      expect((await agent("player", { player: "kira", action: "waypoints" }, "support")).text).toContain("waypoints: 1");
      for (const tool of ["ask", "player"]) expect((await agent(tool, { player: "kira" }, "narrator")).text).toBe(`error: unknown tool ${tool}`);
      expect(sent("waypoint").filter((c) => c.params.action === "add")).toHaveLength(1);
      expect(sent("act")).toEqual([]);
    });

    it("a ticket's \"is it fixed?\" is a yes/no window when the bridge can ask: the player's own click is the answer, and a closed window is said", async () => {
      const file = join(mkdtempSync(join(tmpdir(), "swg-ticket-")), "stories.db");
      const { operator, sent, store, server } = await service(file);
      const ticket = async (args: Record<string, unknown>) => (await operator("ticket", args)).text;
      const fixedUp = async () => {
        const n = Number(/^ticket (\d+) opened/.exec(await ticket({ action: "open", player: "kira", text: "I am stuck inside a wall in Mos Eisley." }))?.[1]);
        await ticket({ action: "verify", ticket: n, unverified: true, text: "Where a character stands cannot be judged from here." });
        await ticket({ action: "plan", ticket: n, text: "Move her to the starport.", calls: [{ tool: "player", args: { player: "kira", action: "warp", scene: "tatooine", x: 3500, z: -4800 } }] });
        await ticket({ action: "act", ticket: n });
        return n;
      };
      const n = await fixedUp();
      const tells = sent("tell").length;
      const asked = await ticket({ action: "ask", ticket: n });
      expect(asked).toMatch(new RegExp(`^ticket ${n}: kira was asked in a window \\(yes or no\\) whether it is fixed\\. Their click is recorded as their answer by itself`));
      expect(sent("tell")).toHaveLength(tells);
      const window = sent("ask").at(-1)?.params ?? {};
      expect(window).toMatchObject({ player: "kira", kind: "yesno", title: `Ticket ${n}`, text: `About your report (ticket ${n}): we have made a change for you. Is it fixed now? Please answer yes or no, and say what is still wrong if it is not.` });
      expect(window.ask).toMatch(/^qt-/);
      expect((await store.getTicket(n))?.asked).toBeTruthy();
      // she closes the window: nothing is recorded as her answer, and the ticket says what happened
      await server.gm.gameEvents([answerEvent(window.ask ?? "", "closed", { kind: "yesno" })]);
      expect(await store.getTicket(n)).toMatchObject({ state: "done" });
      expect(await ticket({ action: "read", ticket: n })).toContain("kira closed the window without answering. Ask again (action=ask), or record their tell (action=confirm)");
      // asked again, she clicks yes: recorded as hers, with no agent quoting her
      await ticket({ action: "ask", ticket: n });
      await server.gm.gameEvents([answerEvent(sent("ask").at(-1)?.params.ask ?? "", "yes", { kind: "yesno" })]);
      expect(await store.getTicket(n)).toMatchObject({ state: "confirmed", fixed: true });
      expect(await ticket({ action: "read", ticket: n })).toContain('the player says it is fixed: "yes (their own click in the window)"');
      expect(await ticket({ action: "close", ticket: n, closed_as: "fixed", text: "She was stuck in a wall and was moved to the starport. She clicked yes." })).toContain("closed as fixed");

      // no: recorded as not fixed. And a window nobody answers in time is noted by the clock
      const m = await fixedUp();
      await ticket({ action: "ask", ticket: m });
      await server.gm.gameEvents([answerEvent(sent("ask").at(-1)?.params.ask ?? "", "no", { kind: "yesno" })]);
      expect(await store.getTicket(m)).toMatchObject({ state: "confirmed", fixed: false });
      const k = await fixedUp();
      await ticket({ action: "ask", ticket: k });
      tick += 6 * 60_000;
      expect(await server.gm.sweepAsks()).toBe(1);
      expect(await ticket({ action: "read", ticket: k })).toContain("kira did not answer the window in time");
      expect(await store.getTicket(k)).toMatchObject({ state: "done" });
    });

    it("a player's /report opens a ticket with the chat the game attached; with no reason they are asked once; nothing is done to the reported player (#210)", async () => {
      const file = join(mkdtempSync(join(tmpdir(), "swg-report-")), "stories.db");
      const { operator, agent, sent, store, server } = await service(file);
      const ticket = async (args: Record<string, unknown>) => (await operator("ticket", args)).text;
      const lines = ["Mon Dec 16 21:59:40 2026 [tell] SWG.galaxy.tobin -> SWG.galaxy.kira: leave or else", "Mon Dec 16 21:59:58 2026 [spatial] SWG.galaxy.kira: please stop"];
      const report = reportEvent({ reason: "", lines, lines_total: 5, lines_left_out: 3 });
      await server.gm.gameEvents([report]);
      const [t] = await store.tickets({ open: true, player: "kira", limit: 5 });
      expect(t).toMatchObject({ player: "kira", words: "Reported Tobin. No reason was typed with the report.", role: "game", client: "report", state: "raised" });
      const read = await ticket({ action: "read", ticket: t?.id });
      expect(read).toContain("kira reported Tobin on tatooine, with 2 chat line(s) the game attached; 3 more were left out by the game.");
      expect(read).toContain(`      chat: ${lines[0]}`);
      expect(read).toContain("Nothing is done to the reported player by an agent: a person decides.");
      expect(read).toContain("Next: this is a player's /report of another player.");
      // asked once, in a text window, what happened
      const window = sent("ask").at(-1)?.params ?? {};
      expect(window).toMatchObject({ player: "kira", kind: "text", title: `Your report (ticket ${t?.id})`, text: "You reported Tobin. What happened? A person reads your report with the chat the game attached." });
      expect(window.ask).toMatch(/^qr-/);
      expect(read).toContain('kira was asked in a window: "You reported Tobin. What happened?');
      // the same line read again opens nothing and asks nothing
      await server.gm.gameEvents([report]);
      expect(await store.tickets({ player: "kira", limit: 5 })).toHaveLength(1);
      expect(sent("ask")).toHaveLength(1);
      // her answer is the ticket's reason, in her words
      await server.gm.gameEvents([answerEvent(window.ask ?? "", "text", { kind: "text", text: "He followed me and threatened me." })]);
      expect(await ticket({ action: "read", ticket: t?.id })).toContain(`the reporter's reason, in their words: "He followed me and threatened me."`);
      // a second report of the same player while the ticket is open is added to it, and asks nothing; it carries a reason
      await server.gm.gameEvents([reportEvent({ ts: "2026-12-16T22:05:00Z", reason: "again", lines: [lines[0] ?? ""] })]);
      expect(await store.tickets({ player: "kira", limit: 5 })).toHaveLength(1);
      expect(await ticket({ action: "read", ticket: t?.id })).toContain('Again: kira reported Tobin on tatooine, with 1 chat line(s) the game attached. Their reason: "again"');
      expect(sent("ask")).toHaveLength(1);
      // nothing is done to the reported player: the ticket's plan acts on the reporter only
      await agent("ticket", { action: "verify", ticket: t?.id, unverified: true, text: "The chat shows threats from tobin." }, "support");
      const plan = await agent("ticket", { action: "plan", ticket: t?.id, text: "Freeze him.", calls: [{ tool: "player", args: { player: "tobin", action: "freeze" } }] }, "support");
      expect(plan.text).toContain("a ticket's plan acts on the ticket's player (kira) and on nobody else: this call names tobin");
      expect(sent("player")).toEqual([]);
      // a report with a reason asks nothing; one the service cannot read opens nothing
      await server.gm.gameEvents([reportEvent({ ts: "2026-12-16T22:10:00Z", player: "Testa", oid: "3", reason: "spam in spatial", lines: [] })]);
      expect((await store.tickets({ player: "testa", limit: 5 }))[0]).toMatchObject({ words: "Reported Tobin: spam in spatial" });
      expect(sent("ask")).toHaveLength(1);
      await server.gm.gameEvents([reportEvent({ ts: "2026-12-16T22:11:00Z", player: "", reported: "" })]);
      expect(await store.tickets({ limit: 10 })).toHaveLength(2);
    });
  });
});

/** A "report" event as the game writes it after a player's /report it accepted (bridge 3). */
const reportEvent = (extra: Record<string, unknown> = {}) => {
  const raw = { ts: "2026-12-16T22:00:00Z", type: "report", player: "Kira", oid: "2", scene: "tatooine", reported: "Tobin", reported_oid: "9", reason: "", lines: [], lines_total: 0, lines_left_out: 0, ...extra };
  return { ...raw, raw: JSON.stringify(raw) } as never;
};

/** An "answer" event as the game writes it when a window of the ask verb closes. */
const answerEvent = (id: string, answer: string, extra: Record<string, unknown> = {}) => {
  const raw = { ts: "2026-12-16T12:20:00Z", type: "answer", id, player: "Kira", oid: "2", kind: "list", answer, ...extra };
  return { ...raw, raw: JSON.stringify(raw) } as never;
};
const NEEDS_ONE = "this service speaks GM bridge 10; the game runs bridge 0 (no hello): install the bridge release gm-bridge-10, compile, and restart the game";

describe("the bridge says what it is", () => {
  it("is asked hello once, remembered, and asked again after the game restarted; status shows it", async () => {
    // a game on bridge 1: what it lacks is said, and nothing of its gameplay is sent (this service speaks bridge 10)
    const { server, calls, cluster } = await boot(undefined, ["kira"], false, { helloBridge: 1 });
    const hellos = () => calls.filter((c) => c.method === "hello").length;
    expect(await server.gm.bridgeInfo()).toMatchObject({ hello: true, bridge: 1, protocol: 2, eval: true, scene: "tatooine" });
    expect((await server.gm.bridgeInfo())?.verbs).toEqual(BRIDGE_ONE);
    expect(hellos()).toBe(1);
    expect(await server.status()).toContain(`  bridge: bridge 1, protocol 2, ${BRIDGE_ONE.length} verbs, eval on; not in this game: a shipped holiday started and stopped on an event's dates; a planet's weather held as a world change; a lair, the game's own hunting ground, held as a world change; the countdown bar (narrate how=timer and how=timer_close); the lease that keeps the game observing players and keeping what the game master placed; a story step that waits for something the game notices (a quest step, a group, a collection); an effect from the game's storyteller table, at a place or at a player; the list of what the bridge left that the game keeps (handback) (bridge 10 has them: update the game's scripts)\n`);
    // no lease is sent to a game whose bridge has none, and status says so plainly (#539)
    expect(await server.status()).toContain("  lease: the game runs bridge 1, which has no lease: this service speaks GM bridge 10 (install the bridge release gm-bridge-10, compile, and restart the game)\n");
    expect(hellos()).toBe(1);
    // a gameplay send is refused before it goes out, in one sentence; hello, status and the bridge check above still work
    await expect(server.gm.tell("kira", "The well is dry.")).rejects.toThrow("this service speaks GM bridge 10; the game runs bridge 1: install the bridge release gm-bridge-10, compile, and restart the game. Nothing was sent");
    expect(calls.filter((c) => c.method === "tell")).toEqual([]);
    expect(hellos()).toBe(1);
    // the game restarted, perhaps from a new image with other scripts: it is asked again
    cluster.startedAt = "2026-12-16T09:00:00.000000000Z";
    expect((await server.gm.bridgeInfo())?.boot).toBe("2026-12-16T09:00:00.000000000Z");
    await server.gm.bridgeInfo();
    expect(hellos()).toBe(2);
    // bridge 1 lacks only what later bridges bring: the holiday verb of bridge 4, the weather of bridge 3
    expect(await server.gm.bridgeView()).toMatchObject({ bridge: 1, hello: true, lacks: [{ verb: "holiday", since: 4 }, { verb: "weather", since: 3 }, { verb: "lair", since: 5 }, { verb: "timer_close", since: 9 }, { verb: "lease", since: 10 }, { verb: "interest", since: 10 }, { verb: "effect", since: 10 }, { verb: "handback", since: 10 }] });
  });

  it("says whether the game was started with the character builder on, from the hello (since bridge 8), and nothing of it on bridge 7 (#267)", async () => {
    const credits = await boot(undefined, ["kira"], false, { bridge8: true, builder: 1, builderCredits: 1 });
    expect(await credits.server.gm.bridgeView()).toMatchObject({ bridge: 10, scripted: "refuse", builder: true, builderCredits: true, lacks: [] });
    expect(await credits.server.status()).toMatch(/ {2}bridge: bridge 10, protocol 2, \d+ verbs, eval off, a template with scripts of its own refused, what it places pays no loot and the game's own experience unless a call says otherwise, the character builder ON, handing out credits/);
    const off = await boot(undefined, ["kira"], false, { bridge8: true });
    expect(await off.server.gm.bridgeView()).toMatchObject({ bridge: 10, builder: false, builderCredits: false });
    const seven = await boot(undefined, ["kira"], false, { helloBridge: 7 });
    const view = await seven.server.gm.bridgeView();
    expect(view?.bridge).toBe(7);
    expect(view && "builder" in view).toBe(false);
    expect(view && "builderCredits" in view).toBe(false);
  });

  it("a game that does not answer hello is bridge 0, and every path that needs a later verb says so in one sentence, with nothing sent", async () => {
    const errors: string[] = [];
    const log = console.error;
    console.error = (line: unknown) => void errors.push(String(line));
    closers.push(async () => void (console.error = log));
    const { server, calls } = await boot(undefined, ["kira"], false, { bridge0: true });
    expect(await server.gm.bridgeInfo()).toMatchObject({ hello: false, bridge: 0 });
    expect((await server.gm.bridgeInfo())?.verbs).not.toContain("news");
    expect((await server.gm.bridgeInfo())?.verbs).toContain("world");
    expect(await server.status()).toContain("  bridge: bridge 0 (the game does not answer hello: its scripts are from before the bridge carried a version); not in this game: the news on NewsNet terminals; ");
    expect(await server.status()).toContain("(bridge 10 has them: update the game's scripts)");
    expect((await server.gm.bridgeView())?.lacks.map((l) => `${l.verb} ${l.since}`)).toEqual(["news 1", "hello 1", "ask 1", "map 1", "waypoint 1", "motd 1", "resource 1", "holiday 4", "weather 3", "lair 5", "timer_close 9", "lease 10", "interest 10", "effect 10", "handback 10"]);
    await expect(server.gm.ask({ player: "kira", text: "Do you take the job?" })).rejects.toThrow(NEEDS_ONE);
    await expect(server.gm.player({ player: "kira", action: "waypoint", planet: "tatooine", x: 3900, z: -4600, name: "The old well" })).rejects.toThrow(NEEDS_ONE);
    await expect(server.gm.player({ player: "kira", action: "waypoints" })).rejects.toThrow(NEEDS_ONE);
    await expect(asPerson("operator", () => server.gm.news({ action: "login_set", text: "Restart at 20:00." }))).rejects.toThrow(NEEDS_ONE);
    await expect(server.gm.news({ action: "login_read" })).rejects.toThrow(NEEDS_ONE);
    expect(await server.gm.loginView()).toMatchObject({ has: false, missing: `The login message cannot be set on this game: ${NEEDS_ONE}.` });
    expect(calls.filter((c) => ["ask", "waypoint", "motd", "map", "news"].includes(c.method))).toEqual([]);
    expect(calls.filter((c) => c.method === "hello")).toHaveLength(1);
    expect(errors.filter((e) => e.includes("bridge 0 (the game does not answer hello"))).toHaveLength(1);
  });
});

describe("a question in a window", () => {
  it("an agent asks yes or no, a list or a line of text, and reads the answer as it comes", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ask-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const asked = await server.gm.ask({ player: "Kira", title: "Dravis's offer", text: "Do you take the job?" });
    const id = /^question (qa-\S+) is open in a window for kira: yes or no\./.exec(asked)?.[1] ?? "";
    expect(id).toMatch(/^qa-[A-Za-z0-9]+$/);
    expect(asked).toContain(`ask action=answer id=${id}`);
    expect(calls.filter((c) => c.method === "ask" && c.params.action !== "close").map((c) => c.params)).toMatchObject([{ player: "kira", ask: id, kind: "yesno", title: "Dravis's offer", text: "Do you take the job?" }]);
    expect(await server.gm.ask({ action: "answer", id, wait_seconds: 0 })).toMatch(new RegExp(`^question ${id} \\(kira, yes or no\\): "Do you take the job\\?": still open, asked \\d+ s ago\\. No answer is recorded after 5 minute\\(s\\)$`));
    await server.gm.gameEvents([answerEvent(id, "yes", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id })).toBe(`question ${id} (kira, yes or no): "Do you take the job?": answered yes`);
    // an answer that comes twice changes nothing
    await server.gm.gameEvents([answerEvent(id, "no", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id })).toContain("answered yes");

    const list = await server.gm.ask({ action: "open", player: "kira", kind: "list", text: "How do you go in?", choices: ["Over the wall", "Through the gate"], minutes: 10 });
    const second = /question (qa-\S+) is open/.exec(list)?.[1] ?? "";
    expect(list).toContain("1. Over the wall; 2. Through the gate");
    expect(calls.filter((c) => c.method === "ask" && c.params.action !== "close")[1]?.params).toMatchObject({ kind: "list", choices: "Over the wall|Through the gate" });
    await server.gm.gameEvents([answerEvent(second, "choice", { index: 1, text: "Through the gate" })]);
    expect(await server.gm.ask({ action: "answer", id: second })).toContain('chose 2, "Through the gate"');

    const typed = /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", kind: "text", text: "Name?" }))?.[1] ?? "";
    await server.gm.gameEvents([answerEvent(typed, "text", { kind: "text", text: "Jax Vren" })]);
    expect(await server.gm.ask({ action: "answer", id: typed })).toContain('typed "Jax Vren"');
    expect((await server.gm.ask({ action: "list" })).split("\n")).toHaveLength(3);
    expect(server.gm.journalEntries().filter((e) => e.tool === "ask").map((e) => e.detail)).toContain("asked kira (yesno): Do you take the job?");

    // what is not a question, and who cannot be asked
    await expect(server.gm.ask({ player: "kira", kind: "list", text: "x", choices: ["only one"] })).rejects.toThrow(/choices: a list of 2 to 8 answers/);
    await expect(server.gm.ask({ player: "kira", kind: "list", text: "x", choices: ["a|b", "c"] })).rejects.toThrow(/cannot hold the character \|/);
    await expect(server.gm.ask({ player: "kira", kind: "yesno", text: "x", choices: ["a", "b"] })).rejects.toThrow(/choices are for kind=list/);
    await expect(server.gm.ask({ player: "kira", text: "" })).rejects.toThrow(/text \(the question\)/);
    await expect(server.gm.ask({ player: "tobin", text: "Are you there?" })).rejects.toThrow(/the bridge refused ask: player offline/);
    await expect(server.gm.ask({ action: "answer", id: "qa-nosuch" })).rejects.toThrow(/no question qa-nosuch/);
  });

  it("a closed window is the answer closed, and no answer in the question's minutes is recorded by the service: the game says nothing at a logout", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ask-")), "stories.db");
    const { server } = await boot(file, ["kira"], true);
    const open = async (minutes?: number) => /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?", ...(minutes ? { minutes } : {}) }))?.[1] ?? "";
    const closed = await open();
    await server.gm.gameEvents([answerEvent(closed, "closed", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id: closed })).toBe(`question ${closed} (kira, yes or no): "Do you take the job?": the player closed the window without answering`);

    const quiet = await open();
    const long = await open(30);
    expect(await server.gm.sweepAsks()).toBe(0);
    tick += 6 * 60_000;
    // the clock's look: the one whose five minutes are over, and not the one that has thirty
    expect(await server.gm.sweepAsks()).toBe(1);
    expect(await server.gm.ask({ action: "answer", id: quiet, wait_seconds: 0 })).toBe(`question ${quiet} (kira, yes or no): "Do you take the job?": no answer in 5 minute(s) (the window was left open, or the player logged out). Ask again when they are back`);
    expect(await server.gm.ask({ action: "answer", id: long, wait_seconds: 0 })).toContain("still open");
    // an answer after the time is over is not taken for one
    await server.gm.gameEvents([answerEvent(quiet, "yes", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id: quiet, wait_seconds: 0 })).toContain("no answer in 5 minute(s)");
    // reading an answer looks at the clock too
    tick += 30 * 60_000;
    expect(await server.gm.ask({ action: "answer", id: long, wait_seconds: 0 })).toContain("no answer in 30 minute(s)");

    // a service started again on the same store still has every question
    const again = await boot(file, ["kira"], true);
    expect(await again.server.gm.ask({ action: "answer", id: closed, wait_seconds: 0 })).toContain("closed the window");
  });
});

describe("bridge 10: windows end at their time, their lease, a login or a clean (askEnds)", () => {
  /** The windows opened, and the closes sent, for a question. */
  const opened = (calls: Awaited<ReturnType<typeof boot>>["calls"], id?: string) => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && (id === undefined || c.params.ask === id));
  const closes = (calls: Awaited<ReturnType<typeof boot>>["calls"], id?: string) => calls.filter((c) => c.method === "ask" && c.params.action === "close" && (id === undefined || c.params.ask === id)).map((c) => `${c.params.player} ${c.params.ask}`);
  const until = async (ok: () => Promise<boolean>) => {
    for (let i = 0; i < 200 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 5));
    expect(await ok()).toBe(true);
  };
  const warnings = () => {
    const lines: string[] = [];
    const warn = console.warn;
    console.warn = (line: unknown) => void lines.push(String(line));
    closers.push(async () => void (console.warn = warn));
    return lines;
  };

  it("an agent's question: its window is sent with the question's time, and every end the service decides closes it in the game", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true);
    const warned = warnings();
    const open = async (minutes?: number) => /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?", ...(minutes ? { minutes } : {}) }))?.[1] ?? "";
    // the question's minutes are the window's seconds, counted from its end right before it is sent (this test's clock
    // moves a little at every reading): the game closes it when "no answer" is recorded here
    const timed = await open(10);
    expect(opened(calls, timed).map((c) => Number(c.params.seconds))).toEqual([expect.any(Number)]);
    expect(Number(opened(calls, timed)[0]?.params.seconds)).toBeGreaterThan(590);
    expect(Number(opened(calls, timed)[0]?.params.seconds)).toBeLessThanOrEqual(600);
    expect(world.windows.get("kira")?.get(timed)).toHaveLength(1);
    tick += 11 * 60_000;
    expect(await server.gm.sweepAsks()).toBe(1);
    expect(closes(calls, timed)).toEqual([`kira ${timed}`]);
    expect(await server.gm.ask({ action: "answer", id: timed, wait_seconds: 0 })).toContain("no answer in 10 minute(s)");
    // an answer after the service ended it is not recorded, and is logged once at warning level
    await server.gm.gameEvents([answerEvent(timed, "yes", { kind: "yesno" }), answerEvent(timed, "no", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id: timed, wait_seconds: 0 })).toContain("no answer in 10 minute(s)");
    expect(warned.filter((l) => l.includes(`an answer came for question ${timed}`))).toHaveLength(1);

    // a login (a planet change is one too) ends a question asked before it: the game closed its window
    const before = await open();
    tick += 1000;
    const login = { ts: new Date(tick).toISOString(), type: "login", player: "Kira", oid: "2", scene: "naboo" };
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    expect(closes(calls, before)).toEqual([`kira ${before}`]);
    expect(await server.gm.ask({ action: "answer", id: before, wait_seconds: 0 })).toContain("no answer: the window ended before its time (the player logged in again or changed planet, and the game closed it)");

    // the lease it was opened under ended on her game server (naboo's, since that login): the game closed the window, and
    // the service ends the question. Another process's lease end leaves it alone
    await server.lease.round();
    const leased = await open();
    expect(await server.gm.sweepAsks()).toBe(0);
    await server.lease.lost("the bridge is not leased on this game server (lease action=renew first)", "13");
    expect(await server.gm.sweepAsks()).toBe(0);
    await server.lease.lost("the bridge is not leased on this game server (lease action=renew first)", "10");
    expect(await server.gm.sweepAsks()).toBe(1);
    expect(closes(calls, leased)).toEqual([`kira ${leased}`]);
    expect(await server.gm.ask({ action: "answer", id: leased, wait_seconds: 0 })).toContain("the game master's lease it was opened under ended");
    // a handback clean of the character closed its windows too
    const cleaned = await open();
    tick += 1000;
    const clean = { ts: new Date(tick).toISOString(), type: "handback", id: "h1", player: "Kira", oid: "8100", how: "planet", ok: true, detail: "handback Kira cleaned: items=0 looked=1 checked=1 kept=none left=none observer=detached" };
    await server.gm.gameEvents([{ ...clean, raw: JSON.stringify(clean) }]);
    await until(async () => (await server.gm.ask({ action: "answer", id: cleaned, wait_seconds: 0 })).includes("a handback clean of the character closed it"));
    // #596: the clean closed it and took the observer that would answer a close away: no close is sent, and no warning
    // that it "could not be closed" is logged
    expect(closes(calls, cleaned)).toEqual([]);
    expect(warned.filter((l) => l.includes("could not be closed"))).toEqual([]);
  });

  it("no window opens without the lease, nor while a handback clean of the character runs: one sentence each, and nothing is sent", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true, { bridge9: true });
    await server.lease.round();
    // switched off in the game: no lease is held, so a window would never answer
    await server.gm.setLease(false, "a test of the switch", "operator");
    const sent = opened(calls).length;
    await expect(server.gm.ask({ player: "kira", text: "Do you take the job?" })).rejects.toThrow(/^no window was opened: a window opened without the game master's lease never answers, and the lease is not held on every game server now \(the game master is switched off in the game/);
    await expect(server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 60 })).rejects.toThrow("no window was opened: a window opened without the game master's lease never answers");
    expect(opened(calls)).toHaveLength(sent);
    expect(calls.filter((c) => c.method === "narrate" && c.params.how === "timer")).toEqual([]);
    // switched on: the lease is taken again, and windows open
    await server.gm.setLease(true, undefined, "operator");
    expect(await server.gm.ask({ player: "kira", text: "Do you take the job?" })).toMatch(/^question qa-\S+ is open in a window for kira/);
    // a handback clean runs: the game refuses, in its words, and the service says so in one sentence
    world.cleaning.add("kira");
    await expect(server.gm.ask({ player: "kira", text: "And now?" })).rejects.toThrow("no window was opened: a handback clean of kira is running in the game, and no window opens until it ends (its handback event)");
    expect(await server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 60 })).toContain("no window was opened: a handback clean of kira is running in the game");
    world.cleaning.delete("kira");
  });

  /** A login event of a character on a planet, now. */
  const loginOn = (player: string, scene: string) => {
    tick += 1000;
    const raw = { ts: new Date(tick).toISOString(), type: "login", player, oid: player === "Kira" ? "2" : "3", scene };
    return { ...raw, raw: JSON.stringify(raw) } as never;
  };
  const LEASE_WORDS = "the bridge is not leased on this game server (lease action=renew first)";

  it("the game refuses a window on a game server that holds no live lease: one sentence with where and what next, nothing counts as open, and the lease is taken again", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world, ten } = await boot(file, ["kira"], true, { bridge10: true, bridge9: true });
    await server.lease.round();
    world.on.set("kira", "naboo");
    await server.gm.gameEvents([loginOn("Kira", "naboo")]);
    // the lease ended in the game between two rounds, and this service has not heard it yet: its preflight passes, and
    // the game refuses the window itself, in a failed result
    world.clock += 1000;
    const sent = opened(calls).length;
    await expect(server.gm.ask({ player: "kira", text: "Do you take the job?" })).rejects.toThrow(
      "no window was opened: the game server of naboo that kira is on holds no live lease of the game master (it may have just started, or its lease just ended), so the game opens no window there; the lease is renewed within a minute, and the window opens at the next try (the next login, word or restage)",
    );
    expect(opened(calls)).toHaveLength(sent + 1);
    expect([...(world.windows.get("kira")?.values() ?? [])].flat()).toEqual([]);
    // the refusal says this service's lease is gone there: it is taken again at once, and the next window opens
    await until(async () => (ten.leased.get("10") ?? 0) > world.clock);
    expect(await server.gm.ask({ player: "kira", text: "Do you take the job?" })).toMatch(/^question qa-\S+ is open in a window for kira/);
    // the countdown bar is refused the same way, under its own verb
    world.clock += 1000;
    expect(await server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 60 })).toContain("no window was opened: the game server of naboo that kira is on holds no live lease of the game master");
  });

  it("a game server process started since the last round is leased before a window opens on it", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true, { bridge10: true, bridge9: true });
    await server.lease.round();
    world.on.set("kira", "naboo");
    await server.gm.gameEvents([loginOn("Kira", "naboo")]);
    // naboo's process is started again: the game kept its lease in the old process's memory only
    world.zones.naboo = "20";
    const asked = await server.gm.ask({ player: "kira", text: "Do you take the job?" });
    expect(asked).toMatch(/^question qa-\S+ is open in a window for kira/);
    const renewed = calls.findIndex((c) => c.method === "lease" && c.params.action === "renew" && c.target === "20");
    const window = calls.findIndex((c) => c.method === "ask" && c.params.action !== "close" && c.params.player === "kira");
    expect(renewed).toBeGreaterThanOrEqual(0);
    expect(renewed).toBeLessThan(window);
  });

  it("a lease end on one game server ends the windows opened there, and leaves another's question open and answerable", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls } = await boot(file, ["kira", "vess"], true);
    await server.lease.round();
    await server.gm.gameEvents([loginOn("Kira", "naboo"), loginOn("Vess", "tatooine")]);
    tick += 1000;
    const open = async (player: string) => /question (qa-\S+) is open/.exec(await server.gm.ask({ player, text: "Do you take the job?", kind: "yesno" }))?.[1] ?? "";
    const kira = await open("kira");
    const vess = await open("vess");
    // tatooine's lease ended: vess's window there was closed by the game; kira's on naboo is untouched
    await server.lease.lost(LEASE_WORDS, "13");
    expect(await server.gm.sweepAsks()).toBe(1);
    expect(closes(calls)).toEqual([`vess ${vess}`]);
    expect(await server.gm.ask({ action: "answer", id: vess, wait_seconds: 0 })).toContain("the game master's lease it was opened under ended");
    expect(await server.gm.ask({ action: "answer", id: kira, wait_seconds: 0 })).toContain("still open");
    await server.gm.gameEvents([answerEvent(kira, "yes", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id: kira, wait_seconds: 0 })).toContain(": answered yes");
  });

  it("a click the game wrote before the question's time ran out wins over no answer, even when it was not read yet", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, emit } = await boot(file, ["kira"], true);
    const id = /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?", kind: "yesno", minutes: 1 }))?.[1] ?? "";
    // the click in its last second is in the events file; the intake has not read it when the clock ends the question
    emit({ ts: new Date(tick).toISOString(), type: "answer", id, player: "Kira", oid: "2", kind: "yesno", answer: "yes" });
    tick += 2 * 60_000;
    expect(await server.gm.sweepAsks()).toBe(0);
    expect(await server.gm.ask({ action: "answer", id, wait_seconds: 0 })).toContain(": answered yes");
    expect(closes(calls, id)).toEqual([]);
  });

  it("an operator's clean of one character, its result read late: only the windows opened before it end", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server } = await boot(file, ["kira"], true);
    const open = async () => /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?" }))?.[1] ?? "";
    const before = await open();
    tick += 1000;
    const at = new Date(tick).toISOString();
    tick += 1000;
    const after = await open();
    // the clean's result (handback action=clean player=…), read only now: it closed what was open at its time
    const result = { ts: at, type: "result", id: "op-clean-1", ok: true, player: "Kira", detail: "handback Kira cleaned: items=0 looked=1 checked=1 kept=none left=none observer=detached" };
    await server.gm.gameEvents([{ ...result, raw: JSON.stringify(result) } as never]);
    await until(async () => (await server.gm.ask({ action: "answer", id: before, wait_seconds: 0 })).includes("a handback clean of the character closed it"));
    expect(await server.gm.ask({ action: "answer", id: after, wait_seconds: 0 })).toContain("still open");
  });

  it("a close the service did not send (typed at the game's console) ends the question as closed by someone unknown, never a guess (#596)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true);
    const open = async () => /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?" }))?.[1] ?? "";
    const q = await open();
    const pages = world.windows.get("kira")?.get(q) ?? [];
    world.windows.get("kira")?.delete(q);
    tick += 1000;
    const result = { ts: new Date(tick).toISOString(), type: "result", id: "console-close-1", ok: true, player: "Kira", detail: `closed ask=${q} page=${pages.join(",")}` };
    await server.gm.gameEvents([{ ...result, raw: JSON.stringify(result) } as never]);
    await until(async () => (await server.gm.ask({ action: "answer", id: q, wait_seconds: 0 })).includes("no answer: the window ended before its time (closed in the game; the service does not know by whom)"));
    // nothing more is sent for it, and a later clean of the character does not give it another reason
    expect(closes(calls, q)).toEqual([]);
    tick += 1000;
    const clean = { ts: new Date(tick).toISOString(), type: "handback", id: "h2", player: "Kira", oid: "8100", how: "planet", ok: true, detail: "handback Kira cleaned: items=0 looked=1 checked=1 kept=none left=none observer=detached" };
    await server.gm.gameEvents([{ ...clean, raw: JSON.stringify(clean) }]);
    await new Promise((r) => setTimeout(r, 20));
    expect(await server.gm.ask({ action: "answer", id: q, wait_seconds: 0 })).toContain("the service does not know by whom");
    // the result of a close this service sent itself is its own: not taken as someone else's
    const mine = await open();
    expect(await server.gm.ask({ action: "close", id: mine })).toContain("no answer: the window ended before its time (this service closed it)");
    const own = calls.filter((c) => c.method === "ask" && c.params.action === "close" && c.params.ask === mine).map((c) => c.params.id);
    expect(own).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(await server.gm.ask({ action: "answer", id: mine, wait_seconds: 0 })).toContain("(this service closed it)");
  });

  it("ask action=close ends an agent's open question: closed in the game, recorded once the game confirms it (#596)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true);
    const open = async () => /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?" }))?.[1] ?? "";
    const q = await open();
    expect(world.windows.get("kira")?.get(q)).toHaveLength(1);
    const closed = await server.gm.ask({ action: "close", id: q });
    expect(closed).toContain(`question ${q} (kira, yes or no)`);
    expect(closed).toContain("no answer: the window ended before its time (this service closed it)");
    expect(closes(calls, q)).toEqual([`kira ${q}`]);
    expect(world.windows.get("kira")?.has(q)).toBe(false);
    // closed once: nothing is sent again
    expect(await server.gm.ask({ action: "close", id: q })).toMatch(/^nothing was sent: question /);
    expect(closes(calls, q)).toHaveLength(1);
    // a window that was already gone in the game ("no window ask=…"): closed, and nothing says who closed it
    const gone = await open();
    world.windows.get("kira")?.delete(gone);
    expect(await server.gm.ask({ action: "close", id: gone })).toContain("(closed in the game; the service does not know by whom)");
    // an answer the game already wrote wins
    const answered = await open();
    await server.gm.gameEvents([answerEvent(answered, "yes", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "close", id: answered })).toMatch(/: answered yes$/);
    // the game does not confirm the close: the question stays open, an answer still counts, and the clock sends it again
    const held = await open();
    world.holdCloses = true;
    expect(await server.gm.ask({ action: "close", id: held })).toMatch(new RegExp(`^the close of question ${held} was sent, but the game has not confirmed it`));
    expect(await server.gm.ask({ action: "answer", id: held, wait_seconds: 0 })).toContain("being closed (this service closed it)");
    world.holdCloses = false;
    expect(await server.gm.sweepAsks()).toBe(1);
    expect(await server.gm.ask({ action: "answer", id: held, wait_seconds: 0 })).toContain("(this service closed it)");
    // what is not a question of this tool is refused, and nothing is sent
    const before = closes(calls).length;
    await expect(server.gm.ask({ action: "close", id: "qa-nothere" })).rejects.toThrow("no question qa-nothere");
    await expect(server.gm.ask({ action: "close" })).rejects.toThrow("id: the question's id");
    expect(closes(calls)).toHaveLength(before);
  });

  it("ask action=close refuses a ticket's, a report's and an offer's question, and sends nothing (#596)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const asked = /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?" }))?.[1] ?? "";
    // the same open question kept as each of the three that belong to something else, as their own openings keep them
    const store = await sharedStore({ file }, {});
    const q = JSON.parse((await store.kvGet(`ask:${asked}`)) ?? "{}");
    const owned = [
      { id: "qt-seeded", purpose: "ticket:7", owner: "ticket 7" },
      { id: "qr-seeded", purpose: "report:8", owner: "the report of ticket 8" },
      { id: "qo-seeded", purpose: "offer:the-lost-crate", owner: "a story a character offered" },
    ];
    for (const o of owned) await store.kvSet(`ask:${o.id}`, JSON.stringify({ ...q, id: o.id, purpose: o.purpose, by: "service" }));
    const before = closes(calls).length;
    for (const o of owned) {
      await expect(server.gm.ask({ action: "close", id: o.id })).rejects.toThrow(`question ${o.id} belongs to ${o.owner}, not to this tool: it ends with what it belongs to`);
      expect(JSON.parse((await store.kvGet(`ask:${o.id}`)) ?? "{}")).toMatchObject({ state: "open" });
    }
    // a story's window is not a question of this tool either
    await expect(server.gm.ask({ action: "close", id: "qs-run-1" })).rejects.toThrow("no question qs-run-1");
    expect(closes(calls)).toHaveLength(before);
  });

  it("ask action=close closes only the asker's own question; an operator closes any (#596)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const as = (name: string, args: Record<string, unknown>) => asCaller({ tool: "ask", args, role: "gamemaster", client: "", policy: "none", passed: [], agent: { id: name, name } as never }, () => server.gm.ask(args));
    const open = async (name: string) => /question (qa-\S+) is open/.exec(await as(name, { player: "kira", text: "Do you take the job?" }))?.[1] ?? "";
    const mine = await open("Vela");
    const theirs = await open("Orin");
    // another agent's question: refused in one sentence, and nothing is sent
    await expect(as("Vela", { action: "close", id: theirs })).rejects.toThrow(`question ${theirs} was asked by Orin, not by Vela: only who asked it, or an operator, closes it, and nothing was sent`);
    expect(closes(calls, theirs)).toEqual([]);
    expect(await server.gm.ask({ action: "answer", id: theirs, wait_seconds: 0 })).toContain("still open");
    // its own: closed
    expect(await as("Vela", { action: "close", id: mine })).toContain("(this service closed it)");
    // an operator closes any
    expect(await asPerson("operator", () => server.gm.ask({ action: "close", id: theirs }))).toContain("(this service closed it)");
    expect(closes(calls, theirs)).toEqual([`kira ${theirs}`]);
  });

  it("a handback clean that stopped before it began, or failed, leaves the windows open and sends no close: only a clean that ended cleaned ends them (#596)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true);
    const open = async () => /question (qa-\S+) is open/.exec(await server.gm.ask({ player: "kira", text: "Do you take the job?" }))?.[1] ?? "";
    const q = await open();
    const ended = (detail: string, id: string) => {
      tick += 1000;
      const raw = { ts: new Date(tick).toISOString(), type: "handback", id, player: "Kira", oid: "8100", how: "planet", ok: false, detail };
      return { ...raw, raw: JSON.stringify(raw) } as never;
    };
    await server.gm.gameEvents([ended("handback Kira stopped: handback mode resumed before the clean began", "h3")]);
    await server.gm.gameEvents([ended("handback Kira failed: a window could not be closed (page=700001), after 3 objects cleaned; the observer stays", "h4")]);
    // a failed clean result of an operator's clean of one character leaves it too
    tick += 1000;
    const result = { ts: new Date(tick).toISOString(), type: "result", id: "op-clean-2", ok: false, player: "Kira", detail: "handback Kira failed: the inventory could not be read; the observer stays" };
    await server.gm.gameEvents([{ ...result, raw: JSON.stringify(result) } as never]);
    await new Promise((r) => setTimeout(r, 20));
    expect(await server.gm.ask({ action: "answer", id: q, wait_seconds: 0 })).toContain("still open");
    expect(closes(calls, q)).toEqual([]);
    // the answer still counts
    await server.gm.gameEvents([answerEvent(q, "yes", { kind: "yesno" })]);
    expect(await server.gm.ask({ action: "answer", id: q, wait_seconds: 0 })).toContain(": answered yes");
    // and its time ends one that is never answered, with a close the observer answers
    const later = await open();
    await server.gm.gameEvents([ended("handback Kira failed: a window could not be closed (page=700002), after 1 objects cleaned; the observer stays", "h5")]);
    tick += 61 * 60_000;
    expect(await server.gm.sweepAsks()).toBe(1);
    expect(closes(calls, later)).toEqual([`kira ${later}`]);
  });

  it("a window's seconds are counted from its end right before it is sent: one whose time ran out during the checks before it is not sent", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-ends-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true);
    // the lease's look at the game servers is slow: eleven minutes pass during it
    world.onEnumerate = () => {
      world.onEnumerate = undefined;
      tick += 11 * 60_000;
    };
    await expect(server.gm.ask({ player: "kira", text: "Do you take the job?", minutes: 10 })).rejects.toThrow("no window was opened: its time was over before it could be sent");
    expect(opened(calls)).toEqual([]);
  });
});

describe("a playable story that branches on a choice", () => {
  const story = {
    kind: "story",
    title: "The Offer",
    summary: "Dravis offers a job; the player takes it or walks away.",
    text: "Dravis offers a run to Bestine. If the player takes it they deliver the crate and the story goes on with the payment. If they walk away the story ends with a warning.",
    data: {
      by: "Dravis",
      level: 30,
      quests: [
        {
          title: "The Offer",
          text: "Dravis has work for you.",
          steps: [
            { kind: "message", title: "Dravis calls", text: "Hear him out.", message: "I have a crate that needs to be in Bestine by dark." },
            {
              kind: "choice",
              title: "Dravis's offer",
              text: "Decide whether you take the job.",
              question: "Four thousand, and you ask no questions. Do you take the job?",
              options: [
                { label: "Take the job", title: "The run to Bestine", text: "Bring Dravis's crate to Bestine.", steps: [{ kind: "go", title: "To Bestine", text: "Bring the crate to the gate.", planet: "tatooine", x: -1290, z: -3590, place: "Bestine gate" }], rewards: [{ kind: "credits", count: 500 }] },
                { label: "Walk away", ends: true, steps: [{ kind: "message", title: "A warning", text: "Dravis is not pleased.", message: "Then we never spoke." }] },
              ],
            },
          ],
          rewards: [{ kind: "credits", count: 100 }],
        },
        { title: "The payment", text: "Dravis pays what he owes.", steps: [{ kind: "go", title: "Back to Dravis", text: "Collect at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" }], rewards: [{ kind: "credits", count: 4000 }] },
      ],
    },
  };
  const quest = (oid: string, kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid, kind, ...extra };
    return { ...raw, raw: JSON.stringify(raw) };
  };
  /** Started for kira, on a game that gives every quest an id of its own, up to the open question. */
  async function asked(file: string) {
    const game = await boot(file, ["kira"], true);
    game.world.manyQuests = true;
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await game.server.gm.draft(story))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await game.server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    // the opening message is a window with OK (#313): the player presses it, and the game reports its task done
    const ok = game.calls.find((c) => c.method === "ask" && c.params.action !== "close" && c.params.kind === "ok")?.params.ask ?? "";
    await game.server.gm.gameEvents([answerEvent(ok, "yes", { kind: "ok" })]);
    await game.server.gm.gameEvents([quest("700", "task", { task: 1 })]);
    const ask = choiceAsks(game.calls).at(-1)?.params.ask ?? "";
    return { ...game, store, run, ask };
  }
  /** The windows that ask the choice (not the opening message's window with OK). */
  const choiceAsks = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && c.params.kind === "list");
  /** The tasks this server completed for a choice: not the opening message's, which it completes at its OK (#304, #313). */
  const answered = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "chronicle" && c.params.action === "advance" && !(c.params.oid === "700" && c.params.task === "1"));
  const drafts = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "chronicle" && c.params.action === "draft").map((c) => c.params.title);
  const tasks = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "chronicle" && c.params.action === "task").map((c) => `${c.params.title}${c.params.target ? ` [${c.params.target}]` : ""}`);

  it("asks in a window, takes the branch the player picked as a quest of its own, and rejoins at the next quest; no model runs", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const { server, calls, run, ask } = await asked(file);
    const read = () => server.gm.story({ action: "read", story: run });
    // the journal holds the quest up to the choice, and nothing of either branch
    expect(drafts(calls)).toEqual(["The Offer"]);
    expect(tasks(calls)).toEqual(["Dravis calls [gm_message]", "Dravis's offer [gm_choice]"]);
    expect(choiceAsks(calls).map((c) => c.params)).toMatchObject([{ player: "kira", ask, kind: "list", title: "Dravis's offer", text: "Four thousand, and you ask no questions. Do you take the job?", choices: "Take the job|Walk away" }]);
    expect(ask).toMatch(/^qs-[A-Za-z0-9_-]+-1-2-[0-9a-z]+$/);
    expect(await read()).toContain('journal task 2 of 2: [choice] Dravis\'s offer');
    expect(await read()).toContain("the question is open in a window");
    // an answer to another question is not this story's
    await server.gm.gameEvents([answerEvent("qs-other-1-2", "choice", { index: 1 })]);
    expect(answered(calls)).toEqual([]);

    // the player picks the first line: the task is completed for them, and the game completes the quest
    await server.gm.gameEvents([answerEvent(ask, "choice", { index: 0, text: "Take the job" })]);
    expect(answered(calls).map((c) => `${c.params.oid} task ${c.params.task}`)).toEqual(["700 task 2"]);
    expect(await read()).toContain('[run] "Dravis\'s offer": the player chose "Take the job"');
    await server.gm.gameEvents([quest("700", "task", { task: 2 }), quest("700", "complete")]);
    // the branch is written now, as its own quest: the journal never held the branch that was not taken
    expect(drafts(calls)).toEqual(["The Offer", "The run to Bestine"]);
    expect(tasks(calls).slice(2)).toEqual(["To Bestine"]);
    expect(await read()).toContain('on the branch the player chose at "The Offer": "Take the job"');
    expect(await read()).toContain('quest 1 of 2 "The run to Bestine", journal task 1 of 1: [go] To Bestine');

    // the branch is done: the story rejoins at the next quest of the plan
    await server.gm.gameEvents([quest("701", "task", { task: 1 }), quest("701", "complete")]);
    expect(drafts(calls)).toEqual(["The Offer", "The run to Bestine", "The payment"]);
    expect(await read()).toContain('quest 2 of 2 "The payment", journal task 1 of 1: [go] Back to Dravis');
    await server.gm.gameEvents([quest("702", "task", { task: 1 }), quest("702", "complete")]);
    expect(await read()).toContain("(closed, done)");
    // each quest paid what it promised when it completed: the first, the branch, the last
    expect(calls.filter((c) => c.method === "grant").map((c) => `${c.params.kind} ${c.params.count}`)).toEqual(["credits 100", "credits 500", "credits 4000"]);
    expect(choiceAsks(calls)).toHaveLength(1);
  });

  it("the other branch ends the story where the author said it ends", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const { server, calls, run, ask } = await asked(file);
    await server.gm.gameEvents([answerEvent(ask, "choice", { index: 1, text: "Walk away" })]);
    await server.gm.gameEvents([quest("700", "task", { task: 2 }), quest("700", "complete")]);
    // a branch without a title of its own carries its label
    expect(drafts(calls)).toEqual(["The Offer", "Walk away"]);
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "draft")[1]?.params.text).toBe('The Offer: you chose "Walk away".');
    await server.gm.gameEvents([quest("701", "task", { task: 1 }), quest("701", "complete")]);
    const end = await server.gm.story({ action: "read", story: run });
    expect(end).toContain("(closed, done)");
    expect(end).toContain('[closed] played to the end the player chose ("Walk away"): "The Offer"');
    expect(drafts(calls)).toEqual(["The Offer", "Walk away"]);
    expect(await server.gm.storyRuns()).toEqual([]);
  });

  it("a window closed without a choice is opened again when the player arrives, speaks, or is restaged, and never while it may still be open", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const { server, calls, run, ask } = await asked(file);
    const asks = () => choiceAsks(calls).length;
    const current = () => choiceAsks(calls).at(-1)?.params.ask ?? "";
    const login = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
    const arrive = () => server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    const heard = { ts: "t", type: "scene", scene: "w-abcdefgh", actor: "9100", kind: "heard", who: "Kira", text: "hello?", raw: "{}" };
    // the window is open: a word does not put a second one over it
    tick += 61_000;
    await server.gm.gameEvents([heard]);
    expect(asks()).toBe(1);
    // arriving (a login, or a planet change: the game closed every window) opens it again, as an opening of its own
    await arrive();
    expect(asks()).toBe(2);
    expect(current()).not.toBe(ask);
    // a click in the window that was closed is not taken
    await server.gm.gameEvents([answerEvent(ask, "choice", { index: 0, text: "Take the job" })]);
    expect(answered(calls)).toEqual([]);
    await server.gm.gameEvents([answerEvent(current(), "closed")]);
    expect(await server.gm.story({ action: "read", story: run })).toContain("the player closed the window without an answer: it is asked again when they next arrive or speak, and by story action=restage");
    expect(answered(calls)).toEqual([]);
    await arrive();
    expect(asks()).toBe(3);
    // closed again: speaking near one of the game master's characters opens it, at most once a minute
    await server.gm.gameEvents([answerEvent(current(), "closed")]);
    await server.gm.gameEvents([heard]);
    expect(asks()).toBe(3);
    tick += 61_000;
    await server.gm.gameEvents([heard]);
    expect(asks()).toBe(4);
    await server.gm.gameEvents([answerEvent(current(), "closed")]);
    expect(await server.gm.story({ action: "restage", story: run })).toBe('task 2 of "The Offer" (choice: Dravis\'s offer) was set up again for kira');
    expect(asks()).toBe(5);
    // and the answer, when it comes, is taken once
    await server.gm.gameEvents([answerEvent(current(), "choice", { index: 0, text: "Take the job" }), answerEvent(current(), "choice", { index: 1, text: "Walk away" })]);
    expect(answered(calls)).toHaveLength(1);
    expect((await server.gm.storyRun(run))?.chose).toBe(0);
  });

  it("an answer counts for the lines the player saw in that window: a pick whose line is not the step's option at that place now is not taken", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const { server, calls, run, ask, store } = await asked(file);
    const warned: string[] = [];
    const warn = console.warn;
    console.warn = (line: unknown) => void warned.push(String(line));
    try {
      // the window showed its lines in another order than the step has now (a draft revised while it was up)
      const saved = (await server.gm.storyRun(run))!;
      expect(saved.staged?.ask?.options).toEqual(["Take the job", "Walk away"]);
      saved.staged!.ask!.options = ["Walk away", "Take the job"];
      await store.saveStoryRun(saved, JSON.stringify(saved));
      await server.gm.gameEvents([answerEvent(ask, "choice", { index: 0, text: "Walk away" })]);
      expect(answered(calls)).toEqual([]);
      expect((await server.gm.storyRun(run))?.chose).toBeUndefined();
      expect(warned.filter((l) => l.includes(`an answer to the window ${ask} of story ${run} picked "Walk away", which is not the step's option 1 now ("Take the job"); it was not taken`))).toHaveLength(1);
    } finally {
      console.warn = warn;
    }
  });

  it("a login with a story's window up and a reward waiting is one move: the story's window again, the reward once after it, never two windows at once", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const { server, calls, world } = await asked(file);
    const rewards = () => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && (c.params.ask ?? "").startsWith("rc-"));
    const stories = () => choiceAsks(calls).filter((c) => (c.params.ask ?? "").startsWith("qs-"));
    const current = () => stories().at(-1)?.params.ask ?? "";
    const until = async (ok: () => boolean) => {
      for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
      expect(ok()).toBe(true);
    };
    // the opening message's window was answered with OK (the made-up game keeps a window until a test says it went)
    for (const c of calls) if (c.method === "ask" && c.params.kind === "ok") world.windows.get("kira")?.delete(c.params.ask ?? "");
    world.most.set("kira", 1);
    // a quest of the Game Master's own with a reward to choose completes while the story's question is up: it waits
    const crate = { player: "kira", action: "create", title: "The Crate", text: "Bring the crate back.", by: "Dravis", tasks: [{ relic: "relic_goto_global_generic", title: "Find it", text: "Get close.", planet: "tatooine", x: 120, z: -5200, place: "The yard" }], rewards: [], choose: [{ label: "A medical stimpack", kind: "static_item", name: "item_stimpack_a_02_01" }, { label: "Three hundred credits", kind: "credits", count: 300 }] };
    await server.gm.chronicle(crate);
    const oid = String(700 + world.quests - 1);
    await server.gm.gameEvents([quest(oid, "complete")]);
    expect(rewards()).toEqual([]);
    // she logs out and in again: the game closed the story's window; the login restages it, and the reward still waits
    // for it (one window at a time), and is not offered as well
    world.windows.get("kira")?.clear();
    const login = { ts: new Date(tick).toISOString(), type: "login", player: "Kira", oid: "2", scene: "tatooine" };
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    expect(stories()).toHaveLength(2);
    expect(rewards()).toEqual([]);
    expect(world.most.get("kira")).toBe(1);
    // she closes the story's window: the reward opens then, once
    world.windows.get("kira")?.delete(current());
    await server.gm.gameEvents([answerEvent(current(), "closed")]);
    await until(() => rewards().length === 1);
    expect(world.most.get("kira")).toBe(1);
    // a relog within the minute: the reward's window (of the session before) is opened again once; the story's question,
    // closed by her, is asked again at the login first, so the reward waits for it
    world.windows.get("kira")?.clear();
    await server.gm.gameEvents([{ ...login, ts: new Date(tick).toISOString(), raw: JSON.stringify(login) }]);
    expect(stories()).toHaveLength(3);
    expect(rewards()).toHaveLength(1);
    expect(world.most.get("kira")).toBe(1);
  });

  it("bridge 10: the choice's window is sent for an hour; one the game closed by itself waits as a closed one, and one still up is closed before it opens again and when the story ends", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const { server, calls, run, ask } = await asked(file);
    const T0 = tick;
    try {
      const step = ask.replace(/-[0-9a-z]+$/, "-");
      const sentFor = () => calls.filter((c) => c.method === "ask" && (c.params.ask ?? "").startsWith(step)).map((c) => c.params.action ?? `open ${c.params.seconds}`);
      const read = () => server.gm.story({ action: "read", story: run });
      const heard = { ts: "t", type: "scene", scene: "w-abcdefgh", actor: "9100", kind: "heard", who: "Kira", text: "hello?", raw: "{}" };
      expect(sentFor()).toEqual(["open 3600"]);
      // restaged while it is up: closed in the game first, then opened again, as an opening of its own
      await server.gm.story({ action: "restage", story: run });
      expect(sentFor()).toEqual(["open 3600", "close", "open 3600"]);
      // its hour is over (and the few seconds an answer may still be on its way): the clock ends it, closes it in the game,
      // and it waits as a closed one does
      tick += 3_606_000;
      await server.gm.rehearsalTick();
      expect((await server.gm.storyRun(run))?.staged?.ask).toMatchObject({ state: "closed", endedBy: "time" });
      expect(sentFor()).toEqual(["open 3600", "close", "open 3600", "close"]);
      expect(await read()).toContain(`"Dravis's offer": its window ended without an answer (its time ran out). It is opened again when kira next arrives or speaks, and by story action=restage`);
      // a word opens it again
      await server.gm.gameEvents([heard]);
      expect(sentFor()).toHaveLength(5);
      // the lease it was opened under ended on a game server: the game closed it, and so does the clock here
      await server.lease.lost("the bridge is not leased on this game server (lease action=renew first)", "13");
      await server.gm.rehearsalTick();
      expect((await server.gm.storyRun(run))?.staged?.ask).toMatchObject({ state: "closed", endedBy: "lease" });
      expect(sentFor().at(-1)).toBe("close");
      tick += 61_000;
      await server.gm.gameEvents([heard]);
      expect(sentFor().at(-1)).toBe("open 3600");
      // the story ends while its window is up: the window goes with it
      const closesBefore = sentFor().filter((a) => a === "close").length;
      await server.gm.gameEvents([quest("700", "abandoned")]);
      expect(sentFor().filter((a) => a === "close")).toHaveLength(closesBefore + 1);
      expect(answered(calls)).toEqual([]);
    } finally {
      tick = T0;
    }
  });

  it("a service restart in the middle loses nothing: the answer is taken by the service that comes after, and a game restart asks again", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const first = await asked(file);
    // the service stops while the window is open; another starts on the same store
    const second = await boot(file, ["kira"], true);
    second.world.manyQuests = true;
    second.world.quests = 1;
    expect(await second.server.gm.story({ action: "read", story: first.run })).toContain("the question is open in a window");
    await second.server.gm.gameEvents([answerEvent(first.ask, "choice", { index: 0, text: "Take the job" })]);
    await second.server.gm.gameEvents([quest("700", "task", { task: 2 }), quest("700", "complete")]);
    expect(drafts(second.calls)).toEqual(["The run to Bestine"]);
    expect(await second.server.gm.story({ action: "read", story: first.run })).toContain('quest 1 of 2 "The run to Bestine"');
    // stopped again on the branch: the third service carries it to the next quest
    const third = await boot(file, ["kira"], true);
    third.world.manyQuests = true;
    third.world.quests = 2;
    await third.server.gm.gameEvents([quest("701", "task", { task: 1 }), quest("701", "complete")]);
    expect(drafts(third.calls)).toEqual(["The payment"]);

    // the game restarts with a window open: the window is gone with it, and the player is asked again when they are back
    const other = join(mkdtempSync(join(tmpdir(), "swg-choice-")), "stories.db");
    const game = await asked(other);
    game.cluster.startedAt = "2026-12-16T09:00:00.000000000Z";
    const login = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
    await game.server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    expect(choiceAsks(game.calls)).toHaveLength(2);
   // four services boot in it
  }, 20_000);

  it("is refused as a draft when the choice is not the last step, has one answer, or nests", async () => {
    const { server } = await boot();
    const bad = (steps: unknown[]) => server.gm.draft({ ...story, data: { quests: [{ title: "Q", text: "x", steps }] } });
    const choice = { kind: "choice", title: "C", text: "x", question: "Which?", options: [{ label: "A" }, { label: "B" }] };
    await expect(bad([choice, { kind: "message", title: "M", text: "x", message: "m" }])).rejects.toThrow(/quest 1 step 1: a choice is the last step of its quest/);
    await expect(bad([{ ...choice, options: [{ label: "A" }] }])).rejects.toThrow(/options: a list of 2 to 8 answers/);
    await expect(bad([{ ...choice, options: [{ label: "A", steps: [choice] }, { label: "B" }] }])).rejects.toThrow(/a branch cannot hold another choice/);
    await expect(bad([{ ...choice, options: [{ label: "A" }, { label: "a" }] }])).rejects.toThrow(/"a" is there twice/);
    // a creature of a branch is checked against the game like any other
    await expect(bad([{ ...choice, options: [{ label: "A", steps: [{ kind: "hunt", title: "H", text: "x", planet: "tatooine", x: 1, z: 2, place: "P", creature: "no_such_creature", count: 2 }] }, { label: "B" }] }])).rejects.toThrow(/no creature named "no_such_creature"/);
  });
});

describe("a world change on the planetary map", () => {
  const tent = { action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 64, z: -5104, onMap: { name: "The raiders' camp", category: "camp" } };
  const maps = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "map" || (c.method === "world" && c.params.action !== "check" && c.params.action !== "read")).map((c) => `${c.target} ${c.method} ${c.params.action}${c.method === "map" ? ` ${c.params.oid}${c.params.name ? ` "${c.params.name}" ${c.params.category}` : ""}` : ""}`);

  it("is added after the change is placed, looked at, put back when the game lost it and after a restart, and taken off before the change leaves", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-map-")), "stories.db");
    const { server, calls, world, cluster } = await boot(file);
    const placed = await asPerson("operator", () => server.gm.world(tent));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(placed).toContain(`on tatooine at 64 -5104; listed on the map as "The raiders' camp" (Camp)\nin the game now (read back on tatooine: the game holds 9001 at 64 -5104, outdoors). It is put back after a restart`);
    // on the planet's own game server: the object, then its place on the map, then a look that it is there
    expect(maps(calls)).toEqual(["13 world place", `13 map add 9001 "The raiders' camp" camp`, "13 map check 9001"]);
    expect(calls.find((c) => c.method === "map")?.params).toMatchObject({ scene: "tatooine", oid: "9001" });
    expect(world.map.get("9001")).toEqual({ name: "The raiders' camp", category: "camp" });
    expect(await server.gm.world({ action: "list" })).toContain(`listed on the map as "The raiders' camp" (Camp)`);

    // each look checks the place with the object: nothing to do while both are there
    expect(await server.gm.syncWorld()).toEqual([]);
    // the planet's map lost the place (its game server restarted alone, say): it is put back, and the object is left alone
    world.map.delete("9001");
    expect(await server.gm.syncWorld()).toEqual([`put back on the map: "The raiders' camp" on tatooine`]);
    expect(world.map.has("9001")).toBe(true);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place")).toHaveLength(1);

    // the game restarted: it kept neither the object nor the place, and both are put back
    cluster.startedAt = "2026-12-16T09:00:00.000000000Z";
    world.map.clear();
    expect(await server.gm.syncWorld()).toEqual([`put back ${id}: ${tent.template} on tatooine at 64 -5104; listed on the map as "The raiders' camp" (Camp) (read back on tatooine: the game holds 9002 at 64 -5104, outdoors)`]);
    expect(world.map.get("9002")).toEqual({ name: "The raiders' camp", category: "camp" });

    // taken out: off the map first, then the object
    const before = maps(calls).length;
    expect(await asPerson("operator", () => server.gm.world({ action: "remove", change: id }))).toContain(`removed ${id}`);
    expect(maps(calls).slice(before)).toEqual(["13 map remove 9002", "13 world remove"]);
    expect(world.map.size).toBe(0);
  });

  it("a place the game's map shows a little later stops saying \"not there yet\" at the next look, and the look and its time are kept for the page; a place really missing still says so (#298)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-map-")), "stories.db");
    const { server, world } = await boot(file);
    const store = await sharedStore({ file }, {});
    world.mapLate = 1;
    const placed = await asPerson("operator", () => server.gm.world(tent));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    const resultOf = async () => (await store.getWorldChange(id))?.result ?? "";
    const look = async () => JSON.parse((await store.kvGet(`world.map.${id}`)) ?? "null") as { on: boolean | null; at: string } | null;
    expect(await resultOf()).toBe('placed; read back on tatooine: the game holds 9001 at 64 -5104, outdoors; sent to the map as "The raiders\' camp" (Camp), not there yet: looked at again in a minute');
    expect(await look()).toBeNull();
    // the next look: the game has it now, the result says so, and the look is kept with its time
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(await resultOf()).toBe('placed; read back on tatooine: the game holds 9001 at 64 -5104, outdoors; on the map as "The raiders\' camp" (Camp)');
    expect(await look()).toMatchObject({ on: true });
    expect(await server.gm.world({ action: "list" })).not.toContain("not there yet");
    // the place is lost, and put back late: the look says it is not there, with a newer time
    const first = (await look())?.at ?? "";
    world.map.delete("9001");
    world.mapLate = 5;
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(await look()).toMatchObject({ on: false });
    expect((await look())?.at).not.toBe(first);
    expect(await resultOf()).toBe('placed; read back on tatooine: the game holds 9001 at 64 -5104, outdoors; on the map as "The raiders\' camp" (Camp)');
  });

  it("names one of the game's map categories, and belongs to a character or an object", async () => {
    const { server } = await boot();
    const place = (p: Record<string, unknown>) => asPerson("operator", () => server.gm.world({ ...tent, ...p }));
    await expect(place({ onMap: { name: "The camp", category: "disco" } })).rejects.toThrow(/onMap category: one of the game's map categories \(bank, cantina, /);
    await expect(place({ onMap: { name: "", category: "camp" } })).rejects.toThrow(/onMap name: one line of 1 to 40 characters/);
    await expect(place({ onMap: "camp" })).rejects.toThrow(/onMap: \{name, category\}/);
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "gcw", region: "gcw_region_tatooine_9", side: "rebel", points: 100, onMap: tent.onMap }))).rejects.toThrow(/onMap is not for kind gcw/);
  });

  it("a phase of an arc puts its camp on the map while it runs", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-map-")), "stories.db");
    const { server, world } = await boot(file);
    const store = await sharedStore({ file }, {});
    const arc = { kind: "arc", title: "The Camp", summary: "A camp appears.", text: "Raiders camp north of Anchorhead.", data: { phases: [{ title: "The camp", text: "The camp stands.", world: [{ kind: "object", template: tent.template, planet: "tatooine", x: 64, z: -5104, onMap: tent.onMap }] }, { title: "After", text: "It is gone." }] } };
    const id = /draft (\S+) saved/.exec(await server.gm.draft(arc))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    await server.gm.syncWorld();
    expect([...world.map.values()]).toEqual([{ name: "The raiders' camp", category: "camp" }]);
    await server.gm.arc({ action: "advance", arc: id, text: "The camp was burned." });
    await server.gm.syncWorld();
    expect(world.map.size).toBe(0);
  });
});

describe("a waypoint for a character", () => {
  it("is given with a name at a place, journalled, and taken back by undo or by its id; a player's own is never removed", async () => {
    const { server, calls, world } = await boot();
    const given = await server.gm.player({ player: "Kira", action: "waypoint", planet: "tatooine", x: 3900, z: -4600, name: "The old well", color: "yellow" });
    expect(given).toContain('waypoint "The old well" at tatooine 3900 -4600 for kira');
    expect(given).toContain("waypoint 9001 at tatooine 3900 -4600 objects=9001");
    const id = /undo with undo id=(\S+)/.exec(given)?.[1] ?? "";
    expect(calls.filter((c) => c.method === "waypoint").map((c) => c.params)).toMatchObject([{ player: "kira", action: "add", planet: "tatooine", x: "3900", z: "-4600", name: "The old well", color: "yellow" }]);
    expect(await server.gm.player({ player: "kira", action: "waypoints" })).toBe("waypoints: 1\n9001 tatooine 3900 -4600 The old well");
    expect(server.gm.journalEntries().find((e) => e.id === id)).toMatchObject({ tool: "waypoint", player: "kira", undoable: true, objects: ["9001"] });

    // undo takes that waypoint out of the datapad, by its id
    const undone = await server.gm.undo(id);
    expect(undone).toContain("remove waypoint 9001");
    expect(calls.filter((c) => c.method === "waypoint").at(-1)?.params).toMatchObject({ player: "kira", action: "remove", oid: "9001" });
    expect(calls.filter((c) => c.method === "destroy")).toEqual([]);
    expect(world.waypoints.size).toBe(0);
    expect(await server.gm.undo(id)).toContain("nothing to undo");

    // by its id too, once; and never one the journal does not know
    await server.gm.player({ player: "kira", action: "waypoint", planet: "naboo", x: -4860, z: 4160, name: "Theed starport" });
    expect(await server.gm.player({ player: "kira", action: "waypoint_remove", waypoint: "9002" })).toContain("remove waypoint 9002");
    await expect(server.gm.player({ player: "kira", action: "waypoint_remove", waypoint: "9002" })).rejects.toThrow(/was already taken back/);
    world.waypoints.set("5555", "tatooine 1 2 Home");
    await expect(server.gm.player({ player: "kira", action: "waypoint_remove", waypoint: "5555" })).rejects.toThrow(/is not a waypoint the journal says this game master gave kira: a player's own waypoints are never removed/);
    expect(world.waypoints.has("5555")).toBe(true);

    await expect(server.gm.player({ player: "kira", action: "waypoint", planet: "coruscant", x: 1, z: 2, name: "x" })).rejects.toThrow(/planet must be one of tatooine, naboo/);
    await expect(server.gm.player({ player: "kira", action: "waypoint", planet: "tatooine", x: 1, z: 2 })).rejects.toThrow(/name \(what the waypoint is called/);
    await expect(server.gm.player({ player: "kira", action: "waypoint", planet: "tatooine", x: 1, z: 2, name: "x", color: "pink" })).rejects.toThrow(/color must be one of blue, green/);
  });
});

describe("the login message", () => {
  it("is set and cleared in the game, read back from it, and remembered with who set it and when", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-motd-")), "stories.db");
    const { server, calls, world } = await boot(file);
    expect(await server.gm.news({ action: "login_read" })).toContain("no login message is set: the game shows its own welcome line.");
    await expect(server.gm.news({ action: "login_set", text: "Restart at 20:00." })).rejects.toThrow(/needs a person's approval/);
    expect(world.motd).toBeUndefined();
    const set = await asPerson("operator", () => server.gm.news({ action: "login_set", text: "The server restarts tonight at 20:00 UTC." }));
    expect(set).toContain("the login message is set (41 characters)");
    expect(set).toContain("The game saves this message itself");
    expect(world.motd).toBe("The server restarts tonight at 20:00 UTC.");
    expect(calls.filter((c) => c.method === "motd" && c.params.action === "set").map((c) => `${c.target} ${c.params.text}`)).toEqual(["any The server restarts tonight at 20:00 UTC."]);
    const read = await server.gm.news({ action: "login_read" });
    expect(read).toContain('the login message now: "The server restarts tonight at 20:00 UTC."');
    expect(read).toMatch(/this service last set it 2026-12-\S+ \(operator\): "The server restarts tonight at 20:00 UTC\."/);
    expect(await server.gm.loginView()).toMatchObject({ has: true, arc: false, game: { set: true, text: "The server restarts tonight at 20:00 UTC." }, kept: { by: "operator", source: "hand" } });
    // changed in the game by a god command: the page shows what the game has, and says that it is not what was set here
    world.motd = "Welcome back.";
    expect(await server.gm.news({ action: "login_read" })).toContain("(the game shows another text: it was changed in the game)");
    expect(await server.gm.news({ action: "login_clear" })).toBe("the login message is cleared: the game shows its own welcome line at login again.");
    expect(world.motd).toBeUndefined();
    expect((await server.gm.loginView()).kept).toBeUndefined();
    await expect(asPerson("operator", () => server.gm.news({ action: "login_set", text: "x".repeat(501) }))).rejects.toThrow(/1 to 500 characters/);
    expect(server.gm.journalEntries().filter((e) => e.tool === "login_message").map((e) => e.detail)).toEqual(["login message set: The server restarts tonight at 20:00 UTC.", "login message cleared"]);
  });

  it("the switch shows the running arc's phase: set when a phase begins, cleared when the arc ends and when the switch is turned off", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-motd-")), "stories.db");
    const { server, world, calls } = await boot(file);
    const store = await sharedStore({ file }, {});
    const arc = { kind: "arc", title: "The Smuggler War", summary: "Raiders bleed the farms.", text: "A rival wants the farmers gone.", data: { phases: [{ title: "The raids", text: "Camps appear." }, { title: "The paymaster", text: "Dravis is known." }] } };
    const id = /draft (\S+) saved/.exec(await server.gm.draft(arc))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    // off: an arc changes nothing about the login message
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    expect(await server.gm.syncLogin()).toBeUndefined();
    expect(world.motd).toBeUndefined();
    // on: the phase that runs is shown at once, and nothing is sent again while it runs
    expect(await server.gm.setLoginArc(true)).toBe("the login message shows the arc's phase: The Smuggler War: The raids.");
    expect(world.motd).toBe("The Smuggler War: The raids.");
    expect(await server.gm.syncLogin()).toBeUndefined();
    expect((await server.gm.loginView()).arc).toBe(true);
    // the next phase begins: the clock's look sets its line
    await server.gm.arc({ action: "advance", arc: id, text: "The camps were burned." });
    expect(await server.gm.syncLogin()).toBe("the login message shows the arc's phase: The Smuggler War: The paymaster.");
    expect(world.motd).toBe("The Smuggler War: The paymaster.");
    // the arc ends: cleared
    await server.gm.arc({ action: "advance", arc: id, text: "Dravis fled." });
    expect(await server.gm.syncLogin()).toBe("the login message of the arc is cleared");
    expect(world.motd).toBeUndefined();
    expect(calls.filter((c) => c.method === "motd" && c.params.action !== "get").map((c) => c.params.action)).toEqual(["set", "set", "clear"]);

    // a message a person wrote is not the switch's to clear; one the switch set is cleared when it is turned off
    await asPerson("operator", () => server.gm.news({ action: "login_set", text: "Restart at 20:00." }));
    expect(await server.gm.setLoginArc(false)).toBeUndefined();
    expect(world.motd).toBe("Restart at 20:00.");
    const next = /draft (\S+) saved/.exec(await server.gm.draft({ ...arc, title: "The Long Night" }))?.[1] ?? "";
    await store.setContentState(next, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: next }));
    // switched on again while the person's notice stands: the switch never writes over it
    expect(await server.gm.setLoginArc(true)).toBeUndefined();
    expect(world.motd).toBe("Restart at 20:00.");
    await server.gm.news({ action: "login_clear" });
    expect(await server.gm.syncLogin()).toBe("the login message shows the arc's phase: The Long Night: The raids.");
    expect(world.motd).toBe("The Long Night: The raids.");
    expect(await server.gm.setLoginArc(false)).toBe("the login message of the arc is cleared");
    expect(world.motd).toBeUndefined();
  });
});

describe("zones that come and go", () => {
  const tentOn = (planet: string, x = 64, z = -5104) => ({ kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet, x, z });
  const placeCalls = (calls: Array<{ method: string; params: Record<string, string>; target?: string }>) => calls.filter((c) => c.method === "world" && c.params.action === "place").map((c) => `${c.target} ${c.params.scene} ${c.params.x} ${c.params.z}`);
  const until = async (ok: () => Promise<boolean> | boolean) => {
    for (let i = 0; i < 400 && !(await ok()); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(await ok()).toBe(true);
  };
  /** A story of one quest: a call, then something to find on a planet. */
  const letter = (planet: string) => ({
    kind: "story",
    title: "The Letter at the Lake",
    summary: "A call, and a letter to find.",
    text: "Someone left a letter by the lake.",
    data: {
      by: "Dravis",
      quests: [
        {
          title: "The Letter at the Lake",
          text: "A letter waits by the lake.",
          steps: [
            { kind: "message", title: "Dravis calls", text: "Hear what Dravis wants.", message: "There is a letter by the lake. Fetch it." },
            { kind: "find", title: "The letter", text: "Find the letter by the lake.", planet, x: -4860, z: 4160, place: "The lake", thing: { name: "A folded letter", text: "A letter, never sent." } },
          ],
          rewards: [],
        },
      ],
    },
  });
  const quest = (kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind, title: "The Letter at the Lake", tasks: 2, ...extra };
    return { ...raw, raw: JSON.stringify(raw) };
  };

  it("a world change on a zone that is not up waits without a word, and is placed when the zone comes up", async () => {
    const { server, calls, world } = await boot();
    const errors: string[] = [];
    const log = console.error;
    console.error = (line: unknown) => void errors.push(String(line));
    closers.push(async () => void (console.error = log));
    delete world.zones.naboo;
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", ...tentOn("naboo") }));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(placed).toContain("naboo is not running now; it starts when a player travels there. Nothing was placed; it will be placed when it is up");
    // look after look: nothing is tried, nothing is said, nothing is logged
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(calls.filter((c) => c.method === "world")).toEqual([]);
    expect(errors).toEqual([]);
    expect(await server.gm.world({ action: "list" })).toContain(`${id}  waiting to be placed  placed by hand`);
    expect(await server.gm.world({ action: "list" })).toContain("[waiting for naboo]");
    // a player travelled there: the zone runs as a new process, and the change is placed at the next look
    world.zones.naboo = "21";
    expect((await server.gm.syncWorld()).join("\n")).toMatch(new RegExp(`^placed ${id}: `));
    expect(placeCalls(calls)).toEqual(["21 naboo 64 -5104"]);
    expect(await server.gm.world({ action: "list" })).toContain(`${id}  in the game  placed by hand`);
    expect(await server.gm.syncWorld()).toEqual([]);
  });

  it("a planet's weather is a world change: held for a person, set, set again when its zone starts again, and undone to what the game said was there (#213)", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], false, { weatherVerb: true });
    const sent = () => calls.filter((c) => c.method === "weather").map((c) => `${c.target} ${c.params.action} ${c.params.scene} ${c.params.weather ?? ""}`.trim());
    // with nobody behind the call it waits for a person: the whole planet sees it
    await expect(server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "heavy" })).rejects.toThrow(/heavy weather on tatooine/);
    expect(sent()).toEqual([]);
    // a weather change has a planet and a weather, and nothing else
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "stormy" }))).rejects.toThrow("the change weather: one of clear, mild, heavy, severe");
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "heavy", x: 10, z: 10 }))).rejects.toThrow("the change: x is not for kind weather (it is the whole planet's)");
    // a person: it is set on the planet's own game server, and what was there is kept for the undo
    world.weather.set("13", "mild"); // an earlier set this run of the zone
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "heavy" }));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(placed).toContain(`world change ${id}: heavy weather on tatooine\nin the game now (set; it was mild, and players see the change within about 30 seconds)`);
    expect(sent()).toEqual(["13 set tatooine heavy"]);
    // one weather a planet at a time
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "severe" }))).rejects.toThrow(`tatooine's weather is already held by world change ${id} (heavy): world action=remove change=${id} first`);
    // nothing to do while the zone runs: the weather is not an object to look for
    expect(await server.gm.syncWorld()).toEqual([]);
    // the zone is started again: it starts clear, and the change is set again; the undo still knows the first "was"
    world.zones.tatooine = "23";
    expect((await server.gm.syncWorld()).join("\n")).toBe(`put back ${id}: heavy weather on tatooine (it was mild)`);
    expect(sent()).toEqual(["13 set tatooine heavy", "23 set tatooine heavy"]);
    expect(world.weather.get("23")).toBe("heavy");
    // undo: what the verb said was there before the change
    const removed = await asPerson("operator", () => server.gm.world({ action: "remove", change: id }));
    expect(removed).toBe(`removed ${id}: heavy weather on tatooine`);
    expect(sent().at(-1)).toBe("23 set tatooine mild");
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(sent()).toHaveLength(3);
  });

  it("a lair is the game's own hunting ground: checked, placed outside towns, looked at a few seconds after, never twice in one run, put back after a restart, and removed (#226)", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], true, { lairVerb: true });
    const lairCalls = () => calls.filter((c) => c.method === "lair").map((c) => `${c.target} ${c.params.action}${c.params.lair ? ` ${c.params.lair} ${c.params.level} ${c.params.x} ${c.params.z}` : ` ${c.params.oids}`}`);
    const herd = { action: "place", kind: "lair", lair: "bantha_herd", level: 20, planet: "naboo", x: -3000, z: 3000 };
    // with nobody behind the call it waits for a person; a type the game's tables lack, a level out of range: refused, nothing sent
    await expect(server.gm.world(herd)).rejects.toThrow(/lair bantha_herd at level 20 on naboo at -3000 3000/);
    await expect(asPerson("operator", () => server.gm.world({ ...herd, lair: "no_such_lair" }))).rejects.toThrow('the game has no lair type named "no_such_lair"');
    await expect(asPerson("operator", () => server.gm.world({ ...herd, level: 95 }))).rejects.toThrow("the change level: a whole number from 1 to 90");
    await expect(asPerson("operator", () => server.gm.world({ ...herd, mobile: "noble" }))).rejects.toThrow("the change: mobile is not for kind lair (the lair's table says what spawns)");
    // not in a town: Theed's cantina and starport are on naboo's map
    await server.gm.maps(true);
    await expect(asPerson("operator", () => server.gm.world({ ...herd, x: -5000, z: 4200 }))).rejects.toThrow(/-5000, 4200 on naboo is \d+ m from Theed \((Cantina|Starport)\): a lair is placed outside towns/);
    expect(lairCalls()).toEqual([]);
    // placed, and looked at a few seconds later
    const placed = await asPerson("operator", () => server.gm.world(herd));
    const id = /world change (w-[a-z0-9]{8})/.exec(placed)?.[1] ?? "";
    expect(placed).toContain(`world change ${id}: lair bantha_herd at level 20 on naboo at -3000 3000\nin the game now`);
    const oid = [...world.lairs.keys()][0] ?? "";
    expect(lairCalls()).toEqual([`10 place bantha_herd 20 -3000 3000`, `10 check ${oid}`]);
    expect(calls.find((c) => c.method === "lair" && c.params.action === "place")?.params.change).toBe(id);
    // what its creatures pay is sent every time (#566): no loot and the game's own experience, unless the change says
    expect(calls.find((c) => c.method === "lair" && c.params.action === "place")?.params).toMatchObject({ loot: "none", xp: "stock" });
    await expect(asPerson("operator", () => server.gm.world({ ...herd, loot: "all" }))).rejects.toThrow("the change loot: none (the default) or stock");
    // while it stands nothing is placed again
    expect(await server.gm.syncWorld()).toEqual([]);
    // players destroyed it: it is not placed again in this run of naboo
    world.gone.add(oid);
    expect((await server.gm.syncWorld()).join("\n")).toContain(`${id} gone in this run: the game no longer has the lair`);
    expect(await server.gm.syncWorld()).toEqual([]);
    tick += 20 * 60_000;
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(lairCalls().filter((c) => c.includes("place"))).toHaveLength(1);
    // naboo starts again (a new process): the lair is placed again, once
    world.zones.naboo = "21";
    expect((await server.gm.syncWorld()).join("\n")).toMatch(new RegExp(`^put back ${id}: lair bantha_herd`));
    const again = [...world.lairs.keys()].find((o) => o !== oid) ?? "";
    expect(lairCalls().filter((c) => c.includes("place"))).toEqual(["10 place bantha_herd 20 -3000 3000", "21 place bantha_herd 20 -3000 3000"]);
    // removed by hand: with its own verb, on naboo's server
    expect(await asPerson("operator", () => server.gm.world({ action: "remove", change: id }))).toBe(`removed ${id}: lair bantha_herd at level 20 on naboo at -3000 3000`);
    expect(lairCalls().at(-1)).toBe(`21 remove ${again}`);
    expect(world.lairs.has(again)).toBe(false);
  });

  it("a lair that destroys itself at once (a mission city, a battlefield) is said, and not placed again in that run (#226)", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], true, { lairVerb: true });
    world.lairsDie = true;
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", kind: "lair", lair: "bandit_camp", level: 12, planet: "tatooine", x: 1000, z: 1000 }));
    expect(placed).toContain("NOT in the game: gone in this run: the lair destroyed itself a few seconds after it was placed, as the game does in a mission city or on a battlefield");
    await server.gm.syncWorld();
    expect(calls.filter((c) => c.method === "lair" && c.params.action === "place")).toHaveLength(1);
  });

  it("a game before bridge 10 is refused a quest signal, a lair and a weather change in one sentence, by hand and in an arc's draft, before anything is sent (#391, #226, #213)", async () => {
    const { server, calls } = await boot(undefined, ["kira"], false, { helloBridge: 1 });
    const one = "this service speaks GM bridge 10; the game runs bridge 1: install the bridge release gm-bridge-10, compile, and restart the game";
    await expect(asPerson("operator", () => server.gm.quest({ player: "kira", action: "signal", name: "corellia_cb_1_pointer", signal_name: "cb_pointer_sinis" }))).rejects.toThrow(one);
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "lair", lair: "bantha_herd", level: 20, planet: "naboo", x: -3000, z: 3000 }))).rejects.toThrow(one);
    const draft = await server.gm.draft({ kind: "arc", title: "The Herds", summary: "S", text: "X", data: { phases: [{ title: "Hunt", text: "x", world: [{ kind: "lair", lair: "bantha_herd", level: 20, planet: "naboo", x: -3000, z: 3000 }] }] } }).catch((e: Error) => e.message);
    expect(draft).toContain(`a lair needs the game's bridge verb lair: ${one}`);
    await expect(asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "heavy" }))).rejects.toThrow(one);
    expect(calls.filter((c) => ["quest", "lair", "weather"].includes(c.method))).toEqual([]);
  });

  it("a zone that was started again alone gets its own changes back, and no other zone's", async () => {
    const { server, calls, world } = await boot();
    const a = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", ...tentOn("naboo") })))?.[1] ?? "";
    const b = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", ...tentOn("tatooine") })))?.[1] ?? "";
    expect(placeCalls(calls)).toEqual(["10 naboo 64 -5104", "13 tatooine 64 -5104"]);
    expect(await server.gm.syncWorld()).toEqual([]);
    // between two looks naboo's process is another one: the game gave it a new number. Nothing asks whether the old
    // objects are alive: a new process holds none of them
    const checks = () => calls.filter((c) => c.method === "world" && c.params.action === "check").map((c) => c.target);
    const before = checks().length;
    world.zones.naboo = "21";
    const did = await server.gm.syncWorld();
    expect(did).toHaveLength(1);
    expect(did[0]).toMatch(new RegExp(`^put back ${a}: `));
    expect(placeCalls(calls)).toEqual(["10 naboo 64 -5104", "13 tatooine 64 -5104", "21 naboo 64 -5104"]);
    // tatooine's object is looked at; naboo's new one is read back once it is placed (#557)
    expect(checks().slice(before)).toEqual(["13"]);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "read").map((c) => c.target)).toEqual(["10", "13", "21"]);
    // it went away and the look saw it: the change waits; then it is back, and is placed
    delete world.zones.naboo;
    await server.gm.syncWorld();
    expect(await server.gm.world({ action: "list" })).toContain(`${a}  waiting to be placed  placed by hand  object/static/structure/general/camp_tent_s01.iff on naboo at 64 -5104  [waiting for naboo]`);
    expect(await server.gm.syncWorld()).toEqual([]);
    world.zones.naboo = "22";
    await server.gm.syncWorld();
    expect(placeCalls(calls).at(-1)).toBe("22 naboo 64 -5104");
    expect(placeCalls(calls).filter((c) => c.includes("tatooine"))).toHaveLength(1);
    expect(await server.gm.world({ action: "list" })).toContain(`${b}  in the game`);
  });

  it("an arc's phase runs with one of its planets down: what is for that planet waits, and the arc says which", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-zones-")), "stories.db");
    const { server, calls, world } = await boot(file);
    const store = await sharedStore({ file }, {});
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "Two Camps", summary: "S", text: "X", data: { phases: [{ title: "The camps", text: "x", world: [tentOn("tatooine"), tentOn("naboo", -4860, 4160)] }] } }))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    delete world.zones.naboo;
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    await server.gm.syncWorld();
    expect(placeCalls(calls)).toEqual(["13 tatooine 64 -5104"]);
    const read = await server.gm.arc({ action: "read", arc: id });
    expect(read).toContain('phase 1 of 1 "The camps"');
    expect(read).toContain("WAITING: object/static/structure/general/camp_tent_s01.iff on naboo at -4860 4160: waiting for naboo. The phase runs; this is placed when the zone is up.");
    expect(read).toContain("[world] in the game: object/static/structure/general/camp_tent_s01.iff on tatooine at 64 -5104");
    // said once in the arc's log, however many looks pass
    await server.gm.syncWorld();
    await server.gm.syncWorld();
    expect((await server.gm.arc({ action: "read", arc: id })).match(/\[world\] waiting for naboo/g)).toHaveLength(1);
    world.zones.naboo = "21";
    await server.gm.syncWorld();
    expect(placeCalls(calls)).toEqual(["13 tatooine 64 -5104", "21 naboo -4860 4160"]);
    expect(await server.gm.arc({ action: "read", arc: id })).not.toContain("WAITING:");
  });

  it("a story's step on a zone that is not up waits, says so, and is set up when the zone is up", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-zones-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    delete world.zones.naboo;
    // not up right now is allowed, and said
    const saved = await server.gm.draft(letter("naboo"));
    expect(saved).toContain("Not running now: naboo. A zone starts when a player travels there; what is for it waits and is placed when it is up.");
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    await server.gm.gameEvents([quest("task", { task: 1 })]);
    const props = () => calls.filter((c) => c.method === "prop");
    expect(props()).toEqual([]);
    expect((await server.gm.storyRun(run))?.waiting).toMatchObject({ task: 2, zone: "naboo", why: "down" });
    const read = await server.gm.story({ action: "read", story: run });
    expect(read).toContain("naboo is not running now; it starts when a player travels there. Nothing was placed; it will be placed when it is up. The step is set up when naboo is up; nothing is tried until then.");
    expect(read).toContain('[run] step "The letter" waits: naboo is not running now');
    // a planet that has only not started yet starts when the player travels there: they are not told to stay away
    expect(calls.filter((c) => c.method === "narrate" && c.params.how === "message")).toEqual([]);
    // look after look, the log says it once
    await server.gm.zones(true);
    await server.gm.zones(true);
    expect((await server.gm.story({ action: "read", story: run })).match(/\[run\] step "The letter" waits/g)).toHaveLength(1);

    // the player travelled there and the zone started: the next look sets the step up
    world.zones.naboo = "21";
    world.where.set("kira", "naboo");
    await server.gm.zones(true);
    await until(() => props().length === 1);
    expect(props()[0]?.params).toMatchObject({ player: "kira", name: "A folded letter", x: "-4860", z: "4160", task: "2" });
    await until(async () => (await server.gm.storyRun(run))?.waiting === undefined && (await server.gm.storyRun(run))?.staged?.prop === "900");
    expect(await server.gm.story({ action: "read", story: run })).not.toContain("WAITING since");

    // the zone goes away with the letter in it: the run waits again, and this time the player is told, once
    delete world.zones.naboo;
    await server.gm.zones(true);
    await until(async () => (await server.gm.storyRun(run))?.waiting?.told === true);
    await server.gm.zones(true);
    const told = calls.filter((c) => c.method === "narrate" && c.params.how === "message").map((c) => c.params.text);
    expect(told).toEqual(['The lake on naboo cannot be reached at the moment. "The letter" stays in your journal, and what waits for you there is set out when the planet is back.']);
    // back as a new process: the letter is set out again
    world.zones.naboo = "22";
    await server.gm.zones(true);
    await until(() => props().length === 2);
    expect(calls.filter((c) => c.method === "narrate" && c.params.how === "message")).toHaveLength(1);
  });

  it("a zone a person switched off is refused where a story or an arc would need it, with the reason", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-zones-")), "stories.db");
    const { server, calls } = await boot(file);
    const store = await sharedStore({ file }, {});
    const off = 'naboo is switched off on this server (Zones, on the World page: "do not use"). Nothing is placed there';
    // approved while naboo was in use
    const storyId = /draft (\S+) saved/.exec(await server.gm.draft(letter("naboo")))?.[1] ?? "";
    const arcId = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "The Fair", summary: "S", text: "X", data: { phases: [{ title: "The fair", text: "x", world: [tentOn("naboo", -4860, 4160)] }] } }))?.[1] ?? "";
    const tent = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", ...tentOn("naboo") })))?.[1] ?? "";
    await store.setContentState(storyId, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await store.setContentState(arcId, "approved", "operator", "2026-12-16T12:00:00.000Z");

    await store.kvSet("zones:off", JSON.stringify(["naboo"]));
    await server.gm.zonesChanged();
    // what stood there is taken away, and waits
    await server.gm.syncWorld();
    expect(calls.filter((c) => c.method === "world" && c.params.action === "remove").map((c) => `${c.target} ${c.params.oids}`)).toEqual(["10 9001"]);
    expect(await server.gm.world({ action: "list" })).toContain(`${tent}  waiting to be placed  placed by hand  object/static/structure/general/camp_tent_s01.iff on naboo at 64 -5104  [waiting: naboo is switched off]`);
    // the checks a save and an approval make
    expect((await server.gm.checkStory(letter("naboo").data as never)).join("\n")).toContain(`${off}: a step there can never be played (planets this server uses: `);
    expect((await server.gm.checkArc([{ title: "The fair", world: [tentOn("naboo") as never] }])).join("\n")).toContain(off);
    await expect(server.gm.draft({ ...letter("naboo"), title: "Another Letter" })).rejects.toThrow(/naboo is switched off on this server/);
    // and a start
    await expect(server.gm.story({ action: "start", plan: storyId, player: "kira" })).rejects.toThrow(/cannot be started as the game is now:\n1\. naboo is switched off on this server/);
    await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: arcId }))).rejects.toThrow(/cannot start: naboo is switched off on this server/);
    await expect(asPerson("operator", () => server.gm.world({ action: "place", ...tentOn("naboo") }))).rejects.toThrow(/naboo is switched off on this server/);
    expect(await server.status()).toContain("zones switched off (do not use): naboo");
    // switched on again: the change that waited is placed
    await store.kvSet("zones:off", "[]");
    await server.gm.zonesChanged();
    await server.gm.syncWorld();
    expect(await server.gm.world({ action: "list" })).toContain(`${tent}  in the game  placed by hand`);
    expect(await server.gm.checkStory(letter("naboo").data as never)).toEqual([]);
  });

  it("every tool says the same sentence about a zone that is not up, and status and situation say which are", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-zones-")), "stories.db");
    const { server } = await boot(file, ["kira"], true);
    const store = await sharedStore({ file }, {});
    const same = "dantooine is not running now; it starts when a player travels there.";
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", ...tentOn("dantooine") }));
    expect(placed).toContain(`${same} Nothing was placed; it will be placed when it is up`);
    expect(await server.gm.placeLines("dantooine", 1, 2)).toBe(`[place] dantooine 1, 2: not checked: ${same} It cannot be read now`);
    const id = /draft (\S+) saved/.exec(await server.gm.draft(letter("dantooine")))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await server.gm.story({ action: "start", plan: id, player: "kira" }))?.[1] ?? "";
    await server.gm.gameEvents([quest("task", { task: 1 })]);
    expect(await server.gm.story({ action: "read", story: run })).toContain(`${same} Nothing was placed; it will be placed when it is up`);
    const status = await server.status();
    expect(status).toContain("zones up: naboo, tatooine");
    expect(status).toMatch(/zones not running now: corellia, .*dantooine.* \(one starts when a player travels there; what is for it waits and is placed when it is up\)/);
    const situation = await server.gm.situation({ player: "kira" });
    expect(situation).toContain("ZONES\nup: naboo, tatooine\nnot running now: ");
  });
});

describe("a model writes the news (issue #131)", () => {
  it("while the News page's switch is on, each new rule-made headline is given to the Studio once, and what it writes waits for a person", async () => {
    const asked: Array<{ path?: string; auth?: string; body: Record<string, unknown> }> = [];
    let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: { text: "Lanterns lit at the Harvest Fair, and the parade is next!", seconds: 0.4, model: "test model" } };
    const studio = createHttpServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += String(chunk)));
      req.on("end", () => {
        asked.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(raw) as Record<string, unknown> });
        res.statusCode = answer.status;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(answer.body));
      });
    });
    await new Promise<void>((resolve) => studio.listen(0, "127.0.0.1", resolve));
    closers.push(() => new Promise<void>((resolve) => void studio.close(() => resolve())));
    // the news is written at the voice's address with /news for /voice
    const voiceUrl = `http://127.0.0.1:${(studio.address() as AddressInfo).port}/studio/voice`;
    const file = join(mkdtempSync(join(tmpdir(), "swg-newsmodel-")), "stories.db");
    const { server } = await boot(file, ["kira"], false, { voiceUrl, voiceToken: "author-token" });
    const store = await sharedStore({ file }, {});
    const at = (ms: number) => new Date(ms).toISOString();
    const rule = (id: string, key: string, text: string, created: number) =>
      store.addNews({ id, text, planet: "naboo", sourceKind: "arc", sourceId: "harvest-fair-0000", key, expires: at(created + 7 * 86_400_000) }, at(created));

    // off: nothing is asked
    await rule("n-before00", "harvest-fair-0000:0:start", "The Harvest Fair has begun: Tents on the plaza.", tick);
    expect(await server.gm.rewriteNews()).toEqual([]);
    expect(asked).toEqual([]);

    // on: only what was written since the switch was turned on
    await setNewsModel(store, true, at(tick + 1000));
    tick += 2000;
    await rule("n-ended000", "harvest-fair-0000:0:end", "The lanterns are lit. Next in The Harvest Fair: The parade.", tick);
    expect(await server.gm.rewriteNews()).toEqual(["n-ended000: kept"]);
    expect(asked).toEqual([
      {
        path: "/studio/news",
        auth: "Bearer author-token",
        body: { headline: "The lanterns are lit. Next in The Harvest Fair: The parade.", place: "naboo", facts: [] },
      },
    ]);
    const waiting = (await store.listNews({ states: ["waiting"] }))[0];
    expect(waiting).toMatchObject({ text: "Lanterns lit at the Harvest Fair, and the parade is next!", planet: "naboo", sourceKind: "arc", key: "harvest-fair-0000:0:end:model", state: "waiting" });
    // it waits: no player reads it, agents do not either
    expect(await server.gm.news({ planet: "naboo" })).not.toContain("Lanterns lit");
    // asked once
    expect(await server.gm.rewriteNews()).toEqual([]);
    expect(asked).toHaveLength(1);

    // a model that adds a number changes the news: nothing is kept, and it is asked again a few times only
    answer = { status: 200, body: { text: "300 raiders were beaten at the river mouth.", model: "test model" } };
    tick += 1000;
    await rule("n-counted0", "harvest-fair-0000:1:half", "The Harvest Fair: 12 of 20 stalls raised.", tick);
    expect(await server.gm.rewriteNews()).toEqual(["n-counted0: added a number"]);
    expect(await server.gm.rewriteNews()).toEqual(["n-counted0: added a number"]);
    expect(await server.gm.rewriteNews()).toEqual(["n-counted0: added a number"]);
    expect(await server.gm.rewriteNews()).toEqual([]);

    // a Studio that fails: the rule-made headline stands, and nothing waits
    answer = { status: 502, body: { detail: "RuntimeError: the model went away" } };
    tick += 1000;
    await rule("n-failed00", "harvest-fair-0000:2:start", "The parade has begun.", tick);
    expect(await server.gm.rewriteNews()).toEqual(["n-failed00: RuntimeError: the model went away"]);
    expect((await store.getNews("n-failed00"))?.state).toBe("published");
    expect(await store.listNews({ states: ["waiting"] })).toHaveLength(1);

    // off again: nothing is asked
    await setNewsModel(store, false, at(tick));
    tick += 1000;
    await rule("n-afteroff", "harvest-fair-0000:3:start", "The fireworks have begun.", tick);
    const before = asked.length;
    expect(await server.gm.rewriteNews()).toEqual([]);
    expect(asked).toHaveLength(before);
  });
});

describe("places beside a character, in their sight (issue #138)", () => {
  const checks = (calls: Array<{ method: string; params: Record<string, string>; target?: string }>) => calls.filter((c) => (c.method === "eval" || c.method === "place") && c.params.pts !== undefined);

  it("gives the good points around a character who stands in the open, and leaves out those behind something solid", async () => {
    const { server, calls } = await boot(undefined, ["kira"], false, { stands: "open" });
    const text = await server.gm.besideLines("Kira");
    expect(text.split("\n")[0]).toBe("[place] beside kira on naboo, who stands at -4890, 4100: good points, nearest first, each in their sight (use one as x and z):");
    // four of the sixteen are in the palace's own scenery: the line of sight from where she stands says so
    expect(text).not.toMatch(/-4886 4100|-4882 4100|-4887 4103|-4884 4106/);
    expect(text).toContain("  naboo -4890 4104  (4 m north)");
    expect(text).toContain("  naboo -4898 4100  (8 m west)");
    expect(text.split("\n")).toHaveLength(13);
    // asked through the place checker, with her object as the anchor, six points a call
    expect(checks(calls).map((c) => `${c.method} ${c.target} ${c.params.anchor} ${c.params.pts.split(";").length}`)).toEqual(["place 10 1 6", "place 10 1 6", "place 10 1 4"]);
    // the same tool an agent calls
    expect(await server.gm.placeLines("naboo", -4886, 4100)).toBe("[place] naboo -4886, 4100: a player can stand here");
  });

  it("asks with the verb place on a game whose bridge has it, and needs no eval", async () => {
    const { server, calls } = await boot(undefined, ["kira"], false, { stands: "open", placeVerb: true });
    const text = await server.gm.besideLines("kira");
    expect(text.split("\n")).toHaveLength(13);
    expect(checks(calls).map((c) => `${c.method} ${c.params.scene} ${c.params.anchor}`)).toEqual(["place naboo 1", "place naboo 1", "place naboo 1"]);
    expect(calls.some((c) => c.method === "eval")).toBe(false);
  });

  it("on bridge 6, asks again after the game has forgotten its shared answers, and marks what is still not proved (#238)", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { stands: "open", placeSight: true });
    const text = await server.gm.besideLines("kira");
    const lines = text.split("\n");
    expect(lines[0]).toBe("[place] beside kira on naboo, who stands at -4890, 4100: good points, nearest first, each in their sight unless it says otherwise (use one as x and z):");
    // the four out of her sight are found out once each is asked first in its x strip, even those that came back shared
    expect(text).not.toMatch(/-4886 4100|-4882 4100|-4887 4103|-4884 4106/);
    expect(lines).toHaveLength(13);
    // the first pass of sixteen in three calls, then twice the shared ones again, one for each x strip a call
    expect(checks(calls).map((c) => c.params.pts.split(";").length)).toEqual([6, 6, 4, 4, 4]);
    expect(checks(calls).slice(3).map((c) => c.params.pts)).toEqual(["-4886,4100;-4890,4096;-4882,4100;-4898,4100", "-4887,4097;-4893,4097;-4884,4094;-4896,4106"]);
    // a point within a building's bounds, and the three still shared after two more asks, say so
    expect(lines).toContain("  naboo -4894 4100  (4 m west; within a building's bounds, where the game's sight is not counted: look in game)");
    expect(lines.filter((l) => l.endsWith("; whether it is in their sight was not checked)")).map((l) => l.trim().split("  ")[0])).toEqual(["naboo -4893 4103", "naboo -4890 4108", "naboo -4890 4092"]);
    expect(lines).toContain("  naboo -4890 4096  (4 m south)");
  });

  it("says why when the character is inside, offline, or nowhere the game will say", async () => {
    const inside = await boot(undefined, ["kira"], false, { stands: "indoors" });
    expect(await inside.server.gm.besideLines("kira")).toBe("[place] beside kira: kira is inside a building. Points are checked in the open world: ask again when they stand outside.");
    expect(checks(inside.calls)).toEqual([]);
    expect(await inside.server.gm.besideLines("tobin")).toBe("[place] beside tobin: tobin is not online, so where they stand is not known. A point beside a character is found while they are in the world.");
    const unknown = await boot(undefined, ["kira"], false);
    unknown.world.where.set("kira", "");
    expect(await unknown.server.gm.besideLines("kira")).toBe("[place] beside kira: the game did not say where kira stands.");
  });
});

describe("the ground: the bridge verb resource, and players' structures (issue #173)", () => {
  const DB = { databaseContainer: "nge-db", dbConnect: "u/p@localhost/FREEPDB1" };
  /** The tool resources as an agent calls it, through the same tools a server offers. */
  const resources = (game: Awaited<ReturnType<typeof boot>>) => {
    const options: McpOptions = { name: "test", version: "0.0.0", instructions: "", role: "developer", tools: createTools(game.settings, game.docker, game.clock) };
    return async (args: Record<string, unknown>) => (await runTool(options, "resources", args, { id: "1", client: "openclaw" })).text;
  };
  const asked = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "resource");

  it("density and richest are asked of the planet's own game server, read only; the richest point is kept", async () => {
    const game = await boot();
    const ask = resources(game);
    const richest = await ask({ action: "richest", planet: "tatooine", name: "Oxaxis" });
    expect(richest).toContain("Oxaxis is richest on tatooine at x 1200, z -800: density 0.912 (91 %, rich).");
    expect(richest).toContain("25 m apart: the true best is within about 25 m. Asked now");
    expect(richest).toContain("The resource report is not read on this server");
    expect(asked(game.calls)).toEqual([{ method: "resource", target: "13", params: { id: expect.any(String), scene: "tatooine", action: "richest", type: "Oxaxis" } }]);
    // the ground of a type does not change while it lives: asked once
    expect(await ask({ action: "richest", planet: "tatooine", name: "Oxaxis" })).toMatch(/\. Found 2026-12-\d\dT\d\d:\d\dZ; a type/);
    expect(asked(game.calls)).toHaveLength(1);
    const density = await ask({ action: "density", planet: "naboo", name: "Oxaxis", x: -4100.4, z: 3900 });
    expect(density).toMatch(/^Oxaxis on naboo at -4100, 3900: density 0\.431 \(43 %, fair\)\./);
    expect(asked(game.calls).at(-1)).toMatchObject({ target: "10", params: { action: "density", scene: "naboo", type: "Oxaxis", x: "-4100", z: "3900" } });
    // a read: no approval, under any policy
    expect(changesSomething("resources", { action: "richest" })).toBe(false);
    expect(changesSomething("resources", { action: "density" })).toBe(false);
  });

  it("refuses what the game cannot answer, and what the report says is elsewhere, before anything is sent", async () => {
    const game = await boot(undefined, ["kira"], false, { ...DB });
    const ask = resources(game);
    expect(await ask({ action: "richest", planet: "tatooine", name: "Nosuch" })).toMatch(/the game refused: no such resource type/);
    expect(await ask({ action: "density", planet: "naboo", name: "Oxaxis" })).toMatch(/density needs x/);
    expect(await ask({ action: "richest", planet: "naboo", name: "Ox axis" })).toMatch(/name: the resource type's name/);
    // dantooine has ground, and no game server runs it now
    expect(await ask({ action: "richest", planet: "dantooine", name: "Oxaxis" })).toMatch(/dantooine is not running now/);
    // with a reading of the report: Vendu is live on naboo only, and the game would answer for tatooine all the same
    await game.server.resources.readNow();
    const before = asked(game.calls).length;
    expect(await ask({ action: "richest", planet: "tatooine", name: "Vendu" })).toMatch(/Vendu is live on naboo, not on tatooine: the resource report says so/);
    expect(asked(game.calls)).toHaveLength(before);
    expect(await ask({ action: "richest", planet: "naboo", name: "Vendu" })).not.toContain("resource report");
  });

  it("a game from before bridge 1 is told so, with both versions, and nothing is sent", async () => {
    const game = await boot(undefined, ["kira"], false, { bridge0: true });
    expect(await resources(game)({ action: "richest", planet: "tatooine", name: "Oxaxis" })).toContain(NEEDS_ONE);
    expect(asked(game.calls)).toEqual([]);
  });

  it("a world change at the richest point keeps clear of players' structures, and says so without saying where they stand", async () => {
    // a harvester and a house beside the richest point of Oxaxis on tatooine
    const game = await boot(undefined, ["kira"], false, { ...DB, structures: { tatooine: ["1210|-790|i", "1150|-820|b"] } });
    const placed = await asPerson("operator", () => game.server.gm.world({ action: "place", kind: "npc", mobile: "noble", name: "Claim Boss", attackable: true, planet: "tatooine", x: 1200, z: -800 }));
    expect(placed).toContain("in the game now");
    const place = game.calls.find((c) => c.method === "world" && c.params.action === "place");
    const x = Number(place?.params.x);
    const z = Number(place?.params.z);
    for (const [sx, sz] of [[1210, -790], [1150, -820]] as const) expect(Math.hypot(x - sx, z - sz)).toBeGreaterThanOrEqual(150);
    const list = await game.server.gm.world({ action: "list" });
    expect(list).toMatch(/moved \d+ m [a-z-]+ from 1200, -800 to -?\d+, -?\d+, to keep 150 m from players' structures/);
    expect(list).not.toMatch(/1210|1150|-790|-820/);
    // the database was asked for tatooine's structures, with a query that names nobody
    expect(game.db.inputs.some((s) => s.includes("o.scene_id = 'tatooine'"))).toBe(true);
    // an object keeps 40 m: one that is far enough is placed where it was asked, and the database is not asked again within ten minutes
    const asks = game.db.inputs.length;
    await asPerson("operator", () => game.server.gm.world({ action: "place", kind: "object", template: "object/tangible/camp/camp_spit.iff", name: "Fire", planet: "tatooine", x: 1260, z: -790 }));
    const second = game.calls.filter((c) => c.method === "world" && c.params.action === "place").at(-1);
    expect(second?.params).toMatchObject({ x: "1260", z: "-790" });
    expect(game.db.inputs).toHaveLength(asks);
  });

  it("a point with no room within reach is not placed; a database that cannot be read is said, and the change is placed", async () => {
    const field: string[] = [];
    for (let x = 0; x <= 1600; x += 100) for (let z = -1600; z <= 0; z += 100) field.push(`${x}|${z}|i`);
    const game = await boot(undefined, ["kira"], false, { ...DB, structures: { tatooine: field } });
    const refused = await asPerson("operator", () => game.server.gm.world({ action: "place", kind: "npc", mobile: "noble", name: "Claim Boss", planet: "tatooine", x: 800, z: -800 }));
    expect(refused).toMatch(/not placed: 800, -800 on tatooine is within 150 m of players' structures, and no point within 500 m keeps clear of them/);
    expect(game.calls.some((c) => c.method === "world" && c.params.action === "place")).toBe(false);
    const down = await boot(undefined, ["kira"], false, { ...DB });
    down.db.down = true;
    expect(await asPerson("operator", () => down.server.gm.world({ action: "place", kind: "npc", mobile: "noble", name: "Claim Boss", planet: "tatooine", x: 800, z: -800 }))).toContain("in the game now");
    expect(await down.server.gm.world({ action: "list" })).toContain("players' structures not checked: the game's database refused (sqlplus exited 1): ORA-12541");
  });

  it("a player's survey is taken into the game log and the events an agent reads", async () => {
    const game = await boot();
    const line = { ts: "2026-12-16T12:00:00Z", type: "survey", player: "kira", oid: "123", scene: "tatooine", resource: "Oxaxis", x: -1200, z: 340, density: 0.873, points: 25 };
    const raw = JSON.stringify(line) + String.fromCharCode(10);
    // the made-up game's events file holds the one line: read whole by the tool events, and from an offset by the intake
    const inner = game.cluster.onExec?.bind(game.cluster);
    game.cluster.onExec = (cmd, input) => {
      if (cmd[0] === "tail") return { code: 0, stdout: raw };
      if (cmd[0] === "sh" && cmd[2]?.includes("SIZE")) {
        const body = Buffer.from(raw);
        const offset = Number(cmd[5]);
        return { code: 0, stdout: Buffer.concat([Buffer.from("SIZE " + body.length + " 100" + String.fromCharCode(10)), offset < body.length ? body.subarray(offset) : Buffer.alloc(0)]) };
      }
      return inner?.(cmd, input);
    };
    expect(await game.server.events({ types: ["survey"] })).toBe("2026-12-16T12:00:00Z survey player=kira oid=123 scene=tatooine surveyed Oxaxis best 0.873 at -1200 340 (25 points)");
    // the intake reads it into the store, which the Game log page shows
    const store = await sharedStore({ file: undefined }, game.settings);
    await store.kvSet("events_position", JSON.stringify({ offset: 0, inode: "100" }));
    await game.server.waitForResult("nothing", 0);
    expect(await store.events({ type: "survey" })).toMatchObject([{ type: "survey", player: "kira", raw: JSON.stringify(line) }]);
  });
});

describe("a phase that ends on a fact of the game, and an arc pattern (issue #172)", () => {
  const DB = { databaseContainer: "nge-db", dbConnect: "u/p@localhost/FREEPDB1" };
  const approve = async (storyFile: string | undefined, settings: Parameters<typeof sharedStore>[1], id: string, data: unknown, title = "The Oxaxis rush") => {
    const store = await sharedStore({ file: storyFile }, settings);
    await store.saveContent({ id, kind: "arc", title, summary: "A rush, and the vein runs dry.", text: "Surveyors talk of nothing else.", data: JSON.stringify(data), author: "human" }, "operator", new Date(NOW).toISOString());
    await store.setContentState(id, "approved", "operator", new Date(NOW).toISOString());
    return store;
  };

  it("a phase ends at the reading that shows the type gone, and the run survives a restart of the service", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-arc-fact-")), "stories.db");
    const first = await boot(file, ["kira"], false, { ...DB });
    await first.server.resources.readNow();
    const data = {
      phases: [
        { title: "The rush", text: "A vein of Oxaxis on Tatooine.", until: { kind: "resource", type: "Oxaxis", planet: "tatooine" } },
        { title: "After", text: "Surveyors move on." },
      ],
    };
    // nothing is invented: a type the report does not list is refused when the arc is checked
    expect((await first.server.gm.checkArc([{ title: "A", until: { kind: "resource", type: "Nosuch" } }])).join("\n")).toContain("the resource report's newest reading has no live type Nosuch");
    expect(await first.server.gm.checkArc(data.phases as never)).toEqual([]);
    await approve(file, first.settings, "oxaxis-rush", data);
    expect(await asPerson("operator", () => first.server.gm.arc({ action: "start", arc: "oxaxis-rush" }))).toContain("started");
    // Oxaxis is live on tatooine: the phase runs on, and says what it waits for
    expect(await first.server.gm.arc({ action: "list" })).toContain('phase 1 of 2 "The rush": until Oxaxis is gone from tatooine');

    // the service is started again on the same store; meanwhile the game ended Oxaxis
    const second = await boot(file, ["kira"], false, { ...DB });
    expect(await second.server.gm.arc({ action: "list" })).toContain('phase 1 of 2 "The rush"');
    second.db.game = { ...madeUpGame(), gameTime: GAME_TIME + 7 * 86_400, types: [VENDU, LOWPET] };
    await second.server.resources.readNow();
    const list = await second.server.gm.arc({ action: "list" });
    expect(list).toContain('phase 2 of 2 "After"');
    const log = await (await sharedStore({ file }, second.settings)).arcLog("oxaxis-rush", 10);
    expect(log.map((l) => l.text).join("\n")).toMatch(/phase 2 of 2 "After" began \(Oxaxis is gone from tatooine \(the resource report read 2026-12-\d\dT\d\d:\d\dZ\)\)/);
  });

  it("an approved pattern is filled from the report as a draft that waits for a person, once; a pattern is never started", async () => {
    const game = await boot(undefined, ["kira"], false, { ...DB });
    const pattern = {
      pattern: { classes: ["iron_kammris"] },
      phases: [
        { title: "The {type} rush", text: "A vein of {type}, a {class}, on {planet}: richest at {x}, {z} ({density}).", until: { kind: "resource", type: "{type}", days: 2 }, world: [{ kind: "npc", mobile: "thug", name: "Claim jumpers", planet: "{planet}", x: "{x}", z: "{z}", attackable: true }] },
        { title: "Runs dry", text: "The {type} vein is spent.", until: { kind: "resource", type: "{type}", planet: "{planet}" } },
      ],
    };
    const store = await approve(undefined, game.settings, "rush-pattern", pattern, "The {type} rush on {planet}");
    // with no reading there is nothing to fill it from
    expect(await game.server.gm.draftFromPatterns()).toEqual([]);
    await game.server.resources.readNow();
    const [id] = await game.server.gm.draftFromPatterns();
    const draft = await store.getContent(id ?? "");
    expect(draft).toMatchObject({ kind: "arc", state: "draft", title: "The Oxaxis rush on naboo", author: "both" });
    // the planet its slots were filled with is where it applies (#197)
    expect(draft?.scope).toEqual({ planets: ["naboo"] });
    const filled = JSON.parse(draft?.data ?? "{}") as { phases: Array<{ text: string; until: unknown; world?: Array<Record<string, unknown>> }>; from: unknown };
    // the richest point of Oxaxis on naboo, asked of naboo's game server
    expect(filled.phases[0]?.text).toBe("A vein of Oxaxis, a iron_kammris, on naboo: richest at -4100, 3900 (87 %).");
    expect(filled.phases[0]?.world?.[0]).toMatchObject({ planet: "naboo", x: -4100, z: 3900 });
    expect(filled.from).toEqual({ pattern: "rush-pattern", type: "Oxaxis", planet: "naboo" });
    expect(game.calls.filter((c) => c.method === "resource")).toMatchObject([{ target: "10", params: { action: "richest", type: "Oxaxis", scene: "naboo" } }]);
    expect((await store.arcLog("rush-pattern", 5)).map((l) => l.text).join("\n")).toContain(`drafted ${id} "The Oxaxis rush on naboo" for Oxaxis on naboo (its richest point -4100, 3900): it waits for a person on the Server lore page`);
    // one draft of a pattern waits at a time, and a type is drafted once
    expect(await game.server.gm.draftFromPatterns()).toEqual([]);
    await store.setContentState(id ?? "", "archived", "operator", new Date(NOW).toISOString());
    expect(await game.server.gm.draftFromPatterns()).toEqual([]);
    // the pattern itself is never started
    await expect(asPerson("operator", () => game.server.gm.arc({ action: "start", arc: "rush-pattern" }))).rejects.toThrow(/is a pattern, and a pattern is never started itself: a draft is written for each new type of iron_kammris/);
  });

  it("a pattern kept from before with a field an arc does not have still writes its drafts, without the field, and its log says so (#494)", async () => {
    const game = await boot(undefined, ["kira"], false, { ...DB });
    // as an earlier version saved it: the save took any field then
    const pattern = { pattern: { classes: ["iron_kammris"] }, tone: "greedy on {planet}", phases: [{ title: "The {type} rush", text: "A vein of {type} on {planet}." }] };
    const store = await approve(undefined, game.settings, "rush-pattern", pattern, "The {type} rush on {planet}");
    await game.server.resources.readNow();
    const [id] = await game.server.gm.draftFromPatterns();
    const draft = await store.getContent(id ?? "");
    expect(draft).toMatchObject({ kind: "arc", state: "draft", title: "The Oxaxis rush on naboo" });
    expect(Object.keys(JSON.parse(draft?.data ?? "{}")).sort()).toEqual(["from", "phases"]);
    expect((await store.arcLog("rush-pattern", 5)).map((l) => l.text).join("\n")).toContain(`drafted ${id} "The Oxaxis rush on naboo" for Oxaxis on naboo: it waits for a person on the Server lore page. Left out of the draft: data.tone, which the pattern holds and an arc does not have; the pattern is refused at its next save until it is taken out on the Server lore page`);
    // the pattern itself is as it was
    expect(JSON.parse((await store.getContent("rush-pattern"))?.data ?? "{}")).toEqual(pattern);
  });

  it("a pattern that needs the richest point waits for a game that can say it, and says why in its log", async () => {
    const game = await boot(undefined, ["kira"], false, { ...DB, bridge0: true });
    const store = await approve(undefined, game.settings, "rush-pattern", { pattern: { classes: ["iron_kammris"] }, phases: [{ title: "{type}", text: "At {x}, {z}." }] }, "Rush for {type}");
    await game.server.resources.readNow();
    expect(await game.server.gm.draftFromPatterns()).toEqual([]);
    expect((await store.arcLog("rush-pattern", 5)).map((l) => l.text).join("\n")).toMatch(/Oxaxis on naboo fits; its draft waits for its richest point, which cannot be read now: this service speaks GM bridge 10; the game runs bridge 0/);
    // said once, not at every reading
    await game.server.gm.draftFromPatterns();
    expect((await store.arcLog("rush-pattern", 5)).filter((l) => l.kind === "pattern")).toHaveLength(1);
  });
});

describe("the game's shipped holidays as events of the lore (issue #154)", () => {
  const event = (holiday: string, starts: string, ends: string) => ({ kind: "event", title: `${holiday} on the server`, summary: "The season.", text: "Lanterns everywhere.", starts, ends, data: { holiday } });
  const DAY = 86_400_000;
  const at = (ms: number) => new Date(ms).toISOString();
  const holidayCalls = (calls: Awaited<ReturnType<typeof boot>>["calls"]) => calls.filter((c) => c.method === "holiday" && c.params.action !== "list").map((c) => `${c.params.action} ${c.params.name}`);

  it("an event that names a holiday the game cannot start says so when it is saved", async () => {
    // a game on a bridge before this service's: the one sentence names both
    const old = await boot(undefined, ["kira"], false, { helloBridge: 3 });
    await expect(old.server.gm.draft(event("lifeday", at(NOW), at(NOW + DAY)))).rejects.toThrow(/Life Day cannot be started by this server: this service speaks GM bridge 10; the game runs bridge 3/);
    const game = await boot(undefined, ["kira"], false, { holidayVerb: true });
    // the key was not set when the game started
    await expect(game.server.gm.draft(event("halloween", at(NOW), at(NOW + DAY)))).rejects.toThrow(/this game was not started with \[GameServer\] halloween=true, so Galactic Moon Festival cannot run here/);
    expect(await game.server.gm.draft(event("lifeday", at(NOW), at(NOW + DAY)))).toContain("Life Day starts on its start and stops on its end, by this server's clock.");
    // a name the game does not have, and a holiday with no end
    await expect(game.server.gm.draft(event("xmas", at(NOW), at(NOW + DAY)))).rejects.toThrow(/data.holiday: one of the game's holidays/);
    await expect(game.server.gm.draft({ ...event("lifeday", at(NOW), at(NOW + DAY)), ends: undefined, title: "No end" })).rejects.toThrow(/needs ends/);
    expect(await game.server.gm.checkEvent(JSON.stringify({ holiday: "halloween" }))).toHaveLength(1);
    expect(await game.server.gm.checkEvent(JSON.stringify({}))).toEqual([]);
  });

  it("starts the holiday while an approved event is in force, stops it when none is, and touches no holiday nobody named", async () => {
    const game = await boot(undefined, ["kira"], false, { holidayVerb: true });
    const store = await sharedStore({ file: undefined }, game.settings);
    // the made-up clock has moved on in the tests before this one: dates are from where it stands now
    const NOW = tick;
    // nothing names a holiday: the game is not even asked
    expect(await game.server.gm.syncHolidays()).toEqual([]);
    expect(game.calls.filter((c) => c.method === "holiday")).toEqual([]);
    const approve = async (id: string, e: ReturnType<typeof event>) => {
      await store.saveContent({ id, kind: "event", title: e.title, summary: e.summary, text: e.text, data: JSON.stringify(e.data), author: "human", starts: e.starts, ends: e.ends }, "operator", at(NOW));
      await store.setContentState(id, "approved", "operator", at(NOW));
    };
    // a draft does not count; an approved event that has not begun does not either
    await approve("life-day-later", event("lifeday", at(NOW + 30 * DAY), at(NOW + 40 * DAY)));
    await game.server.gm.syncHolidays();
    expect(holidayCalls(game.calls)).toEqual([]);
    // the game runs Love Day by itself (its own controller), and no event names it: it is left alone
    game.world.holidays.running.push("loveday");
    await approve("life-day", event("lifeday", at(NOW - DAY), at(NOW + DAY)));
    expect(await game.server.gm.syncHolidays()).toEqual([`Life Day (lifeday) started for "lifeday on the server" (life-day)`]);
    expect(game.world.holidays.running).toEqual(["loveday", "lifeday"]);
    // a minute later nothing more is sent
    await game.server.gm.syncHolidays();
    expect(holidayCalls(game.calls)).toEqual(["start lifeday"]);
    expect(game.server.gm.journalEntries().at(-1)).toMatchObject({ tool: "holiday", ok: true, detail: expect.stringContaining("Life Day (lifeday) started") });
    // the event is taken out of the lore: Life Day is stopped
    await store.setContentState("life-day", "archived", "operator", at(NOW));
    expect(await game.server.gm.syncHolidays()).toEqual(["Life Day (lifeday) stopped: no event that names it is in force"]);
    expect(game.world.holidays.running).toEqual(["loveday"]);
    // the game was started again and its controller turned Life Day on again: with no event in force, it is stopped again
    game.world.holidays.running.push("lifeday");
    await game.server.gm.syncHolidays();
    expect(holidayCalls(game.calls)).toEqual(["start lifeday", "stop lifeday", "stop lifeday"]);
    // an event in force for a holiday whose key is off is not started, and says why
    await approve("moon", event("halloween", at(NOW - DAY), at(NOW + DAY)));
    expect((await game.server.gm.syncHolidays()).join("\n")).toContain("halloween not started: this game was not started with [GameServer] halloween=true");
    const view = (await game.server.gm.holidaysView()) as { keys?: Record<string, boolean>; running?: string[]; events: Array<{ id: string; inForce: boolean }> };
    expect(view.keys).toEqual({ halloween: false, lifeday: true, loveday: false, empireday_ceremony: false });
    expect(view.running).toEqual(["loveday"]);
    expect(view.events.map((e) => `${e.id} ${e.inForce}`).sort()).toEqual(["life-day-later false", "moon true"]);
  });

  // The made-up clock, a year on: the same day and minute of the next year.
  const yearOn = (ms: number) => {
    const d = new Date(ms);
    d.setUTCFullYear(d.getUTCFullYear() + 1);
    return d.getTime();
  };
  const short = (ms: number) => `${at(ms).slice(0, 16)}Z`;

  it("an event that comes back every year is told, runs, is out of its time and runs again a year later; its holiday starts and stops both times (#495)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-when-")), "store.db");
    const game = await boot(file, ["kira"], false, { holidayVerb: true });
    const store = await sharedStore({ file }, {});
    const T0 = tick;
    const MIN = 60_000;
    try {
      // a window of five minutes, two minutes from now, written by an agent with the one word an event's schedule takes
      await expect(game.server.gm.draft({ ...event("lifeday", at(T0 + 2 * MIN), at(T0 + 7 * MIN)), data: { holiday: "lifeday", schedule: { repeat: "yearly", maxDays: 3 } } })).rejects.toThrow(/schedule.maxDays: a server event does not take it; only a theme and an arc do/);
      const saved = await game.server.gm.draft({ ...event("lifeday", at(T0 + 2 * MIN), at(T0 + 7 * MIN)), title: "The lantern night", data: { holiday: "lifeday", schedule: { repeat: "yearly" } } });
      const id = /draft (\S+) saved \(event, version 1\)/.exec(saved)?.[1] ?? "";
      await store.setContentState(id, "approved", "operator", at(T0));
      const line = (from: number) => `${id}  [event] The lantern night (${short(from)} to ${short(from + 5 * MIN)}, every year): The season.`;
      const minute = async () => ({ ended: (await game.server.gm.clock()).lore, holidays: await game.server.gm.syncHolidays() });

      // told before it begins
      expect(await minute()).toEqual({ ended: [], holidays: [] });
      expect(await game.server.gm.lore({})).toContain(`upcoming: ${line(T0 + 2 * MIN)}`);
      expect(await game.server.gm.situation({ player: "kira" })).toContain(`upcoming event: The lantern night (${short(T0 + 2 * MIN)} to ${short(T0 + 7 * MIN)}, every year): The season.`);
      expect(await game.server.gm.lore({ id })).toContain(`runs ${at(T0 + 2 * MIN)} to ${at(T0 + 7 * MIN)}, and again every year`);

      // it runs: the holiday is started
      tick = T0 + 3 * MIN;
      expect(await minute()).toEqual({ ended: [], holidays: [`Life Day (lifeday) started for "The lantern night" (${id})`] });
      expect(await game.server.gm.lore({})).toContain(`running: ${line(T0 + 2 * MIN)}`);
      expect(await game.server.gm.situation({ player: "kira" })).toContain(`event: The lantern night (${short(T0 + 2 * MIN)} to ${short(T0 + 7 * MIN)}, every year): The season.`);

      // out of its time: the holiday is stopped, the event is not ended and is told to nobody
      tick = T0 + 7 * MIN;
      expect(await minute()).toEqual({ ended: [], holidays: ["Life Day (lifeday) stopped: no event that names it is in force"] });
      expect((await store.getContent(id))?.state).toBe("approved");
      expect(await game.server.gm.lore({})).toContain("(none running or near)");
      expect(await game.server.gm.situation({ player: "kira" })).not.toContain("The lantern night");
      tick = T0 + 200 * DAY;
      expect(await minute()).toEqual({ ended: [], holidays: [] });
      expect(await game.server.gm.lore({})).toContain("(none running or near)");

      // a year later it is told again with that year's dates, and runs again, with nobody touching it
      tick = yearOn(T0);
      expect(await minute()).toEqual({ ended: [], holidays: [] });
      expect(await game.server.gm.lore({})).toContain(`upcoming: ${line(yearOn(T0 + 2 * MIN))}`);
      tick = yearOn(T0 + 3 * MIN);
      expect(await minute()).toEqual({ ended: [], holidays: [`Life Day (lifeday) started for "The lantern night" (${id})`] });
      expect(await game.server.gm.lore({})).toContain(`running: ${line(yearOn(T0 + 2 * MIN))}`);
      expect(game.world.holidays.running).toEqual(["lifeday"]);
      tick = yearOn(T0 + 7 * MIN);
      expect(await minute()).toEqual({ ended: [], holidays: ["Life Day (lifeday) stopped: no event that names it is in force"] });
      expect(holidayCalls(game.calls)).toEqual(["start lifeday", "stop lifeday", "start lifeday", "stop lifeday"]);
      expect(game.world.holidays.running).toEqual([]);
      // it was never moved: one line in its history beside the draft
      expect((await store.contentHistory(id)).map((h) => h.what)).toEqual(["draft -> approved", "created"]);
      const view = (await game.server.gm.holidaysView()) as { events: Array<{ id: string; inForce: boolean }> };
      expect(view.events).toEqual([expect.objectContaining({ id, inForce: false })]);
    } finally {
      tick = T0;
    }
  });

  it("an event that does not come back is ended by the clock after its end, with nobody touching it, and its holiday is stopped (#495)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-when-")), "store.db");
    const game = await boot(file, ["kira"], false, { holidayVerb: true });
    const store = await sharedStore({ file }, {});
    const T0 = tick;
    const MIN = 60_000;
    try {
      const e = event("lifeday", at(T0 - MIN), at(T0 + 5 * MIN));
      await store.saveContent({ id: "one-night", kind: "event", title: "One night", summary: e.summary, text: e.text, data: JSON.stringify(e.data), author: "human", starts: e.starts, ends: e.ends }, "operator", at(T0));
      await store.setContentState("one-night", "approved", "operator", at(T0));
      expect((await game.server.gm.clock()).lore).toEqual([]);
      expect(await game.server.gm.syncHolidays()).toEqual([`Life Day (lifeday) started for "One night" (one-night)`]);
      expect(await game.server.gm.lore({})).toContain("running: one-night  [event] One night");

      // its end: the clock says so, in the entry and in the activity
      tick = T0 + 5 * MIN;
      const text = `the server event "One night" (one-night) is ended: its time ended ${at(T0 + 5 * MIN).slice(0, 16).replace("T", " ")} UTC, and it does not repeat`;
      expect((await game.server.gm.clock()).lore).toEqual([{ id: "one-night", kind: "event", title: "One night", what: "ended", text }]);
      expect(await store.getContent("one-night")).toMatchObject({ state: "ended", version: 1 });
      expect((await store.contentHistory("one-night"))[0]).toMatchObject({ who: "clock", what: "approved -> ended" });
      expect((await store.calls({ tool: "lore", role: "service" })).map((c) => `${c.client}: ${c.result}`)).toEqual([`clock: ${text}`]);
      // agents are told nothing of it any more
      expect(await game.server.gm.lore({})).toContain("(none running or near)");
      expect(await game.server.gm.lore({ kind: "event" })).toBe("(no event in the lore)");
      expect(await game.server.gm.situation({ player: "kira" })).not.toContain("One night");
      // the holiday it named is stopped, whichever of the two looked first; and again when the game is found running it
      expect(await game.server.gm.syncHolidays()).toEqual(["Life Day (lifeday) stopped: no event that names it is in force"]);
      tick = T0 + 6 * MIN;
      expect((await game.server.gm.clock()).lore).toEqual([]);
      expect(await game.server.gm.syncHolidays()).toEqual([]);
      game.world.holidays.running.push("lifeday");
      expect(await game.server.gm.syncHolidays()).toEqual(["Life Day (lifeday) stopped: no event that names it is in force"]);
      // archived, it names nothing: the holiday is the game's own again
      await store.setContentState("one-night", "archived", "operator", at(tick));
      game.world.holidays.running.push("lifeday");
      expect(await game.server.gm.syncHolidays()).toEqual([]);
      expect(holidayCalls(game.calls)).toEqual(["start lifeday", "stop lifeday", "stop lifeday"]);
    } finally {
      tick = T0;
    }
  });

  it("on a game whose bridge is older than this service's, the clock sends nothing and the page says why", async () => {
    const game = await boot(undefined, ["kira"], false, { helloBridge: 3 });
    const store = await sharedStore({ file: undefined }, game.settings);
    const NOW = tick;
    await store.saveContent({ id: "life-day", kind: "event", title: "Life Day", summary: "S", text: "T", data: JSON.stringify({ holiday: "lifeday" }), author: "human", starts: at(NOW - DAY), ends: at(NOW + DAY) }, "operator", at(NOW));
    await store.setContentState("life-day", "approved", "operator", at(NOW));
    expect(await game.server.gm.syncHolidays()).toEqual([]);
    expect(game.calls.filter((c) => c.method === "holiday")).toEqual([]);
    expect(((await game.server.gm.holidaysView()) as { missing?: string }).missing).toMatch(/this service speaks GM bridge 10; the game runs bridge 3/);
  });
});

describe("an event's attendance (#325)", () => {
  const DB = { databaseContainer: "nge-db", dbConnect: "u/p@localhost/FREEPDB1" };
  const at = (ms: number) => new Date(ms).toISOString();
  // kira and tobin are two characters of one account; vel is of another, and stays three minutes only. The game's
  // station ids are signed: a live server's are negative (#354), so the made-up game's first account is too
  const stations = { "101": "-2061234001", "102": "-2061234001", "103": "5002" };
  const attendanceData = (reward: Record<string, unknown> = { kind: "badge", name: "bdg_community_live_event" }) => ({
    attendance: { herald: { planet: "tatooine", x: 3470, z: -4850, mobile: "commoner", name: "The Herald" }, word: "present", reward },
  });
  const scene = (herald: string, kind: string, who: string, oid: string, ms: number, text?: string): AgentEvent =>
    parseEventLine(JSON.stringify({ ts: at(ms), type: "scene", scene: herald, actor: "9100", kind, who, who_oid: oid, ...(text ? { text } : {}) })) as AgentEvent;

  async function opened(file: string, data = attendanceData()) {
    const game = await boot(file, ["kira", "tobin", "vel"], false, { ...DB, stations });
    const store = await sharedStore({ file }, {});
    const T0 = tick;
    await store.saveContent({ id: "the-gathering", kind: "event", title: "The gathering", summary: "Everyone meets the herald.", text: "Come to Mos Eisley.", data: JSON.stringify(data), author: "human", starts: at(T0 - 60_000), ends: at(T0 + 3_600_000) }, "operator", at(T0));
    await store.setContentState("the-gathering", "approved", "operator", at(T0));
    return { game, store, T0 };
  }

  it("counts two characters of one account once, pays one badge, and a second close pays nothing", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db");
    const { game, store, T0 } = await opened(file);
    const did = await game.server.gm.syncEvents();
    expect(did.join("\n")).toMatch(/"The gathering" \(the-gathering\) opened: its herald .* counts 10 minutes within 16 m of the herald, or saying "present" to it once; every account that attends gets 1 × Live event badge \(community\)/);
    const run = await store.getEventRun("the-gathering");
    expect(run).toMatchObject({ state: "open", herald: expect.stringMatching(/^wh-[a-z0-9]{8}$/) });
    const herald = run?.herald ?? "";
    expect((await store.worldChanges()).find((c) => c.id === herald)).toMatchObject({ key: "event:the-gathering", kind: "npc" });
    // kira stands eleven minutes; tobin (her account's other character) says the word; vel stays three minutes
    await game.server.gm.gameEvents([
      scene(herald, "near", "Kira", "101", T0),
      scene(herald, "near", "Tobin", "102", T0 + 1000),
      scene(herald, "near", "Vel", "103", T0 + 2000),
      scene(herald, "heard", "Tobin", "102", T0 + 60_000, "I am Present!"),
      scene(herald, "left", "Vel", "103", T0 + 180_000),
      scene(herald, "left", "Tobin", "102", T0 + 240_000),
      scene(herald, "left", "Kira", "101", T0 + 660_000),
    ]);
    // the accounts are read once, from the game's database, and kept as a keyed hash: never the station id
    await game.server.gm.syncEvents();
    const rows = await store.attendance("the-gathering");
    expect(rows.map((a) => a.player)).toEqual(["kira", "tobin", "vel"]);
    expect(rows[0]?.account).toBe(rows[1]?.account);
    expect(rows[0]?.account).not.toBe(rows[2]?.account);
    expect(JSON.stringify(rows)).not.toContain("5001");
    expect(game.db.inputs.some((s) => /from players p where p\.character_object in \(101, 102, 103\)/.test(s) && /set transaction read only/.test(s))).toBe(true);
    // the end: closed, one payout for the account, none for vel
    tick = T0 + 3_600_000 + 60_000;
    expect((await game.server.gm.syncEvents()).join("\n")).toContain("closed: 2 character(s) attended by the rule (10 minutes within 16 m of the herald, or saying \"present\" to it once); 1 account(s) are paid 1 × Live event badge (community) at their next login; 1 more character(s) of an account already counted get nothing");
    expect((await store.payouts({ arc: "the-gathering" })).map((p) => p.player)).toEqual(["kira"]);
    expect((await store.worldChanges()).find((c) => c.key === "event:the-gathering")).toBeUndefined();
    await game.server.gm.payPending();
    expect(game.calls.filter((c) => c.method === "badge").map((c) => c.params)).toEqual([expect.objectContaining({ player: "kira", action: "grant", name: "bdg_community_live_event" })]);
    expect((await store.gifts({ arc: "the-gathering" })).map((g) => ({ player: g.player, kind: g.kind, source: g.source, value: g.value }))).toEqual([{ player: "kira", kind: "badge", source: "event", value: 1000 }]);
    // a second close, by the clock or by a person, pays nothing
    expect(await game.server.gm.closeEvent("the-gathering")).toMatch(/already closed: nothing more is paid/);
    await game.server.gm.syncEvents();
    await game.server.gm.payPending();
    expect(await store.payouts({ arc: "the-gathering" })).toHaveLength(1);
    expect(game.calls.filter((c) => c.method === "badge")).toHaveLength(1);
    // the page: by character, never by account
    const view = await game.server.gm.eventView("the-gathering");
    expect(view).toMatchObject({ state: "closed", reward: "1 × Live event badge (community)" });
    expect(view?.attendees.map((a) => [a.character, a.attended, a.paid, a.sameAccount])).toEqual([
      ["kira", true, true, false],
      ["tobin", true, false, true],
      ["vel", false, false, false],
    ]);
    expect(JSON.stringify(view)).not.toMatch(/account"|5001|5002/);
  });

  it("keeps the count over a restart of the service and of the game", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db");
    const { game, store, T0 } = await opened(file);
    await game.server.gm.syncEvents();
    const herald = (await store.getEventRun("the-gathering"))?.herald ?? "";
    await game.server.gm.gameEvents([scene(herald, "near", "Kira", "101", T0)]);
    // the service starts again on the same store: kira's open presence is still there
    const again = await boot(file, ["kira", "tobin", "vel"], false, { ...DB, stations });
    expect((await store.openPresences("kira")).map((a) => a.event)).toEqual(["the-gathering"]);
    await again.server.gm.gameEvents([scene(herald, "left", "Kira", "101", T0 + 6 * 60_000)]);
    expect((await store.attendance("the-gathering"))[0]?.seconds).toBe(360);
    // the game starts again: what was open closes when the old start was last seen up, and counting goes on after
    tick = T0 + 7 * 60_000;
    await again.server.gm.syncEvents();
    await again.server.gm.gameEvents([scene(herald, "near", "Kira", "101", T0 + 7 * 60_000)]);
    // the clock sees the game up a minute later, and then it is gone and started again
    tick = T0 + 8 * 60_000;
    await again.server.gm.syncEvents();
    again.cluster.startedAt = "2026-12-16T07:00:00.000000000Z";
    tick = T0 + 9 * 60_000;
    await again.server.gm.syncEvents();
    const after = (await store.attendance("the-gathering"))[0];
    expect(after?.since).toBeUndefined();
    expect(after?.seconds).toBeGreaterThanOrEqual(360 + 60);
    // a logout closes a presence too
    await again.server.gm.gameEvents([scene(herald, "near", "Kira", "101", T0 + 9 * 60_000), parseEventLine(JSON.stringify({ ts: at(T0 + 12 * 60_000), type: "logout", player: "Kira", oid: "101" })) as AgentEvent]);
    expect((await store.attendance("the-gathering"))[0]?.since).toBeUndefined();
    tick = T0 + 3_600_000 + 60_000;
    expect((await again.server.gm.syncEvents()).join("\n")).toContain("1 account(s) are paid");
  });

  it("an event that comes back every year has a new run each year, and pays an account once a year (#495)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db");
    const { game, store, T0 } = await opened(file, { ...attendanceData(), schedule: { repeat: "yearly" } } as ReturnType<typeof attendanceData>);
    const yearOn = (ms: number) => {
      const d = new Date(ms);
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      return d.getTime();
    };
    const year = new Date(T0 - 60_000).getUTCFullYear();
    try {
      // this year's window: a run of its own, named by the year its window began in
      expect((await game.server.gm.syncEvents()).join("\n")).toMatch(/"The gathering" \(the-gathering\) opened/);
      expect(await store.getEventRun("the-gathering")).toBeUndefined();
      const first = await store.getEventRun(`the-gathering@${year}`);
      expect(first).toMatchObject({ state: "open" });
      expect((await store.worldChanges()).find((c) => c.id === first?.herald)).toMatchObject({ key: `event:the-gathering@${year}`, kind: "npc" });
      await game.server.gm.gameEvents([scene(first?.herald ?? "", "near", "Kira", "101", T0), scene(first?.herald ?? "", "left", "Kira", "101", T0 + 660_000)]);
      tick = T0 + 3_600_000 + 60_000;
      expect((await game.server.gm.clock()).lore).toEqual([]);
      expect((await game.server.gm.syncEvents()).join("\n")).toContain(`the-gathering@${year} closed: 1 character(s) attended by the rule`);
      expect((await store.payouts({ arc: `the-gathering@${year}` })).map((p) => p.player)).toEqual(["kira"]);
      await game.server.gm.payPending();
      // between its windows: approved, nothing open, nothing placed
      tick = T0 + 100 * 86_400_000;
      expect(await game.server.gm.syncEvents()).toEqual([]);
      expect((await store.getContent("the-gathering"))?.state).toBe("approved");
      expect(await store.eventRuns({ states: ["open"] })).toEqual([]);

      // a year later: it opens again by itself, with a herald of its own, and counts from nothing
      tick = yearOn(T0);
      expect((await game.server.gm.syncEvents()).join("\n")).toMatch(/"The gathering" \(the-gathering\) opened/);
      const second = await store.getEventRun(`the-gathering@${year + 1}`);
      expect(second).toMatchObject({ state: "open" });
      expect(second?.herald).not.toBe(first?.herald);
      expect(await store.attendance(`the-gathering@${year + 1}`)).toEqual([]);
      // both characters of the account that was paid last year attend: the account is paid once this year
      const T1 = yearOn(T0);
      await game.server.gm.gameEvents([
        scene(second?.herald ?? "", "near", "Kira", "101", T1),
        scene(second?.herald ?? "", "heard", "Tobin", "102", T1 + 60_000, "present"),
        scene(second?.herald ?? "", "left", "Tobin", "102", T1 + 120_000),
        scene(second?.herald ?? "", "left", "Kira", "101", T1 + 660_000),
      ]);
      const during = await game.server.gm.eventView("the-gathering");
      expect(during).toMatchObject({ state: "open", year: year + 1 });
      expect(during?.earlier).toEqual([{ year, result: expect.stringContaining("closed: 1 character(s) attended") }]);
      tick = yearOn(T0 + 3_600_000 + 60_000);
      expect((await game.server.gm.syncEvents()).join("\n")).toContain(`the-gathering@${year + 1} closed: 2 character(s) attended by the rule`);
      expect(await store.payouts({ arc: `the-gathering@${year + 1}` })).toHaveLength(1);
      expect(await store.payouts({ arc: `the-gathering@${year}` })).toHaveLength(1);
      await game.server.gm.payPending();
      expect(game.calls.filter((c) => c.method === "badge")).toHaveLength(2);
      expect((await store.gifts({})).filter((g) => g.source === "event").map((g) => g.arc).sort()).toEqual([`the-gathering@${year}`, `the-gathering@${year + 1}`]);
      // a second look, and a person's close, pay nothing more
      await game.server.gm.syncEvents();
      expect(await game.server.gm.closeEvent("the-gathering")).toMatch(/already closed: nothing more is paid/);
      expect(await store.payouts({})).toHaveLength(2);
      expect(await game.server.gm.eventView("the-gathering")).toMatchObject({ state: "closed", year: year + 1 });
    } finally {
      tick = T0;
    }
  });

  it("an event the clock ended before its attendance was closed is still closed at its end and paid (#495)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db");
    const { game, store, T0 } = await opened(file);
    try {
      await game.server.gm.syncEvents();
      const herald = (await store.getEventRun("the-gathering"))?.herald ?? "";
      await game.server.gm.gameEvents([scene(herald, "near", "Kira", "101", T0)]);
      // the service was down over the end: the clock ends the event first, then the attendance is looked at
      tick = T0 + 3_600_000 + 5 * 60_000;
      expect((await game.server.gm.clock()).lore.map((m) => `${m.id} ${m.what}`)).toEqual(["the-gathering ended"]);
      expect((await game.server.gm.syncEvents()).join("\n")).toContain("the-gathering closed: 1 character(s) attended by the rule");
      expect(await store.getEventRun("the-gathering")).toMatchObject({ state: "closed", closed: at(T0 + 3_600_000) });
      expect((await store.payouts({ arc: "the-gathering" })).map((p) => p.player)).toEqual(["kira"]);
      expect((await store.worldChanges()).find((c) => c.key === "event:the-gathering")).toBeUndefined();
      // an event a person archives while it runs pays nobody, as before
      const other = await opened(join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db"));
      await other.game.server.gm.syncEvents();
      await other.store.setContentState("the-gathering", "archived", "operator", at(tick));
      expect((await other.game.server.gm.syncEvents()).join("\n")).toContain("the-gathering closed and NOT paid: it was taken out of the lore");
      // and so does one a person ends before its end: ended while it ran is taken out, not over
      tick = T0;
      const early = await opened(join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db"));
      await early.game.server.gm.syncEvents();
      await early.store.setContentState("the-gathering", "ended", "operator", at(tick));
      expect((await early.game.server.gm.syncEvents()).join("\n")).toContain("the-gathering closed and NOT paid: it was taken out of the lore");
      expect(await early.store.payouts({ arc: "the-gathering" })).toEqual([]);
    } finally {
      tick = T0;
    }
  });

  it("refuses a gear token under Official, warns of it under Custom, and pays a holiday's coin only on an event of that holiday", async () => {
    const official = await boot(undefined, ["kira"], false, { ...DB, ruleset: "official" });
    const gear = JSON.stringify(attendanceData({ kind: "static_item", name: "item_heroic_token_axkva_01_01", count: 5 }));
    expect((await official.server.gm.checkEvent(gear)).join("\n")).toMatch(/heroic jewellery with stats .* so this server's ruleset \(Official\) refuses it as an event's reward/);
    const custom = await boot(undefined, ["kira"], false, DB);
    expect(await custom.server.gm.checkEvent(gear)).toEqual([]);
    expect(() => checkContent({ kind: "event", title: "Coins", summary: "s", text: "t", starts: "2026-12-20T10:00:00Z", ends: "2026-12-20T12:00:00Z", data: attendanceData({ kind: "static_item", name: "item_event_halloween_coin", count: 20 }) }, "coins")).toThrow(/Galactic Moon Festival's currency, paid only while it runs/);
    expect(() => checkContent({ kind: "event", title: "Coins", summary: "s", text: "t", starts: "2026-12-20T10:00:00Z", ends: "2026-12-20T12:00:00Z", data: { ...attendanceData({ kind: "static_item", name: "item_event_halloween_coin", count: 20 }), holiday: "halloween" } }, "coins")).not.toThrow();
    expect(() => checkContent({ kind: "event", title: "No end", summary: "s", text: "t", starts: "2026-12-20T10:00:00Z", data: attendanceData() }, "no-end")).toThrow(/counts attendance needs ends/);
  });

  it("does not open without the game's database: attendance is counted by account", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-attend-")), "store.db");
    const game = await boot(file, ["kira"], false, {});
    const store = await sharedStore({ file }, {});
    await store.saveContent({ id: "no-db", kind: "event", title: "No database", summary: "s", text: "t", data: JSON.stringify(attendanceData()), author: "human", starts: at(tick - 60_000), ends: at(tick + 3_600_000) }, "operator", at(tick));
    await store.setContentState("no-db", "approved", "operator", at(tick));
    expect((await game.server.gm.syncEvents()).join("\n")).toMatch(/is not opened: attendance is counted by account, which is read from the game's database/);
    expect((await store.getEventRun("no-db"))?.state).toBe("waiting");
    expect((await store.worldChanges()).some((c) => c.key === "event:no-db")).toBe(false);
  });
});

describe("the audit report (#333)", () => {
  const DB = { databaseContainer: "nge-db", dbConnect: "u/p@localhost/FREEPDB1" };
  // kira (test list) and tobin (staff) share an account; zed is a third character of another team account
  // the game's station ids are signed, and a live server's are negative (#354)
  const team = ["T|101|-2061234001|kira", "T|102|-2061234001|tobin", "T|103|5002|zed", "L|102|A fine rifle|5000|100|1"];
  const shipped = { options: "[SharedLog]\n#logTarget=net:HOSTIP:44467\n", targets: "[SharedLog]\n#logTarget=file:logs/customerService.log{c-!CustomerService}\n" };

  it("is the developer's alone, and the web application's Tools page never runs it", () => {
    expect(MODES.filter((r) => holdsTool(r, "audit")).map((r) => r.name)).toEqual(["developer"]);
    expect(OPERATOR_BLOCKED_TOOLS.audit).toMatch(/names every account and character of the team/);
    expect(changesSomething("audit", {})).toBe(false);
  });

  it("shows what was given and by whom, calls that changed the game, the test list, the team by account and its listings, and what is not covered", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-audit-")), "store.db");
    const game = await boot(file, ["kira"], false, { ...DB, testCharacters: ["kira"], staffCharacters: ["tobin"], team, logging: shipped });
    const store = await sharedStore({ file }, {});
    await asPerson("operator", () => game.server.gm.grant({ player: "kira", kind: "static_item", name: "item_medpack", count: 2 }));
    const at = new Date(tick).toISOString();
    await store.recordCall({ ts: at, role: "developer", client: "a-coding-agent", tool: "spawn", args: JSON.stringify({ player: "kira", mobile: "womprat" }), result: "spawned 1 womprat beside kira", isError: false, ms: 3, player: "kira" });
    await store.recordCall({ ts: at, role: "developer", client: "a-coding-agent", tool: "status", args: "{}", result: "up", isError: false, ms: 1 });
    await store.recordCall({ ts: at, role: "operator", client: "web", tool: "test_list", args: JSON.stringify({ added: ["kira"], removed: [] }), result: "the test list: kira added", isError: false, ms: 0 });
    const out = await game.server.gm.audit({ days: 7 });
    expect(out).toContain("WHAT WAS GIVEN, BY WHOM");
    expect(out).toMatch(/- a person \(.*\): 1 gift\(s\), 2,000 credits' worth/);
    expect(out).toMatch(/gave kira static_item item_medpack x2/);
    expect(out).toContain("developer (a-coding-agent): spawn on kira: spawned 1 womprat beside kira");
    expect(out).not.toMatch(/: status/);
    expect(out).toContain("operator (web): the test list: kira added");
    expect(out).toContain("THE TEAM (from the test list and the staff characters: kira, tobin)");
    const accounts = [...out.matchAll(/^- (account [0-9a-f]{6}): (.*)$/gm)].map((m) => m[2]);
    expect(accounts.sort()).toEqual(["kira, tobin", "zed"]);
    expect(out).toMatch(/- tobin \(account [0-9a-f]{6}\): A fine rifle, buy now 5,000, minimum bid 100/);
    expect(out).toContain("- The game's customer service log: off: admin commands and their targets, trades");
    expect(out).toContain("- The game's god mode log: off");
    expect(out).toContain("To turn them on, add these lines to the game's exe/linux/localOptions.cfg (on a deployment that adds a custom folder's .cfg files to it, a .cfg file there) and restart the game with nobody online: [SharedLog] logTarget=file:logs/customerService.log{c-!CustomerService} logTarget=file:logs/godMode.log{c-!GodMode}");
    expect(out).toContain("/grantSkill (gives a skill)");
    // the account's id never leaves the database
    expect(out).not.toMatch(/5001|5002/);
    expect(game.db.inputs.some((s) => /lower\(p2\.uc_character_name\) in \('kira', 'tobin'\)/.test(s) && /set transaction read only/.test(s))).toBe(true);
    // the same report for the page
    const report = await game.server.gm.auditReport(7);
    expect(report.logging).toEqual({ toLogServer: "off", customerService: "off", godMode: "off" });
    expect(report.team.listings).toHaveLength(1);
  });

  it("says what it could not read: no database, no configuration", async () => {
    const game = await boot(undefined, ["kira"], false, { testCharacters: ["kira"] });
    const out = await game.server.gm.audit({});
    expect(out).toMatch(/not read: databaseContainer is not set/);
    expect(out).toMatch(/The game's customer service log: not known: exe\/linux\/localOptions\.cfg and exe\/linux\/logServerTargets\.cfg could not be read/);
    expect(out).toMatch(/THE GAME'S OWN LOGS.*\nnot read: whether the game writes its logs is not known/);
    await expect(game.server.gm.audit({ days: 400 })).rejects.toThrow(/days: how far back, a whole number from 1 to 90/);
  });

  // the two lines a server adds to localOptions.cfg (a deployment: its custom cfg folder) to turn both logs on
  const on = { options: `${shipped.options}[SharedLog]\nlogTarget=file:logs/customerService.log{c-!CustomerService}\nlogTarget=file:logs/godMode.log{c-!GodMode}\n`, targets: shipped.targets };
  const at = Date.parse("2026-12-17T12:30:00Z");
  const files = {
    "logs/customerService.log": { text: LOG_CURRENT, modified: at / 1000 - 60 },
    "logs/customerService.log.1": { text: LOG_ROTATED, modified: at / 1000 - 86_400 },
    "logs/godMode.log": { text: LOG_GOD_MODE, modified: at / 1000 - 1000 },
  };

  it("reads what the team did from the game's own logs when they are on: a rotated file, a half-written line, and never a player's line, an account or an address", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "gm-audit-")), "store.db");
    const game = await boot(file, ["kira"], false, { ...DB, testCharacters: ["kira"], staffCharacters: ["tobin"], team, logging: on, logFiles: files });
    const was = tick;
    tick = at;
    try {
      const out = await game.server.gm.audit({ days: 1 });
      expect(out).toContain("THE GAME'S OWN LOGS: WHAT THE TEAM DID (admin commands, god mode, trades, credits)");
      expect(out).toMatch(/read: logs\/customerService\.log \(all 2 KB\), logs\/customerService\.log\.1 \(all 1 KB\), logs\/godMode\.log \(all 1 KB\); 11 of 14 line\(s\) in the period are the team's \(matched by character and account\)/);
      expect(out).toContain("- 2026-12-17 12:00Z kira: command: /grantSkill combat_brawler_novice, target tobin");
      expect(out).toContain("- 2026-12-17 11:59Z kira: god mode: god mode on");
      expect(out).toContain("- 2026-12-17 12:02Z tobin: trade: tobin received A fine rifle (object/weapon/ranged/rifle/rifle_e11.iff) from zed");
      expect(out).toContain("- 2026-12-17 12:08Z mara (not on the lists: seen using an admin power): command: /setExperience combat_general 1000, target mara");
      expect(out).toContain("- 2026-12-16 20:00Z kira: command: /setFaction rebel, target zed");
      // before the period, the half-written last line, and the players' own lines are left out
      expect(out).not.toMatch(/badge_old|half writ/);
      for (const s of LOG_SECRETS) expect(out).not.toContain(s);
      // Not covered shrinks: the logs are no longer listed as off, and the god mode log starts inside the period
      const covered = out.slice(out.indexOf("NOT COVERED"));
      expect(covered).not.toMatch(/customer service log: off|god mode log: off|Bazaar sales and bids before now/);
      expect(covered).toContain("- The game's god mode log, before 2026-12-17 11:59Z: its files start there");
      expect(covered).not.toContain("The game's customer service log, before");
      const report = await game.server.gm.auditReport(1);
      expect(report.logging.files).toEqual({ customerService: "logs/customerService.log", godMode: "logs/godMode.log" });
      expect(report.gameLog.files.map((f) => `${f.log}: ${f.path}`)).toEqual(["the customer service log: logs/customerService.log", "the customer service log: logs/customerService.log.1", "the god mode log: logs/godMode.log"]);
      expect(JSON.stringify(report)).not.toMatch(/kirasecret|10\.20\.30|2233733295/);
    } finally {
      tick = was;
    }
  });

  it("counts a god's client housekeeping in one line and lists it only when asked; an admin command written twice is shown once (#389)", async () => {
    const minute = { "logs/customerService.log": { text: LOG_GOD_MINUTE, modified: at / 1000 }, "logs/godMode.log": files["logs/godMode.log"] };
    const game = await boot(undefined, ["kira"], false, { ...DB, testCharacters: ["kira"], staffCharacters: ["tobin"], team, logging: on, logFiles: minute });
    const was = tick;
    tick = Date.parse("2026-12-17T13:30:00Z");
    try {
      const out = await game.server.gm.audit({ days: 1 });
      expect(out).toContain("4 client housekeeping command(s) not shown above: the game client's own requests for what a window shows");
      expect(out).toContain("(kira 4: getAttributesBatch 2, GETATTRIBUTES 1, requestDraftSlotsBatch 1). housekeeping=true lists them.");
      expect(out).not.toContain("getAttributesBatch 9001");
      // what she typed or clicked is shown; the item created twice in a second is shown twice, not four times
      expect(out).toContain("kira: in god mode: /spatialChatInternal 0 0 0 0 0 hello there");
      expect(out).toContain("kira: in god mode: /openContainer, target object 9004");
      expect(out.split("kira: command: /createStaticItem item_stimpack_a, target tobin").length - 1).toBe(2);
      const listed = await game.server.gm.audit({ days: 1, housekeeping: true });
      expect(listed).toContain("  2026-12-17 13:00Z kira: in god mode: /getAttributesBatch 9001 0 9002 3");
      expect(listed).not.toContain("housekeeping=true lists them");
      // the page gets the lines with the report, to show them on request
      const report = await game.server.gm.auditReport(1);
      expect(report.gameLog.housekeeping.count).toBe(4);
      expect(report.gameLog.housekeeping.actions).toHaveLength(4);
      for (const s of LOG_SECRETS) expect(listed).not.toContain(s);
    } finally {
      tick = was;
    }
  });

  it("reads a large log from its end only, and says how far back it reached", async () => {
    const filler = "20261217100000:SwgGameServer:4242:CustomerService:Bank:Player Vex Orrin(201) StationId(7007) has added NonPlayerObject a crate(9100) object/tangible/crate.iff\n";
    const big = `${filler.repeat(Math.ceil((LOG_READ_BYTES + 400_000) / filler.length))}${LOG_CURRENT}`;
    const game = await boot(undefined, ["kira"], false, { ...DB, testCharacters: ["kira"], staffCharacters: ["tobin"], team, logging: on, logFiles: { "logs/customerService.log": { text: big, modified: at / 1000 }, "logs/godMode.log": files["logs/godMode.log"] } });
    const was = tick;
    tick = at;
    try {
      const out = await game.server.gm.audit({ days: 1 });
      expect(out).toMatch(/logs\/customerService\.log \(the newest 4 MB of 4\.4 MB\)/);
      expect(out).toContain("- The game's customer service log, before 2026-12-17 10:00Z: only the newest 4 MB of it is read");
      // the team's lines at the file's end are all there
      expect(out).toContain("- 2026-12-17 12:00Z kira: command: /grantSkill combat_brawler_novice, target tobin");
      expect(out).not.toContain("Vex");
    } finally {
      tick = was;
    }
  });

  it("says a log that is on and not written yet is not read, and why", async () => {
    const game = await boot(undefined, ["kira"], false, { ...DB, testCharacters: ["kira"], team, logging: on });
    const out = await game.server.gm.audit({ days: 1 });
    expect(out).toContain("not read: the customer service log: the game has not written logs/customerService.log: the game writes it from its first start after the line was added to its configuration");
    expect(out).toContain("- The game's customer service log: on, but not read: the game has not written logs/customerService.log");
  });
});

describe("the Writer fills in an arc's form and a story's, and suggests a value for one field (#433)", () => {
  /**
   * The made-up game with what stands between the Writer and a saved arc: the author's tools (what the Writer looks
   * names up with), the web application's check that saves nothing and its save route, wired to the game as main.ts
   * wires them, and the form as the Server lore page holds it, with its tools run as the page runs them.
   */
  async function page(kind: "arc" | "story" | "cast" = "arc", open: Partial<LoreDraft> = {}) {
    const file = join(mkdtempSync(join(tmpdir(), "swg-form-")), "stories.db");
    const game = await boot(file);
    let gm: Awaited<ReturnType<typeof boot>>["server"]["gm"] | undefined;
    const tools = createTools(game.settings, game.docker, game.clock, { onServer: (s) => (gm = s.gm) });
    const plain: McpOptions = { name: "test", version: "0.0.0", instructions: "", role: "developer", tools };
    const context = roleContext(game.settings, async (name, signal) => gm?.questItem(name, signal), { mapPlaces: async (signal) => gm?.mapPlaces(signal), holds: async (player, item, signal) => gm?.holds(player, item, signal), templateClass: async (template, signal) => gm?.templateClass(template, signal) ?? { class: "unread", why: "no game" }, objectFitRefusal: async (name, use, signal) => gm?.objectFitRefusal(name, use, signal), callFacts: async (tool, args, signal) => gm?.callFacts(tool, args, signal), turnStory: async (turn, signal) => gm?.turnStory(turn, signal) });
    const author = roleNamed("author");
    if (!author) throw new Error("no author role");
    /** The Writer's own tools: the author role's, and no other. */
    const writer = roleOptions(plain, author, context);
    const looksUp = async (name: string, args: Record<string, unknown>) => (await runTool(writer, name, args, { id: "1", client: "studio" })).text;
    const store = await sharedStore({ file }, game.settings);
    const web = createWeb({
      store: async () => store,
      info: async () => ({ version: "9.9.9" }),
      groundPlanets: ["naboo", "tatooine"],
      // the tools as main.ts lists them for the pages: a story's form and set_story are cut from `draft`'s description
      tools: () => tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters, roles: [] })),
      verifyStory: async (plan) => (await gm?.checkStory(plan)) ?? [],
      verifyArc: async (phases) => (await gm?.checkArc(phases)) ?? [],
      confirmNames: async (refs) => (await gm?.checkNames(refs)) ?? refs.map(() => ({ state: "unchecked" as const, why: "this server has no game to ask" })),
    });
    const http = await serveHttp(plain, { port: 0, host: "127.0.0.1", token: "t".repeat(32), web });
    closers.push(() => new Promise((done) => http.close(() => done(undefined))));
    const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
    const post = (path: string, body: unknown) => fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    const lists = { planets: ["naboo", "tatooine"] };
    // what a story's data holds, as the page reads it: from /api/tools, the description of the tool `draft`
    const listed = (await (await fetch(`${base}/api/tools`)).json()) as { tools: Array<{ name: string; parameters: { properties?: Record<string, FieldSpec> } }> };
    const storyData = listed.tools.find((tool) => tool.name === "draft")?.parameters.properties?.data?.properties;
    // `open`: the entry the form was opened on, when it is one that is saved already
    let form = formAsked(formStarted({ ...EMPTY_DRAFT, kind, ...open }));
    /** One call of a form tool, as pages/lore.tsx runs it: the answer the Writer reads. */
    async function calls(tool: string, args: unknown): Promise<string> {
      const done = await applied({
        now: () => form.draft,
        build: (draft) => (tool === "set_fields" ? setFields(draft, args, lists) : tool === "set_story" ? setStory(draft, args, storyData, lists) : arcTool(tool, draft, args, lists)),
        check: async (draft) => (await (await post("/api/content/check", standIn(entryOf(draft)))).json()) as FormCheck,
      });
      if (!done.ok) {
        form = refusedStep(form, refusedLine(done.problems));
        return refusedAnswer(done.problems);
      }
      form = formWritten(form, done.draft, done.line ?? setLine(done.set));
      return done.line ? didAnswer(done.draft, done.line, done.check) : setAnswer(done.draft, done.set, done.check);
    }
    // a suggestion for one field, as pages/lore.tsx runs suggest_field: shown beside the field, the form left as it is
    let shown: Suggestions = {};
    async function suggests(field: string, args: unknown): Promise<string> {
      let suggestion: Suggestion | undefined;
      const done = await applied({
        now: () => form.draft,
        build: (draft) => {
          const built = suggestField(draft, args, field, lists);
          suggestion = built.ok ? built.suggestion : undefined;
          return built;
        },
        check: async (draft) => (await (await post("/api/content/check", standIn(entryOf(draft)))).json()) as FormCheck,
      });
      if (!done.ok || !suggestion) {
        const problems = done.ok ? [] : done.problems;
        form = refusedStep(form, refusedLine(problems));
        return notSuggestedAnswer(problems);
      }
      shown = suggestionShown(shown, suggestion);
      return suggestedAnswer(field);
    }
    /** The person presses Use beside a field. */
    function uses(field: string): boolean {
      const suggestion = shown[field];
      const built = suggestion ? suggestionUsed(form.draft, suggestion, lists) : undefined;
      if (!built?.ok) return false;
      form = formTyped(form, built.draft);
      shown = suggestionGone(shown, field);
      return true;
    }
    const story = kind === "story" ? setStoryTool(storyData, lists) : undefined;
    const offered = [setFieldsTool(kind, lists), ...(kind === "arc" ? arcTools(lists) : []), ...(story ? [story] : [])];
    /** The person changes the form themselves. */
    const types = (draft: LoreDraft) => {
      form = formTyped(form, draft);
    };
    return { ...game, store, looksUp, calls, suggests, uses, types, shown: () => shown, suggestTool: (field: string) => suggestFieldTool(kind, field, lists), form: () => form, writer, offered, save: (id?: string) => post("/api/content", entryOf(form.draft, id)) };
  }

  it("an entry kept from before with a field its kind does not have: the Writer's calls are still held to the game, the form names the field, and it is saved once a person took it out (#494)", async () => {
    // as an earlier version saved it: the save took any field then
    const held = { mobile: "criminal", owes: "a smuggler" };
    const kept = { title: "The fence of Anchorhead", summary: "Buys what the raiders take.", text: "A quiet dealer behind the cantina." };
    const { store, calls, types, form, save } = await page("cast", { ...kept, data: JSON.stringify(held) });
    await store.saveContent({ id: "the-fence-0001", kind: "cast", ...kept, data: JSON.stringify(held), author: "human" }, "operator", new Date(NOW).toISOString());
    const said = "data.owes is not a field of a cast entry. The data of a cast entry has mobile, mood and knows: take it out, and put what it says in one of those or in the entry's text";
    // the form says it beside the list of what the entry holds, and holds the save back
    expect(strayDetails("cast", form().draft.data)).toEqual(["owes"]);
    expect(stillNeeded(formProblems(form().draft))).toEqual(["Take out owes"]);
    // the field hides nothing: a creature the game does not have is refused as on any form
    expect(await calls("set_fields", { mobile: "crime_lord" })).toBe('Refused, nothing was set in the form. the game has no creature "crime_lord" (close: criminal, crimelord_guard). Fix it and set it again.');
    // a call that is fine is taken, and the Writer is told what a save would still be refused for
    const taken = await calls("set_fields", { summary: "Buys what the raiders take, and asks nothing." });
    expect(taken).toContain("Set in the form: summary.");
    expect(taken).toContain(`a save now would be refused, for what the form lacked before this call. Set it if the person asked for it; otherwise it is theirs to fill in.\n- ${said}`);
    // the save says the same sentence, and nothing was written
    const refused = await save("the-fence-0001");
    expect([refused.status, await refused.json()]).toMatchObject([400, { error: said }]);
    expect(await store.getContent("the-fence-0001")).toMatchObject({ version: 1, data: JSON.stringify(held) });
    // the person presses "Take out owes", having written what it said into what the character knows
    types({ ...form().draft, data: dataOf({ mobile: "criminal", knows: ["Owes a smuggler."] }) });
    expect(formProblems(form().draft)).toEqual([]);
    expect((await save("the-fence-0001")).status).toBe(200);
    expect(await store.getContent("the-fence-0001")).toMatchObject({ version: 2, summary: "Buys what the raiders take, and asks nothing.", data: JSON.stringify({ mobile: "criminal", knows: ["Owes a smuggler."] }) });
  });

  it("an arc from one paragraph: no id typed, what the game does not have refused with the reason, and nothing saved until the person saves", async () => {
    const { store, looksUp, calls, form, writer, offered, save } = await page();
    // "Tusken raiders press on Anchorhead for a week; the town holds or falls." The scripted model's calls follow,
    // in the order a model makes them. It holds the form's tools and the author's, and none that saves.
    expect(offered.map((tool) => tool.name)).toEqual(["set_fields", "add_phase", "change_phase", "remove_phase", "add_world_change", "change_world_change", "remove_world_change", "set_rewards", "set_arc_plan"]);
    expect(writer.tools.map((tool) => tool.name)).toContain("catalog");

    expect(await calls("set_fields", { title: "The Anchorhead raids", summary: "Raiders press on Anchorhead for a week; the town holds or falls.", text: "Raiders come down from the Jundland Wastes and strike the farms around Anchorhead.", planets: ["tatooine"], sides: ["neutral", "rebel"], levels: { min: 10 } })).toContain("Set in the form: title, summary, text, planets, sides, levels.");
    expect(await calls("add_phase", { title: "The raids", text: "Raiders strike the moisture farms at night.", days: 3 })).toMatch(/^Added phase 1: The raids\. Nothing was saved/);
    expect(await calls("add_phase", { title: "The siege", text: "Anchorhead is cut off until the raiders are driven back.", days: 5, count: 30, counts: "raiders defeated by anyone" })).toContain("phase 2: The siege");

    // a creature: the name the model first gives is not the game's, and the refusal says which names are
    const raiders = { phase: 1, kind: "npc", planet: "tatooine", x: 60, z: -5100, name: "a raider", count: 3, attackable: true };
    const wrong = await calls("add_world_change", { ...raiders, mobile: "crime_lord" });
    expect(wrong).toMatch(/^Refused, nothing was set in the form\./);
    expect(wrong).toContain("crime_lord");
    expect(wrong).toContain('the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard.');
    const close = /Names with "crime": ([a-z0-9_]+)/.exec(wrong)?.[1];
    expect(close).toBe("criminal");
    expect(form().draft.data).not.toContain("world");
    expect(await calls("add_world_change", { ...raiders, mobile: close })).toContain(`world change 1: {"kind":"npc","planet":"tatooine","x":60,"z":-5100,"mobile":"criminal","name":"a raider","count":3,"attackable":true}`);

    // a place: the point is in a lake, where nobody can stand
    const lake = await calls("add_world_change", { phase: 2, kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 100, z: 100 });
    expect(lake).toMatch(/^Refused, nothing was set in the form\./);
    expect(lake).toContain("tatooine 100, 100");
    // the Writer asks the game about a point before it uses one: the author's own lookup, the same answer
    expect(await looksUp("catalog", { kind: "place", query: "tatooine 100 100" })).toBe("[place] tatooine 100, 100: under water (1.4 m deep); no good point within 40 m");
    expect(await looksUp("catalog", { kind: "place", query: "tatooine 60 -5000" })).toContain("a player can stand here");
    expect(await calls("add_world_change", { phase: 2, kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 60, z: -5000 })).toMatch(/^Added a world change to phase 2: an object\./);

    // a reward: an item the game does not have, then credits
    const item = await calls("set_rewards", { phase: 2, rewards: [{ kind: "static_item", name: "item_made_up", count: 1 }] });
    expect(item).toMatch(/^Refused, nothing was set in the form\./);
    expect(item).toContain("item_made_up");
    expect(await calls("set_rewards", { phase: 2, rewards: [{ kind: "credits", count: 500 }] })).toMatch(/^Set what phase 2 pays: 1 reward\./);
    const last = await calls("set_arc_plan", { outcomes: [{ id: "held", label: "Anchorhead held" }, { id: "fell", label: "Anchorhead fell" }], onTime: "fell", onCount: "held" });
    expect(last).toMatch(/^Set how it can end\./);
    expect(last).toContain("The service's check of the whole form: it would take this form as it is.");

    // what the person reads under the box: a line for each call, never its arguments
    expect(form().steps.map((step) => step.line)).toEqual([
      "Set the title, the summary, the text, where it applies, the sides it is for and the levels it is for.",
      "Added phase 1: The raids.",
      "Added phase 2: The siege.",
      expect.stringMatching(/^Refused: .*crime_lord/),
      "Added a world change to phase 1: characters.",
      expect.stringMatching(/^Refused: .*tatooine 100, 100/),
      "Added a world change to phase 2: an object.",
      expect.stringMatching(/^Refused: .*item_made_up/),
      "Set what phase 2 pays: 1 reward.",
      "Set how it can end.",
    ]);
    // nothing was saved by any of it: the Writer fills the form, the person saves
    expect(await store.listContent({})).toEqual([]);

    const saved = await save();
    expect(saved.status).toBe(200);
    const [entry] = await store.listContent({ kind: "arc" });
    // who and where as the Writer set it (#496): kept in the scope, in the service's order, the highest level filled in
    expect(entry).toMatchObject({ kind: "arc", state: "draft", title: "The Anchorhead raids", author: "human", scope: { planets: ["tatooine"], sides: ["rebel", "neutral"], levels: { min: 10, max: 90 } } });
    expect(JSON.parse(entry?.data ?? "{}")).toEqual({
      phases: [
        { title: "The raids", text: "Raiders strike the moisture farms at night.", days: 3, world: [{ kind: "npc", planet: "tatooine", x: 60, z: -5100, name: "a raider", count: 3, attackable: true, mobile: "criminal" }] },
        { title: "The siege", text: "Anchorhead is cut off until the raiders are driven back.", days: 5, count: 30, counts: "raiders defeated by anyone", world: [{ kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 60, z: -5000 }], rewards: [{ kind: "credits", count: 500 }], onTime: "fell", onCount: "held" },
      ],
      outcomes: [{ id: "held", label: "Anchorhead held" }, { id: "fell", label: "Anchorhead fell" }],
    });
  });

  it("a story from one paragraph: its quests and steps written whole, what the game does not have refused, and nothing saved until the person saves", async () => {
    const { store, looksUp, calls, form, writer, offered, save } = await page("story");
    // "A moisture farmer's letter never arrived; find out why, and drive off whoever took it." The scripted
    // model's calls follow. It holds the form's two tools and the author's, and none that saves or starts a story.
    expect(offered.map((tool) => tool.name)).toEqual(["set_fields", "set_story"]);
    expect(writer.tools.map((tool) => tool.name)).toContain("catalog");

    expect(await calls("set_fields", { title: "The letter that never came", summary: "A farmer's letter never arrived; find out why.", text: "A moisture farmer outside Anchorhead wrote for help. The letter never arrived." })).toContain("Set in the form: title, summary, text.");

    const voice = { kind: "message", title: "A voice on the comm", text: "Listen to the farmer.", message: "My letter never reached town. Come to the well." };
    const well = { kind: "go", title: "The well", text: "Go to the well outside Anchorhead.", planet: "tatooine", x: 60, z: -5000, place: "The well" };
    const thieves = { kind: "hunt", title: "The thieves", text: "Drive off whoever took the letter.", planet: "tatooine", x: 60, z: -5100, place: "The thieves' camp", count: 3 };
    const letter = { kind: "find", title: "The letter", text: "Find the letter in the camp.", planet: "tatooine", x: 60, z: -5100, place: "The camp", thing: { name: "A folded letter", text: "A letter, never sent." } };
    const written = (creature: string, found: Record<string, unknown>, rewards: unknown[]) => ({
      level: 12,
      quests: [
        { title: "The letter that never came", text: "Find out why the farmer's letter never arrived.", steps: [voice, well] },
        { title: "The thieves' camp", text: "Take the letter back.", steps: [{ ...thieves, creature }, found], rewards },
      ],
    });
    const credits = [{ kind: "credits", count: 300 }];

    // a creature the game does not have: the whole call is refused with the names that are near, and the form holds no quest
    const wrong = await calls("set_story", written("crime_lord", letter, credits));
    expect(wrong).toBe('Refused, nothing was set in the form. the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard. Fix it and set it again.');
    expect(form().draft.data).toBe("");
    // a field of another kind of step: refused by the form's own description, before the service is asked
    expect(await calls("set_story", written("criminal", { ...letter, creature: "criminal" }, credits))).toContain("quest 2, step 2: creature is for kind hunt, not for find. Leave it out.");
    // a point in a lake, where nobody can stand; the author's own lookup says the same of it
    const lake = await calls("set_story", written("criminal", { ...letter, x: 100, z: 100 }, credits));
    expect(lake).toContain('the place of the thing to find "The letter" (The camp) is at tatooine 100, 100, which is under water (1.4 m deep)');
    expect(await looksUp("catalog", { kind: "place", query: "tatooine 100 100" })).toBe("[place] tatooine 100, 100: under water (1.4 m deep); no good point within 40 m");
    expect(await looksUp("catalog", { kind: "place", query: "tatooine 60 -5100" })).toContain("a player can stand here");
    // a reward the game does not have, and one above what the game's own quests pay at the story's level
    expect(await calls("set_story", written("criminal", letter, [{ kind: "static_item", name: "item_made_up", count: 1 }]))).toContain('the game has no item named "item_made_up"');
    const much = await calls("set_story", written("criminal", letter, [{ kind: "credits", count: 5000000 }]));
    expect(much).toContain("pays 5,000,000 credits to a character (level 12): the game's own quests pay at most");
    expect(much).toMatch(/lower the reward, or the story's level if it is written for higher\. Fix it and set it again\.$/);
    expect(form().draft.data).toBe("");

    const taken = await calls("set_story", written("criminal", letter, credits));
    expect(taken).toMatch(/^Wrote the story: 2 quests with 4 steps\. Set the level it is written for\. Nothing was saved: the person saves\./);
    expect(taken).toContain("quest 2: The thieves' camp");
    expect(taken).toContain(`  step 1: ${JSON.stringify({ ...thieves, creature: "criminal" })}`);
    expect(taken).toContain("- level: 12");
    expect(taken).toContain("The service's check of the whole form: it would take this form as it is.");
    // "make it for level 20" afterwards is the level alone: the quests stay as they are
    expect(await calls("set_story", { level: 20 })).toMatch(/^Set the level it is written for\./);

    // what the person reads under the box: a line for each call, never its arguments
    expect(form().steps.map((step) => step.line)).toEqual([
      "Set the title, the summary and the text.",
      expect.stringMatching(/^Refused: .*crime_lord/),
      "Refused: quest 2, step 2: creature is for kind hunt, not for find. Leave it out.",
      expect.stringMatching(/^Refused: .*tatooine 100, 100/),
      expect.stringMatching(/^Refused: .*item_made_up/),
      expect.stringMatching(/^Refused: .*5,000,000 credits.*higher\.$/),
      "Wrote the story: 2 quests with 4 steps. Set the level it is written for.",
      "Set the level it is written for.",
    ]);
    expect(Object.keys(form().marks).sort()).toEqual(["data.level", "data.quests", "summary", "text", "title"]);
    // nothing was saved by any of it: the Writer fills the form, the person saves
    expect(await store.listContent({})).toEqual([]);

    const saved = await save();
    expect(saved.status).toBe(200);
    const [entry] = await store.listContent({ kind: "story" });
    expect(entry).toMatchObject({ kind: "story", state: "draft", title: "The letter that never came", author: "human" });
    // the service keeps the story as its own check read it: each quest with its rewards, a hunt with its default
    expect(JSON.parse(entry?.data ?? "{}")).toEqual({
      level: 20,
      quests: [
        { title: "The letter that never came", text: "Find out why the farmer's letter never arrived.", steps: [voice, well], rewards: [] },
        { title: "The thieves' camp", text: "Take the letter back.", steps: [{ ...thieves, creature: "criminal", spawn: true }, letter], rewards: credits },
      ],
    });
  });

  it("a suggestion for one field: what the game does not have is not shown, and what is shown is not in the form until Use is pressed", async () => {
    const { store, calls, suggests, uses, shown, suggestTool, form, save } = await page("cast");
    expect(await calls("set_fields", { title: "The fence of Anchorhead", summary: "Buys what the raiders take.", text: "A quiet dealer behind the cantina." })).toContain("Set in the form: title, summary, text.");
    // the person presses Suggest beside "Appears as": the Writer holds this one tool, for this one field
    expect(suggestTool("mobile")?.parameters.properties).toMatchObject({ field: { enum: ["mobile"] } });

    // a creature the game does not have: refused with the names that are near, and nothing is shown
    const wrong = await suggests("mobile", { field: "mobile", value: "crime_lord" });
    expect(wrong).toBe('Refused, nothing is shown. the game has no creature "crime_lord" (close: criminal, crimelord_guard). Fix it and suggest again.');
    expect(shown()).toEqual({});
    // one the game has: shown beside the field, and the form is as it was
    expect(await suggests("mobile", { field: "mobile", value: "criminal" })).toBe("Shown beside the field mobile (Appears as) for the person to use or dismiss. Nothing was set in the form.");
    expect(shown()).toEqual({ mobile: { field: "mobile", value: "criminal", shown: "criminal" } });
    expect(form().draft.data).toBe("");
    expect(form().steps.map((step) => step.line)).toEqual(["Set the title, the summary and the text.", expect.stringMatching(/^Refused: .*crime_lord/)]);

    // Use: the person's own change, with no mark of the Writer's; then the person saves
    expect(uses("mobile")).toBe(true);
    expect(JSON.parse(form().draft.data)).toEqual({ mobile: "criminal" });
    expect(Object.keys(form().marks).sort()).toEqual(["summary", "text", "title"]);
    expect(shown()).toEqual({});
    expect(await store.listContent({})).toEqual([]);
    expect((await save()).status).toBe(200);
    const [entry] = await store.listContent({ kind: "cast" });
    expect(JSON.parse(entry?.data ?? "{}")).toMatchObject({ mobile: "criminal" });
  });
});

// Who and where (#496): an entry's sides and levels, held by the service against what the game says of a character.
// The made-up game answers a side and a level (world.sides, levels) in the bridge's own words.
function whoAndWhere(label: string, where: () => Promise<{ storyFile?: string; databaseUrl?: string }>) {
  describe(`who and where, ${label} (#496)`, () => {
    const arc = {
      kind: "arc",
      title: "The Anchorhead cell",
      summary: "A Rebel cell gathers at Anchorhead.",
      text: "The Alliance needs hands on Tatooine.",
      data: { phases: [{ title: "The call", text: "Rebel agents ask for couriers.", count: 6, counts: "messages carried", rewards: [{ kind: "credits", count: 500 }] }, { title: "The strike", text: "The cell moves." }] },
    };
    const id = (text: string) => /draft (\S+) saved/.exec(text)?.[1] ?? "";

    it("a draft says its sides and levels, keeps them on a rewrite, and a kind that is for nobody in particular is refused them", async () => {
      const at = await where();
      const { server } = await boot(at.storyFile, ["kira"], false, at);
      const store = await sharedStore({ databaseUrl: at.databaseUrl, file: at.storyFile }, {});
      const saved = await server.gm.draft({ ...arc, title: "The Anchorhead cell, drafted", planets: ["tatooine"], sides: ["Rebel"], levels: { min: 20, max: 40 } });
      expect(saved).toContain("applies on tatooine, to side rebel; levels 20 to 40.");
      expect((await store.getContent(id(saved)))?.scope).toEqual({ planets: ["tatooine"], sides: ["rebel"], levels: { min: 20, max: 40 } });
      // a rewrite that names none of the three keeps all three; one that names a word changes that word alone
      await server.gm.draft({ ...arc, title: "The Anchorhead cell, drafted", id: id(saved), text: "The Alliance needs more hands." });
      expect((await store.getContent(id(saved)))?.scope).toEqual({ planets: ["tatooine"], sides: ["rebel"], levels: { min: 20, max: 40 } });
      await server.gm.draft({ ...arc, title: "The Anchorhead cell, drafted", id: id(saved), planets: [] });
      expect((await store.getContent(id(saved)))?.scope).toEqual({ planets: [], sides: ["rebel"], levels: { min: 20, max: 40 } });
      const open = await server.gm.draft({ ...arc, title: "The Anchorhead cell, drafted", id: id(saved), sides: [], levels: {} });
      expect(open).toContain("applies everywhere.");
      expect((await store.getContent(id(saved)))?.scope).toBeUndefined();
      expect((await store.contentHistory(id(saved))).map((h) => h.what)).toEqual(["edited (who: side rebel; levels 20 to 40 to everyone)", "edited (where: tatooine to everywhere)", "edited", "created"]);
      // refused: a side the game does not have, levels the wrong way round, and a kind that takes neither
      await expect(server.gm.draft({ ...arc, title: "Another", sides: ["hutt"] })).rejects.toThrow(/sides: hutt is not a side\. The sides: rebel, imperial, neutral/);
      await expect(server.gm.draft({ ...arc, title: "Another", levels: { min: 50, max: 10 } })).rejects.toThrow(/the lowest \(50\) is above the highest \(10\)/);
      await expect(server.gm.draft({ kind: "cast", title: "Marta", summary: "A farmer.", text: "She farms.", sides: ["rebel"] })).rejects.toThrow(/a cast takes no sides: only a theme, a server event and an arc are for some characters/);
      await expect(server.gm.draft({ kind: "event", title: "Life Day", summary: "The holiday.", text: "Lights.", starts: "2026-12-20T18:00:00Z", ends: "2026-12-27T18:00:00Z", data: { holiday: "lifeday" }, sides: ["rebel"] })).rejects.toThrow(/names a holiday is for everyone/);
    });

    it("situation tells a theme, an event and an arc to the characters they are for, by what the game says of the character, and lore says who each line is for", async () => {
      const at = await where();
      const { server, world, levels } = await boot(at.storyFile, ["kira"], false, at);
      const store = await sharedStore({ databaseUrl: at.databaseUrl, file: at.storyFile }, {});
      const cell = id(await server.gm.draft({ ...arc, planets: ["tatooine"], sides: ["rebel"], levels: { min: 20, max: 40 } }));
      const garrison = id(await server.gm.draft({ kind: "theme", title: "The garrison tightens", summary: "Patrols double.", text: "Stormtroopers on every corner.", sides: ["imperial"] }));
      const peace = id(await server.gm.draft({ kind: "theme", title: "The long peace", summary: "Nothing stirs.", text: "Quiet." }));
      const veterans = id(await server.gm.draft({ kind: "event", title: "Veterans' muster", summary: "Old hands gather.", text: "A muster.", starts: "2026-12-16T06:00:00Z", ends: "2026-12-30T23:00:00Z", levels: { min: 80 } }));
      for (const c of [cell, garrison, peace, veterans]) await store.setContentState(c, "approved", "operator", "2026-12-16T12:10:00.000Z");
      await asPerson("operator", () => server.gm.arc({ action: "start", arc: cell }));
      const arcLine = 'arc: The Anchorhead cell, phase 1 of 2 "The call": 0 of 6 messages carried. Rebel agents ask for couriers. [tatooine; side rebel; levels 20 to 40]';
      const themeLine = "theme: The garrison tightens [side imperial]: Patrols double.";

      // a Rebel of level 34 on Tatooine: the arc, not the Imperial theme, not the event for level 80 and above
      world.sides.set("kira", "Rebel");
      const rebel = await server.gm.situation({ player: "kira" });
      expect(rebel).toContain("IN FORCE on tatooine for a rebel character of level 34 (lore has the rest; what applies only elsewhere, to another side or to other levels is left out)");
      expect(rebel).toContain(arcLine);
      expect(rebel).toContain("theme: The long peace: Nothing stirs.");
      expect(rebel).not.toContain("The garrison tightens");
      expect(rebel).not.toContain("Veterans' muster");
      // an Imperial on the same planet, at the same level: the theme, not the arc. No model was asked.
      world.sides.set("kira", "Imperial");
      const imperial = await server.gm.situation({ player: "kira" });
      expect(imperial).toContain("IN FORCE on tatooine for an imperial character of level 34");
      expect(imperial).toContain(themeLine);
      expect(imperial).toContain("theme: The long peace: Nothing stirs.");
      expect(imperial).not.toContain("arc: The Anchorhead cell");
      // the news is everyone's: a headline is read by every player on the planet, whoever the arc is for
      expect(imperial).toContain("news: The Anchorhead cell has begun: The call.");
      // on leave counts as neutral: neither side's
      world.sides.set("kira", "on leave");
      const leave = await server.gm.situation({ player: "kira" });
      expect(leave).toContain("for a neutral character of level 34");
      expect(leave).not.toContain("arc: The Anchorhead cell");
      expect(leave).not.toContain("The garrison tightens");
      // a Rebel outside the arc's levels; at level 85 the event is hers
      world.sides.set("kira", "Rebel");
      levels.kira = 12;
      expect(await server.gm.situation({ player: "kira" })).not.toContain("arc: The Anchorhead cell");
      levels.kira = 85;
      const veteran = await server.gm.situation({ player: "kira" });
      expect(veteran).not.toContain("arc: The Anchorhead cell");
      expect(veteran).toMatch(/event: Veterans' muster \(2026-12-16T06:00Z to 2026-12-30T23:00Z\) \[level 80 and above\]: Old hands gather\./);
      levels.kira = 34;
      // the game cannot say who she is: nothing is hidden by it, and each line says who it is for
      world.sides.set("kira", "");
      const unknown = await server.gm.situation({ player: "kira" });
      expect(unknown).toContain("IN FORCE on tatooine (lore has the rest; what applies only elsewhere is left out; the character's side and level are not known, so nothing is left out by them and each line says who and where it is for)");
      for (const line of [arcLine, themeLine, "theme: The long peace: Nothing stirs.", "[level 80 and above]: Old hands gather."]) expect(unknown).toContain(line);
      // a report with no CHARACTER part at all (a bridge that says none): the same
      world.sides.delete("kira");
      const bare = await server.gm.situation({ player: "kira" });
      for (const line of [arcLine, themeLine]) expect(bare).toContain(line);
      // elsewhere it is still left out by the planet, known or not who she is
      world.where.set("kira", "naboo");
      expect(await server.gm.situation({ player: "kira" })).not.toContain("arc: The Anchorhead cell");

      // lore is nobody's in particular: every line, each with who and where it is for
      const all = await server.gm.lore({});
      expect(all).toContain(`The garrison tightens: Stormtroopers on every corner. [side imperial]  (${garrison})`);
      expect(all).toContain(`The long peace: Quiet.  (${peace})`);
      expect(all).toMatch(/The Anchorhead cell, phase 1 of 2 "The call": 0 of 6 messages carried\. Rebel agents ask for couriers\. \[tatooine; side rebel; levels 20 to 40\]/);
      expect(all).toMatch(/Veterans' muster \(2026-12-16T06:00Z to 2026-12-30T23:00Z\) \[level 80 and above\]: Old hands gather\./);
      expect(await server.gm.lore({ id: cell })).toContain("\napplies on tatooine, to side rebel; levels 20 to 40\n");
      expect(await server.gm.lore({ id: peace })).toContain("\napplies everywhere\n");
      expect(await server.gm.lore({ kind: "theme" })).toContain("The garrison tightens [side imperial]: Patrols double.");
      expect(await server.gm.arc({ action: "read", arc: cell })).toContain("\nFOR: side rebel; levels 20 to 40\n");
    });

    it("an arc's ledger takes no character the arc is not for: count and credit refuse with the arc's sides and levels, and what the game cannot say waits for a person", async () => {
      const at = await where();
      const { server, world, levels, calls } = await boot(at.storyFile, ["kira", "tobin"], false, at);
      const store = await sharedStore({ databaseUrl: at.databaseUrl, file: at.storyFile }, {});
      const cell = id(await server.gm.draft({ ...arc, sides: ["rebel"], levels: { min: 20, max: 40 } }));
      await store.setContentState(cell, "approved", "operator", "2026-12-16T12:10:00.000Z");
      await asPerson("operator", () => server.gm.arc({ action: "start", arc: cell }));
      const ledger = async () => (await store.participation({ arc: cell })).map((r) => `${r.player} ${r.what}`).sort();
      // outside its levels: refused, with the levels in the sentence, for a person as for an agent
      world.sides.set("kira", "Rebel");
      levels.kira = 12;
      const levelsSay = /kira is level 12, outside levels 20 to 40: the arc "The Anchorhead cell" is for side rebel; levels 20 to 40\. Nothing was put in its ledger\./;
      await expect(server.gm.arc({ action: "credit", arc: cell, player: "kira", text: "carried a message" })).rejects.toThrow(levelsSay);
      await expect(asPerson("operator", () => server.gm.arc({ action: "credit", arc: cell, player: "kira", text: "carried a message" }))).rejects.toThrow(levelsSay);
      // on the other side: refused, for a count too, and the count stays where it was
      levels.kira = 34;
      world.sides.set("kira", "Imperial");
      await expect(asPerson("operator", () => server.gm.arc({ action: "credit", arc: cell, player: "kira" }))).rejects.toThrow(/kira is imperial, not side rebel: the arc "The Anchorhead cell" is for side rebel; levels 20 to 40/);
      await expect(asPerson("operator", () => server.gm.arc({ action: "count", arc: cell, n: 2, player: "kira" }))).rejects.toThrow(/kira is imperial, not side rebel: .* Nothing was counted\. To count what was done without naming who did it, leave player out\./);
      expect((await store.getArcRun(cell))?.count).toBe(0);
      expect(await ledger()).toEqual([]);
      // a quest that counts for the arc would put her in the ledger when she finishes it: not written, and nothing sent to the game
      const before = calls.filter((c) => c.method === "chronicle").length;
      await expect(server.gm.chronicle({ player: "kira", action: "create", title: "Courier", text: "Carry it.", by: "The cell", arc: cell, tasks: [{ relic: "relic_comm_trandoshan_male", title: "Call", text: "A call.", message: "Go." }] })).rejects.toThrow(/kira is imperial, not side rebel: the arc "The Anchorhead cell" is for side rebel; levels 20 to 40\. No quest was written\./);
      expect(calls.filter((c) => c.method === "chronicle").length).toBe(before);
      // the game cannot say: never a yes, never a no. An agent's call waits for a person; a person's goes through
      world.sides.set("kira", "");
      await expect(server.gm.arc({ action: "credit", arc: cell, player: "kira" })).rejects.toThrow(/needs a person's approval: putting kira in the ledger of the arc "The Anchorhead cell", which is for side rebel; levels 20 to 40: the game could not say kira's side and level \(they are offline, or the game did not answer\)/);
      expect(await ledger()).toEqual([]);
      expect(await asPerson("operator", () => server.gm.arc({ action: "credit", arc: cell, player: "kira" }))).toContain("kira is in the ledger for phase 1");
      // a Rebel of its levels: in, as on an arc for everyone (the ledger's own rule still asks what she did)
      world.sides.set("tobin", "Rebel");
      await expect(server.gm.arc({ action: "credit", arc: cell, player: "tobin" })).rejects.toThrow(/this server knows of nothing tobin did in that phase/);
      expect(await asPerson("operator", () => server.gm.arc({ action: "count", arc: cell, n: 2, player: "tobin" }))).toBe("counted: 2 of 6 messages carried");
      // a count that names nobody asks the game nothing
      const asked = calls.filter((c) => c.method === "inspect").length;
      expect(await server.gm.arc({ action: "count", arc: cell, n: 1 })).toBe("counted: 3 of 6 messages carried");
      expect(calls.filter((c) => c.method === "inspect").length).toBe(asked);
      expect(await ledger()).toEqual(["kira credit", "tobin counted"]);
    });

    it("an arc for everyone asks the game nothing about who a character is, and one kept with a line of who it is for reads as it did", async () => {
      const at = await where();
      const { server, world, calls } = await boot(at.storyFile, ["kira"], false, at);
      const store = await sharedStore({ databaseUrl: at.databaseUrl, file: at.storyFile }, {});
      // as a store holds it from before: no scope, and the free line in its data
      const old = `old-cell-${Math.random().toString(36).slice(2, 8)}`;
      await store.saveContent({ id: old, kind: "arc", title: "The old cell", summary: "As before.", text: "Words.", data: JSON.stringify({ ...arc.data, audience: "Rebel characters on Tatooine" }), author: "human" }, "operator", "2026-12-16T12:00:00.000Z");
      await store.setContentState(old, "approved", "operator", "2026-12-16T12:10:00.000Z");
      await asPerson("operator", () => server.gm.arc({ action: "start", arc: old }));
      world.sides.set("kira", "Imperial");
      const line = 'The old cell [only for: Rebel characters on Tatooine], phase 1 of 2 "The call": 0 of 6 messages carried. Rebel agents ask for couriers.';
      const told = await server.gm.situation({ player: "kira" });
      // nothing in force names a side or levels: the heading is the one it was, and the line is told as written
      expect(told).toContain("IN FORCE on tatooine (lore has the rest; what applies only elsewhere is left out)");
      expect(told).toContain(`arc: ${line}  (${old})`);
      expect(await server.gm.lore({})).toContain(`${line}  (${old})`);
      expect(await server.gm.arc({ action: "read", arc: old })).toContain("\nFOR: Rebel characters on Tatooine\n");
      expect(await server.gm.lore({ id: old })).toContain("\napplies everywhere\n");
      // the service holds nobody to a sentence: the Imperial is credited as before, and the game is not asked who she is
      const asked = calls.filter((c) => c.method === "inspect").length;
      expect(await asPerson("operator", () => server.gm.arc({ action: "credit", arc: old, player: "kira" }))).toContain("kira is in the ledger for phase 1");
      expect(calls.filter((c) => c.method === "inspect").length).toBe(asked);
    });
  });
}

whoAndWhere("on a SQLite file", async () => ({ storyFile: join(mkdtempSync(join(tmpdir(), "swg-who-")), "stories.db") }));
if (process.env.TEST_DATABASE_URL) {
  // A schema of its own for each test: situation and lore read every entry in force, and other files write theirs side by side.
  whoAndWhere("on PostgreSQL", async () => {
    const { default: pg } = await import("pg");
    const schema = `who_${Math.random().toString(36).slice(2, 10)}`;
    const admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await admin.connect();
    await admin.query(`create schema if not exists ${schema}`);
    await admin.end();
    const there = new URL(process.env.TEST_DATABASE_URL as string);
    there.searchParams.set("options", `-c search_path=${schema}`);
    return { databaseUrl: there.toString() };
  });
} else describe.skip("who and where on PostgreSQL (set TEST_DATABASE_URL)", () => it("is skipped", () => undefined));

describe("bridge 9: the countdown bar (#396) and the war score read (#499)", () => {
  const sentOf = (calls: Array<{ method: string; params: Record<string, string>; target?: string }>) => calls.filter((c) => c.method === "timer_close" || (c.method === "narrate" && c.params.how === "timer") || (c.method === "world" && c.params.action === "gcw_status"));

  it("shows the bar, replaces it, closes it, and says what the game answered", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], true, { bridge9: true });
    const first = await server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 900 });
    const page = /timer shown page=(\d+) seconds=900 left=900/.exec(first)?.[1] ?? "";
    expect(page).not.toBe("");
    expect(first).toContain(`the bar is up for kira: page ${page}, 900 s in all, 900 s left. The game closes it at zero; close it sooner with narrate how=timer_close page=${page}.`);
    expect(first).toContain("journalled (not undoable)");
    // sent as the bridge takes it: no title, the whole time and the time gone
    expect(calls.find((c) => c.method === "narrate")?.params).toMatchObject({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: "900", elapsed: "0" });
    expect(calls.find((c) => c.method === "narrate")?.params.title).toBeUndefined();

    // shown again five minutes in: the game closes the open bar first
    const again = await server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 900, elapsed: 300 });
    const second = /timer shown page=(\d+) seconds=900 left=600 \(closed page=(\d+)\)/.exec(again);
    expect(second?.[2]).toBe(page);
    expect(again).toContain(`The bar that was open (page ${page}) was closed first: a player has one bar.`);

    // an earlier page is not the open bar: left open
    expect(await server.gm.narrate({ player: "kira", how: "timer_close", page: Number(page) })).toContain(`NOT closed: page ${page} is not kira's open bar, which is page ${second?.[1]}; that bar was left open`);
    expect(await server.gm.narrate({ player: "kira", how: "timer_close", page: second?.[1] })).toContain(`the bar (page ${second?.[1]}) is closed for kira`);
    expect(await server.gm.narrate({ player: "kira", how: "timer_close" })).toContain("kira has no bar open: nothing was closed");
    expect(calls.filter((c) => c.method === "timer_close").map((c) => c.params.page)).toEqual([page, second?.[1], undefined]);

    // a page the game dropped (a logout) is gone; one it cannot close keeps its id
    await server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 60 });
    world.barStuck = true;
    expect(await server.gm.narrate({ player: "kira", how: "timer", text: "Again", seconds: 60 })).toMatch(/NO new bar: the bar that is open \(page \d+\) could not be closed/);
    expect(await server.gm.narrate({ player: "kira", how: "timer_close" })).toMatch(/NOT closed: kira's client is not connected, and page \d+ is still their open bar; try again/);
    world.barStuck = false;
    world.barGone = true;
    expect(await server.gm.narrate({ player: "kira", how: "timer_close" })).toMatch(/the bar \(page \d+\) was already gone: the game drops a player's windows at logout/);
    // the player is on their way out: no window can be opened
    world.noWindow = true;
    expect(await server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 60 })).toContain("NO bar: the game could not open it for kira");
  });

  it("refuses a bar it cannot show before anything is sent", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { bridge9: true });
    const bar = { player: "kira", how: "timer", text: "The shuttle lifts off in" };
    await expect(server.gm.narrate({ ...bar })).rejects.toThrow("seconds (the bar's whole time) is required");
    await expect(server.gm.narrate({ ...bar, seconds: 3601 })).rejects.toThrow("seconds (the bar's whole time) must be a whole number from 1 to 3600");
    await expect(server.gm.narrate({ ...bar, seconds: 600, elapsed: 600 })).rejects.toThrow("elapsed (the seconds already gone) must be a whole number from 0 to 599");
    await expect(server.gm.narrate({ ...bar, text: "", seconds: 60 })).rejects.toThrow("text (the bar's prompt): one line of 1 to 200 characters");
    await expect(server.gm.narrate({ ...bar, text: "x".repeat(201), seconds: 60 })).rejects.toThrow("1 to 200 characters");
    await expect(server.gm.narrate({ ...bar, seconds: 60, title: "Hurry" })).rejects.toThrow("title: the countdown bar has no title");
    await expect(server.gm.narrate({ player: "kira", how: "timer_close", page: "the last one" })).rejects.toThrow("page: the page id narrate how=timer answered");
    expect(sentOf(calls)).toEqual([]);
  });

  it("reads who holds a war region, or every region of a planet, and changes nothing", async () => {
    const { server, calls, world } = await boot(undefined, ["kira"], true, { bridge9: true });
    expect(changesSomething("world", { action: "gcw_status", region: "gcw_region_tatooine_9" })).toBe(false);
    expect(await server.gm.world({ action: "gcw_status", region: "gcw_region_tatooine_9" })).toBe("gcw_region_tatooine_9: Imperial 62%, Rebel 38% (the Empire holds it; 1834 points in all)");
    expect(await server.gm.world({ action: "gcw_status", planet: "tatooine" })).toBe(
      [
        "tatooine: 3 war regions",
        "- gcw_region_tatooine_1: points are not yet reported. The game also gives this answer when the total is under one point.",
        "- gcw_region_tatooine_9: Imperial 62%, Rebel 38% (the Empire holds it; 1834 points in all)",
        "- gcw_region_tatooine_10: Imperial 41%, Rebel 59% (the Rebels hold it; 240 points in all)",
      ].join("\n"),
    );
    expect(await server.gm.world({ action: "gcw_status", planet: "naboo" })).toBe("naboo: 1 war region\n- gcw_region_naboo_1: Imperial 50%, Rebel 50% (a tie; 12 points in all)");
    // bridge 10: a grant the score does not show yet is said beside it, never added to it
    world.gcwPending = ["gcw_region_tatooine_9:rebel:50", "gcw_region_tatooine_1:imperial:200", "gcw_region_tatooine_1:rebel:10"];
    expect(await server.gm.world({ action: "gcw_status", region: "gcw_region_tatooine_9" })).toBe("gcw_region_tatooine_9: Imperial 62%, Rebel 38% (the Empire holds it; 1834 points in all); 50 Rebel points granted and not yet counted by the game (about a minute; not in the figures above)");
    expect((await server.gm.world({ action: "gcw_status", planet: "tatooine" })).split("\n").slice(1, 3)).toEqual([
      "- gcw_region_tatooine_1: points are not yet reported. The game also gives this answer when the total is under one point; 200 Imperial points and 10 Rebel points granted and not yet counted by the game (about a minute; not in the figures above).",
      "- gcw_region_tatooine_9: Imperial 62%, Rebel 38% (the Empire holds it; 1834 points in all); 50 Rebel points granted and not yet counted by the game (about a minute; not in the figures above)",
    ]);
    world.gcwPending = [];
    // the game's own refusals, as it words them
    await expect(server.gm.world({ action: "gcw_status", region: "gcw_region_nowhere_1" })).rejects.toThrow("the game refused the war score read: region: not a war score category (gcw_region_<planet>_<n>)");
    await expect(server.gm.world({ action: "gcw_status", planet: "kashyyyk_main" })).rejects.toThrow("the game refused the war score read: scene: kashyyyk_main has no war regions");
    // to any game server, read only
    expect(sentOf(calls).map((c) => `${c.target} ${c.params.region ?? c.params.scene}`)).toEqual(["any gcw_region_tatooine_9", "any tatooine", "any naboo", "any gcw_region_tatooine_9", "any tatooine", "any gcw_region_nowhere_1", "any kashyyyk_main"]);
    // the service's own checks, before anything is sent
    const before = sentOf(calls).length;
    await expect(server.gm.world({ action: "gcw_status" })).rejects.toThrow("gcw_status takes region");
    await expect(server.gm.world({ action: "gcw_status", region: "gcw_region_tatooine_9", planet: "tatooine" })).rejects.toThrow("one of the two");
    await expect(server.gm.world({ action: "gcw_status", region: "Bestine!" })).rejects.toThrow("region: a war score category");
    expect(sentOf(calls)).toHaveLength(before);
    expect(await server.gm.world({ action: "list" })).not.toContain("gcw");
  });

  it("a war score write and the following read use the same category, and a queued change does not report a score", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { bridge9: true });
    const region = "gcw_region_tatooine_1";
    const write = await asPerson("operator", () => server.gm.world({ action: "place", kind: "gcw", side: "rebel", points: 500, region }));
    expect(write).toContain(`Points submitted to the game (region=${region} side=rebel points=500).`);
    expect(await server.gm.world({ action: "gcw_status", region })).toContain("points are not yet reported");
    expect(calls.filter((c) => c.method === "world").map((c) => [c.target, c.params.action, c.params.region])).toEqual([
      ["any", "gcw", region],
      ["any", "gcw_status", region],
    ]);
  });

  it("war points are not removed by hand: refused before any approval, in one sentence, and nothing is sent (#596)", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { bridge9: true });
    const id = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", kind: "gcw", side: "rebel", points: 100, region: "gcw_region_tatooine_1" })))?.[1] ?? "";
    const one = `${id} is war points: they are not taken back, since the game counted them into the region's score; a push the other way is a new change (world action=place kind=gcw for the other side)`;
    expect(await server.gm.worldRemovePreflight({ action: "remove", change: id })).toBe(one);
    await expect(asPerson("operator", () => server.gm.world({ action: "remove", change: id }))).rejects.toThrow(one);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "gcw").map((c) => c.params.side)).toEqual(["rebel"]);
    expect(await server.gm.world({ action: "list" })).toContain(`${id}  in the game`);
    // any other change is not the preflight's
    expect(await server.gm.worldRemovePreflight({ action: "remove", change: "w-00000000" })).toBeUndefined();
    expect(await server.gm.worldRemovePreflight({ action: "list" })).toBeUndefined();
  });

  it("an older bridge is told so in one sentence, and nothing is sent", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { helloBridge: 8 });
    const one = "this service speaks GM bridge 10; the game runs bridge 8: install the bridge release gm-bridge-10, compile, and restart the game";
    await expect(server.gm.narrate({ player: "kira", how: "timer", text: "The shuttle lifts off in", seconds: 900 })).rejects.toThrow(one);
    await expect(server.gm.narrate({ player: "kira", how: "timer_close" })).rejects.toThrow(one);
    await expect(server.gm.world({ action: "gcw_status", planet: "tatooine" })).rejects.toThrow(one);
    // and every other way of narrate: this service drives no older bridge half-way
    await expect(server.gm.narrate({ player: "kira", how: "box", title: "A note", text: "Meet me at the well." })).rejects.toThrow(one);
    expect(sentOf(calls)).toEqual([]);
  });
});

const LOOT_NAME = "creature/krayt_dragon_low";
const LOOT_ARGS = { player: "kira", kind: "loot", name: LOOT_NAME, count: 2 };
const LOOT_FILES = {
  [`loot_types/${LOOT_NAME}.tab`]: "strItems\tstrRequiredItems\r\ns\ts\r\nconsumables/field_supplies\t\r\n",
  "loot_items/consumables/field_supplies.tab": "strItemType\r\ns\r\nresource\r\nitem_medpack\r\n",
};
const LOOT_GAME = { lootFiles: LOOT_FILES, lootGrant: true, helloBridge: 10 };

describe("direct loot grants (#392)", () => {
  it("lists a checked table and refuses the roll on Bridge 10", async () => {
    const { server, calls } = await boot(undefined, ["kira"], true, { lootFiles: LOOT_FILES, helloBridge: 10 });
    expect((await server.gm.lookup.search("loot", "krayt_dragon_low", 20)).rows).toEqual([
      { id: LOOT_NAME, label: "Krayt dragon low", detail: "Up to 1,000 credits' worth per roll", worth: 1000 },
    ]);
    await expect(server.gm.grant(LOOT_ARGS)).rejects.toThrow(/lootGrant=1.*the game runs bridge 10/);
    expect(calls.filter((c) => c.method === "grant")).toEqual([]);
  });

  it("keeps a partial result for read-back, the gift record and undo", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true, LOOT_GAME);
    const out = await asPerson("operator", () => server.gm.grant(LOOT_ARGS));
    const roll = calls.find((c) => c.method === "grant")!;
    expect(roll.params).toEqual({ id: roll.params.id, ...LOOT_ARGS, count: "2", level: "34", allow: "item_medpack,resource" });
    expect(out).toContain(`rolled loot ${LOOT_NAME} L34 x1 of 2: 9001=item_medpack:1`);
    expect(out).toContain("all 1 reported object(s) are in kira's inventory (9001)");
    const store = await sharedStore({ file }, {});
    expect(await store.gifts({ player: "kira", states: ["given"] })).toEqual([
      expect.objectContaining({ kind: "loot", name: LOOT_NAME, amount: 1, value: 1000 }),
    ]);
    await server.gm.undo(roll.params.id);
    expect(calls.find((c) => c.method === "destroy")?.params.oids).toBe("9001");
  });

  it("waits for stacking and records every drop, including shared and missing ids", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-")), "stories.db");
    const consumable = "item_consumable_drop_agi_lvl70_01_02";
    const store = await sharedStore({ file }, {});
    const { server, calls, world } = await boot(file, ["kira"], true, {
      ...LOOT_GAME, lootDelay: 3100,
      lootDrops: [["8000", consumable, 3], ["8000", consumable, 3], ["0", consumable, 3], ["9001", "item_medpack", 1], ["9002", consumable, 3]],
      lootFiles: { ...LOOT_FILES, "loot_items/consumables/field_supplies.tab": LOOT_FILES["loot_items/consumables/field_supplies.tab"] + consumable + "\n" },
    });
    world.inventory.set("kira", [consumable]);
    const out = await asPerson("operator", () => server.gm.grant({ ...LOOT_ARGS, count: 5 }));
    const roll = calls.find((call) => call.method === "grant")!;
    const pairs = `8000=${consumable}:3 8000=${consumable}:3 0=${consumable}:3 9001=item_medpack:1 9002=${consumable}:3`;
    expect(out).toContain(`rolled loot ${LOOT_NAME} L34 x5 of 5: ${pairs}`);
    expect(out).toContain("recorded as given: 5 of 5, worth 32,320 credits");
    expect(out).toContain("1 of 5 drop(s) were made but could not be found after stacking");
    expect(out).toContain("all 3 reported object(s) are in kira's inventory (8000, 9001, 9002)");
    expect(await store.gifts({ player: "kira", states: ["given"] })).toEqual([
      expect.objectContaining({ amount: 5, value: 32320, text: expect.stringContaining(pairs) }),
    ]);
    const undone = await server.gm.undo(roll.params.id);
    expect(undone.match(/3 unit\(s\) at 8000/g)).toHaveLength(2);
    expect(undone).toContain("the game could not find the drop after stacking.");
    expect(undone).toContain("(3 unit(s) at 9002): the bridge cannot remove just the units from this grant.");
    expect(calls.filter((call) => call.method === "destroy").map((call) => call.params.oids)).toEqual(["9001"]);
  }, 10000);

  it("reserves for the most valuable full stack and refuses counts above the table's answer bound", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-")), "stories.db");
    const name = "creature/ris_armor_components:woolamander";
    const rifle = "weapon_rifle_drop_lvl70_02_01";
    const { server, calls, world } = await boot(file, ["kira"], true, {
      ...LOOT_GAME, lootMakes: [rifle], lootConsumableValue: 3000, resultWaitMs: 30,
      lootFiles: {
        "component_data.tab": "template\tstringArg\tmin\tmax\ns\ts\tf\tf\nobject/tangible/component/armor/bone_fragment_woolamander_harrower.iff\tamount\t6\t8\n",
        "loot_types/creature/ris_armor_components.tab": "woolamander\ns\nweapons/ris\n",
        "loot_items/weapons/ris.tab": "strItemType\ns\n" + rifle + "\nitem_consumable_drop_agi_lvl70_01_02\nobject/tangible/component/armor/bone_fragment_woolamander_harrower.iff\n",
      },
    });
    const args = { ...LOOT_ARGS, name, level: 30 };
    const store = await sharedStore({ file }, {});
    await expect(server.gm.grant({ ...args, level: 91 })).rejects.toThrow(/loot level.*1 to 90/);
    await expect(server.gm.grant({ ...args, count: 31 })).rejects.toThrow("at most 30 rolls of " + name + " fit in one answer");
    expect(calls.filter((c) => c.method === "grant")).toEqual([]);
    expect(await store.gifts({ player: "kira" })).toEqual([]);
    const roll = () => asPerson("operator", () => server.gm.grant(args));
    world.grantLost = true;
    expect(await roll()).toContain("counted against the budgets");
    expect(await store.gifts({ player: "kira" })).toEqual([expect.objectContaining({ state: "promised", value: 18000 })]);
    world.release();
    expect(await roll()).toContain("recorded as given: 1 of 2, worth 8,700 credits");
    expect(await store.gifts({ player: "kira" })).toEqual([expect.objectContaining({ state: "given", value: 8700 })]);
  }, 10000);

  it.each([
    ["loot grant refused: player offline: no longer connected", true],
    ["loot grant refused: count: at most 1 rolls of " + LOOT_NAME + " fit in one answer", true],
    ["exception: roll interrupted", false],
  ])("settles only an explicit pre-roll refusal (%s)", async (lootFailure, settled) => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true, { ...LOOT_GAME, lootFailure });
    const roll = () => asPerson("operator", () => server.gm.grant(LOOT_ARGS));
    const out = await roll();
    expect(out).toContain(lootFailure);
    expect(out).toContain(settled ? "the game gave nothing" : "counted against the budgets");
    const store = await sharedStore({ file }, {});
    expect(await store.gifts({ player: "kira" })).toEqual(settled ? [] : [expect.objectContaining({ state: "promised", value: 2000 })]);
    if (!settled) {
      expect(await roll()).toContain("not sent again");
      expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
    }
  });

  it("settles a late roll without resending and drops an empty roll", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-")), "stories.db");
    const { server, world, calls } = await boot(file, ["kira"], true, { ...LOOT_GAME, resultWaitMs: 30, lootMakes: [] });
    const store = await sharedStore({ file }, {});
    const roll = () => asPerson("operator", () => server.gm.grant({ ...LOOT_ARGS, level: 25 }));
    world.grantLost = true;
    expect(await roll()).toContain("counted against the budgets until its result is read");
    expect(await store.gifts({ player: "kira", states: ["promised"] })).toEqual([
      expect.objectContaining({ amount: 2, value: 2000 }),
    ]);
    await expect(roll()).rejects.toThrow(/Sending it again could give it twice/);
    world.release();
    expect(await roll()).toContain("the game gave nothing");
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
    expect(await store.gifts({ player: "kira", states: ["given", "promised"] })).toEqual([]);
  }, 10000);

  it("leaves an unexpected result unsettled and gives no second roll", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], true, { ...LOOT_GAME, lootMakes: ["item_fixture_terminal"] });
    const roll = () => asPerson("operator", () => server.gm.grant(LOOT_ARGS));
    expect(await roll()).toContain("did not return a checked list");
    const id = calls.find((call) => call.method === "grant")!.params.id;
    expect(await server.gm.undo(id)).toContain("until its loot result is checked");
    expect(calls.filter((call) => call.method === "destroy")).toEqual([]);
    expect(await roll()).toContain("not sent again");
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
    const store = await sharedStore({ file }, {});
    expect(await store.gifts({ player: "kira", states: ["promised"] })).toEqual([expect.objectContaining({ value: 2000 })]);
  });

  it.each(["item_fixture_terminal", "item_fixture_unread", "item_quest_datapad"])("refuses a table that can roll %s", async (item) => {
    const { server, calls } = await boot(undefined, ["kira"], true, {
      ...LOOT_GAME, lootFiles: { ...LOOT_FILES, "loot_items/consumables/field_supplies.tab": `strItemType\ns\nitem_medpack\n${item}\n` },
    });
    await expect(server.gm.grant(LOOT_ARGS)).rejects.toThrow(`the table can roll`);
    expect(calls.filter((c) => c.method === "grant")).toEqual([]);
  });
});

describe("the service's own countdown bar of a phase's last hour (#396)", () => {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  const bars = (calls: Array<{ method: string; params: Record<string, string>; target?: string }>) =>
    calls.filter((c) => c.method === "timer_close" || (c.method === "narrate" && c.params.how === "timer")).map((c) => (c.method === "timer_close" ? `close ${c.params.player} ${c.params.page}` : `show ${c.params.player} ${c.params.seconds} elapsed=${c.params.elapsed} "${c.params.text}"`));
  const event = (type: "login" | "logout", player: string) => {
    const ev = { ts: new Date(tick).toISOString(), type, player, oid: "2", scene: "tatooine" };
    return { ...ev, raw: JSON.stringify(ev) };
  };
  /** An arc of one day and a count, started now, with kira and vess in its ledger. tobin is online and is not. */
  async function running(file: string, server: Awaited<ReturnType<typeof boot>>["server"]) {
    const store = await sharedStore({ file }, {});
    const draft = { kind: "arc", title: "The Pass", summary: "Hold the pass.", text: "Raiders push on the pass.", data: { phases: [{ title: "Hold the pass", text: "Hold it for a day.", days: 1, count: 6, counts: "raiders defeated" }, { title: "After", text: "The pass is quiet." }] } };
    const id = /draft (\S+) saved/.exec(await server.gm.draft(draft))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", new Date(tick).toISOString());
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    const started = Date.parse((await store.getArcRun(id))?.phaseStarted ?? "");
    for (const player of ["kira", "vess"]) await asPerson("operator", () => server.gm.arc({ action: "credit", arc: id, player, text: "held the pass" }));
    return { store, id, started };
  }

  it("is off by default; on, it is shown once in the last hour to the ledger online, again at a login, and closed when the phase ends early", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-bar-")), "stories.db");
    const online = ["kira", "tobin"];
    const { server, calls, world } = await boot(file, online, false, { bridge9: true, chatOnline: true });
    const { store, id, started } = await running(file, server);
    tick = started + DAY - 30 * 60_000;
    // the setting is off unless a person switches it on: nothing is shown
    await server.gm.clock();
    expect(bars(calls)).toEqual([]);
    await store.setSetting("arcPhaseBar", "on", "operator", new Date(tick).toISOString());
    await server.gm.clock();
    // kira is in the ledger and online; tobin is online and not in it; vess is in it and offline
    expect(bars(calls)).toEqual([expect.stringMatching(/^show kira 3600 elapsed=18\d\d "The Pass: Hold the pass ends in"$/)]);
    const page = world.bar.get("kira") ?? "";
    expect(page).not.toBe("");
    expect([...server.gm.barsOpen().keys()]).toEqual(["kira"]);
    // never shown twice: the next minutes send nothing
    await server.gm.clock();
    await server.gm.clock();
    expect(bars(calls)).toHaveLength(1);
    // the bar goes with a logout; at the login it is shown again with the time already gone
    world.barGone = true;
    await server.gm.gameEvents([event("logout", "kira")]);
    expect(server.gm.barsOpen().has("kira")).toBe(false);
    tick += 10 * 60_000;
    await server.gm.gameEvents([event("login", "Kira")]);
    expect(bars(calls).slice(1)).toEqual([expect.stringMatching(/^show kira 3600 elapsed=(24|25)\d\d "The Pass: Hold the pass ends in"$/)]);
    // vess logs in during the hour: hers too
    online.push("vess");
    await server.gm.gameEvents([event("login", "vess")]);
    expect(bars(calls).slice(2)).toEqual([expect.stringMatching(/^show vess 3600 elapsed=/)]);
    // the phase ends early by its count: each open bar is closed at the next minute, by its page
    const open = { kira: world.bar.get("kira"), vess: world.bar.get("vess") };
    await server.gm.arc({ action: "count", arc: id, n: 6 });
    await server.gm.clock();
    expect(bars(calls).slice(3).sort()).toEqual([`close kira ${open.kira}`, `close vess ${open.vess}`]);
    expect(server.gm.barsOpen().size).toBe(0);
    expect(world.bar.size).toBe(0);
    // the next phase has no days: no bar
    await server.gm.clock();
    expect(bars(calls)).toHaveLength(5);
  });

  it("is closed when the arc is cancelled and when the service stops gracefully, and the roles decide each show", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-bar-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira", "vess"], false, { bridge9: true, chatOnline: true });
    const { store, id, started } = await running(file, server);
    await store.setSetting("arcPhaseBar", "on", "operator", new Date(tick).toISOString());
    // each show goes through the Game master's per-call decision as a turn the clock started about that character
    const asked: string[] = [];
    const gamemaster = roleNamed("gamemaster");
    server.gm.onServiceCheck(async (tool, args, player) => {
      asked.push(`${tool} ${String(args.how)} ${player}`);
      if (player === "vess") return "a test's refusal for vess";
      return gamemaster ? refusal(gamemaster, tool, args, undefined, undefined, false, { asker: player, asked: false }) : "no role";
    });
    tick = started + DAY - 20 * 60_000;
    await server.gm.clock();
    expect(asked.sort()).toEqual(["narrate timer kira", "narrate timer vess"]);
    expect(bars(calls)).toEqual([expect.stringMatching(/^show kira 3600 /)]);
    // a refused show is not asked again every minute
    await server.gm.clock();
    expect(asked).toHaveLength(2);
    // the arc is cancelled: closed at the next minute
    await asPerson("operator", () => server.gm.arc({ action: "cancel", arc: id, text: "a test" }));
    await server.gm.clock();
    expect(bars(calls).slice(1)).toEqual([expect.stringMatching(/^close kira \d+$/)]);
    expect(world.bar.size).toBe(0);

    // another arc in its last hour, and the service stops: its bars are closed beside the news, by the deadline
    const second = await running(file, server);
    tick = second.started + DAY - 5 * 60_000;
    server.gm.onServiceCheck(async () => undefined);
    await server.gm.clock();
    expect(world.bar.size).toBe(2);
    const lines: string[] = [];
    await gracefulStop({ waitMs: 2000, clear: (signal, deadline) => server.gm.clearNews(signal, deadline), bars: (signal, deadline) => server.gm.closeBars(signal, deadline), close: () => undefined, log: (line) => void lines.push(line), exit: () => void lines.push("exit") });
    expect(world.bar.size).toBe(0);
    expect(lines.filter((l) => l.startsWith("countdown bar:")).sort()).toEqual([expect.stringMatching(/^countdown bar: kira: the bar of .* phase 1 is closed \(the service stops\)$/), expect.stringMatching(/^countdown bar: vess: the bar of .* phase 1 is closed \(the service stops\)$/)].sort());
    expect(lines.at(-1)).toBe("exit");
  });

  it("an older bridge shows nothing and keeps nothing open", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-bar-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], false, { helloBridge: 8, chatOnline: true });
    const { store, started } = await running(file, server);
    await store.setSetting("arcPhaseBar", "on", "operator", new Date(tick).toISOString());
    tick = started + DAY - 10 * 60_000;
    await server.gm.clock();
    expect(bars(calls)).toEqual([]);
    expect(server.gm.barsOpen().size).toBe(0);
  });
});

describe("who holds a war region, as a fact a phase and a theme read (#499)", () => {
  const reads = (calls: Array<{ method: string; params: Record<string, string> }>) => calls.filter((c) => c.method === "world" && c.params.action === "gcw_status").map((c) => c.params.region);
  async function arcOn(file: string, server: Awaited<ReturnType<typeof boot>>["server"], title: string, until: Record<string, unknown>, onFact?: string) {
    const store = await sharedStore({ file }, {});
    const outcomes = onFact ? [{ id: "taken", label: "The Empire took it" }, { id: "held", label: "The Rebels held" }] : undefined;
    const draft = { kind: "arc", title, summary: "War.", text: "The front moves.", data: { ...(outcomes ? { outcomes } : {}), phases: [{ title: "The push", text: "Push.", until, ...(onFact ? { onFact, onTime: "held", days: 30 } : {}) }, ...(onFact ? [] : [{ title: "After", text: "Quiet." }])] } };
    const saved = await server.gm.draft(draft);
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    expect(id, saved).not.toBe("");
    await store.setContentState(id, "approved", "operator", new Date(tick).toISOString());
    await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    return { store, id };
  }

  it("a phase ends on it when true, waits when false or not known, and many phases cost one read a region", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-war-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], false, { bridge9: true });
    // the made-up game: the Empire holds gcw_region_tatooine_9 at 62%; gcw_region_tatooine_1 has no score
    const empire = await arcOn(file, server, "Bestine Falls", { kind: "war", region: "gcw_region_tatooine_9", side: "imperial" });
    const also = await arcOn(file, server, "Bestine Watch", { kind: "war", region: "gcw_region_tatooine_9", side: "imperial", share: 60 });
    const rebels = await arcOn(file, server, "Bestine Holds", { kind: "war", region: "gcw_region_tatooine_9", side: "rebel" });
    const strong = await arcOn(file, server, "Bestine Crushed", { kind: "war", region: "gcw_region_tatooine_9", side: "imperial", share: 70 });
    const unknown = await arcOn(file, server, "The Empty Field", { kind: "war", region: "gcw_region_tatooine_1", side: "imperial" });
    const phase = async (id: string) => (await empire.store.getArcRun(id))?.phase;
    // the first minute asks; nothing moves on a fact that has not been read
    await server.gm.clock();
    await server.gm.clock();
    expect([await phase(empire.id), await phase(also.id), await phase(rebels.id), await phase(strong.id), await phase(unknown.id)]).toEqual([1, 1, 0, 0, 0]);
    // one read a region however many phases name it, and no second read inside five minutes
    expect(reads(calls).sort()).toEqual(["gcw_region_tatooine_1", "gcw_region_tatooine_9"]);
    await server.gm.clock();
    expect(reads(calls)).toHaveLength(2);
    // the log says what ended it, with the read's time; the others say why they wait
    expect(await server.gm.arc({ action: "read", arc: empire.id })).toMatch(/the Empire holds gcw_region_tatooine_9 \(the war score read \d{4}-\d\d-\d\dT\d\d:\d\dZ\)/);
    const list = await server.gm.arc({ action: "list" });
    expect(list).toMatch(/until the Rebels hold gcw_region_tatooine_9 \(now: Imperial 62%, Rebel 38% \(read .* UTC\)\)/);
    expect(list).toMatch(/until the Empire holds at least 70% of gcw_region_tatooine_9 \(now: Imperial 62%/);
    expect(list).toContain("until the Empire holds gcw_region_tatooine_1 (now: the game holds no score for gcw_region_tatooine_1");
    // five minutes on, each region is read once more
    tick += 5 * 60_000 + 1;
    await server.gm.clock();
    expect(reads(calls)).toHaveLength(4);
  });

  it("the last phase branches on it, and an older bridge leaves every war fact not known", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-war-")), "stories.db");
    const { server } = await boot(file, ["kira"], false, { bridge9: true });
    const branch = await arcOn(file, server, "The Siege", { kind: "war", region: "gcw_region_tatooine_9", side: "imperial" }, "taken");
    await server.gm.clock();
    await server.gm.clock();
    const run = await branch.store.getArcRun(branch.id);
    expect(run?.state).toBe("ended");
    expect(run?.outcome).toBe("taken");

    const old = join(mkdtempSync(join(tmpdir(), "swg-war-")), "stories.db");
    const eight = await boot(old, ["kira"], false, { helloBridge: 8 });
    const waits = await arcOn(old, eight.server, "Bestine Falls", { kind: "war", region: "gcw_region_tatooine_9", side: "imperial" });
    for (let i = 0; i < 3; i++) await eight.server.gm.clock();
    expect((await waits.store.getArcRun(waits.id))?.phase).toBe(0);
    expect(reads(eight.calls)).toEqual([]);
    expect(await eight.server.gm.arc({ action: "list" })).toContain("until the Empire holds gcw_region_tatooine_9 (now: who holds gcw_region_tatooine_9 is not known yet");
  }, 30_000);

  it("a theme goes out of force on it, and is not in force while it is not known", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-war-")), "stories.db");
    const { server } = await boot(file, ["kira"], false, { bridge9: true });
    const store = await sharedStore({ file }, {});
    const saved = await server.gm.draft({ kind: "theme", title: "Rebel Bestine", summary: "Rebel flags.", text: "Rebel flags hang in Bestine.", data: { schedule: { until: { kind: "war", region: "gcw_region_tatooine_9", side: "imperial" } } } });
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    expect(id, saved).not.toBe("");
    await store.setContentState(id, "approved", "operator", new Date(tick).toISOString());
    const first = await server.gm.clock();
    // not read yet: not known, so not in force
    expect(first.themes.map((t) => t.text).join(" ")).not.toContain("came into force");
    await server.gm.clock();
    const situation = await server.gm.situation({ player: "kira" }).catch((e: unknown) => String(e));
    expect(situation).not.toContain("Rebel flags hang in Bestine");
  });
});

describe("what was made, read back, and a grant that never goes twice (#557)", () => {
  const BOX = "object/tangible/npe/npe_generic_uniform_box.iff";

  it("a whole batch is recorded as given and read back in the inventory", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-fit-")), "stories.db");
    const { server, world } = await boot(file, ["kira"], false, { resultWaitMs: 300 });
    world.grantMakes = 5;
    const out = await asPerson("operator", () => server.gm.grant({ player: "kira", kind: "static_item", name: "item_stimpack_a_02_01", count: 2 }));
    expect(out).toMatch(/granted static_item item_stimpack_a_02_01 x2 objects=9001,9002/);
    expect(out).toContain("read back: all 2 new object(s) are in kira's inventory (9001, 9002)");
    expect(out).not.toContain("partial");
    const store = await sharedStore({ file }, {});
    expect((await store.gifts({ player: "kira" })).map((g) => `${g.kind} ${g.name} ${g.amount} ${g.state}`)).toEqual(["static_item item_stimpack_a_02_01 2 given"]);
  });

  it("a partial batch is recorded as what the game made, says so, and is not sent again whole", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-fit-")), "stories.db");
    const { server, world, calls } = await boot(file, ["kira"], false, { resultWaitMs: 300 });
    world.grantMakes = 2;
    const out = await asPerson("operator", () => server.gm.grant({ player: "kira", kind: "static_item", name: "item_stimpack_a_02_01", count: 5 }));
    expect(out).toContain("granted static_item item_stimpack_a_02_01 x2 of 5 (inventory full or create failed)");
    expect(out).toContain("partial: the game made 2 of 5 static_item item_stimpack_a_02_01 for kira (an inventory that is full, or an object the game could not make); only 2 are recorded as given. Do not send the whole grant again: if the rest is still wanted, grant count=3 once there is room");
    expect(out).toContain("read back: all 2 new object(s) are in kira's inventory (9001, 9002)");
    const store = await sharedStore({ file }, {});
    expect((await store.gifts({ player: "kira" })).map((g) => `${g.amount} ${g.state}`)).toEqual(["2 given"]);
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
  });

  it("a retry after a lost reply never grants twice: it is refused until the result is read, then settles it and sends nothing", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-fit-")), "stories.db");
    const { server, world, calls } = await boot(file, ["kira"], false, { resultWaitMs: 300 });
    world.grantMakes = 3;
    world.grantLost = true;
    const grant = () => asPerson("operator", () => server.gm.grant({ player: "kira", kind: "static_item", name: "item_stimpack_a_02_01", count: 3 }));
    const first = await grant();
    expect(first).toMatch(/no result within 0 s; it may still arrive/);
    expect(first).toContain("not yet recorded as given: counted against the budgets until its result is read. The same grant is not sent again while its result is unknown");
    const store = await sharedStore({ file }, {});
    expect((await store.gifts({ player: "kira" })).map((g) => `${g.amount} ${g.state}`)).toEqual(["3 promised"]);
    const id = calls.find((c) => c.method === "grant")?.params.id ?? "";
    // the reply is still lost: the same grant is refused, and nothing is sent
    await expect(grant()).rejects.toThrow(new RegExp(`^not sent again: the same grant \\(static_item item_stimpack_a_02_01 x3 to kira\\) was claimed at \\S+ as request ${id}, and its result has not arrived\\. Sending it again could give it twice`));
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
    // the result arrives: the next call reads it, settles the promise by what was made, and still sends nothing
    world.release();
    const settled = await grant();
    expect(settled).toMatch(new RegExp(`^not sent again: this grant \\(static_item item_stimpack_a_02_01 x3 to kira\\) was claimed at \\S+ as request ${id}, and its result has arrived since: .* ok granted static_item item_stimpack_a_02_01 x3 objects=9001,9002,9003`));
    expect(settled).toContain("recorded as given: 3 of 3");
    expect(settled).toContain("read back: all 3 new object(s) are in kira's inventory (9001, 9002, 9003)");
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
    expect((await store.gifts({ player: "kira" })).map((g) => `${g.amount} ${g.state}`)).toEqual(["3 given"]);
    // settled: the same grant asked for once more is a new one, and goes
    world.grantLost = false;
    expect(await grant()).toContain("granted static_item item_stimpack_a_02_01 x3");
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(2);
  });

  it.each([
    ["SQLite", undefined] as const,
    ...(process.env.TEST_DATABASE_URL ? [["PostgreSQL", process.env.TEST_DATABASE_URL] as const] : []),
  ])("claims an identical grant atomically on %s", async (_backend, databaseUrl) => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-fit-")), "stories.db");
    const { server, world, calls } = await boot(file, ["kira"], false, { databaseUrl, resultWaitMs: 800 });
    world.grantLost = true;
    world.grantMakes = 1;
    const args = { player: "kira", kind: "static_item", name: "item_stimpack_a_02_01" };
    const grant = () => asPerson("operator", () => server.gm.grant(args));
    const first = grant();
    try {
      await expect.poll(() => world.lostResults.length, { interval: 5 }).toBe(1);
      await expect(grant()).rejects.toThrow("the same grant (static_item item_stimpack_a_02_01 x1 to kira) is already in progress");
      expect(calls.filter((call) => call.method === "grant")).toHaveLength(1);
    } finally {
      world.release();
      await first;
    }
  });

  it("keeps a missing reply after an hour and a restart, and only clears it after the developer reads the inventory", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-fit-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], false, { resultWaitMs: 200 });
    world.grantLost = true;
    world.grantMakes = 1;
    const args = { player: "kira", kind: "static_item", name: "item_stimpack_a_02_01" };
    await asPerson("operator", () => server.gm.grant(args));
    const request = calls.find((c) => c.method === "grant")?.params.id;
    expect(request).toBeTruthy();
    const earlier = tick;
    try {
      tick += 2 * 60 * 60 * 1000;
      const next = await boot(file, ["kira"], false, { resultWaitMs: 200 });
      next.world.given = world.given;
      expect(await next.server.gm.playerHistory({ player: "kira" })).toContain("request " + request + " (result unknown)");
      await expect(asPerson("operator", () => next.server.gm.grant(args))).rejects.toThrow("Sending it again could give it twice");
      const clear = { action: "clear_unsettled", player: "kira", request };
      await expect(asPerson("operator", () => next.server.gm.grant(clear))).rejects.toThrow("only the developer's mode can clear");
      const result = await asCaller({ tool: "grant", args: clear, role: "developer", client: "", policy: "none", passed: [] }, () => next.server.gm.grant(clear));
      expect(result).toContain("1 match item_stimpack_a_02_01 (ids 9001)");
      expect(result).toContain("cleared unsettled grant " + request);
      expect(next.calls.filter((c) => c.method === "grant")).toHaveLength(0);
      expect(await next.server.gm.playerHistory({ player: "kira" })).not.toContain("UNSETTLED GRANTS");
    } finally {
      tick = earlier;
    }
  });

  it("refuses a terminal static item and unread template facts for an operator and a service payout", async () => {
    const { server, calls } = await boot();
    for (const [name, status] of [["item_fixture_terminal", "refused (use: its template"], ["item_fixture_unread", "not known: refused (use: what its template"]] as const) {
      const catalog = (await server.gm.fitLines(name, "give", undefined)).split("\n")[0]!.slice("[fit] ".length);
      expect(catalog).toContain(status);
      const args = { player: "kira", kind: "static_item", name };
      await expect(asPerson("operator", () => server.gm.grant(args))).rejects.toThrow(catalog);
      await expect(asService(() => server.gm.grant(args, undefined, { source: "arc", arc: "fixture-arc", phase: 0 }))).rejects.toThrow(catalog);
    }
    expect(calls.filter((call) => call.method === "grant")).toHaveLength(0);
  });

  it("does not place world objects or props in the bounds of a house truncated by bridge 9", async () => {
    const { server, calls } = await boot(undefined, ["kira"], false, { privateHouse: true, bridge9: true });
    const at = { planet: "tatooine", x: 2000, z: 2000 };
    const template = "object/tangible/container/loot/loot_crate.iff";
    const reason = "refused (place: tatooine 2000, 2000 is within the bounds of yer/player_house_tatooine_small_style_01, a player's building";
    expect((await server.gm.fitLines(template, "place", at)).split("\n")[0]).toContain(reason);
    expect(await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template, ...at }))).toContain(reason);
    const prop = { player: "kira", name: "A crate", template };
    await expect(server.gm.prop({ ...prop, ...at })).rejects.toThrow(reason);
    await expect(server.gm.prop(prop)).rejects.toThrow(reason);
    expect(calls.filter((call) => call.method === "prop" || call.method === "world" && call.params.action === "place")).toEqual([]);
  });

  it("reads a missing planet map before placing and refuses city and unknown-site props and world objects", async () => {
    const template = "object/tangible/container/loot/loot_crate.iff";
    const at = { planet: "tatooine", x: 3200, z: 3000 };
    const prop = { player: "kira", name: "A cache", template, ...at };
    for (const [options, reason] of [
      [{ cityHall: "tatooine" }, "refused (place: tatooine 3200, 3000 is 200 m from the city hall of Sandcrest"],
      [{ mapsDown: "tatooine" }, "not known: refused (place: the map of tatooine has not been read"],
      [{ regionsDown: "tatooine" }, "not known: refused (place: the region table of tatooine could not be read"],
    ] as const) {
      const { server, calls } = await boot(undefined, ["kira"], true, options);
      await expect(server.gm.prop(prop)).rejects.toThrow(reason);
      expect(calls.some((call) => call.method === "eval" && call.params.from === "0" && call.target === "13")).toBe(true);
      expect((await server.gm.fitLines(template, "place", at)).split("\n")[0]).toContain(reason);
      expect(await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template, ...at }))).toContain(reason);
      expect(calls.some((call) => call.method === "prop" || call.method === "world" && call.params.action === "place")).toBe(false);
    }
  });

  it("a lost reply of a partial batch settles as what was made", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-fit-")), "stories.db");
    const { server, world } = await boot(file, ["kira"], false, { resultWaitMs: 300 });
    world.grantMakes = 1;
    world.grantLost = true;
    const grant = () => asPerson("operator", () => server.gm.grant({ player: "kira", kind: "static_item", name: "item_stimpack_a_02_01", count: 4 }));
    await grant();
    world.release();
    const settled = await grant();
    expect(settled).toContain("recorded as given: 1 of 4");
    expect(settled).toContain("partial: the game made 1 of 4");
    const store = await sharedStore({ file }, {});
    expect((await store.gifts({ player: "kira", states: ["promised", "given", "dropped"] })).map((g) => `${g.amount} ${g.state}`).sort()).toEqual(["1 given"]);
  });

  it("a gift of a bare template that is a datapad's control device is refused before anything is sent; the developer's mode gives it", async () => {
    const { server, calls } = await boot();
    const device = "object/intangible/vendor/generic_vendor_control_device.iff";
    const args = { player: "kira", kind: "template", name: device };
    const catalog = (await server.gm.fitLines(device, "give", undefined)).split("\n")[0]!.slice("[fit] ".length);
    expect(catalog).toContain("refused (factory: a game system, in context: a datapad object");
    await expect(asPerson("operator", () => server.gm.grant(args))).rejects.toThrow(catalog);
    expect(calls.filter((c) => c.method === "grant")).toEqual([]);
    expect(await asCaller({ tool: "grant", args, role: "developer", client: "", policy: "none", passed: [] }, () => server.gm.grant(args))).toContain(`accepted: template ${device}`);
    expect(calls.filter((c) => c.method === "grant")).toHaveLength(1);
  });

  it("a world object is read back on its planet after it is placed, with bridge 10's world action=read: where it stands, its tag and its lease", async () => {
    const { server, calls, world } = await boot();
    const out = await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: BOX, planet: "tatooine", x: 1260, z: -790 }));
    const oid = String(world.next);
    expect(out).toContain(`read back on tatooine: the game holds ${oid} at 1260 -790, outdoors`);
    // the read verb, on the planet's own process: not the bare check, which says only that an object is there
    const looks = calls.filter((c) => c.method === "world" && (c.params.action === "read" || c.params.action === "check"));
    expect(looks.map((c) => `${c.target} ${c.params.action} ${c.params.oids}`)).toEqual([`13 read ${oid}`]);
    // what the game answers is said: a cell, a point 30 m off, another change's tag, no lease stamp
    const id = /world change (w-[a-z0-9]{8})/.exec(out)?.[1] ?? "";
    expect(readLine({ oid: "9", here: true, in: "0", cell: "cantina", x: 1290, y: 5, z: -790, template: BOX, change: "w-other000", lease: "none" }, { change: id, x: 1260, z: -790 })).toBe(
      `9 at 1290 -790, in the cell "cantina", 30 m from where it was placed (1260 -790), tagged for change w-other000, not ${id}, stamped with no lease, so the end of the lease does not remove it`,
    );
    expect(readLine({ oid: "9", here: true, in: "77", cell: "none", x: 1261, z: -790, change: id, lease: "lz1" }, { change: id, x: 1260, z: -790 })).toBe("9 at 1261 -790, inside container 77");
    // the protocol's own example, word for word; an answer whose count is not its entries' is words this service does not know
    expect(parseWorldRead("scene=tatooine read=2 | oid=123 here=1 in=0 cell=none x=3470 y=12 z=-4850 template=object/tangible/container/drum/large_plain_crate_s01.iff change=c7 lease=mk3v9q2 | oid=456 here=0")).toEqual({
      scene: "tatooine",
      read: 2,
      objects: [
        { oid: "123", here: true, in: "0", cell: "none", x: 3470, y: 12, z: -4850, template: "object/tangible/container/drum/large_plain_crate_s01.iff", change: "c7", lease: "mk3v9q2" },
        { oid: "456", here: false },
      ],
    });
    expect(parseWorldRead("scene=tatooine read=2 | oid=456 here=0")).toBeUndefined();
    expect(parseWorldRead("alive=1,2")).toBeUndefined();
  });

  it("a world read-back that is not the planet's own answer about exactly the objects asked establishes nothing, and a field the game left out is never read as outdoors", async () => {
    const whole = "oid=123 here=1 in=0 cell=none x=3470 y=12 z=-4850 template=object/tangible/container/drum/large_plain_crate_s01.iff change=c7 lease=mk3v9q2";
    expect(readAnswer(`scene=tatooine read=1 | ${whole}`, "tatooine", ["123"])).toEqual({ objects: [expect.objectContaining({ oid: "123", cell: "none", in: "0" })] });
    expect(readAnswer(`scene=naboo read=1 | ${whole}`, "tatooine", ["123"])).toEqual({ notEstablished: "the game server that answered is naboo, not tatooine" });
    expect(readAnswer(`scene=tatooine read=1 | ${whole}`, "tatooine", ["124"])).toEqual({ notEstablished: "the game's answer named 123, which was not asked and did not name 124" });
    expect(readAnswer(`scene=tatooine read=2 | ${whole} | oid=123 here=0`, "tatooine", ["123", "125"])).toEqual({ notEstablished: "the game's answer did not name 125 and named 123 twice" });
    // an entry of an object held that lacks a field the protocol always sends: words this service does not know
    for (const field of ["in", "cell", "x", "y", "z", "template", "change", "lease"]) {
      const cut = whole.replace(new RegExp(` ${field}=\\S+`), "");
      expect(parseWorldRead(`scene=tatooine read=1 | ${cut}`), field).toBeUndefined();
      expect(readAnswer(`scene=tatooine read=1 | ${cut}`, "tatooine", ["123"])).toHaveProperty("notEstablished");
    }
    expect(parseWorldRead(`scene=tatooine read=1 | ${whole.replace("x=3470", "x=far")}`)).toBeUndefined();
    // and a line drawn from an object whose cell and container are not known says so
    expect(readLine({ oid: "9", here: true, x: 1, z: 2 }, {})).toBe("9 at 1 2, where it stands is not established");
    // through the tool: the planet's process answers for another scene, or for another object: not established
    const { server, world } = await boot();
    world.readAnswer = (said) => said.replace("scene=tatooine", "scene=naboo");
    const elsewhere = await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: BOX, planet: "tatooine", x: 1260, z: -790 }));
    expect(elsewhere).toContain("read back: not established (the game server that answered is naboo, not tatooine)");
    expect(elsewhere).not.toContain("outdoors");
    world.readAnswer = (said) => said.replace(/oid=\d+/, "oid=1");
    const other = await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: BOX, planet: "tatooine", x: 1262, z: -790 }));
    expect(other).toMatch(/read back: not established \(the game's answer named 1, which was not asked and did not name \d+\)/);
    world.readAnswer = (said) => said.replace(/ cell=\S+/, "");
    const partial = await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: BOX, planet: "tatooine", x: 1264, z: -790 }));
    expect(partial).toContain("read back: not established (the game answered in words this service does not know:");
    expect(partial).not.toContain("outdoors");
  });

  it("catalog kind=fit answers through the tool, and says what it could not read", async () => {
    const { server } = await boot();
    const text = await server.gm.fitLines("object/tangible/terminal/terminal_bank.iff", "place", { planet: "tatooine", x: 3470, z: -4850 });
    expect(text.split("\n")[0]).toBe(`[fit] ${BANK_TEMPLATE}: refused (use: it is a bank terminal (script terminal.bank): a working object, which would work for anyone who reaches it. Only scenery, containers and signs are placed outside the developer's mode)`);
  });
});

describe("a character of a phase offers its story to whoever says its word (#500)", () => {
  /** The made-up game's object id of each test character: a `heard` event's who_oid, and an answer's oid. */
  const OID: Record<string, string> = { kira: "2", tobin: "3", vess: "4", orla: "5" };
  const go = { kind: "go", title: "To the starport", text: "Look at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" };
  const fight = { kind: "hunt", title: "The thieves", text: "Drive off whoever took the crate.", planet: "tatooine", x: 60, z: -5100, place: "The thieves' camp", creature: "criminal", count: 3, spawn: true };
  const crate = (rewards: unknown[] = [], steps: unknown[] = [go]) => ({
    kind: "story",
    title: "The Lost Crate",
    summary: "Dravis lost a crate at the starport.",
    text: "Dravis wants his crate found.",
    data: { by: "Dravis", quests: [{ title: "A Crate Gone Missing", text: "Dravis lost a crate at the starport.", steps, rewards }] },
  });
  const dravis = (story: string, more: Record<string, unknown> = {}) => ({ kind: "npc", mobile: "noble", name: "Dravis", planet: "naboo", x: -4895, z: 4106, offers: { story, word: "Crate" }, ...more });
  const crates = (story: string, world: unknown[] = [dravis(story)]) => ({
    kind: "arc",
    title: "The Missing Crates",
    summary: "Crates go missing at the starport.",
    text: "Somebody takes the crates.",
    data: { phases: [{ title: "The crates", text: "Dravis asks for help.", count: 3, counts: "characters who found a crate", countBy: "story", stories: [story], world }, { title: "After", text: "It is quiet.", days: 3 }] },
  });
  const quest = (player: string, oid: string, kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player, oid, kind, title: "A Crate Gone Missing", tasks: 1, ...extra };
    return { ...raw, raw: JSON.stringify(raw) } as never;
  };
  const pause = () => new Promise((r) => setTimeout(r, 5));
  /** Wait for what the intake hands on without waiting for it (gameEvents is not awaited by the reader). */
  const until = async (ok: () => boolean | Promise<boolean>) => {
    for (let i = 0; i < 200 && !(await ok()); i++) await pause();
  };

  /** A running arc whose first phase places Dravis, who offers its story; the switch on unless a test says off. */
  async function offering(o: { more?: Record<string, unknown>; rewards?: unknown[]; steps?: unknown[]; off?: boolean; world?: (story: string) => unknown[]; file?: string; databaseUrl?: string } = {}) {
    const file = o.file ?? join(mkdtempSync(join(tmpdir(), "swg-offer-")), "stories.db");
    const online = ["kira", "tobin", "vess", "orla"];
    const game = await boot(file, online, true, { protectedCharacters: ["vess"], databaseUrl: o.databaseUrl, ...o.more });
    game.world.manyQuests = true;
    const store = await sharedStore({ file, databaseUrl: o.databaseUrl }, {});
    const story = /draft (\S+) saved/.exec(await game.server.gm.draft(crate(o.rewards, o.steps)))?.[1] ?? "";
    await store.setContentState(story, "approved", "operator", "2026-12-16T12:00:00.000Z");
    if (!o.off) await game.server.gm.setOffers(true);
    const arc = /draft (\S+) saved/.exec(await game.server.gm.draft(crates(story, o.world?.(story))))?.[1] ?? "";
    await store.setContentState(arc, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await asPerson("operator", () => game.server.gm.arc({ action: "start", arc }));
    await game.server.gm.syncWorld();
    const changes = await store.worldChanges({ arc });
    const change = changes.find((c) => c.id.startsWith("wo-")) ?? changes[0];
    const keeper = (JSON.parse(change?.objects ?? "[]") as string[])[0] ?? "";
    const actor = /actors (\d+)/.exec(change?.result ?? "")?.[1] ?? "";
    const heard = (who: string, text: string, x: { at?: number; kind?: string; actor?: string; whoOid?: string | null } = {}) =>
      ({ ts: new Date(x.at ?? tick).toISOString(), type: "scene", scene: change?.id, actor: x.actor ?? actor, kind: x.kind ?? "heard", who, ...(x.whoOid === null ? {} : { whoOid: x.whoOid ?? OID[who.toLowerCase()] }), text, raw: "{}" }) as never;
    const answer = (id: string, said: string, who = "kira", extra: Record<string, unknown> = {}) => answerEvent(id, said, { kind: "yesno", player: who, oid: OID[who], ts: new Date(tick).toISOString(), ...extra });
    const yes = (id: string, who = "kira", extra: Record<string, unknown> = {}) => answer(id, "yes", who, extra);
    const asks = () => game.calls.filter((c) => c.method === "ask" && c.params.action !== "close" && c.params.ask?.startsWith("qo-")).map((c) => c.params);
    const starts = () => game.calls.filter((c) => c.method === "chronicle" && c.params.action === "start").map((c) => c.params.player);
    const log = async () => (await store.arcLog(arc, 200)).filter((l) => l.kind === "offer").map((l) => l.text);
    const question = async (id: string) => JSON.parse((await store.kvGet(`ask:${id}`)) ?? "null") as { state: string; offer?: { stage: string; run?: string; speaker: string; actor: string } } | null;
    return { ...game, file, store, story, arc, change, keeper, actor, heard, answer, yes, asks, starts, log, question };
  }

  it("is a phase's character only, listens only while characters offer stories, and wakes nobody", async () => {
    const o = await offering({ off: true, more: { voiceUrl: "http://127.0.0.1:9/voice" }, world: (story) => [dravis(story), dravis(story, { name: "Mira", x: -4890, z: 4110, answers: true, about: "A dock worker who knows the crates.", offers: { story, word: "Cargo" } })] });
    const placed = () => o.calls.filter((c) => c.method === "world" && c.params.action === "place").map((c) => `${c.params.change?.slice(0, 3)} ${c.params.listens ?? "-"}`);
    expect(o.change?.id).toMatch(/^wo-[a-z0-9]{8}$/);
    // the switch off: the character that only offers hears nothing; the one that also answers by itself still listens
    expect(placed().sort()).toEqual(["wo- -", "wv- 1"]);
    // on: the one that only offers is placed again, listening; off again: again, deaf
    await o.server.gm.setOffers(true);
    expect(placed().slice(2)).toEqual(["wo- 1"]);
    await o.server.gm.setOffers(false);
    expect(placed().slice(3)).toEqual(["wo- -"]);
    await o.server.gm.syncWorld();
    expect(placed()).toHaveLength(4);

    await expect(asPerson("operator", () => o.server.gm.world({ action: "place", ...dravis(o.story) }))).rejects.toThrow(/offers is for a character of an arc's phase/);
    const other = crates(o.story);
    const first = other.data.phases[0] as Record<string, unknown>;
    const { countBy: _, ...rest } = first;
    await expect(o.server.gm.draft({ ...other, data: { phases: [{ ...rest, stories: [] }, other.data.phases[1]] } })).rejects.toThrow(/world 1 offers the story .*, which the phase does not name/);
    // what is said to it and the answer to its window wake no agent
    expect(await wakesOf([{ ts: "t", type: "scene", scene: o.change?.id, actor: o.actor, kind: "heard", who: "kira", text: "crate", raw: "{}" }, { ts: "t", type: "answer", id: "qo-abc", player: "kira", answer: "yes", raw: "{}" }], { chronicle: async () => undefined, prop: async () => undefined, question: async () => ({ turn: 1, purpose: "offer:x" }), turn: async () => undefined })).toEqual([]);
  });

  it("does nothing at all while the switch is off", async () => {
    const o = await offering({ off: true });
    expect(await o.server.gm.offersOn()).toBe(false);
    await o.server.gm.gameEvents([o.heard("kira", "Any crate work?")]);
    expect(o.asks()).toEqual([]);
    expect(await o.log()).toEqual([]);
    // switched off while a window is open: its Yes starts nothing
    await o.server.gm.setOffers(true);
    const actor = /actors (\d+)/.exec((await o.store.getWorldChange(o.change?.id ?? ""))?.result ?? "")?.[1] ?? "";
    await o.server.gm.gameEvents([o.heard("kira", "crate", { actor })]);
    await o.server.gm.setOffers(false);
    await o.server.gm.gameEvents([o.yes(o.asks()[0]?.ask ?? "")]);
    expect(o.starts()).toEqual([]);
    expect((await o.log()).at(-1)).toMatch(/characters do not offer stories on this server now/);
  });

  it("offers once, starts once on the player's own Yes, and offers nothing to a stale word, a running story, a finished one, a full journal or after a No", async () => {
    const o = await offering();
    // a word said while the service was down is not answered when it reads the event file again
    await o.server.gm.gameEvents([o.heard("kira", "crate", { at: tick - 60_000 })]);
    // nor a line without the word
    await o.server.gm.gameEvents([o.heard("kira", "Crates? Hello there")]);
    expect(o.asks()).toEqual([]);

    // the word: one window, made of the story's approved words, its binding kept with the question
    await o.server.gm.gameEvents([o.heard("Kira", "Any CRATE work?")]);
    expect(o.asks()).toHaveLength(1);
    const window = o.asks()[0] ?? {};
    expect(window).toMatchObject({ player: "kira", kind: "yesno", title: "The Lost Crate" });
    expect(window.text).toBe("A Crate Gone Missing: Dravis lost a crate at the starport. It goes in your journal (you have 0 of 4 quests there). Will you take it?");
    const id = window.ask ?? "";
    expect(id).toMatch(/^qo-/);
    expect(await o.question(id)).toMatchObject({ state: "open", offer: { stage: "open", speaker: "2", actor: o.actor } });
    expect(o.server.gm.journalEntries().some((e) => e.tool === "ask" && e.player === "kira")).toBe(true);
    expect(await o.log()).toEqual([expect.stringMatching(/^offered "The Lost Crate" to kira, who said "Crate" near Dravis/)]);
    // an agent is told that Dravis offers it, so that it does not start it for them as well
    expect(await o.server.gm.situation({ player: "tobin" })).toContain('Dravis offers "The Lost Crate" to whoever says "Crate" near it, and the server starts it on their Yes');
    // a second word while the window is open: no second window; nothing is in the journal before the Yes
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toHaveLength(1);
    expect(o.starts()).toEqual([]);

    // another character's Yes to kira's window starts nothing
    await o.server.gm.gameEvents([o.yes(id, "tobin")]);
    expect(o.starts()).toEqual([]);
    // kira's Yes: the story starts for her, once
    await o.server.gm.gameEvents([o.yes(id)]);
    await o.server.gm.gameEvents([o.yes(id)]);
    expect(o.starts()).toEqual(["kira"]);
    expect(await o.question(id)).toMatchObject({ state: "answered", offer: { stage: "started" } });
    expect(o.server.gm.journalEntries().some((e) => e.tool === "chronicle" && e.player === "kira")).toBe(true);
    expect((await o.log()).at(-1)).toMatch(/^kira said yes to the offer of "The Lost Crate" \(question qo-.*\): "The Lost Crate" started for kira as story/);
    // while it runs: nothing more is offered to her (a "not offered" line is written once a minute for a character)
    tick += 61_000;
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toHaveLength(1);
    expect((await o.log()).at(-1)).toMatch(/kira said "Crate" near Dravis and was not offered "The Lost Crate": kira is playing a story the server runs/);
    // she finishes it: the phase counts her by rule, and the same story is not offered again in the phase
    await o.server.gm.gameEvents([quest("kira", "700", "task", { task: 1 }), quest("kira", "700", "complete")]);
    expect(await o.store.getArcRun(o.arc)).toMatchObject({ phase: 0, count: 1 });
    tick += 61_000;
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toHaveLength(1);

    // a full journal: no window
    o.world.journal.set("orla", 4);
    await o.server.gm.gameEvents([o.heard("orla", "crate")]);
    expect(o.asks()).toHaveLength(1);
    expect((await o.log()).at(-1)).toMatch(/orla has 4 of the game's 4 quests in their journal/);

    // No: nothing is written, and no window again for a while
    await o.server.gm.gameEvents([o.heard("tobin", "crate")]);
    const second = o.asks()[1]?.ask ?? "";
    await o.server.gm.gameEvents([o.answer(second, "no", "tobin")]);
    await o.server.gm.gameEvents([o.heard("tobin", "crate")]);
    expect(o.asks()).toHaveLength(2);
    expect(o.starts()).toEqual(["kira"]);
    expect((await o.log()).at(-1)).toMatch(/tobin rests from offers/);
  });

  it("refuses an offer when its reservation is missing before the story starts", async () => {
    const o = await offering();
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    const id = o.asks()[0]?.ask ?? "";
    expect(id).toMatch(/^qo-/);
    const reserve = vi.spyOn(o.store, "reserveStoryStart").mockResolvedValueOnce(true);
    try {
      await o.server.gm.gameEvents([o.yes(id)]);
      expect(reserve).toHaveBeenCalledOnce();
      expect(o.starts()).toEqual([]);
      expect((await o.log()).at(-1)).toMatch(/reservation.*missing/);
    } finally {
      reserve.mockRestore();
    }
  });

  it("sweeps expired unattached offer reservations on the clock", async () => {
    const o = await offering();
    const ts = new Date(tick - 2000).toISOString();
    const expires = new Date(tick - 1000).toISOString();
    const start = { player: "kira", plan: o.story, offer: "qo-expired", arc: o.arc, ts, expires, version: 1, role: "service", client: "", caller: "{}", value: 100 };
    expect(await o.store.reserveStoryStart(start)).toBe(true);
    await o.server.gm.clock();
    expect(await o.store.dropStoryStart(start.player, start.plan, start.offer)).toBe(false);
  });

  it("keeps a walk away read from the game's event file against the open offer (S1)", async () => {
    const o = await offering();
    const line = (ev: Record<string, unknown>) => o.emit({ ts: new Date(tick).toISOString(), ...ev });
    // the game writes the word, the walk away and the Yes into its event file; the intake reads them
    line({ type: "scene", scene: o.change?.id, actor: o.actor, kind: "heard", who: "Kira", who_oid: 2, text: "crate" });
    await o.server.waitForResult("nothing", 0);
    await until(() => o.asks().length === 1);
    const id = o.asks()[0]?.ask ?? "";
    expect(id).toMatch(/^qo-/);
    line({ type: "scene", scene: o.change?.id, actor: o.actor, kind: "left", who: "Kira", who_oid: 2 });
    await o.server.waitForResult("nothing", 0);
    await until(async () => (await o.store.kvGet(`offer:left:${id}`)) !== undefined);
    line({ type: "answer", id, player: "Kira", oid: "2", kind: "yesno", answer: "yes" });
    await o.server.waitForResult("nothing", 0);
    await until(async () => (await o.question(id))?.offer?.stage === "refused" || o.starts().length > 0);
    expect(o.starts()).toEqual([]);
    expect((await o.log()).at(-1)).toMatch(/kira said yes .* and it was not started: kira walked away from Dravis/);
  });

  it("counts an answer only from the speaker's own character, to the yes/no window, within the question's life (S2)", async () => {
    const o = await offering();
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    const id = o.asks()[0]?.ask ?? "";
    // no player named; another object id under kira's name; another kind of window; after the window's end
    await o.server.gm.gameEvents([o.yes(id, "kira", { player: undefined })]);
    await o.server.gm.gameEvents([o.yes(id, "kira", { oid: "99" })]);
    await o.server.gm.gameEvents([o.yes(id, "kira", { kind: "list" })]);
    await o.server.gm.gameEvents([o.yes(id, "kira", { ts: new Date(tick + 4 * 60_000).toISOString() })]);
    expect(o.starts()).toEqual([]);
    expect(await o.question(id)).toMatchObject({ state: "open", offer: { stage: "open" } });
    // a heard line that does not say who spoke offers nothing
    await o.server.gm.gameEvents([o.heard("tobin", "crate", { whoOid: null })]);
    expect(o.asks()).toHaveLength(1);
    expect((await o.log()).at(-1)).toMatch(/tobin said "Crate" near Dravis and was not offered "The Lost Crate": the game did not say which character spoke/);
    // kira's own
    await o.server.gm.gameEvents([o.yes(id)]);
    expect(o.starts()).toEqual(["kira"]);
  });

  it("starts once for answers read at once, and resumes a start a restart cut short by its question's id (S3)", async () => {
    const o = await offering();
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    const id = o.asks()[0]?.ask ?? "";
    // two reads of the event file handed on at once, each with the Yes
    await Promise.all([o.server.gm.gameEvents([o.yes(id)]), o.server.gm.gameEvents([o.yes(id)]), o.server.gm.sweepAsks()]);
    expect(o.starts()).toEqual(["kira"]);

    // the Yes was recorded and the service stopped before the start: the next one starts it, once
    await o.server.gm.gameEvents([o.heard("tobin", "crate")]);
    const second = o.asks()[1]?.ask ?? "";
    const open = await o.store.kvGet(`ask:${second}`);
    const q = JSON.parse(open ?? "{}") as Record<string, unknown> & { offer: Record<string, unknown> };
    const at = new Date(tick).toISOString();
    await o.store.kvSet(`ask:${second}`, JSON.stringify({ ...q, state: "answered", answer: "yes", ended: at, offer: { ...q.offer, stage: "accepted", accepted: at } }));
    const b = await boot(o.file, ["kira", "tobin", "vess", "orla"], true, { protectedCharacters: ["vess"] });
    b.world.manyQuests = true;
    await b.server.gm.sweepAsks();
    await b.server.gm.sweepAsks();
    const started = () => b.calls.filter((c) => c.method === "chronicle" && c.params.action === "start").map((c) => c.params.player);
    expect(started()).toEqual(["tobin"]);
    expect(await o.question(second)).toMatchObject({ offer: { stage: "started" } });
    const run = (await o.question(second))?.offer?.run ?? "";
    expect(run).not.toBe("");

    // the start was made and the service stopped before it was recorded: found by the question's id, not made again
    const made = JSON.parse((await o.store.kvGet(`ask:${second}`)) ?? "{}") as Record<string, unknown> & { offer: Record<string, unknown> };
    await o.store.kvSet(`ask:${second}`, JSON.stringify({ ...made, offer: { ...made.offer, stage: "starting", run: undefined } }));
    await o.store.kvSet("asks:open", JSON.stringify([{ id: second, player: "tobin", expires: new Date(tick + 60_000).toISOString() }]));
    const c = await boot(o.file, ["kira", "tobin", "vess", "orla"], true, { protectedCharacters: ["vess"] });
    await c.server.gm.sweepAsks();
    expect(c.calls.filter((x) => x.method === "chronicle" && x.params.action === "start")).toEqual([]);
    expect(await o.question(second)).toMatchObject({ offer: { stage: "started", run } });
  }, 30_000);

  it("asks the keeper which character is there: a character it put back offers and starts, an old window of one that is gone does not (S4)", async () => {
    const o = await offering();
    // orla's window is opened by the character placed first
    await o.server.gm.gameEvents([o.heard("orla", "crate")]);
    const old = o.asks()[0]?.ask ?? "";
    // that character is gone, and the keeper put back another, with an id of its own
    o.world.gone.add(o.actor);
    const back = "9555";
    await o.server.gm.gameEvents([o.heard("tobin", "crate", { actor: back })]);
    const fresh = o.asks()[1]?.ask ?? "";
    expect(fresh).toMatch(/^qo-/);
    await o.server.gm.gameEvents([o.yes(fresh, "tobin")]);
    expect(o.starts()).toEqual(["tobin"]);
    await o.server.gm.gameEvents([o.yes(old, "orla")]);
    expect(o.starts()).toEqual(["tobin"]);
    expect((await o.log()).at(-1)).toMatch(/orla said yes .* and it was not started: the character that offered it is not the one in the game now/);
    // a word to the character that is gone opens nothing
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toHaveLength(2);
    expect((await o.log()).at(-1)).toMatch(/kira said "Crate" near Dravis and was not offered "The Lost Crate": the character that heard is not the one in the game now/);
  });

  it("starts nothing when the speaker walked away or the phase ended; a protected character's own Yes starts it", async () => {
    const o = await offering();
    // a protected character is guarded against others only: its own word and Yes start the story
    await o.server.gm.gameEvents([o.heard("vess", "crate")]);
    await o.server.gm.gameEvents([o.yes(o.asks()[0]?.ask ?? "", "vess")]);
    expect(o.starts()).toEqual(["vess"]);

    // kira walks away from Dravis before she answers
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    await o.server.gm.gameEvents([o.heard("kira", "", { kind: "left" })]);
    await o.server.gm.gameEvents([o.yes(o.asks()[1]?.ask ?? "")]);
    expect(o.starts()).toEqual(["vess"]);
    expect((await o.log()).at(-1)).toMatch(/kira said yes .* and it was not started: kira walked away from Dravis/);

    // the phase ends while orla's window is open: Dravis is taken out, and her Yes starts nothing
    await o.server.gm.gameEvents([o.heard("orla", "crate")]);
    await asPerson("operator", () => o.server.gm.arc({ action: "advance", arc: o.arc, text: "The crates were found." }));
    await o.server.gm.syncWorld();
    expect((await o.store.getWorldChange(o.change?.id ?? ""))?.state).toBe("removed");
    const objects = JSON.parse(o.change?.objects ?? "[]") as string[];
    expect(objects.length).toBe(1);
    expect(o.calls.some((c) => c.method === "world" && c.params.action === "remove" && c.params.oids === objects.join(","))).toBe(true);
    await o.server.gm.gameEvents([o.yes(o.asks()[2]?.ask ?? "", "orla")]);
    expect(o.starts()).toEqual(["vess"]);
    expect((await o.log()).at(-1)).toMatch(/orla said yes .* and it was not started: the phase that offered it is over/);
  });

  it("does not queue the start of a player who logs out while their Yes is checked (S5)", async () => {
    const o = await offering();
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    const id = o.asks()[0]?.ask ?? "";
    // kira is in the game when her Yes is first looked at, and gone by the next look
    const inner = o.cluster.onExec?.bind(o.cluster);
    let seen = 0;
    o.cluster.onExec = (cmd, input) => {
      const out = inner?.(cmd, input);
      const last = o.calls.at(-1);
      if (last?.method === "whois" && last.params.player === "kira" && ++seen === 1) o.online.splice(o.online.indexOf("kira"), 1);
      return out;
    };
    await o.server.gm.gameEvents([o.yes(id)]);
    expect(o.starts()).toEqual([]);
    expect(await o.store.kvGet("runqueue:kira")).toBeUndefined();
    expect((await o.log()).at(-1)).toMatch(/kira said yes .* and it was not started: kira (left the game while it was checked|is not in the game)/);
  });

  it("carries the arc through the run: the offered story's quest promises and pays as the arc's (S6)", async () => {
    // The story costs its authored credits and the native XP bound for the travel relic.
    const one = 100 + GO_QUEST_VALUE;
    const o = await offering({ rewards: [{ kind: "credits", count: 100 }] });
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    await o.server.gm.gameEvents([o.yes(o.asks()[0]?.ask ?? "")]);
    expect(o.starts()).toEqual(["kira"]);
    // what the quest promises carries the arc; what the Yes reserved was let go as the quest promised its own
    expect(await o.store.giftSum({ arc: o.arc })).toBe(one);
    expect(await o.store.giftSum({ player: "kira" })).toBe(one);
    // finished: its credits are paid as the arc's
    await o.server.gm.gameEvents([quest("kira", "700", "complete")]);
    expect(await o.store.giftSum({ arc: o.arc, states: ["given"] })).toBeGreaterThanOrEqual(100);
  });

  it("checks and promises an acceptance against its arc's budget one at a time: two Yeses at once do not both fit (S7)", async () => {
    const one = 100 + GO_QUEST_VALUE;
    const o = await offering({ rewards: [{ kind: "credits", count: 100 }], more: { budgetArc: Math.floor(one * 1.5) } });
    await o.server.gm.gameEvents([o.heard("kira", "crate"), o.heard("tobin", "crate")]);
    expect(o.asks()).toHaveLength(2);
    const [k, t] = [o.asks()[0]?.ask ?? "", o.asks()[1]?.ask ?? ""];
    // both say yes at once: the arc has room for one
    await Promise.all([o.server.gm.gameEvents([o.yes(k)]), o.server.gm.gameEvents([o.yes(t, "tobin")])]);
    expect(o.starts()).toHaveLength(1);
    expect((await o.log()).some((l) => /and it was not started: its rewards are over for (kira|tobin): .*arc/.test(l))).toBe(true);
    expect(await o.store.giftSum({ arc: o.arc })).toBe(one);
  });

  it.each([
    ["SQLite", undefined] as const,
    ...(process.env.TEST_DATABASE_URL ? [["PostgreSQL", process.env.TEST_DATABASE_URL] as const] : []),
  ])("admits only one of two Yeses handled by independent services on %s", async (_backend, url) => {
    const one = 100 + GO_QUEST_VALUE;
    const budgetArc = Math.floor(one * 1.5);
    let databaseUrl: string | undefined;
    if (url) {
      const { default: pg } = await import("pg");
      const schema = "offer_" + Math.random().toString(36).slice(2, 10);
      const admin = new pg.Client({ connectionString: url });
      await admin.connect();
      try {
        await admin.query("create schema " + schema);
      } finally {
        await admin.end();
      }
      const there = new URL(url);
      there.searchParams.set("options", "-c search_path=" + schema);
      databaseUrl = there.toString();
    }
    const o = await offering({ databaseUrl, rewards: [{ kind: "credits", count: 100 }], more: { budgetArc } });
    const other = await boot(o.file, ["kira", "tobin"], true, { databaseUrl, budgetArc });
    await o.server.gm.gameEvents([o.heard("kira", "crate"), o.heard("tobin", "crate")]);
    expect(o.asks()).toHaveLength(2);
    const [k, t] = [o.asks()[0]?.ask ?? "", o.asks()[1]?.ask ?? ""];
    await Promise.all([o.server.gm.gameEvents([o.yes(k)]), other.server.gm.gameEvents([o.yes(t, "tobin")])]);
    const stages = await Promise.all([o.question(k), o.question(t)]);
    expect(stages.map((q) => q?.offer?.stage).sort()).toEqual(["refused", "started"]);
    expect(await o.store.giftSum({ arc: o.arc })).toBe(one);
    expect(await o.store.gifts({ arc: o.arc, states: ["dropped"] })).toEqual([]);
  });

  it.each([true, false])("checks the arc again when inserting a plain start (online: %s)", async (online) => {
    const budgetArc = 10_000;
    const o = await offering({ rewards: [{ kind: "credits", count: 100 }], more: { budgetArc } });
    if (!online) o.online.splice(o.online.indexOf("kira"), 1);
    const insert = o.store.reserveStoryStart.bind(o.store);
    const reserve = vi.spyOn(o.store, "reserveStoryStart").mockImplementationOnce(async (start, limits) => {
      // A second service committed a start after the budget read.
      expect(start.value).toBeLessThanOrEqual(budgetArc);
      expect(await insert({ ...start, player: "tobin", value: budgetArc })).toBe(true);
      return insert(start, limits);
    });
    try {
      await expect(asPerson("operator", () => o.server.gm.story({ action: "start", plan: o.story, player: "kira" }))).rejects.toThrow(/budget/);
      expect(o.starts()).toEqual([]);
      expect(reserve).toHaveBeenCalledOnce();
      expect(await o.store.queuedStoryStarts("kira")).toEqual([]);
    } finally {
      reserve.mockRestore();
    }
  });

  it("checks the arc again when updating a queued start at login", async () => {
    const budgetArc = 10_000;
    const o = await offering({ rewards: [{ kind: "credits", count: 100 }], more: { budgetArc } });
    o.online.splice(o.online.indexOf("kira"), 1);
    const args = { action: "start", plan: o.story, player: "kira" };
    // Give the queued row a smaller bound so login has to raise it.
    const insert = o.store.reserveStoryStart.bind(o.store);
    const queued = vi.spyOn(o.store, "reserveStoryStart").mockImplementationOnce((start, limits) => insert({ ...start, value: 1 }, limits));
    try {
      expect(await asPerson("operator", () => o.server.gm.story(args))).toContain("next log in");
    } finally {
      queued.mockRestore();
    }
    expect(await o.store.queuedStoryStarts("kira")).toMatchObject([{ value: 1 }]);
    const resize = o.store.resizeStoryStart.bind(o.store);
    const reserve = vi.spyOn(o.store, "resizeStoryStart").mockImplementationOnce(async (...update) => {
      // Another payout reached the ledger after login rechecked the queued start.
      await o.store.addGift({ ts: new Date(tick).toISOString(), role: "service", client: "", player: "tobin",
        kind: "credits", amount: budgetArc - 1, value: budgetArc - 1, arc: o.arc, source: "arc", state: "given", text: "" });
      return resize(...update);
    });
    try {
      o.online.push("kira");
      const login = { ts: new Date(tick).toISOString(), type: "login", player: "kira", oid: "2", scene: "tatooine" };
      await o.server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
      expect(reserve).toHaveBeenCalledOnce();
      expect(o.starts()).toEqual([]);
      // A fixture with no approval desk keeps the old reservation for another login.
      expect(await o.store.queuedStoryStarts("kira")).toMatchObject([{ value: 1 }]);
      expect(await o.store.budgetGiftSum({ arc: o.arc }, undefined, login.ts)).toBe(budgetArc);
    } finally {
      reserve.mockRestore();
    }
  });

  it("includes an unpaid story reservation separately in the audit", async () => {
    const o = await offering();
    const ts = new Date(tick).toISOString();
    const start = { player: "kira", plan: o.story, ts, version: 1, role: "service", client: "", caller: "{}", value: 100 };
    expect(await o.store.reserveStoryStart(start)).toBe(true);
    expect((await o.server.gm.auditReport(1)).given.budget).toMatchObject({ spent: 100, reserved: 100, given: 0 });
    expect(await o.server.gm.audit({ days: 1 })).toContain("100 reserved for story starts");
  });

  it("holds a plain story start when its arc is out of budget", async () => {
    const one = 100 + GO_QUEST_VALUE;
    const o = await offering({ rewards: [{ kind: "credits", count: 100 }], more: { budgetArc: one } });
    await asPerson("operator", () => o.server.gm.story({ action: "start", plan: o.story, player: "kira" }));
    expect(o.starts()).toEqual(["kira"]);
    const args = { action: "start", plan: o.story, player: "tobin" };
    const caller = { tool: "story", args, role: "gamemaster", client: "", policy: "risky" as const, passed: [] };
    await expect(asCaller(caller, () => o.server.gm.story(args))).rejects.toThrow(/arc/);
    expect(o.starts()).toEqual(["kira"]);
    expect(await o.store.giftSum({ arc: o.arc })).toBe(one);
  });

  it("finds a window that is open however many questions were asked since, and sweeps it at its end (S9)", async () => {
    const o = await offering();
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    const id = o.asks()[0]?.ask ?? "";
    // sixty questions asked of others since, two of them at once
    await Promise.all([o.server.gm.ask({ player: "tobin", text: "One?" }), o.server.gm.ask({ player: "orla", text: "Two?" })]);
    const list = await o.server.gm.ask({ action: "list" });
    expect(list).toContain("(tobin, yes or no)");
    expect(list).toContain("(orla, yes or no)");
    for (let i = 0; i < 58; i++) await o.server.gm.ask({ player: "vess", text: `Question ${i}?` });
    // kira's window is still open: a second word opens none
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toHaveLength(1);
    expect((await o.log()).at(-1)).toMatch(/a window of this server is open for kira already/);
    // at its end the sweep records no answer, and she rests
    tick += 4 * 60_000;
    await o.server.gm.sweepAsks();
    expect(await o.question(id)).toMatchObject({ state: "no_answer" });
    expect((await o.log()).at(-1)).toMatch(/kira did not answer the offer/);
  }, 30_000);

  it("refuses a word cheaply: a rest asks the game nothing, and a refusal is not looked at again for a minute (S10)", async () => {
    const o = await offering();
    await o.server.gm.gameEvents([o.heard("tobin", "crate")]);
    await o.server.gm.gameEvents([o.answer(o.asks()[0]?.ask ?? "", "no", "tobin")]);
    const before = o.calls.length;
    await o.server.gm.gameEvents([o.heard("tobin", "crate")]);
    expect(o.calls.slice(before).map((c) => c.method)).toEqual([]);
    const lines = (await o.log()).length;
    expect((await o.log()).at(-1)).toMatch(/tobin rests from offers/);
    await o.server.gm.gameEvents([o.heard("tobin", "crate")]);
    expect((await o.log()).length).toBe(lines);
  });

  it("holds a story that stages a fight to what a player may ask for themselves; one with no fight is offered under every rule (S11)", async () => {
    const strict = { ruleset: "custom", rules: { ...CUSTOM_BASE, forSelf: "nobody" } };
    const o = await offering({ steps: [fight], more: strict });
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toEqual([]);
    expect((await o.log()).at(-1)).toMatch(/kira said "Crate" near Dravis and was not offered "The Lost Crate": it stages a fight that others nearby can join, and .* lets nobody ask for it/);
    const p = await offering({ more: strict });
    await p.server.gm.gameEvents([p.heard("kira", "crate")]);
    expect(p.asks()).toHaveLength(1);
    // under a rule that lets everyone ask for themselves, the fight is offered and starts
    const q = await offering({ steps: [fight], more: { ruleset: "custom", rules: { ...CUSTOM_BASE, forSelf: "everyone" } } });
    await q.server.gm.gameEvents([q.heard("kira", "crate")]);
    await q.server.gm.gameEvents([q.yes(q.asks()[0]?.ask ?? "")]);
    expect(q.starts()).toEqual(["kira"]);
  }, 30_000);

  it("offers nothing over a budget", async () => {
    const o = await offering({ more: { budgetCharacterDay: 10 }, rewards: [{ kind: "credits", count: 100 }] });
    await o.server.gm.gameEvents([o.heard("kira", "crate")]);
    expect(o.asks()).toEqual([]);
    expect((await o.log()).at(-1)).toMatch(/kira said "Crate" near Dravis and was not offered "The Lost Crate": its rewards are over for kira: /);
  });
});

// GM bridge 10 against the made-up game (more.bridge10): every call in the exact words gm_bridge.java and
// gm_bridge_player.java take and answer (#539, #556, #558, #542, #540, #395, #549).
describe("bridge 10: the lease, interests, effects, what the bridge left", () => {
  const TEN = { bridge10: true, bridge9: true, placeVerb: true };
  const leaseCalls = (calls: Array<{ method: string; params: Record<string, string>; target?: string }>) =>
    calls
      .filter((c) => c.method === "lease")
      .map((c) => `${c.target} ${c.params.action}${c.params.ttl ? ` ttl=${c.params.ttl}` : ""}`)
      .sort();

  it("leases each game server process, renews in a later round only when due, leases a process started again, and status shows each", async () => {
    const { server, calls, world, ten } = await boot(undefined, ["kira"], false, TEN);
    await server.lease.round();
    expect(leaseCalls(calls)).toEqual(["10 renew ttl=900", "13 renew ttl=900"]);
    expect(ten.leased.get("10")).toBe(world.clock + 900);
    await server.lease.round();
    expect(leaseCalls(calls)).toHaveLength(2);
    // tatooine's process is started again: the game kept its lease in that process's memory only
    world.zones.tatooine = "23";
    await server.lease.round();
    expect(leaseCalls(calls)).toEqual(["10 renew ttl=900", "13 renew ttl=900", "23 renew ttl=900"]);
    const status = await server.status();
    expect(status).toContain("  lease: renewed every 5 minutes for 15 minutes on each game server\n");
    // what the game last answered and how long ago, never a time left counted down on the service's clock
    expect(status).toMatch(/ {4}naboo \(process 10\): leased: the game answered lease=1 with 900 s left, \d+ s ago\n {4}tatooine \(process 23\): leased: the game answered/);
    expect((await server.gm.leaseView())?.processes.map((p) => `${p.scene} ${p.pid} ${p.state}`)).toEqual(["naboo 10 leased", "tatooine 23 leased"]);
  });

  it("the overview's bridge shows the lease the last renewal confirmed, with when, not the hello read at start-up", async () => {
    const { server } = await boot(undefined, ["kira"], false, TEN);
    // the hello is read before any lease is held: it says lease=0, and is not asked again
    expect(await server.gm.bridgeView()).not.toHaveProperty("lease");
    await server.lease.round();
    const view = await server.gm.bridgeView();
    expect(view).toMatchObject({ lease: true, leaseLeft: 900 });
    expect(Date.parse(view?.leaseAt ?? "")).toBeGreaterThan(0);
  });

  it("a person switches the game master off in the game: off to every process, none renewed, and on again", async () => {
    const { server, calls, ten } = await boot(undefined, ["kira"], false, TEN);
    await server.lease.round();
    await expect(server.gm.setLease(false, "  ", "operator")).rejects.toThrow("why: say why the game master is switched off in the game");
    const off = await server.gm.setLease(false, "a quiet evening", "operator");
    expect(off).toMatchObject({ on: false, off: { why: "a quiet evening", by: "operator" } });
    expect(leaseCalls(calls)).toEqual(["10 off", "10 renew ttl=900", "13 off", "13 renew ttl=900"]);
    expect(ten.leased.size).toBe(0);
    await server.lease.round(undefined, true);
    expect(leaseCalls(calls)).toHaveLength(4);
    expect(await server.status()).toContain("  lease: the game master is switched off in the game (a quiet evening): no lease is held\n");
    expect((await server.gm.setLease(true, undefined, "operator"))?.on).toBe(true);
    expect(leaseCalls(calls).filter((c) => c.endsWith("renew ttl=900"))).toHaveLength(4);
  });

  it("switched off, the weather, the war score and the login message this service set are given back; a look sets none again while off; on sets them again (#539)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-giveback-")), "stories.db");
    const { server, calls, world } = await boot(file, ["kira"], false, TEN);
    const store = await sharedStore({ file }, {});
    await server.lease.round();
    const weather = () => calls.filter((c) => c.method === "weather" && c.params.action === "set").map((c) => `${c.target} ${c.params.weather}`);
    const war = () => calls.filter((c) => c.method === "world" && c.params.action === "gcw").map((c) => `${c.params.side} ${c.params.points}`);
    world.weather.set("13", "mild");
    world.weather.set("10", "mild");
    const storm = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "tatooine", weather: "heavy" })))?.[1] ?? "";
    const rain = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", kind: "weather", planet: "naboo", weather: "severe" })))?.[1] ?? "";
    const lean = /world change (w-[a-z0-9]{8})/.exec(await asPerson("operator", () => server.gm.world({ action: "place", kind: "gcw", region: "gcw_region_tatooine_10", side: "imperial", points: 300 })))?.[1] ?? "";
    expect(await asPerson("operator", () => server.gm.news({ action: "login_set", text: "The harvest fair opens in Theed tonight." }))).toContain("the login message is set");
    // what the game said was on naboo before is lost: that one is left as it is, and said
    await store.kvSet(`weather-was:${rain}`, "");
    expect(weather()).toEqual(["13 heavy", "10 severe"]);
    expect(war()).toEqual(["imperial 300"]);

    const off = await server.gm.setLease(false, "a quiet evening", "operator");
    expect(weather()).toEqual(["13 heavy", "10 severe", "13 mild"]);
    expect(war()).toEqual(["imperial 300", "rebel 300"]);
    expect(world.motd).toBeUndefined();
    expect(off?.giveBack?.done).toEqual([
      `${storm} (heavy weather on tatooine): the weather is set back`,
      `${lean} (300 war points for the Empire in gcw_region_tatooine_10): the same points given to the other side`,
      'the login message this service set ("The harvest fair opens in Theed tonight.") is cleared; it is set again when the game master is switched on',
    ]);
    expect(off?.giveBack?.notDone).toEqual([`${rain} (severe weather on naboo): the weather before it is not known, so it is left as it is`]);
    // the world's look sets nothing again while the game master is off; the login switch sets nothing either
    expect(await server.gm.syncWorld()).toEqual([]);
    world.zones.tatooine = "23";
    expect(await server.gm.syncWorld()).toEqual([]);
    expect(weather()).toHaveLength(3);
    expect(war()).toHaveLength(2);
    // the Setup page reads what was and was not given back after a restart of the service too
    expect((await server.gm.leaseView())?.giveBack?.notDone).toHaveLength(1);

    // on: the lease again, and what was given back set again by the next look; the login message set again
    await server.gm.setLease(true, undefined, "operator");
    await server.gm.syncWorld();
    await new Promise((r) => setTimeout(r, 20));
    expect(weather().slice(3)).toEqual(["23 heavy"]);
    expect(war().slice(2)).toEqual(["imperial 300"]);
    expect(world.motd).toBe("The harvest fair opens in Theed tonight.");
    expect(await server.gm.world({ action: "list" })).toContain(`${storm}  in the game`);
  });

  it("the stop switch gives the lease up too, and says so", async () => {
    const { server, calls, ten } = await boot(undefined, ["kira"], false, TEN);
    await server.lease.round();
    const out = await asPerson("operator", () => server.gm.stop({ why: "trouble on Tatooine" }));
    expect(out).toContain("switched the game master off in the game: the lease is given up on every game server");
    expect(leaseCalls(calls).filter((c) => c.endsWith(" off"))).toEqual(["10 off", "13 off"]);
    expect(ten.leased.size).toBe(0);
  });

  it("a world place refused for want of the lease renews it once and is sent again; a second refusal is said plainly and kept to try later", async () => {
    const { server, calls, ten } = await boot(undefined, ["kira"], false, TEN);
    const placed = await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 3470, z: -4850 }));
    expect(placed).toContain("in the game now");
    const sent = calls.filter((c) => c.method === "world" || c.method === "lease").map((c) => `${c.method} ${c.params.action}`);
    // refused, the lease renewed on the refusing process alone (tatooine's), then the same place sent again with a new id
    expect(sent.filter((x) => x === "world place")).toHaveLength(2);
    expect(calls.filter((c) => c.method === "lease").map((c) => `${c.target} ${c.params.action}`)).toEqual(["13 renew"]);
    const ids = calls.filter((c) => c.method === "world").map((c) => c.params.id);
    expect(new Set(ids).size).toBe(ids.length);
    // the game refuses every renewal: a place on naboo is refused with the game's words, naboo's process renewed once and
    // the place not sent again: never a loop
    ten.leased.clear();
    ten.refuseRenew = true;
    const leaseBefore = calls.filter((c) => c.method === "lease").length;
    const placesBefore = calls.filter((c) => c.method === "world" && c.params.action === "place").length;
    const refused = await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "naboo", x: -4895, z: 4106 }));
    expect(refused).toContain("NOT in the game: the bridge is not leased on this game server (lease action=renew first); nothing placed. It is tried again every few minutes");
    expect(calls.filter((c) => c.method === "lease").slice(leaseBefore).map((c) => `${c.target} ${c.params.action}`)).toEqual(["10 renew"]);
    expect(calls.filter((c) => c.method === "world" && c.params.action === "place").length - placesBefore).toBe(1);
    // a refusal at once again on naboo is not a second renewal: recoveries are rate-limited (lease.ts RECOVER_GAP_MS)
    await asPerson("operator", () => server.gm.world({ action: "place", kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "naboo", x: -4896, z: 4106 }));
    expect(calls.filter((c) => c.method === "lease").length - leaseBefore).toBe(1);
  });

  it("a scene refused for want of the lease renews once and is sent again; after a second refusal the lapse is said", async () => {
    const { server, calls, ten } = await boot(undefined, ["kira"], false, TEN);
    const out = await server.gm.scene({ player: "kira", scene: "gate", mobile: "thug", count: 1 });
    expect(calls.filter((c) => c.method === "scene")).toHaveLength(2);
    expect(out).not.toContain("also after one renewal");
    ten.leased.clear();
    ten.refuseRenew = true;
    const lapsed = await server.gm.scene({ player: "kira", scene: "gate2", mobile: "thug", count: 1 }).catch((e: Error) => e.message);
    expect(lapsed).toContain("The game says this game server holds no lease from this service, also after one renewal");
  });

  it("an attacking reaction names the one character it may attack, and is refused for an actor placed for nobody", async () => {
    const { server, calls } = await boot(undefined, ["kira", "tobin"], false, TEN);
    await server.lease.round();
    await server.gm.scene({ player: "kira", scene: "gate", mobile: "thug", count: 1 });
    await server.gm.actor({ actor: "501", do: "react", when: "half", then: "attack", text: "Now!" });
    const react = calls.filter((c) => c.method === "actor").at(-1)?.params;
    expect(react).toMatchObject({ do: "react", when: "half", then: "attack", text: "Now!", only: "kira" });
    expect(react?.target).toBeUndefined();
    await server.gm.actor({ actor: "501", do: "react", when: "half", then: "attack", target: "tobin" });
    expect(calls.filter((c) => c.method === "actor").at(-1)?.params).toMatchObject({ only: "tobin" });
    const before = calls.length;
    await expect(server.gm.actor({ actor: "777", do: "react", when: "half", then: "attack" })).rejects.toThrow(/then=attack needs the one character the reaction may attack, and actor 777 was not placed for one character/);
    expect(calls.length).toBe(before);
  });

  it("a planet's edition carries the newest headline's id as the stamp the NewsNet call-out needs, and a new stamp is sent again (#395)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-stamp-")), "stories.db");
    const { server, calls } = await boot(file, ["kira"], false, TEN);
    const id = /headline (\S+) is published/.exec(await asPerson("operator", () => server.gm.news({ action: "add", planet: "naboo", text: "The fair opens in Theed." })))?.[1] ?? "";
    await server.gm.syncNews();
    expect(calls.find((c) => c.method === "news" && c.params.action === "set")?.params).toMatchObject({ scene: "naboo", stamp: id });
    // the same words again under a new headline, put in the store with no look of its own: the edition reads the same,
    // and is sent again for its new stamp; looked at again, nothing more is sent
    const sets = () => calls.filter((c) => c.method === "news" && c.params.action === "set" && c.params.scene === "naboo").map((c) => c.params.stamp);
    await server.gm.syncNews();
    expect(sets()).toEqual([id]);
    const store = await sharedStore({ file }, {});
    const at = new Date().toISOString();
    await store.updateNews(id, { state: "removed" }, at);
    await store.addNews({ id: "n-again000", text: "The fair opens in Theed.", planet: "naboo", sourceKind: "agent", sourceId: "", expires: "2099-01-01T00:00:00.000Z" }, at);
    await server.gm.syncNews();
    expect(sets()).toEqual([id, "n-again000"]);
    await server.gm.syncNews();
    expect(sets()).toEqual([id, "n-again000"]);
  });

  it("plays one of the game's effects at a player or a place, and lists them from the game's table (#542)", async () => {
    const { server, calls } = await boot(undefined, ["kira"], false, TEN);
    expect(await server.gm.effect({ action: "list" })).toBe(
      "The game's 2 immediate effects (effect action=play name=<name>, at player=<name>, or at planet=<planet> x=<x> z=<z>):\nst_ie_fireworks_red  clienteffect/frs_light_grant.cef\nst_ie_smoke_cloud  appearance/pt_smoke_puff.prt",
    );
    expect(await server.gm.effect({ name: "st_ie_fireworks_red", player: "kira", range: 40 })).toBe("played st_ie_fireworks_red at kira (3470 -4850 on tatooine): 1 player(s) within 40 m saw it. Nothing stays in the world.");
    expect(await server.gm.effect({ name: "st_ie_smoke_cloud", planet: "naboo", x: -4890, z: 4100 })).toBe("played st_ie_smoke_cloud at -4890 4100 on naboo: 0 player(s) within 80 m saw it. Nothing stays in the world.");
    expect(calls.filter((c) => c.method === "effect").map((c) => ({ target: c.target, ...c.params, id: undefined }))).toEqual([
      { target: "any", player: "kira", name: "st_ie_fireworks_red", range: "40", id: undefined },
      { target: "10", scene: "naboo", name: "st_ie_smoke_cloud", x: "-4890", z: "4100", id: undefined },
    ]);
    await expect(server.gm.effect({ name: "st_pr_crate", player: "kira" })).rejects.toThrow(/name: one of the game's immediate effects/);
    await expect(server.gm.effect({ name: "st_ie_fireworks_blue", player: "kira" })).rejects.toThrow("st_ie_fireworks_blue is not one of the game's 2 immediate effects (close: st_ie_fireworks_red): effect action=list names them");
  });

  it("reads what the bridge left, server-wide and on one character (#540)", async () => {
    const { server, calls, ten } = await boot(undefined, ["kira"], false, TEN);
    const whole = await server.gm.handbackView({});
    expect(whole.processes).toEqual([
      { pid: "10", scene: "naboo", read: { scene: "naboo", motd: false, mode: false } },
      { pid: "13", scene: "tatooine", read: { scene: "tatooine", motd: false, mode: false } },
    ]);
    expect(whole.text).toContain("Game server 10 (naboo):\nNo login message is set");
    expect(whole.text).toContain("Game server 13 (tatooine):\nNo login message is set");
    expect(whole.text).toContain("checks them again, then detaches the observer");
    ten.left.set("kira", "gm.gm_bridge_observer");
    expect(await server.gm.handback({ player: "kira", from: 0 })).toBe(
      [
        "Kira: the bridge's scripts gm.gm_bridge_observer are attached; none of the bridge's objvars is set",
        "  objects 1 to 12 of the inventory and datapad: none carries the bridge's scripts or objvars",
        "On the Setup page, clean this character while they are online. The game cleans their inventory and datapad in steps, checks them again, then detaches the observer if the check is clean.",
      ].join("\n"),
    );
    expect(calls.filter((c) => c.method === "handback").map((c) => [c.target, c.params.action, c.params.player, c.params.from])).toEqual([
      ["10", "read", undefined, undefined],
      ["13", "read", undefined, undefined],
      ["any", undefined, "kira", "0"],
    ]);
  });

  it("handback mode and a clean are the operator's (#566): on every game server, one result for one character, a handback event for each of the mode's jobs, and a read answered from the clean", async () => {
    const { server, calls, ten, online } = await boot(undefined, ["kira", "testa"], true, TEN);
    const sentHandback = () => calls.filter((c) => c.method === "handback").map((c) => `${c.target} ${c.params.action ?? "read"}${c.params.player ? ` ${c.params.player}` : ""}`);
    // the agents' tool only reads
    await expect(server.gm.handback({ action: "clean" })).rejects.toThrow("action: read. A clean, and handback mode, are the operator's, on the Setup page");
    expect(sentHandback()).toEqual([]);
    // clean with a player: one result when its job ends; ok only with nothing left and the observer off
    const one = await server.gm.handbackAct({ action: "clean", player: "kira" });
    expect(one).toMatchObject({ ok: true, clean: { how: "cleaned", player: "Kira", items: 1, looked: 37, checked: 37, kept: [], left: [], more: 0, observer: "detached", ok: true } });
    expect(one.text).toContain("Clean: nothing of the bridge is left on this character, and its observer is off.");
    // a read of kira is answered from that clean until her next login: no observer is left to answer
    expect(await server.gm.handback({ player: "kira" })).toMatch(/^Cleaned at .* \(by the operator\):\nKira: the bridge's scripts and objvars taken off 1 of the 37 objects/);
    expect(sentHandback()).toEqual(["any clean kira"]);
    // what stays, and its overflow, is not clean
    ten.stays.set("testa", "8200(scripts=gm.gm_story_relic objvars=gm.story),8201(scripts=none objvars=gm.prop) (+2 more)");
    const stays = await server.gm.handbackAct({ action: "clean", player: "testa" });
    expect(stays.ok).toBe(false);
    expect(stays.clean).toMatchObject({ how: "cleaned", observer: "stays", more: 2, left: [{ oid: "8200", scripts: ["gm.gm_story_relic"], objvars: ["gm.story"] }, { oid: "8201", scripts: [], objvars: ["gm.prop"] }] });
    expect(stays.text).toContain("NOT clean: something is still there, and the observer stays on the character.");
    // from is refused with a clean before anything is sent, and resume has no player
    await expect(server.gm.handbackAct({ action: "clean", player: "kira", from: 3 })).rejects.toThrow("from: not with action=clean");
    await expect(server.gm.handbackAct({ action: "resume", player: "kira" })).rejects.toThrow("resume has no player");
    // a clean whose result does not come in time is not sent again: it goes on in the game
    ten.cleanLost = true;
    const lost = await server.gm.handbackAct({ action: "clean", player: "kira" });
    expect(lost.ok).toBe(false);
    expect(lost.text).toMatch(/did not end within 60 s\. It goes on in the game and is not sent again/);
    ten.cleanLost = false;
    expect(sentHandback().filter((l) => l === "any clean kira")).toHaveLength(2);
    // handback mode: the game master is switched off in the game first (the lease given up on every game server, the
    // setting written), then sent to each game server, each answering for itself that its lease ended (#566)
    await server.lease.round();
    expect(ten.leased.size).toBe(2);
    const before = sentHandback().length;
    const leaseAt = calls.length;
    const on = await server.gm.handbackAct({ action: "clean" });
    expect(sentHandback().slice(before)).toEqual(["10 clean", "13 clean"]);
    const after = calls.slice(leaseAt).map((c) => `${c.target} ${c.method} ${c.params.action ?? ""}`).filter((l) => / (lease|handback) /.test(l));
    expect(after).toEqual(["10 lease off", "13 lease off", "10 handback clean", "13 handback clean"]);
    expect((await server.gm.leaseView())?.on).toBe(false);
    expect(on.ok).toBe(true);
    expect(on.modes).toEqual([{ pid: "10", scene: "naboo", mode: true, queued: 0 }, { pid: "13", scene: "tatooine", mode: true, queued: 2 }]);
    expect(on.text.split("\n").slice(-2)).toEqual([
      "naboo: in handback mode, which ended the lease there (lease=0); the clean of 0 character(s) there queued, and every login or arrival after is cleaned",
      "tatooine: in handback mode, which ended the lease there (lease=0); the clean of 2 character(s) there queued, and every login or arrival after is cleaned",
    ]);
    // switched on again while handback mode lasts: no renewal is sent to a game server in handback mode
    await server.gm.setLease(true, undefined, "operator");
    await server.lease.round(undefined, true);
    expect(calls.slice(leaseAt).filter((c) => c.method === "lease" && c.params.action === "renew")).toEqual([]);
    expect((await server.gm.leaseView())?.processes.map((p) => `${p.pid} ${p.state}`)).toEqual(["10 handback", "13 handback"]);
    await server.gm.setLease(false, "handback goes on", "operator");
    // each job ends in a handback event, read by the intake: what the Setup page lists, and what a read of them says
    await server.waitForResult("nothing", 0);
    expect(server.gm.handbackCleans().map((c) => `${c.player} ${c.how} ${c.clean.how === "cleaned" && c.clean.ok}`).sort()).toEqual(["kira planet true", "testa planet false"]);
    expect(await server.gm.bridgeView()).toMatchObject({ handbackMode: true });
    expect(await server.gm.handback({})).toContain("tatooine is in handback mode and holds no lease.");
    // a login clears what was said of a character: the next read asks the game again
    await server.gm.gameEvents([{ ts: "t", type: "login", player: "Kira", raw: "{}" }]);
    expect(server.gm.handbackCleans().map((c) => c.player)).toEqual(["testa"]);
    // the jobs counted against what each game server queued, on the Setup page's read
    expect(server.gm.handbackSweeps().find((w) => w.pid === "13")).toMatchObject({ queued: 2, cleaned: 1, notClean: 1, missing: 0 });
    // resume ends it on every game server, and only that: nothing is leased again (the game master is still off)
    const resumeAt = calls.length;
    const off = await server.gm.handbackAct({ action: "resume" });
    expect(off).toMatchObject({ ok: true, modes: [{ pid: "10", mode: false }, { pid: "13", mode: false }] });
    expect(sentHandback().slice(-2)).toEqual(["10 resume", "13 resume"]);
    await server.lease.round();
    expect(calls.slice(resumeAt).filter((c) => c.method === "lease" && c.params.action === "renew")).toEqual([]);
    expect(ten.leased.size).toBe(0);
    // the lease comes back when a person switches the game master on
    await server.gm.setLease(true, undefined, "operator");
    expect(ten.leased.size).toBe(2);
    expect(online).toContain("kira");
  });

  it("a bridge that does not reserve gm is a warning on the overview, with what to do (#538)", async () => {
    const { server } = await boot(undefined, ["kira"], false, { ...TEN, reservedGm: false });
    expect(await server.status()).toContain('\n  warning: The game does not reserve the name "gm": a player can make a character called Gm');
    expect((await server.gm.bridgeView())?.warnings).toEqual([expect.stringMatching(/^The game does not reserve the name "gm"/)]);
  });
});

describe("bridge 10: a story step that waits for what the game notices (#556, #558)", () => {
  const herald = (step: Record<string, unknown>) => ({
    kind: "story",
    title: "The Herald's Errand",
    summary: "Theed's herald has work.",
    text: "Hear the herald, then come back.",
    data: {
      by: "Dravis",
      quests: [
        {
          title: "The herald",
          text: "Theed's herald has work.",
          steps: [{ kind: "notice", title: "Hear the herald", text: "Hear the herald out in Theed.", ...step }, { kind: "go", title: "Back to Dravis", text: "Report at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" }],
          rewards: [],
        },
      ],
    },
  });
  const ev = (o: Record<string, unknown>): AgentEvent => parseEventLine(JSON.stringify({ ts: "2026-12-16T12:10:00Z", ...o })) as AgentEvent;

  async function started(step: Record<string, unknown>, more: Record<string, unknown> = {}) {
    const file = join(mkdtempSync(join(tmpdir(), "swg-notice-")), "stories.db");
    const g = await boot(file, ["kira"], true, { bridge10: true, bridge9: true, ...more });
    await g.server.lease.round();
    const store = await sharedStore({ file }, {});
    const story = /draft (\S+) saved/.exec(await g.server.gm.draft(herald(step)))?.[1] ?? "";
    await store.setContentState(story, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await g.server.gm.story({ action: "start", plan: story, player: "kira" }))?.[1] ?? "";
    const adds = () => g.calls.filter((c) => c.method === "interest" && c.params.action === "add").map((c): Record<string, string> => Object.fromEntries(Object.entries(c.params).filter(([k]) => k !== "id")));
    const log = async () => await g.server.gm.story({ action: "read", story: run });
    return { ...g, story, run, adds, log, store };
  }

  it("asks the game to notice a step of its own quest, in the bridge's words, and the game's event does the step", async () => {
    const s = await started({ notice: "task", quest: "quest/naboo_theed_herald", task: 2 });
    expect(s.adds()).toHaveLength(1);
    const add = s.adds()[0] ?? {};
    expect(add).toMatchObject({ player: "kira", action: "add", ttl: "86400", kind: "task", quest: "naboo_theed_herald", task: "2" });
    expect(add.key).toMatch(/^ni-[A-Za-z0-9_-]+-1-m-\d+$/);
    // the run: the story's, the quest, the branch, the step and a revision new at every add
    expect(add.run).toMatch(new RegExp(`^${s.run.slice(-30).replace(/[.]/g, "\\.")}\\.1\\.m\\.1\\.[a-z0-9]+$`));
    expect(await s.log()).toContain('"Hear the herald": the game watches for it (Waits until the game reports step 2 of its own quest naboo_theed_herald completed for the player.');
    // an event for a run that is not the open step's is dropped, and nothing moves
    const before = s.calls.length;
    await s.server.gm.gameEvents([ev({ type: "interest", player: "Kira", oid: "1", key: add.key, run: `${add.run}x`, kind: "task", quest: "naboo_theed_herald", task: 2, state: "task_complete" })]);
    expect(s.calls.slice(before).filter((c) => c.method === "chronicle")).toEqual([]);
    expect(await s.log()).not.toContain("the game reports step 2 of naboo_theed_herald done");
    // the game's event for this run's open step: the step is done
    await s.server.gm.gameEvents([ev({ type: "interest", player: "Kira", oid: "1", key: add.key, run: add.run, kind: "task", quest: "naboo_theed_herald", task: 2, state: "task_complete" })]);
    expect(await s.log()).toContain('"Hear the herald": the game reports step 2 of naboo_theed_herald done (the quest goes on)');
    expect(s.calls.slice(before).filter((c) => c.method === "chronicle").map((c) => c.params.action)).toEqual(["advance"]);
  });

  it("sets it again at every login, never assuming the game kept it", async () => {
    const s = await started({ notice: "group", with: "Tobin" });
    expect(s.adds().map((a) => `${a.kind} ${a.with}`)).toEqual(["group tobin"]);
    await s.server.gm.gameEvents([ev({ type: "logout", player: "Kira", oid: "1" })]);
    s.ten.interests.clear();
    await s.server.gm.gameEvents([ev({ type: "login", player: "Kira", oid: "1" })]);
    expect(s.adds().map((a) => `${a.kind} ${a.with}`)).toEqual(["group tobin", "group tobin"]);
    expect(s.adds()[1]?.key).toBe(s.adds()[0]?.key);
  });

  it("is done at once when the game's own read says the fact holds already", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-notice-")), "stories.db");
    const g = await boot(file, ["kira"], true, { bridge10: true, bridge9: true });
    g.ten.slots.set("kira col_kill_womprat_01", 5);
    await g.server.lease.round();
    const store = await sharedStore({ file }, {});
    const story = /draft (\S+) saved/.exec(await g.server.gm.draft(herald({ notice: "collection", slot: "col_kill_womprat_01", value: 5 })))?.[1] ?? "";
    await store.setContentState(story, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const run = /as story (\S+):/.exec(await g.server.gm.story({ action: "start", plan: story, player: "kira" }))?.[1] ?? "";
    expect(await g.server.gm.story({ action: "read", story: run })).toContain('"Hear the herald": the game says slot col_kill_womprat_01 is already at 5 (wanted 5), so the step is done');
  });

  it("says in the story's log what the game refused, and tries again at the next login", async () => {
    const s = await started({ notice: "task", quest: "quest/naboo_theed_herald", task: 2 }, {});
    // eight interests kept already by this service for kira: the ninth is not sent
    await s.store.kvSet("interests:kira", JSON.stringify(Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, trying: { run: `r${i}`, until: Date.now() + 86_400_000 * 365 } }))));
    await s.server.gm.gameEvents([ev({ type: "login", player: "Kira", oid: "1" })]);
    expect(s.adds()).toHaveLength(1);
    expect(await s.log()).toContain("kira already has 8 things the game watches for this service, and the game keeps at most 8 a character: this one is not sent");
  });

  it("refuses a plan with a notice step on a game whose bridge cannot notice", async () => {
    const { server } = await boot(undefined, ["kira"], false, { helloBridge: 9 });
    await expect(server.gm.draft(herald({ notice: "task", quest: "naboo_theed_herald", task: 2 }))).rejects.toThrow(
      /the plan has 1 notice step\(s\), and the game's bridge cannot be asked to notice anything \(interest\): this service speaks GM bridge 10; the game runs bridge 9/,
    );
  });
});

// A reward of kind loot wherever rewards are declared (#392): a chronicle's, a story's quest, a reward with a choice, an
// arc's phase. Checked and counted when written, paid once by the same grant kind=loot a person or an agent calls.
const KRAYT = "creature/krayt_dragon_high";
const RIFLE = "weapon_rifle_drop_lvl70_02_01";
/** One outcome worth 8,700 credits (the master item's value): a roll counts at that, never at an object's 1,000. */
const KRAYT_FILES = { [`loot_types/${KRAYT}.tab`]: "strItems\ns\nweapons/ris\n", "loot_items/weapons/ris.tab": `strItemType\ns\n${RIFLE}\n` };
const REWARD_GAME = { lootFiles: KRAYT_FILES, lootGrant: true, helloBridge: 10, lootMakes: [RIFLE] };
const ROLL = 8_700;

describe("loot rewards (#392)", () => {
  const quest = {
    player: "kira",
    action: "create",
    title: "The Krayt's Hoard",
    text: "Find the bones. Dravis lets you keep what you dig out.",
    by: "Dravis",
    tasks: [{ relic: "relic_goto_global_generic", title: "Find the bones", text: "Go to the bones.", planet: "tatooine", x: 120, z: -5200, place: "The bones" }],
  };
  const loot = (count = 2, level?: number) => ({ kind: "loot", name: KRAYT, count, ...(level ? { level } : {}) });
  const event = (kind: string, extra: Record<string, unknown> = {}) => {
    const raw = { ts: "2026-12-16T12:10:00Z", type: "chronicle", player: "kira", oid: "700", kind, title: "x", tasks: 1, ...extra };
    return { ...raw, raw: JSON.stringify(raw) };
  };
  const made = async (more: Record<string, unknown> = {}, online = ["kira"]) => {
    const file = join(mkdtempSync(join(tmpdir(), "swg-loot-reward-")), "stories.db");
    // the same object the fake game reads, so a test can change what it answers (lootFailure) as it goes
    for (const [k, v] of Object.entries(REWARD_GAME)) if (!(k in more)) more[k] = v;
    const game = await boot(file, online, true, more);
    const store = await sharedStore({ file }, {});
    const rolls = () => game.calls.filter((c) => c.method === "grant" && c.params.kind === "loot").map((c) => c.params);
    const lootGifts = async () => (await store.gifts({ player: "kira", states: ["promised", "given", "dropped"] })).filter((g) => g.kind === "loot").sort((a, b) => a.n - b.n).map((g) => `${g.state} ${g.amount} ${g.value}`);
    return { ...game, file, store, rolls, lootGifts };
  };

  it("a chronicle's loot reward is checked and promised at the table's most per roll when written, and paid once by grant kind=loot when it completes", async () => {
    const { server, store, rolls, lootGifts } = await made();
    // while the reward caps are held a roll is never above the character's own level (34): refused when written (#392)
    await expect(server.gm.chronicle({ ...quest, rewards: [{ kind: "credits", count: 100 }, loot(2, 40)] })).rejects.toThrow("reward 2: the loot reward creature/krayt_dragon_high is rolled at level 40, above kira's level (34)");
    const started = await server.gm.chronicle({ ...quest, rewards: [{ kind: "credits", count: 100 }, loot(2, 30)] });
    expect(started).toContain(`when it completes this server pays 100 credits, 2 rolls of the loot table ${KRAYT} at level 30, with no agent needed`);
    // two rolls of a table whose most is one 8,700-credit rifle: 17,400, not two objects at 1,000
    expect(await lootGifts()).toEqual([`promised 2 ${2 * ROLL}`]);
    expect(rolls()).toEqual([]);

    await server.gm.gameEvents([event("complete")]);
    expect(rolls()).toEqual([expect.objectContaining({ player: "kira", kind: "loot", name: KRAYT, count: "2", level: "30", allow: RIFLE })]);
    // the promise became the gift, at what the game made: one rifle
    expect(await lootGifts()).toEqual([`given 1 ${ROLL}`]);
    expect(await store.giftSum({ player: "kira", states: ["promised"] })).toBe(0);
    // reported again (a reader that restarted): nothing is rolled twice
    await server.gm.gameEvents([event("complete")]);
    expect(rolls()).toHaveLength(1);
  });

  it("a loot reward with no level is rolled at the character's level when it is paid", async () => {
    const { server, rolls } = await made();
    await server.gm.chronicle({ ...quest, rewards: [loot(1)] });
    await server.gm.gameEvents([event("complete")]);
    expect(rolls()).toEqual([expect.objectContaining({ count: "1", level: "34" })]);
  });

  it("refuses a loot reward the grant would refuse when the quest is written, before anything is sent", async () => {
    const { server, calls } = await made();
    const write = (rewards: unknown[]) => server.gm.chronicle({ ...quest, rewards });
    await expect(write([{ kind: "loot", name: "creature/not_reviewed", count: 1 }])).rejects.toThrow(/reviewed loot table/);
    await expect(write([{ kind: "loot", name: "Creature/Krayt", count: 1 }])).rejects.toThrow(/reviewed loot table/);
    await expect(write([loot(51)])).rejects.toThrow(/reward 1 count \(the rolls\)/);
    await expect(write([{ ...loot(1), level: 91 }])).rejects.toThrow(/reward 1 level/);
    await expect(write([{ kind: "static_item", name: "item_stimpack_a_02_01", level: 5 }])).rejects.toThrow(/only a loot reward has a level/);
    expect(calls.filter((c) => c.method === "chronicle" || c.method === "grant")).toEqual([]);

    // a table that can roll something that may not be given
    const terminal = await made({ lootFiles: { ...KRAYT_FILES, "loot_items/weapons/ris.tab": `strItemType\ns\n${RIFLE}\nitem_fixture_terminal\n` } });
    await expect(terminal.server.gm.chronicle({ ...quest, rewards: [loot(1)] })).rejects.toThrow(`the loot reward ${KRAYT} cannot be paid: the table can roll`);
    // a game whose bridge cannot roll: refused when written, not when the quest completes
    const old = await made({ lootGrant: false });
    await expect(old.server.gm.chronicle({ ...quest, rewards: [loot(1)] })).rejects.toThrow(/needs a game bridge that reports lootGrant=1 \(the game runs bridge 10\)/);
    for (const g of [terminal, old]) expect(g.calls.filter((c) => c.method === "chronicle" || c.method === "grant")).toEqual([]);
  }, 20000);

  it("counts a loot reward against the character's day at the table's most, where an object would pass", async () => {
    const { server, calls } = await made({ budgetCharacterDay: 5_000 + GO_QUEST_VALUE });
    // an item is counted at 1,000: inside the day
    expect(await server.gm.chronicle({ ...quest, rewards: [{ kind: "static_item", name: "item_stimpack_a_02_01" }] })).toContain("pays item_stimpack_a_02_01");
    // one roll can make an 8,700-credit rifle: over the day, so a person decides, and nothing is written
    const drafts = calls.filter((c) => c.method === "chronicle" && c.params.action === "draft").length;
    await expect(server.gm.chronicle({ ...quest, title: "Richer", rewards: [loot(1)] })).rejects.toThrow(/needs a person's approval[^]*credits today/);
    expect(calls.filter((c) => c.method === "chronicle" && c.params.action === "draft")).toHaveLength(drafts);
  });

  it("a reward with a choice may be loot: promised at its table's most, rolled once for the pick; a roll the game refuses (a full inventory) waits and is paid once later", async () => {
    const more: Record<string, unknown> = {};
    const { server, rolls, lootGifts, calls } = await made(more);
    const login = () => {
      const raw = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Kira", oid: "2", scene: "tatooine" };
      return { ...raw, raw: JSON.stringify(raw) } as never;
    };
    const rc = () => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && c.params.ask?.startsWith("rc-700")).at(-1)?.params.ask ?? "rc-700";
    const started = await server.gm.chronicle({ ...quest, choose: [{ label: "A share of the hoard", ...loot(1, 30) }, { label: "Three hundred credits", kind: "credits", count: 300 }] });
    expect(started).toContain(`"A share of the hoard" (1 roll of the loot table ${KRAYT} at level 30)`);
    // the most valuable option is the roll: 8,700
    expect(await lootGifts()).toEqual([`promised 1 ${ROLL}`]);
    await server.gm.gameEvents([event("complete")]);
    expect(rolls()).toEqual([]);

    // the inventory is full: the bridge refuses before it rolls, nothing is given, the choice waits with its promise
    more.lootFailure = "loot grant refused: the inventory has room for 0 of 1";
    await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 })]);
    expect(rolls()).toHaveLength(1);
    // the refused roll's own record is dropped (the game gave nothing); the choice's promise still holds
    expect(await lootGifts()).toEqual([`promised 1 ${ROLL}`, `dropped 1 ${ROLL}`]);

    // room again: the window opens at the next login, and the pick is rolled once
    delete more.lootFailure;
    await server.gm.gameEvents([login()]);
    await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 })]);
    expect(rolls()).toHaveLength(2);
    expect(rolls()[1]).toMatchObject({ kind: "loot", name: KRAYT, count: "1", level: "30" });
    // the promise of the most valuable option is let go, the roll is the gift
    expect(await lootGifts()).toEqual([`dropped 1 ${ROLL}`, `dropped 1 ${ROLL}`, `given 1 ${ROLL}`]);
    // a second answer to the same window pays nothing
    await server.gm.gameEvents([answerEvent(rc(), "choice", { index: 0 })]);
    expect(rolls()).toHaveLength(2);
  });

  it("a story's quest pays loot: checked at save with the part that holds it, reserved at its most when started, paid when the quest completes", async () => {
    const { server, store, rolls, lootGifts } = await made();
    const story = (rewards: unknown[], choose?: unknown[]) => ({
      kind: "story",
      title: "The Krayt's Hoard",
      summary: "Dravis lets the finder keep what they dig out of the bones.",
      text: "A krayt died in the dunes. Whoever finds the bones keeps a share.",
      data: { by: "Dravis", level: 40, quests: [{ title: "The Krayt's Hoard", text: "Find the bones.", steps: [{ kind: "go", title: "To the bones", text: "Find them.", planet: "tatooine", x: 3600, z: -4780, place: "The bones" }], rewards, ...(choose ? { choose } : {}) }] },
    });
    // the name check and the catalog's check, each with the path to the reward that holds it
    const plan = (rewards: unknown[], choose?: unknown[]) => checkPlan(story(rewards, choose).data);
    expect(await server.gm.checkStoryAt(plan([{ kind: "loot", name: "creature/not_reviewed", count: 1 }]))).toEqual([expect.objectContaining({ text: expect.stringContaining('the game has no reviewed loot table named "creature/not_reviewed"'), at: [["quests", 0, "rewards", 0]] })]);
    const unread = await made({ lootFiles: { ...KRAYT_FILES, "loot_items/weapons/ris.tab": `strItemType\ns\n${RIFLE}\nitem_fixture_unread\n` } });
    expect(await unread.server.gm.checkStoryAt(plan([], [{ label: "Credits", kind: "credits", count: 10 }, { label: "A share", ...loot(1) }]))).toEqual([expect.objectContaining({ text: expect.stringContaining(`the loot reward ${KRAYT} cannot be paid: the table can roll`), at: [["quests", 0, "choose", 1]] })]);
    const old = await made({ lootGrant: false });
    expect(await old.server.gm.checkStoryAt(plan([loot(1)]))).toEqual([expect.objectContaining({ text: expect.stringContaining("lootGrant=1"), at: [["quests", 0, "rewards", 0]] })]);
    await expect(old.server.gm.draft(story([loot(1)]))).rejects.toThrow(/lootGrant=1/);
    await expect(server.gm.draft(story([{ kind: "loot", name: "creature/not_reviewed" }]))).rejects.toThrow(/reviewed loot table/);

    const saved = await server.gm.draft(story([loot(2)]));
    expect(saved).toContain(`Pays: 2 rolls of the loot table ${KRAYT} at the character's level`);
    const id = /draft (\S+) saved/.exec(saved)?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await server.gm.story({ action: "start", plan: id, player: "kira" });
    // the quest is written with its loot reward, promised at the table's most per roll
    expect(await lootGifts()).toEqual([`promised 2 ${2 * ROLL}`]);
    await server.gm.gameEvents([event("task", { task: 1 }), event("complete")]);
    expect(rolls()).toEqual([expect.objectContaining({ kind: "loot", name: KRAYT, count: "2", level: "34" })]);
    expect(await lootGifts()).toEqual([`given 1 ${ROLL}`]);
  }, 20000);

  it("a story start that would pass the day at an object's 1,000 but not at the table's most is held, and its reservation counts the most", async () => {
    const { server, store } = await made({ budgetCharacterDay: 10_000 });
    const one = (n: number) => ({ kind: "story", title: `Bones ${n}`, summary: "x", text: "x", data: { by: "Dravis", quests: [{ title: `Bones ${n}`, text: "x", steps: [{ kind: "message", title: "Call", text: "x", message: "Go." }], rewards: [loot(1)] }] } });
    const id = /draft (\S+) saved/.exec(await server.gm.draft(one(1)))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await server.gm.story({ action: "start", plan: id, player: "kira" });
    expect((await store.gifts({ player: "kira", states: ["promised"] })).find((g) => g.kind === "loot")).toMatchObject({ value: ROLL });
    // a second one: 8,700 + 8,700 is over the day of 10,000 (two objects would have been 2,000)
    const second = /draft (\S+) saved/.exec(await server.gm.draft(one(2)))?.[1] ?? "";
    await store.setContentState(second, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await expect(server.gm.story({ action: "start", plan: second, player: "kira" })).rejects.toThrow(/needs a person's approval[^]*credits today/);
  });

  it("an arc's phase pays loot: refused at save for a table outside the catalog, counted at its most in the arc's cost, paid at once or at the next login, once", async () => {
    const online = ["kira"];
    const { server, store, calls } = await made({ budgetArc: 500_000 }, online);
    const arc = (rewards: unknown[]) => ({
      kind: "arc",
      title: "The Krayt Season",
      summary: "The dragons come down from the Jundland.",
      text: "Krayt bones turn up in the dunes.",
      data: { phases: [{ title: "The bones", text: "Find them.", count: 2, counts: "bones found", rewards }, { title: "After", text: "Quiet." }] },
    });
    await expect(server.gm.draft(arc([{ kind: "loot", name: "creature/not_reviewed", count: 1 }]))).rejects.toThrow(/reviewed loot table/);
    expect(await server.gm.checkArcAt([{ title: "The bones", rewards: [loot(51)] }])).toEqual([expect.objectContaining({ text: expect.stringContaining("asks for 51 rolls, and at most 50"), at: [["phases", 0, "rewards", 0]] })]);
    const id = /draft (\S+) saved/.exec(await server.gm.draft(arc([loot(2, 50)])))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    const started = await asPerson("operator", () => server.gm.arc({ action: "start", arc: id }));
    expect(started).toContain(`Its phases pay ${(2 * ROLL).toLocaleString("en-US")} credits' worth to a character who takes part in all of them`);
    expect(await server.gm.arc({ action: "read", arc: id })).toContain(`pays those who took part: 2 rolls of the loot table ${KRAYT} at level 50`);
    // kira took part (a person stands behind it), tobin too; only kira is online when the phase ends
    for (const player of ["kira", "tobin"]) await asPerson("operator", () => server.gm.arc({ action: "credit", arc: id, player, text: "found bones" }));
    await server.gm.arc({ action: "count", arc: id, n: 2 });
    await server.gm.payPending();
    const rolls = () => calls.filter((c) => c.method === "grant" && c.params.kind === "loot").map((c) => `${c.params.player} ${c.params.name} ${c.params.count} L${c.params.level}`);
    // the phase's level 50 is above kira's (34) while the reward caps are held: rolled at 34, and the record says why (#392)
    expect(rolls()).toEqual([`kira ${KRAYT} 2 L34`]);
    expect((await store.payouts({ arc: id, player: "kira" }))[0]?.result).toContain("rolled at level 34, kira's own: the reward's level 50 is not paid while the reward caps are held");
    expect((await store.gifts({ arc: id, states: ["given"] })).map((g) => `${g.player} ${g.kind} ${g.value}`)).toEqual([`kira loot ${ROLL}`]);
    // tobin logs in: paid then, once
    online.push("tobin");
    const login = { ts: "2026-12-16T13:00:00Z", type: "login", player: "Tobin", oid: "2", scene: "tatooine" };
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    await server.gm.payPending();
    await server.gm.gameEvents([{ ...login, raw: JSON.stringify(login) }]);
    expect(rolls()).toEqual([`kira ${KRAYT} 2 L34`, `tobin ${KRAYT} 2 L34`]);
    expect(await store.payouts({ arc: id, pending: true })).toEqual([]);
  });

  it("an arc whose loot is worth more than its budget cannot start, counted at the table's most", async () => {
    const { server, store } = await made({ budgetArc: 3 * ROLL - 1 });
    const id = /draft (\S+) saved/.exec(await server.gm.draft({ kind: "arc", title: "Too rich", summary: "x", text: "x", data: { phases: [{ title: "One", text: "x", rewards: [loot(3)] }] } }))?.[1] ?? "";
    await store.setContentState(id, "approved", "operator", "2026-12-16T12:00:00.000Z");
    await expect(asPerson("operator", () => server.gm.arc({ action: "start", arc: id }))).rejects.toThrow(`its phases pay ${(3 * ROLL).toLocaleString("en-US")} credits' worth`);
  });

  // --- every earned reward is a reward of its own, paid once, kept when nothing was given (#392, PR #601 review) ---
  const login = (player = "Kira") => {
    const raw = { ts: "2026-12-16T13:00:00Z", type: "login", player, oid: "2", scene: "tatooine" };
    return { ...raw, raw: JSON.stringify(raw) } as never;
  };
  const FULL = "loot grant refused: the inventory has room for 0 of 1";

  it("two identical loot rewards of two quests are two rewards: the first's late answer settles it alone, and the second is sent on its own", async () => {
    const { server, world, rolls, lootGifts } = await made({ resultWaitMs: 30 });
    world.manyQuests = true;
    await server.gm.chronicle({ ...quest, rewards: [loot(1, 30)] });
    await server.gm.chronicle({ ...quest, title: "The Krayt's Other Hoard", rewards: [loot(1, 30)] });
    expect(await lootGifts()).toEqual([`promised 1 ${ROLL}`, `promised 1 ${ROLL}`]);
    // the first quest's roll is made, and its answer is late
    world.grantLost = true;
    await server.gm.gameEvents([event("complete")]);
    expect(rolls()).toHaveLength(1);
    // the second quest's reward is the same roll of the same table: its own claim, sent, and answered
    world.grantLost = false;
    await server.gm.gameEvents([event("complete", { oid: "701" })]);
    expect(rolls()).toHaveLength(2);
    expect(await lootGifts()).toEqual([`promised 1 ${ROLL}`, `given 1 ${ROLL}`]);
    expect(await server.gm.playerHistory({ player: "kira" })).toContain("chronicle:700:0");
    // the first one's answer arrives; the next login reads it by its request id: paid by it, never sent again
    world.release();
    await server.gm.gameEvents([login()]);
    expect(rolls()).toHaveLength(2);
    expect(await lootGifts()).toEqual([`given 1 ${ROLL}`, `given 1 ${ROLL}`]);
    expect(await server.gm.playerHistory({ player: "kira" })).not.toContain("OWED REWARDS");
  }, 20000);

  it("a reward the game could not give (a full inventory) stays owed and is paid once at a login with room; its paid sibling is never paid again", async () => {
    const more: Record<string, unknown> = {};
    const { server, calls, rolls, lootGifts } = await made(more);
    const credits = () => calls.filter((c) => c.method === "grant" && c.params.kind === "credits");
    await server.gm.chronicle({ ...quest, rewards: [{ kind: "credits", count: 100 }, loot(1, 30)] });
    more.lootFailure = FULL;
    await server.gm.gameEvents([event("complete")]);
    expect(credits()).toHaveLength(1);
    expect(rolls()).toHaveLength(1);
    // nothing was given: the reward's own promise is kept, and history says it is owed
    expect(await lootGifts()).toEqual([`promised 1 ${ROLL}`]);
    const owed = await server.gm.playerHistory({ player: "kira" });
    expect(owed).toContain("OWED REWARDS");
    expect(owed).toMatch(/chronicle:700:1: 1 roll of the loot table creature\/krayt_dragon_high at level 30[^\n]*not paid yet \(loot grant refused: the inventory has room for 0 of 1/);
    // a login while it is still full: tried again, still nothing, still owed
    await server.gm.gameEvents([login()]);
    expect(rolls()).toHaveLength(2);
    expect(await lootGifts()).toEqual([`promised 1 ${ROLL}`]);
    // room: the next login pays it, once; the credits that were paid are not paid again
    delete more.lootFailure;
    await server.gm.gameEvents([login()]);
    await server.gm.gameEvents([login()]);
    expect(rolls()).toHaveLength(3);
    expect(credits()).toHaveLength(1);
    expect(await lootGifts()).toEqual([`given 1 ${ROLL}`]);
    expect(await server.gm.playerHistory({ player: "kira" })).not.toContain("OWED REWARDS");
    // a report of the same completion again: nothing
    await server.gm.gameEvents([event("complete")]);
    expect(rolls()).toHaveLength(3);
  }, 20000);

  it("a restart between the claim and the result: a try whose result is not known is never sent again; one claimed and never sent is sent once", async () => {
    const first = await made({ resultWaitMs: 30 });
    await first.server.gm.chronicle({ ...quest, rewards: [loot(1, 30)] });
    first.world.grantLost = true;
    await first.server.gm.gameEvents([event("complete")]);
    expect(first.rolls()).toHaveLength(1);
    // another service on the same store, as after a restart; its game never answers the first try
    const again = await boot(first.file, ["kira"], true, { ...REWARD_GAME, resultWaitMs: 30 });
    const rolled = () => again.calls.filter((c) => c.method === "grant" && c.params.kind === "loot");
    await again.server.gm.gameEvents([login()]);
    expect(rolled()).toEqual([]);
    expect(await again.server.gm.playerHistory({ player: "kira" })).toMatch(/chronicle:700:0: [^\n]*its result is not known yet: it is not sent again until that is read/);
    await expect(asPerson("operator", () => again.server.gm.grant({ action: "pay_owed", player: "kira" }))).resolves.toContain("not sent again");
    expect(rolled()).toEqual([]);
    expect(await first.lootGifts()).toEqual([`promised 1 ${ROLL}`]);
    // had the service stopped after the claim and before the send: the claim says so, and the next login sends it once
    const claimKey = `${UNSETTLED_GRANT_PREFIX}kira:earned:chronicle:700:0`;
    const claim = JSON.parse((await first.store.kvGet(claimKey)) ?? "{}");
    expect(claim.sent).toBe(true);
    delete claim.sent;
    await first.store.kvSet(claimKey, JSON.stringify(claim));
    await again.server.gm.gameEvents([login()]);
    await again.server.gm.gameEvents([login()]);
    expect(rolled()).toHaveLength(1);
    expect(await first.lootGifts()).toEqual([`given 1 ${ROLL}`]);
  }, 20000);

  it("two handlers of the same completion at once, in two services on one store, pay each reward once", async () => {
    const { server, file, calls, lootGifts } = await made();
    await server.gm.chronicle({ ...quest, rewards: [{ kind: "credits", count: 100 }, loot(1, 30)] });
    const other = await boot(file, ["kira"], true, { ...REWARD_GAME });
    await Promise.all([server.gm.gameEvents([event("complete")]), other.server.gm.gameEvents([event("complete")]), server.gm.gameEvents([event("complete")])]);
    const grants = [...calls, ...other.calls].filter((c) => c.method === "grant").map((c) => c.params.kind);
    expect(grants.sort()).toEqual(["credits", "loot"]);
    expect(await lootGifts()).toEqual([`given 1 ${ROLL}`]);
  }, 20000);

  it("a table that can make more at payout than when the quest was written: the rise is reserved when the budgets have room, held for a person when not, never paid above them", async () => {
    const CONSUMABLE = "item_consumable_drop_agi_lvl70_01_02";
    // three charges at 4,000: 12,000 a roll, where the rifle alone was 8,700
    const richer = { ...KRAYT_FILES, "loot_items/weapons/ris.tab": `strItemType\ns\n${RIFLE}\n${CONSUMABLE}\n` };
    const roomy: Record<string, unknown> = { lootConsumableValue: 4_000 };
    const a = await made(roomy);
    await a.server.gm.chronicle({ ...quest, rewards: [loot(1, 30)] });
    expect(await a.lootGifts()).toEqual([`promised 1 ${ROLL}`]);
    roomy.lootFiles = richer;
    await a.server.gm.gameEvents([event("complete")]);
    // priced and rolled on the same checked outcomes
    expect(a.rolls()).toEqual([expect.objectContaining({ allow: expect.stringContaining(CONSUMABLE) })]);

    const day = ROLL + GO_QUEST_VALUE + 1_000;
    const tight: Record<string, unknown> = { lootConsumableValue: 4_000, budgetCharacterDay: day };
    const b = await made(tight);
    await b.server.gm.chronicle({ ...quest, rewards: [loot(1, 30)] });
    tight.lootFiles = richer;
    await b.server.gm.gameEvents([event("complete")]);
    // 3,300 more than was reserved, and the day has 1,000 left: nothing is sent, the promise stays what was reserved
    expect(b.rolls()).toEqual([]);
    expect(await b.lootGifts()).toEqual([`promised 1 ${ROLL}`]);
    expect(await b.store.giftSum({ player: "kira", states: ["promised", "given"] })).toBeLessThanOrEqual(day);
    expect(await b.server.gm.playerHistory({ player: "kira" })).toMatch(/chronicle:700:0: [^\n]*waits for a person: the loot table creature\/krayt_dragon_high can make up to 12,000 credits' worth now, 8,700 was reserved/);
    // a login does not pay it; an agent asking waits for a person; a person's decision pays it
    await b.server.gm.gameEvents([login()]);
    expect(b.rolls()).toEqual([]);
    await expect(b.server.gm.grant({ action: "pay_owed", player: "kira" })).rejects.toThrow(/needs a person's approval/);
    expect(b.rolls()).toEqual([]);
    expect(await asPerson("operator", () => b.server.gm.grant({ action: "pay_owed", player: "kira" }))).toMatch(/^chronicle:700:0: 1 roll [^\n]*: paid/);
    expect(b.rolls()).toHaveLength(1);
    expect(await b.server.gm.playerHistory({ player: "kira" })).not.toContain("OWED REWARDS");
  }, 20000);

  it("a pick whose grant's result is not known is not offered again; its late answer, read by the clock, pays it once", async () => {
    const { server, world, calls, rolls, lootGifts } = await made({ resultWaitMs: 30 });
    const asks = () => calls.filter((c) => c.method === "ask" && c.params.action !== "close" && c.params.ask?.startsWith("rc-700"));
    await server.gm.chronicle({ ...quest, choose: [{ label: "A share of the hoard", ...loot(1, 30) }, { label: "Three hundred credits", kind: "credits", count: 300 }] });
    await server.gm.gameEvents([event("complete")]);
    world.grantLost = true;
    await server.gm.gameEvents([answerEvent(asks().at(-1)?.params.ask ?? "rc-700", "choice", { index: 0 })]);
    expect(rolls()).toHaveLength(1);
    // not released for another pick: no window at a login, nor by the clock
    const shown = asks().length;
    await server.gm.gameEvents([login()]);
    await server.gm.sweepChoices();
    expect(asks()).toHaveLength(shown);
    expect(await server.gm.playerHistory({ player: "kira" })).toContain('"A share of the hoard" was chosen and is being paid');
    // the answer arrives; past the wait the clock reads it by its request id: paid, never sent again
    world.release();
    const T0 = tick;
    try {
      tick += 11 * 60_000;
      await server.gm.sweepChoices();
    } finally {
      tick = T0;
    }
    await server.gm.gameEvents([login()]);
    expect(rolls()).toHaveLength(1);
    expect(asks()).toHaveLength(shown);
    expect((await lootGifts()).filter((g) => !g.startsWith("dropped"))).toEqual([`given 1 ${ROLL}`]);
  }, 20000);

  it("refuses a field a reward does not take, and a level on a reward that is not loot first, in every place, with the path", async () => {
    const { server, calls } = await made();
    const write = (more: Record<string, unknown>) => server.gm.chronicle({ ...quest, ...more });
    await expect(write({ rewards: [{ ...loot(1), allow: RIFLE }] })).rejects.toThrow(/^reward 1 has "allow", which a reward does not take \(it takes kind, name, count, level\): leave it out/);
    await expect(write({ choose: [{ label: "a", ...loot(1), allow: RIFLE }, { label: "b", kind: "credits", count: 1 }] })).rejects.toThrow(/choose 1 has "allow", which a reward does not take/);
    // a level where it does not belong is said before anything else wrong with the reward
    await expect(write({ rewards: [{ kind: "credits", count: 0, level: 5 }] })).rejects.toThrow(/only a loot reward has a level/);
    expect(calls.filter((c) => c.method === "chronicle" || c.method === "grant")).toEqual([]);
    const arc = (rewards: unknown[]) => server.gm.draft({ kind: "arc", title: "The Krayt Season", summary: "x", text: "x", data: { phases: [{ title: "The bones", text: "Find them.", rewards }] } });
    await expect(arc([{ ...loot(1), allow: RIFLE }])).rejects.toThrow(/phase 1 reward 1 has "allow", which a reward does not take/);
    await expect(arc([{ kind: "credits", count: 0, level: 5 }])).rejects.toThrow(/phase 1 reward 1 level: only a loot reward has a level/);
    // a story's quest: the plan's own check says which field, at its path
    expect(() => checkPlan({ by: "Dravis", quests: [{ title: "Bones", text: "x", steps: [{ kind: "message", title: "Call", text: "x", message: "Go." }], rewards: [{ ...loot(1), allow: RIFLE }] }] })).toThrow(/^quest 1 reward 1 has "allow", which it does not take/);
  });

  it("a quest's loot reward is earned under Official, as an item reward is; a grant of loot an agent asks for is not", async () => {
    expect(gives("chronicle", { action: "create", rewards: [loot(1)] })).toBe("earned");
    expect(gives("chronicle", { action: "create", choose: [{ label: "a", ...loot(1) }, { label: "b", kind: "credits", count: 1 }] })).toBe("earned");
    expect(gives("grant", { player: "kira", ...loot(1) })).toBe(true);
  });
});
