/**
 * The data API of the server, under /api, for the web application. It reads the
 * same store the tools write, so the pages show exactly what the agents did, and
 * it lets the operator write and approve content. The operator can also run tools
 * (when the server gives this API any): each run goes through the tool's own guards
 * and is recorded in the activity log, exactly as an agent's call is.
 *
 * With a password, a browser signs in and holds a session cookie. Without one the
 * API is open: for a server that is only reachable on a trusted network. Declared private
 * (`SWG_MCP_WEB=private`, #386), the controls an open one refuses go on, sent as JSON.
 */
import { giftsWithRequests } from "../core/gifts.js";
import { OFFERS_SWITCH_KEY } from "../core/offers.js";
import { OPERATOR_ROLE } from "../core/roles.js";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { accessOf, againCheck, agentNamed, openToolsRefusal, OPEN_AUDIT_REFUSAL, OPEN_BY_HAND_REFUSAL, OPEN_PROMPT_REFUSAL, openTestListRefusal, OPEN_PROVIDER_REFUSAL, openKeyRefusal, openPolicyRefusal, openRulesetRefusal } from "./again.js";
import { RulesetProblem, stockLootRefusal, stockLootRule, SWITCHES, type RulesetChange, type RulesetPlan, type Switches } from "../core/ruleset.js";
import type { WebRuleset } from "../core/ruleset-now.js";
import { AgentToolsProblem, type ToolsChange, type ToolsPlan } from "../core/agent-tools.js";
import type { WebAgentTools } from "../core/agent-tools-now.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import { audienceOf, checkPhases, correctOutcome, followersStarted, OutcomeProblem, outcomesOf, phasesOf, standing, stockLootRows, type ArcPhase } from "../core/arc.js";
import { scheduleOf, scheduleProblemsIn, scheduleRefusal, wouldRun } from "../core/schedule.js";
import { archivable, bars, chainOf, conflicts, draftOverlaps, inYear } from "../core/roadmap.js";
import { draftWarnings, roadmapArcs } from "../core/roadmap-read.js";
import { approvalContext, checkFeedback, FEEDBACK_STATES, FeedbackProblem, pauseWhy, storyContext, studioContext, ticketContext, turnContext, type FeedbackState } from "../core/feedback.js";
import { pausedKey, pauseValue } from "../core/autonomy.js";
import { checkLesson, LessonProblem, lessonsForName, nameScope, roomFor } from "../core/lessons.js";
import { againstRules } from "../core/against.js";
import { newIssueUrl, ProposalProblem, stripNames, type ReviewScope } from "../core/proposals.js";
import { REVIEW_WEEKLY_KEY, ReviewProblem, type ReviewDesk } from "../core/review.js";
import { NoteProblem, noteCharacter, noteName, noteRoom, noteText } from "../core/notes.js";
import { readSession, sessionParts } from "../core/sessions.js";
import { checkBase, checkPromptText, checkWhy, isSlot, liveKey, liveOf, nameSlot, PROMPT_SLOTS, PromptProblem, promptHash } from "../core/prompts.js";
import { ARCS_AT_ONCE_KEY, ARCS_AT_ONCE_MAX, disarmArc, PHASE_BAR_KEY, roadmapState, SCHEDULE_ON_KEY, scheduleSettings } from "../core/arc-clock.js";
import { placeSentence, unchecked, type PlaceVerdict } from "../core/placecheck.js";
import { checkContent, configSettingTold, ContentProblem, retiredRefusal } from "../core/content.js";
import { forceWords, inForce, whenOf, windows } from "../core/when.js";
import { standingState, standingWords, THEMES_AT_ONCE_KEY, THEMES_AT_ONCE_MAX, themeProblemsIn, themeRefusal, themesAtOnce, themesNow, themeSpans, timeWords, type ThemeStanding } from "../core/themes.js";
import type { GameFacts } from "../core/arc.js";
import { KIND_WORDS } from "../core/kind-fields.js";
import { arcPhases, checkDraft, storyRefusal, type CheckDeps, type NameAsker } from "../core/content-check.js";
import { asLocated, textsOf, type Located } from "../core/located.js";
import { checkScope, entryPlanets, matchesScope, matchesSide, namesWho, ScopeProblem, SIDES, whoWords, type SideFilter } from "../core/scope.js";
import { scopeProblemsIn } from "../core/scope-store.js";
import { namedStories, storyProblemsIn } from "../core/arc-stories.js";
import { SpotProblem, spotFrom } from "../core/spots.js";
import { ANSWERS_ID, checkWorldSpec, MAP_LOOK_KEY, worldText, type MapLook } from "../core/world.js";
import { byModel, checkDays, checkHeadline, checkNewsDraft, checkPlanet, edition, editionText, editionTitle, expiresFrom, NEWS_ID, NEWS_NAMES_KEY, newsId, newsModelSince, newsNames, newsPlanets, NewsProblem, publishWaiting, setNewsModel } from "../core/news.js";
import { checkPast, PAST_KEY, pastOf, type Past } from "../core/voice-world.js";
import { categoriesOf, categoryLabel, type PlanetMap } from "../core/places.js";
import { isWaiting, parseOff, ZONE_NAME, ZONES_OFF_KEY, zoneTable, type ZoneView, type ZoneWaiting } from "../core/zones.js";
import { castTitles, storyCastProblems } from "../core/cast.js";
import { branchQuest, checkPlan, choiceOf, planOutline, stepOfTask, type Plan } from "../core/plan.js";
import { AGENT_ID, APPROVAL_SORTS, APPROVAL_STATES, CALL_SORTS, CONTENT_ID, CONTENT_STATES, EVENT_SORTS, isRetired, GIFT_SORTS, GIFT_SOURCES, LEDGER_PAID, LEDGER_SORTS, PAGE_LIMIT_MAX, PAGE_TEXT_MAX, SCHEMA_VERSION, storyId, storyStartCutoff, storyStartExpires, STORY_ID, STORED_KINDS, TELL_SORTS, TURN_SORTS, type Agent, type Approval, type ApprovalState, type BudgetGiftAmounts, type CallFilter, type Content, type ContentKind, type ContentState, type EventFilter, type GiftSource, type GiftState, type LedgerPaid, type PageAsk, type Store, type TellFilter, type Turn, type TurnFilter, type WorldChange } from "../core/store.js";
import { ApprovalProblem } from "../core/approvals.js";
import type { WaitsView } from "../core/held.js";
import { AgentProblem, type AgentView } from "../core/agents.js";
import { entryData, planOf, TICKET_STATES, TicketProblem, type Ticket, type TicketEntry, type TicketState } from "../core/ticket.js";
import { featuresOf } from "./features.js";
import { checkName, findName, NameProblem, NAMES_MAX, TELL_DECISIONS, turnMode, type TellDecision, type TellName } from "../core/route.js";
import { TURN_KINDS, TURN_STATES, type TurnState, UNKEPT_FILTER, UNKEPT_WHY } from "../core/turns.js";
import { firstChoiceFree, SETUP_DONE_KEY, setupOffered, type SetupState } from "../core/setup.js";
import { patternOf, patternPhases, patternText } from "../core/pattern.js";
import { fixedRows, isLookupKind, LOOKUP_ID, LOOKUP_KIND, LOOKUP_KINDS, LOOKUP_LIMIT, LOOKUP_LIMIT_MAX, LOOKUP_QUERY, notAnswering, ranked, type CatalogFound, type CatalogVerdict, type LookupKind } from "../core/catalog.js";
import { parseAllow, parseProxies, seenFrom, type AllowList } from "../core/reach.js";
import { arcCost, arcLootNames, BUDGET_DEFAULTS, dayStart, fmt, givenTotals, left, LEVEL_MAX, rewardTable, UnpricedLoot, type Budgets, type LootWorth } from "../core/budget.js";

/** A story's plan as an outline a person reads; undefined for anything that is not a complete story. A cast entry is named by its title (#524). */
async function outlineOf(store: Store, kind: string, data: string): Promise<string | undefined> {
  if (kind !== "story") return undefined;
  try {
    const plan = checkPlan(JSON.parse(data));
    return planOutline(plan, await castTitles(plan, (id) => store.getContent(id)));
  } catch {
    return undefined;
  }
}

/** Where a story the server runs stands, from what the runner keeps in the store. */
async function runOf(store: Store, story: string): Promise<Record<string, unknown> | undefined> {
  try {
    const raw = await store.storyRunData(story);
    if (!raw) return undefined;
    const run = JSON.parse(raw) as { content: string; version: number; player: string; plan: Plan; quest: number; task: number; state: string; branch?: number; staged?: { ask?: { state: "open" | "closed" | "answered" }; scene?: { played: boolean; fighters: string[] } }; waiting?: { task: number; zone: string; why: string; since: string } };
    // the quest that is in the journal: the plan's own, or the branch of the answer the player gave at its choice
    const own = run.plan.quests[run.quest];
    const quest = own && run.branch !== undefined ? (branchQuest(own, run.branch) ?? own) : own;
    const at = quest && run.task ? stepOfTask(quest, run.task) : undefined;
    return {
      content: run.content,
      version: run.version,
      player: run.player,
      state: run.state,
      quest: run.quest + 1,
      quests: run.plan.quests.length,
      questTitle: quest?.title,
      step: at ? at.index + 1 : 0,
      steps: quest?.steps.length ?? 0,
      stepTitle: at?.step.title,
      stepKind: at?.step.kind,
      onTheWay: at?.journey === true,
      ...(run.staged?.ask ? { question: run.staged.ask.state } : {}),
      ...(own && run.branch !== undefined ? { branch: choiceOf(own)?.options[run.branch]?.label } : {}),
      scene: run.staged?.scene ? { played: run.staged.scene.played, toDefeat: run.staged.scene.fighters.length } : undefined,
      // the open step's zone is not up, or is switched off: nothing is placed until it is
      waiting: run.state === "running" && run.waiting && run.waiting.task === run.task ? { zone: run.waiting.zone, why: run.waiting.why, since: run.waiting.since } : undefined,
      outline: planOutline(run.plan, await castTitles(run.plan, (id) => store.getContent(id))),
    };
  } catch {
    return undefined;
  }
}

/** A world change with one line a person can read. `regionName`: the game's name for a war region, when the server could read it. */
function worldRow(c: WorldChange, regionName?: (region: string) => string | undefined): WorldChange & { text: string } {
  try {
    return { ...c, text: worldText(checkWorldSpec(JSON.parse(c.spec)), regionName) };
  } catch {
    return { ...c, text: c.kind };
  }
}

/** A line of a character's conversation. `unsaid`: the model wrote it and the game would not say it, with why (#446). */
type Said = { t: number; who: string; text: string; unsaid?: string };

/** With a character that answers by itself: the last lines said with it, and those the game would not say. */
async function withSaid(store: Store, row: WorldChange & { text: string }): Promise<WorldChange & { text: string; said?: Said[] }> {
  if (!ANSWERS_ID.test(row.id) || row.state !== "applied") return row;
  try {
    const saved = await store.kvGet(`voice:${row.id}`);
    const list: unknown = saved ? JSON.parse(saved) : [];
    return { ...row, said: Array.isArray(list) ? (list as Said[]).slice(-8) : [] };
  } catch {
    return row;
  }
}

/** A change in the game with a place on the planetary map: the last look at it (#298). */
async function withMap<T extends WorldChange>(store: Store, row: T): Promise<T & { map?: MapLook }> {
  if (row.state !== "applied" || !/"onMap"/.test(row.spec)) return row;
  try {
    const saved = await store.kvGet(MAP_LOOK_KEY(row.id));
    return saved ? { ...row, map: JSON.parse(saved) as MapLook } : row;
  } catch {
    return row;
  }
}

/** A ticket's timeline with each entry's data read: what a page shows without parsing. */
const entriesOf = (entries: TicketEntry[]) => entries.map(({ data, ...e }) => ({ ...e, data: entryData({ data }) }));

/**
 * What a person decides when the approval is a ticket's plan: the ticket, what was verified with
 * the calls that were read, the plan's words and its calls. Undefined for an approval of one call.
 */
async function planView(store: Store, a: Approval): Promise<Record<string, unknown> | undefined> {
  if (a.ticket === undefined) return undefined;
  const ticket = await store.getTicket(a.ticket);
  if (!ticket) return undefined;
  const entries = entriesOf(await store.ticketEntries(ticket.id));
  const written = [...entries].reverse().find((e) => e.kind === "plan" && e.data.approval === a.id);
  let calls: unknown = [];
  try {
    calls = (JSON.parse(a.args) as { calls?: unknown }).calls ?? [];
  } catch {
    calls = planOf(ticket);
  }
  return {
    ticket: { id: ticket.id, player: ticket.player, words: ticket.words, state: ticket.state, opened: ticket.opened },
    // everything found before this plan was written
    verified: entries.filter((e) => (e.kind === "verified" || e.kind === "unverified") && (!written || e.n < written.n)),
    text: written?.text ?? "",
    calls,
  };
}

/** Shortest operator password the web application accepts. */
export const WEB_PASSWORD_MIN = 12;

/**
 * How the web application is switched on, from the service's environment, the same for every
 * driver: SWG_MCP_WEB_PASSWORD (or _FILE) for the operator's sign-in, SWG_MCP_WEB=open for none,
 * SWG_MCP_WEB=private for none on a web application only the owner can reach (#386: the controls an
 * open one refuses go on), SWG_MCP_WEB_ACTIONS=on|off for running tools from the pages (on with a
 * password or private unless set). `on` false: the data API is not served. SWG_MCP_WEB_ALLOW: the client
 * addresses the web application is served to (#419, packages/core/reach.ts), with SWG_MCP_WEB_PROXIES, the
 * stack's own containers whose forwarded address is read (`none`: no proxy). Throws with what is wrong.
 */
export function webEnv(env: NodeJS.ProcessEnv, readFile: (path: string) => string): { on: boolean; password?: string; declaredPrivate: boolean; actions: boolean; allow?: AllowList; proxies: string[] } {
  const password = env.SWG_MCP_WEB_PASSWORD?.trim() || (env.SWG_MCP_WEB_PASSWORD_FILE ? readFile(env.SWG_MCP_WEB_PASSWORD_FILE).trim() : undefined);
  if (password !== undefined && password.length < WEB_PASSWORD_MIN) throw new Error(`SWG_MCP_WEB_PASSWORD must be at least ${WEB_PASSWORD_MIN} characters`);
  const web = env.SWG_MCP_WEB?.trim().toLowerCase();
  const open = web === "open";
  const declaredPrivate = web === "private";
  if (declaredPrivate && password !== undefined)
    throw new Error("SWG_MCP_WEB=private and SWG_MCP_WEB_PASSWORD are both set: choose one. With a password the owner already has every control, asked for it again; private is for a web application with no password that only the owner can reach");
  const setting = env.SWG_MCP_WEB_ACTIONS?.trim().toLowerCase();
  if (setting && setting !== "on" && setting !== "off") throw new Error("SWG_MCP_WEB_ACTIONS must be on or off");
  const allow = parseAllow(env.SWG_MCP_WEB_ALLOW);
  const proxies = parseProxies(env.SWG_MCP_WEB_PROXIES);
  if (allow && proxies === undefined)
    throw new Error(
      "SWG_MCP_WEB_ALLOW is set without SWG_MCP_WEB_PROXIES: name this stack's own containers that pass a person's request on (the web container and the Studio, web,studio in the compose example), so that the address they forward is read from them and from nobody else; or none when people reach this service's port directly",
    );
  return { on: !!password || open || declaredPrivate, ...(password ? { password } : {}), declaredPrivate, actions: setting ? setting === "on" : !!password || declaredPrivate, ...(allow ? { allow } : {}), proxies: proxies ?? [] };
}
const SESSION_COOKIE = "gm_session";
const SESSION_MS = 12 * 60 * 60 * 1000;
const BODY_MAX = 4096;
const CONTENT_BODY_MAX = 160 * 1024;
const STREAM_POLL_MS = 2000;
const TOOL_BODY_MAX = 64 * 1024;

/** One tool as the web application shows it. */
export interface WebTool {
  name: string;
  label?: string;
  description: string;
  parameters: Record<string, unknown>;
  /** Roles that hold it, besides the developer (the main token), who holds every tool. */
  roles: string[];
  /** Why the operator cannot run it from the web application; undefined when they can. */
  blocked?: string;
}

/** One mode (a role) as the Agents page shows it: what it is for, what it may do, and what waits for a person. */
export interface WebMode {
  name: string;
  title: string;
  /** Players reach it in game by a tell (#510): this application's runner answers a name bound to it. */
  inGame?: boolean;
  summary: string;
  /** Who it is for, and what for. */
  purpose: string;
  tools: string[];
  /** Of `tools`, the ones a person switched off for this agent, as held now: empty under every profile but Custom (#427). */
  toolsOff: string[];
  /** It holds every tool of the server. */
  everyTool: boolean;
  /** Of a tool, the values of one argument it may use. */
  only: Array<{ tool: string; arg: string; values: string[] }>;
  /**
   * Its limits, in words, each saying which it is: a refusal (what it may never do) or a bound (what it does, and how
   * far). The service enforces each; a page draws a cross or a tick from `kind`, never from the words (#468).
   */
  limits: Array<{ kind: "refusal" | "bound"; text: string }>;
  /** Who it may act on: anyone, test (the test characters only) or nobody. */
  acts: string;
  actsText: string;
  /** What of its calls waits for a person now: none, autonomous, risky or all. */
  policy: string;
  /** The policy as it was saved or set in the settings file, when the mode is held to another: a `none` this mode is not offered. */
  policySaid?: string;
  /** The policies a person may choose for it. */
  policies: string[];
  /**
   * What it may do alone at the policy `autonomous`, in words; its counts with today's use; and its
   * pause, when it is paused. Only a mode that has such a list.
   */
  autonomy?: { may: string[]; rules?: string; counts: Array<{ words: string; perDay: number; used: number }>; paused?: { by: string; at: string; why: string } };
  /** Where that policy comes from: saved on the page, the settings file, or built in. */
  policyFrom: "saved" | "file" | "built in";
  policyBuiltIn: string;
  policySavedBy?: string;
  policySavedAt?: string;
  /** Tools of its that are never kept for approval for being a change. */
  free: string[];
  /** It changes the game only as a call of a support ticket's approved plan: the plan waits for a person, not each call. */
  throughTickets?: boolean;
  /** A token is set for it in the server's configuration, so an agent can connect in this mode with that token. */
  token: boolean;
  /** How many connection keys made on the Agents page (not withdrawn) work in this mode. */
  agents: number;
  /** The old variable the token was set under, when it was. */
  tokenAs?: string;
  /** The environment variable its token is set with. */
  tokenVariable: string;
  /** Names it had before. */
  was: string[];
  /** The characters it may change, for a mode that acts on test characters only. */
  testCharacters?: { names: string[]; from: "saved" | "file" | "none" };
}

/** What a person asked to save for a mode cannot be saved; `status` is the HTTP status the page gets. */
export class ModeProblem extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 = 400,
  ) {
    super(message);
  }
}

/** One entry of the change journal. */
export interface WebChange {
  t: string;
  id: string;
  tool: string;
  player?: string;
  detail: string;
  ok?: boolean;
  undoable: boolean;
  undoes?: string;
  objects?: string[];
}

export interface WebOptions {
  /** The operator's password. Undefined: no sign-in, everyone who can reach the API is the operator. */
  password?: string;
  /**
   * No password, and the person who runs the service declared that only the owner can reach this web application
   * (`SWG_MCP_WEB=private`, #386): the controls an open one refuses go on, sent as JSON. Read from the environment only.
   */
  declaredPrivate?: boolean;
  /** The client addresses this web application is served to (SWG_MCP_WEB_ALLOW, #419), as written; the router holds them. Undefined: every address that reaches the port. */
  allow?: readonly string[];
  store: () => Promise<Store>;
  /** What the overview shows about this server besides the store: version, world, who is online. */
  info: () => Promise<Record<string, unknown>>;
  /** The driver this instance runs: which kind of game server it serves. Shown, never asked about: what a page needs is in the features. */
  driver?: string;
  /**
   * The configuration's one line `setting` (#482, D1): told by `lore` and `situation` only while the lore has no
   * approved setting for everywhere. The Server lore page shows it as "from the configuration". Unset: the configuration has none.
   */
  setting?: string;
  /** Every tool of the server, for the pages that explain them. What this server has is read from their names (features.ts). */
  tools?: () => WebTool[];
  /** Run a tool as the operator. Undefined: the web application only reads and writes content. */
  runTool?: (name: string, args: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string; isError: boolean }>;
  /**
   * Decide a call that waits for a person: approving runs it, refusing ends it. Undefined: the web
   * application only shows the approvals (its actions are off).
   */
  approvals?: { approve: (id: number) => Promise<Approval>; refuse: (id: number, why?: string) => Promise<Approval> };
  /** The review job's runs (#144, slice 7): a person asks for one on the Feedback page. Unset: this server has no review job. */
  reviews?: Pick<ReviewDesk, "start">;
  /** A person's part in a support ticket: a note, and closing it. Undefined: the pages only show tickets (the operator's actions are off). */
  tickets?: { note: (id: number, text: unknown) => Promise<Ticket>; close: (id: number, as: unknown, summary: unknown) => Promise<Ticket> };
  /**
   * The modes of this server. `save` keeps a person's choice for one mode (its approval policy,
   * the test characters); undefined: the page only shows them (the operator's actions are off).
   */
  modes?: {
    list: () => Promise<WebMode[]>;
    save?: (role: string, change: { policy?: unknown; testCharacters?: unknown; paused?: unknown; why?: unknown }) => Promise<void>;
    /** Would this policy let the mode act with nobody asked (`none`, `autonomous`)? Such a change asks for the password again (again.ts). */
    loosens?: (role: string, policy: unknown) => boolean;
    /** What a change of the test list adds and removes, and whether the ruleset holds the list (#323). */
    testChange?: (next: unknown) => Promise<{ added: string[]; removed: string[]; held: boolean } | undefined>;
  };
  /**
   * The server's ruleset (#322): what it allows at all, for everyone. `plan` checks a change and says
   * which switches it loosens (such a change asks for the password again); `save` undefined: the
   * Rules page only shows it (the operator's actions are off).
   */
  ruleset?: {
    view: () => Promise<WebRuleset>;
    plan: (change: RulesetChange) => Promise<RulesetPlan>;
    save?: (change: RulesetChange) => Promise<{ view: WebRuleset; line: string }>;
  };
  /**
   * Each agent's tools, switched off and on one by one under the Custom profile (#427, packages/core/agent-tools.ts).
   * `plan` checks a change and says which tools it gives back (such a change asks for the password again);
   * `heldOff`: the tools that are off now, by agent, which leaving Custom gives back; `save` undefined: the Rules
   * page only shows them (the operator's actions are off).
   */
  agentTools?: {
    view: () => Promise<WebAgentTools>;
    plan: (mode: string, change: ToolsChange) => Promise<ToolsPlan>;
    heldOff: () => Promise<Array<{ title: string; tools: string[] }>>;
    save?: (mode: string, change: ToolsChange) => Promise<{ view: WebAgentTools; line: string }>;
  };
  /**
   * The agents of this server: the ones the product defines, one for each mode, and any made by
   * hand (agents.ts). `fixed`: the modes whose key is set in the server's configuration, with the
   * variable: that key is the defined agent's of the mode. The changes are undefined when the
   * operator's actions are off. `connect` is the only thing in this API that ever returns a key,
   * and it returns it once.
   */
  agents?: {
    /** `all`: the hidden ones too (the reviewer, whose switch is on the Feedback page). */
    list: (all?: boolean) => Promise<AgentView[]>;
    fixed?: () => Array<{ role: string; variable: string }>;
    /**
     * For a mode whose key is as good as a shell on the host (it holds every tool, or one the web
     * application never runs): the variable of the service's configuration that sets its key.
     * Undefined for any other mode. Such a key is made only with the password asked again (again.ts).
     */
    asksAgain?: (role: string) => string | undefined;
    connect?: (id: string) => Promise<{ agent: AgentView; token: string }>;
    disconnect?: (id: string) => Promise<AgentView>;
    setOn?: (id: string, on: boolean) => Promise<AgentView>;
    withdraw?: (id: string) => Promise<Agent>;
  };
  /**
   * The names players can tell in game, and the tells the service took in. Set when the service
   * reads the game's tell inbox itself; unset: this server has neither page. `intake`: the setting
   * `tellIntake`, `on` (or `off`, for a page that shows what the service does). `chatName`: the one
   * name the game's chat server writes tells for today. `modes`: what a name can be bound to;
   * `everyTool` marks a mode that is never bound to a name everyone may use. `actions` false: the
   * page only shows the names (the operator's actions are off).
   */
  names?: {
    intake: string;
    chatName: string;
    chatNames?: string[];
    actions: boolean;
    /**
     * Every mode a turn may run as. `folded`: the words-only part of another mode (#326), on no list and bound to no name.
     */
    modes: Array<{ name: string; title: string; everyTool: boolean; inside?: boolean; forStaff?: boolean; folded?: string; prompt?: string; tools?: string[]; events?: boolean }>;
    /** The modes that have a words-only role, and that role (#326): a name of such a mode may be set to start words only. */
    words?: Readonly<Record<string, string>>;
    eventKinds?: Array<{ kind: string; label: string; means: string }>;
  };
  /**
   * The turns of this application's runner (packages/core/desk.ts). Unset: this server has no
   * Turns page. `stop` undefined: the page only shows them (the operator's actions are off).
   */
  turns?: { stop?: (n: number) => Promise<Turn | undefined> };
  /** The change journal, oldest first. */
  changes?: () => readonly WebChange[];
  /**
   * Does the game have these names (content-check.ts)? One verdict for each, in order. The check that saves nothing
   * reports the ones nobody could confirm. Unset: this server has no game to ask.
   */
  confirmNames?: NameAsker;
  /** What is wrong with a story's plan against the game as it is now; none when the game cannot be asked. */
  verifyStory?: (plan: Plan) => Promise<Array<string | Located>>;
  /** What is wrong with the places of an arc's world changes, as the game is now; none when the game cannot be asked. */
  verifyArc?: (phases: ArcPhase[]) => Promise<Array<string | Located>>;
  /**
   * What one roll of each of these reviewed loot tables can be worth at most (#392), read from the game by the driver; it
   * rejects with the reason when a table cannot be checked. Unset: a loot reward is counted unpriced (packages/core/budget.ts).
   */
  lootWorth?: (tables: readonly string[]) => Promise<LootWorth>;
  /** What is wrong with an event's fields as the game is now: a holiday it cannot start. None when the game cannot be asked. */
  verifyEvent?: (data: string) => Promise<string[]>;
  /** What is wrong with a theme's time as the game is now: a war region its table does not have (#499). None when the game cannot be asked. */
  verifyTheme?: (theme: Pick<Content, "kind" | "data" | "starts" | "ends">) => Promise<string[]>;
  /** The game's shipped holidays for the Settings page: its keys, what runs, the events that name each. Unset: this server has none. */
  holidays?: () => Promise<unknown>;
  /**
   * An event's attendance (#325): who came, by character (never by account), and what was paid. `close` closes it before
   * its end, and pays: unset, the page only shows it (the operator's actions are off). Unset: this server counts none.
   */
  attendance?: { view: (event: string) => Promise<unknown>; close?: (event: string) => Promise<string> };
  /**
   * The owner's audit report (#333): what was given and changed and by whom, the team by account and its listings, and
   * what the game does not record. Shown only with the password given again; an open deployment never shows it. Unset:
   * this server has none.
   */
  audit?: (days?: number) => Promise<unknown>;
  /** The rehearsals of drafts that are not over (#334), with their own logs. Unset: this server has none. */
  rehearsals?: () => Promise<unknown[]>;
  /** The rehearsals that ended, newest first, with their own logs and how they ended (#379). Unset: none are kept. */
  endedRehearsals?: () => Promise<unknown[]>;
  /** The planets' maps as the game has them. Unset: this server has none (another driver, or no game). */
  maps?: (refresh: boolean) => Promise<PlanetMap[]>;
  /**
   * What waits for a person and what runs with nobody asked, for the Approvals page (#428): the lists declared beside
   * the reasons in code (packages/core/held.ts), for this server's tools and numbers. Unset: the page lists neither.
   */
  waits?: (capped: boolean) => WaitsView;
  /** This server's budgets (its settings). Unset: the defaults. */
  budgets?: () => Budgets;
  /** The game's planets with ground to stand on. Those with no remembered map are reported as not started. */
  groundPlanets?: readonly string[];
  /** Whether a player can stand at a point, as the planet's game server says now. Unset: this server cannot ask. */
  checkPlace?: (planet: string, x: number, z: number) => Promise<PlaceVerdict>;
  /**
   * The scenarios of a name's mode, run on a version of its prompt before it is made live (issue #144, slice 9;
   * drivers/swg-source/scenarios/prompt-runs.ts). Unset: this server has none (another driver).
   */
  promptScenarios?: {
    estimate: (mode: string) => Promise<unknown>;
    runs: (slot: string, versions: readonly number[]) => Promise<unknown>;
    start: (o: { slot: string; version: number; name: string; mode: string; prompt: { text: string; lessons: string[] }; by: string }) => Promise<unknown>;
  };
  /** Whether the news names characters until the News page's switch is set (the server's configuration). Unset: named. */
  newsNames?: boolean;
  /**
   * The resource report (drivers/swg-source/resources.ts). `on`: there is one to show. `view`: the newest reading by
   * planet, as aggregates that name nobody. Unset: this server has no report.
   */
  resources?: { on: () => Promise<boolean>; view: () => Promise<Record<string, unknown>>; classes?: () => Promise<Array<{ name: string; label: string; planets: string[] }>> };
  /**
   * The resource report's newest reading as a condition reads it, for a theme that is out of force when a fact of the
   * game is true (#486). Unset, or no reading: such a theme is not in force, and its standing says why.
   */
  resourceFacts?: () => Promise<GameFacts | undefined>;
  /**
   * The game's names by kind, for the selects of the forms (#432, packages/core/catalog.ts): `search` answers the rows that
   * hold a text, `one` whether the game has one name, with nothing saved. Neither throws. Unset: this server has no game to read.
   */
  catalog?: { search: (kind: LookupKind, text: string, limit: number) => Promise<CatalogFound>; one: (kind: LookupKind, id: string) => Promise<CatalogVerdict> };
  /**
   * The game's war score categories (its table datatables/gcw/gcw_score_category.tab): what a push on the war score
   * may name. Unset: this server has no game to read them from.
   */
  warRegions?: () => Promise<Array<{ name: string; planet?: string; region: boolean; label?: string }>>;
  /** Which zones of the game are up now (packages/core/zones.ts). Unset: this server has no game to ask. */
  zones?: (fresh: boolean) => Promise<ZoneView>;
  /** Called after the operator switched a zone off or on, so that what it changes is done now. */
  zonesChanged?: () => void;
  /** What the game's bridge said it is (hello), for the News page's word on the NewsNet terminals. Undefined while the game is not up. */
  newsBridge?: () => Promise<{ bridge: number; hello: boolean; verbs: string[] } | undefined>;
  /** Whether this server can have a model write the news again (the Studio's job "Writing the news"): the News page's switch is shown only then. */
  newsModel?: boolean;
  /** Called after the operator changed the news, so the game's terminals are told without waiting for the next minute. */
  newsChanged?: () => void;
  /**
   * The game's login message, for the News page: what the game shows now, what the service set, and the switch that
   * shows a running arc's phase. `set` (undefined clears it) and `arc` are the operator's actions: unset, the page only reads.
   */
  login?: {
    view: () => Promise<object>;
    set?: (text: string | undefined) => Promise<{ text: string; isError: boolean }>;
    arc?: (on: boolean) => Promise<void>;
  };
  /**
   * The GM bridge's lease on each game server process (bridge 10, #539), for the Setup page: `view` reads it; `set`, the
   * operator's action (SWG_MCP_WEB_ACTIONS), switches the game master on or off in the game (off: the lease is given up
   * on every process, and the game observes no player and removes what the bridge placed). Unset: this server has no
   * bridge.
   */
  bridgeLease?: { view: () => Promise<unknown>; set?: (on: boolean, why: string | undefined) => Promise<unknown> };
  /** What the GM bridge left in the game (#540): server-wide, or on one online character a page at a time. Read only. Unset: no bridge. */
  handback?: (player: string | undefined, from: number | undefined) => Promise<unknown>;
  /**
   * The operator's handback acts (GM bridge 10, #566; SWG_MCP_WEB_ACTIONS): `clean` without a player puts every game
   * server in handback mode, `resume` ends it, `clean` with a player cleans that character. Never an agent's tool.
   */
  handbackAct?: (action: "clean" | "resume", player: string | undefined) => Promise<unknown>;
  now?: () => number;
}

/** Handles a request when it is the web application's; false when it is not (the caller answers 404). */
export type WebHandler = (req: IncomingMessage, res: ServerResponse, path: string) => Promise<boolean>;

function json(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): true {
  // never read by another site through a tag (#415): a GET of this API answers only its own pages
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin", ...headers }).end(JSON.stringify(body));
  return true;
}

async function readBody(req: IncomingMessage, max = BODY_MAX): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > max) throw new Error("request body too large");
    chunks.push(chunk as Buffer);
  }
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as unknown;
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const sameSecret = (a: string, b: string) => {
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
};

function cookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

/** The names this server answers itself (every name of the Agents page, but one kept from before an update that waits for a person): each has a prompt of its own. */
async function answeredNames(store: Store) {
  return (await store.tellNames()).filter((n) => n.answers);
}

/** One prompt's versions, newest first, and which is live (none: the built-in one). */
async function promptsView(store: Store, slot: string) {
  const live = liveOf(await store.settings(), slot);
  return { slot, ...(live ? { live } : {}), versions: await store.promptVersions(slot) };
}

/**
 * The roadmap of a year (issue #191, slice 5): every arc as a bar (packages/core/roadmap.ts), the
 * events of the lore on their own lane, the conflicts the service can see, the chains a person may
 * arm at once, and the arcs the year can archive. Patterns are never started, so they are not on it.
 */
/**
 * Whether a server event in the lore is in force now, in a few words for the Server lore page: "in force until 2027-01-06",
 * "begins 2026-12-20", "out of its time: comes back 2027-12-20". From the function every reader of an entry's time
 * asks (packages/core/when.ts). A draft, an ended and an archived event say it with their state.
 */
function whenOfEntry(c: Content, nowMs: number, stands?: ReadonlyMap<string, ThemeStanding>): { when?: string; theme?: ThemeView } {
  const canon = c.state === "approved" || c.state === "active";
  // a theme (#486): how it stands, from the function every reader of a theme asks (packages/core/themes.ts), and its switch
  const stand = c.kind === "theme" ? stands?.get(c.id) : undefined;
  if (stand) return { ...(canon ? { when: standingWords(stand) } : {}), theme: themeView(stand) };
  if (c.kind !== "event" || !canon) return {};
  return { when: forceWords(inForce(c, nowMs)) };
}

/** A theme's standing as the pages read it: its state in a word, its switch, and its time in a sentence. */
interface ThemeView {
  state: ReturnType<typeof standingState>;
  on: boolean;
  switchedBy?: string;
  switchedAt?: string;
  /** Its time as its fields say it: "every year from 20 December to 6 January"; "always" for none. */
  time: string;
  why: string;
}
const themeView = (s: ThemeStanding, titles?: ReadonlyMap<string, string>): ThemeView => ({ state: standingState(s), on: s.on, ...(s.switchedBy ? { switchedBy: s.switchedBy } : {}), ...(s.switchedAt ? { switchedAt: s.switchedAt } : {}), time: timeWords(s.theme, titles), why: s.why });

async function roadmapView(store: Store, year: number, nowMs: number, withArchived: boolean, resource?: GameFacts) {
  const settings = scheduleSettings(await store.settings());
  const arcs = await roadmapArcs(store);
  const all = bars(arcs, nowMs);
  const shown = all.filter((b) => (withArchived || arcs.find((a) => a.id === b.id)?.state !== "archived") && (inYear(b, year) || (b.from === undefined && b.kind !== "ran")));
  // by when they start, those with no date last
  shown.sort((x, y) => (x.from ?? Number.POSITIVE_INFINITY) - (y.from ?? Number.POSITIVE_INFINITY) || x.title.localeCompare(y.title));
  // a server event's windows, from the function every reader of its time asks (when.ts): one for dates that do
  // not repeat, one a year for those that do. The year shown, and the year after it for the list under it
  const lore = (await store.listContent({ kind: "event" })).filter((e) => e.state !== "draft" && e.state !== "archived" && e.starts);
  const eventsOf = (y: number) =>
    lore
      .flatMap((e) => {
        const when = whenOf(e).when;
        if (!when?.notBefore) return [];
        return windows(when, Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1).flatMap((w) => (w.from === undefined ? [] : [{ id: e.id, title: e.title, from: w.from, ...(w.to !== undefined ? { to: w.to } : {}), ...(when.repeat ? { repeat: true } : {}), ...(e.state === "ended" ? { ended: true } : {}) }]));
      })
      .filter((e) => inYear(e, y))
      .sort((x, y2) => x.from - y2.from || x.title.localeCompare(y2.title));
  const events = eventsOf(year);
  // a window over the new year is one window: it is this year's, and not said again as the next year's
  const eventsNext = eventsOf(year + 1).filter((n) => !events.some((e) => e.id === n.id && e.from === n.from));
  const approved = new Set(arcs.filter((a) => a.state === "approved" && a.place?.state !== "armed" && !a.run).map((a) => a.id));
  // the themes (#486): each on a lane with the spans its dates and its event give in the year shown, how it stands
  // now and its switch. One with no date of its own (it goes with an arc) has no bar: its words say what it waits for
  const allEvents = new Map((await store.listContent({ kind: "event" })).map((e) => [e.id, e]));
  const titles = new Map([...arcs.map((a) => [a.id, a.title] as const), ...[...allEvents.values()].map((e) => [e.id, e.title] as const)]);
  const themes = (await themesNow(store, nowMs, resource))
    .filter((t) => t.theme.state !== "archived" || withArchived)
    .map((t) => {
      const spansOf = (y: number) => themeSpans(t.theme, allEvents, Date.UTC(y, 0, 1), Date.UTC(y + 1, 0, 1) - 1);
      const here = spansOf(year);
      // a span over the new year is this year's, and not said again as the next year's
      const next = spansOf(year + 1).spans.filter((n) => n.from !== undefined && !here.spans.some((x) => x.from === n.from));
      return { id: t.theme.id, title: t.theme.title, entry: t.theme.state, planets: entryPlanets(t.theme), ...themeView(t, titles), words: standingWords(t), spans: here.spans, next, open: here.open, ...(here.problem ? { problem: here.problem } : {}) };
    })
    .sort((x, y) => (x.spans[0]?.from ?? Number.NEGATIVE_INFINITY) - (y.spans[0]?.from ?? Number.NEGATIVE_INFINITY) || x.title.localeCompare(y.title));
  return {
    themes,
    themesAtOnce: themesAtOnce(await store.settings()),
    year,
    now: nowMs,
    schedule: { on: settings.on, atOnce: settings.atOnce, ...(settings.held ? { held: settings.held } : {}) },
    counts: { running: all.filter((b) => b.kind === "running").length, scheduled: all.filter((b) => b.kind === "scheduled" || b.kind === "estimated").length, waiting: arcs.filter((a) => a.place?.state === "armed" && a.schedule.notBefore !== undefined && Date.parse(a.schedule.notBefore) <= nowMs).length },
    // a draft's dates against what runs or is on the roadmap (#318): shown on its row before a person approves it
    bars: shown.map((b) => {
      const warnings = b.kind === "draft" ? draftOverlaps(b.id, arcs, settings.atOnce, nowMs) : [];
      return warnings.length ? { ...b, warnings } : b;
    }),
    events,
    eventsNext,
    conflicts: conflicts(all, arcs, settings.atOnce, nowMs),
    // the approved arcs that follow each arc, and those that follow them: what "arm the chain" offers
    chains: Object.fromEntries(arcs.map((a) => [a.id, chainOf(a.id, arcs).filter((id) => approved.has(id))]).filter(([, c]) => c.length)),
    archivable: archivable(all, arcs, year),
  };
}

/** The schedule's settings and how many arcs are on the roadmap, as the Settings and Now pages show them. */
async function scheduleView(store: Store) {
  const settings = scheduleSettings(await store.settings());
  const rows = await store.listArcSchedules(["armed"]);
  const running = (await store.listArcRuns(["running", "suspended"])).length;
  return { ...settings, armed: rows.length, running, themesAtOnce: themesAtOnce(await store.settings()), themesAtOnceMax: THEMES_AT_ONCE_MAX };
}

export function createWeb(o: WebOptions): WebHandler {
  if (o.password !== undefined && o.password.length < WEB_PASSWORD_MIN) throw new Error(`the web password must be at least ${WEB_PASSWORD_MIN} characters`);
  if (o.password !== undefined && o.declaredPrivate) throw new Error("a web application with a password is not declared private: choose one");
  const password = o.password;
  // how the web application is reached (#386): fixed for the life of the service, never from a request or the store
  const access = accessOf(password, o.declaredPrivate === true);
  const now = o.now ?? Date.now;
  const sessions = new Map<string, number>();
  function addBudgetAmounts<T extends object>(map: Map<string, T & BudgetGiftAmounts>, key: string, who: T, value: BudgetGiftAmounts) {
    const row = map.get(key) ?? { ...who, spent: 0, given: 0, promised: 0, reserved: 0 };
    row.spent += value.spent;
    row.given += value.given;
    row.promised += value.promised;
    row.reserved += value.reserved;
    map.set(key, row);
  }

  const budgets = (): Budgets => o.budgets?.() ?? BUDGET_DEFAULTS;
  /**
   * A control that asks for the password again (again.ts): true when the request may go on;
   * otherwise the refusal is sent, with 403 so that the page does not read it as signed out.
   */
  const asked = async (req: IncomingMessage, res: ServerResponse, given: unknown, what: string, openRefusal: string): Promise<boolean> => {
    // declared private: only a JSON request goes on, which another web site cannot make without a preflight (#386)
    const isJson = (req.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase() === "application/json";
    const refused = againCheck(password, given, what, openRefusal, sameSecret, { private: access === "private", json: isJson });
    if (!refused) return true;
    if (refused.again && typeof given === "string" && given) await new Promise((r) => setTimeout(r, 400));
    json(res, 403, refused);
    return false;
  };

  /** The mode a name's turns run as (#326): its mode, or its words-only role. Its tools and its built-in prompt are that mode's. */
  const runsAs = (n: Pick<TellName, "mode" | "starts">) => o.names?.modes.find((m) => m.name === turnMode(n, o.names?.words ?? {}));

  /**
   * How a list of world changes is worded: a push on the war score names its region as the game does (#459). The game's
   * names are asked for only when a change of the list is such a push; without them the region's id stands.
   */
  const namedRows = async (changes: readonly WorldChange[]): Promise<(c: WorldChange) => WorldChange & { text: string }> => {
    if (!o.warRegions || !changes.some((c) => c.kind === "gcw")) return (c) => worldRow(c);
    const names = new Map((await o.warRegions().catch(() => [])).flatMap((r) => (r.label ? [[r.name, r.label] as const] : [])));
    return (c) => worldRow(c, (region) => names.get(region));
  };

  /** Are gifts held to the reward caps and the budgets (the ruleset's switch `caps`, #426)? A server with no ruleset: yes. */
  const capsOn = async (): Promise<boolean> => (await o.ruleset?.view())?.switches.find((s) => s.id === "caps")?.value !== "off";
  /** The ruleset's switches about names (#324, #510): what a player may ask for themselves, and whether a name may be the team's alone. */
  const nameRulesOf = async (): Promise<{ forSelf?: "nobody" | "team" | "everyone"; adminLevel?: "yes" | "no" }> => {
    const v = await o.ruleset?.view();
    const of = (id: string) => v?.switches.find((s) => s.id === id)?.value;
    const forSelf = of("forSelf");
    const adminLevel = of("adminLevel");
    return { ...(forSelf === "nobody" || forSelf === "team" || forSelf === "everyone" ? { forSelf } : {}), ...(adminLevel === "yes" || adminLevel === "no" ? { adminLevel } : {}) };
  };

  /** What the check of an entry asks of this server: its store, its planets and what its game can answer. */
  /** The resource report's newest reading, for a theme's fact of the game; undefined when there is none. Never throws. */
  const resourceNow = async (): Promise<GameFacts | undefined> => (o.resourceFacts ? o.resourceFacts().catch(() => undefined) : undefined);
  const checkDeps = (store: Store): CheckDeps => ({ store, ground: o.groundPlanets, verifyStory: o.verifyStory, verifyArc: o.verifyArc, verifyEvent: o.verifyEvent, verifyTheme: o.verifyTheme, names: o.confirmNames });

  const signedIn = (req: IncomingMessage): boolean => {
    if (password === undefined) return true;
    const token = cookie(req, SESSION_COOKIE);
    const until = token ? sessions.get(token) : undefined;
    if (!token || until === undefined) return false;
    if (until < now()) {
      sessions.delete(token);
      return false;
    }
    return true;
  };

  const text = (q: URLSearchParams, key: string, pattern: RegExp): string | undefined => {
    const v = q.get(key)?.trim();
    return v && pattern.test(v) ? v : undefined;
  };
  const limit = (q: URLSearchParams, fallback: number, max: number) => {
    const n = Number(q.get("limit"));
    return Number.isInteger(n) && n > 0 ? Math.min(n, max) : fallback;
  };
  /**
   * What a list the service pages was asked for (issue #455): `offset` with `limit`, the text filter `q`, `sort`, and
   * the list's own select filters (`narrow`: each a pattern or its values). Undefined when the request has no
   * `offset`: the route then answers as it always did. A value that is wrong is answered with a sentence, never ignored:
   * a page that showed the wrong rows for a filter it did not apply would be taken for the record. That holds for
   * what the page's own address asks for too (`scope`: a character, a story, a name), which a request without
   * `offset` leaves out when it is not a value.
   */
  type Held = Readonly<Record<string, RegExp | readonly string[]>>;
  const paging = (q: URLSearchParams, sorts: readonly string[], narrow: Held = {}, scope: Held = {}, always = false): { ask: PageAsk; narrow: Record<string, string> } | { error: string } | undefined => {
    const offset = q.get("offset") ?? (always ? "0" : null);
    if (offset === null) return undefined;
    if (!/^\d{1,9}$/.test(offset)) return { error: "offset: how many rows to skip, a whole number from 0, such as 50" };
    const size = q.get("limit");
    if (size !== null && !(/^\d{1,3}$/.test(size) && Number(size) >= 1 && Number(size) <= PAGE_LIMIT_MAX)) return { error: `limit: rows a page, 1 to ${PAGE_LIMIT_MAX}, such as 25` };
    const words = (q.get("q") ?? "").trim();
    // eslint-disable-next-line no-control-regex
    if (words.length > PAGE_TEXT_MAX || /[\u0000-\u001f\u007f]/.test(words)) return { error: `q: the words to look for, up to ${PAGE_TEXT_MAX} characters, such as kira` };
    const sort = q.get("sort");
    const by = sort?.replace(/^-/, "") ?? "";
    if (sort !== null && !sorts.includes(by)) return { error: `sort: one of ${sorts.join(", ")}, with - before it for the other direction, such as -${sorts[0]}` };
    const at = q.get("at");
    if (at !== null && !/^\d{1,12}$/.test(at)) return { error: "at: the number of the row whose page to give, such as 12" };
    const chosen: Record<string, string> = {};
    for (const [key, allowed] of [...Object.entries(scope), ...Object.entries(narrow)]) {
      const value = q.get(key)?.trim();
      if (!value) continue;
      if (allowed instanceof RegExp ? !allowed.test(value) : !allowed.includes(value)) return { error: allowed instanceof RegExp ? `${key}: not a value this list can have` : `${key}: one of ${allowed.join(", ")}` };
      if (key in narrow) chosen[key] = value;
    }
    return {
      ask: { offset: Number(offset), limit: size === null ? 25 : Number(size), ...(words ? { q: words } : {}), ...(sort !== null ? { sort: { by, dir: sort.startsWith("-") ? ("desc" as const) : ("asc" as const) } } : {}), ...(at !== null ? { at: Number(at) } : {}) },
      narrow: chosen,
    };
  };
  const NAME = /^[A-Za-z0-9_'-]{1,60}$/;
  /** Who made a call, as a list's select sends it: an agent's id, or the role of a call no agent's key came with. */
  const WHO = /^(a-[a-z0-9]{8}|[a-z]{1,20})$/;
  /** A name agents answer to in game, as a list is asked for it. */
  const CHAT_NAME = /^[A-Za-z][A-Za-z0-9'-]{1,39}$/;
  const ID = STORY_ID;
  const WHEN = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

  return async (req, res, path) => {
    if (!path.startsWith("/api/")) return false;
    const url = new URL(req.url ?? "/", "http://local");
    const q = url.searchParams;

    if (path === "/api/login" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (password === undefined) return json(res, 200, { signedIn: true, auth: false });
      if (typeof body.password !== "string" || !sameSecret(body.password, password)) {
        await new Promise((r) => setTimeout(r, 400));
        return json(res, 401, { error: "wrong password" });
      }
      const token = randomBytes(32).toString("hex");
      sessions.set(token, now() + SESSION_MS);
      // Old sessions are dropped as new ones are made.
      for (const [t, until] of sessions) if (until < now()) sessions.delete(t);
      return json(res, 200, { signedIn: true }, { "set-cookie": `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}` });
    }
    if (path === "/api/logout" && req.method === "POST") {
      const token = cookie(req, SESSION_COOKIE);
      if (token) sessions.delete(token);
      return json(res, 200, { signedIn: false }, { "set-cookie": `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` });
    }
    // The web container asks here before it serves a page or a Studio route (#419): the router has already judged the address.
    if (path === "/api/reach") {
      res.writeHead(204, { "cache-control": "no-store" }).end();
      return true;
    }
    // reach: the addresses it is served to (null: any that reaches the port) and the one this request was judged by
    const seen = seenFrom.get(req);
    const reach = { allow: o.allow ? [...o.allow] : null, ...(seen ? { from: seen.client } : {}), ...(seen?.unnamedProxy ? { unnamedProxy: true } : {}) };
    if (path === "/api/me") return json(res, 200, { signedIn: signedIn(req), auth: password !== undefined, access, reach });
    if (!signedIn(req)) return json(res, 401, { error: "sign in first" });
    // The Studio asks here before it saves a provider's key or address: the password again, from a signed-in browser.
    if (path === "/api/again" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (!(await asked(req, res, body.password, "save a provider's key or address", OPEN_PROVIDER_REFUSAL))) return true;
      return json(res, 200, { ok: true });
    }
    const store = await o.store();
    /** What the first-run setup is decided from (#329): names and turns in the store, and whether a person finished it. */
    const setupState = async (): Promise<SetupState> => ({
      names: (await store.tellNames()).length,
      turns: (await store.turns({ limit: 1 })).length,
      done: (await store.settings())[SETUP_DONE_KEY]?.value === "done",
    });
    // The first-run setup finished or skipped, or offered again from the Settings page.
    if (path === "/api/setup" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (typeof body.done !== "boolean") return json(res, 400, { error: "done: true when the setup is finished or skipped, false to offer it again" });
      await store.setSetting(SETUP_DONE_KEY, body.done ? "done" : undefined, "operator", new Date(now()).toISOString());
      const s = await setupState();
      return json(res, 200, { ...s, offered: setupOffered(s), open: access === "open", access, reach });
    }

    // The game master switched on or off in the game (#539): the bridge's lease given up on every game server, or taken again.
    if (path === "/api/handback" && req.method === "POST") {
      if (!o.handback) return json(res, 404, { error: "this server has no GM bridge" });
      if (!o.handbackAct) return json(res, 403, { error: "this server does not let the web application change the game (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (body.action !== "clean" && body.action !== "resume") return json(res, 400, { error: "action: clean (handback mode on every game server, or one character with player) or resume (handback mode off)" });
      const player = body.player === undefined || body.player === null || body.player === "" ? undefined : typeof body.player === "string" && /^[A-Za-z][A-Za-z'-]{1,39}$/.test(body.player.trim()) ? body.player.trim().toLowerCase() : null;
      if (player === null) return json(res, 400, { error: "player: a character's first name" });
      try {
        return json(res, 200, await o.handbackAct(body.action, player));
      } catch (e) {
        return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (path === "/api/lease" && req.method === "POST") {
      if (!o.bridgeLease) return json(res, 404, { error: "this server has no GM bridge to lease" });
      if (!o.bridgeLease.set) return json(res, 403, { error: "this server does not let the web application change the game (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (typeof body.on !== "boolean") return json(res, 400, { error: "on: false to switch the game master off in the game (the lease given up on every game server), true to switch it on again" });
      const why = typeof body.why === "string" ? body.why.trim().slice(0, 300) : "";
      if (!body.on && !why) return json(res, 400, { error: "why: say in a few words why the game master is switched off in the game; the Setup page shows it to whoever switches it on again" });
      try {
        return json(res, 200, await o.bridgeLease.set(body.on, why || undefined));
      } catch (e) {
        return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }

    // Content is the one thing a signed-in operator writes here: drafts, edits, and its state.
    if (path === "/api/content" && req.method === "POST") {
      const body = await readBody(req, CONTENT_BODY_MAX).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the content is too long" });
      const id = typeof body.id === "string" && body.id ? body.id : storyId(typeof body.title === "string" ? body.title : "content", Math.random());
      // The same check a form asks for while a person types (content-check.ts): what it refuses is never saved.
      const verdict = await checkDraft(checkDeps(store), body, id);
      // with each problem's part of a story or an arc, for the form to open it (#590)
      if (!verdict.ok) return json(res, 400, { error: verdict.refusal, located: verdict.located });
      const { input, old } = verdict;
      return json(res, 200, await store.saveContent({ ...input, author: old ? (old.author === "human" ? "human" : "both") : "human" }, "operator", new Date(now()).toISOString()));
    }
    // Would this entry be saved? The save's own checks, and nothing is written: not to the store, not to the game (#433).
    // A form asks while a person types, and before a value the Writer set reaches a field.
    if (path === "/api/content/check" && req.method === "POST") {
      const body = await readBody(req, CONTENT_BODY_MAX).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the content is too long" });
      // an entry that is not saved yet is checked under an id of its own, which nothing in the lore has
      const id = typeof body.id === "string" && body.id ? body.id : storyId(typeof body.title === "string" && body.title.trim() ? body.title : "content", Math.random());
      const verdict = await checkDraft(checkDeps(store), body, id);
      if (!verdict.ok) return json(res, 200, { ok: false, saved: false, problems: verdict.problems, located: verdict.located, unconfirmed: [] });
      return json(res, 200, { ok: true, saved: false, problems: [], unconfirmed: verdict.unconfirmed });
    }
    // A good spot: a world change a person saw working in game, kept as an approved lore place (issue #138).
    const spotOf = /^\/api\/world\/([a-z0-9_:-]{3,80})\/spot$/.exec(path);
    if (spotOf && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const change = await store.getWorldChange(spotOf[1] ?? "");
      if (!change) return json(res, 404, { error: "no such world change" });
      try {
        const at = new Date(now()).toISOString();
        const spot = spotFrom(change, at, typeof body.title === "string" ? body.title : undefined);
        const id = storyId(spot.title, Math.random());
        const input = checkContent({ ...spot }, id);
        await store.saveContent({ ...input, author: "human" }, "operator", at);
        // the person who saw it is the one who approves it
        await store.setContentState(id, "approved", "operator", at);
        return json(res, 200, await store.getContent(id));
      } catch (e) {
        if (e instanceof SpotProblem || e instanceof ContentProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    // Tell it again: a new draft with the same words, for an arc that has ended or a piece worth reusing.
    const copyOf = /^\/api\/content\/([a-z0-9-]{3,60})\/copy$/.exec(path);
    if (copyOf && req.method === "POST") {
      const old = await store.getContent(copyOf[1] ?? "");
      if (!old) return json(res, 404, { error: "no such content" });
      // a retired kind is kept to be read, never written again (#482)
      if (isRetired(old.kind)) return json(res, 400, { error: `It was not copied: ${retiredRefusal(old.kind)}.` });
      const id = storyId(old.title, Math.random());
      return json(res, 200, await store.saveContent({ id, kind: old.kind, title: old.title, summary: old.summary, text: old.text, data: old.data, author: old.author, starts: undefined, ends: undefined, scope: old.scope }, "operator", new Date(now()).toISOString()));
    }
    // A theme's switch (#486): On and Off, by a person. Off takes it out of force at once and keeps its time and its text;
    // On brings it back with its time unchanged. It is not a field of the entry (a save would be a new version) and no
    // tool of an agent's: the record is the store's theme_turn, and the switch is a line in the activity.
    const switchOf = /^\/api\/content\/([a-z0-9-]{3,60})\/switch$/.exec(path);
    if (switchOf && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (typeof body.on !== "boolean") return json(res, 400, { error: "on: true to switch the theme on, false to switch it off" });
      const held = await store.getContent(switchOf[1] ?? "");
      if (!held) return json(res, 404, { error: "no such content" });
      if (held.kind !== "theme") return json(res, 400, { error: `Only a theme is switched on and off. ${held.title} is ${KIND_WORDS[held.kind]}: change its state, or for an arc its place on the roadmap.` });
      const at = new Date(now()).toISOString();
      await store.switchTheme(held.id, body.on, OPERATOR_ROLE, at);
      const stand = (await themesNow(store, now(), await resourceNow())).find((t) => t.theme.id === held.id);
      const text = `the theme "${held.title}" (${held.id}) is switched ${body.on ? "on" : "off"}${stand ? `: ${standingWords(stand)}` : ""}`;
      await store.recordCall({ ts: at, role: OPERATOR_ROLE, client: "web", tool: "lore", args: JSON.stringify({ id: held.id, switch: body.on ? "on" : "off" }), result: text, isError: false, ms: 0 });
      const content = await store.getContent(held.id);
      return json(res, 200, { ...content, planets: entryPlanets(held), ...(stand ? { ...(held.state === "approved" || held.state === "active" ? { when: standingWords(stand) } : {}), theme: themeView(stand) } : {}) });
    }
    const stateOf = /^\/api\/content\/([a-z0-9-]{3,60})\/state$/.exec(path);
    if (stateOf && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (typeof body.state !== "string" || !(CONTENT_STATES as readonly string[]).includes(body.state)) return json(res, 400, { error: `state must be one of ${CONTENT_STATES.join(", ")}` });
      const held = await store.getContent(stateOf[1] ?? "");
      if (!held) return json(res, 404, { error: "no such content" });
      // The state it already has: the entry as stored, and nothing is written (#529).
      if (held.state === body.state) return json(res, 200, held);
      // An entry of a retired kind stays archived (#482, store migration 46): it is read, never told again.
      if (isRetired(held.kind) && body.state !== "archived") return json(res, 400, { error: `It stays archived: ${retiredRefusal(held.kind)}.` });
      // Where it applies is checked again as it is approved: the list of planets is the driver's, and may have changed.
      if (body.state === "approved" && held.scope) {
        try {
          checkScope(held.kind, held.scope, o.groundPlanets);
        } catch (e) {
          if (e instanceof ScopeProblem) return json(res, 400, { error: `It was not approved: ${e.message}` });
          throw e;
        }
      }
      if (body.state === "approved") {
        const outside = await scopeProblemsIn(store, held);
        if (outside.length) return json(res, 400, { error: `It is placed outside where it applies, so it was not approved. ${outside.map((p, i) => `${i + 1}. ${p}`).join(" ")}` });
        // The playable stories an arc's phases name (#497): still approved, and inside where it applies
        const stories = await storyProblemsIn(store, held);
        if (stories.length) return json(res, 400, { error: storyRefusal(stories, "it was not approved") });
      }
      // A story is checked again as it is approved: a cast entry it names, and a zone it needs, as they are now.
      if (held.kind === "story" && body.state === "approved") {
        let plan: Plan | undefined;
        try {
          plan = JSON.parse(held.data) as Plan;
        } catch {
          plan = undefined; // checkContent said what is wrong with it when it was saved
        }
        // with a game, verifyStory reads the cast entries; without one, the store still can
        const castProblems = !plan || o.verifyStory ? [] : (await storyCastProblems(plan, (id) => store.getContent(id))).problems;
        const gameProblems = plan && o.verifyStory ? textsOf((await o.verifyStory(plan)).map(asLocated)) : [];
        const problems = [...castProblems, ...gameProblems];
        if (problems.length) return json(res, 400, { error: `The story cannot be played on this server as it is now, so it was not approved. ${problems.map((p, i) => `${i + 1}. ${p}`).join(" ")}` });
      }
      // An arc's world changes are placed for everyone when it starts: their places are asked of the game again as it is approved.
      if (held.kind === "event" && body.state === "approved" && o.verifyEvent) {
        const problems = await o.verifyEvent(held.data);
        if (problems.length) return json(res, 400, { error: `The event names a holiday this game cannot start, so it was not approved. ${problems.join(" ")}` });
      }
      if (held.kind === "arc" && body.state === "approved" && o.verifyArc) {
        const problems = textsOf((await o.verifyArc(arcPhases(held.data))).map(asLocated));
        if (problems.length) return json(res, 400, { error: `The arc names something this game does not have, or puts something where no player can stand, so it was not approved. ${problems.map((p, i) => `${i + 1}. ${p}`).join(" ")}` });
      }
      // Its schedule names arcs and an event that exist, and no chain that comes back to it.
      if (held.kind === "arc" && body.state === "approved") {
        const problems = await scheduleProblemsIn(store, held, true);
        if (problems.length) return json(res, 400, { error: `It was not approved: ${scheduleRefusal(held.title, problems)}` });
      }
      // Creatures that drop their own loot (#566): an arc that places them is not approved under a ruleset that refuses them,
      // and the rows are named. Its placements are checked again under the rules in force each time (the driver).
      if (held.kind === "arc" && body.state === "approved") {
        const rows = stockLootRows(phasesOf(held));
        const v = rows.length ? await o.ruleset?.view() : undefined;
        const of = (id: string) => v?.switches.find((s) => s.id === id)?.value;
        if (rows.length && stockLootRule({ agentGives: of("agentGives") as Switches["agentGives"], caps: of("caps") as Switches["caps"] }) === "refused") {
          const label = v?.rulesets.find((r) => r.id === v.ruleset)?.label ?? "This server's ruleset";
          return json(res, 400, { error: `It was not approved: it places creatures that drop their own loot, and ${stockLootRefusal(label)}. ${rows.map((r, i) => `${i + 1}. ${r}`).join(" ")} Set loot to none on these rows, or change the ruleset on the Rules page.` });
        }
      }
      // A theme's time names an event and arcs that exist (#486): one that named nothing real would never be in force.
      if (held.kind === "theme" && body.state === "approved" && o.verifyTheme) {
        const problems = await o.verifyTheme(held);
        if (problems.length) return json(res, 400, { error: `The theme names something this game does not have, so it was not approved. ${problems.map((p, i) => `${i + 1}. ${p}`).join(" ")}` });
      }
      if (held.kind === "theme" && body.state === "approved") {
        const problems = await themeProblemsIn(store, held, true);
        if (problems.length) return json(res, 400, { error: `It was not approved: ${themeRefusal(held.title, problems)}` });
      }
      // An arc that could not pay even one character all it promises is not approved: it could never run as written.
      // Not while the ruleset's reward caps and budgets are off (#426): then no budget holds an arc.
      // A loot reward counts at its table's worth per roll, read from the game (#392); one that cannot be read is not approved.
      let worth: LootWorth | undefined;
      if (held.kind === "arc" && body.state === "approved" && arcLootNames(phasesOf(held)).length && o.lootWorth) {
        try {
          worth = await o.lootWorth(arcLootNames(phasesOf(held)));
        } catch (e) {
          return json(res, 400, { error: `It was not approved: ${e instanceof Error ? e.message : String(e)}` });
        }
      }
      if (held.kind === "arc" && body.state === "approved" && (await capsOn())) {
        // a loot table whose worth was not read (no game to ask): not approved on a guess (#392)
        let cost: number;
        try {
          cost = arcCost(phasesOf(held), worth);
        } catch (e) {
          if (!(e instanceof UnpricedLoot)) throw e;
          return json(res, 400, { error: `It was not approved: ${e.message}. Approve it when the game answers.` });
        }
        if (cost > budgets().arc) {
          return json(res, 400, { error: `This arc's phases pay ${fmt(cost)} credits' worth to one character who takes part in all of them. That is more than the budget of an arc on this server (${fmt(budgets().arc)}). Lower its rewards, or raise the setting budgetArc.` });
        }
      }
      await store.setContentState(stateOf[1] ?? "", body.state as ContentState, "operator", new Date(now()).toISOString());
      // An arc sent back to draft or archived leaves the roadmap with the lore: it no longer starts by itself.
      if (held.kind === "arc" && body.state !== "approved" && body.state !== "active" && (await store.getArcSchedule(held.id))?.state === "armed") {
        await disarmArc(store, held, `operator (it is ${body.state} now)`, new Date(now()).toISOString());
      }
      return json(res, 200, await store.getContent(stateOf[1] ?? ""));
    }
    // The news: the operator writes a headline, edits one, takes one out, and says whether characters are named.
    if (path.startsWith("/api/news") && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const at = new Date(now()).toISOString();
      try {
        // Would this headline be published? The save's own check, and nothing is written (#433): a form asks before a
        // value the Writer set reaches a field.
        if (path === "/api/news/check") {
          try {
            return json(res, 200, { ok: true, saved: false, problems: [], headline: checkNewsDraft(body) });
          } catch (e) {
            if (e instanceof NewsProblem) return json(res, 200, { ok: false, saved: false, problems: [e.message] });
            throw e;
          }
        }
        if (path === "/api/news") {
          const id = newsId();
          const headline = checkNewsDraft(body);
          await store.addNews({ id, text: headline.text, planet: headline.planet, sourceKind: "operator", sourceId: "", expires: expiresFrom(at, headline.days) }, at);
          o.newsChanged?.();
          return json(res, 200, await store.getNews(id));
        }
        if (path === "/api/news/login" || path === "/api/news/login/arc") {
          const act = path === "/api/news/login" ? o.login?.set : o.login?.arc;
          if (!o.login) return json(res, 404, { error: "this server has no login message to set" });
          if (!act) return json(res, 403, { error: "this server does not let the web application change the game (SWG_MCP_WEB_ACTIONS)" });
          if (path === "/api/news/login/arc") {
            if (typeof body.on !== "boolean") return json(res, 400, { error: "on: true to show the running arc's phase as the login message, false to stop" });
            await o.login.arc?.(body.on);
            return json(res, 200, await o.login.view());
          }
          if (body.clear !== true && (typeof body.text !== "string" || !body.text.trim() || body.text.trim().length > 500)) return json(res, 400, { error: "text: the login message, 1 to 500 characters; or clear: true to take it away" });
          const done = await o.login.set?.(body.clear === true ? undefined : String(body.text).trim());
          if (done?.isError) return json(res, 400, { error: done.text.replace(/^error: /, "") });
          return json(res, 200, await o.login.view());
        }
        if (path === "/api/news/model") {
          if (!o.newsModel) return json(res, 404, { error: "this server has no model to write the news: it needs the Studio service (SWG_MCP_VOICE_URL or SWG_MCP_NEWS_URL)" });
          if (typeof body.on !== "boolean") return json(res, 400, { error: "on: true to have a model write each new headline again for you to publish, false to stop" });
          await setNewsModel(store, body.on, at);
          return json(res, 200, { on: body.on, since: (await newsModelSince(store)) ?? null });
        }
        if (path === "/api/news/past") {
          // How many ended arcs a character that answers by itself remembers, and for how many days after their end (#335).
          let past: Past;
          try {
            past = checkPast(body);
          } catch (e) {
            return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
          }
          await store.kvSet(PAST_KEY, JSON.stringify(past));
          return json(res, 200, { past });
        }
        if (path === "/api/news/names") {
          if (typeof body.names !== "boolean") return json(res, 400, { error: "names: true to name characters in the news, false to describe them" });
          await store.kvSet(NEWS_NAMES_KEY, body.names ? "on" : "off");
          return json(res, 200, { names: body.names });
        }
        const one = /^\/api\/news\/(n-[a-z0-9]{8})(\/remove|\/publish)?$/.exec(path);
        const old = one && NEWS_ID.test(one[1] ?? "") ? await store.getNews(one[1] ?? "") : undefined;
        if (!one || !old) return json(res, 404, { error: "no such headline" });
        if (one[2] === "/publish") await publishWaiting(store, old.id, at);
        else if (one[2]) await store.updateNews(old.id, { state: "removed" }, at);
        else {
          await store.updateNews(
            old.id,
            {
              ...(body.text !== undefined ? { text: checkHeadline(body.text) } : {}),
              ...(body.planet !== undefined ? { planet: checkPlanet(body.planet) } : {}),
              // counted from now: "news for three more days"
              ...(body.days !== undefined ? { expires: expiresFrom(at, checkDays(body.days)) } : {}),
            },
            at,
          );
        }
        o.newsChanged?.();
        return json(res, 200, await store.getNews(old.id));
      } catch (e) {
        if (e instanceof NewsProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    const toolRun = /^\/api\/tools\/([a-z_]{1,60})$/.exec(path);
    if (toolRun && req.method === "POST") {
      const name = toolRun[1] ?? "";
      const known = o.tools?.().find((t) => t.name === name);
      if (!known) return json(res, 404, { error: `no tool ${name}` });
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application run tools (SWG_MCP_WEB_ACTIONS)" });
      if (known.blocked) return json(res, 403, { error: `${name} cannot be run from the web application: ${known.blocked}` });
      const body = await readBody(req, TOOL_BODY_MAX).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the arguments are too long" });
      const args = typeof body.args === "object" && body.args !== null && !Array.isArray(body.args) ? (body.args as Record<string, unknown>) : {};
      const stop = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) stop.abort();
      });
      const done = await o.runTool(name, args, stop.signal);
      return json(res, 200, { text: done.text, isError: done.isError });
    }
    // A person's decision on a call that waits for one. Approving runs the call, with the arguments it was parked with.
    const decide = /^\/api\/approvals\/(\d{1,9})\/(approve|refuse)$/.exec(path);
    if (decide && req.method === "POST") {
      if (!o.approvals) return json(res, 403, { error: "this server does not let the web application decide approvals (SWG_MCP_WEB_ACTIONS)" });
      const id = Number(decide[1]);
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      // A grant by hand that the ruleset held (#323): approving it asks for the password again, so that a second click is
      // not the whole check. It is held to the reward table and the budgets again when it runs.
      if (decide[2] === "approve") {
        const waiting = await (await o.store()).getApproval(id);
        if (waiting?.state === "waiting" && waiting.role === OPERATOR_ROLE && !(await asked(req, res, body.password, `approve a grant by hand (approval ${id})`, OPEN_BY_HAND_REFUSAL))) return true;
      }
      try {
        return json(res, 200, decide[2] === "approve" ? await o.approvals.approve(id) : await o.approvals.refuse(id, typeof body.why === "string" ? body.why : undefined));
      } catch (e) {
        if (e instanceof ApprovalProblem) return json(res, /^no approval/.test(e.message) ? 404 : 409, { error: e.message });
        throw e;
      }
    }
    // A person's part in a support ticket: a note on it, or closing it with how it ended and a summary.
    const ticketDo = /^\/api\/tickets\/(\d{1,9})\/(note|close)$/.exec(path);
    if (ticketDo && req.method === "POST") {
      if (!o.tickets) return json(res, 403, { error: "this server does not let the web application change a ticket (SWG_MCP_WEB_ACTIONS)" });
      const id = Number(ticketDo[1]);
      const body = await readBody(req, CONTENT_BODY_MAX).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the text is too long" });
      try {
        return json(res, 200, ticketDo[2] === "note" ? await o.tickets.note(id, body.text) : await o.tickets.close(id, body.as, body.summary));
      } catch (e) {
        if (e instanceof TicketProblem) return json(res, /^no ticket/.test(e.message) ? 404 : 400, { error: e.message });
        throw e;
      }
    }
    // Feedback (issue #144): a person's comment on a ticket, a story, a call or a Studio reply, with a copy of it.
    // "Should have asked" on a call that ran without asking pauses its mode's autonomy until a person resumes it.
    if (path === "/api/feedback" && req.method === "POST") {
      const body = await readBody(req, CONTENT_BODY_MAX).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the feedback is too long" });
      const at = new Date(now()).toISOString();
      try {
        const f = checkFeedback(body);
        let context = "";
        let mode: string | undefined;
        let name: string | undefined;
        let call: Approval | undefined;
        let ran: { promptVersion?: string; lessons?: string } = {};
        if (f.kind === "ticket") {
          const t = await store.getTicket(Number(f.subject));
          if (!t) return json(res, 404, { error: `no ticket ${f.subject}` });
          context = ticketContext(t, await store.ticketEntries(t.id));
          mode = t.role;
        } else if (f.kind === "story") {
          const s = await store.getStory(f.subject);
          if (!s) return json(res, 404, { error: `no story ${f.subject}` });
          context = storyContext(s, await store.notes(s.id, 50));
        } else if (f.kind === "approval") {
          call = await store.getApproval(Number(f.subject));
          if (!call) return json(res, 404, { error: `no call ${f.subject}` });
          if (call.state === "waiting") return json(res, 400, { error: `call ${call.id} still waits for a person: approve or refuse it, and say what you think of it after` });
          if (f.verdict === "should_have_asked" && call.how !== "autonomy") return json(res, 400, { error: `call ${call.id} did not run without asking: a person decided it` });
          context = approvalContext(call);
          mode = call.role;
          name = call.agentName;
        } else if (f.kind === "turn") {
          const t = await store.getTurn(Number(f.subject));
          if (!t) return json(res, 404, { error: `no turn ${f.subject}` });
          if (t.state === "queued" || t.state === "running") return json(res, 400, { error: `turn ${t.n} has not ended: say what you think of it when it has` });
          context = turnContext(t, await store.calls({ turn: t.n, limit: 60 }));
          mode = t.mode;
          name = t.name;
          ran = { ...(t.prompt ? { promptVersion: t.prompt } : {}), ...(t.lessons?.length ? { lessons: t.lessons.join(", ") } : {}) };
        } else {
          context = studioContext(body.asked, body.answered);
          if (!context) return json(res, 400, { error: "asked and answered: the message and the Writer's reply it is about" });
          mode = "author";
        }
        const saved = await store.saveFeedback({ kind: f.kind, subject: f.subject, verdict: f.verdict, text: f.text, context, by: "operator", ...(mode ? { mode } : {}), ...(name ? { name } : {}), ...ran }, at);
        let paused: string | undefined;
        if (f.verdict === "should_have_asked" && call) {
          await store.setSetting(pausedKey(call.role), pauseValue(pauseWhy(saved, call)), "operator", at);
          paused = call.role;
        }
        return json(res, 200, { feedback: saved, ...(paused ? { paused } : {}) });
      } catch (e) {
        if (e instanceof FeedbackProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    const feedbackDo = /^\/api\/feedback\/(\d{1,9})\/(dismiss|reopen|delete)$/.exec(path);
    if (feedbackDo && req.method === "POST") {
      const n = Number(feedbackDo[1]);
      const f = await store.getFeedback(n);
      if (!f) return json(res, 404, { error: `no feedback ${n}` });
      if (feedbackDo[2] === "delete") return json(res, 200, { deleted: await store.deleteFeedback(n) });
      if (feedbackDo[2] === "dismiss") await store.setFeedbackState(n, "dismissed", new Date(now()).toISOString());
      else if (f.state === "dismissed") await store.setFeedbackState(n, "open", new Date(now()).toISOString());
      return json(res, 200, { feedback: await store.getFeedback(n) });
    }
    // Lessons, the server's memory (issue #144): a person writes one, retires it, restores it. The limits are here, not in a prompt.
    if (path === "/api/lessons" && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its memory (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      try {
        const known = (await store.characters()).map((c) => c.player);
        const l = checkLesson(body.text, body.scope, known);
        // One name's lesson is for a name answered here, and one for a tool is for a tool its mode holds.
        const one = nameScope(l.scope);
        if (one) {
          const name = (await answeredNames(store)).find((n) => nameSlot(n.name) === `name:${one.name}`);
          if (!name) return json(res, 400, { error: `scope: no name ${one.name} is answered here. A name's lessons are for a name of the Agents page` });
          const tools = runsAs(name)?.tools ?? [];
          if (one.tool && !tools.includes(one.tool)) return json(res, 400, { error: `scope: ${name.name} answers in the ${name.mode} mode, which has no tool ${one.tool}${tools.length ? ` (its tools: ${tools.join(", ")})` : ""}` });
        }
        const full = roomFor(l.scope, await store.listLessons({ states: ["active"] }));
        if (full) return json(res, 400, { error: full });
        return json(res, 200, await store.addLesson({ ...l, source: "person", feedback: [], by: "operator" }, new Date(now()).toISOString()));
      } catch (e) {
        if (e instanceof LessonProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    // Notes about a player (issue #217): a person adds one, changes one, deletes one. The agent's own are kept by the tool notes.
    if (path === "/api/notes" && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its memory (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      try {
        const player = noteCharacter(body.player);
        const name = noteName(body.name);
        if (!(await answeredNames(store)).some((n) => n.name.toLowerCase() === name)) return json(res, 400, { error: `name: no name ${name} is answered here. Notes are for a name of the Agents page` });
        const text = noteText(body.text);
        const full = noteRoom((await store.playerNotes({ player, name })).length, player, name);
        if (full) return json(res, 400, { error: full });
        return json(res, 200, await store.addPlayerNote({ player, name, text, source: "person", by: "operator" }, new Date(now()).toISOString()));
      } catch (e) {
        if (e instanceof NoteProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    // A player's kept conversations (issue #217): a person forgets one, a character's, or a name's. The next turn starts without them.
    if (path === "/api/sessions/forget" && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its memory (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().toLowerCase() : undefined);
      const session = str(body.session);
      const player = str(body.player);
      const name = str(body.name);
      if (session !== undefined && !sessionParts(session)) return json(res, 400, { error: "session: give the conversation id from the list" });
      if (session === undefined && player === undefined && name === undefined) return json(res, 400, { error: "say whose conversations to forget: session, player or name" });
      return json(res, 200, { forgotten: await store.forgetSessions({ ...(session ? { session } : {}), ...(player ? { player } : {}), ...(name ? { name } : {}) }) });
    }
    const noteDo = /^\/api\/notes\/(\d{1,9})(\/delete)?$/.exec(path);
    if (noteDo && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its memory (SWG_MCP_WEB_ACTIONS)" });
      const n = Number(noteDo[1]);
      if (!(await store.getPlayerNote(n))) return json(res, 404, { error: `no note ${n}` });
      if (noteDo[2]) return json(res, 200, { deleted: await store.deletePlayerNote(n) });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      try {
        return json(res, 200, await store.editPlayerNote(n, noteText(body.text), "operator", "person", new Date(now()).toISOString()));
      } catch (e) {
        if (e instanceof NoteProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    // The review job (#144, slice 7): a person asks for a run, switches the weekly one, and decides each draft.
    if (path === "/api/reviews" && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application start a review (SWG_MCP_WEB_ACTIONS)" });
      if (!o.reviews) return json(res, 404, { error: "this server has no review job" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const scope: ReviewScope = {
        ...(typeof body.name === "string" && body.name.trim() ? { name: body.name.trim().slice(0, 40) } : {}),
        ...(typeof body.mode === "string" && body.mode.trim() ? { mode: body.mode.trim().slice(0, 40) } : {}),
      };
      try {
        return json(res, 200, await o.reviews.start(scope, "operator"));
      } catch (e) {
        if (e instanceof ReviewProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    if (path === "/api/reviews/weekly" && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its settings (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (typeof body.on !== "boolean") return json(res, 400, { error: "on: true or false" });
      await store.setSetting(REVIEW_WEEKLY_KEY, body.on ? "on" : undefined, "operator", new Date(now()).toISOString());
      return json(res, 200, { weekly: body.on });
    }
    const proposalDo = /^\/api\/proposals\/(\d{1,9})\/(approve|dismiss|filed)$/.exec(path);
    if (proposalDo && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application decide a proposal (SWG_MCP_WEB_ACTIONS)" });
      const p = await store.getProposal(Number(proposalDo[1]));
      if (!p) return json(res, 404, { error: `no proposal ${proposalDo[1]}` });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const at = new Date(now()).toISOString();
      const known = (await store.characters()).map((c) => c.player);
      try {
        if (proposalDo[2] === "filed") {
          // The issue a person filed from an approved draft, pasted back so the draft says where it went.
          if (p.kind !== "issue" || p.state !== "approved") return json(res, 400, { error: "only an approved issue draft is filed" });
          const url = typeof body.url === "string" ? body.url.trim() : "";
          if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/issues\/\d{1,9}$/.test(url)) return json(res, 400, { error: "url: the issue's address on GitHub, such as https://github.com/owner/repository/issues/12" });
          await store.setProposalResult(p.n, url);
          return json(res, 200, await store.getProposal(p.n));
        }
        if (p.state !== "draft") return json(res, 409, { error: `proposal ${p.n} is ${p.state}, not a draft: it cannot be decided again` });
        if (proposalDo[2] === "dismiss") {
          const why = typeof body.why === "string" ? body.why.trim().slice(0, 500) : "";
          if (!why) return json(res, 400, { error: "why: say why it is dismissed, so the next review does not draft it again" });
          await store.decideProposal(p.n, "dismissed", "operator", at, { why });
          return json(res, 200, await store.getProposal(p.n));
        }
        let result: string;
        if (p.kind === "lesson") {
          const l = checkLesson(p.text, p.scope, known);
          const full = roomFor(l.scope, await store.listLessons({ states: ["active"] }));
          if (full) return json(res, 400, { error: full });
          const lesson = await store.addLesson({ text: l.text, scope: l.scope, source: "proposal", proposal: p.n, feedback: p.feedback, by: "operator" }, at);
          result = `lesson ${lesson.n}`;
        } else if (p.kind === "prompt") {
          // Written from the version that was live: once another is live it is stale, and a person sees the newer one first.
          const live = liveOf(await store.settings(), p.scope);
          if ((live?.version ?? 0) !== (p.base ?? 0)) {
            await store.decideProposal(p.n, "stale", "operator", at, { why: `it was written from ${p.base ? `version ${p.base}` : "the built-in one"}, and ${live ? `version ${live.version}` : "the built-in one"} is live now` });
            return json(res, 409, { error: `proposal ${p.n} was written from ${p.base ? `version ${p.base}` : "the built-in prompt"}, and another is live now: it is stale` });
          }
          const from = p.base ? await store.getPromptVersion(p.scope, p.base) : undefined;
          // a name's built-in text is its mode's prompt, which this service has; a job's is the Studio's, which the page sends
          const named = p.scope.startsWith("name:") ? (await answeredNames(store)).find((n) => nameSlot(n.name) === p.scope) : undefined;
          const own = named ? runsAs(named)?.prompt : undefined;
          const version = await store.addPromptVersion({ slot: p.scope, text: checkPromptText(p.text), baseHash: from?.baseHash ?? (own !== undefined ? promptHash(own) : checkBase(body.base)), by: "operator", why: `proposal ${p.n}: ${p.why}`.slice(0, 300), proposal: p.n }, at);
          result = `version ${version.version} of ${p.scope}`;
        } else {
          result = "approved: file it from your browser";
        }
        await store.decideProposal(p.n, "approved", "operator", at, { result });
        for (const n of p.feedback) await store.setFeedbackState(n, "used", at).catch(() => undefined);
        const done = (await store.getProposal(p.n)) as NonNullable<Awaited<ReturnType<typeof store.getProposal>>>;
        if (done.kind !== "issue") return json(res, 200, done);
        const title = stripNames(done.title ?? "", known);
        const text = stripNames(done.text, known);
        return json(res, 200, { ...done, title, text, open: newIssueUrl(title, text) });
      } catch (e) {
        if (e instanceof LessonProblem || e instanceof PromptProblem || e instanceof ProposalProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    const lessonDo = /^\/api\/lessons\/(\d{1,9})\/(retire|restore)$/.exec(path);
    if (lessonDo && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its memory (SWG_MCP_WEB_ACTIONS)" });
      const l = await store.getLesson(Number(lessonDo[1]));
      if (!l) return json(res, 404, { error: `no lesson ${lessonDo[1]}` });
      if (lessonDo[2] === "restore" && l.state === "retired") {
        const full = roomFor(l.scope, await store.listLessons({ states: ["active"] }));
        if (full) return json(res, 400, { error: full });
      }
      await store.setLessonState(l.n, lessonDo[2] === "retire" ? "retired" : "active", "operator", new Date(now()).toISOString());
      return json(res, 200, await store.getLesson(l.n));
    }
    // A name's scenarios on a version of its prompt (issue #144, slice 9): what a run costs and how each stands; a
    // person starts one. The version runs with the name's lessons, as its turns would; nothing is made live by it.
    const scenariosOf = /^\/api\/prompts\/name\/([a-z][a-z0-9'-]{1,39})\/scenarios$/.exec(path);
    if (scenariosOf) {
      const ps = o.promptScenarios;
      if (!ps) return json(res, 404, { error: "this server runs no scenarios" });
      const name = (await answeredNames(store)).find((n) => nameSlot(n.name) === `name:${scenariosOf[1]}`);
      if (!name) return json(res, 404, { error: `no name ${scenariosOf[1]} is answered here` });
      const slot = nameSlot(name.name);
      const versions = (await store.promptVersions(slot)).map((v) => v.version);
      if (req.method === "POST") {
        if (!o.runTool) return json(res, 403, { error: "this server does not let the web application run its scenarios (SWG_MCP_WEB_ACTIONS)" });
        const body = await readBody(req, 1000).catch(() => undefined);
        const v = typeof body?.version === "number" ? await store.getPromptVersion(slot, body.version) : undefined;
        if (!v) return json(res, 400, { error: `version: one of the versions of ${slot}` });
        const lessons = (await lessonsForName(store, name.name, [])).general.map((l) => l.text);
        try {
          await ps.start({ slot, version: v.version, name: name.name, mode: name.mode, prompt: { text: v.text, lessons }, by: "operator" });
        } catch (e) {
          return json(res, 409, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      return json(res, 200, { slot, name: name.name, mode: name.mode, estimate: await ps.estimate(name.mode), runs: await ps.runs(slot, versions) });
    }
    // Prompts on a page (issue #144): a new version of a slot's text, and which version is live. A person's, as approvals are.
    const promptOf =/^\/api\/prompts\/(job|name)\/([a-z][a-z0-9'-]{0,39})(\/live)?$/.exec(path);
    if (promptOf && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its prompts (SWG_MCP_WEB_ACTIONS)" });
      const slot = `${promptOf[1]}:${promptOf[2]}`;
      // A name's prompt is for a name this server answers here: the runner reads it for that name's turns.
      if (promptOf[1] === "name") {
        if (!(await answeredNames(store)).some((n) => nameSlot(n.name) === slot)) return json(res, 404, { error: `no name ${promptOf[2]} is answered here: a name's prompt is for a name of the Agents page` });
      } else if (!isSlot(slot)) return json(res, 404, { error: `no prompt ${slot}: the prompts are ${PROMPT_SLOTS.join(", ")}` });
      const body = await readBody(req, CONTENT_BODY_MAX).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the prompt is too long" });
      const at = new Date(now()).toISOString();
      try {
        if (promptOf[3]) {
          // null: back to the built-in one. Nothing is deleted.
          if (body.version === null) {
            await store.setSetting(liveKey(slot), undefined, "operator", at);
          } else {
            if (!(await asked(req, res, body.password, "make a prompt version live", OPEN_PROMPT_REFUSAL))) return true;
            const n = body.version;
            if (typeof n !== "number" || !Number.isInteger(n) || !(await store.getPromptVersion(slot, n))) return json(res, 400, { error: `version: one of the versions of ${slot}, or null for the built-in one` });
            await store.setSetting(liveKey(slot), String(n), "operator", at);
          }
        } else {
          await store.addPromptVersion({ slot, text: checkPromptText(body.text), baseHash: checkBase(body.base), by: "operator", ...(checkWhy(body.why) ? { why: checkWhy(body.why) } : {}) }, at);
        }
        return json(res, 200, await promptsView(store, slot));
      } catch (e) {
        if (e instanceof PromptProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    // The schedule's settings: whether arcs start and end by their schedules, and how many it runs at once. A person's, on the Settings page.
    if (path === "/api/schedule" && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change its settings (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const at = new Date(now()).toISOString();
      if (body.on === undefined && body.atOnce === undefined && body.themesAtOnce === undefined && body.bar === undefined) return json(res, 400, { error: "on: true or false; atOnce: how many arcs the schedule runs at once; themesAtOnce: how many themes are in force on one planet at once; bar: true or false" });
      // the countdown bar of a phase's last hour (#396): off unless a person switches it on
      if (body.bar !== undefined && typeof body.bar !== "boolean") return json(res, 400, { error: "bar: true to show the game's countdown bar in a phase's last hour to the characters of its ledger who are online, false to stop" });
      // how many themes are in force on one planet at once (#486): over it, the ones that began first stay
      const themes = body.themesAtOnce;
      if (themes !== undefined && (typeof themes !== "number" || !Number.isInteger(themes) || themes < 1 || themes > THEMES_AT_ONCE_MAX)) return json(res, 400, { error: `themesAtOnce: a whole number from 1 to ${THEMES_AT_ONCE_MAX}` });
      if (body.on !== undefined && typeof body.on !== "boolean") return json(res, 400, { error: "on: true for arcs to start and end by their schedules, false to stop that" });
      const many = body.atOnce;
      if (many !== undefined && (typeof many !== "number" || !Number.isInteger(many) || many < 1 || many > ARCS_AT_ONCE_MAX)) return json(res, 400, { error: `atOnce: a whole number from 1 to ${ARCS_AT_ONCE_MAX}` });
      if (typeof body.on === "boolean") await store.setSetting(SCHEDULE_ON_KEY, body.on ? "on" : "off", "operator", at);
      if (typeof many === "number") await store.setSetting(ARCS_AT_ONCE_KEY, String(many), "operator", at);
      if (typeof themes === "number") await store.setSetting(THEMES_AT_ONCE_KEY, String(themes), "operator", at);
      if (typeof body.bar === "boolean") await store.setSetting(PHASE_BAR_KEY, body.bar ? "on" : "off", "operator", at);
      return json(res, 200, await scheduleView(store));
    }
    const closeOf = /^\/api\/events\/([a-z0-9-]{1,80})\/close$/.exec(path);
    // The owner's audit report (#333): read only, and asked for with the password every time, whatever the session.
    if (path === "/api/audit" && req.method === "POST") {
      if (!o.audit) return json(res, 404, { error: "this server has no audit report" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (!(await asked(req, res, body.password, "see the audit report", OPEN_AUDIT_REFUSAL))) return true;
      const days = body.days === undefined || body.days === null || body.days === "" ? undefined : Number(body.days);
      try {
        return json(res, 200, await o.audit(days));
      } catch (e) {
        return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (closeOf && req.method === "POST") {
      if (!o.attendance?.close) return json(res, 403, { error: "this server does not let the web application close an event (SWG_MCP_WEB_ACTIONS)" });
      const event = await store.getContent(closeOf[1] ?? "");
      if (!event || event.kind !== "event") return json(res, 404, { error: "no such event" });
      return json(res, 200, { text: await o.attendance.close(event.id) });
    }
    // A person corrects the outcome an arc ended with, until an arc that follows it has started.
    const outcomeOf = /^\/api\/arcs\/([a-z0-9-]{1,80})\/outcome$/.exec(path);
    if (outcomeOf && req.method === "POST") {
      if (!o.runTool) return json(res, 403, { error: "this server does not let the web application change an arc (SWG_MCP_WEB_ACTIONS)" });
      const arc = await store.getContent(outcomeOf[1] ?? "");
      if (!arc || arc.kind !== "arc") return json(res, 404, { error: "no such arc" });
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      if (typeof body.outcome !== "string") return json(res, 400, { error: "outcome: the id of one of the arc's outcomes" });
      try {
        return json(res, 200, await correctOutcome(store, arc, body.outcome, "operator", new Date(now()).toISOString()));
      } catch (e) {
        if (e instanceof OutcomeProblem) return json(res, 400, { error: e.message });
        throw e;
      }
    }
    // The server's ruleset (#322): a change that loosens it asks for the password again; an open deployment sets it in the configuration.
    if (path === "/api/ruleset" && req.method === "POST") {
      if (!o.ruleset) return json(res, 404, { error: "this server has no ruleset" });
      if (!o.ruleset.save) return json(res, 403, { error: "this server does not let the web application change its ruleset (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the change is too long" });
      const change: RulesetChange = { ...(body.ruleset !== undefined ? { ruleset: body.ruleset } : {}), ...(body.switches !== undefined ? { switches: body.switches } : {}) };
      try {
        const plan = await o.ruleset.plan(change);
        // Leaving Custom gives every agent its whole list again: with a tool switched off, that loosens the server as
        // switching it back on would (#427). Going back to the configuration is never asked, as below.
        const back = plan.ruleset !== "custom" && !plan.cleared ? ((await o.agentTools?.heldOff()) ?? []) : [];
        const loosens = [...plan.loosens.map((id) => SWITCHES.find((s) => s.id === id)?.title ?? id), ...(back.length ? [`the tools switched off for ${back.map((a) => a.title).join(" and ")}, back on`] : [])];
        // the first choice on a fresh store loosens nothing that was set: it asks for no password again (#329)
        const first = firstChoiceFree({ ...(await setupState()), rulesetFrom: (await o.ruleset.view()).from, password: password !== undefined });
        if (!plan.cleared && loosens.length && !first && !(await asked(req, res, body.password, `loosen this server's ruleset (${loosens.join("; ")})`, openRulesetRefusal(loosens)))) return true;
        const saved = await o.ruleset.save(change);
        return json(res, 200, { actions: true, open: access === "open", access, ...saved.view, line: saved.line });
      } catch (e) {
        if (e instanceof RulesetProblem) return json(res, e.status, { error: e.message });
        throw e;
      }
    }
    // One agent's tools (#427): switching one off asks nothing; switching one back on asks for the password again.
    const toolsOf = /^\/api\/agent-tools\/([a-z]{1,20})$/.exec(path);
    if (toolsOf && req.method === "POST") {
      if (!o.agentTools) return json(res, 404, { error: "this server does not keep a choice of its agents' tools" });
      if (!o.agentTools.save) return json(res, 403, { error: "this server does not let the web application change an agent's tools (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the change is too long" });
      const named = toolsOf[1] ?? "";
      const change: ToolsChange = { ...(body.on !== undefined ? { on: body.on } : {}), ...(body.off !== undefined ? { off: body.off } : {}) };
      try {
        const plan = await o.agentTools.plan(named, change);
        if (plan.switchedOn.length && !(await asked(req, res, body.password, `switch ${plan.switchedOn.join(", ")} back on for ${agentNamed(named)}`, openToolsRefusal(named, plan.switchedOn)))) return true;
        const saved = await o.agentTools.save(named, change);
        return json(res, 200, { actions: true, open: access === "open", access, ...saved.view, line: saved.line });
      } catch (e) {
        if (e instanceof AgentToolsProblem) return json(res, e.status, { error: e.message });
        throw e;
      }
    }
    // A person's choice for one mode: its approval policy, and for QA the test characters.
    const mode = /^\/api\/modes\/([a-z]{1,20})$/.exec(path);
    if (mode && req.method === "POST") {
      if (!o.modes) return json(res, 404, { error: "this server has no modes" });
      if (!o.modes.save) return json(res, 403, { error: "this server does not let the web application change a mode (SWG_MCP_WEB_ACTIONS)" });
      const body = await readBody(req).catch(() => undefined);
      if (!body) return json(res, 400, { error: "the list is too long" });
      const named = mode[1] ?? "";
      if (o.modes.loosens?.(named, body.policy) && !(await asked(req, res, body.password, `let the ${named} mode act with nobody asked`, openPolicyRefusal(named)))) return true;
      // The test list: a test character is exempt from the ruleset, so under a ruleset that holds the list (#323) adding one
      // asks for the password again. Every change of the list is recorded in the activity log, for the audit report (#333).
      const listed = await o.modes.testChange?.(body.testCharacters).catch(() => undefined);
      if (listed?.held && listed.added.length && !(await asked(req, res, body.password, `put ${listed.added.join(", ")} on the test list`, openTestListRefusal(listed.added)))) return true;
      try {
        await o.modes.save(mode[1] ?? "", { policy: body.policy, testCharacters: body.testCharacters, paused: body.paused, why: body.why });
        if (listed && (listed.added.length || listed.removed.length)) {
          const line = [listed.added.length ? `added ${listed.added.join(", ")}` : "", listed.removed.length ? `removed ${listed.removed.join(", ")}` : ""].filter(Boolean).join("; ");
          await (await o.store()).recordCall({ ts: new Date(now()).toISOString(), role: OPERATOR_ROLE, client: "web", tool: "test_list", args: JSON.stringify({ added: listed.added, removed: listed.removed }), result: `the test list: ${line}${listed.held ? " (held by the ruleset)" : ""}`, isError: false, ms: 0 });
        }
        return json(res, 200, { actions: true, modes: await o.modes.list() });
      } catch (e) {
        if (e instanceof ModeProblem) return json(res, e.status, { error: e.message });
        throw e;
      }
    }
    // An agent: switched on or off, a connection key made (shown once) or taken away, or one made by hand withdrawn.
    const agentAction = /^\/api\/agents\/([a-z0-9-]{1,20})\/(on|off|connect|disconnect|withdraw)$/.exec(path);
    if ((path === "/api/agents" || agentAction) && req.method === "POST") {
      if (!o.agents) return json(res, 404, { error: "this server keeps no agents" });
      const a = o.agents;
      if (!agentAction) return json(res, 404, { error: "this server's agents are its own, one for each mode: nothing is added. A coding agent connects with a Tester or a Developer key, on Connect a coding agent" });
      if (!a.setOn || !a.connect || !a.disconnect || !a.withdraw) return json(res, 403, { error: "this server does not let the web application change its agents (SWG_MCP_WEB_ACTIONS)" });
      const id = agentAction[1] ?? "";
      if (!AGENT_ID.test(id)) return json(res, 404, { error: "no such agent" });
      try {
        switch (agentAction[2]) {
          case "on":
            return json(res, 200, { agent: await a.setOn(id, true) });
          case "off":
            return json(res, 200, { agent: await a.setOn(id, false) });
          case "connect": {
            // A key as good as a shell on the host is made only with the password asked again (#277).
            const agent = (await a.list()).find((x) => x.id === id);
            const variable = agent ? a.asksAgain?.(agent.role) : undefined;
            if (agent && variable) {
              const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
              if (!(await asked(req, res, body.password, `make a key for ${agent.name}`, openKeyRefusal(agent.name, variable)))) return true;
            }
            // The one answer that holds a key. It is not kept: the page shows it once.
            return json(res, 200, await a.connect(id));
          }
          case "disconnect":
            return json(res, 200, { agent: await a.disconnect(id) });
          default:
            return json(res, 200, { agent: await a.withdraw(id) });
        }
      } catch (e) {
        if (e instanceof AgentProblem) return json(res, e.status, { error: e.message });
        throw e;
      }
    }
    // The switch "Characters that offer stories" (#500): a setting of this server, kept in the store, off until a person turns it on.
    if (path === "/api/offers") {
      if (req.method === "POST") {
        const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
        if (typeof body.on !== "boolean") return json(res, 400, { error: "on: true to let the characters of an arc's phases offer its stories, false to stop" });
        await store.kvSet(OFFERS_SWITCH_KEY, body.on ? "on" : "off");
        return json(res, 200, { on: body.on });
      }
      return json(res, 200, { on: (await store.kvGet(OFFERS_SWITCH_KEY)) === "on" });
    }
    // A zone's switch "do not use": a setting of this server, kept in the store.
    if (path === "/api/zones/use" && req.method === "POST") {
      const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
      const zone = typeof body.zone === "string" ? body.zone.trim().toLowerCase() : "";
      if (!ZONE_NAME.test(zone) || typeof body.use !== "boolean") return json(res, 400, { error: "zone: a zone's name as the game has it, and use: true to use it, false for \"do not use\"" });
      const off = new Set(parseOff(await store.kvGet(ZONES_OFF_KEY)));
      if (body.use) off.delete(zone);
      else off.add(zone);
      await store.kvSet(ZONES_OFF_KEY, JSON.stringify([...off].sort()));
      o.zonesChanged?.();
      return json(res, 200, { zone, use: body.use });
    }
    // A name players can tell: added or changed with a form, or removed.
    const nameGone = /^\/api\/names\/([A-Za-z][A-Za-z0-9'-]{1,39})\/remove$/.exec(path);
    if ((path === "/api/names" || nameGone) && req.method === "POST") {
      if (!o.names) return json(res, 404, { error: "this server keeps no names: its service does not read the game's tells" });
      if (!o.names.actions) return json(res, 403, { error: "this server does not let the web application change the names (SWG_MCP_WEB_ACTIONS)" });
      if (nameGone) {
        if (!(await store.removeTellName(nameGone[1] ?? ""))) return json(res, 404, { error: "no such name" });
        return json(res, 200, { names: await store.tellNames() });
      }
      try {
        const body = await readBody(req).catch(() => ({}) as Record<string, unknown>);
        const rules = await nameRulesOf();
        const listed = o.names.modes.filter((m) => !m.folded);
        const name = checkName(body, { ...rules, modes: listed.map((m) => m.name), ownerOnly: listed.filter((m) => m.everyTool).map((m) => m.name), inside: listed.filter((m) => m.inside).map((m) => m.name), staffOnly: listed.filter((m) => m.forStaff).map((m) => m.name), eventKinds: (o.names.eventKinds ?? []).map((k) => k.kind), words: o.names.words ?? {} });
        const held = await store.tellNames();
        if (!findName(held, name.name) && held.length >= NAMES_MAX) throw new NameProblem(`This server keeps at most ${NAMES_MAX} names. Remove one first.`, 409);
        await store.saveTellName(name, "operator", new Date(now()).toISOString());
        return json(res, 200, { names: await store.tellNames() });
      } catch (e) {
        if (e instanceof NameProblem) return json(res, e.status, { error: e.message });
        throw e;
      }
    }
    // Stop a turn of the runner: its token dies at once, and the player is told.
    const stopTurn = /^\/api\/turns\/(\d{1,12})\/stop$/.exec(path);
    if (stopTurn && req.method === "POST") {
      if (!o.turns) return json(res, 404, { error: "this server keeps no turns" });
      if (!o.turns.stop) return json(res, 403, { error: "this server does not let the web application stop a turn (SWG_MCP_WEB_ACTIONS)" });
      const t = await o.turns.stop(Number(stopTurn[1]));
      return t ? json(res, 200, { turn: t }) : json(res, 404, { error: "no such turn" });
    }
    if (req.method !== "GET") return json(res, 405, { error: "read only" });

    if (path === "/api/turns") {
      // a server whose driver runs no turns: the same answer as a store with none, in the shape that was asked for
      if (!o.turns) return json(res, 200, q.get("choices") === "1" ? { kind: [] } : q.has("offset") ? { actions: false, rows: [], offset: 0, matched: 0, total: 0 } : { actions: false, turns: [] });
      const state = q.get("state");
      const scope: TurnFilter = {
        name: text(q, "name", CHAT_NAME),
        state: (TURN_STATES as readonly string[]).includes(state ?? "") ? (state as TurnState) : undefined,
        // the turns whose answer said it would act and made no call (#383): a state of their own on the page's filter
        ...(state === UNKEPT_FILTER ? { why: UNKEPT_WHY } : {}),
        player: text(q, "player", NAME)?.toLowerCase(),
      };
      if (q.get("choices") === "1") return json(res, 200, await store.turnChoices(scope));
      const page = paging(q, TURN_SORTS, { kind: TURN_KINDS }, { name: CHAT_NAME, state: [...TURN_STATES, UNKEPT_FILTER], player: NAME });
      if (page && "error" in page) return json(res, 400, page);
      const found = page ? await store.turnsPage(scope, { ...(page.narrow.kind ? { kind: page.narrow.kind } : {}) }, page.ask) : undefined;
      const turns = found ? found.rows : await store.turns({ ...scope, limit: limit(q, 100, 500) });
      // A turn that steered a rehearsal of a draft (#334) is marked as one, from the service's own record of its calls:
      // of a page, the calls of its own turns, however old they are.
      const steered = new Set(
        (await store.calls({ tool: "story", ...(found ? { turns: turns.map((t) => t.n) } : {}), limit: 500 }))
          .filter((c) => c.turn !== undefined && /"action":"rehearsal"/.test(c.args))
          .map((c) => c.turn),
      );
      const marked = turns.map((t) => (steered.has(t.n) ? { ...t, rehearsal: true } : t));
      return json(res, 200, found ? { actions: o.turns.stop !== undefined, rows: marked, offset: found.offset, matched: found.matched, total: found.total } : { actions: o.turns.stop !== undefined, turns: marked });
    }
    const oneTurn = /^\/api\/turns\/(\d{1,12})$/.exec(path);
    if (oneTurn) {
      const t = o.turns ? await store.getTurn(Number(oneTurn[1])) : undefined;
      if (!t) return json(res, 404, { error: "no such turn" });
      // The calls are the service's own record of the turn, not what the runner said it did. What it was given for
      // itself (#436) is read here only, one turn at a time: it can be thousands of characters.
      const given = await store.turnGiven(t.n);
      return json(res, 200, { actions: o.turns?.stop !== undefined, turn: t, calls: await store.calls({ turn: t.n, limit: 200 }), ...(given !== undefined ? { given } : {}) });
    }

    if (path === "/api/names") {
      if (!o.names) return json(res, 200, { actions: false, intake: "off", chatName: "", chatNames: [], modes: [], names: [] });
      const saved = await store.tellNames();
      // which names the game hands over (#510): the service cannot read the game's chat configuration, only see a tell come
      const heard: Record<string, string> = {};
      for (const n of saved) {
        const last = (await store.tells({ name: n.name, limit: 1 }))[0];
        if (last) heard[n.name.toLowerCase()] = last.ts;
      }
      return json(res, 200, { actions: o.names.actions, intake: o.names.intake, chatName: o.names.chatName, chatNames: o.names.chatNames ?? [o.names.chatName], heard, modes: o.names.modes.filter((m) => !m.folded), words: o.names.words ?? {}, ...(await nameRulesOf().then((r) => (Object.keys(r).length ? { rules: r } : {}))), ...(o.names.eventKinds?.length ? { eventKinds: o.names.eventKinds } : {}), names: saved });
    }
    if (path === "/api/tells") {
      const decision = q.get("decision");
      const scope: TellFilter = {
        name: text(q, "name", CHAT_NAME),
        decision: (TELL_DECISIONS as readonly string[]).includes(decision ?? "") ? (decision as TellDecision) : undefined,
        from: text(q, "from", NAME)?.toLowerCase(),
      };
      const page = paging(q, TELL_SORTS, {}, { name: CHAT_NAME, decision: TELL_DECISIONS, from: NAME });
      if (page && "error" in page) return json(res, 400, page);
      return json(res, 200, page ? await store.tellsPage(scope, page.ask) : await store.tells({ ...scope, limit: limit(q, 200, 1000) }));
    }

    if (path === "/api/agents") {
      const waiting = await store.approvals({ states: ["waiting"], limit: 500 });
      const agents = ((await o.agents?.list()) ?? []).map((a) => {
        // A key that asks for the password again; on a deployment with none, why it is never made here.
        const variable = o.agents?.asksAgain?.(a.role);
        return { ...a, waiting: waiting.filter((w) => w.agent === a.id).length, ...(variable ? { asksAgain: true, ...(access === "open" ? { refused: openKeyRefusal(a.name, variable) } : {}) } : {}) };
      });
      return json(res, 200, { actions: o.agents?.setOn !== undefined, password: password !== undefined, access, agents, fixed: o.agents?.fixed?.() ?? [] });
    }

    if (path === "/api/ruleset") return o.ruleset ? json(res, 200, { actions: o.ruleset.save !== undefined, open: access === "open", access, ...(await o.ruleset.view()) }) : json(res, 404, { error: "this server has no ruleset" });
    if (path === "/api/agent-tools") return o.agentTools ? json(res, 200, { actions: o.agentTools.save !== undefined, open: access === "open", access, ...(await o.agentTools.view()) }) : json(res, 404, { error: "this server does not keep a choice of its agents' tools" });
    if (path === "/api/modes") return json(res, 200, { actions: o.modes?.save !== undefined, modes: (await o.modes?.list()) ?? [] });

    if (path === "/api/approvals") {
      // What waits for a person (state=waiting), what a person decided (state=decided), what ran
      // without asking by a mode's autonomy (state=unasked), one state, or all.
      await store.expireApprovals(new Date(now()).toISOString());
      const state = q.get("state");
      const states = state === "decided" ? APPROVAL_STATES.filter((s) => s !== "waiting") : state && (APPROVAL_STATES as readonly string[]).includes(state) ? [state as ApprovalState] : undefined;
      const unasked = state === "unasked" ? true : state === "decided" ? false : undefined;
      const scope = { states, ...(unasked !== undefined ? { unasked } : {}) };
      // A ticket's plan is shown with its ticket: what the player said, what was verified, each call.
      const withPlans = (rows: Approval[]) => Promise.all(rows.map(async (a) => (a.ticket === undefined ? a : { ...a, plan: await planView(store, a) })));
      // What was decided and what ran without asking grow with the game's traffic: the service pages them (#465, as #455).
      if (q.get("choices") === "1") return json(res, 200, await store.approvalChoices(scope));
      const page = paging(q, APPROVAL_SORTS, { who: WHO, tool: /^[a-z_]{1,60}$/, ended: APPROVAL_STATES }, { state: ["waiting", "decided", "unasked", ...APPROVAL_STATES] });
      if (page && "error" in page) return json(res, 400, page);
      if (page) {
        const found = await store.approvalsPage(scope, { ...(page.narrow.who ? { who: page.narrow.who } : {}), ...(page.narrow.tool ? { tool: page.narrow.tool } : {}), ...(page.narrow.ended ? { ended: page.narrow.ended as ApprovalState } : {}) }, page.ask);
        return json(res, 200, { actions: o.approvals !== undefined, ...found, rows: await withPlans(found.rows) });
      }
      const rows = await store.approvals({ ...scope, limit: limit(q, 100, 500) });
      // With them, what waits for a person on this server and what does not: the page lists it before any call was made (#428).
      return json(res, 200, { actions: o.approvals !== undefined, approvals: await withPlans(rows), ...(o.waits?.(await capsOn()) ?? { waits: [], runs: [] }) });
    }

    if (path === "/api/tickets") {
      // Open tickets (state=open, the default), closed ones, one state, or all; newest first.
      const state = q.get("state") ?? "open";
      const filter = state === "all" ? {} : state === "open" || state === "closed" ? { open: state === "open" } : (TICKET_STATES as readonly string[]).includes(state) ? { states: [state as TicketState] } : undefined;
      if (!filter) return json(res, 400, { error: `state: open, closed, all, or one of ${TICKET_STATES.join(", ")}` });
      return json(res, 200, { actions: o.tickets !== undefined, tickets: await store.tickets({ ...filter, player: text(q, "player", NAME)?.toLowerCase(), limit: limit(q, 200, 500) }) });
    }
    if (path.startsWith("/api/tickets/")) {
      const id = Number(path.slice("/api/tickets/".length));
      const ticket = Number.isInteger(id) && id > 0 ? await store.getTicket(id) : undefined;
      if (!ticket) return json(res, 404, { error: "no such ticket" });
      await store.expireApprovals(new Date(now()).toISOString());
      return json(res, 200, {
        // `decide`: the plan's approval can be approved or refused here, as on the Approvals page.
        actions: o.tickets !== undefined,
        decide: o.approvals !== undefined,
        ticket,
        plan: planOf(ticket),
        entries: entriesOf(await store.ticketEntries(id)),
        approval: ticket.approval !== undefined ? await store.getApproval(ticket.approval) : undefined,
        // Every call of the activity log that belongs to it: the reads, the ticket's own, the plan's.
        calls: await store.calls({ ticket: id, limit: 500 }),
      });
    }

    if (path === "/api/reward-table") {
      // The reward table by level: what the arc form shows a phase's payout against (a phase pays each character inside it, #268).
      return json(res, 200, { levels: Array.from({ length: LEVEL_MAX }, (_, i) => rewardTable(i + 1)).map((t) => ({ level: t.level, credits: t.credits, xp: t.xp })) });
    }
    if (path === "/api/given") {
      // What was given in the last days (today included), with totals, and how today's budgets stand.
      const asked = Number(q.get("days"));
      const days = Number.isInteger(asked) && asked >= 1 && asked <= 90 ? asked : 7;
      const b = budgets();
      const at = now();
      const iso = new Date(at).toISOString();
      const today = dayStart(at);
      const since = new Date(Date.parse(today) - (days - 1) * 86_400_000).toISOString();
      const gifts = await store.gifts({ since, limit: 5000 });
      const characters = new Map<string, { player: string } & BudgetGiftAmounts>();
      const agents = new Map<string, { role: string; client: string; agent?: string; agentName?: string } & BudgetGiftAmounts>();
      const names = new Map((await store.agents()).map((agent) => [agent.id, agent.name]));
      for (const row of await store.budgetGiftGroups(today, iso)) {
        const { player, agent, role, client } = row;
        addBudgetAmounts(characters, player, { player }, row);
        const key = agent ? "agent:" + agent : JSON.stringify([role, client]);
        addBudgetAmounts(agents, key, { role, client, ...(agent ? { agent, agentName: names.get(agent) ?? agent } : {}) }, row);
      }
      const balances = <T extends BudgetGiftAmounts>(rows: Iterable<T>, limit: number) =>
        [...rows].sort((a, b) => b.spent - a.spent).map((row) => ({ ...row, left: left(limit, row.spent) }));
      const arcs: Array<{ arc: string; title: string; state: string; left: number } & BudgetGiftAmounts> = [];
      for (const run of await store.listArcRuns()) {
        const amount = await store.budgetGiftAmounts({ arc: run.arc }, iso);
        if (run.state !== "running" && run.state !== "suspended" && !amount.spent) continue;
        arcs.push({ arc: run.arc, title: (await store.getContent(run.arc))?.title ?? run.arc, state: run.state, ...amount, left: left(b.arc, amount.spent) });
      }
      return json(res, 200, {
        days,
        since,
        totals: givenTotals(gifts, at, days),
        gifts: await giftsWithRequests(store, gifts.slice(0, limit(q, 300, 2000))),
        budgets: b,
        // false: the ruleset's reward caps and budgets are off, and the budgets above limit nothing
        capped: await capsOn(),
        today: {
          characters: balances(characters.values(), b.characterDay),
          agents: balances(agents.values(), b.agentDay),
          arcs,
        },
      });
    }

    if (path === "/api/gifts") {
      // Each gift of the last days (today included), a page at a time (#455): the list under the Given page's totals.
      const asked = Number(q.get("days"));
      const days = Number.isInteger(asked) && asked >= 1 && asked <= 90 ? asked : 7;
      const scope = { since: new Date(Date.parse(dayStart(now())) - (days - 1) * 86_400_000).toISOString() };
      if (q.get("choices") === "1") return json(res, 200, await store.giftChoices(scope));
      // what a budget counts, as the totals: a promise and a gift, never one the game refused
      const page = paging(q, GIFT_SORTS, { source: GIFT_SOURCES, state: ["promised", "given"] }, { days: /^([1-9]|[1-8]\d|90)$/ }, true);
      if (!page || "error" in page) return json(res, 400, page ?? { error: "offset: how many rows to skip" });
      const gifts = await store.giftsPage(scope, { ...(page.narrow.source ? { source: page.narrow.source as GiftSource } : {}), ...(page.narrow.state ? { state: page.narrow.state as GiftState } : {}) }, page.ask);
      return json(res, 200, { ...gifts, rows: await giftsWithRequests(store, gifts.rows) });
    }

    if (path === "/api/tools") {
      const tools = o.tools?.() ?? [];
      // What this server has: the web application shows the pages for these and no others.
      const resources = o.resources ? await o.resources.on().catch(() => false) : false;
      const features = featuresOf({ tools: tools.map((t) => t.name), modes: o.modes !== undefined, agents: o.agents !== undefined, maps: o.maps !== undefined, changes: o.changes !== undefined, resources, tells: o.names !== undefined, turns: o.turns !== undefined });
      return json(res, 200, { ...(o.driver ? { driver: o.driver } : {}), features, actions: o.runTool !== undefined, tools });
    }
    if (path === "/api/changes") {
      const all = o.changes?.() ?? [];
      const undone = new Set(all.filter((e) => e.tool === "undo" && e.ok !== false && e.undoes).map((e) => e.undoes));
      const newest = all.slice(-limit(q, 100, 500)).reverse();
      return json(
        res,
        200,
        newest.map((e) => ({ t: e.t, id: e.id, tool: e.tool, player: e.player, detail: e.detail, ok: e.ok, undoable: e.undoable, undoes: e.undoes, objects: e.objects, undone: undone.has(e.id) })),
      );
    }

    // The configuration's setting, and whether agents are told it now (#482): the fallback while no approved setting is for everywhere.
    if (path === "/api/lore/setting") {
      const text = o.setting?.trim() ? o.setting.trim() : null;
      return json(res, 200, { text, told: text !== null && configSettingTold(await store.listContent({ kind: "setting", states: ["approved", "active"] })) });
    }
    if (path === "/api/content") {
      const kind = q.get("kind");
      const state = q.get("state");
      // where: every entry (all), those for everywhere only, or those that apply on a planet (its own and those for everywhere)
      const planet = (q.get("planet") ?? "all").trim().toLowerCase();
      if (planet !== "all" && planet !== "everywhere" && !ZONE_NAME.test(planet)) return json(res, 400, { error: "planet: all, everywhere, or a planet's name such as tatooine" });
      // who (#496): every entry (all), those for every side only (everyone), or those a side is told (its own and every side's)
      const side = (q.get("side") ?? "all").trim().toLowerCase();
      if (side !== "all" && side !== "everyone" && !(SIDES as readonly string[]).includes(side)) return json(res, 400, { error: `side: all, everyone, or one of ${SIDES.join(", ")}` });
      const rows = await store.listContent({
        kind: kind && (STORED_KINDS as readonly string[]).includes(kind) ? (kind as ContentKind) : undefined,
        states: state && (CONTENT_STATES as readonly string[]).includes(state) ? [state as ContentState] : undefined,
      });
      // a draft arc's dates against what runs or is on the roadmap (#318), read once for the list
      const draftArcs = rows.some((c) => c.kind === "arc" && c.state === "draft");
      const arcs = draftArcs ? await roadmapArcs(store) : [];
      const atOnce = draftArcs ? scheduleSettings(await store.settings()).atOnce : 0;
      // how every theme stands (#486), asked once for the list
      const stands = rows.some((c) => c.kind === "theme") ? new Map((await themesNow(store, now(), await resourceNow())).map((t) => [t.theme.id, t])) : undefined;
      return json(
        res,
        200,
        rows
          .filter((c) => matchesScope(c, planet) && matchesSide(c, side as SideFilter))
          .map((c) => {
            const warnings = c.kind === "arc" && c.state === "draft" ? draftOverlaps(c.id, arcs, atOnce, now()) : [];
            return { ...c, planets: entryPlanets(c), ...(warnings.length ? { warnings } : {}), ...whenOfEntry(c, now(), stands) };
          }),
      );
    }
    if (path.startsWith("/api/content/")) {
      const id = path.slice("/api/content/".length);
      const content = CONTENT_ID.test(id) ? await store.getContent(id) : undefined;
      if (!content) return json(res, 404, { error: "no such content" });
      const warnings = await draftWarnings(store, content, now());
      const stands = content.kind === "theme" ? new Map((await themesNow(store, now(), await resourceNow())).map((t) => [t.theme.id, t])) : undefined;
      return json(res, 200, { content: { ...content, planets: entryPlanets(content), ...(warnings.length ? { warnings } : {}), ...whenOfEntry(content, now(), stands) }, history: await store.contentHistory(id), outline: await outlineOf(store, content.kind, content.data) });
    }

    if (path === "/api/runs") {
      const ids = await store.activeStoryRuns();
      const out: Array<Record<string, unknown>> = [];
      for (const id of ids) {
        const run = await runOf(store, id);
        if (run) out.push({ story: id, ...run, outline: undefined });
      }
      return json(res, 200, out);
    }
    // Zones: which are up, and what waits for each.
    if (path === "/api/zones") {
      const off = parseOff(await store.kvGet(ZONES_OFF_KEY));
      let view: ZoneView | undefined;
      let problem: string | undefined;
      try {
        view = await o.zones?.(q.get("fresh") === "1");
      } catch (e) {
        problem = e instanceof Error ? e.message : String(e);
      }
      const waiting = new Map<string, ZoneWaiting>();
      const at = (zone: string): ZoneWaiting => {
        if (!waiting.has(zone)) waiting.set(zone, { changes: 0, arcs: [], stories: [] });
        return waiting.get(zone) as ZoneWaiting;
      };
      for (const c of await store.worldChanges({ states: ["wanted"], limit: 500 })) {
        if (!isWaiting(c.result)) continue;
        let planet: unknown;
        try {
          planet = (JSON.parse(c.spec) as { planet?: unknown }).planet;
        } catch {
          planet = undefined;
        }
        if (typeof planet !== "string") continue;
        const w = at(planet);
        w.changes += 1;
        if (c.arc && !w.arcs.includes(c.arc)) w.arcs.push(c.arc);
      }
      for (const id of await store.activeStoryRuns()) {
        const run = await runOf(store, id);
        const w = run?.waiting as { zone: string } | undefined;
        if (w) at(w.zone).stories.push(id);
      }
      return json(res, 200, {
        // whether the game could be asked: without it only the switches are known
        known: view?.known === true,
        game: view?.boot !== undefined,
        asked: view ? new Date(view.at).toISOString() : undefined,
        zones: zoneTable(view, off, o.groundPlanets ?? [], waiting),
        problem: problem ?? (!o.zones ? "This server has no game to ask, so it is not known which zones are up. The switches are kept." : undefined),
      });
    }
    if (path === "/api/places") {
      // every planet's map, for a place picker: asked of the game the first time, then remembered
      if (!o.maps) return json(res, 200, { planets: [], categories: [], problem: "this server has no map to read" });
      try {
        const maps = await o.maps(q.get("refresh") === "1");
        return json(res, 200, {
          planets: maps.map((m) => ({ planet: m.planet, read: m.read, places: m.places.map((p) => ({ ...p, label: categoryLabel(p.sub ?? p.category) })) })).sort((a, b) => a.planet.localeCompare(b.planet)),
          categories: categoriesOf(maps),
          // The game starts some planets at boot and the others when a player first travels there; a map can only be read from a planet that runs.
          notStarted: (o.groundPlanets ?? []).filter((planet) => !maps.some((m) => m.planet === planet)).sort(),
          // Planets a person switched off (Zones, on the World page): nothing is placed there, so none can be chosen.
          off: parseOff(await store.kvGet(ZONES_OFF_KEY)),
        });
      } catch (e) {
        return json(res, 200, { planets: [], categories: [], problem: e instanceof Error ? e.message : String(e) });
      }
    }
    if (path === "/api/places/check") {
      // one point, for the line under a form's planet, x and z: can a player stand there
      const planet = (q.get("planet") ?? "").trim().toLowerCase();
      const x = Number(q.get("x") ?? "");
      const z = Number(q.get("z") ?? "");
      if (!/^[a-z][a-z0-9_]{1,31}$/.test(planet) || !q.get("x") || !q.get("z") || !Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > 8000 || Math.abs(z) > 8000) {
        return json(res, 400, { error: "planet, x and z: a planet's name and a point from -8000 to 8000" });
      }
      const verdict = o.checkPlace ? await o.checkPlace(planet, Math.round(x), Math.round(z)).catch((e: unknown) => unchecked(x, z, e instanceof Error ? e.message : String(e))) : unchecked(x, z, "this server cannot ask the game");
      return json(res, 200, { planet, ...verdict, text: placeSentence(verdict) });
    }
    if (path === "/api/news") {
      // Each planet's edition as a player reads it, and every headline with where it came from.
      const at = now();
      let only: string | undefined;
      try {
        only = checkPlanet(q.get("planet") ?? undefined) || undefined;
      } catch {
        return json(res, 400, { error: "planet: a planet's name as the game has it" });
      }
      const rows = await store.listNews(q.get("all") === "1" ? { states: ["published", "waiting", "removed"], limit: 500 } : { limit: 500 });
      const titles = new Map<string, string>();
      const headlines: Array<Record<string, unknown>> = [];
      for (const h of rows) {
        const key = `${h.sourceKind}:${h.sourceId}`;
        if (h.sourceId && !titles.has(key)) titles.set(key, (h.sourceKind === "arc" ? (await store.getContent(h.sourceId))?.title : h.sourceKind === "story" ? (await store.getStory(h.sourceId))?.title : undefined) ?? h.sourceId);
        headlines.push({ ...h, sourceTitle: titles.get(key), live: h.state === "published" && Date.parse(h.expires) > at, byModel: byModel(h) });
      }
      const editionOf = (planet: string) => {
        const list = edition(rows, planet || undefined, at);
        return { planet, title: editionTitle(planet || undefined), headlines: list.map((h) => h.id), text: editionText(list, undefined, "\n\n") };
      };
      return json(res, 200, {
        names: await newsNames(store, o.newsNames !== false),
        // What a character that answers by itself remembers once the news has run out: the arcs that ended, how many and for how long.
        past: pastOf(await store.kvGet(PAST_KEY)),
        // What the bridge said it is: whether the NewsNet terminals show the editions (the verb news, and bridge 9's
        // edition that ends by itself: the service sends no other game the news). Left out when it is not known.
        ...(await (async () => {
          const b = await o.newsBridge?.().catch(() => undefined);
          return b ? { bridge: { bridge: b.bridge, hello: b.hello, news: b.hello && b.bridge >= 9 && b.verbs.includes("news") } } : {};
        })()),
        // Whether a model writes each new headline again for a person to publish, and since when. Left out on a server that has no model for it.
        ...(o.newsModel ? { model: { since: (await newsModelSince(store)) ?? null } } : {}),
        // The login message: read from the game now. Left out on a server that has none.
        ...(o.login ? { login: await o.login.view().catch((e: unknown) => ({ has: false, arc: false, missing: e instanceof Error ? e.message : String(e) })) } : {}),
        editions: only ? [editionOf(only)] : ["", ...newsPlanets(rows, at)].map(editionOf),
        headlines: only ? headlines.filter((h) => h.planet === "" || h.planet === only) : headlines,
      });
    }
    if (path === "/api/rehearsals") return json(res, 200, { rehearsals: o.rehearsals ? await o.rehearsals() : [], ended: o.endedRehearsals ? await o.endedRehearsals() : [] });
    // An event's attendance (#325): who came, by character, and what was paid; and closing it before its end.
    const attendanceOf = /^\/api\/events\/([a-z0-9-]{1,80})\/attendance$/.exec(path);
    if (attendanceOf) return json(res, 200, { attendance: o.attendance ? ((await o.attendance.view(attendanceOf[1] ?? "")) ?? null) : null, canClose: Boolean(o.attendance?.close) });
    if (path === "/api/holidays") {
      // The game's shipped holidays: the keys it was started with, what runs, and the events of the lore that name each.
      if (!o.holidays) return json(res, 200, { missing: "this server has no game whose holidays it can start", holidays: [], events: [] });
      return json(res, 200, await o.holidays());
    }
    if (path === "/api/resources") {
      // The newest reading of the game's resources, by planet. Reading again is the tool `resources` (action=refresh), run as the operator.
      if (!o.resources) return json(res, 200, { on: false, why: "this server has no resource report", planets: [], trends: {}, changes: [] });
      return json(res, 200, await o.resources.view());
    }
    if (path === "/api/resources/classes") {
      // The classes the game makes resource types of, by the name players see: what the arc form's class is picked from.
      const classes = o.resources?.classes ? await o.resources.classes().catch(() => []) : [];
      return json(res, 200, { classes, ...(classes.length ? {} : { problem: o.resources?.classes ? "the game's resource tables could not be read" : "this server has no game whose resource classes it can read" }) });
    }
    if (path === "/api/catalog") {
      // The game's names of one kind, for a form's select (#432): rows { id, label, detail }. The id is what is saved.
      const kind = text(q, "kind", LOOKUP_KIND);
      if (!isLookupKind(kind)) return json(res, 400, { error: `kind: one of ${Object.keys(LOOKUP_KINDS).join(", ")}` });
      const many = LOOKUP_KINDS[kind].many;
      const none = `This server has no game to read, so its ${many} cannot be listed. A name typed here is saved as it is and not checked.`;
      if (q.has("id")) {
        // one name, asked with nothing saved: what a form shows for a saved id, and what a value set by an agent is checked with
        const id = text(q, "id", LOOKUP_ID);
        if (!id) return json(res, 400, { error: "id: one name of the game's, such as tusken_raider" });
        const verdict: CatalogVerdict = o.catalog ? await o.catalog.one(kind, id).catch((e: unknown) => ({ state: "unchecked" as const, why: e instanceof Error ? e.message : String(e) })) : { state: "unchecked", why: "this server has no game to ask" };
        return json(res, 200, { kind, id, state: verdict.state, rows: verdict.state === "known" ? [verdict.row] : [], ...(verdict.state === "unknown" ? { close: verdict.close } : {}), ...(verdict.state === "unchecked" ? { problem: `Not checked: ${verdict.why}.` } : {}) });
      }
      const raw = (q.get("q") ?? "").trim();
      if (raw && !LOOKUP_QUERY.test(raw)) return json(res, 400, { error: "q: the text to look for, up to 60 letters, digits, spaces and _ . / : ' -" });
      const max = limit(q, "fixed" in LOOKUP_KINDS[kind] ? LOOKUP_LIMIT_MAX : LOOKUP_LIMIT, LOOKUP_LIMIT_MAX);
      // a fixed list is shipped with the service: a server with no game still offers it
      const found: CatalogFound = o.catalog ? await o.catalog.search(kind, raw, max).catch((e: unknown) => ({ rows: [], more: false, problem: notAnswering(kind, e instanceof Error ? e.message : String(e)) })) : fixedRows(kind) ? { ...ranked(fixedRows(kind) ?? [], raw, max), shipped: true } : { rows: [], more: false, problem: none };
      return json(res, 200, { kind, ...found });
    }
    if (path === "/api/war-regions") {
      // The game's war score categories, each with its planet and the game's own name for it: what the arc form's war score region is picked from.
      const regions = o.warRegions ? await o.warRegions().catch(() => []) : [];
      return json(res, 200, { regions, ...(regions.length ? {} : { problem: o.warRegions ? "the game's war score table could not be read" : "this server has no game whose war regions it can read" }) });
    }
    if (path === "/api/world") {
      const all = q.get("all") === "1";
      // removed=1: what was taken out again, the last taken out first (the World page's list; it grows, so the newest 500)
      const changes = await store.worldChanges(q.get("removed") === "1" ? { states: ["removed"], limit: 500, newest: true } : all ? { states: ["wanted", "applied", "failed", "removed"], limit: 500 } : {});
      const rows = changes.map(await namedRows(changes));
      return json(res, 200, await Promise.all(rows.map(async (row) => withMap(store, await withSaid(store, row)))));
    }
    if (path === "/api/lessons") return json(res, 200, { actions: o.runTool !== undefined, lessons: await store.listLessons() });
    if (path === "/api/proposals") {
      const known = (await store.characters()).map((c) => c.player);
      // A lesson or a prompt version of a name, read against its mode's built-in rules: what it may go against is shown on the draft (#144)
      const names = await store.tellNames();
      const ruleBook = (scope: string) => {
        const one = nameScope(scope);
        const named = one ? names.find((n) => n.name.toLowerCase() === one.name) : undefined;
        const mode = named ? runsAs(named) : undefined;
        return mode?.prompt ? { of: mode.title, rules: mode.prompt } : undefined;
      };
      const shown = (await store.listProposals({ limit: 200 })).map((p) => {
        if (p.kind !== "issue") {
          const book = ruleBook(p.scope);
          const found = book ? againstRules(p.kind, p.text, book.rules) : undefined;
          return found && (found.touches.length || found.drops.length) ? { ...p, against: { of: book?.of ?? "", ...found } } : p;
        }
        const title = stripNames(p.title ?? "", known);
        const text = stripNames(p.text, known);
        return { ...p, title, text, open: newIssueUrl(title, text) };
      });
      return json(res, 200, {
        actions: o.runTool !== undefined,
        review: o.reviews !== undefined,
        weekly: (await store.settings())[REVIEW_WEEKLY_KEY]?.value === "on",
        runs: await store.listReviewRuns({ limit: 20 }),
        proposals: shown,
        // Review feedback is a button, not an agent on the list (#327): its agent's switch is shown beside it
        ...(await (async () => {
          const r = (await o.agents?.list(true).catch(() => []))?.find((a) => a.defined === "reviewer");
          return r ? { reviewer: { id: r.id, name: r.name, ...(r.off ? { off: r.off } : {}), switchable: o.agents?.setOn !== undefined } } : {};
        })()),
      });
    }
    if (path === "/api/sessions") {
      const who = q.get("player")?.trim().toLowerCase();
      const nm = q.get("name")?.trim().toLowerCase();
      const rows = await store.sessions({ ...(who ? { player: who } : {}), ...(nm ? { name: nm } : {}) });
      return json(res, 200, { actions: o.runTool !== undefined, sessions: rows.map((r) => ({ id: r.session, key: r.key, name: r.name, player: r.player, agent: r.agent, size: r.size, updated: r.updated })) });
    }
    if (path === "/api/sessions/read") {
      const data = await store.getSessionBlob(q.get("key") ?? "");
      if (data === undefined) return json(res, 404, { error: "no such conversation: it may have been forgotten" });
      const read = readSession(data);
      if (!read) return json(res, 422, { error: "this conversation cannot be read: it is not a session this service knows" });
      return json(res, 200, read);
    }
    if (path === "/api/notes") {
      const who = q.get("player")?.trim().toLowerCase();
      return json(res, 200, { actions: o.runTool !== undefined, names: (await answeredNames(store)).map((n) => n.name), notes: await store.playerNotes(who ? { player: who } : {}) });
    }
    if (path === "/api/feedback") {
      const state = q.get("state") ?? "open";
      const states = state === "all" ? undefined : (FEEDBACK_STATES as readonly string[]).includes(state) ? [state as FeedbackState] : ["open" as const];
      const kind = text(q, "kind", /^[a-z_]{1,20}$/);
      const subject = text(q, "subject", /^[a-z0-9:-]{1,60}$/);
      return json(res, 200, await store.listFeedback({ ...(states ? { states } : {}), ...(kind ? { kind } : {}), ...(subject ? { subject } : {}), limit: limit(q, 200, 500) }));
    }
    if (path === "/api/prompts") {
      // The names this server answers here have a prompt each, starting as their mode's; its latest turns say what they ran with.
      const names = await Promise.all(
        (await answeredNames(store)).map(async (n) => {
          const builtIn = runsAs(n)?.prompt ?? "";
          const turns = await store.turns({ name: n.name, limit: 8 });
          return {
            ...(await promptsView(store, nameSlot(n.name))),
            name: n.name,
            mode: n.mode,
            text: builtIn,
            hash: promptHash(builtIn),
            runs: turns.filter((t) => t.state !== "queued").map((t) => ({ at: t.started ?? t.created, prompt: `${t.prompt ?? "not recorded"}${t.lessons?.length ? `; lessons ${t.lessons.join(", ")}` : ""}`, ok: t.state === "done" || t.state === "undelivered", turn: t.n })),
          };
        }),
      );
      return json(res, 200, { actions: o.runTool !== undefined, slots: await Promise.all(PROMPT_SLOTS.map((slot) => promptsView(store, slot))), names });
    }
    if (path === "/api/schedule") return json(res, 200, { ...(await scheduleView(store)), actions: o.runTool !== undefined });
    if (path === "/api/lease") {
      if (!o.bridgeLease) return json(res, 404, { error: "this server has no GM bridge to lease" });
      return json(res, 200, { lease: await o.bridgeLease.view(), actions: o.bridgeLease.set !== undefined });
    }
    // What the bridge left (#540), read only: server-wide, or one online character's page (from).
    if (path === "/api/handback") {
      if (!o.handback) return json(res, 404, { error: "this server has no GM bridge" });
      const player = text(q, "player", /^[A-Za-z][A-Za-z'-]{1,39}$/);
      if (q.get("player") && !player) return json(res, 400, { error: "player: a character's first name" });
      const rawFrom = q.get("from");
      const from = rawFrom === null || rawFrom === "" ? undefined : Number(rawFrom);
      if (from !== undefined && (!Number.isInteger(from) || from < 0 || from > 1_000_000)) return json(res, 400, { error: "from: a whole number from 0, as the last page said" });
      try {
        return json(res, 200, { ...((await o.handback(player?.toLowerCase(), from)) as object), actions: o.handbackAct !== undefined });
      } catch (e) {
        return json(res, 400, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (path === "/api/setup") {
      const s = await setupState();
      return json(res, 200, { ...s, offered: setupOffered(s), open: access === "open", access, reach });
    }
    if (path === "/api/roadmap") {
      const thisYear = new Date(now()).getUTCFullYear();
      const y = Number(q.get("year") ?? thisYear);
      const year = Number.isInteger(y) && y >= 2000 && y <= 2200 ? y : thisYear;
      return json(res, 200, { actions: o.runTool !== undefined, ...(await roadmapView(store, year, now(), q.get("archived") === "1", await resourceNow())) });
    }
    if (path === "/api/ledger") {
      // An arc's ledger, a page at a time (#489): a row for each character in each phase, with its payout. It grows
      // with what players do in the arc, so the service pages it. `arc` and `player` are what the page asks within.
      const arc = text(q, "arc", CONTENT_ID);
      const player = text(q, "player", NAME);
      const scope = { ...(arc ? { arc } : {}), ...(player ? { player } : {}) };
      if (q.get("choices") === "1") return json(res, 200, await store.ledgerChoices(scope));
      const page = paging(q, LEDGER_SORTS, { phase: /^([1-9]|[1-9]\d)$/, paid: LEDGER_PAID }, { arc: CONTENT_ID, player: NAME }, true);
      if (!page || "error" in page) return json(res, 400, page ?? { error: "offset: how many rows to skip" });
      return json(res, 200, await store.ledgerPage(scope, { ...(page.narrow.phase ? { phase: Number(page.narrow.phase) - 1 } : {}), ...(page.narrow.paid ? { paid: page.narrow.paid as LedgerPaid } : {}) }, page.ask));
    }
    if (path === "/api/arcs") {
      const runs = await store.listArcRuns();
      const arcs = await store.listContent({ kind: "arc" });
      const places = await store.listArcSchedules();
      // the facts a running phase's until reads (the resource report, who holds a war region), read once for the page
      const facts = runs.some((r) => r.state === "running" || r.state === "suspended") ? await resourceNow() : undefined;
      return json(
        res,
        200,
        await Promise.all(arcs.map(async (arc) => {
          const run = runs.find((r) => r.arc === arc.id);
          const pattern = patternOf(arc);
          const phases = pattern ? patternPhases(arc) : phasesOf(arc);
          const armed = places.find((p) => p.arc === arc.id);
          // the playable stories its phases name (#497), and which of them the lore no longer holds
          const stories = phases.some((ph) => ph.stories?.length) ? await namedStories(store, arc) : [];
          return { arc, run, phases, ...(stories.length ? { stories } : {}), outcomes: outcomesOf(arc), audience: audienceOf(arc), ...(namesWho(arc.scope) ? { who: whoWords(arc.scope) } : {}), standing: run ? standing(run, phases, now(), facts) : undefined, ...(pattern ? { pattern: patternText(pattern) } : {}), armed, place: roadmapState(armed, arc, now()) };
        })),
      );
    }
    if (path.startsWith("/api/arcs/")) {
      const id = path.slice("/api/arcs/".length);
      const arc = CONTENT_ID.test(id) ? await store.getContent(id) : undefined;
      if (!arc || arc.kind !== "arc") return json(res, 404, { error: "no such arc" });
      const run = await store.getArcRun(id);
      const pattern = patternOf(arc);
      // a pattern shows its phases as written, slots and all
      const phases = pattern ? patternPhases(arc) : phasesOf(arc);
      const armed = await store.getArcSchedule(id);
      return json(res, 200, {
        arc,
        run,
        // Its place on the roadmap: armed by whom, and what the schedule made of it.
        armed,
        place: roadmapState(armed, arc, now()),
        phases,
        // the playable stories its phases name (#497), and which of them the lore no longer holds
        stories: await namedStories(store, arc),
        outcomes: outcomesOf(arc),
        // An arc pattern (#172): never started; a draft is written from it for each new resource type that fits.
        ...(pattern ? { pattern: patternText(pattern) } : {}),
        // When it runs, in sentences, and what its schedule would do now.
        schedule: await wouldRun(store, arc, now()),
        // An outcome can be corrected until an arc that follows this one has started.
        outcomeFixed: run?.outcome ? (await followersStarted(store, id)).length > 0 : undefined,
        audience: audienceOf(arc),
        // the sides and levels the service holds the arc to (#496); the line above is one kept from before, told as written
        ...(namesWho(arc.scope) ? { who: whoWords(arc.scope) } : {}),
        standing: run ? standing(run, phases, now(), await resourceNow()) : undefined,
        log: await store.arcLog(id, 200),
        budget: await (async () => {
          const budget = budgets().arc;
          const amount = await store.budgetGiftAmounts({ arc: id }, new Date(now()).toISOString());
          const worth = arcLootNames(phases).length && o.lootWorth ? await o.lootWorth(arcLootNames(phases)).catch(() => undefined) : undefined;
          // what one character is paid is not known while a loot table's worth cannot be read (#392): no number is guessed
          let cost: number | null;
          try {
            cost = arcCost(phases, worth);
          } catch (e) {
            if (!(e instanceof UnpricedLoot)) throw e;
            cost = null;
          }
          return { budget, ...amount, left: left(budget, amount.spent), cost, capped: await capsOn() };
        })(),
        given: await giftsWithRequests(store, await store.gifts({ arc: id, states: ["promised", "given", "dropped"], limit: 500 })),
        world: await (async () => {
          const changes = await store.worldChanges({ arc: id, states: ["wanted", "applied", "failed", "removed"] });
          return changes.map(await namedRows(changes));
        })(),
      });
    }

    if (path === "/api/overview") {
      const since = new Date(now() - 24 * 60 * 60 * 1000).toISOString();
      const info = await o.info().catch((e) => ({ error: e instanceof Error ? e.message : String(e) }));
      return json(res, 200, { ...info, store: { kind: store.kind, where: store.where, schema: SCHEMA_VERSION }, last24h: await store.counts(since), heads: await store.heads() });
    }
    if (path === "/api/story-starts") {
      const starts = await store.queuedStoryStarts(undefined, storyStartCutoff(new Date(now()).toISOString()));
      return json(res, 200, starts.map(({ plan, player, ts }) => ({ plan, player, expires: storyStartExpires(ts) })));
    }
    if (path === "/api/stories") {
      const status = q.get("status");
      const archived = q.get("archived");
      return json(
        res,
        200,
        await store.listStories({
          player: text(q, "player", NAME)?.toLowerCase(),
          status: status === "open" || status === "closed" ? status : undefined,
          archived: archived === "only" || archived === "with" ? archived : undefined,
          limit: limit(q, 50, 500),
        }),
      );
    }
    if (path.startsWith("/api/stories/")) {
      const id = path.slice("/api/stories/".length);
      const story = ID.test(id) ? await store.getStory(id) : undefined;
      if (!story) return json(res, 404, { error: "no such story" });
      return json(res, 200, {
        story,
        run: await runOf(store, id),
        notes: await store.notes(id, 500),
        calls: await store.calls({ story: id, limit: 500 }),
        // What the game reported for this character while the story has been open.
        events: await store.events({ player: story.player, since: story.created, limit: 500 }),
      });
    }
    if (path === "/api/calls") {
      const scope: CallFilter = {
        role: text(q, "role", /^[a-z]{1,20}$/),
        agent: text(q, "agent", AGENT_ID),
        story: text(q, "story", ID),
        player: text(q, "player", NAME)?.toLowerCase(),
        errorsOnly: q.get("errors") === "1",
        since: text(q, "since", WHEN),
      };
      if (q.get("choices") === "1") return json(res, 200, await store.callChoices(scope));
      // of a page (#455), `tool`, `who` and `result` are the list's own selects, counted apart from what the address asks for
      const page = paging(q, CALL_SORTS, { who: WHO, tool: /^[a-z_]{1,60}$/, result: ["ok", "failed"] }, { role: /^[a-z]{1,20}$/, agent: AGENT_ID, story: ID, player: NAME, since: WHEN });
      if (page && "error" in page) return json(res, 400, page);
      if (page) return json(res, 200, await store.callsPage(scope, { ...(page.narrow.who ? { who: page.narrow.who } : {}), ...(page.narrow.tool ? { tool: page.narrow.tool } : {}), ...(page.narrow.result ? { result: page.narrow.result as "ok" | "failed" } : {}) }, page.ask));
      return json(res, 200, await store.calls({ ...scope, tool: text(q, "tool", /^[a-z_]{1,60}$/), limit: limit(q, 100, 500) }));
    }
    if (path === "/api/events") {
      const scope: EventFilter = { player: text(q, "player", NAME)?.toLowerCase(), scene: text(q, "scene", /^[a-z0-9_-]{1,32}$/), since: text(q, "since", WHEN) };
      if (q.get("choices") === "1") return json(res, 200, await store.eventChoices(scope));
      const page = paging(q, EVENT_SORTS, { type: /^[a-z_]{1,30}$/ }, { player: NAME, scene: /^[a-z0-9_-]{1,32}$/, since: WHEN });
      if (page && "error" in page) return json(res, 400, page);
      if (page) return json(res, 200, await store.eventsPage(scope, { ...(page.narrow.type ? { type: page.narrow.type } : {}) }, page.ask));
      return json(res, 200, await store.events({ ...scope, type: text(q, "type", /^[a-z_]{1,30}$/), limit: limit(q, 200, 1000) }));
    }
    if (path === "/api/characters") return json(res, 200, await store.characters());
    if (path.startsWith("/api/characters/")) {
      const name = decodeURIComponent(path.slice("/api/characters/".length)).toLowerCase();
      if (!NAME.test(name)) return json(res, 404, { error: "no such character" });
      return json(res, 200, {
        player: name,
        stories: await store.listStories({ player: name, archived: "with" }),
        calls: await store.calls({ player: name, limit: 200 }),
        events: await store.events({ player: name, limit: 300 }),
        ledger: await store.participation({ player: name, limit: 500 }),
        payouts: await store.payouts({ player: name }),
        given: await giftsWithRequests(store, await store.gifts({ player: name, states: ["promised", "given", "dropped"], limit: 100 })),
        budget: await (async () => {
          const budget = budgets().characterDay;
          const at = now();
          const amount = await store.budgetGiftAmounts({ player: name, since: dayStart(at) }, new Date(at).toISOString());
          return { budget, ...amount, left: left(budget, amount.spent) };
        })(),
      });
    }
    if (path === "/api/stream") {
      res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
      let last = "";
      let beats = 0;
      const tick = async () => {
        try {
          const heads = JSON.stringify(await store.heads());
          if (heads !== last) {
            last = heads;
            res.write(`event: heads\ndata: ${heads}\n\n`);
          } else if (++beats % 10 === 0) {
            res.write(": keep-alive\n\n");
          }
        } catch {
          // The database is away: the page keeps what it has and tries again.
        }
      };
      await tick();
      const timer = setInterval(() => void tick(), STREAM_POLL_MS);
      req.on("close", () => clearInterval(timer));
      return true;
    }
    return json(res, 404, { error: "not found" });
  };
}
