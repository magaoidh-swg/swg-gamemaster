/**
 * The store: what the game master must remember that the game does not. Stories
 * (the plan and the log of each) and the activity log (every tool call an agent
 * made). Two backends behind one interface: PostgreSQL when a database URL is
 * configured, otherwise one SQLite file beside the server (Node's built-in
 * node:sqlite), or memory when there is no state folder. Nothing here touches
 * the game's database.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { dayStart, type Budgets } from "./budget.js";
import type { TellDecision, TellName, TellRefusal } from "./route.js";
import { limitsOf, TURN_TEXT_MAX, type TurnKind, type TurnLimits, type TurnState } from "./turns.js";
import { planKept, type Ticket, type TicketChange, type TicketEntry, type TicketState } from "./ticket.js";
import { parseScope, sameScope, scopeChange, scopeText, type Scope } from "./scope.js";
import { SESSION_RULES_KEY, sessionParts } from "./sessions.js";

export interface Story {
  id: string;
  player: string;
  title: string;
  status: "open" | "closed";
  /** How a closed story ended; undefined while it is open. */
  result?: StoryResult;
  /** Put away: left out of lists unless asked for. */
  archived: boolean;
  brief: string;
  created: string;
  updated: string;
}

export const STORY_RESULTS = ["done", "failed", "abandoned"] as const;
export type StoryResult = (typeof STORY_RESULTS)[number];

export interface StoryNote {
  ts: string;
  kind: string;
  text: string;
}

/** One tool call as an agent made it. */
export interface ToolCall {
  ts: string;
  /** The role the connection held. The main token's is "developer" on the swg-source driver ("gm" in rows from before the modes, and on a driver without them). */
  role: string;
  /** The MCP client's own name, when it gave one. */
  client: string;
  tool: string;
  /** The arguments as sent, as JSON. */
  args: string;
  /** The text the agent read back, clipped. */
  result: string;
  isError: boolean;
  ms: number;
  /** The story and the character the call named, when it named them. */
  story?: string;
  player?: string;
  /** The agent whose token the call came with (its id), when it came with one made in the web application. */
  agent?: string;
  /** That agent's name as it is now. Read from the agents, never written with the call. */
  agentName?: string;
  /** Its number in the log; set when it is read back. */
  n?: number;
  /** The support ticket it belongs to: a read a verification kept, a call of the ticket's plan, or a call to the ticket itself. */
  ticket?: number;
  /** The turn of this application's runner it was made in (packages/core/turns.ts). */
  turn?: number;
}

/** One line of the game's event file, as stored. */
export interface GameEvent {
  /** Its number in the store; grows with arrival. */
  n: number;
  ts: string;
  type: string;
  player?: string;
  scene?: string;
  actor?: string;
  kind?: string;
  /** The line as the game wrote it (JSON). */
  raw: string;
}

/** One tell a player sent to a name in game, as the service took it in, with what was decided about it. */
export interface Tell {
  /** Its number in the store; grows with arrival. */
  n: number;
  /** What makes it the same tell when its line is read again (packages/core/tells.ts). */
  key: string;
  ts: string;
  /** The character who sent it, lower case. */
  from: string;
  /** The name it was sent to, as the game wrote it. */
  to: string;
  text: string;
  /** Where the sender stood, when the game said. */
  where?: string;
  /** The name it was routed to or refused for, as the Agents page spells it; none when there is no such name. */
  name?: string;
  /** That name's mode when the tell came. */
  mode?: string;
  decision: TellDecision;
  /** Why it was refused; empty when it was routed. */
  reason: TellRefusal | "";
  /** One sentence for a person. */
  note: string;
  /** When the sender was told why they were refused, if they were. */
  answered?: string;
}

export interface TellFilter {
  /** A name, in any case. */
  name?: string;
  decision?: TellDecision;
  from?: string;
  limit?: number;
}

export const TELL_TEXT_MAX = 2000;

/** One answer of a name to a player, run by this application's runner (packages/core/turns.ts). */
export interface Turn {
  n: number;
  kind: TurnKind;
  /** The name that was told, as the Agents page spells it, and its mode when the turn was queued. */
  name: string;
  mode: string;
  /** The player who asked, lower case: the only character the turn may act on. */
  player: string;
  /** `<name>:<player>`, lower case: turns of one lane run one after another. */
  lane: string;
  state: TurnState;
  /** The tells it answers: one, or several a player wrote while it waited. */
  tells: number[];
  /** What the player wrote, the tells together. */
  text: string;
  /** What the model answered, kept also when it could not be delivered. */
  reply?: string;
  /** How it ended, in a sentence for a person. */
  why?: string;
  created: string;
  started?: string;
  ended?: string;
  /** When its token stops working: the time limit and a little more. */
  expires?: string;
  /** Tool calls it made (counted by the service, which refuses the one over the limit). */
  calls: number;
  /**
   * Tokens the model used, as the runner reported them at the end: the input it was sent fresh (a cache write is fresh
   * input) and its output. These are what the turn's token limit and a name's day count (issue #140).
   */
  tokensIn?: number;
  tokensOut?: number;
  /** Input read from the provider's cache: recorded beside the limit, not counted in it. Bounded by the limits on calls and cost. */
  tokensCached?: number;
  /** The model that answered, as the runner named it. */
  model?: string;
  /** The agent it ran as (its id): the mode's own agent. */
  agent?: string;
  /** The person who stopped it. */
  stoppedBy?: string;
  /** What its name's prompt was when it started: "v2", or "built-in" (issue #144). */
  prompt?: string;
  /** The lessons it was given, by number. */
  lessons?: number[];
  /** What started it, kept once (`tell` turns have none): `scene:<…>`, `quest:<object>:complete`, `approval:<n>` (issue #211). */
  source?: string;
  /** What it is about, for a person: a scene, a story, an approval. */
  about?: string;
  /** Its answer is not sent to the player, and they get no notices: a turn the game started, not the player. */
  quiet: boolean;
  /**
   * A player asked for it (#510): their tell started it, or it is an answer in a window or a person's decision that
   * continues a turn a tell started. Only such a turn may make a request for its player; a turn the game or the clock
   * started never does.
   */
  asked: boolean;
  /** What its model use cost in US dollars, when the runner knew the price. */
  cost?: number;
}

/** A turn to queue: from a player's tell, or from an event of the game (`source` then keeps one event from starting two turns). */
export interface QueuedTurn {
  kind: TurnKind;
  name: string;
  mode: string;
  player: string;
  lane: string;
  /** The tell it answers; none for a turn an event started. */
  tell?: number;
  text: string;
  source?: string;
  about?: string;
  /** Its answer is not sent to the player, and they get no notices. */
  quiet?: boolean;
  /** A player asked for it: a tell, or an answer or a decision that continues a turn a tell started (#510). */
  asked?: boolean;
  /** Added to a queued turn of the same kind in the lane instead of a turn of its own (tells, and what a scene sensed). */
  merge?: boolean;
}

export interface TurnFilter {
  name?: string;
  state?: TurnState;
  player?: string;
  lane?: string;
  /** The start of its why: the turns whose answer said it would act and made no call (#383, `UNKEPT_WHY`). */
  why?: string;
  limit?: number;
}

export interface EventFilter {
  type?: string;
  player?: string;
  scene?: string;
  /** Only events with a number above this. */
  afterN?: number;
  since?: string;
  limit?: number;
  /** Oldest first (default newest first). */
  ascending?: boolean;
}

/** A character the game master has dealt with, from what the store holds about them. */
export interface CharacterSummary {
  player: string;
  stories: number;
  openStories: number;
  calls: number;
  events: number;
  lastSeen: string;
}

/** What a piece of content is: the seven kinds a new entry, a save, a copy and a tool's `kind` take (#482, D1). */
export const CONTENT_KINDS = ["setting", "theme", "event", "cast", "place", "story", "arc"] as const;
/**
 * The three template kinds, retired (#482, D4): no field, nothing ran one, and the game has no system for one. The store
 * still reads an entry of them, archived by store migration 46 with its words and its versions; nothing new is saved
 * with them, and none is moved out of archived.
 */
export const RETIRED_KINDS = ["story_template", "scene_template", "chronicle_template"] as const;
/** Every kind the store holds: the seven, then the retired three. */
export const STORED_KINDS = [...CONTENT_KINDS, ...RETIRED_KINDS] as const;
/** Any kind an entry in the store may have, the retired three included. */
export type ContentKind = (typeof STORED_KINDS)[number];
/** A kind a new entry may have. */
export type LiveKind = (typeof CONTENT_KINDS)[number];
export type RetiredKind = (typeof RETIRED_KINDS)[number];
export const isRetired = (kind: string): kind is RetiredKind => (RETIRED_KINDS as readonly string[]).includes(kind);
/** draft: being written. approved: agents may use it. active: in force now. ended, archived: kept, not used. */
export const CONTENT_STATES = ["draft", "approved", "active", "ended", "archived"] as const;
export type ContentState = (typeof CONTENT_STATES)[number];
/** The states in which in-game agents see a piece of content. */
export const CANON_STATES: readonly ContentState[] = ["approved", "active"];
export const CONTENT_TITLE_MAX = 80;
export const CONTENT_SUMMARY_MAX = 300;
export const CONTENT_TEXT_MAX = 8000;
export const CONTENT_ID = /^[a-z0-9-]{3,60}$/;

/** A piece of the world written by a person, the AI, or both: a theme, a server event, a character, a template. */
export interface Content {
  id: string;
  kind: ContentKind;
  title: string;
  /** One or two sentences: what an agent needs when it only skims. */
  summary: string;
  /** The content itself, as prose. */
  text: string;
  /** Structured fields for the kind (dates, coordinates, a cast list), as JSON. */
  data: string;
  state: ContentState;
  /** Who wrote the current version: "human", "ai" or "both". */
  author: string;
  /** For events and arcs: when it runs (ISO), when known. */
  starts?: string;
  ends?: string;
  /** Who and where it is for (packages/core/scope.ts): its planets, sides and levels. Unset: everyone, everywhere. */
  scope?: Scope;
  created: string;
  updated: string;
  version: number;
}

export const ARC_STATES = ["running", "suspended", "ended", "cancelled"] as const;
export type ArcState = (typeof ARC_STATES)[number];

/** An arc in motion. The arc itself is the content with the same id (kind `arc`). */
export interface ArcRun {
  arc: string;
  state: ArcState;
  /** The current phase, counted from 0. */
  phase: number;
  /** When the current phase began (ISO). Moved forward by the length of a suspension. */
  phaseStarted: string;
  /** What has been counted in the current phase. */
  count: number;
  started: string;
  updated: string;
  suspendedAt?: string;
  ended?: string;
  /** How it ended (migration 19): last_phase, expired, event, cancelled, out_of_canon. Unset for a run that ended before it. */
  endCause?: string;
  /** The id of the outcome it ended with, when the arc names outcomes (migration 19). */
  outcome?: string;
  /**
   * Who paused a suspended run (migration 20): `person` (a person or an agent, by the tool), `stop`
   * (Stop everything) or `rule` (the schedule's hold). A run suspended before it has none, and is
   * treated as a person's pause: never resumed by a rule.
   */
  suspendedBy?: string;
}

import type { Feedback, FeedbackState } from "./feedback.js";
import type { Lesson, LessonState } from "./lessons.js";
import type { Proposal, ProposalKind, ProposalState, ReviewRun, ReviewScope, ReviewState } from "./proposals.js";
import type { NoteSource, PlayerNote } from "./notes.js";

/** One version of an editable prompt (migration 24, issue #144). */
export interface PromptVersion {
  slot: string;
  version: number;
  text: string;
  /** The hash of the built-in text it was made from. */
  baseHash: string;
  by: string;
  created: string;
  why?: string;
  /** The proposal it came from, when one did (a later slice). */
  proposal?: number;
}

export const ARC_SCHEDULE_STATES = ["armed", "started", "missed", "disarmed"] as const;
export type ArcScheduleState = (typeof ARC_SCHEDULE_STATES)[number];

/** An arc's place on the roadmap (migration 20): armed by a person, and what the schedule made of it. */
export interface ArcSchedule {
  arc: string;
  state: ArcScheduleState;
  armedBy?: string;
  armedAt?: string;
  /** The content's version when it was armed. */
  armedVersion?: number;
  /** One line: why it waits, why it was missed, or how it started. Written when it changes. */
  status: string;
  /** Since when each timed requirement has held (ms), by its key: JSON. */
  metSince: string;
  updated: string;
}

/** wanted: to be put in the game; applied: it is there; failed: the game refused it; removed: taken out again. */
export type WorldState = "wanted" | "applied" | "failed" | "removed";

/**
 * Something the game master put into the world for everyone: a character who stands in a town, an
 * object, a push on a region's war score. The game keeps none of them over a restart; this row is
 * the memory they are put back from.
 */
export interface WorldChange {
  id: string;
  /** Unique: an arc's change is `<arc>:<phase>:<n>`, one placed by hand is its own id. */
  key: string;
  /** The arc and phase (from 0) it belongs to. Neither: placed by hand, and it stays until removed. */
  arc?: string;
  phase?: number;
  kind: string;
  /** What to place and where (JSON). */
  spec: string;
  state: WorldState;
  /** The game's object ids for it (JSON list). They are only good for the game start in `boot`. */
  objects: string;
  /** Which start of the game the objects belong to. */
  boot?: string;
  /** What the game said the last time it was applied or removed. */
  result?: string;
  created: string;
  updated: string;
}

/** One line of the ledger: a player took part in a phase of an arc. */
export interface Participation {
  ts: string;
  player: string;
  arc: string;
  /** The phase it happened in, counted from 0. */
  phase: number;
  /** counted (added to the phase's count), quest (completed a quest written for the arc), credit (named by an agent or a person). */
  what: string;
  amount: number;
  text: string;
}

/**
 * A theme's record (issue #486, packages/core/themes.ts): the person's switch, and the turn the clock last saw. Whether
 * a theme is in force is computed on each read and kept nowhere; this is what is not in the entry: On and Off (a
 * person's yes for the clock: a save of the entry would be a new version), and what the clock last wrote of it, so
 * that each turn is one line in the activity and one headline. A theme with no row is switched on and was never
 * seen in force.
 */
export interface ThemeTurn {
  /** The theme's id in the lore. */
  theme: string;
  /** The person's switch. Off: out of force at once, whatever its time says; its time and its text are kept. */
  on: boolean;
  switchedBy?: string;
  switchedAt?: string;
  /** What the clock last saw: in force, or out of it. */
  force: "in" | "out";
  /** When the clock saw it turn. */
  since?: string;
  /** What turned it, in a word: THEME_CAUSES of themes.ts. */
  cause?: string;
  /** The same in a sentence, as the activity has it. */
  why?: string;
  updated: string;
}

/**
 * An event of the lore that counts attendance (issue #325, packages/core/attendance.ts): opened when it begins, with its
 * herald placed and its reward fixed; closed when it ends, when one payout for each account that attended is queued.
 * `waiting`: it should be open and is not, with why (`result`).
 */
export const EVENT_RUN_STATES = ["waiting", "open", "closed"] as const;
export type EventRunState = (typeof EVENT_RUN_STATES)[number];

export interface EventRun {
  /** The event's id in the lore. */
  event: string;
  state: EventRunState;
  /** The herald's world change id. */
  herald?: string;
  /** The reward fixed when it opened, as JSON ({kind, name, count}): every attendee gets exactly this. */
  reward: string;
  /** The rule fixed when it opened, as JSON ({minutes, word?}). */
  rule: string;
  opened?: string;
  closed?: string;
  /** The start of the game the open presences belong to, and the last time that start was seen up. */
  boot?: string;
  alive?: string;
  /** What the close did, or why it waits. */
  result?: string;
  updated: string;
}

/**
 * One character at an event: the time spent within reach of its herald, and whether they said its word. The account is
 * a keyed hash of the game's station id, never the id itself (attendance.ts `accountKey`), and never shown.
 */
export interface Attendance {
  event: string;
  /** The character's first name, lower case. */
  player: string;
  /** The character's object id, as the game wrote it: what the account is read by. */
  oid?: string;
  account?: string;
  /** When the open presence began; unset while they are away. */
  since?: string;
  /** Seconds within reach, of presences already closed. */
  seconds: number;
  said: boolean;
  first: string;
  last: string;
  /** This character is the one its account is paid through. */
  paid: boolean;
}

/** What a player is owed for a phase they took part in. Paid when they are next online. */
export interface Payout {
  n: number;
  player: string;
  arc: string;
  phase: number;
  /** The phase's rewards, as JSON. */
  rewards: string;
  created: string;
  paid?: string;
  /** What was granted, or why not. */
  result?: string;
}

export const NEWS_SOURCES = ["arc", "story", "operator", "agent", "resources", "theme"] as const;
export type NewsSource = (typeof NEWS_SOURCES)[number];
/** published: in the edition until it expires. waiting: written, not yet approved by a person. removed: taken out by a person or an agent. */
export const NEWS_STATES = ["published", "waiting", "removed"] as const;
export type NewsState = (typeof NEWS_STATES)[number];

/** One headline of the server's news: a sentence or two about something that happened. */
export interface Headline {
  id: string;
  created: string;
  updated: string;
  /** One line of up to 200 characters. */
  text: string;
  /** The planet it is news on; empty for everywhere. */
  planet: string;
  sourceKind: NewsSource;
  /** The arc's or the story's id; empty for a headline a person or an agent wrote. */
  sourceId: string;
  /** What a rule-made headline is about (`<arc>:<phase>:end`): the same thing is never news twice. Empty otherwise. */
  key: string;
  state: NewsState;
  /** When it stops being news (ISO). */
  expires: string;
}

export interface ArcLogEntry {
  ts: string;
  kind: string;
  text: string;
}

/**
 * waiting: a person has not decided. approved: a person said yes and the call is running.
 * done, failed: it ran, and that is how it ended. refused, expired: it never ran.
 */
export const APPROVAL_STATES = ["waiting", "approved", "refused", "expired", "done", "failed"] as const;
export type ApprovalState = (typeof APPROVAL_STATES)[number];

/** A tool call that waits, or waited, for a person: the service keeps it and runs it only after their yes. */
export interface Approval {
  /** A small number, counted up: what an agent and a person call it by. */
  id: number;
  created: string;
  /** Who asked: the role the connection held and the client's own name. */
  role: string;
  client: string;
  /** The agent that asked (its id), when the call came with an agent's token. */
  agent?: string;
  /** That agent's name, and when its token was withdrawn, if it was. Read from the agents. */
  agentName?: string;
  agentWithdrawn?: string;
  tool: string;
  /** The arguments exactly as they were sent (JSON). An approved call runs with these and no others. */
  args: string;
  /** Why it needs a person. */
  reason: string;
  state: ApprovalState;
  decidedBy?: string;
  decidedAt?: string;
  /** What the call answered when it ran, or why it was refused. */
  result?: string;
  /** A waiting approval is not run after this time (ISO). */
  expires: string;
  updated: string;
  /**
   * Set when this is the approval of a support ticket's plan and not of one call: `args` then holds
   * the ticket's number and the plan's calls (it is read from them), and approving it runs nothing
   * by itself. The ticket's agent runs the calls, one at a time and exactly as they stand here
   * (ticket action=act).
   */
  ticket?: number;
  /** `autonomy`: nobody was asked; the call ran by its mode's autonomy (packages/core/autonomy.ts). Unset: a person decided, or it waits. */
  how?: "autonomy";
  /** The turn of this application's runner it was asked in: a person's decision starts a turn in that turn's lane (issue #211). */
  turn?: number;
}

/** A call as its approvals are found: its role, tool and agent. */
export interface ApprovalOfCall {
  role: string;
  tool: string;
  agent?: string;
}

/** What `approvalsOfCall` may do to the approvals of one call, inside its lock. */
export interface ApprovalTx {
  of(call: ApprovalOfCall, states: readonly ApprovalState[]): Promise<Approval[]>;
  get(id: number): Promise<Approval | undefined>;
  /** How many of a role's approvals wait. */
  waiting(role: string): Promise<number>;
  /** A new waiting approval. */
  add(a: Pick<Approval, "role" | "client" | "agent" | "tool" | "args" | "reason" | "expires" | "turn">, now: string): Promise<Approval>;
  /** As `Store.closeApproval`: waiting to expired, decided by `by`, with `result`; false when it was not waiting. */
  close(id: number, by: string, result: string, now: string): Promise<boolean>;
  /** One that `by` closed with exactly `was`: its result now says `result`. False when it is not that any more. */
  reword(id: number, by: string, was: string, result: string, now: string): Promise<boolean>;
  /** One that `by` closed with exactly `was` waits again, as it was. False when it is not that any more. */
  reopen(id: number, by: string, was: string, now: string): Promise<boolean>;
}

/** Which approvals to list. `unasked`: true, only the calls that ran without asking; false, none of them. `since`: created at or after (ISO). */
export interface ApprovalFilter {
  states?: readonly ApprovalState[];
  role?: string;
  limit?: number;
  unasked?: boolean;
  since?: string;
}

/**
 * promised: a reward of a quest that is in a player's journal and not finished. given: it reached
 * the game. dropped: it never did (the quest was abandoned, the game refused the grant).
 */
export const GIFT_STATES = ["promised", "given", "dropped"] as const;
export type GiftState = (typeof GIFT_STATES)[number];
/** Where a gift came from: a tool call, a quest's reward, a phase of an arc, an event's attendance (its id in `arc`). */
export const GIFT_SOURCES = ["tool", "quest", "arc", "event"] as const;
export type GiftSource = (typeof GIFT_SOURCES)[number];

/** One thing the game master gave a character, or promised as a quest's reward. */
export interface Gift {
  n: number;
  /** When it was given; for a promise, when it was promised. */
  ts: string;
  /** Who gave it: the role the connection held and the client's own name. "service" for the service's own payouts. */
  role: string;
  client: string;
  /** The agent that gave it (its id), when the call came with an agent's token. */
  agent?: string;
  /** That agent's name. Read from the agents. */
  agentName?: string;
  /** The person who stood behind it: the operator acting themselves, or whoever approved the call. */
  person?: string;
  player: string;
  /** credits, xp, static_item, template, skill, buff, frog. */
  kind: string;
  name?: string;
  /** The amount of credits or experience, or the number of objects. */
  amount: number;
  /** In credits' worth, which the budgets count (packages/core/budget.ts `creditValue`). */
  value: number;
  source: GiftSource;
  /** The story it was given in, the arc and phase (from 0) it was given for. */
  story?: string;
  arc?: string;
  phase?: number;
  /** What it belongs to in the store: `chronicle:<object id>` for a quest's reward. */
  ref?: string;
  /** The approval that released it, when a person approved the call. */
  approval?: number;
  state: GiftState;
  /** One line for a person: the quest's title, the phase. */
  text: string;
}

export interface GiftFilter {
  since?: string;
  player?: string;
  role?: string;
  client?: string;
  /** An agent's id: what came with that agent's token. `null`: only what came with no agent's token. */
  agent?: string | null;
  arc?: string;
  ref?: string;
  /** Default: promised and given, which is what a budget counts. */
  states?: readonly GiftState[];
  limit?: number;
}

/**
 * An agent: a name, one role, and at most one connection key (a token). The product defines one
 * agent for each mode (`defined`, agents.ts); others are agents a person made by hand. The key
 * itself is never kept, only its SHA-256 (`AgentToken.tokenHash`), so nothing read from the
 * store can be used to connect.
 */
export interface Agent {
  /** `a-` and eight characters: what the log, the approvals and the gifts name it by. */
  id: string;
  /** Its name, such as "Support", or what a person called one they made, such as "Holocron for players". */
  name: string;
  role: string;
  created: string;
  /** The mode of an agent the product defines; absent for one made by hand. */
  defined?: string;
  /** Whether it has a connection key made on the Agents page. */
  keyed: boolean;
  /** When it was switched off, and by whom. An agent that is off is refused, whatever key it comes with. */
  off?: string;
  offBy?: string;
  /** The last time a request came with its token, to the minute. */
  lastUsed?: string;
  /** When its token was withdrawn. A withdrawn agent stays, so that the log can still name it. */
  revoked?: string;
}

/** What a request's token is compared with: an agent that is not withdrawn, and the hash of its token. */
export interface AgentToken {
  id: string;
  name: string;
  role: string;
  tokenHash: string;
  off?: string;
}

/** What `token_hash` holds for an agent with no connection key: it is no hash, so no token matches it. */
export const NO_KEY = "none:";

export const AGENT_ID = /^a-[a-z0-9]{8}$/;

export const STORY_OPEN_MAX = 5;
export const STORY_BRIEF_MAX = 4000;
export const STORY_NOTE_MAX = 1000;
/** A story record's id: 3 to 60 characters, the length `doWake` accepts (`script/gm/gm_bridge.java`). */
export const STORY_ID = /^[a-z0-9-]{3,60}$/;
/** Longest result and argument text kept per call. */
export const CALL_TEXT_MAX = 4000;

export interface StoreDump {
  stories: Story[];
  notes: Array<StoryNote & { story: string }>;
  calls: ToolCall[];
}

export interface CallFilter {
  tool?: string;
  role?: string;
  /** An agent's id. */
  agent?: string;
  story?: string;
  player?: string;
  errorsOnly?: boolean;
  /** ISO time: only calls at or after it. */
  since?: string;
  /** Only calls with a number above this. */
  afterN?: number;
  /** Only calls that belong to this support ticket. */
  ticket?: number;
  /** Only calls made in this turn of the runner. */
  turn?: number;
  /** Only calls made in one of these turns. */
  turns?: readonly number[];
  limit?: number;
}

/**
 * What a page of a list is asked for (issue #455). The service pages the records that grow with the game's
 * traffic (calls, events, turns, tells, gifts): the page of the web application asks for one page of rows, and
 * the text filter, the selects and the sort are applied to the whole record, never to the rows already read.
 */
export interface PageAsk {
  /** Rows to skip. Past the end, the last page is given. */
  offset: number;
  /** Rows a page: 1 to `PAGE_LIMIT_MAX`. */
  limit: number;
  /** The text filter: every word must be in the row, whatever its case. */
  q?: string;
  /** One of the sorts the list offers, by its id. Without it: newest first. */
  sort?: { by: string; dir: "asc" | "desc" };
  /** A row's number: the page that row is on is given, whatever `offset` says. Only in the order by number, and only when the filters leave the row in. */
  at?: number;
}

/** The most rows one page holds. */
export const PAGE_LIMIT_MAX = 100;
/** The longest text filter, and how many of its words are looked for. */
export const PAGE_TEXT_MAX = 100;
export const PAGE_WORDS_MAX = 8;

/** One page: its rows, the offset they start at (the one asked for, or the last page's), how many rows the filters leave, and how many there are without them. */
export interface Paged<T> {
  rows: T[];
  offset: number;
  matched: number;
  total: number;
}

/** A choice of a select filter: a value the whole record has, how many rows have it, and its word when the store knows one (an agent's name). */
export interface Choice {
  value: string;
  count: number;
  word?: string;
}

/** The sorts each paged list offers. The first is its order when none is chosen, newest first. */
export const CALL_SORTS = ["when", "tool", "took", "for"] as const;
export const EVENT_SORTS = ["when", "type", "character", "scene"] as const;
export const TURN_SORTS = ["when"] as const;
export const TELL_SORTS = ["when", "from", "to"] as const;
export const GIFT_SORTS = ["when", "to", "worth"] as const;
export const APPROVAL_SORTS = ["no", "when"] as const;
export const LEDGER_SORTS = ["when", "character", "counted", "phase"] as const;

/** Where a line of the ledger's payout stands (issue #489): no payout, owed at the next login, paid, paid cut to the reward table, not paid over the arc's budget, or a payout that had a problem. */
export const LEDGER_PAID = ["none", "owed", "paid", "cut", "over", "problem"] as const;
export type LedgerPaid = (typeof LEDGER_PAID)[number];

/** What a page of an arc's ledger is asked within: the arc, a character. */
export interface LedgerFilter {
  arc?: string;
  player?: string;
}

/** What narrows a page of the ledger beside the text: the phase (counted from 0), where its payout stands. */
export interface LedgerNarrow {
  phase?: number;
  paid?: LedgerPaid;
}

/** One character in one phase of an arc's ledger, its lines added up, with the payout it is owed (issue #489). */
export interface LedgerLine {
  /** The number of its newest line: the row's own number in the order by time. */
  n: number;
  arc: string;
  /** Counted from 0. */
  phase: number;
  player: string;
  /** What was counted for them, added up. */
  amount: number;
  /** How many lines of the ledger. */
  entries: number;
  /** The time of the newest. */
  ts: string;
  /** The newest notes written with the lines, at most three. */
  notes: string[];
  paid: LedgerPaid;
  payout?: { rewards: string; paid?: string; result?: string };
}

/** What narrows a page of calls beside the text: who made it (an agent's id, or the role of a call no agent's key came with), the tool, how it ended. */
export interface CallNarrow {
  who?: string;
  tool?: string;
  result?: "ok" | "failed";
}

/** What narrows a page of approvals beside the text: who asked (as `CallNarrow.who`), the tool, and how it ended (its state). */
export interface ApprovalNarrow {
  who?: string;
  tool?: string;
  ended?: ApprovalState;
}

/** What narrows a page of gifts beside the text: where it came from, and how it stands. */
export interface GiftNarrow {
  source?: GiftSource;
  state?: GiftState;
}

/** Character names are stored lower-case, as the tools take them. */
export const playerKey = (name: string | undefined): string | undefined => (name ? name.trim().toLowerCase() : undefined);

/** One reading of the game's resources (packages/core/resources.ts). Only the newest keeps its `data`. */
export interface ResourceReadingRow {
  n: number;
  /** When the service read it. */
  ts: string;
  /** The game's clock at its last save, in seconds. */
  gameTime: number;
  /** Seconds between the game's last save and the reading; undefined when the game never wrote one. */
  saveAge?: number;
  /** How many live types it held. */
  types: number;
  /** The whole reading as JSON; "" for every reading but the newest. */
  data: string;
}

/** What was offered for one resource type at a reading. A row is written when it differs from the type's last one. */
export interface ResourcePrice {
  ts: string;
  /** The type's name. */
  resource: string;
  class: string;
  /** Listings; null when fewer than three sellers stood behind the numbers; 0 when nothing was on offer any more. */
  lots: number | null;
  low?: number;
  median?: number;
  high?: number;
}

/** Something that changed between two readings: a type arrived or ended, a price moved. */
export interface ResourceChangeRow {
  n: number;
  ts: string;
  kind: string;
  resource: string;
  class: string;
  /** The planets, joined with commas. */
  planets: string;
  /** The change itself as JSON (ResourceChange in resources.ts). */
  data: string;
}

export interface Store {
  /** "postgres", "sqlite" or "memory". */
  readonly kind: string;
  /** For people: the file, or the database host and name without credentials. */
  readonly where: string;
  openStory(story: { id: string; player: string; title: string; brief: string }, now: string): Promise<Story>;
  getStory(id: string): Promise<Story | undefined>;
  /** Archived stories are left out, unless `archived` is "with" (them too) or "only". The latest activity first: 50 of them, or `limit` up to 500. */
  listStories(filter: { player?: string; status?: "open" | "closed"; archived?: "with" | "only"; limit?: number }): Promise<Array<Story & { notes: number; lastNote?: string }>>;
  setBrief(id: string, brief: string, now: string): Promise<void>;
  addNote(id: string, kind: string, text: string, now: string): Promise<void>;
  notes(id: string, last: number): Promise<StoryNote[]>;
  closeStory(id: string, now: string, result?: StoryResult): Promise<void>;
  /** Put a closed story away, or bring it back. */
  archiveStory(id: string, archived: boolean, now: string): Promise<void>;
  countOpen(player: string): Promise<number>;
  storyRunData(id: string): Promise<string | undefined>;
  saveStoryRun(run: StoryRunRow, data: string): Promise<void>;
  hasStoryStart(start: StoryStartMatch, now: string): Promise<boolean>;
  /** Create the run and attach its still-valid reservation in the same write. */
  admitStoryRun(run: StoryRunRow, data: string, start: StoryStartMatch, now: string): Promise<boolean>;
  activeStoryRuns(player?: string, plan?: string): Promise<string[]>;
  queuedStoryStarts(player?: string, after?: string): Promise<StoryStart[]>;
  reserveStoryStart(start: StoryStart, limits?: StoryStartLimits): Promise<boolean>;
  useStoryReservation(story: string, value: number): Promise<void>;
  /** What a story run's reservation still holds, in credits' worth (#392): 0 when it has none. */
  storyReservation(story: string): Promise<number>;
  dropStoryStart(player: string, plan: string, offer?: string): Promise<boolean>;
  resizeStoryStart(queued: StoryStart, start: StoryStart, limits: StoryStartLimits): Promise<boolean>;
  sweepStoryOffers(now: string): Promise<void>;
  budgetGiftAmounts(f: BudgetFilter, now: string): Promise<BudgetGiftAmounts>;
  budgetGiftGroups(since: string, now: string): Promise<BudgetGiftGroup[]>;
  budgetGiftSum(f: Pick<GiftFilter, "player" | "agent" | "role" | "client" | "arc" | "since">, except?: StoryStartKey, now?: string): Promise<number>;
  recordCall(call: ToolCall): Promise<void>;
  /** Newest first. */
  calls(filter: CallFilter): Promise<ToolCall[]>;
  /** One page of the calls `scope` leaves (issue #455): `narrow` and the text are the list's own filters, counted apart from the scope. */
  callsPage(scope: CallFilter, narrow: CallNarrow, ask: PageAsk): Promise<Paged<ToolCall>>;
  /** The choices of the calls' selects, counted over every call `scope` leaves. */
  callChoices(scope: CallFilter): Promise<{ who: Choice[]; tool: Choice[]; result: Choice[] }>;
  /** Create a piece of content as a draft, or write a new version of an existing one (its state is kept). */
  saveContent(c: Omit<Content, "state" | "created" | "updated" | "version">, by: string, now: string): Promise<Content>;
  getContent(id: string): Promise<Content | undefined>;
  listContent(filter: { kind?: ContentKind; states?: readonly ContentState[] }): Promise<Content[]>;
  setContentState(id: string, state: ContentState, by: string, now: string): Promise<void>;
  /**
   * Move an entry from the state it was read in to another, in one statement, and answer whether it moved. For a move
   * decided from a read with nobody there (the clock ends an event whose time is over, #495): of two processes that
   * share the store one writes, and an entry a person moved meanwhile is left as they put it.
   */
  moveContentState(id: string, from: ContentState, to: ContentState, by: string, now: string): Promise<boolean>;
  /** Earlier versions and state changes, newest first. */
  contentHistory(id: string): Promise<Array<{ ts: string; who: string; what: string; title: string; text: string }>>;
  /** Start a run of an arc at its first phase. One run per arc. */
  startArcRun(arc: string, now: string): Promise<ArcRun>;
  getArcRun(arc: string): Promise<ArcRun | undefined>;
  /** Newest first; all states unless some are named. */
  listArcRuns(states?: readonly ArcState[]): Promise<ArcRun[]>;
  arcRunsNamingStory(plan: string): Promise<ArcRun[]>;
  updateArcRun(arc: string, change: Partial<Pick<ArcRun, "state" | "phase" | "phaseStarted" | "count" | "ended" | "endCause" | "outcome">> & { suspendedAt?: string | null; suspendedBy?: string | null }, now: string): Promise<void>;
  /** An arc's place on the roadmap; undefined when it was never armed. */
  getArcSchedule(arc: string): Promise<ArcSchedule | undefined>;
  /** Every arc's place on the roadmap, or those in the states named; the earliest armed first. */
  listArcSchedules(states?: readonly ArcScheduleState[]): Promise<ArcSchedule[]>;
  /** Write an arc's place on the roadmap whole (one row per arc). */
  putArcSchedule(row: ArcSchedule): Promise<void>;
  /** A slot's prompt versions, newest first. */
  promptVersions(slot: string): Promise<PromptVersion[]>;
  getPromptVersion(slot: string, version: number): Promise<PromptVersion | undefined>;
  /** Keep a new version of a slot's prompt, numbered after its newest. */
  addPromptVersion(v: Omit<PromptVersion, "version" | "created">, now: string): Promise<PromptVersion>;
  /** One person's feedback on one subject: written again, it keeps its number and its state. */
  saveFeedback(f: Omit<Feedback, "n" | "ts" | "updated" | "state">, now: string): Promise<Feedback>;
  getFeedback(n: number): Promise<Feedback | undefined>;
  /** Newest first. */
  listFeedback(filter?: { states?: readonly FeedbackState[]; kind?: string; subject?: string; limit?: number }): Promise<Feedback[]>;
  setFeedbackState(n: number, state: FeedbackState, now: string): Promise<void>;
  /** A person removes it; false when there was none. */
  deleteFeedback(n: number): Promise<boolean>;
  addLesson(l: Pick<Lesson, "text" | "scope" | "source" | "proposal" | "feedback" | "by">, now: string): Promise<Lesson>;
  getLesson(n: number): Promise<Lesson | undefined>;
  /** Oldest first. */
  listLessons(filter?: { states?: readonly LessonState[]; scopes?: readonly string[] }): Promise<Lesson[]>;
  setLessonState(n: number, state: LessonState, by: string, now: string): Promise<void>;
  /** Count one more run each was given to. */
  countGiven(ns: readonly number[]): Promise<void>;
  /** A proposal the review job (or a person) drafted (#144, slice 7). */
  addProposal(p: Pick<Proposal, "kind" | "scope" | "text" | "title" | "base" | "why" | "feedback" | "run" | "by">, now: string): Promise<Proposal>;
  getProposal(n: number): Promise<Proposal | undefined>;
  /** Newest first. */
  listProposals(filter?: { states?: readonly ProposalState[]; kind?: ProposalKind; run?: number; limit?: number }): Promise<Proposal[]>;
  /** A draft decided: approved (with what it became), dismissed (with why) or stale. False when it was not a draft. */
  decideProposal(n: number, state: Exclude<ProposalState, "draft">, by: string, now: string, o?: { why?: string; result?: string }): Promise<boolean>;
  /** The address of the issue a person filed from an approved draft. */
  setProposalResult(n: number, result: string): Promise<void>;
  /** A run of the review job, queued. */
  addReviewRun(r: { scope: ReviewScope; by: string }, now: string): Promise<ReviewRun>;
  getReviewRun(n: number): Promise<ReviewRun | undefined>;
  /** Newest first. */
  listReviewRuns(filter?: { states?: readonly ReviewState[]; limit?: number }): Promise<ReviewRun[]>;
  /** The oldest queued run, now running with this token's hash until `expires`; undefined when none waits. */
  claimReviewRun(tokenHash: string, expires: string, now: string, ran: { prompt?: string; lessons?: number[] }): Promise<ReviewRun | undefined>;
  /** The running run a token opens, with when the token dies. */
  reviewRunByToken(tokenHash: string): Promise<(ReviewRun & { expires: string }) | undefined>;
  /** A running (or queued) run ends; its token dies with it. False when it had ended already. */
  endReviewRun(n: number, state: Exclude<ReviewState, "queued" | "running">, now: string, o?: Pick<ReviewRun, "summary" | "tokensIn" | "tokensOut" | "model" | "cost">): Promise<boolean>;
  /** Notes about a player (issue #217): one character's, for one name or every name, oldest first. */
  playerNotes(filter: { player?: string; name?: string }): Promise<PlayerNote[]>;
  getPlayerNote(n: number): Promise<PlayerNote | undefined>;
  addPlayerNote(x: { player: string; name: string; text: string; source: NoteSource; by: string; turn?: number }, now: string): Promise<PlayerNote>;
  /** A note's new text, and who wrote it; undefined when there is no such note. */
  editPlayerNote(n: number, text: string, by: string, source: NoteSource, now: string): Promise<PlayerNote | undefined>;
  /** False when there was none. */
  deletePlayerNote(n: number): Promise<boolean>;
  /** A kept conversation's bytes (issue #217): what the Studio's Strands storage wrote under a key. */
  putSessionBlob(b: { key: string; session: string; name: string; player: string; agent: string; data: string }, now: string): Promise<void>;
  getSessionBlob(key: string): Promise<string | undefined>;
  /** The keys under a prefix, A to Z, as Strands' storage lists them. */
  sessionKeys(prefix: string): Promise<string[]>;
  deleteSessionBlob(key: string): Promise<void>;
  /** The kept conversations, newest first, without their bytes: one character's, one name's, or all. */
  sessions(filter: { player?: string; name?: string }): Promise<Array<{ key: string; session: string; name: string; player: string; agent: string; size: number; updated: string }>>;
  /** Forget conversations: one session's, one character's, one name's. How many rows went. */
  forgetSessions(filter: { session?: string; player?: string; name?: string; before?: string }): Promise<number>;
  addArcLog(arc: string, kind: string, text: string, now: string): Promise<void>;
  /** The newest `last` entries, oldest first. */
  arcLog(arc: string, last: number): Promise<ArcLogEntry[]>;
  /** Add a world change. False when one with its key is already there (and not removed). */
  addWorldChange(c: Pick<WorldChange, "id" | "key" | "arc" | "phase" | "kind" | "spec">, now: string): Promise<boolean>;
  getWorldChange(id: string): Promise<WorldChange | undefined>;
  /** Oldest first; with `newest`, the last changed first. Without states: every change that is not removed. */
  worldChanges(filter?: { arc?: string; states?: readonly WorldState[]; limit?: number; newest?: boolean }): Promise<WorldChange[]>;
  updateWorldChange(id: string, change: { state?: WorldState; objects?: string; boot?: string | null; result?: string }, now: string): Promise<void>;
  addParticipation(p: Participation): Promise<void>;
  /** Newest first. */
  participation(filter: { arc?: string; phase?: number; player?: string; limit?: number }): Promise<Participation[]>;
  /** Every character in one phase of an arc's ledger, once each, however many lines they have (the ledger page's grouping; no row cap). */
  ledgerPlayers(arc: string, phase: number): Promise<string[]>;
  /** One page of an arc's ledger (issue #489): a row for each character in each phase, with its payout. */
  ledgerPage(scope: LedgerFilter, narrow: LedgerNarrow, ask: PageAsk): Promise<Paged<LedgerLine>>;
  /** The phases (counted from 1, as a person counts them) and the payouts' states, counted over the arc's ledger. */
  ledgerChoices(scope: LedgerFilter): Promise<{ phase: Choice[]; paid: Choice[] }>;
  /** Queue a payout; one per player, arc and phase. False when it was already there. */
  addPayout(p: { player: string; arc: string; phase: number; rewards: string }, now: string): Promise<boolean>;
  /** Oldest first. */
  payouts(filter: { player?: string; arc?: string; pending?: boolean; limit?: number }): Promise<Payout[]>;
  markPayoutPaid(n: number, result: string, now: string): Promise<void>;
  /**
   * Close a pending payout with what became of it, only while it is still pending (#392): one store step, so of two
   * services that read it pending, one closes it and the other is told it did not. Inside `atomically`, the payout's
   * obligations are written in the same step.
   */
  closePayout(n: number, result: string, now: string): Promise<boolean>;
  /** An event's run (#325); undefined before it was ever opened. */
  getEventRun(event: string): Promise<EventRun | undefined>;
  /** Every event run, or those in these states; the most recently changed first. */
  eventRuns(filter?: { states?: readonly EventRunState[]; limit?: number }): Promise<EventRun[]>;
  /** Write an event's run whole: inserted the first time, replaced after. */
  putEventRun(run: Omit<EventRun, "updated">, now: string): Promise<void>;
  /** Every theme's record (#486): its switch and the turn the clock last saw. A theme never switched and never seen in force has none. */
  themeTurns(): Promise<ThemeTurn[]>;
  /** A person's switch of a theme: On or Off, with who and when. What the clock last saw is left as it is. */
  switchTheme(theme: string, on: boolean, by: string, now: string): Promise<ThemeTurn>;
  /**
   * The clock saw a theme turn: written only while the record still says `from`, so two clocks in one minute write
   * one turn (one line in the activity, one headline). Answers whether it wrote.
   */
  turnTheme(theme: string, from: ThemeTurn["force"], to: ThemeTurn["force"], cause: string, why: string, now: string): Promise<boolean>;
  /** Why a theme that stays out of force is out now, when that changed (it was switched on out of season): no turn, no line. */
  noteTheme(theme: string, cause: string, why: string, now: string): Promise<void>;
  /** The characters at an event, first seen first. */
  attendance(event: string): Promise<Attendance[]>;
  /** The characters whose presence is open, at every event, or for one character. */
  openPresences(player?: string): Promise<Attendance[]>;
  /** Write one character's row at an event whole: inserted the first time, replaced after. */
  putAttendance(row: Attendance): Promise<void>;
  /** Add a headline. False when it has a key and a headline with that key was already written (whatever became of it). */
  addNews(h: Pick<Headline, "id" | "text" | "planet" | "sourceKind" | "sourceId" | "expires"> & { key?: string; state?: NewsState }, now: string): Promise<boolean>;
  getNews(id: string): Promise<Headline | undefined>;
  /** Newest first. Without states: every headline that is not removed. */
  listNews(filter?: { states?: readonly NewsState[]; limit?: number }): Promise<Headline[]>;
  updateNews(id: string, change: Partial<Pick<Headline, "text" | "planet" | "expires" | "state">>, now: string): Promise<void>;
  addEvents(events: ReadonlyArray<Omit<GameEvent, "n">>): Promise<void>;
  events(filter: EventFilter): Promise<GameEvent[]>;
  /** One page of the events `scope` leaves (issue #455). */
  eventsPage(scope: EventFilter, narrow: { type?: string }, ask: PageAsk): Promise<Paged<GameEvent>>;
  eventChoices(scope: EventFilter): Promise<{ type: Choice[] }>;
  /**
   * Keep a call that needs a person. It is `waiting`, unless `decided` says a person already stood
   * behind it (the operator's own call): then it is recorded as it ended.
   */
  addApproval(a: Pick<Approval, "role" | "client" | "agent" | "tool" | "args" | "reason" | "expires" | "turn">, now: string, decided?: { state: "done" | "failed"; by: string; result: string; how?: "autonomy" }): Promise<Approval>;
  getApproval(id: number): Promise<Approval | undefined>;
  /** Newest first. */
  approvals(filter?: ApprovalFilter): Promise<Approval[]>;
  /** One page of the approvals `scope` leaves (issue #465), as `callsPage`: what was decided, or what ran without asking. */
  approvalsPage(scope: ApprovalFilter, narrow: ApprovalNarrow, ask: PageAsk): Promise<Paged<Approval>>;
  approvalChoices(scope: ApprovalFilter): Promise<{ who: Choice[]; tool: Choice[]; ended: Choice[] }>;
  /** A person's decision on a waiting approval. False when it was not waiting any more: then nothing changed. */
  decideApproval(id: number, state: "approved" | "refused", by: string, now: string, result?: string): Promise<boolean>;
  /** How an approved call ended. */
  finishApproval(id: number, state: "done" | "failed", result: string, now: string): Promise<void>;
  /** Waiting approvals whose time is over become `expired`. Returns how many. */
  expireApprovals(now: string): Promise<number>;
  /**
   * A waiting approval the service closes before its time, with why (the rules that asked for it no longer apply): it
   * becomes `expired`, decided by `by`, and never runs. False when it was not waiting any more: then nothing changed.
   */
  closeApproval(id: number, by: string, result: string, now: string): Promise<boolean>;
  /** The approvals of one call's role, tool and agent (none: a key of the configuration) in these states, newest first. Its arguments are matched by the caller. */
  callApprovals(call: ApprovalOfCall, states: readonly ApprovalState[]): Promise<Approval[]>;
  /**
   * Work on the approvals of one call alone (`key` names the call: approvals.ts `callKey`): on PostgreSQL in one
   * transaction under a lock of that call that every other such work waits for; on SQLite one such work at a time. What
   * it reads and writes through `tx` cannot interleave with another call's same work; a person's decision
   * (`decideApproval`) is not under the lock, and every write of `tx` is conditional on the state it read.
   */
  approvalsOfCall<T>(key: string, work: (tx: ApprovalTx) => Promise<T>): Promise<T>;
  /** Approved calls that never reported an end (the service stopped while one ran) become `failed`. Returns how many. */
  failInterruptedApprovals(now: string, result: string): Promise<number>;
  /** Open a support ticket: it is `raised`. */
  addTicket(t: Pick<Ticket, "player" | "words" | "role" | "client">, now: string): Promise<Ticket>;
  getTicket(id: number): Promise<Ticket | undefined>;
  /** Newest first. `open`: true for every ticket that is not closed, false for the closed ones. */
  tickets(filter?: { states?: readonly TicketState[]; open?: boolean; player?: string; limit?: number }): Promise<Ticket[]>;
  /**
   * Write what a move changed (packages/core/ticket.ts decides the moves). `mark`: the newest call of the activity log now.
   * Every write counts the ticket's `version` up. `was`: the version the move was decided from. The change is written only
   * while the ticket still has it, so of two moves decided from the same reading one is written and the other is not
   * (#410). False: nothing was written.
   */
  updateTicket(id: number, change: TicketChange & { mark?: number }, now: string, was?: Pick<Ticket, "version">): Promise<boolean>;
  /** Add one line to a ticket's timeline. */
  addTicketEntry(ticket: number, e: Pick<TicketEntry, "kind" | "who" | "text" | "data">, now: string): Promise<void>;
  /** A ticket's timeline, oldest first. */
  ticketEntries(ticket: number): Promise<TicketEntry[]>;
  /** Mark calls of the activity log (by their numbers) as belonging to a ticket. */
  tagCalls(ns: readonly number[], ticket: number): Promise<void>;
  /** What a person saved on a page of the web application: every setting, by its key. */
  settings(): Promise<Record<string, StoredSetting>>;
  /** Save one setting; `undefined` takes it away, and the value from the environment or the settings file stands again. */
  setSetting(key: string, value: string | undefined, by: string, now: string): Promise<void>;
  /** Save the effective rules and end the kept conversations if the decision changed them. */
  saveRules<T>(plan: (saved: Record<string, StoredSetting>) => { writes: Array<[string, string | undefined]>; changed: boolean; result: T }, by: string, now: string): Promise<T>;
  sessionRulesRevision(): Promise<string>;
  /** Record a gift, or a quest's promised reward. Returns its number. */
  addGift(g: Omit<Gift, "n">): Promise<number>;
  /**
   * What a promised gift counts as rises to `value` (#392: a loot table that can make more now than when it was promised),
   * only while it is still promised and, for each budget named, only when the rise fits in it: the character's day since
   * `since`, the arc's whole budget, and the day of whoever the promise was made for (`agentDay`): the agent whose call
   * wrote it, or the role and client of a call that named none, as `holdToBudget` counts it; a promise a person made
   * by hand, or the service's own, has no such day. One step under the same locks a story's reservation takes, so two
   * rises cannot both pass on the same room. False: not raised (it is not promised any more, or a budget has no room).
   */
  raisePromise(n: number, value: number, limits: { player?: { name: string; since: string; most: number }; arc?: { id: string; most: number }; agentDay?: { since: string; most: number } }, now: string): Promise<boolean>;
  /**
   * Work that reads and writes several rows as ONE store step (#392): everything it writes is written together, or
   * nothing is when it throws. On PostgreSQL one transaction under the locks `keys` names (the locks a story's
   * reservation and a promise's rise take: `character:<name>`, `agent:<id>`, `caller:<…>`, `arc:<id>`, and any other
   * key the work names, such as an owed reward's row), so two services on one store take turns; on SQLite one
   * transaction (`begin immediate`), while every other statement of this process waits for it. The work is given the
   * store as it is inside the step, and must use only that.
   */
  atomically<T>(keys: readonly string[], work: (tx: Store) => Promise<T>): Promise<T>;
  /** A promise was kept (given, now) or was not (dropped). */
  settleGift(n: number, state: "given" | "dropped", now: string, made?: { amount: number; value: number; text?: string }): Promise<void>;
  /** The promised rewards of this quest are not paid: the quest was abandoned. Returns how many. */
  dropPromises(ref: string, now: string): Promise<number>;
  /** Newest first. */
  gifts(filter?: GiftFilter): Promise<Gift[]>;
  /** One page of the gifts `scope` leaves (issue #455). */
  giftsPage(scope: GiftFilter, narrow: GiftNarrow, ask: PageAsk): Promise<Paged<Gift>>;
  giftChoices(scope: GiftFilter): Promise<{ source: Choice[]; state: Choice[] }>;
  /** The credits' worth of what the filter matches: what a budget has used. */
  giftSum(filter?: GiftFilter): Promise<number>;
  /** Add an agent with the hash of its token, or `NO_KEY` and its id for one with no key yet. */
  addAgent(a: Pick<Agent, "id" | "name" | "role" | "defined"> & { tokenHash: string }, now: string): Promise<Agent>;
  /** Give an agent a new key (the hash of it), or none (`NO_KEY` and its id). False when there is no such agent or it was withdrawn. */
  setAgentKey(id: string, tokenHash: string, now: string): Promise<boolean>;
  /** Switch an agent off (`off` is the time) or on (`off` null). False when there is no such agent or it was withdrawn. */
  setAgentOff(id: string, off: string | null, by: string, now: string): Promise<boolean>;
  /** Every agent, withdrawn ones too, newest first. Never the hash. */
  agents(): Promise<Agent[]>;
  getAgent(id: string): Promise<Agent | undefined>;
  /** The agents that are not withdrawn and have a key, each with the hash of it: what a request's token is compared with. */
  agentTokens(): Promise<AgentToken[]>;
  /** Withdraw an agent's token. False when there is no such agent or it was withdrawn before. */
  revokeAgent(id: string, now: string): Promise<boolean>;
  /** A request came with this agent's token. */
  touchAgent(id: string, now: string): Promise<void>;
  /** Keep a tell. Its number, or undefined when a tell with this key is already kept: the line was read before. */
  addTell(t: Omit<Tell, "n" | "answered">): Promise<number | undefined>;
  /** Newest first. */
  tells(filter?: TellFilter): Promise<Tell[]>;
  /** One page of the tells `scope` leaves (issue #455). */
  tellsPage(scope: TellFilter, ask: PageAsk): Promise<Paged<Tell>>;
  /** The sender of this tell was told why they were refused. */
  markTellAnswered(n: number, now: string): Promise<void>;
  /** When this character was last told why they were refused. */
  lastTellAnswer(from: string): Promise<string | undefined>;
  /** The names players can tell, by name. */
  tellNames(): Promise<TellName[]>;
  /** Add a name, or change the one that differs only in case. */
  saveTellName(name: TellName, by: string, now: string): Promise<TellName>;
  /** False when there is no such name. */
  removeTellName(name: string): Promise<boolean>;
  /**
   * Queue a turn in its lane. When the lane already has a queued turn, the tell is added to that one
   * (its text after a blank line) instead: everything a player wrote while they waited is answered
   * together. Returns the turn and whether it was new.
   */
  queueTurn(t: QueuedTurn, now: string): Promise<{ turn: Turn; added: boolean }>;
  /**
   * Claim the oldest queued turn whose lane has nothing running, while fewer than `running` turns
   * run, and whose mode `may` run now. It becomes `running` with the hash of its token, in one
   * statement, so that two claims never get the same turn. Undefined: nothing to claim.
   */
  claimTurn(o: { now: string; running: number; tokenHash: string; expires: (t: Turn) => string; agent: (t: Turn) => string | undefined; may: (t: Turn) => boolean }): Promise<Turn | undefined>;
  getTurn(n: number): Promise<Turn | undefined>;
  /** The running turn a token's hash belongs to; undefined for any other. */
  turnByToken(hash: string): Promise<Turn | undefined>;
  /** Newest first. */
  turns(filter?: TurnFilter): Promise<Turn[]>;
  /** One page of the turns `scope` leaves (issue #455). `ask.at`: the page a turn is on. */
  turnsPage(scope: TurnFilter, narrow: { kind?: string }, ask: PageAsk): Promise<Paged<Turn>>;
  turnChoices(scope: TurnFilter): Promise<{ kind: Choice[] }>;
  /** Count one tool call of a running turn; the count it has now. Undefined: it is not running. */
  countTurnCall(n: number): Promise<number | undefined>;
  /**
   * End a turn that is queued or running. False when it had ended already: an end is final, and the
   * first one stands. Its token dies with it.
   */
  endTurn(n: number, end: { state: TurnState; now: string; reply?: string; why?: string; tokensIn?: number; tokensOut?: number; tokensCached?: number; model?: string; stoppedBy?: string; cost?: number }): Promise<boolean>;
  /** What a turn was given when it was claimed: its name's prompt ("v2", "built-in") and the lessons' numbers. */
  turnRanWith(n: number, w: { prompt: string; lessons: readonly number[] }): Promise<void>;
  /**
   * Keep what a turn was given for itself when it was claimed (#436): its own part of the prompt (`keptGiven` in
   * turns.ts, already cut to its limit). Deleted with the turn.
   */
  keepTurnGiven(n: number, given: string): Promise<void>;
  /** What a turn was given for itself; undefined for a turn that has none kept (one claimed before store migration 44). */
  turnGiven(n: number): Promise<string | undefined>;
  /** A turn that ended as done whose reply could not be sent: it becomes undelivered, with why. */
  turnUndelivered(n: number, why: string, now: string): Promise<void>;
  /** Turns of a lane that have ended, newest `limit`, oldest first: the session the next turn reads. */
  laneHistory(lane: string, limit: number): Promise<Turn[]>;
  /** How many turns a player's tells started in a lane since a time (expired ones are not counted). */
  laneTurnsSince(lane: string, since: string): Promise<number>;
  /** The tokens a name's turns used since a time. */
  nameTokensSince(name: string, since: string): Promise<number>;
  /** How many turns the game's events started for a name since a time (expired ones are not counted). */
  nameEventTurnsSince(name: string, since: string): Promise<number>;
  /** What a name's turns cost since a time, in US dollars, as far as the runner knew the price. */
  nameCostSince(name: string, since: string): Promise<number>;
  /** Turns ended and older than this are deleted. Returns how many. */
  forgetTurns(before: string): Promise<number>;
  kvGet(key: string): Promise<string | undefined>;
  kvSet(key: string, value: string): Promise<void>;
  /**
   * Write `to` only if the value is still `from`, in one statement: true when it wrote. Two callers that read the same
   * value and both swap it: one writes, the other is told it did not. Undefined matches or removes an absent value.
   */
  kvSwap(key: string, from: string | undefined, to: string | undefined): Promise<boolean>;
  kvDelete(key: string): Promise<void>;
  /** Every key that starts with `prefix`, with its value, in the order of the keys. */
  kvPrefix(prefix: string): Promise<Array<{ k: string; v: string }>>;
  /**
   * Keep a reading of the game's resources with the prices and the changes found in it. The reading
   * before it gives up its data, and what is older than `keepSince` is deleted.
   */
  addResourceReading(r: Omit<ResourceReadingRow, "n">, more: { prices: readonly ResourcePrice[]; changes: ReadonlyArray<Omit<ResourceChangeRow, "n">>; keepSince: string }): Promise<void>;
  /** The newest reading, with its data. */
  lastResourceReading(): Promise<ResourceReadingRow | undefined>;
  /** The readings without their data, newest first. */
  resourceReadings(limit?: number): Promise<Array<Omit<ResourceReadingRow, "data">>>;
  /** Oldest first: the newest `limit` rows that match. */
  resourcePrices(filter?: { resource?: string; since?: string; limit?: number }): Promise<ResourcePrice[]>;
  /** Newest first. */
  resourceChanges(filter?: { since?: string; limit?: number }): Promise<ResourceChangeRow[]>;
  characters(): Promise<CharacterSummary[]>;
  /** The newest call and event numbers and the latest story and arc change: what a live view compares to know something happened. */
  heads(): Promise<{ call: number; event: number; story: string; arc: string; world: string; approval: string; news: string; gift: string; agent: string; ticket: string; tell: number; name: string; turn: string }>;
  /** Stories, calls, events and tells counted, for an overview. `since` bounds the calls, events and tells. */
  counts(since: string): Promise<{ openStories: number; closedStories: number; calls: number; failedCalls: number; events: number; tells: number; turnsRunning: number }>;
  /** Everything, oldest first: for moving to another store. */
  exportAll(): Promise<StoreDump>;
  /** Add a dump to this store. Stories that already exist here are left as they are, with their notes. */
  importAll(dump: StoreDump): Promise<{ stories: number; notes: number; calls: number; skipped: number }>;
  close(): Promise<void>;
}

/** A setting a person saved, with who saved it and when. */
export interface StoredSetting {
  value: string;
  by: string;
  updated: string;
}

// ---------------------------------------------------------------- sql

/** The little of a database the store needs. Statements use `?` placeholders. */
interface Db {
  run(sql: string, params?: unknown[]): Promise<void>;
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  /**
   * Run work that no other process may run at the same time (the schema's migrations): on
   * PostgreSQL in one transaction under a lock that others wait for; on SQLite, as it is.
   */
  alone<T>(work: (db: Pick<Db, "run" | "all">) => Promise<T>, keys?: readonly string[]): Promise<T>;
  /**
   * Work in ONE transaction (#392): all of it is written, or none of it. On PostgreSQL under the advisory locks of
   * `keys`; on SQLite with the file's write lock, while every other statement of this process waits for it.
   */
  transaction<T>(work: (db: Pick<Db, "run" | "all">) => Promise<T>, keys: readonly string[]): Promise<T>;
  close(): Promise<void>;
}

async function readSettings(db: Pick<Db, "all">): Promise<Record<string, StoredSetting>> {
  const rows = await db.all<{ k: string; v: string; saved_by: string; updated: string }>("select k, v, saved_by, updated from setting order by k");
  return Object.fromEntries(rows.map((r) => [r.k, { value: r.v, by: r.saved_by, updated: r.updated }]));
}

async function writeSetting(db: Pick<Db, "run">, key: string, value: string | undefined, by: string, now: string): Promise<void> {
  if (value === undefined) await db.run("delete from setting where k = ?", [key]);
  else await db.run("insert into setting (k, v, saved_by, updated) values (?, ?, ?, ?) on conflict (k) do update set v = excluded.v, saved_by = excluded.saved_by, updated = excluded.updated", [key, value, by, now]);
}

async function sessionRulesRevision(db: Pick<Db, "all">): Promise<string> {
  return (await db.all<{ v: string }>("select v from setting where k = ?", [SESSION_RULES_KEY]))[0]?.v ?? "";
}

/** The PostgreSQL advisory lock that migrations hold. Any number; this one is the store's. */
const MIGRATION_LOCK = 736_600_1;

/**
 * Schema changes, applied once each, in the order of this list. Never edit one that has shipped: add
 * the next. Which ones a database has is kept by number, not by position: two branches that each
 * add one can merge in either order, and a database that already has the later one still gets the
 * earlier.
 */
/**
 * The tools that carried the prefix `nge_` when migration 15 was written. The list is that
 * migration's and is not added to: a tool made later never had a prefix.
 */
const PREFIXED_TOOLS =
  "status online logs console sql find read guide catalog grant inspect quest faction badge collection objvar inventory lots broadcast player spawn undo journal tell events canon draft activity story arc stop world news history situation scene actor scene_events narrate chronicle prop qatool eval backup restart approval ticket".split(
    " ",
  );
const WAS_PREFIXED = PREFIXED_TOOLS.map((t) => `'nge_${t}'`).join(", ");
/** Migration 15, the same in both dialects: `substr` and `replace` are in SQLite and in PostgreSQL. */
const UNPREFIX: string[] = [
  // The plan of a ticket is JSON, written by JSON.stringify: each call is {"tool":"<name>","args":{…}}.
  // A quote inside an argument's text is written \", so only a call's own name can match.
  `update approval set args = replace(args, '"tool":"nge_', '"tool":"') where tool = 'nge_ticket' and args like '%"tool":"nge!_%' escape '!'`,
  `update ticket set plan = replace(plan, '"tool":"nge_', '"tool":"') where plan like '%"tool":"nge!_%' escape '!'`,
  `update ticket_entry set data = replace(data, '"tool":"nge_', '"tool":"') where data like '%"tool":"nge!_%' escape '!'`,
  `update tool_call set tool = substr(tool, 5) where tool in (${WAS_PREFIXED})`,
  `update approval set tool = substr(tool, 5) where tool in (${WAS_PREFIXED})`,
];

/**
 * Migration 35's statement: the ruleset Custom, with each switch as a server behaved before rulesets,
 * written only into a store that already holds something. The values are written out here, not read
 * from ruleset.ts, because a merged migration never changes.
 */
const THEME_TURN_TABLE = `create table theme_turn (theme text primary key, switched text not null, switched_by text, switched_at text, force text not null, since text, cause text, why text, updated text not null)`;

/**
 * Migration 45's row: the number of themes at once for a store that already tells more themes than the default (3).
 * The values are written out here and never imported: the default and the most may change later.
 */
function themesUpgrade(many: string, now: string): string {
  return `insert into setting (k, v, saved_by, updated) select 'themesAtOnce', cast(${many} as text), 'upgrade', ${now} from content where kind = 'theme' and state in ('approved', 'active') having count(*) > 3 on conflict (k) do nothing`;
}

function rulesetUpgrade(now: string): string {
  const rows = [
    ["ruleset", "custom"],
    ["ruleset.sandbox", "team"],
    ["ruleset.askedGifts", "yes"],
    ["ruleset.byHand", "free"],
    ["ruleset.adminLevel", "yes"],
    ["ruleset.agentGives", "anything"],
    ["ruleset.code", "on"],
    ["ruleset.rehearsals", "off"],
    ["ruleset.testList", "free"],
  ];
  const used = ["name", "turn", "tool_call", "setting", "gift", "approval", "content", "story", "agent", "tell"].map((t) => `exists (select 1 from ${t})`).join(" or ");
  return `insert into setting (k, v, saved_by, updated) select r.column1, r.column2, 'upgrade', ${now} from (values ${rows.map(([k, v]) => `('${k}', '${v}')`).join(", ")}) as r where ${used} on conflict (k) do nothing`;
}

/** Migration 43 (#426): a saved `relaxed` written out as Custom, every switch as Relaxed set it then. Values are literal: never imported. */
function relaxedUpgrade(now: string): string[] {
  const rows = [
    ["ruleset.sandbox", "everyone"],
    ["ruleset.askedGifts", "yes"],
    ["ruleset.byHand", "free"],
    ["ruleset.adminLevel", "yes"],
    ["ruleset.agentGives", "anything"],
    ["ruleset.caps", "held"],
    ["ruleset.code", "on"],
    ["ruleset.rehearsals", "on"],
    ["ruleset.testList", "free"],
  ];
  const chosen = `from setting s where s.k = 'ruleset' and s.v = 'relaxed'`;
  return [
    // a switch row left from an earlier Custom is not this server's choice any more: Relaxed set every switch
    `delete from setting where k like 'ruleset.%' and exists (select 1 ${chosen})`,
    `insert into setting (k, v, saved_by, updated) select 'ruleset.was', 'relaxed', 'upgrade', ${now} ${chosen}`,
    ...rows.map(([k, v]) => `insert into setting (k, v, saved_by, updated) select '${k}', '${v}', s.saved_by, s.updated ${chosen}`),
    `update setting set v = 'custom' where k = 'ruleset' and v = 'relaxed'`,
  ];
}

const STORY_START_TABLES = [
  `create table story_run (story text primary key, player text not null, plan text not null, state text not null, data text not null)`,
  `create index story_run_active on story_run (player, plan, story) where state = 'running'`,
  `create table story_start (
      player text not null, plan text not null, version integer not null, ts text not null,
      role text not null, client text not null, agent text, caller text not null,
      value bigint not null, story text unique, primary key (player, plan))`,
  `create index story_start_agent on story_start (agent)`,
  `create index story_start_client on story_start (role, client) where agent is null`,
  `create index gift_agent_day on gift (agent, ts)`,
  `create index gift_client_day on gift (role, client, ts) where agent is null`,
  `create index gift_player_promise on gift (player) where state = 'promised'`,
  `create index gift_agent_promise on gift (agent) where state = 'promised'`,
  `create index gift_client_promise on gift (role, client) where agent is null and state = 'promised'`,
  `create table arc_phase_story (story text not null, arc text not null, phase integer not null, primary key (story, arc, phase))`,
  `create index arc_phase_story_arc on arc_phase_story (arc)`,
];

const attachStoryStart = `update story_start set story = new.story where player = new.player and plan = new.plan and story is null`;
const releaseStoryStart = `delete from story_start where story = new.story`;

export const STORY_START_DAYS = 7;
const STORY_START_MS = STORY_START_DAYS * 86_400_000;
export const storyStartCutoff = (now: string): string => new Date(Date.parse(now) - STORY_START_MS).toISOString();
export const storyStartExpires = (queued: string): string => new Date(Date.parse(queued) + STORY_START_MS).toISOString();

export interface StoryStartKey {
  player: string;
  plan: string;
  offer?: string;
}

export interface StoryStart extends StoryStartKey {
  arc?: string;
  /** Offers expire with the Yes. Queued starts expire seven days after ts. */
  expires?: string;
  version: number;
  ts: string;
  role: string;
  client: string;
  agent?: string;
  caller: string;
  value: number;
}

export type StoryStartLimits = Partial<Budgets>;
type StoryStartMatch = Pick<StoryStart, "player" | "plan" | "offer" | "arc" | "version" | "expires">;
type StoryRunRow = { story: string; player: string; content: string; state: string };

const indexArcStoriesSqlite = (rows: string, id: string, data: string) =>
  `insert into arc_phase_story (story, arc, phase)
     select distinct s.value, ${id}, cast(p.key as integer)
     from ${rows}json_each(case when json_valid(${data}) then
       case when json_type(${data}, '$.phases') = 'array' then json_extract(${data}, '$.phases') end end) p
     join json_each(case when p.type = 'object' then
       case when json_type(p.value, '$.stories') = 'array' then json_extract(p.value, '$.stories') end end) s where s.type = 'text'`;

const indexArcStoriesPostgres = (rows: string, id: string, data: string) =>
  `insert into arc_phase_story (story, arc, phase)
     select distinct s.story #>> '{}', ${id}, cast(p.n - 1 as integer)
     from ${rows}jsonb_array_elements(case when jsonb_typeof(${data}::jsonb -> 'phases') = 'array' then ${data}::jsonb -> 'phases' end) with ordinality p(phase, n)
     cross join lateral jsonb_array_elements(case when jsonb_typeof(p.phase -> 'stories') = 'array' then p.phase -> 'stories' end) s(story)
     where jsonb_typeof(s.story) = 'string'`;

const STORY_OFFER_COLUMNS = [
  "alter table story_start add column arc text",
  "alter table story_start add column offer text",
  "alter table story_start add column expires text",
  "create unique index story_start_offer on story_start (offer) where offer is not null",
  "create index story_start_arc on story_start (arc) where arc is not null",
];
const attachStartFor = (offer: string) => attachStoryStart + " and coalesce(story_start.offer, '') = coalesce(" + offer + ", '')";

const MIGRATIONS: ReadonlyArray<{ id: number; sqlite: string[]; postgres: string[] }> = [
  {
    id: 1,
    sqlite: [
      `create table if not exists story (
         id text primary key, player text not null, title text not null, status text not null,
         brief text not null, created text not null, updated text not null)`,
      `create index if not exists story_player on story (player, status)`,
      `create table if not exists story_note (
         n integer primary key autoincrement, story text not null references story (id),
         ts text not null, kind text not null, text text not null)`,
      `create index if not exists story_note_story on story_note (story, n)`,
    ],
    postgres: [
      `create table if not exists story (
         id text primary key, player text not null, title text not null, status text not null,
         brief text not null, created text not null, updated text not null)`,
      `create index if not exists story_player on story (player, status)`,
      `create table if not exists story_note (
         n bigserial primary key, story text not null references story (id),
         ts text not null, kind text not null, text text not null)`,
      `create index if not exists story_note_story on story_note (story, n)`,
    ],
  },
  {
    id: 2,
    sqlite: [
      `create table tool_call (
         n integer primary key autoincrement, ts text not null, role text not null, client text not null,
         tool text not null, args text not null, result text not null, is_error integer not null,
         ms integer not null, story text, player text)`,
      `create index tool_call_ts on tool_call (ts)`,
      `create index tool_call_story on tool_call (story)`,
    ],
    postgres: [
      `create table tool_call (
         n bigserial primary key, ts text not null, role text not null, client text not null,
         tool text not null, args text not null, result text not null, is_error integer not null,
         ms integer not null, story text, player text)`,
      `create index tool_call_ts on tool_call (ts)`,
      `create index tool_call_story on tool_call (story)`,
    ],
  },
  {
    id: 3,
    sqlite: [
      `create table game_event (
         n integer primary key autoincrement, ts text not null, type text not null, player text,
         scene text, actor text, kind text, raw text not null)`,
      `create index game_event_type on game_event (type, n)`,
      `create index game_event_scene on game_event (scene, n)`,
      `create index game_event_player on game_event (player, n)`,
      `create table kv (k text primary key, v text not null)`,
    ],
    postgres: [
      `create table game_event (
         n bigserial primary key, ts text not null, type text not null, player text,
         scene text, actor text, kind text, raw text not null)`,
      `create index game_event_type on game_event (type, n)`,
      `create index game_event_scene on game_event (scene, n)`,
      `create index game_event_player on game_event (player, n)`,
      `create table kv (k text primary key, v text not null)`,
    ],
  },
  {
    id: 4,
    sqlite: [
      `create table content (
         id text primary key, kind text not null, title text not null, summary text not null, text text not null,
         data text not null, state text not null, author text not null, starts text, ends text,
         created text not null, updated text not null, version integer not null)`,
      `create index content_kind on content (kind, state)`,
      `create table content_history (
         n integer primary key autoincrement, content text not null references content (id), ts text not null,
         who text not null, what text not null, title text not null, text text not null)`,
      `create index content_history_content on content_history (content, n)`,
    ],
    postgres: [
      `create table content (
         id text primary key, kind text not null, title text not null, summary text not null, text text not null,
         data text not null, state text not null, author text not null, starts text, ends text,
         created text not null, updated text not null, version integer not null)`,
      `create index content_kind on content (kind, state)`,
      `create table content_history (
         n bigserial primary key, content text not null references content (id), ts text not null,
         who text not null, what text not null, title text not null, text text not null)`,
      `create index content_history_content on content_history (content, n)`,
    ],
  },
  {
    id: 5,
    sqlite: [`alter table story add column result text`, `alter table story add column archived integer not null default 0`],
    postgres: [`alter table story add column result text`, `alter table story add column archived integer not null default 0`],
  },
  {
    id: 6,
    sqlite: [
      `create table arc_run (
         arc text primary key, state text not null, phase integer not null, phase_started text not null,
         count integer not null, started text not null, updated text not null, suspended_at text, ended text)`,
      `create table arc_log (n integer primary key autoincrement, arc text not null, ts text not null, kind text not null, text text not null)`,
      `create index arc_log_arc on arc_log (arc, n)`,
    ],
    postgres: [
      `create table arc_run (
         arc text primary key, state text not null, phase integer not null, phase_started text not null,
         count integer not null, started text not null, updated text not null, suspended_at text, ended text)`,
      `create table arc_log (n bigserial primary key, arc text not null, ts text not null, kind text not null, text text not null)`,
      `create index arc_log_arc on arc_log (arc, n)`,
    ],
  },
  {
    id: 7,
    sqlite: [
      `create table participation (n integer primary key autoincrement, ts text not null, player text not null, arc text not null, phase integer not null, what text not null, amount integer not null, text text not null)`,
      `create index participation_arc on participation (arc, phase)`,
      `create index participation_player on participation (player)`,
      `create table payout (n integer primary key autoincrement, player text not null, arc text not null, phase integer not null, rewards text not null, created text not null, paid text, result text, unique (player, arc, phase))`,
    ],
    postgres: [
      `create table participation (n bigserial primary key, ts text not null, player text not null, arc text not null, phase integer not null, what text not null, amount integer not null, text text not null)`,
      `create index participation_arc on participation (arc, phase)`,
      `create index participation_player on participation (player)`,
      `create table payout (n bigserial primary key, player text not null, arc text not null, phase integer not null, rewards text not null, created text not null, paid text, result text, unique (player, arc, phase))`,
    ],
  },
  {
    id: 8,
    sqlite: [
      `create table world_change (
         id text primary key, key text not null, arc text, phase integer, kind text not null, spec text not null,
         state text not null, objects text not null, boot text, result text, created text not null, updated text not null)`,
      `create index world_change_state on world_change (state)`,
      `create index world_change_key on world_change (key)`,
    ],
    postgres: [
      `create table world_change (
         id text primary key, key text not null, arc text, phase integer, kind text not null, spec text not null,
         state text not null, objects text not null, boot text, result text, created text not null, updated text not null)`,
      `create index world_change_state on world_change (state)`,
      `create index world_change_key on world_change (key)`,
    ],
  },
  {
    id: 9,
    sqlite: [
      `create table approval (
         n integer primary key autoincrement, created text not null, role text not null, client text not null,
         tool text not null, args text not null, reason text not null, state text not null,
         decided_by text, decided_at text, result text, expires text not null, updated text not null)`,
      `create index approval_state on approval (state, n)`,
    ],
    postgres: [
      `create table approval (
         n bigserial primary key, created text not null, role text not null, client text not null,
         tool text not null, args text not null, reason text not null, state text not null,
         decided_by text, decided_at text, result text, expires text not null, updated text not null)`,
      `create index approval_state on approval (state, n)`,
    ],
  },
  {
    id: 10,
    sqlite: [
      `create table news (
         id text primary key, created text not null, updated text not null, text text not null, planet text not null,
         source_kind text not null, source_id text not null, key text not null, state text not null, expires text not null)`,
      `create index news_state on news (state, created)`,
      `create index news_key on news (key)`,
    ],
    postgres: [
      `create table news (
         id text primary key, created text not null, updated text not null, text text not null, planet text not null,
         source_kind text not null, source_id text not null, key text not null, state text not null, expires text not null)`,
      `create index news_state on news (state, created)`,
      `create index news_key on news (key)`,
    ],
  },
  // 10 (the news) and 11 were written on two branches at the same time. A migration is applied
  // when its number is not in schema_migration yet, not when it is the next one, so a store made
  // by either branch alone gets the other's table when it meets this code.
  {
    id: 11,
    sqlite: [
      `create table gift (
         n integer primary key autoincrement, ts text not null, role text not null, client text not null, person text,
         player text not null, kind text not null, name text, amount integer not null, value integer not null,
         source text not null, story text, arc text, phase integer, ref text, approval integer,
         state text not null, text text not null, updated text not null)`,
      `create index gift_ts on gift (ts)`,
      `create index gift_player on gift (player, ts)`,
      `create index gift_arc on gift (arc)`,
      `create index gift_ref on gift (ref)`,
    ],
    postgres: [
      `create table gift (
         n bigserial primary key, ts text not null, role text not null, client text not null, person text,
         player text not null, kind text not null, name text, amount bigint not null, value bigint not null,
         source text not null, story text, arc text, phase integer, ref text, approval bigint,
         state text not null, text text not null, updated text not null)`,
      `create index gift_ts on gift (ts)`,
      `create index gift_player on gift (player, ts)`,
      `create index gift_arc on gift (arc)`,
      `create index gift_ref on gift (ref)`,
    ],
  },
  {
    id: 12,
    sqlite: [`create table setting (k text primary key, v text not null, saved_by text not null, updated text not null)`],
    postgres: [`create table setting (k text primary key, v text not null, saved_by text not null, updated text not null)`],
  },
  // 13: support tickets. A ticket and its timeline; a call of the activity log that belongs to one
  // says which. The approval of a ticket's plan needs no column: its arguments name the ticket.
  {
    id: 13,
    sqlite: [
      `create table ticket (
         n integer primary key autoincrement, opened text not null, updated text not null, player text not null,
         words text not null, state text not null, closed_as text, role text not null, client text not null,
         verified text not null, plan text, approval integer, step integer not null, asked text, fixed integer,
         summary text, mark integer not null)`,
      `create index ticket_state on ticket (state, n)`,
      `create index ticket_player on ticket (player, n)`,
      `create table ticket_entry (
         n integer primary key autoincrement, ticket integer not null references ticket (n), ts text not null,
         kind text not null, who text not null, text text not null, data text)`,
      `create index ticket_entry_ticket on ticket_entry (ticket, n)`,
      `alter table tool_call add column ticket integer`,
      `create index tool_call_ticket on tool_call (ticket)`,
    ],
    postgres: [
      `create table ticket (
         n bigserial primary key, opened text not null, updated text not null, player text not null,
         words text not null, state text not null, closed_as text, role text not null, client text not null,
         verified text not null, plan text, approval bigint, step integer not null, asked text, fixed integer,
         summary text, mark bigint not null)`,
      `create index ticket_state on ticket (state, n)`,
      `create index ticket_player on ticket (player, n)`,
      `create table ticket_entry (
         n bigserial primary key, ticket bigint not null references ticket (n), ts text not null,
         kind text not null, who text not null, text text not null, data text)`,
      `create index ticket_entry_ticket on ticket_entry (ticket, n)`,
      `alter table tool_call add column ticket bigint`,
      `create index tool_call_ticket on tool_call (ticket)`,
    ],
  },
  // 14: agents. Each one a name, a role and the hash of its token; a call, an approval and a
  // gift say which agent they came from. It adds columns to tables of 2, 9 and 11.
  {
    id: 14,
    sqlite: [
      `create table agent (
         id text primary key, name text not null, role text not null, token_hash text not null,
         created text not null, last_used text, revoked text, updated text not null)`,
      `create unique index agent_token on agent (token_hash)`,
      `alter table tool_call add column agent text`,
      `create index tool_call_agent on tool_call (agent)`,
      `alter table approval add column agent text`,
      `alter table gift add column agent text`,
    ],
    postgres: [
      `create table agent (
         id text primary key, name text not null, role text not null, token_hash text not null,
         created text not null, last_used text, revoked text, updated text not null)`,
      `create unique index agent_token on agent (token_hash)`,
      `alter table tool_call add column agent text`,
      `create index tool_call_agent on tool_call (agent)`,
      `alter table approval add column agent text`,
      `alter table gift add column agent text`,
    ],
  },
  // 15: tool names without a prefix. What was recorded as nge_grant is grant from here on, so a
  // filter of the activity log, a waiting approval and a ticket's plan name the tools as they are
  // named now. A call's own arguments and results keep the words they had.
  { id: 15, sqlite: UNPREFIX, postgres: UNPREFIX },
  // 16: tells and names. Each tell a player sent to a name in game, once (its key is unique), with
  // what was decided about it; and the names players can tell, each bound to a mode.
  {
    id: 16,
    sqlite: [
      `create table tell (
         n integer primary key autoincrement, key text not null, ts text not null, sender text not null, sent_to text not null,
         text text not null, place text, name text, mode text, decision text not null, reason text not null,
         note text not null, answered text)`,
      `create unique index tell_key on tell (key)`,
      `create index tell_ts on tell (ts)`,
      `create index tell_sender on tell (sender)`,
      `create table name (
         key text primary key, name text not null, mode text not null, access text not null, characters text not null,
         is_on integer not null, greeting text not null, updated text not null, updated_by text not null)`,
    ],
    postgres: [
      `create table tell (
         n bigserial primary key, key text not null, ts text not null, sender text not null, sent_to text not null,
         text text not null, place text, name text, mode text, decision text not null, reason text not null,
         note text not null, answered text)`,
      `create unique index tell_key on tell (key)`,
      `create index tell_ts on tell (ts)`,
      `create index tell_sender on tell (sender)`,
      `create table name (
         key text primary key, name text not null, mode text not null, access text not null, characters text not null,
         is_on integer not null, greeting text not null, updated text not null, updated_by text not null)`,
    ],
  },
  // 17: the resource report. Readings of the game's database by time (the newest keeps the whole
  // reading), what was offered for a type whenever that changed, and what changed between two
  // readings. Rows older than 30 days are deleted when a reading is kept.
  {
    id: 17,
    sqlite: [
      `create table resource_reading (n integer primary key autoincrement, ts text not null, game_time integer not null, save_age integer, types integer not null, data text not null)`,
      `create index resource_reading_ts on resource_reading (ts)`,
      `create table resource_price (n integer primary key autoincrement, ts text not null, resource text not null, class text not null, lots integer, low real, median real, high real)`,
      `create index resource_price_resource on resource_price (resource, n)`,
      `create index resource_price_ts on resource_price (ts)`,
      `create table resource_change (n integer primary key autoincrement, ts text not null, kind text not null, resource text not null, class text not null, planets text not null, data text not null)`,
      `create index resource_change_ts on resource_change (ts)`,
    ],
    postgres: [
      `create table resource_reading (n bigserial primary key, ts text not null, game_time bigint not null, save_age bigint, types integer not null, data text not null)`,
      `create index resource_reading_ts on resource_reading (ts)`,
      `create table resource_price (n bigserial primary key, ts text not null, resource text not null, class text not null, lots integer, low double precision, median double precision, high double precision)`,
      `create index resource_price_resource on resource_price (resource, n)`,
      `create index resource_price_ts on resource_price (ts)`,
      `create table resource_change (n bigserial primary key, ts text not null, kind text not null, resource text not null, class text not null, planets text not null, data text not null)`,
      `create index resource_change_ts on resource_change (ts)`,
    ],
  },
  // 18: the agents the product defines, one for each mode, and a switch for every agent. An agent
  // with no connection key keeps `none:<its id>` as its token_hash, which no token matches. It adds
  // columns to the table of 14.
  {
    id: 18,
    sqlite: [
      `alter table agent add column defined text`,
      `alter table agent add column off text`,
      `alter table agent add column off_by text`,
      `create unique index agent_defined on agent (defined) where defined is not null`,
    ],
    postgres: [
      `alter table agent add column defined text`,
      `alter table agent add column off text`,
      `alter table agent add column off_by text`,
      `create unique index agent_defined on agent (defined) where defined is not null`,
    ],
  },
  // 19: how an arc's run ended (`end_cause`) and the outcome it ended with (issue #191). It adds
  // columns to the table of 6. Runs that ended before it have neither.
  {
    id: 19,
    sqlite: [`alter table arc_run add column outcome text`, `alter table arc_run add column end_cause text`],
    postgres: [`alter table arc_run add column outcome text`, `alter table arc_run add column end_cause text`],
  },
  // 20: an arc's place on the roadmap (issue #191): armed by a person, started, missed or disarmed
  // by the schedule, with why it waits; and who paused a run (`suspended_by`: person, stop, rule).
  // It adds a column to the table of 6. Runs suspended before it have none: a person's pause.
  {
    id: 20,
    sqlite: [
      `create table arc_schedule (arc text primary key, state text not null, armed_by text, armed_at text, armed_version integer, status text not null, met_since text not null, updated text not null)`,
      `create index arc_schedule_state on arc_schedule (state)`,
      `alter table arc_run add column suspended_by text`,
    ],
    postgres: [
      `create table arc_schedule (arc text primary key, state text not null, armed_by text, armed_at text, armed_version integer, status text not null, met_since text not null, updated text not null)`,
      `create index arc_schedule_state on arc_schedule (state)`,
      `alter table arc_run add column suspended_by text`,
    ],
  },
  // 24: the versions of an editable prompt (issue #144): the Studio's jobs, by slot. Which one is live
  // is a row of `setting` (`prompt.live.<slot>`); none is the built-in text.
  {
    id: 24,
    sqlite: [
      `create table prompt_version (slot text not null, version integer not null, text text not null, base_hash text not null, by text not null, created text not null, why text, proposal integer, primary key (slot, version))`,
    ],
    postgres: [
      `create table prompt_version (slot text not null, version integer not null, text text not null, base_hash text not null, by text not null, created text not null, why text, proposal bigint, primary key (slot, version))`,
    ],
  },
  // 25: feedback (issue #144): a person's comment on a ticket, a story, a call or a Studio reply, with a copy of
  // what it is about. One row for one person and one subject.
  {
    id: 25,
    sqlite: [
      `create table feedback (n integer primary key autoincrement, kind text not null, subject text not null, name text, mode text, verdict text not null, text text not null, context text not null, prompt_version text, lessons text, by text not null, ts text not null, updated text not null, state text not null, proposal integer)`,
      `create unique index feedback_one on feedback (kind, subject, by)`,
      `create index feedback_state on feedback (state, updated)`,
    ],
    postgres: [
      `create table feedback (n bigserial primary key, kind text not null, subject text not null, name text, mode text, verdict text not null, text text not null, context text not null, prompt_version text, lessons text, by text not null, ts text not null, updated text not null, state text not null, proposal bigint)`,
      `create unique index feedback_one on feedback (kind, subject, by)`,
      `create index feedback_state on feedback (state, updated)`,
    ],
  },
  // 26: lessons, the server's memory (issue #144): one line each, for a scope, active or retired, with who
  // wrote it, the feedback it rests on, and how many runs it was given to.
  {
    id: 26,
    sqlite: [
      `create table lesson (n integer primary key autoincrement, text text not null, scope text not null, state text not null, source text not null, proposal integer, feedback text not null, by text not null, created text not null, updated text not null, retired_by text, given integer not null default 0)`,
      `create index lesson_scope on lesson (state, scope)`,
    ],
    postgres: [
      `create table lesson (n bigserial primary key, text text not null, scope text not null, state text not null, source text not null, proposal bigint, feedback text not null, by text not null, created text not null, updated text not null, retired_by text, given bigint not null default 0)`,
      `create index lesson_scope on lesson (state, scope)`,
    ],
  },
  // 29: notes about a player (issue #217): one line each, for one character and one name answered in game,
  // written by the name's agent or a person. 28 is held by issue #211.
  {
    id: 29,
    sqlite: [
      `create table player_note (n integer primary key autoincrement, player text not null, name text not null, text text not null, source text not null, by text not null, turn integer, created text not null, updated text not null)`,
      `create index player_note_player on player_note (player, name)`,
    ],
    postgres: [
      `create table player_note (n bigserial primary key, player text not null, name text not null, text text not null, source text not null, by text not null, turn bigint, created text not null, updated text not null)`,
      `create index player_note_player on player_note (player, name)`,
    ],
  },
  // 30: a player's conversation with a name, kept (issue #217): the bytes the Studio's Strands storage writes,
  // one row per key, with the session, the name, the player and the agent (the mode) it belongs to.
  {
    id: 30,
    sqlite: [
      `create table session_blob (key text primary key, session text not null, name text not null, player text not null, agent text not null, data text not null, size integer not null, updated text not null)`,
      `create index session_blob_player on session_blob (player, name)`,
      `create index session_blob_session on session_blob (session)`,
    ],
    postgres: [
      `create table session_blob (key text primary key, session text not null, name text not null, player text not null, agent text not null, data text not null, size bigint not null, updated text not null)`,
      `create index session_blob_player on session_blob (player, name)`,
      `create index session_blob_session on session_blob (session)`,
    ],
  },
  // 31: the review job (issue #144, slice 7): what it drafted from people's feedback (a lesson, a prompt
  // version, an issue's text), each waiting for a person, and its runs, each with the token that opens
  // the reviewer's tools while it runs.
  {
    id: 31,
    sqlite: [
      `create table proposal (n integer primary key autoincrement, kind text not null, state text not null, scope text not null, text text not null, title text, base integer, why text not null, feedback text not null, run integer, by text not null, created text not null, decided_by text, decided_at text, decided_why text, result text)`,
      `create index proposal_state on proposal (state, n)`,
      `create table review_run (n integer primary key autoincrement, scope text not null, by text not null, state text not null, created text not null, started text, ended text, summary text, tokens_in integer, tokens_out integer, model text, cost real, prompt text, lessons text, token_hash text, expires text)`,
      `create index review_run_state on review_run (state, n)`,
    ],
    postgres: [
      `create table proposal (n bigserial primary key, kind text not null, state text not null, scope text not null, text text not null, title text, base bigint, why text not null, feedback text not null, run bigint, by text not null, created text not null, decided_by text, decided_at text, decided_why text, result text)`,
      `create index proposal_state on proposal (state, n)`,
      `create table review_run (n bigserial primary key, scope text not null, by text not null, state text not null, created text not null, started text, ended text, summary text, tokens_in bigint, tokens_out bigint, model text, cost double precision, prompt text, lessons text, token_hash text, expires text)`,
      `create index review_run_state on review_run (state, n)`,
    ],
  },
  // 32: where a canon entry applies (issue #197): null for everywhere, or {"planets":[...]} of the game's
  // ground planets (packages/core/scope.ts). It adds a column to the table of 4; every entry before it is everywhere.
  {
    id: 32,
    sqlite: [`alter table content add column scope text`],
    postgres: [`alter table content add column scope text`],
  },
  // 34: which of the game's events start a turn of a name (issue #264): a JSON list of event kinds the driver offers
  // (drivers/core3/events.ts); null for none. It adds a column to the table of 16.
  {
    id: 34,
    sqlite: [`alter table name add column events text`],
    postgres: [`alter table name add column events text`],
  },
  // 33: what a turn read from the model's cache (issue #140): recorded beside its tokens, which the turn's limit and a
  // name's day count, and not in them. It adds a column to the table of 21.
  {
    id: 33,
    sqlite: [`alter table turn add column tokens_cached integer`],
    postgres: [`alter table turn add column tokens_cached bigint`],
  },
  // 27: what a turn of the runner ran with (issue #144): the version of its name's prompt ("v2", "built-in")
  // and the numbers of the lessons it was given. It adds two columns to the table of 21.
  {
    id: 27,
    sqlite: [`alter table turn add column prompt text`, `alter table turn add column lessons text`],
    postgres: [`alter table turn add column prompt text`, `alter table turn add column lessons text`],
  },
  // 28: turns the game's events start (issue #211). On the table of 21: what started a turn, kept once
  // (an event read twice starts one turn), what it is about, whether its answer is sent to the player,
  // and what it cost. On the table of 9: the turn a call was asked in, so a decision wakes that lane.
  {
    id: 28,
    sqlite: [
      `alter table turn add column source text`,
      `alter table turn add column about text`,
      `alter table turn add column quiet integer not null default 0`,
      `alter table turn add column cost real`,
      `create unique index turn_source on turn (source)`,
      `alter table approval add column turn integer`,
    ],
    postgres: [
      `alter table turn add column source text`,
      `alter table turn add column about text`,
      `alter table turn add column quiet integer not null default 0`,
      `alter table turn add column cost double precision`,
      `create unique index turn_source on turn (source)`,
      `alter table approval add column turn bigint`,
    ],
  },
  // 21: the turns of this application's runner (packages/core/turns.ts): each an answer of a name to
  // one player, with its state, its token's hash while it runs, and what it used. A name gains
  // whether this application answers it and its limits (table of 16); a tool call, the turn it was
  // made in (table of 1, with the column of 13 beside it). 20 is held by issue #191.
  {
    id: 21,
    sqlite: [
      `create table turn (
         n integer primary key autoincrement, kind text not null, name text not null, mode text not null, player text not null,
         lane text not null, state text not null, tells text not null, text text not null, reply text, why text,
         created text not null, started text, ended text, token_hash text, expires text, calls integer not null default 0,
         tokens_in integer, tokens_out integer, model text, agent text, stopped_by text, updated text not null)`,
      `create index turn_lane on turn (lane, n)`,
      `create index turn_state on turn (state, n)`,
      `create index turn_token on turn (token_hash)`,
      `alter table name add column answers integer not null default 0`,
      `alter table name add column limits text`,
      `alter table tool_call add column turn integer`,
      `create index tool_call_turn on tool_call (turn)`,
    ],
    postgres: [
      `create table turn (
         n bigserial primary key, kind text not null, name text not null, mode text not null, player text not null,
         lane text not null, state text not null, tells text not null, text text not null, reply text, why text,
         created text not null, started text, ended text, token_hash text, expires text, calls integer not null default 0,
         tokens_in bigint, tokens_out bigint, model text, agent text, stopped_by text, updated text not null)`,
      `create index turn_lane on turn (lane, n)`,
      `create index turn_state on turn (state, n)`,
      `create index turn_token on turn (token_hash)`,
      `alter table name add column answers integer not null default 0`,
      `alter table name add column limits text`,
      `alter table tool_call add column turn bigint`,
      `create index tool_call_turn on tool_call (turn)`,
    ],
  },
  // 22: the lowest admin level a name for the server's team asks of the sender (0: any admin).
  // It adds a column to the table of 16.
  {
    id: 22,
    sqlite: [`alter table name add column level integer not null default 0`],
    postgres: [`alter table name add column level integer not null default 0`],
  },
  // 23: how a call was decided: `autonomy` when it ran without asking, by its mode's autonomy
  // (packages/core/autonomy.ts); null when a person decided it. It adds a column to the table of 9.
  {
    id: 23,
    sqlite: [`alter table approval add column how text`, `create index approval_how on approval (how, role, created)`],
    postgres: [`alter table approval add column how text`, `create index approval_how on approval (how, role, created)`],
  },
  // 35: the ruleset of a running server (issue #322, packages/core/ruleset.ts). A store that holds anything
  // gets Custom, with each switch as the server behaved before rulesets (AS_BEFORE), saved by `upgrade`: the
  // upgrade never makes a server stricter or looser by itself. A fresh store gets no row, and reads as Official
  // until a person chooses. Rows of the table of 13.
  {
    id: 35,
    sqlite: [rulesetUpgrade(`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)],
    postgres: [rulesetUpgrade(`to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`)],
  },
  // 36: what a tell to a name may start (issue #326): `stories` (its mode's whole role) or `words` (the mode's
  // words-only role). The narrator is folded into the game master: every name bound to the narrator is bound to the
  // game master with `words`, which runs as the narrator's role, so it holds the same tools as before and nothing it
  // could start changes. Its prompt versions, lessons, notes and kept conversations are keyed by the name and stay.
  // It adds a column to the table of 16.
  {
    id: 36,
    sqlite: [`alter table name add column starts text not null default 'stories'`, `update name set mode = 'gamemaster', starts = 'words' where mode = 'narrator'`],
    postgres: [`alter table name add column starts text not null default 'stories'`, `update name set mode = 'gamemaster', starts = 'words' where mode = 'narrator'`],
  },
  // 37: the Writer works in the web application only (issue #327). Every name bound to the author mode is switched off
  // and kept, saved by `upgrade`, so its notes, prompt versions and kept conversations stay readable; a tell to it is
  // refused as switched off, and a person cannot switch it on again for the author. The product's agent of the author
  // mode is shown as the Writer while it carries the name the product gave it. Rows of the tables of 16 and 15.
  {
    id: 37,
    sqlite: [
      `update name set is_on = 0, updated_by = 'upgrade', updated = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where mode = 'author' and is_on = 1`,
      `update agent set name = 'Writer' where defined = 'author' and name = 'Studio author'`,
    ],
    postgres: [
      `update name set is_on = 0, updated_by = 'upgrade', updated = to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') where mode = 'author' and is_on = 1`,
      `update agent set name = 'Writer' where defined = 'author' and name = 'Studio author'`,
    ],
  },
  // 38: the product's agent of the staff mode is shown as the Sandbox (issue #324). Its row of the table of 15 is renamed
  // while it still carries the name the product gave it; the id `staff` stays everywhere it is recorded.
  {
    id: 38,
    sqlite: [`update agent set name = 'Sandbox' where defined = 'staff' and name = 'Staff'`],
    postgres: [`update agent set name = 'Sandbox' where defined = 'staff' and name = 'Staff'`],
  },
  // 39: the product's agent of the qa mode is the Tester key of the page Connect a coding agent (issue #332). Its row is
  // renamed while it still carries the name the product gave it; the id `qa` stays everywhere it is recorded.
  {
    id: 39,
    sqlite: [`update agent set name = 'Tester' where defined = 'qa' and name = 'QA'`],
    postgres: [`update agent set name = 'Tester' where defined = 'qa' and name = 'QA'`],
  },
  // 40: the tool canon is offered as lore (issue #331). A lesson for one name's use of it is given to a turn only while the
  // name's mode holds a tool of that name (lessonsForName), so its scope follows the tool; the content's kinds and tables keep theirs.
  {
    id: 40,
    sqlite: [`update lesson set scope = substr(scope, 1, length(scope) - 5) || 'lore' where scope like 'name:%:canon'`],
    postgres: [`update lesson set scope = substr(scope, 1, length(scope) - 5) || 'lore' where scope like 'name:%:canon'`],
  },
  // 41: an event's attendance (issue #325): the run of an event of the lore that counts it, and each character's time
  // within reach of its herald. The account is a keyed hash, never the game's station id.
  {
    id: 41,
    sqlite: [
      `create table event_run (event text primary key, state text not null, herald text, reward text not null, rule text not null, opened text, closed text, boot text, alive text, result text, updated text not null)`,
      `create table attendance (event text not null, player text not null, oid text, account text, since text, seconds integer not null, said integer not null, first text not null, last text not null, paid integer not null, primary key (event, player))`,
      `create index attendance_open on attendance (since)`,
    ],
    postgres: [
      `create table event_run (event text primary key, state text not null, herald text, reward text not null, rule text not null, opened text, closed text, boot text, alive text, result text, updated text not null)`,
      `create table attendance (event text not null, player text not null, oid text, account text, since text, seconds bigint not null, said integer not null, first text not null, last text not null, paid integer not null, primary key (event, player))`,
      `create index attendance_open on attendance (since)`,
    ],
  },
  // 42: a ticket's version (issue #410). Every write counts it up, and a move is written only while the ticket still has
  // the version it was decided from. Before it, a verify that ran beside a close wrote over the close: such a ticket kept
  // `closed_as` and the close's summary with a state that is not closed, and every list showed it open. Closing is final
  // (a closed ticket allows no move), so the close wins: those tickets are closed again, with a line in their timeline.
  {
    id: 42,
    sqlite: [
      `alter table ticket add column version integer not null default 0`,
      `insert into ticket_entry (ticket, ts, kind, who, text) select n, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'note', 'the service', 'Closed again by the update (store migration 42): it was closed as ' || replace(closed_as, '_', ' ') || ', and a change that ran beside the close wrote the state ' || state || ' over it. A closed ticket stays closed.' from ticket where closed_as is not null and state <> 'closed'`,
      `update ticket set state = 'closed', updated = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where closed_as is not null and state <> 'closed'`,
    ],
    postgres: [
      `alter table ticket add column version bigint not null default 0`,
      `insert into ticket_entry (ticket, ts, kind, who, text) select n, to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'note', 'the service', 'Closed again by the update (store migration 42): it was closed as ' || replace(closed_as, '_', ' ') || ', and a change that ran beside the close wrote the state ' || state || ' over it. A closed ticket stays closed.' from ticket where closed_as is not null and state <> 'closed' order by n`,
      `update ticket set state = 'closed', updated = to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') where closed_as is not null and state <> 'closed'`,
    ],
  },
  // 43: the old profile rewrite is retired (#511). Keep its migration number and leave the settings as stored.
  { id: 43, sqlite: [], postgres: [] },
  // 44: what a turn was given for itself (issue #436), its own part of the prompt as it was
  // claimed: who asked, where they stood, its limits, the open tickets, the notes. Cut to TURN_GIVEN_MAX, read one turn at
  // a time and never in a list, deleted with the turn. A turn claimed before it has none.
  {
    id: 44,
    sqlite: [`alter table turn add column given text`],
    postgres: [`alter table turn add column given text`],
  },
  // 45: a theme has a time and a switch (issue #486). `theme_turn` is a theme's record beside its entry: the person's
  // switch (On, Off) and the turn the clock last saw (in force or out, since when, what turned it), so that each turn
  // is written once. A theme with no row is on. Whether a theme is in force is computed, never stored here as the
  // truth. And at most so many themes are in force on one planet (the setting themesAtOnce, 3 unless set): a store
  // that already holds more approved themes than that gets the setting written as the number it holds, saved by
  // `upgrade`, so the update takes none of them out of what agents are told. A store with fewer gets no row.
  // Rows of the table of 13, counted from the table of 4.
  {
    id: 45,
    sqlite: [THEME_TURN_TABLE, themesUpgrade("min(count(*), 50)", `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`)],
    postgres: [THEME_TURN_TABLE, themesUpgrade("least(count(*), 50)", `to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`)],
  },
  // 46: the three template kinds are retired (issue #482, domain.md D1 and D4). Every entry of them that is not archived
  // is archived, with a line in its history by `upgrade` that says from which state, as a person's move writes it. Its
  // title, summary, text, data, scope and version are kept: the store still reads it, and the Server lore page opens it. No
  // other entry is touched. The kinds are written out here, never imported (RETIRED_KINDS may change).
  {
    id: 46,
    sqlite: templatesRetired(`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`),
    postgres: templatesRetired(`to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`),
  },
  // 47: the Sandbox is merged into the Game master (issue #510). No backwards compatibility (AGENTS.md): only what the
  // feature needs.
  // - The ruleset's switch `ruleset.sandbox` (who may use the Sandbox) becomes what a player may ask for themselves
  //   (`ruleset.forSelf`, the same value), with the two switches it did not have: another player never
  //   (`forOthers: nobody`), the world as the Game master always could ask (`forWorld: everyone`). Each keeps who saved
  //   the choice and when. A store with no such row (a profile, or nothing chosen) is not touched.
  // - On a server that has the Game master (an agent row of `gamemaster`: the swg-source driver), every name of the
  //   Sandbox becomes the Game master's with what it was; one whose Sandbox agent was switched off is switched off. The
  //   Sandbox's agent rows (the product's, and any made by hand for it) and its settings (its tools switched off, its
  //   policy) are deleted: the mode is gone there. Its calls in the log keep its id; a call parked under it is refused
  //   when approved, as for any role that is gone.
  // - On a server without the Game master (Core3, whose one agent in game is the staff mode), nothing moves: the staff
  //   mode is the Game master, and its agent row is named so.
  // - A turn says whether a player asked for it (`asked`): a tell, or an answer or a decision that continues one. Only
  //   such a turn makes a request. A turn of before is taken for one nobody asked for.
  // Literal values, never imported. Rows of the tables of 13, 15 and 16.
  {
    id: 47,
    sqlite: sandboxMerged(`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`),
    postgres: sandboxMerged(`to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`),
  },
  {
    id: 49,
    sqlite: [
      ...STORY_START_TABLES,
      `create trigger attach_story_start after insert on story_run when new.state = 'running' and new.story not like 'rh-%' begin ${attachStoryStart}; end`,
      `create trigger release_story_start after update on story_run when new.state <> 'running' begin ${releaseStoryStart}; end`,
      indexArcStoriesSqlite("content c, ", "c.id", "case when c.kind = 'arc' then c.data end"),
      ...["insert", "update of data"].map((event) => `create trigger arc_phase_story_${event.split(" ")[0]} after ${event} on content
        when new.kind = 'arc' begin
          delete from arc_phase_story where arc = new.id;
          ${indexArcStoriesSqlite("", "new.id", "new.data")};
        end`),
    ],
    postgres: [
      ...STORY_START_TABLES,
      indexArcStoriesPostgres("content c cross join lateral ", "c.id", "(case when c.kind = 'arc' then c.data end)"),
      `create function manage_story_start() returns trigger language plpgsql as $$
        begin
          if tg_op = 'INSERT' and new.state = 'running' and new.story not like 'rh-%' then ${attachStoryStart};
          elsif new.state <> 'running' then ${releaseStoryStart};
          end if;
          return new;
        end
      $$`,
      `create trigger manage_story_start after insert or update on story_run for each row execute function manage_story_start()`,
      `create function index_arc_phase_story() returns trigger language plpgsql as $$
        begin
          delete from arc_phase_story where arc = new.id;
          ${indexArcStoriesPostgres("", "new.id", "new.data")};
          return new;
        end
      $$`,
      `create trigger arc_phase_story_write after insert or update of data on content
       for each row when (new.kind = 'arc') execute function index_arc_phase_story()`,
    ],
  },
  {
    id: 50,
    sqlite: [
      ...STORY_OFFER_COLUMNS,
      "drop trigger attach_story_start",
      "create trigger attach_story_start after insert on story_run when new.state = 'running' and new.story not like 'rh-%' begin " +
        attachStartFor("json_extract(new.data, '$.offer')") + "; end",
    ],
    postgres: [
      ...STORY_OFFER_COLUMNS,
      "create or replace function manage_story_start() returns trigger language plpgsql as $$ begin " +
        "if tg_op = 'INSERT' and new.state = 'running' and new.story not like 'rh-%' then " +
        attachStartFor("new.data::jsonb ->> 'offer'") +
        "; elsif new.state <> 'running' then " + releaseStoryStart + "; end if; return new; end $$",
    ],
  },
  // #392: what is owed is a ledger of its own (drivers/swg-source/earned.ts), each try owned and marked sent in one store
  // step. No backwards compatibility: what was earned and not paid before it, in the old shape, is dropped, not migrated:
  // the grants' claims (without the sent mark), the owed rows, the quests' records with their rewards and choices, every
  // promise still held, and every arc or event payout not paid yet.
  {
    id: 51,
    sqlite: owedReset(`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`),
    postgres: owedReset(`to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`),
  },
];

/** Migration 51's statements (#392). */
function owedReset(now: string): string[] {
  const prefix = (p: string) => `substr(k, 1, ${p.length}) = '${p}'`;
  return [
    `delete from kv where ${["grant:unsettled:", "earned:", "reward-choice:", "chronicle:"].map(prefix).join(" or ")}`,
    `update gift set state = 'dropped', updated = ${now} where state = 'promised'`,
    `update payout set paid = ${now}, result = 'NOT paid: dropped when the store moved to the owed-rewards ledger (#392)' where paid is null or result like 'being paid %'`,
  ];
}

/** Migration 47's statements (#510). */
function sandboxMerged(now: string): string[] {
  const merged = `exists (select 1 from agent where defined = 'gamemaster')`;
  const sandbox = `from setting s where s.k = 'ruleset.sandbox'`;
  return [
    `insert into setting (k, v, saved_by, updated) select 'ruleset.forSelf', s.v, s.saved_by, s.updated ${sandbox} on conflict (k) do nothing`,
    `insert into setting (k, v, saved_by, updated) select 'ruleset.forOthers', 'nobody', s.saved_by, s.updated ${sandbox} on conflict (k) do nothing`,
    `insert into setting (k, v, saved_by, updated) select 'ruleset.forWorld', 'everyone', s.saved_by, s.updated ${sandbox} on conflict (k) do nothing`,
    `delete from setting where k = 'ruleset.sandbox'`,
    `update name set is_on = 0, updated_by = 'upgrade', updated = ${now} where mode = 'staff' and is_on = 1 and ${merged} and exists (select 1 from agent where defined = 'staff' and off is not null)`,
    `update name set mode = 'gamemaster' where mode = 'staff' and ${merged}`,
    `delete from setting where k in ('agent.tools.off.staff', 'mode.policy.staff') and ${merged}`,
    `delete from agent where (defined = 'staff' or role = 'staff') and ${merged}`,
    `update agent set name = 'Game master' where defined = 'staff' and name = 'Sandbox'`,
    `alter table turn add column asked integer not null default 0`,
  ];
}

/** Migration 46's two statements: the history line first, while the state it moved from is still there to read. */
function templatesRetired(now: string): string[] {
  const of = `kind in ('story_template', 'scene_template', 'chronicle_template') and state <> 'archived'`;
  return [
    `insert into content_history (content, ts, who, what, title, text) select id, ${now}, 'upgrade', state || ' -> archived (store migration 46: the template kinds are retired)', title, '' from content where ${of} order by id`,
    `update content set state = 'archived', updated = ${now} where ${of}`,
  ];
}

type ThemeTurnRow = { theme: string; switched: string; switched_by: string | null; switched_at: string | null; force: string; since: string | null; cause: string | null; why: string | null; updated: string };
function themeTurnOf(r: ThemeTurnRow): ThemeTurn {
  return {
    theme: r.theme,
    on: r.switched !== "off",
    ...(r.switched_by ? { switchedBy: r.switched_by } : {}),
    ...(r.switched_at ? { switchedAt: r.switched_at } : {}),
    force: r.force === "in" ? "in" : "out",
    ...(r.since ? { since: r.since } : {}),
    ...(r.cause ? { cause: r.cause } : {}),
    ...(r.why ? { why: r.why } : {}),
    updated: r.updated,
  };
}

const EVENT_RUN_COLUMNS = "event, state, herald, reward, rule, opened, closed, boot, alive, result, updated";
type EventRunRow = { event: string; state: string; herald: string | null; reward: string; rule: string; opened: string | null; closed: string | null; boot: string | null; alive: string | null; result: string | null; updated: string };
function eventRunOf(r: EventRunRow): EventRun {
  return {
    event: r.event,
    state: (EVENT_RUN_STATES as readonly string[]).includes(r.state) ? (r.state as EventRunState) : "waiting",
    reward: r.reward,
    rule: r.rule,
    updated: r.updated,
    ...(r.herald ? { herald: r.herald } : {}),
    ...(r.opened ? { opened: r.opened } : {}),
    ...(r.closed ? { closed: r.closed } : {}),
    ...(r.boot ? { boot: r.boot } : {}),
    ...(r.alive ? { alive: r.alive } : {}),
    ...(r.result ? { result: r.result } : {}),
  };
}

const ATTENDANCE_COLUMNS = "event, player, oid, account, since, seconds, said, first, last, paid";
type AttendanceRow = { event: string; player: string; oid: string | null; account: string | null; since: string | null; seconds: number | string; said: number | string; first: string; last: string; paid: number | string };
function attendanceOf(r: AttendanceRow): Attendance {
  return {
    event: r.event,
    player: r.player,
    seconds: Number(r.seconds),
    said: Number(r.said) === 1,
    first: r.first,
    last: r.last,
    paid: Number(r.paid) === 1,
    ...(r.oid ? { oid: r.oid } : {}),
    ...(r.account ? { account: r.account } : {}),
    ...(r.since ? { since: r.since } : {}),
  };
}

/** A row of the table content as the database returns it. */
type ContentRow = Omit<Content, "starts" | "ends" | "scope"> & { starts: string | null; ends: string | null; scope?: string | null };

function contentOf(r: ContentRow): Content {
  const { scope, ...rest } = r;
  const where = parseScope(scope);
  return { ...rest, version: Number(r.version), starts: r.starts ?? undefined, ends: r.ends ?? undefined, ...(where ? { scope: where } : {}) };
}

/** The numbers of every migration this build knows, lowest first. */
export const MIGRATION_IDS: readonly number[] = MIGRATIONS.map((m) => m.id).sort((a, b) => a - b);
if (new Set(MIGRATION_IDS).size !== MIGRATION_IDS.length) throw new Error("two store migrations have the same number");

async function migrate(whole: Db, dialect: "sqlite" | "postgres"): Promise<void> {
  await whole.alone(async (db) => {
    await db.run("create table if not exists schema_migration (id integer primary key, applied text not null)");
    // Read under the lock: a process that waited for another's migrations finds them done.
    const done = new Set((await db.all<{ id: number }>("select id from schema_migration")).map((r) => Number(r.id)));
    // By number, not by place in the list: the list is merged from several branches.
    for (const m of [...MIGRATIONS].sort((a, b) => a.id - b.id)) {
      if (done.has(m.id)) continue;
      for (const sql of m[dialect]) await db.run(sql);
      await db.run("insert into schema_migration (id, applied) values (?, ?)", [m.id, new Date().toISOString()]);
    }
  });
}

/** The highest migration number: the schema version a running server reports. Numbers may have a gap while a branch holds one. */
export const SCHEMA_VERSION = Math.max(0, ...MIGRATION_IDS);

const GIFT_COLUMNS = "g.n, g.ts, g.role, g.client, g.agent, ag.name as agent_name, g.person, g.player, g.kind, g.name, g.amount, g.value, g.source, g.story, g.arc, g.phase, g.ref, g.approval, g.state, g.text";
const GIFT_FROM = "gift g left join agent ag on ag.id = g.agent";
type GiftRow = { n: number | string; ts: string; role: string; client: string; agent: string | null; agent_name: string | null; person: string | null; player: string; kind: string; name: string | null; amount: number | string; value: number | string; source: string; story: string | null; arc: string | null; phase: number | string | null; ref: string | null; approval: number | string | null; state: string; text: string };

function toGift(r: GiftRow): Gift {
  return {
    n: Number(r.n),
    ts: r.ts,
    role: r.role,
    client: r.client,
    ...(r.agent ? { agent: r.agent, ...(r.agent_name ? { agentName: r.agent_name } : {}) } : {}),
    ...(r.person ? { person: r.person } : {}),
    player: r.player,
    kind: r.kind,
    ...(r.name ? { name: r.name } : {}),
    amount: Number(r.amount),
    value: Number(r.value),
    source: r.source as GiftSource,
    ...(r.story ? { story: r.story } : {}),
    ...(r.arc ? { arc: r.arc } : {}),
    ...(r.phase !== null && r.phase !== undefined ? { phase: Number(r.phase) } : {}),
    ...(r.ref ? { ref: r.ref } : {}),
    ...(r.approval !== null && r.approval !== undefined ? { approval: Number(r.approval) } : {}),
    state: r.state as GiftState,
    text: r.text,
  };
}

/** The `where` of a gift filter. Without states: what a budget counts, promised and given. */
function giftWhere(f: GiftFilter): { where: string; args: unknown[] } {
  const { where, args } = giftCond(f);
  return { where: ` where ${where.join(" and ")}`, args };
}

type BudgetFilter = Pick<GiftFilter, "player" | "agent" | "role" | "client" | "arc" | "since">;

function storyReservationWhere(f: Omit<BudgetFilter, "since">, now: string, except?: StoryStartKey) {
  const where = ["(story is not null or (expires is null and ts > ?) or expires > ?)"];
  const args: unknown[] = [storyStartCutoff(now), now];
  for (const col of ["player", "agent", "role", "client", "arc"] as const) {
    if (f[col] === undefined) continue;
    if (f[col] === null) where.push(col + " is null");
    else {
      where.push(col + " = ?");
      args.push(f[col]);
    }
  }
  if (except) {
    where.push("(player <> ? or plan <> ? or coalesce(offer, '') <> ?)");
    args.push(except.player, except.plan, except.offer ?? "");
  }
  return { where: where.join(" and "), args };
}

export interface BudgetGiftAmounts {
  spent: number;
  given: number;
  promised: number;
  reserved: number;
}

type BudgetGiftGroup = BudgetGiftAmounts & { player: string; role: string; client: string; agent: string | null };

type BudgetGiftRow = { [K in keyof BudgetGiftAmounts]: string | number };

const budgetGiftAmountsSql = "coalesce(sum(value), 0) as spent, " +
  "coalesce(sum(case when bucket = 'given' then value else 0 end), 0) as given, " +
  "coalesce(sum(case when bucket = 'promised' then value else 0 end), 0) as promised, " +
  "coalesce(sum(case when bucket = 'reserved' then value else 0 end), 0) as reserved";

function toBudgetGiftAmounts(row: BudgetGiftRow): BudgetGiftAmounts {
  return { spent: Number(row.spent), given: Number(row.given), promised: Number(row.promised), reserved: Number(row.reserved) };
}

/** Gifts and outstanding reservations in one snapshot. A day boundary only limits what has been given. */
function budgetGiftRows(f: BudgetFilter, now: string, except?: StoryStartKey, columns = "") {
  const { since, ...who } = f;
  const given = giftCond({ ...who, since }, "given");
  const promised = giftCond(who, "promised");
  const reserved = storyReservationWhere(who, now, except);
  return {
    sql: "select " + columns + "value, 'given' as bucket from gift g where " + given.where.join(" and ") +
      " union all select " + columns + "value, 'promised' as bucket from gift g where " + promised.where.join(" and ") +
      " union all select " + columns + "value, 'reserved' as bucket from story_start where " + reserved.where,
    args: [...given.args, ...promised.args, ...reserved.args],
  };
}

function budgetGiftQuery(f: BudgetFilter, now: string, except?: StoryStartKey) {
  const rows = budgetGiftRows(f, now, except);
  return { sql: "select coalesce(sum(value), 0) as value from (" + rows.sql + ") totals", args: rows.args };
}

function storyStartMatch(s: StoryStartMatch, now: string) {
  return {
    sql: "player = ? and plan = ? and version = ? and story is null and " +
      "coalesce(offer, '') = ? and coalesce(arc, '') = ? and coalesce(expires, '') = ? " +
      "and ((expires is null and ts > ?) or expires > ?)",
    args: [s.player, s.plan, s.version, s.offer ?? "", s.arc ?? "", s.expires ?? "", storyStartCutoff(now), now],
  };
}

/** Check every applicable budget in the write's snapshot, excluding only the reservation it replaces. */
function storyStartBudget(s: StoryStart, limits: StoryStartLimits) {
  const keys: string[] = [];
  const where: string[] = [];
  const args: unknown[] = [];
  const since = dayStart(Date.parse(s.ts));
  const check = (key: string, filter: BudgetFilter, limit: number | undefined) => {
    if (limit === undefined) return;
    keys.push(key);
    // A caller that passed a daily budget check by approval still shares the lock with other starts.
    if (!Number.isFinite(limit) || s.value === 0) return;
    const spent = budgetGiftQuery(filter, s.ts, s);
    where.push("(" + spent.sql + ") + cast(? as bigint) <= ?");
    args.push(...spent.args, s.value, limit);
  };
  check("character:" + s.player, { player: s.player, since }, limits.characterDay);
  if (s.agent) {
    check("agent:" + s.agent, { agent: s.agent, since }, limits.agentDay);
  } else {
    check("caller:" + JSON.stringify([s.role, s.client]), { role: s.role, client: s.client, agent: null, since }, limits.agentDay);
  }
  if (s.arc) check("arc:" + s.arc, { arc: s.arc }, limits.arc);
  return { keys, sql: where.join(" and ") || "true", args };
}

function giftCond(f: GiftFilter, indexedState?: "given" | "promised"): { where: string[]; args: unknown[] } {
  const where: string[] = [];
  const args: unknown[] = [];
  const eq = (column: string, value: string | undefined) => {
    if (value === undefined) return;
    where.push(`${column} = ?`);
    args.push(value);
  };
  eq("g.player", f.player);
  eq("g.role", f.role);
  eq("g.client", f.client);
  if (f.agent === null) where.push("g.agent is null");
  else eq("g.agent", f.agent);
  eq("g.arc", f.arc);
  eq("g.ref", f.ref);
  if (f.since) {
    where.push("g.ts >= ?");
    args.push(f.since);
  }
  if (indexedState) where.push(`g.state = '${indexedState}'`);
  else {
    const states = f.states ?? ["promised", "given"];
    where.push(`g.state in (${states.map(() => "?").join(", ")})`);
    args.push(...states);
  }
  return { where, args };
}

const NEWS_COLUMNS = "id, created, updated, text, planet, source_kind, source_id, key, state, expires";
type NewsRow = { id: string; created: string; updated: string; text: string; planet: string; source_kind: string; source_id: string; key: string; state: string; expires: string };

function toHeadline(r: NewsRow): Headline {
  return { id: r.id, created: r.created, updated: r.updated, text: r.text, planet: r.planet, sourceKind: r.source_kind as NewsSource, sourceId: r.source_id, key: r.key, state: r.state as NewsState, expires: r.expires };
}

const WORLD_COLUMNS = "id, key, arc, phase, kind, spec, state, objects, boot, result, created, updated";
type WorldRow = { id: string; key: string; arc: string | null; phase: number | string | null; kind: string; spec: string; state: string; objects: string; boot: string | null; result: string | null; created: string; updated: string };

function toWorld(r: WorldRow): WorldChange {
  return {
    id: r.id,
    key: r.key,
    ...(r.arc ? { arc: r.arc } : {}),
    ...(r.phase !== null && r.phase !== undefined ? { phase: Number(r.phase) } : {}),
    kind: r.kind,
    spec: r.spec,
    state: r.state as WorldState,
    objects: r.objects,
    ...(r.boot ? { boot: r.boot } : {}),
    ...(r.result ? { result: r.result } : {}),
    created: r.created,
    updated: r.updated,
  };
}

const TICKET_COLUMNS = "n, opened, updated, player, words, state, closed_as, role, client, verified, plan, approval, step, asked, fixed, summary, mark, version";
type TicketRow = { n: number | string; opened: string; updated: string; player: string; words: string; state: string; closed_as: string | null; role: string; client: string; verified: string; plan: string | null; approval: number | string | null; step: number | string; asked: string | null; fixed: number | string | null; summary: string | null; mark: number | string; version: number | string };

function toTicket(r: TicketRow): Ticket {
  return {
    id: Number(r.n),
    opened: r.opened,
    updated: r.updated,
    player: r.player,
    words: r.words,
    state: r.state as TicketState,
    ...(r.closed_as ? { closedAs: r.closed_as as Ticket["closedAs"] } : {}),
    role: r.role,
    client: r.client,
    verified: r.verified as Ticket["verified"],
    ...(r.plan ? { plan: r.plan } : {}),
    ...(r.approval !== null && r.approval !== undefined ? { approval: Number(r.approval) } : {}),
    step: Number(r.step),
    ...(r.asked ? { asked: r.asked } : {}),
    ...(r.fixed !== null && r.fixed !== undefined ? { fixed: Number(r.fixed) === 1 } : {}),
    ...(r.summary ? { summary: r.summary } : {}),
    mark: Number(r.mark),
    version: Number(r.version),
  };
}

const APPROVAL_COLUMNS = "p.n, p.created, p.role, p.client, p.agent, ag.name as agent_name, ag.revoked as agent_revoked, p.tool, p.args, p.reason, p.state, p.decided_by, p.decided_at, p.result, p.expires, p.updated, p.how, p.turn";
const APPROVAL_FROM = "approval p left join agent ag on ag.id = p.agent";
type ApprovalRow = { n: number | string; created: string; role: string; client: string; agent: string | null; agent_name: string | null; agent_revoked: string | null; tool: string; args: string; reason: string; state: string; decided_by: string | null; decided_at: string | null; result: string | null; expires: string; updated: string; how: string | null; turn?: number | string | null };

function toApproval(r: ApprovalRow): Approval {
  const plan = planKept(r.tool, r.args);
  return {
    id: Number(r.n),
    created: r.created,
    role: r.role,
    client: r.client,
    ...(r.agent ? { agent: r.agent, ...(r.agent_name ? { agentName: r.agent_name } : {}), ...(r.agent_revoked ? { agentWithdrawn: r.agent_revoked } : {}) } : {}),
    tool: r.tool,
    args: r.args,
    reason: r.reason,
    state: r.state as ApprovalState,
    ...(r.decided_by ? { decidedBy: r.decided_by } : {}),
    ...(r.decided_at ? { decidedAt: r.decided_at } : {}),
    ...(r.result !== null && r.result !== undefined ? { result: r.result } : {}),
    expires: r.expires,
    updated: r.updated,
    ...(plan ? { ticket: plan.ticket } : {}),
    ...(r.how === "autonomy" ? { how: "autonomy" as const } : {}),
    ...(r.turn !== null && r.turn !== undefined ? { turn: Number(r.turn) } : {}),
  };
}

/** The approvals' writes of `approvalsOfCall`, on the database or on one transaction of it. */
function approvalTx(h: Pick<Db, "run" | "all">): ApprovalTx {
  const get = async (id: number) => (Number.isInteger(id) ? (await h.all<ApprovalRow>(`select ${APPROVAL_COLUMNS} from ${APPROVAL_FROM} where p.n = ?`, [id])).map(toApproval)[0] : undefined);
  const changed = async (sql: string, params: unknown[]) => (await h.all<{ n: number | string }>(`${sql} returning n`, params)).length === 1;
  return {
    async of(call, states) {
      if (!states.length) return [];
      const rows = await h.all<ApprovalRow>(
        `select ${APPROVAL_COLUMNS} from ${APPROVAL_FROM} where p.role = ? and p.tool = ? and coalesce(p.agent, '') = ? and p.state in (${states.map(() => "?").join(", ")}) order by p.n desc limit 500`,
        [call.role, call.tool, call.agent ?? "", ...states],
      );
      return rows.map(toApproval);
    },
    get,
    async waiting(role) {
      const rows = await h.all<{ c: number | string }>("select count(*) as c from approval where state = 'waiting' and role = ?", [role]);
      return Number(rows[0]?.c ?? 0);
    },
    async add(a, now) {
      const rows = await h.all<{ n: number | string }>(
        "insert into approval (created, role, client, agent, tool, args, reason, state, expires, updated, turn) values (?, ?, ?, ?, ?, ?, ?, 'waiting', ?, ?, ?) returning n",
        [now, a.role, a.client, a.agent ?? null, a.tool, a.args, a.reason, a.expires, now, a.turn ?? null],
      );
      return (await get(Number(rows[0]?.n))) as Approval;
    },
    close: (id, by, result, now) => changed("update approval set state = 'expired', decided_by = ?, decided_at = ?, result = ?, updated = ? where n = ? and state = 'waiting'", [by, now, clip(result), now, id]),
    reword: (id, by, was, result, now) => changed("update approval set result = ?, updated = ? where n = ? and state = 'expired' and decided_by = ? and result = ?", [clip(result), now, id, by, clip(was)]),
    reopen: (id, by, was, now) => changed("update approval set state = 'waiting', decided_by = null, decided_at = null, result = null, updated = ? where n = ? and state = 'expired' and decided_by = ? and result = ?", [now, id, by, clip(was)]),
  };
}

// Never the hash itself: only whether there is one.
const AGENT_COLUMNS = `id, name, role, created, last_used, revoked, defined, off, off_by, case when token_hash like '${NO_KEY}%' then 0 else 1 end as keyed`;
type AgentRow = { id: string; name: string; role: string; created: string; last_used: string | null; revoked: string | null; defined: string | null; off: string | null; off_by: string | null; keyed: number | string };

function toAgent(r: AgentRow): Agent {
  return {
    id: r.id,
    name: r.name,
    role: r.role,
    created: r.created,
    ...(r.defined ? { defined: r.defined } : {}),
    keyed: Number(r.keyed) === 1,
    ...(r.off ? { off: r.off, ...(r.off_by ? { offBy: r.off_by } : {}) } : {}),
    ...(r.last_used ? { lastUsed: r.last_used } : {}),
    ...(r.revoked ? { revoked: r.revoked } : {}),
  };
}

const STORY_COLUMNS = "s.id, s.player, s.title, s.status, s.result, s.archived, s.brief, s.created, s.updated";
type StoryRow = Omit<Story, "result" | "archived"> & { result: string | null; archived: number | string };

function toStory(r: StoryRow): Story {
  const { result, archived, ...rest } = r;
  return { ...rest, ...((STORY_RESULTS as readonly string[]).includes(result ?? "") ? { result: result as StoryResult } : {}), archived: Number(archived) === 1 };
}

interface ArcRunRow {
  arc: string;
  state: string;
  phase: number | string;
  phase_started: string;
  count: number | string;
  started: string;
  updated: string;
  suspended_at: string | null;
  ended: string | null;
  end_cause?: string | null;
  outcome?: string | null;
  suspended_by?: string | null;
}

interface ProposalRow {
  n: number | string;
  kind: string;
  state: string;
  scope: string;
  text: string;
  title: string | null;
  base: number | string | null;
  why: string;
  feedback: string;
  run: number | string | null;
  by: string;
  created: string;
  decided_by: string | null;
  decided_at: string | null;
  decided_why: string | null;
  result: string | null;
}

const numbers = (json: string | null): number[] => {
  try {
    const v: unknown = JSON.parse(json ?? "[]");
    return Array.isArray(v) ? v.map(Number).filter((n) => Number.isInteger(n)) : [];
  } catch {
    return [];
  }
};

function toProposal(r: ProposalRow): Proposal {
  return {
    n: Number(r.n),
    kind: r.kind as ProposalKind,
    state: r.state as ProposalState,
    scope: r.scope,
    text: r.text,
    ...(r.title !== null ? { title: r.title } : {}),
    ...(r.base !== null ? { base: Number(r.base) } : {}),
    why: r.why,
    feedback: numbers(r.feedback),
    ...(r.run !== null ? { run: Number(r.run) } : {}),
    by: r.by,
    created: r.created,
    ...(r.decided_by !== null ? { decidedBy: r.decided_by } : {}),
    ...(r.decided_at !== null ? { decidedAt: r.decided_at } : {}),
    ...(r.decided_why !== null ? { decidedWhy: r.decided_why } : {}),
    ...(r.result !== null ? { result: r.result } : {}),
  };
}

interface ReviewRunRow {
  n: number | string;
  scope: string;
  by: string;
  state: string;
  created: string;
  started: string | null;
  ended: string | null;
  summary: string | null;
  tokens_in: number | string | null;
  tokens_out: number | string | null;
  model: string | null;
  cost: number | string | null;
  prompt: string | null;
  lessons: string | null;
  token_hash: string | null;
  expires: string | null;
}

function toReviewRun(r: ReviewRunRow): ReviewRun {
  let scope: ReviewScope = {};
  try {
    const v = JSON.parse(r.scope) as ReviewScope;
    scope = { ...(typeof v.name === "string" ? { name: v.name } : {}), ...(typeof v.mode === "string" ? { mode: v.mode } : {}) };
  } catch {
    scope = {};
  }
  return {
    n: Number(r.n),
    scope,
    by: r.by,
    state: r.state as ReviewState,
    created: r.created,
    ...(r.started !== null ? { started: r.started } : {}),
    ...(r.ended !== null ? { ended: r.ended } : {}),
    ...(r.summary !== null ? { summary: r.summary } : {}),
    ...(r.tokens_in !== null ? { tokensIn: Number(r.tokens_in) } : {}),
    ...(r.tokens_out !== null ? { tokensOut: Number(r.tokens_out) } : {}),
    ...(r.model !== null ? { model: r.model } : {}),
    ...(r.cost !== null ? { cost: Number(r.cost) } : {}),
    ...(r.prompt !== null ? { prompt: r.prompt } : {}),
    ...(r.lessons !== null ? { lessons: numbers(r.lessons) } : {}),
  };
}

interface LessonRow {
  n: number | string;
  text: string;
  scope: string;
  state: string;
  source: string;
  proposal: number | string | null;
  feedback: string;
  by: string;
  created: string;
  updated: string;
  retired_by: string | null;
  given: number | string;
}

interface NoteRow {
  n: number | string;
  player: string;
  name: string;
  text: string;
  source: string;
  by: string;
  turn: number | string | null;
  created: string;
  updated: string;
}

function toNote(r: NoteRow): PlayerNote {
  return {
    n: Number(r.n),
    player: r.player,
    name: r.name,
    text: r.text,
    source: r.source === "person" ? "person" : "agent",
    by: r.by,
    ...(r.turn !== null && r.turn !== undefined ? { turn: Number(r.turn) } : {}),
    created: r.created,
    updated: r.updated,
  };
}

function toLesson(r: LessonRow): Lesson {
  let feedback: number[] = [];
  try {
    feedback = (JSON.parse(r.feedback) as unknown[]).map(Number).filter((n) => Number.isInteger(n));
  } catch {
    feedback = [];
  }
  return {
    n: Number(r.n),
    text: r.text,
    scope: r.scope,
    state: r.state as LessonState,
    source: r.source,
    ...(r.proposal !== null && r.proposal !== undefined ? { proposal: Number(r.proposal) } : {}),
    feedback,
    by: r.by,
    created: r.created,
    updated: r.updated,
    ...(r.retired_by ? { retiredBy: r.retired_by } : {}),
    given: Number(r.given),
  };
}

interface FeedbackRow {
  n: number | string;
  kind: string;
  subject: string;
  name: string | null;
  mode: string | null;
  verdict: string;
  text: string;
  context: string;
  prompt_version: string | null;
  lessons: string | null;
  by: string;
  ts: string;
  updated: string;
  state: string;
  proposal: number | string | null;
}

function toFeedback(r: FeedbackRow): Feedback {
  return {
    n: Number(r.n),
    kind: r.kind as Feedback["kind"],
    subject: r.subject,
    ...(r.name ? { name: r.name } : {}),
    ...(r.mode ? { mode: r.mode } : {}),
    verdict: r.verdict as Feedback["verdict"],
    text: r.text,
    context: r.context,
    ...(r.prompt_version ? { promptVersion: r.prompt_version } : {}),
    ...(r.lessons ? { lessons: r.lessons } : {}),
    by: r.by,
    ts: r.ts,
    updated: r.updated,
    state: r.state as FeedbackState,
    ...(r.proposal !== null && r.proposal !== undefined ? { proposal: Number(r.proposal) } : {}),
  };
}

interface PromptRow {
  slot: string;
  version: number | string;
  text: string;
  base_hash: string;
  by: string;
  created: string;
  why: string | null;
  proposal: number | string | null;
}

function toPromptVersion(r: PromptRow): PromptVersion {
  return {
    slot: r.slot,
    version: Number(r.version),
    text: r.text,
    baseHash: r.base_hash,
    by: r.by,
    created: r.created,
    ...(r.why ? { why: r.why } : {}),
    ...(r.proposal !== null && r.proposal !== undefined ? { proposal: Number(r.proposal) } : {}),
  };
}

interface ArcScheduleRow {
  arc: string;
  state: string;
  armed_by: string | null;
  armed_at: string | null;
  armed_version: number | string | null;
  status: string;
  met_since: string;
  updated: string;
}

function toArcSchedule(r: ArcScheduleRow): ArcSchedule {
  return {
    arc: r.arc,
    state: r.state as ArcScheduleState,
    ...(r.armed_by ? { armedBy: r.armed_by } : {}),
    ...(r.armed_at ? { armedAt: r.armed_at } : {}),
    ...(r.armed_version !== null && r.armed_version !== undefined ? { armedVersion: Number(r.armed_version) } : {}),
    status: r.status,
    metSince: r.met_since,
    updated: r.updated,
  };
}

function toArcRun(r: ArcRunRow): ArcRun {
  return {
    arc: r.arc,
    state: r.state as ArcState,
    phase: Number(r.phase),
    phaseStarted: r.phase_started,
    count: Number(r.count),
    started: r.started,
    updated: r.updated,
    ...(r.suspended_at ? { suspendedAt: r.suspended_at } : {}),
    ...(r.ended ? { ended: r.ended } : {}),
    ...(r.end_cause ? { endCause: r.end_cause } : {}),
    ...(r.outcome ? { outcome: r.outcome } : {}),
    ...(r.suspended_by ? { suspendedBy: r.suspended_by } : {}),
  };
}

/** How long a SQLite statement waits for another connection's write lock before it fails (#392). */
const SQLITE_BUSY_WAIT_MS = 10_000;

function sqliteDb(file?: string): Db {
  const mod = process.getBuiltinModule?.("node:sqlite") as typeof import("node:sqlite") | undefined;
  if (!mod) throw new Error("this Node has no built-in SQLite (node:sqlite needs Node 22.13 or newer)");
  if (file) mkdirSync(dirname(file), { recursive: true });
  const db = new mod.DatabaseSync(file ?? ":memory:");
  type Param = null | number | bigint | string;
  /**
   * Another connection to the same file holds its write lock for one store step (#392): wait for it, and let the rest of
   * this process run meanwhile. SQLite's own busy wait would block the thread, and with it the step it waits for when
   * both connections are in this process. A statement refused as busy changed nothing, and is tried again; so is a commit.
   */
  const unbusy = async <T>(statement: () => T): Promise<T> => {
    const until = Date.now() + SQLITE_BUSY_WAIT_MS;
    for (let wait = 2; ; wait = Math.min(wait * 2, 50)) {
      try {
        return statement();
      } catch (e) {
        if (!/database is locked|SQLITE_BUSY/.test(e instanceof Error ? e.message : String(e)) || Date.now() > until) throw e;
        await new Promise((resolve) => setTimeout(resolve, wait + Math.random() * wait));
      }
    }
  };
  /** Work under keys, one at a time: its statements are one each, and another's await could otherwise come between them. */
  let queue: Promise<unknown> = Promise.resolve();
  /**
   * Open while work under keys runs in its transaction (#392): every statement of this process outside it waits, so
   * none joins the transaction by sharing its connection, and none is rolled back with it.
   */
  let gate: Promise<void> | undefined;
  const outside = async () => {
    while (gate) await gate;
  };
  const inside: Pick<Db, "run" | "all"> = {
    async run(sql, params = []) {
      await unbusy(() => db.prepare(sql).run(...(params as Param[])));
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return unbusy(() => db.prepare(sql).all(...(params as Param[])) as unknown as T[]);
    },
  };
  return {
    async run(sql, params = []) {
      if (gate) await outside();
      await unbusy(() => db.prepare(sql).run(...(params as Param[])));
    },
    async all<T>(sql: string, params: unknown[] = []) {
      if (gate) await outside();
      return unbusy(() => db.prepare(sql).all(...(params as Param[])) as unknown as T[]);
    },
    async alone(work, keys) {
      if (keys === undefined) return work(this);
      const turn = queue.then(() => work(this));
      queue = turn.catch(() => undefined);
      return turn;
    },
    async transaction(work) {
      // one transaction: all of it is written, or none of it (a throw rolls it back); `begin immediate` takes the
      // file's write lock at once, so another process's step on the same file waits for this one, whole
      const turn = queue.then(async () => {
        await outside();
        let open!: () => void;
        gate = new Promise<void>((resolve) => (open = resolve));
        try {
          await unbusy(() => db.exec("begin immediate"));
          try {
            const out = await work(inside);
            await unbusy(() => db.exec("commit"));
            return out;
          } catch (e) {
            try {
              db.exec("rollback");
            } catch {
              // nothing was begun, or the database rolled it back already
            }
            throw e;
          }
        } finally {
          gate = undefined;
          open();
        }
      });
      queue = turn.catch(() => undefined);
      return turn;
    },
    async close() {
      db.close();
    },
  };
}

/** `?` placeholders as PostgreSQL's `$1…`. No statement of the store has a `?` inside a string. */
export function numbered(sql: string): string {
  let n = 0;
  return sql.replace(/\?/g, () => `$${++n}`);
}

async function postgresDb(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  // An idle client that errors (the database restarted) must not take the process down.
  pool.on("error", (e) => console.error(`[swg-gamemaster] database connection: ${e.message}`));
  const self: Db = {
    async run(sql, params = []) {
      await pool.query(numbered(sql), params);
    },
    async all<T>(sql: string, params: unknown[] = []) {
      return (await pool.query(numbered(sql), params)).rows as T[];
    },
    async alone(work, keys) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        if (keys === undefined) {
          await client.query("select pg_advisory_xact_lock($1)", [MIGRATION_LOCK]);
        } else {
          // Order the lock IDs themselves so even a hash collision cannot invert the lock order.
          const locks = await client.query<{ id: number }>(
            "select distinct hashtext(key) as id from unnest($1::text[]) as keys(key) order by id",
            [keys],
          );
          for (const { id } of locks.rows) await client.query("select pg_advisory_xact_lock($1, $2)", [MIGRATION_LOCK, id]);
        }
        const result = await work({
          async run(sql, params = []) {
            await client.query(numbered(sql), params);
          },
          async all<T>(sql: string, params: unknown[] = []) {
            return (await client.query(numbered(sql), params)).rows as T[];
          },
        });
        await client.query("commit");
        return result;
      } catch (e) {
        await client.query("rollback").catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    },
    async transaction(work, keys) {
      // a transaction under the keys' locks is what `alone` with keys is here
      return self.alone(work, keys);
    },
    async close() {
      await pool.end();
    },
  };
  return self;
}

/** A database URL without its password, for logs and tool text. */
export function describeUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ""}${u.pathname}`;
  } catch {
    return "postgres";
  }
}

type TellRow = { n: number | string; key: string; ts: string; sender: string; sent_to: string; text: string; place: string | null; name: string | null; mode: string | null; decision: string; reason: string; note: string; answered: string | null };

function toTell(r: TellRow): Tell {
  return {
    n: Number(r.n),
    key: r.key,
    ts: r.ts,
    from: r.sender,
    to: r.sent_to,
    text: r.text,
    ...(r.place ? { where: r.place } : {}),
    ...(r.name ? { name: r.name } : {}),
    ...(r.mode ? { mode: r.mode } : {}),
    decision: r.decision as TellDecision,
    reason: r.reason as TellRefusal | "",
    note: r.note,
    ...(r.answered ? { answered: r.answered } : {}),
  };
}

type NameRow = { name: string; mode: string; access: string; characters: string; is_on: number | string; greeting: string; updated: string; updated_by: string; answers: number | string | null; limits: string | null; level: number | string | null; events: string | null; starts?: string | null };

type TurnRow = {
  n: number | string; kind: string; name: string; mode: string; player: string; lane: string; state: string; tells: string; text: string; reply: string | null; why: string | null;
  created: string; started: string | null; ended: string | null; expires: string | null; calls: number | string; tokens_in: number | string | null; tokens_out: number | string | null; tokens_cached: number | string | null;
  model: string | null; agent: string | null; stopped_by: string | null; prompt: string | null; lessons: string | null;
  source: string | null; about: string | null; quiet: number | string | null; cost: number | string | null; asked: number | string | null;
};
const TURN_COLUMNS = "n, kind, name, mode, player, lane, state, tells, text, reply, why, created, started, ended, expires, calls, tokens_in, tokens_out, tokens_cached, model, agent, stopped_by, prompt, lessons, source, about, quiet, cost, asked";

function toTurn(r: TurnRow): Turn {
  let tells: number[] = [];
  try {
    const v: unknown = JSON.parse(r.tells);
    if (Array.isArray(v)) tells = v.filter((x): x is number => typeof x === "number");
  } catch {
    // an unreadable list names no tell
  }
  const num = (v: number | string | null) => (v === null ? undefined : Number(v));
  return {
    n: Number(r.n),
    kind: r.kind as TurnKind,
    name: r.name,
    mode: r.mode,
    player: r.player,
    lane: r.lane,
    state: r.state as TurnState,
    tells,
    text: r.text,
    ...(r.reply !== null ? { reply: r.reply } : {}),
    ...(r.why !== null ? { why: r.why } : {}),
    created: r.created,
    ...(r.started !== null ? { started: r.started } : {}),
    ...(r.ended !== null ? { ended: r.ended } : {}),
    ...(r.expires !== null ? { expires: r.expires } : {}),
    calls: Number(r.calls),
    ...(r.tokens_in !== null ? { tokensIn: num(r.tokens_in) } : {}),
    ...(r.tokens_out !== null ? { tokensOut: num(r.tokens_out) } : {}),
    ...(r.tokens_cached !== null ? { tokensCached: num(r.tokens_cached) } : {}),
    ...(r.model !== null ? { model: r.model } : {}),
    ...(r.agent !== null ? { agent: r.agent } : {}),
    ...(r.stopped_by !== null ? { stoppedBy: r.stopped_by } : {}),
    ...(r.prompt !== null ? { prompt: r.prompt } : {}),
    ...(r.lessons !== null ? { lessons: numberList(r.lessons) } : {}),
    ...(r.source !== null ? { source: r.source } : {}),
    ...(r.about !== null ? { about: r.about } : {}),
    quiet: Number(r.quiet ?? 0) === 1,
    asked: Number(r.asked ?? 0) === 1,
    ...(r.cost !== null ? { cost: Number(r.cost) } : {}),
  };
}

/** A list of numbers kept as JSON; an unreadable one is empty. */
function numberList(text: string): number[] {
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isInteger(x)) : [];
  } catch {
    return [];
  }
}

function toName(r: NameRow): TellName {
  let characters: string[] = [];
  try {
    const v: unknown = JSON.parse(r.characters);
    if (Array.isArray(v)) characters = v.filter((c): c is string => typeof c === "string");
  } catch {
    // an unreadable list is an empty one: nobody is on it
  }
  let limits: Partial<TurnLimits> | undefined;
  try {
    limits = r.limits ? (JSON.parse(r.limits) as Partial<TurnLimits>) : undefined;
  } catch {
    // unreadable limits are the defaults
  }
  let events: string[] = [];
  try {
    const v: unknown = r.events ? JSON.parse(r.events) : [];
    if (Array.isArray(v)) events = v.filter((e): e is string => typeof e === "string");
  } catch {
    // an unreadable list starts nothing
  }
  return { name: r.name, mode: r.mode, access: r.access as TellName["access"], characters, on: Number(r.is_on) === 1, greeting: r.greeting, answers: Number(r.answers ?? 0) === 1, limits: limitsOf(limits), ...(Number(r.level ?? 0) > 0 ? { level: Number(r.level) } : {}), ...(events.length ? { events } : {}), ...(r.starts === "words" ? { starts: "words" as const } : {}), updated: r.updated, updatedBy: r.updated_by };
}

const clip = (s: string) => (s.length > CALL_TEXT_MAX ? `${s.slice(0, CALL_TEXT_MAX)}…` : s);

type ResourceReadingDbRow = { n: number | string; ts: string; game_time: number | string; save_age: number | string | null; types: number | string };
const toResourceReading = (r: ResourceReadingDbRow): Omit<ResourceReadingRow, "data"> => ({ n: Number(r.n), ts: r.ts, gameTime: Number(r.game_time), ...(r.save_age !== null ? { saveAge: Number(r.save_age) } : {}), types: Number(r.types) });

/** Conditions of a `where`, with their arguments in order. */
interface Cond {
  where: string[];
  args: unknown[];
}

const whereOf = (where: readonly string[]): string => (where.length ? ` where ${where.join(" and ")}` : "");

/**
 * The text filter as conditions: each word must be in one of the columns, whatever its case. A `%` or `_` typed is
 * looked for as itself (`!` escapes it). `lower` folds what the database folds: on SQLite, the letters a to z only.
 */
function wordsCond(q: string | undefined, columns: readonly string[]): Cond {
  const cond: Cond = { where: [], args: [] };
  const words = (q ?? "").slice(0, PAGE_TEXT_MAX).toLowerCase().split(/\s+/).filter(Boolean).slice(0, PAGE_WORDS_MAX);
  for (const word of words) {
    const like = `%${word.replace(/[!%_]/g, "!$&")}%`;
    cond.where.push(`(${columns.map((c) => `lower(coalesce(${c}, '')) like ? escape '!'`).join(" or ")})`);
    for (let i = 0; i < columns.length; i++) cond.args.push(like);
  }
  return cond;
}

/**
 * One page of a list (issue #455), the same statement on both backends. `sorts` are the orders the list offers,
 * each an expression; `n` is the row's own number, the last key of every order, so that rows which sort alike
 * (two calls in one millisecond, twenty gifts of one value) are never repeated or skipped from one page to the
 * next. A row with no value sorts last in either direction, as the browser's own sort puts it.
 */
async function pageOf<R>(db: Db, o: { columns: string; from: string; n: string; scope: Cond; narrow: Cond; sorts: Readonly<Record<string, string>>; ask: PageAsk }): Promise<Paged<R>> {
  const where = [...o.scope.where, ...o.narrow.where];
  const args = [...o.scope.args, ...o.narrow.args];
  const count = async (w: readonly string[], a: readonly unknown[]) => Number((await db.all<{ c: number | string }>(`select count(*) as c from ${o.from}${whereOf(w)}`, [...a]))[0]?.c ?? 0);
  const matched = await count(where, args);
  const total = o.narrow.where.length ? await count(o.scope.where, o.scope.args) : matched;
  const limit = Math.max(1, Math.min(PAGE_LIMIT_MAX, Math.floor(o.ask.limit) || 1));
  const by = (o.ask.sort && o.sorts[o.ask.sort.by]) || o.n;
  const dir = o.ask.sort && o.sorts[o.ask.sort.by] ? o.ask.sort.dir : "desc";
  const order = by === o.n ? `${o.n} ${dir}` : `(${by} is null), ${by} ${dir}, ${o.n} desc`;
  let offset = Math.max(0, Math.floor(o.ask.offset) || 0);
  if (o.ask.at !== undefined && by === o.n && (await count([...where, `${o.n} = ?`], [...args, o.ask.at]))) {
    // the rows before it in this order, and so the page it is on
    const before = await count([...where, `${o.n} ${dir === "desc" ? ">" : "<"} ?`], [...args, o.ask.at]);
    offset = Math.floor(before / limit) * limit;
  }
  if (offset >= matched) offset = matched ? Math.floor((matched - 1) / limit) * limit : 0;
  const rows = await db.all<R>(`select ${o.columns} from ${o.from}${whereOf(where)} order by ${order} limit ? offset ?`, [...args, limit, offset]);
  return { rows, offset, matched, total };
}

/** How many rows have each combination of the columns' values: one read for all the selects of a list. */
async function tally(db: Db, from: string, columns: readonly string[], scope: Cond): Promise<Array<{ v: Array<string | null>; c: number }>> {
  const rows = await db.all<Record<string, string | number | null>>(`select ${columns.map((c, i) => `${c} as v${i}`).join(", ")}, count(*) as c from ${from}${whereOf(scope.where)} group by ${columns.join(", ")}`, scope.args);
  return rows.map((r) => ({ v: columns.map((_, i) => (r[`v${i}`] === null || r[`v${i}`] === undefined ? null : String(r[`v${i}`]))), c: Number(r.c) }));
}

/** A select's choices from a tally: the rows added up by `value`, most rows first. A row with no value is in no choice. */
function choicesOf(rows: ReadonlyArray<{ v: Array<string | null>; c: number }>, value: (v: Array<string | null>) => string | null | undefined, word?: (v: Array<string | null>) => string | null | undefined): Choice[] {
  const found = new Map<string, Choice>();
  for (const r of rows) {
    const key = value(r.v);
    if (!key) continue;
    const had = found.get(key);
    const w = word?.(r.v);
    if (had) had.count += r.c;
    else found.set(key, { value: key, count: r.c, ...(w ? { word: w } : {}) });
  }
  return [...found.values()].sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : 1));
}

// An arc's ledger as a list (issue #489): its lines added up for each arc, phase and character, beside the payout of
// that phase. The number of the newest line is the row's own number, so the pages of the list never repeat a row.
const LEDGER_FROM =
  "(select arc, phase, player, sum(amount) as amount, count(*) as entries, max(n) as n, max(ts) as ts from participation group by arc, phase, player) l left join payout y on y.arc = l.arc and y.phase = l.phase and y.player = l.player";
// The result is matched case-sensitively on both dialects: SQLite's `like` folds ASCII case and PostgreSQL's does not,
// and a cut payout's result says "credits not paid" where a payout with a problem says "NOT paid". `substr`, `replace`
// and `=` compare exactly in both.
const sqlText = (t: string): string => `'${t.replace(/'/g, "''")}'`;
const startsWith = (col: string, t: string): string => `substr(${col}, 1, ${t.length}) = ${sqlText(t)}`;
const contains = (col: string, t: string): string => `replace(${col}, ${sqlText(t)}, '') <> ${col}`;
const LEDGER_PAID_SQL = `case when y.n is null then 'none' when y.paid is null then 'owed' when ${startsWith("y.result", "NOT paid: the arc's budget")} then 'over' when ${contains("y.result", "NOT paid")} then 'problem' when ${contains("y.result", "cut to the reward table")} then 'cut' else 'paid' end`;
const LEDGER_COLUMNS = `l.n, l.arc, l.phase, l.player, l.amount, l.entries, l.ts, y.rewards, y.paid, y.result, ${LEDGER_PAID_SQL} as paid_state`;
type LedgerRow = { n: number | string; arc: string; phase: number | string; player: string; amount: number | string; entries: number | string; ts: string; rewards: string | null; paid: string | null; result: string | null; paid_state: string };

function ledgerCond(f: LedgerFilter): Cond {
  const cond: Cond = { where: [], args: [] };
  if (f.arc) {
    cond.where.push("l.arc = ?");
    cond.args.push(f.arc);
  }
  if (f.player) {
    cond.where.push("lower(l.player) = ?");
    cond.args.push(f.player.toLowerCase());
  }
  return cond;
}

/** The text filter over the ledger: each word in the character's name, or in a note of one of its lines. */
function ledgerWords(q: string | undefined): Cond {
  const cond: Cond = { where: [], args: [] };
  const words = (q ?? "").slice(0, PAGE_TEXT_MAX).toLowerCase().split(/\s+/).filter(Boolean).slice(0, PAGE_WORDS_MAX);
  for (const word of words) {
    const like = `%${word.replace(/[!%_]/g, "!$&")}%`;
    cond.where.push("(lower(l.player) like ? escape '!' or exists (select 1 from participation t where t.arc = l.arc and t.phase = l.phase and t.player = l.player and lower(t.text) like ? escape '!'))");
    cond.args.push(like, like);
  }
  return cond;
}

const CALL_COLUMNS = "c.n, c.ts, c.role, c.client, c.tool, c.args, c.result, c.is_error, c.ms, c.story, c.player, c.agent, ag.name as agent_name, c.ticket, c.turn";
const CALL_FROM = "tool_call c left join agent ag on ag.id = c.agent";
type CallRow = { n: number | string; ts: string; role: string; client: string; tool: string; args: string; result: string; is_error: number; ms: number; story: string | null; player: string | null; agent: string | null; agent_name: string | null; ticket: number | string | null; turn: number | string | null };

function toCall(r: CallRow): ToolCall {
  return {
    ts: r.ts,
    role: r.role,
    client: r.client,
    tool: r.tool,
    args: r.args,
    result: r.result,
    isError: Number(r.is_error) === 1,
    ms: Number(r.ms),
    story: r.story ?? undefined,
    player: r.player ?? undefined,
    ...(r.agent ? { agent: r.agent, ...(r.agent_name ? { agentName: r.agent_name } : {}) } : {}),
    n: Number(r.n),
    ...(r.ticket !== null && r.ticket !== undefined ? { ticket: Number(r.ticket) } : {}),
    // read back too (#357): the Turns page marks a turn by the calls it made
    ...(r.turn !== null && r.turn !== undefined ? { turn: Number(r.turn) } : {}),
  };
}

function callCond(f: CallFilter): Cond {
  const where: string[] = [];
  const args: unknown[] = [];
  const eq = (column: string, value: string | undefined) => {
    if (!value) return;
    where.push(`${column} = ?`);
    args.push(value);
  };
  eq("c.tool", f.tool);
  eq("c.role", f.role);
  eq("c.agent", f.agent);
  eq("c.story", f.story);
  eq("c.player", f.player);
  if (f.errorsOnly) where.push("c.is_error = 1");
  if (f.since) {
    where.push("c.ts >= ?");
    args.push(f.since);
  }
  if (f.afterN !== undefined) {
    where.push("c.n > ?");
    args.push(f.afterN);
  }
  if (f.ticket !== undefined) {
    where.push("c.ticket = ?");
    args.push(f.ticket);
  }
  if (f.turn !== undefined) {
    where.push("c.turn = ?");
    args.push(f.turn);
  }
  if (f.turns) {
    // no turn named: no call
    where.push(f.turns.length ? `c.turn in (${f.turns.map(() => "?").join(", ")})` : "1 = 0");
    args.push(...f.turns);
  }
  return { where, args };
}

type EventRow = { n: number | string; ts: string; type: string; player: string | null; scene: string | null; actor: string | null; kind: string | null; raw: string };
const EVENT_COLUMNS = "n, ts, type, player, scene, actor, kind, raw";
const toEvent = (r: EventRow): GameEvent => ({ n: Number(r.n), ts: r.ts, type: r.type, player: r.player ?? undefined, scene: r.scene ?? undefined, actor: r.actor ?? undefined, kind: r.kind ?? undefined, raw: r.raw });

function eventCond(f: EventFilter): Cond {
  const where: string[] = [];
  const args: unknown[] = [];
  const eq = (column: string, value: string | undefined) => {
    if (!value) return;
    where.push(`${column} = ?`);
    args.push(value);
  };
  eq("type", f.type);
  eq("player", f.player);
  eq("scene", f.scene);
  if (f.afterN !== undefined) {
    where.push("n > ?");
    args.push(f.afterN);
  }
  if (f.since) {
    where.push("ts >= ?");
    args.push(f.since);
  }
  return { where, args };
}

function approvalCond(f: ApprovalFilter): Cond {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.states?.length) {
    where.push(`p.state in (${f.states.map(() => "?").join(", ")})`);
    args.push(...f.states);
  }
  if (f.role) {
    where.push("p.role = ?");
    args.push(f.role);
  }
  if (f.unasked !== undefined) where.push(f.unasked ? "p.how = 'autonomy'" : "(p.how is null or p.how <> 'autonomy')");
  if (f.since) {
    where.push("p.created >= ?");
    args.push(f.since);
  }
  return { where, args };
}

const TELL_COLUMNS = "n, key, ts, sender, sent_to, text, place, name, mode, decision, reason, note, answered";

function tellCond(f: TellFilter): Cond {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.name) {
    where.push("lower(name) = ?");
    args.push(f.name.trim().toLowerCase());
  }
  if (f.decision) {
    where.push("decision = ?");
    args.push(f.decision);
  }
  if (f.from) {
    where.push("sender = ?");
    args.push(f.from.trim().toLowerCase());
  }
  return { where, args };
}

function turnCond(f: TurnFilter): Cond {
  const where: string[] = [];
  const args: unknown[] = [];
  if (f.name) {
    where.push("lower(name) = ?");
    args.push(f.name.trim().toLowerCase());
  }
  if (f.state) {
    where.push("state = ?");
    args.push(f.state);
  }
  if (f.player) {
    where.push("player = ?");
    args.push(f.player.trim().toLowerCase());
  }
  if (f.lane) {
    where.push("lane = ?");
    args.push(f.lane);
  }
  if (f.why) {
    // a prefix compared as text, so that a % or _ in it is no pattern
    where.push("substr(why, 1, ?) = ?");
    args.push(f.why.length, f.why);
  }
  return { where, args };
}

function build(db: Db, kind: string, where: string): Store {
  return {
    kind,
    where,

    async openStory(s, now) {
      await db.run("insert into story (id, player, title, status, brief, created, updated) values (?, ?, ?, 'open', ?, ?, ?)", [s.id, s.player, s.title, s.brief, now, now]);
      return (await this.getStory(s.id)) as Story;
    },

    async getStory(id) {
      const row = (await db.all<StoryRow>(`select ${STORY_COLUMNS} from story s where s.id = ?`, [id]))[0];
      return row ? toStory(row) : undefined;
    },

    async listStories(filter) {
      const where: string[] = [];
      const args: string[] = [];
      if (filter.player) {
        where.push("s.player = ?");
        args.push(filter.player);
      }
      if (filter.status) {
        where.push("s.status = ?");
        args.push(filter.status);
      }
      if (filter.archived !== "with") where.push(filter.archived === "only" ? "s.archived = 1" : "s.archived = 0");
      const rows = await db.all<StoryRow & { notes: number | string; lastnote?: string | null; lastNote?: string | null }>(
        `select ${STORY_COLUMNS}, ` +
          "(select count(*) from story_note n where n.story = s.id) as notes, " +
          "(select max(ts) from story_note n where n.story = s.id) as lastnote from story s" +
          (where.length ? ` where ${where.join(" and ")}` : "") +
          " order by s.updated desc, s.id limit ?",
        [...args, Math.max(1, Math.min(500, filter.limit ?? 50))],
      );
      return rows.map(({ lastnote, lastNote, notes, ...s }) => ({ ...toStory(s), notes: Number(notes), lastNote: lastnote ?? lastNote ?? undefined }));
    },

    async setBrief(id, brief, now) {
      await db.run("update story set brief = ?, updated = ? where id = ?", [brief, now, id]);
    },

    async addNote(id, kind, text, now) {
      await db.run("insert into story_note (story, ts, kind, text) values (?, ?, ?, ?)", [id, now, kind, text]);
      await db.run("update story set updated = ? where id = ?", [now, id]);
    },

    async notes(id, last) {
      const rows = await db.all<StoryNote>("select ts, kind, text from story_note where story = ? order by n desc limit ?", [id, last]);
      return rows.reverse();
    },

    async closeStory(id, now, result = "done") {
      await db.run("update story set status = 'closed', result = ?, updated = ? where id = ?", [result, now, id]);
    },

    async archiveStory(id, archived, now) {
      await db.run("update story set archived = ?, updated = ? where id = ?", [archived ? 1 : 0, now, id]);
    },

    async countOpen(player) {
      const r = await db.all<{ c: number | string }>("select count(*) as c from story where player = ? and status = 'open'", [player]);
      return Number(r[0]?.c ?? 0);
    },

    async storyRunData(id) {
      return (await db.all<{ data: string }>("select data from story_run where story = ?", [id]))[0]?.data;
    },

    async saveStoryRun(run, data) {
      // A scene can finish an awaited bridge call after its run has ended. A late save must
      // never bring a terminal run back into the active index.
      await db.run(`insert into story_run (story, player, plan, state, data) values (?, ?, ?, ?, ?)
        on conflict (story) do update set state = excluded.state, data = excluded.data
        where story_run.state = 'running'`, [run.story, run.player, run.content, run.state, data]);
    },

    async hasStoryStart(start, now) {
      const match = storyStartMatch(start, now);
      const rows = await db.all("select plan from story_start where " + match.sql, match.args);
      return rows.length === 1;
    },

    async admitStoryRun(run, data, start, now) {
      const match = storyStartMatch(start, now);
      // Hold the qualifying row until the insert's trigger attaches it. SQLite holds its writer
      // lock for the entire statement. PostgreSQL locks the row so a sweep or second start cannot take it.
      const lock = kind === "postgres" ? " for update" : "";
      const rows = await db.all(
        "insert into story_run (story, player, plan, state, data) select ?, ?, ?, ?, ? " +
        "where exists (select 1 from story_start where " + match.sql + lock + ") returning story",
        [run.story, run.player, run.content, run.state, data, ...match.args],
      );
      return rows.length === 1;
    },

    async activeStoryRuns(player, plan) {
      const rows = player === undefined
        ? await db.all<{ story: string }>("select story from story_run where state = 'running'")
        : plan === undefined
          ? await db.all<{ story: string }>("select story from story_run where state = 'running' and player = ?", [player])
          : await db.all<{ story: string }>("select story from story_run where state = 'running' and player = ? and plan = ?", [player, plan]);
      return rows.map((r) => r.story);
    },

    async queuedStoryStarts(player, after) {
      const where = ["story is null", "offer is null"];
      const args: string[] = [];
      if (player !== undefined) {
        where.push("player = ?");
        args.push(player);
      }
      if (after !== undefined) {
        where.push("ts > ?");
        args.push(after);
      }
      const rows = await db.all<Omit<StoryStart, "value" | "agent" | "arc"> & { value: string | number; agent: string | null; arc: string | null }>(
        `select player, plan, version, ts, role, client, agent, caller, value, arc from story_start where ${where.join(" and ")} order by ts, plan`, args);
      return rows.map(({ value, agent, arc, ...row }) => ({ ...row, value: Number(value), ...(agent ? { agent } : {}), ...(arc ? { arc } : {}) }));
    },

    async reserveStoryStart(s, limits = {}) {
      const budget = storyStartBudget(s, limits);
      const insert = async (connection: Pick<Db, "all">) => {
        const rows = await connection.all("insert into story_start (player, plan, version, ts, role, client, agent, caller, value, arc, offer, expires) " +
          "select ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? where " + budget.sql +
          " on conflict (player, plan) do update set version = excluded.version, ts = excluded.ts, role = excluded.role, " +
          "client = excluded.client, agent = excluded.agent, caller = excluded.caller, value = excluded.value, " +
          "arc = excluded.arc, offer = excluded.offer, expires = excluded.expires " +
          "where story_start.story is null and (story_start.expires <= excluded.ts or " +
          "(story_start.expires is null and story_start.ts <= ?) or story_start.offer = excluded.offer) returning plan",
          [s.player, s.plan, s.version, s.ts, s.role, s.client, s.agent ?? null, s.caller, s.value, s.arc ?? null,
            s.offer ?? null, s.expires ?? null, ...budget.args, storyStartCutoff(s.ts)]);
        return rows.length === 1;
      };
      // The PostgreSQL statement takes a fresh snapshot after the locks are acquired.
      return budget.keys.length ? db.alone(insert, budget.keys) : insert(db);
    },

    async storyReservation(story) {
      return Number((await db.all<{ v: number | string }>("select coalesce(sum(value), 0) as v from story_start where story = ?", [story]))[0]?.v ?? 0);
    },

    async useStoryReservation(story, value) {
      await db.run("update story_start set value = case when value > ? then value - ? else 0 end where story = ?", [value, value, story]);
    },

    async dropStoryStart(player, plan, offer) {
      const rows = await db.all("delete from story_start where player = ? and plan = ? and coalesce(offer, '') = ? and story is null returning plan", [player, plan, offer ?? ""]);
      return rows.length > 0;
    },

    async resizeStoryStart(queued, start, limits) {
      const budget = storyStartBudget(start, limits);
      const match = storyStartMatch(queued, start.ts);
      const update = async (connection: Pick<Db, "all">) => {
        const rows = await connection.all(
          "update story_start set value = ?, arc = ?, role = ?, client = ?, agent = ?, caller = ? " +
          "where " + match.sql + " and ts = ? and " + budget.sql + " returning plan",
          [start.value, start.arc ?? null, start.role, start.client, start.agent ?? null, start.caller, ...match.args, queued.ts, ...budget.args],
        );
        return rows.length === 1;
      };
      return budget.keys.length ? db.alone(update, budget.keys) : update(db);
    },

    async sweepStoryOffers(now) {
      await db.run("delete from story_start where offer is not null and story is null and expires <= ?", [now]);
    },

    async budgetGiftAmounts(f, now) {
      const rows = budgetGiftRows(f, now);
      const [sum] = await db.all<BudgetGiftRow>("select " + budgetGiftAmountsSql + " from (" + rows.sql + ") totals", rows.args);
      return toBudgetGiftAmounts(sum!);
    },

    async budgetGiftGroups(since, now) {
      const keys = "player, role, client, agent";
      const rows = budgetGiftRows({ since }, now, undefined, keys + ", ");
      const groups = await db.all<Omit<BudgetGiftGroup, keyof BudgetGiftAmounts> & BudgetGiftRow>(
        "select " + keys + ", " + budgetGiftAmountsSql + " from (" + rows.sql + ") totals group by " + keys + " having sum(value) > 0", rows.args,
      );
      return groups.map(({ player, role, client, agent, ...sum }) => ({ player, role, client, agent, ...toBudgetGiftAmounts(sum) }));
    },

    async budgetGiftSum(f, except, now = new Date().toISOString()) {
      const query = budgetGiftQuery(f, now, except);
      const [row] = await db.all<{ value: string | number }>(query.sql, query.args);
      return Number(row?.value ?? 0);
    },

    async recordCall(c) {
      await db.run("insert into tool_call (ts, role, client, tool, args, result, is_error, ms, story, player, agent, ticket, turn) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
        c.ts,
        c.role,
        c.client,
        c.tool,
        clip(c.args),
        clip(c.result),
        c.isError ? 1 : 0,
        Math.round(c.ms),
        c.story ?? null,
        c.player ?? null,
        c.agent ?? null,
        c.ticket ?? null,
        c.turn ?? null,
      ]);
    },

    async calls(f) {
      const { where, args } = callCond(f);
      return (await db.all<CallRow>(`select ${CALL_COLUMNS} from ${CALL_FROM}${whereOf(where)} order by c.n desc limit ?`, [...args, Math.max(1, Math.min(500, f.limit ?? 50))])).map(toCall);
    },

    async callsPage(scope, narrow, ask) {
      const more = wordsCond(ask.q, ["c.tool", "c.player", "c.story", "ag.name", "c.args"]);
      if (narrow.who) {
        // an agent's id, or the role of a call that came with no agent's key
        more.where.push(AGENT_ID.test(narrow.who) ? "c.agent = ?" : "c.agent is null and c.role = ?");
        more.args.push(narrow.who);
      }
      if (narrow.tool) {
        more.where.push("c.tool = ?");
        more.args.push(narrow.tool);
      }
      if (narrow.result) more.where.push(narrow.result === "failed" ? "c.is_error = 1" : "c.is_error = 0");
      const page = await pageOf<CallRow>(db, { columns: CALL_COLUMNS, from: CALL_FROM, n: "c.n", scope: callCond(scope), narrow: more, sorts: { when: "c.n", tool: "c.tool", took: "c.ms", for: "c.player" }, ask });
      return { ...page, rows: page.rows.map(toCall) };
    },

    async callChoices(scope) {
      const rows = await tally(db, CALL_FROM, ["c.agent", "ag.name", "c.role", "c.tool", "c.is_error"], callCond(scope));
      return {
        who: choicesOf(rows, (v) => v[0] ?? v[2], (v) => (v[0] ? v[1] : undefined)),
        tool: choicesOf(rows, (v) => v[3]),
        result: choicesOf(rows, (v) => (Number(v[4]) === 1 ? "failed" : "ok")),
      };
    },

    async saveContent(c, by, now) {
      const old = (await db.all<Content>("select * from content where id = ?", [c.id]))[0];
      if (!old) {
        await db.run("insert into content (id, kind, title, summary, text, data, state, author, starts, ends, scope, created, updated, version) values (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, 1)", [
          c.id, c.kind, c.title, c.summary, c.text, c.data, c.author, c.starts ?? null, c.ends ?? null, scopeText(c.scope), now, now,
        ]);
        await db.run("insert into content_history (content, ts, who, what, title, text) values (?, ?, ?, ?, ?, ?)", [c.id, now, by, "created", c.title, c.text]);
      } else {
        if (old.kind !== c.kind) throw new Error(`${c.id} is a ${old.kind}; a piece of content keeps its kind`);
        await db.run("update content set title = ?, summary = ?, text = ?, data = ?, author = ?, starts = ?, ends = ?, scope = ?, updated = ?, version = version + 1 where id = ?", [
          c.title, c.summary, c.text, c.data, c.author, c.starts ?? null, c.ends ?? null, scopeText(c.scope), now, c.id,
        ]);
        // a change of where it applies is said in the history: it changes what agents are told
        const was = parseScope((old as { scope?: string | null }).scope as string | null);
        const what = sameScope(was, c.scope) ? "edited" : `edited (${scopeChange(was, c.scope)})`;
        await db.run("insert into content_history (content, ts, who, what, title, text) values (?, ?, ?, ?, ?, ?)", [c.id, now, by, what, c.title, c.text]);
      }
      return (await this.getContent(c.id)) as Content;
    },

    async getContent(id) {
      const r = (await db.all<ContentRow>("select * from content where id = ?", [id]))[0];
      return r ? contentOf(r) : undefined;
    },

    async listContent(f) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.kind) {
        where.push("kind = ?");
        args.push(f.kind);
      }
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      }
      const rows = await db.all<ContentRow>(`select * from content${where.length ? ` where ${where.join(" and ")}` : ""} order by kind, updated desc limit 500`, args);
      return rows.map(contentOf);
    },

    async setContentState(id, state, by, now) {
      const old = await this.getContent(id);
      if (!old) throw new Error(`no content ${id}`);
      // the state it already has: nothing is written, and no history line (#529)
      if (old.state === state) return;
      await db.run("update content set state = ?, updated = ? where id = ?", [state, now, id]);
      await db.run("insert into content_history (content, ts, who, what, title, text) values (?, ?, ?, ?, ?, ?)", [id, now, by, `${old.state} -> ${state}`, old.title, ""]);
    },

    async moveContentState(id, from, to, by, now) {
      const moved = await db.all<{ title: string }>("update content set state = ?, updated = ? where id = ? and state = ? returning title", [to, now, id, from]);
      if (moved.length !== 1) return false;
      await db.run("insert into content_history (content, ts, who, what, title, text) values (?, ?, ?, ?, ?, ?)", [id, now, by, `${from} -> ${to}`, moved[0]?.title ?? "", ""]);
      return true;
    },

    async contentHistory(id) {
      return db.all("select ts, who, what, title, text from content_history where content = ? order by n desc limit 100", [id]);
    },

    async startArcRun(arc, now) {
      await db.run("insert into arc_run (arc, state, phase, phase_started, count, started, updated) values (?, 'running', 0, ?, 0, ?, ?)", [arc, now, now, now]);
      return (await this.getArcRun(arc)) as ArcRun;
    },

    async getArcRun(arc) {
      const row = (await db.all<ArcRunRow>("select * from arc_run where arc = ?", [arc]))[0];
      return row ? toArcRun(row) : undefined;
    },

    async listArcRuns(states) {
      const rows = await db.all<ArcRunRow>(`select * from arc_run${states?.length ? ` where state in (${states.map(() => "?").join(", ")})` : ""} order by updated desc limit 200`, states ? [...states] : []);
      return rows.map(toArcRun);
    },

    async arcRunsNamingStory(plan) {
      const rows = await db.all<ArcRunRow>(`select r.* from arc_phase_story s join arc_run r on r.arc = s.arc and r.phase = s.phase
        where s.story = ? and r.state in ('running', 'suspended') order by r.arc`, [plan]);
      return rows.map(toArcRun);
    },

    async updateArcRun(arc, change, now) {
      const set: string[] = ["updated = ?"];
      const args: unknown[] = [now];
      const column = { state: "state", phase: "phase", phaseStarted: "phase_started", count: "count", ended: "ended", suspendedAt: "suspended_at", suspendedBy: "suspended_by", endCause: "end_cause", outcome: "outcome" } as const;
      for (const key of Object.keys(column) as Array<keyof typeof column>) {
        if (change[key] === undefined) continue;
        set.push(`${column[key]} = ?`);
        args.push(change[key]);
      }
      await db.run(`update arc_run set ${set.join(", ")} where arc = ?`, [...args, arc]);
    },

    async getArcSchedule(arc) {
      const row = (await db.all<ArcScheduleRow>("select * from arc_schedule where arc = ?", [arc]))[0];
      return row ? toArcSchedule(row) : undefined;
    },

    async listArcSchedules(states) {
      const rows = await db.all<ArcScheduleRow>(`select * from arc_schedule${states?.length ? ` where state in (${states.map(() => "?").join(", ")})` : ""} order by armed_at, arc limit 500`, states ? [...states] : []);
      return rows.map(toArcSchedule);
    },

    async putArcSchedule(r) {
      await db.run(
        "insert into arc_schedule (arc, state, armed_by, armed_at, armed_version, status, met_since, updated) values (?, ?, ?, ?, ?, ?, ?, ?) on conflict (arc) do update set state = excluded.state, armed_by = excluded.armed_by, armed_at = excluded.armed_at, armed_version = excluded.armed_version, status = excluded.status, met_since = excluded.met_since, updated = excluded.updated",
        [r.arc, r.state, r.armedBy ?? null, r.armedAt ?? null, r.armedVersion ?? null, r.status, r.metSince, r.updated],
      );
    },

    async addLesson(l, now) {
      const rows = await db.all<{ n: number | string }>(
        "insert into lesson (text, scope, state, source, proposal, feedback, by, created, updated, given) values (?, ?, 'active', ?, ?, ?, ?, ?, ?, 0) returning n",
        [l.text, l.scope, l.source, l.proposal ?? null, JSON.stringify(l.feedback ?? []), l.by, now, now],
      );
      return (await this.getLesson(Number(rows[0]?.n))) as Lesson;
    },

    async getLesson(n) {
      const row = (await db.all<LessonRow>("select * from lesson where n = ?", [n]))[0];
      return row ? toLesson(row) : undefined;
    },

    async listLessons(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      }
      if (f.scopes?.length) {
        where.push(`scope in (${f.scopes.map(() => "?").join(", ")})`);
        args.push(...f.scopes);
      }
      const rows = await db.all<LessonRow>(`select * from lesson${where.length ? ` where ${where.join(" and ")}` : ""} order by n limit 1000`, args);
      return rows.map(toLesson);
    },

    async setLessonState(n, state, by, now) {
      await db.run("update lesson set state = ?, retired_by = ?, updated = ? where n = ?", [state, state === "retired" ? by : null, now, n]);
    },

    async playerNotes(f) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.player !== undefined) {
        where.push("player = ?");
        args.push(f.player);
      }
      if (f.name !== undefined) {
        where.push("name = ?");
        args.push(f.name);
      }
      return (await db.all<NoteRow>(`select * from player_note${where.length ? ` where ${where.join(" and ")}` : ""} order by n limit 1000`, args)).map(toNote);
    },

    async getPlayerNote(n) {
      const row = (await db.all<NoteRow>("select * from player_note where n = ?", [n]))[0];
      return row ? toNote(row) : undefined;
    },

    async addPlayerNote(x, now) {
      const rows = await db.all<{ n: number | string }>(
        "insert into player_note (player, name, text, source, by, turn, created, updated) values (?, ?, ?, ?, ?, ?, ?, ?) returning n",
        [x.player, x.name, x.text, x.source, x.by, x.turn ?? null, now, now],
      );
      return (await this.getPlayerNote(Number(rows[0]?.n))) as PlayerNote;
    },

    async editPlayerNote(n, text, by, source, now) {
      await db.run("update player_note set text = ?, by = ?, source = ?, updated = ? where n = ?", [text, by, source, now, n]);
      return this.getPlayerNote(n);
    },

    async deletePlayerNote(n) {
      return (await db.all("delete from player_note where n = ? returning n", [n])).length > 0;
    },

    async putSessionBlob(b, now) {
      await db.alone(async (locked) => {
        // A runner that claimed before a rule change can finish, but its history cannot reappear.
        if ((sessionParts(b.session)?.revision ?? "") !== await sessionRulesRevision(locked)) return;
        await locked.run(
          `insert into session_blob (key, session, name, player, agent, data, size, updated) values (?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (key) do update set data = excluded.data, size = excluded.size, updated = excluded.updated, agent = excluded.agent`,
          [b.key, b.session, b.name, b.player, b.agent, b.data, Buffer.byteLength(b.data, "utf8"), now],
        );
      }, [SESSION_RULES_KEY]);
    },

    async getSessionBlob(key) {
      return (await db.all<{ data: string }>("select data from session_blob where key = ?", [key]))[0]?.data;
    },

    async sessionKeys(prefix) {
      // a prefix is matched as text, not as a pattern: _ and % are a key's own characters
      const rows = await db.all<{ key: string }>("select key from session_blob where substr(key, 1, ?) = ? order by key", [prefix.length, prefix]);
      return rows.map((r) => r.key);
    },

    async deleteSessionBlob(key) {
      await db.run("delete from session_blob where key = ?", [key]);
    },

    async sessions(f) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.player !== undefined) {
        where.push("player = ?");
        args.push(f.player);
      }
      if (f.name !== undefined) {
        where.push("name = ?");
        args.push(f.name);
      }
      const rows = await db.all<{ key: string; session: string; name: string; player: string; agent: string; size: number | string; updated: string }>(
        `select key, session, name, player, agent, size, updated from session_blob${where.length ? ` where ${where.join(" and ")}` : ""} order by updated desc limit 500`,
        args,
      );
      return rows.map((r) => ({ ...r, size: Number(r.size) }));
    },

    async forgetSessions(f) {
      const where: string[] = [];
      const args: unknown[] = [];
      for (const [col, v] of [["session", f.session], ["player", f.player], ["name", f.name]] as const) {
        if (v !== undefined) {
          where.push(`${col} = ?`);
          args.push(v);
        }
      }
      if (f.before !== undefined) {
        where.push("updated < ?");
        args.push(f.before);
      }
      // never every conversation by a filter that is empty
      if (!where.length) return 0;
      return (await db.all(`delete from session_blob where ${where.join(" and ")} returning key`, args)).length;
    },

    async countGiven(ns) {
      const list = ns.filter((n) => Number.isInteger(n));
      if (!list.length) return;
      await db.run(`update lesson set given = given + 1 where n in (${list.map(() => "?").join(", ")})`, list);
    },

    async addProposal(p, now) {
      const rows = await db.all<{ n: number | string }>(
        "insert into proposal (kind, state, scope, text, title, base, why, feedback, run, by, created) values (?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?) returning n",
        [p.kind, p.scope, p.text, p.title ?? null, p.base ?? null, p.why, JSON.stringify(p.feedback), p.run ?? null, p.by, now],
      );
      return (await this.getProposal(Number(rows[0]?.n))) as Proposal;
    },

    async getProposal(n) {
      const row = (await db.all<ProposalRow>("select * from proposal where n = ?", [n]))[0];
      return row ? toProposal(row) : undefined;
    },

    async listProposals(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      }
      if (f.kind) {
        where.push("kind = ?");
        args.push(f.kind);
      }
      if (f.run !== undefined) {
        where.push("run = ?");
        args.push(f.run);
      }
      const rows = await db.all<ProposalRow>(`select * from proposal${where.length ? ` where ${where.join(" and ")}` : ""} order by n desc limit ${Math.min(Math.max(1, f.limit ?? 200), 1000)}`, args);
      return rows.map(toProposal);
    },

    async decideProposal(n, state, by, now, o = {}) {
      const before = await this.getProposal(n);
      if (!before || before.state !== "draft") return false;
      await db.run("update proposal set state = ?, decided_by = ?, decided_at = ?, decided_why = ?, result = ? where n = ? and state = 'draft'", [state, by, now, o.why ?? null, o.result ?? null, n]);
      return (await this.getProposal(n))?.decidedAt === now;
    },

    async setProposalResult(n, result) {
      await db.run("update proposal set result = ? where n = ?", [result, n]);
    },

    async addReviewRun(r, now) {
      const rows = await db.all<{ n: number | string }>("insert into review_run (scope, by, state, created) values (?, ?, 'queued', ?) returning n", [JSON.stringify(r.scope), r.by, now]);
      return (await this.getReviewRun(Number(rows[0]?.n))) as ReviewRun;
    },

    async getReviewRun(n) {
      const row = (await db.all<ReviewRunRow>("select * from review_run where n = ?", [n]))[0];
      return row ? toReviewRun(row) : undefined;
    },

    async listReviewRuns(f = {}) {
      const where = f.states?.length ? ` where state in (${f.states.map(() => "?").join(", ")})` : "";
      const rows = await db.all<ReviewRunRow>(`select * from review_run${where} order by n desc limit ${Math.min(Math.max(1, f.limit ?? 50), 500)}`, [...(f.states ?? [])]);
      return rows.map(toReviewRun);
    },

    async claimReviewRun(tokenHash, expires, now, ran) {
      const next = (await db.all<ReviewRunRow>("select * from review_run where state = 'queued' order by n limit 1"))[0];
      if (!next) return undefined;
      await db.run("update review_run set state = 'running', started = ?, token_hash = ?, expires = ?, prompt = ?, lessons = ? where n = ? and state = 'queued'", [now, tokenHash, expires, ran.prompt ?? null, ran.lessons ? JSON.stringify(ran.lessons) : null, next.n]);
      const run = await this.getReviewRun(Number(next.n));
      return run?.state === "running" && run.started === now ? run : undefined;
    },

    async reviewRunByToken(tokenHash) {
      const row = (await db.all<ReviewRunRow>("select * from review_run where token_hash = ? and state = 'running'", [tokenHash]))[0];
      return row ? { ...toReviewRun(row), expires: row.expires ?? "" } : undefined;
    },

    async endReviewRun(n, state, now, o = {}) {
      const before = await this.getReviewRun(n);
      if (!before || (before.state !== "running" && before.state !== "queued")) return false;
      await db.run(
        "update review_run set state = ?, ended = ?, summary = ?, tokens_in = ?, tokens_out = ?, model = ?, cost = ?, token_hash = null, expires = null where n = ? and state in ('running', 'queued')",
        [state, now, o.summary ?? null, o.tokensIn ?? null, o.tokensOut ?? null, o.model ?? null, o.cost ?? null, n],
      );
      return true;
    },

    async saveFeedback(f, now) {
      const old = (await db.all<FeedbackRow>("select * from feedback where kind = ? and subject = ? and by = ?", [f.kind, f.subject, f.by]))[0];
      if (old) {
        await db.run("update feedback set verdict = ?, text = ?, context = ?, name = ?, mode = ?, prompt_version = ?, lessons = ?, updated = ? where n = ?", [f.verdict, f.text, f.context, f.name ?? null, f.mode ?? null, f.promptVersion ?? null, f.lessons ?? null, now, old.n]);
        return (await this.getFeedback(Number(old.n))) as Feedback;
      }
      const rows = await db.all<{ n: number | string }>(
        "insert into feedback (kind, subject, name, mode, verdict, text, context, prompt_version, lessons, by, ts, updated, state) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open') returning n",
        [f.kind, f.subject, f.name ?? null, f.mode ?? null, f.verdict, f.text, f.context, f.promptVersion ?? null, f.lessons ?? null, f.by, now, now],
      );
      return (await this.getFeedback(Number(rows[0]?.n))) as Feedback;
    },

    async getFeedback(n) {
      const row = (await db.all<FeedbackRow>("select * from feedback where n = ?", [n]))[0];
      return row ? toFeedback(row) : undefined;
    },

    async listFeedback(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      }
      if (f.kind) {
        where.push("kind = ?");
        args.push(f.kind);
      }
      if (f.subject) {
        where.push("subject = ?");
        args.push(f.subject);
      }
      const rows = await db.all<FeedbackRow>(`select * from feedback${where.length ? ` where ${where.join(" and ")}` : ""} order by updated desc, n desc limit ?`, [...args, Math.max(1, Math.min(500, f.limit ?? 200))]);
      return rows.map(toFeedback);
    },

    async setFeedbackState(n, state, now) {
      await db.run("update feedback set state = ?, updated = ? where n = ?", [state, now, n]);
    },

    async deleteFeedback(n) {
      return (await db.all("delete from feedback where n = ? returning n", [n])).length > 0;
    },

    async promptVersions(slot) {
      const rows = await db.all<PromptRow>("select * from prompt_version where slot = ? order by version desc limit 200", [slot]);
      return rows.map(toPromptVersion);
    },

    async getPromptVersion(slot, version) {
      const row = (await db.all<PromptRow>("select * from prompt_version where slot = ? and version = ?", [slot, version]))[0];
      return row ? toPromptVersion(row) : undefined;
    },

    async addPromptVersion(v, now) {
      const top = (await db.all<{ n: number | string | null }>("select max(version) as n from prompt_version where slot = ?", [v.slot]))[0]?.n;
      const version = Number(top ?? 0) + 1;
      // two people saving at once: the second insert fails on the key, and says so
      await db.run("insert into prompt_version (slot, version, text, base_hash, by, created, why, proposal) values (?, ?, ?, ?, ?, ?, ?, ?)", [v.slot, version, v.text, v.baseHash, v.by, now, v.why ?? null, v.proposal ?? null]);
      return (await this.getPromptVersion(v.slot, version)) as PromptVersion;
    },

    async addArcLog(arc, kind, text, now) {
      await db.run("insert into arc_log (arc, ts, kind, text) values (?, ?, ?, ?)", [arc, now, kind, text]);
      await db.run("update arc_run set updated = ? where arc = ?", [now, arc]);
    },

    async arcLog(arc, last) {
      const rows = await db.all<ArcLogEntry>("select ts, kind, text from arc_log where arc = ? order by n desc limit ?", [arc, last]);
      return rows.reverse();
    },

    async addWorldChange(c, now) {
      if ((await db.all("select id from world_change where key = ? and state <> 'removed'", [c.key])).length) return false;
      await db.run("insert into world_change (id, key, arc, phase, kind, spec, state, objects, created, updated) values (?, ?, ?, ?, ?, ?, 'wanted', '[]', ?, ?)", [
        c.id,
        c.key,
        c.arc ?? null,
        c.phase ?? null,
        c.kind,
        c.spec,
        now,
        now,
      ]);
      return true;
    },

    async getWorldChange(id) {
      return (await db.all<WorldRow>(`select ${WORLD_COLUMNS} from world_change where id = ?`, [id])).map(toWorld)[0];
    },

    async worldChanges(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.arc) {
        where.push("arc = ?");
        args.push(f.arc);
      }
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      } else if (!f.states) {
        where.push("state <> 'removed'");
      }
      args.push(Math.max(1, Math.min(2000, f.limit ?? 500)));
      // in the order they were placed; `newest`: the last changed first, for a list that is cut at its limit (what was taken out)
      return (await db.all<WorldRow>(`select ${WORLD_COLUMNS} from world_change${where.length ? ` where ${where.join(" and ")}` : ""} order by ${f.newest ? "updated desc, key" : "created, key"} limit ?`, args)).map(toWorld);
    },

    async updateWorldChange(id, change, now) {
      const sets = ["updated = ?"];
      const args: unknown[] = [now];
      if (change.state !== undefined) {
        sets.push("state = ?");
        args.push(change.state);
      }
      if (change.objects !== undefined) {
        sets.push("objects = ?");
        args.push(change.objects);
      }
      if (change.boot !== undefined) {
        sets.push("boot = ?");
        args.push(change.boot);
      }
      if (change.result !== undefined) {
        sets.push("result = ?");
        args.push(change.result);
      }
      args.push(id);
      await db.run(`update world_change set ${sets.join(", ")} where id = ?`, args);
    },

    async addParticipation(p) {
      await db.run("insert into participation (ts, player, arc, phase, what, amount, text) values (?, ?, ?, ?, ?, ?, ?)", [p.ts, p.player, p.arc, p.phase, p.what, p.amount, p.text]);
    },

    async participation(f) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.arc) {
        where.push("arc = ?");
        args.push(f.arc);
      }
      if (f.phase !== undefined) {
        where.push("phase = ?");
        args.push(f.phase);
      }
      if (f.player) {
        where.push("player = ?");
        args.push(f.player);
      }
      args.push(Math.max(1, Math.min(2000, f.limit ?? 500)));
      const rows = await db.all<Participation>(`select ts, player, arc, phase, what, amount, text from participation${where.length ? ` where ${where.join(" and ")}` : ""} order by n desc limit ?`, args);
      return rows.map((r) => ({ ...r, phase: Number(r.phase), amount: Number(r.amount) }));
    },

    async ledgerPlayers(arc, phase) {
      const rows = await db.all<{ player: string }>("select player from participation where arc = ? and phase = ? group by player order by player", [arc, phase]);
      return rows.map((r) => r.player);
    },

    async ledgerPage(scope, narrow, ask) {
      const more = ledgerWords(ask.q);
      if (narrow.phase !== undefined) {
        more.where.push("l.phase = ?");
        more.args.push(narrow.phase);
      }
      if (narrow.paid) {
        more.where.push(`${LEDGER_PAID_SQL} = ?`);
        more.args.push(narrow.paid);
      }
      const page = await pageOf<LedgerRow>(db, { columns: LEDGER_COLUMNS, from: LEDGER_FROM, n: "l.n", scope: ledgerCond(scope), narrow: more, sorts: { when: "l.n", character: "lower(l.player)", counted: "l.amount", phase: "l.phase" }, ask });
      // the newest notes of the page's rows, in one read
      const players = [...new Set(page.rows.map((r) => r.player))];
      const notes = new Map<string, string[]>();
      if (players.length) {
        const lines = await db.all<{ arc: string; phase: number | string; player: string; text: string }>(
          `select arc, phase, player, text from participation where text <> '' and player in (${players.map(() => "?").join(", ")})${scope.arc ? " and arc = ?" : ""} order by n desc`,
          [...players, ...(scope.arc ? [scope.arc] : [])],
        );
        for (const line of lines) {
          const key = `${line.arc} ${Number(line.phase)} ${line.player}`;
          const had = notes.get(key) ?? [];
          if (had.length < 3) had.push(line.text);
          notes.set(key, had);
        }
      }
      return {
        ...page,
        rows: page.rows.map((r) => ({
          n: Number(r.n),
          arc: r.arc,
          phase: Number(r.phase),
          player: r.player,
          amount: Number(r.amount),
          entries: Number(r.entries),
          ts: r.ts,
          notes: notes.get(`${r.arc} ${Number(r.phase)} ${r.player}`) ?? [],
          paid: r.paid_state as LedgerPaid,
          ...(r.rewards !== null ? { payout: { rewards: r.rewards, ...(r.paid ? { paid: r.paid } : {}), ...(r.result ? { result: r.result } : {}) } } : {}),
        })),
      };
    },

    async ledgerChoices(scope) {
      const rows = await tally(db, LEDGER_FROM, ["l.phase", LEDGER_PAID_SQL], ledgerCond(scope));
      return { phase: choicesOf(rows, (v) => (v[0] === null ? null : String(Number(v[0]) + 1))), paid: choicesOf(rows, (v) => v[1]) };
    },

    async addPayout(p, now) {
      if ((await db.all("select n from payout where player = ? and arc = ? and phase = ?", [p.player, p.arc, p.phase])).length) return false;
      await db.run("insert into payout (player, arc, phase, rewards, created) values (?, ?, ?, ?, ?)", [p.player, p.arc, p.phase, p.rewards, now]);
      return true;
    },

    async payouts(f) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.player) {
        where.push("player = ?");
        args.push(f.player);
      }
      if (f.arc) {
        where.push("arc = ?");
        args.push(f.arc);
      }
      if (f.pending !== undefined) where.push(f.pending ? "paid is null" : "paid is not null");
      args.push(Math.max(1, Math.min(2000, f.limit ?? 500)));
      const rows = await db.all<{ n: number | string; player: string; arc: string; phase: number | string; rewards: string; created: string; paid: string | null; result: string | null }>(
        `select n, player, arc, phase, rewards, created, paid, result from payout${where.length ? ` where ${where.join(" and ")}` : ""} order by n asc limit ?`,
        args,
      );
      return rows.map((r) => ({ n: Number(r.n), player: r.player, arc: r.arc, phase: Number(r.phase), rewards: r.rewards, created: r.created, ...(r.paid ? { paid: r.paid } : {}), ...(r.result ? { result: r.result } : {}) }));
    },

    async markPayoutPaid(n, result, now) {
      await db.run("update payout set paid = ?, result = ? where n = ?", [now, result, n]);
    },

    async atomically(keys, work) {
      // the store as it is inside the step: its every statement on the step's own connection, and a nested `alone` part of it
      return db.transaction((h) => work(build({ run: h.run, all: h.all, alone: (inner) => inner(h), transaction: (inner) => inner(h), close: async () => undefined }, kind, where)), keys);
    },

    async closePayout(n, result, now) {
      return (await db.all("update payout set paid = ?, result = ? where n = ? and paid is null returning n", [now, result, n])).length === 1;
    },

    async themeTurns() {
      return (await db.all<ThemeTurnRow>("select theme, switched, switched_by, switched_at, force, since, cause, why, updated from theme_turn order by theme")).map(themeTurnOf);
    },

    async switchTheme(theme, on, by, now) {
      const rows = await db.all<ThemeTurnRow>(
        "insert into theme_turn (theme, switched, switched_by, switched_at, force, updated) values (?, ?, ?, ?, 'out', ?) on conflict (theme) do update set switched = excluded.switched, switched_by = excluded.switched_by, switched_at = excluded.switched_at, updated = excluded.updated returning theme, switched, switched_by, switched_at, force, since, cause, why, updated",
        [theme, on ? "on" : "off", by, now, now],
      );
      return themeTurnOf(rows[0] as ThemeTurnRow);
    },

    async turnTheme(theme, from, to, cause, why, now) {
      // a theme first seen has no row: it is on, and out of force
      await db.run("insert into theme_turn (theme, switched, force, updated) values (?, 'on', 'out', ?) on conflict (theme) do nothing", [theme, now]);
      const moved = await db.all<{ theme: string }>("update theme_turn set force = ?, since = ?, cause = ?, why = ?, updated = ? where theme = ? and force = ? returning theme", [to, now, cause, why.slice(0, 500), now, theme, from]);
      return moved.length === 1;
    },

    async noteTheme(theme, cause, why, now) {
      await db.run("insert into theme_turn (theme, switched, force, updated) values (?, 'on', 'out', ?) on conflict (theme) do nothing", [theme, now]);
      await db.run("update theme_turn set cause = ?, why = ?, updated = ? where theme = ?", [cause, why.slice(0, 500), now, theme]);
    },

    async getEventRun(event) {
      const rows = await db.all<EventRunRow>(`select ${EVENT_RUN_COLUMNS} from event_run where event = ?`, [event]);
      return rows[0] ? eventRunOf(rows[0]) : undefined;
    },

    async eventRuns(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      }
      args.push(Math.max(1, Math.min(2000, f.limit ?? 500)));
      const rows = await db.all<EventRunRow>(`select ${EVENT_RUN_COLUMNS} from event_run${where.length ? ` where ${where.join(" and ")}` : ""} order by updated desc limit ?`, args);
      return rows.map(eventRunOf);
    },

    async putEventRun(r, now) {
      const values = [r.state, r.herald ?? null, r.reward, r.rule, r.opened ?? null, r.closed ?? null, r.boot ?? null, r.alive ?? null, r.result ?? null, now];
      if ((await db.all("select event from event_run where event = ?", [r.event])).length) {
        await db.run("update event_run set state = ?, herald = ?, reward = ?, rule = ?, opened = ?, closed = ?, boot = ?, alive = ?, result = ?, updated = ? where event = ?", [...values, r.event]);
      } else {
        await db.run("insert into event_run (state, herald, reward, rule, opened, closed, boot, alive, result, updated, event) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [...values, r.event]);
      }
    },

    async attendance(event) {
      return (await db.all<AttendanceRow>(`select ${ATTENDANCE_COLUMNS} from attendance where event = ? order by first asc, player asc`, [event])).map(attendanceOf);
    },

    async openPresences(player) {
      const rows = await db.all<AttendanceRow>(`select ${ATTENDANCE_COLUMNS} from attendance where since is not null${player ? " and player = ?" : ""} order by event, player`, player ? [player] : []);
      return rows.map(attendanceOf);
    },

    async putAttendance(a) {
      const values = [a.oid ?? null, a.account ?? null, a.since ?? null, Math.round(a.seconds), a.said ? 1 : 0, a.first, a.last, a.paid ? 1 : 0];
      if ((await db.all("select player from attendance where event = ? and player = ?", [a.event, a.player])).length) {
        await db.run("update attendance set oid = ?, account = ?, since = ?, seconds = ?, said = ?, first = ?, last = ?, paid = ? where event = ? and player = ?", [...values, a.event, a.player]);
      } else {
        await db.run("insert into attendance (oid, account, since, seconds, said, first, last, paid, event, player) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [...values, a.event, a.player]);
      }
    },

    async addNews(h, now) {
      if (h.key && (await db.all("select id from news where key = ?", [h.key])).length) return false;
      await db.run("insert into news (id, created, updated, text, planet, source_kind, source_id, key, state, expires) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", [
        h.id,
        now,
        now,
        h.text,
        h.planet,
        h.sourceKind,
        h.sourceId,
        h.key ?? "",
        h.state ?? "published",
        h.expires,
      ]);
      return true;
    },

    async getNews(id) {
      return (await db.all<NewsRow>(`select ${NEWS_COLUMNS} from news where id = ?`, [id])).map(toHeadline)[0];
    },

    async listNews(f = {}) {
      const args: unknown[] = f.states?.length ? [...f.states] : [];
      const where = f.states?.length ? `state in (${f.states.map(() => "?").join(", ")})` : "state <> 'removed'";
      args.push(Math.max(1, Math.min(1000, f.limit ?? 300)));
      return (await db.all<NewsRow>(`select ${NEWS_COLUMNS} from news where ${where} order by created desc, id desc limit ?`, args)).map(toHeadline);
    },

    async updateNews(id, change, now) {
      const sets = ["updated = ?"];
      const args: unknown[] = [now];
      for (const key of ["text", "planet", "expires", "state"] as const) {
        if (change[key] === undefined) continue;
        sets.push(`${key} = ?`);
        args.push(change[key]);
      }
      args.push(id);
      await db.run(`update news set ${sets.join(", ")} where id = ?`, args);
    },

    async addEvents(events) {
      for (const e of events) {
        await db.run("insert into game_event (ts, type, player, scene, actor, kind, raw) values (?, ?, ?, ?, ?, ?, ?)", [e.ts, e.type, e.player ?? null, e.scene ?? null, e.actor ?? null, e.kind ?? null, clip(e.raw)]);
      }
    },

    async events(f) {
      const { where, args } = eventCond(f);
      return (await db.all<EventRow>(`select ${EVENT_COLUMNS} from game_event${whereOf(where)} order by n ${f.ascending ? "asc" : "desc"} limit ?`, [...args, Math.max(1, Math.min(1000, f.limit ?? 100))])).map(toEvent);
    },

    async eventsPage(scope, narrow, ask) {
      const more = wordsCond(ask.q, ["type", "player", "scene", "raw"]);
      if (narrow.type) {
        more.where.push("type = ?");
        more.args.push(narrow.type);
      }
      const page = await pageOf<EventRow>(db, { columns: EVENT_COLUMNS, from: "game_event", n: "n", scope: eventCond(scope), narrow: more, sorts: { when: "n", type: "type", character: "player", scene: "scene" }, ask });
      return { ...page, rows: page.rows.map(toEvent) };
    },

    async eventChoices(scope) {
      return { type: choicesOf(await tally(db, "game_event", ["type"], eventCond(scope)), (v) => v[0]) };
    },

    async addApproval(a, now, decided) {
      // The arguments are kept whole: an approved call must run with exactly what was asked.
      const rows = await db.all<{ n: number | string }>(
        "insert into approval (created, role, client, agent, tool, args, reason, state, decided_by, decided_at, result, expires, updated, how, turn) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning n",
        [now, a.role, a.client, a.agent ?? null, a.tool, a.args, a.reason, decided ? decided.state : "waiting", decided ? decided.by : null, decided ? now : null, decided ? clip(decided.result) : null, a.expires, now, decided?.how ?? null, a.turn ?? null],
      );
      return (await this.getApproval(Number(rows[0]?.n))) as Approval;
    },

    async getApproval(id) {
      if (!Number.isInteger(id)) return undefined;
      return (await db.all<ApprovalRow>(`select ${APPROVAL_COLUMNS} from ${APPROVAL_FROM} where p.n = ?`, [id])).map(toApproval)[0];
    },

    async approvals(f = {}) {
      const { where, args } = approvalCond(f);
      return (await db.all<ApprovalRow>(`select ${APPROVAL_COLUMNS} from ${APPROVAL_FROM}${whereOf(where)} order by p.n desc limit ?`, [...args, Math.max(1, Math.min(500, f.limit ?? 100))])).map(toApproval);
    },

    async approvalsPage(scope, narrow, ask) {
      const more = wordsCond(ask.q, ["p.tool", "p.args", "p.reason", "p.result", "ag.name", "p.role", "p.decided_by", "cast(p.n as text)"]);
      if (narrow.who) {
        // an agent's id, or the role of a call that came with no agent's key
        more.where.push(AGENT_ID.test(narrow.who) ? "p.agent = ?" : "p.agent is null and p.role = ?");
        more.args.push(narrow.who);
      }
      if (narrow.tool) {
        more.where.push("p.tool = ?");
        more.args.push(narrow.tool);
      }
      if (narrow.ended) {
        more.where.push("p.state = ?");
        more.args.push(narrow.ended);
      }
      // `when` is what the page shows as the time: when it was decided, or its last change
      const page = await pageOf<ApprovalRow>(db, { columns: APPROVAL_COLUMNS, from: APPROVAL_FROM, n: "p.n", scope: approvalCond(scope), narrow: more, sorts: { no: "p.n", when: "coalesce(p.decided_at, p.updated)" }, ask });
      return { ...page, rows: page.rows.map(toApproval) };
    },

    async approvalChoices(scope) {
      const rows = await tally(db, APPROVAL_FROM, ["p.agent", "ag.name", "p.role", "p.tool", "p.state"], approvalCond(scope));
      return {
        who: choicesOf(rows, (v) => v[0] ?? v[2], (v) => (v[0] ? v[1] : undefined)),
        tool: choicesOf(rows, (v) => v[3]),
        ended: choicesOf(rows, (v) => v[4]),
      };
    },

    async decideApproval(id, state, by, now, result) {
      // One statement decides: of two people who click at the same moment, one wins.
      const rows = await db.all<{ n: number | string }>("update approval set state = ?, decided_by = ?, decided_at = ?, result = ?, updated = ? where n = ? and state = 'waiting' returning n", [state, by, now, result === undefined ? null : clip(result), now, id]);
      return rows.length === 1;
    },

    async finishApproval(id, state, result, now) {
      await db.run("update approval set state = ?, result = ?, updated = ? where n = ? and state = 'approved'", [state, clip(result), now, id]);
    },

    async expireApprovals(now) {
      return (await db.all("update approval set state = 'expired', updated = ? where state = 'waiting' and expires <= ? returning n", [now, now])).length;
    },

    async closeApproval(id, by, result, now) {
      return approvalTx(db).close(id, by, result, now);
    },

    async callApprovals(call, states) {
      return approvalTx(db).of(call, states);
    },

    async approvalsOfCall(key, work) {
      return db.alone((h) => work(approvalTx(h)), [key]);
    },

    async failInterruptedApprovals(now, result) {
      return (await db.all("update approval set state = 'failed', result = ?, updated = ? where state = 'approved' returning n", [result, now])).length;
    },

    async addTicket(t, now) {
      const rows = await db.all<{ n: number | string }>(
        "insert into ticket (opened, updated, player, words, state, role, client, verified, step, mark) values (?, ?, ?, ?, 'raised', ?, ?, 'no', 0, ?) returning n",
        [now, now, t.player, t.words, t.role, t.client, Number((await db.all<{ v: number | string | null }>("select max(n) as v from tool_call"))[0]?.v ?? 0)],
      );
      return (await this.getTicket(Number(rows[0]?.n))) as Ticket;
    },

    async getTicket(id) {
      if (!Number.isInteger(id)) return undefined;
      return (await db.all<TicketRow>(`select ${TICKET_COLUMNS} from ticket where n = ?`, [id])).map(toTicket)[0];
    },

    async tickets(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.states?.length) {
        where.push(`state in (${f.states.map(() => "?").join(", ")})`);
        args.push(...f.states);
      }
      if (f.open !== undefined) where.push(f.open ? "state <> 'closed'" : "state = 'closed'");
      if (f.player) {
        where.push("player = ?");
        args.push(f.player);
      }
      args.push(Math.max(1, Math.min(500, f.limit ?? 100)));
      return (await db.all<TicketRow>(`select ${TICKET_COLUMNS} from ticket${where.length ? ` where ${where.join(" and ")}` : ""} order by n desc limit ?`, args)).map(toTicket);
    },

    async updateTicket(id, change, now, was) {
      const sets = ["updated = ?"];
      const args: unknown[] = [now];
      const column = { state: "state", verified: "verified", step: "step", closedAs: "closed_as", plan: "plan", approval: "approval", asked: "asked", fixed: "fixed", summary: "summary", mark: "mark" } as const;
      for (const key of Object.keys(column) as Array<keyof typeof column>) {
        const value = change[key];
        if (value === undefined) continue;
        sets.push(`${column[key]} = ?`);
        args.push(typeof value === "boolean" ? (value ? 1 : 0) : value);
      }
      // One statement checks and writes: of two moves decided from the same reading, the second finds the ticket moved on.
      const rows = await db.all<{ n: number | string }>(`update ticket set ${sets.join(", ")}, version = version + 1 where n = ?${was ? " and version = ?" : ""} returning n`, [...args, id, ...(was ? [was.version] : [])]);
      return rows.length === 1;
    },

    async addTicketEntry(ticket, e, now) {
      await db.run("insert into ticket_entry (ticket, ts, kind, who, text, data) values (?, ?, ?, ?, ?, ?)", [ticket, now, e.kind, e.who, e.text, e.data ?? null]);
      await db.run("update ticket set updated = ? where n = ?", [now, ticket]);
    },

    async ticketEntries(ticket) {
      const rows = await db.all<{ n: number | string; ticket: number | string; ts: string; kind: string; who: string; text: string; data: string | null }>("select n, ticket, ts, kind, who, text, data from ticket_entry where ticket = ? order by n", [ticket]);
      return rows.map((r) => ({ n: Number(r.n), ticket: Number(r.ticket), ts: r.ts, kind: r.kind, who: r.who, text: r.text, ...(r.data ? { data: r.data } : {}) }));
    },

    async tagCalls(ns, ticket) {
      const list = ns.filter((n) => Number.isInteger(n));
      if (!list.length) return;
      await db.run(`update tool_call set ticket = ? where n in (${list.map(() => "?").join(", ")})`, [ticket, ...list]);
    },

    settings: () => readSettings(db),
    setSetting: (key, value, by, now) => writeSetting(db, key, value, by, now),
    sessionRulesRevision: () => sessionRulesRevision(db),

    async saveRules(plan, by, now) {
      return db.alone(async (locked) => {
        const { writes, changed, result } = plan(await readSettings(locked));
        for (const [key, value] of writes) await writeSetting(locked, key, value, by, now);
        if (changed) {
          await writeSetting(locked, SESSION_RULES_KEY, randomUUID().replaceAll("-", ""), by, now);
          await locked.run("delete from session_blob");
        }
        return result;
      }, [SESSION_RULES_KEY]);
    },

    async addGift(g) {
      const rows = await db.all<{ n: number | string }>(
        "insert into gift (ts, role, client, agent, person, player, kind, name, amount, value, source, story, arc, phase, ref, approval, state, text, updated) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) returning n",
        [g.ts, g.role, g.client, g.agent ?? null, g.person ?? null, g.player, g.kind, g.name ?? null, Math.round(g.amount), Math.round(g.value), g.source, g.story ?? null, g.arc ?? null, g.phase ?? null, g.ref ?? null, g.approval ?? null, g.state, g.text.slice(0, 300), g.ts],
      );
      return Number(rows[0]?.n);
    },

    async raisePromise(n, value, limits, now) {
      const keys: string[] = [];
      const where: string[] = [];
      const args: unknown[] = [];
      const room = (key: string, filter: BudgetFilter, most: number) => {
        keys.push(key);
        if (!Number.isFinite(most)) return;
        const spent = budgetGiftQuery(filter, now);
        where.push("(" + spent.sql + ") + (cast(? as bigint) - (select g2.value from gift g2 where g2.n = ?)) <= ?");
        args.push(...spent.args, Math.round(value), n, most);
      };
      if (limits.player) room("character:" + limits.player.name, { player: limits.player.name, since: limits.player.since }, limits.player.most);
      if (limits.arc) room("arc:" + limits.arc.id, { arc: limits.arc.id }, limits.arc.most);
      if (limits.agentDay) {
        // whose day the promise counts in, as holdToBudget counted it when it was made (gifts.ts `budgetCaller`): the
        // agent's, or a call's role and client when it named none; a person's own grant and the service's have none
        const by = (await db.all<{ role: string; client: string; agent: string | null; person: string | null; approval: number | string | null }>("select role, client, agent, person, approval from gift where n = ?", [n]))[0];
        if (by?.agent) room("agent:" + by.agent, { agent: by.agent, since: limits.agentDay.since }, limits.agentDay.most);
        else if (by && by.role !== "service" && (by.person === null || by.approval !== null)) {
          room("caller:" + JSON.stringify([by.role, by.client]), { role: by.role, client: by.client, agent: null, since: limits.agentDay.since }, limits.agentDay.most);
        }
      }
      const update = async (connection: Pick<Db, "all">) =>
        (await connection.all("update gift set value = ?, updated = ? where n = ? and state = 'promised' and " + (where.join(" and ") || "true") + " returning n", [Math.round(value), now, n, ...args])).length === 1;
      return keys.length ? db.alone(update, keys) : update(db);
    },

    async settleGift(n, state, now, made) {
      if (state === "given" && made) {
        await db.run("update gift set state = 'given', amount = ?, value = ?, text = coalesce(?, text), ts = ?, updated = ? where n = ? and state = 'promised'", [made.amount, made.value, made.text ?? null, now, now, n]);
        return;
      }
      // A reward that is paid counts on the day it was paid; one that was dropped keeps the day it was promised.
      if (state === "given") await db.run("update gift set state = 'given', ts = ?, updated = ? where n = ? and state = 'promised'", [now, now, n]);
      else await db.run("update gift set state = 'dropped', updated = ? where n = ? and state = 'promised'", [now, n]);
    },

    async dropPromises(ref, now) {
      return (await db.all("update gift set state = 'dropped', updated = ? where ref = ? and state = 'promised' returning n", [now, ref])).length;
    },

    async gifts(f = {}) {
      const { where, args } = giftWhere(f);
      return (await db.all<GiftRow>(`select ${GIFT_COLUMNS} from ${GIFT_FROM}${where} order by g.ts desc, g.n desc limit ?`, [...args, Math.max(1, Math.min(5000, f.limit ?? 200))])).map(toGift);
    },

    async giftsPage(scope, narrow, ask) {
      const within = giftCond(scope);
      const more = wordsCond(ask.q, ["g.player", "g.kind", "g.name", "g.text", "ag.name", "g.story", "g.arc", "cast(g.amount as text)"]);
      if (narrow.source) {
        more.where.push("g.source = ?");
        more.args.push(narrow.source);
      }
      if (narrow.state) {
        more.where.push("g.state = ?");
        more.args.push(narrow.state);
      }
      // a promise takes the time it was kept, so the newest gift is not the highest number: `when` is its time
      const page = await pageOf<GiftRow>(db, { columns: GIFT_COLUMNS, from: GIFT_FROM, n: "g.n", scope: within, narrow: more, sorts: { when: "g.ts", to: "g.player", worth: "g.value" }, ask: { ...ask, sort: ask.sort ?? { by: "when", dir: "desc" } } });
      return { ...page, rows: page.rows.map(toGift) };
    },

    async giftChoices(scope) {
      const rows = await tally(db, GIFT_FROM, ["g.source", "g.state"], giftCond(scope));
      return { source: choicesOf(rows, (v) => v[0]), state: choicesOf(rows, (v) => v[1]) };
    },

    async giftSum(f = {}) {
      const { where, args } = giftWhere(f);
      return Number((await db.all<{ v: number | string | null }>(`select sum(g.value) as v from gift g${where}`, args))[0]?.v ?? 0);
    },

    async addAgent(a, now) {
      await db.run("insert into agent (id, name, role, token_hash, created, updated, defined) values (?, ?, ?, ?, ?, ?, ?)", [a.id, a.name, a.role, a.tokenHash, now, now, a.defined ?? null]);
      return (await this.getAgent(a.id)) as Agent;
    },

    async setAgentKey(id, hash, now) {
      return (await db.all("update agent set token_hash = ?, updated = ? where id = ? and revoked is null returning id", [hash, now, id])).length === 1;
    },

    async setAgentOff(id, off, by, now) {
      return (await db.all("update agent set off = ?, off_by = ?, updated = ? where id = ? and revoked is null returning id", [off, off === null ? null : by, now, id])).length === 1;
    },

    async agents() {
      return (await db.all<AgentRow>(`select ${AGENT_COLUMNS} from agent order by created desc, id`)).map(toAgent);
    },

    async getAgent(id) {
      return (await db.all<AgentRow>(`select ${AGENT_COLUMNS} from agent where id = ?`, [id])).map(toAgent)[0];
    },

    async agentTokens() {
      const rows = await db.all<{ id: string; name: string; role: string; token_hash: string; off: string | null }>(`select id, name, role, token_hash, off from agent where revoked is null and token_hash not like '${NO_KEY}%'`);
      return rows.map((r) => ({ id: r.id, name: r.name, role: r.role, tokenHash: r.token_hash, ...(r.off ? { off: r.off } : {}) }));
    },

    async revokeAgent(id, now) {
      return (await db.all("update agent set revoked = ?, updated = ? where id = ? and revoked is null returning id", [now, now, id])).length === 1;
    },

    async touchAgent(id, now) {
      await db.run("update agent set last_used = ?, updated = ? where id = ?", [now, now, id]);
    },

    async addTell(t) {
      const rows = await db.all<{ n: number | string }>(
        "insert into tell (key, ts, sender, sent_to, text, place, name, mode, decision, reason, note) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (key) do nothing returning n",
        [t.key, t.ts, t.from.trim().toLowerCase(), t.to, t.text.slice(0, TELL_TEXT_MAX), t.where ?? null, t.name ?? null, t.mode ?? null, t.decision, t.reason, t.note.slice(0, 300)],
      );
      return rows[0] ? Number(rows[0].n) : undefined;
    },

    async tells(f = {}) {
      const { where, args } = tellCond(f);
      return (await db.all<TellRow>(`select ${TELL_COLUMNS} from tell${whereOf(where)} order by n desc limit ?`, [...args, Math.max(1, Math.min(1000, f.limit ?? 100))])).map(toTell);
    },

    async tellsPage(scope, ask) {
      const page = await pageOf<TellRow>(db, { columns: TELL_COLUMNS, from: "tell", n: "n", scope: tellCond(scope), narrow: wordsCond(ask.q, ["sender", "name", "sent_to", "text", "place"]), sorts: { when: "n", from: "sender", to: "coalesce(name, sent_to)" }, ask });
      return { ...page, rows: page.rows.map(toTell) };
    },

    async markTellAnswered(n, now) {
      await db.run("update tell set answered = ? where n = ?", [now, n]);
    },

    async lastTellAnswer(from) {
      return (await db.all<{ v: string | null }>("select max(answered) as v from tell where sender = ?", [from.trim().toLowerCase()]))[0]?.v ?? undefined;
    },

    async tellNames() {
      return (await db.all<NameRow>("select name, mode, access, characters, is_on, greeting, updated, updated_by, answers, limits, level, events, starts from name order by key")).map(toName);
    },

    async saveTellName(name, by, now) {
      await db.run(
        `insert into name (key, name, mode, access, characters, is_on, greeting, updated, updated_by, answers, limits, level, events, starts) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (key) do update set name = excluded.name, mode = excluded.mode, access = excluded.access, characters = excluded.characters,
           is_on = excluded.is_on, greeting = excluded.greeting, updated = excluded.updated, updated_by = excluded.updated_by,
           answers = excluded.answers, limits = excluded.limits, level = excluded.level, events = excluded.events, starts = excluded.starts`,
        [name.name.toLowerCase(), name.name, name.mode, name.access, JSON.stringify(name.characters), name.on ? 1 : 0, name.greeting, now, by, name.answers ? 1 : 0, JSON.stringify(name.limits), name.level ?? 0, name.events?.length ? JSON.stringify(name.events) : null, name.starts === "words" ? "words" : "stories"],
      );
      return { ...name, updated: now, updatedBy: by };
    },

    async removeTellName(name) {
      return (await db.all("delete from name where key = ? returning key", [name.trim().toLowerCase()])).length === 1;
    },

    async queueTurn(t, now) {
      // What started it already started a turn (an event read again): that turn, and nothing new.
      if (t.source) {
        const had = (await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where source = ?`, [t.source]))[0];
        if (had) return { turn: toTurn(had), added: false };
      }
      const merge = t.merge ?? t.kind === "tell";
      const waiting = merge ? (await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where lane = ? and state = 'queued' and kind = ? order by n limit 1`, [t.lane, t.kind]))[0] : undefined;
      if (waiting) {
        const turn = toTurn(waiting);
        const tells = t.tell === undefined ? turn.tells : [...turn.tells, t.tell];
        const text = `${turn.text}\n\n${t.text}`.slice(0, TURN_TEXT_MAX);
        // Only while it still waits: a claim between the read and this write leaves the tell for a turn of its own.
        const rows = await db.all<TurnRow>(`update turn set tells = ?, text = ?, updated = ? where n = ? and state = 'queued' returning ${TURN_COLUMNS}`, [JSON.stringify(tells), text, now, turn.n]);
        if (rows[0]) return { turn: toTurn(rows[0]), added: false };
      }
      const rows = await db.all<TurnRow>(
        `insert into turn (kind, name, mode, player, lane, state, tells, text, created, calls, updated, source, about, quiet, asked) values (?, ?, ?, ?, ?, 'queued', ?, ?, ?, 0, ?, ?, ?, ?, ?)
         on conflict (source) do nothing returning ${TURN_COLUMNS}`,
        [t.kind, t.name, t.mode, t.player.trim().toLowerCase(), t.lane, JSON.stringify(t.tell === undefined ? [] : [t.tell]), t.text.slice(0, TURN_TEXT_MAX), now, now, t.source ?? null, t.about ?? null, t.quiet ? 1 : 0, t.asked ? 1 : 0],
      );
      if (rows[0]) return { turn: toTurn(rows[0]), added: true };
      // two readers of one event at once: the other one's turn
      return { turn: toTurn((await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where source = ?`, [t.source ?? null]))[0] as TurnRow), added: false };
    },

    async claimTurn(o) {
      const running = await db.all<{ lane: string }>("select lane from turn where state = 'running'");
      if (running.length >= o.running) return undefined;
      const busy = new Set(running.map((r) => r.lane));
      const queued = (await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where state = 'queued' order by n limit 200`)).map(toTurn);
      for (const t of queued) {
        if (busy.has(t.lane) || !o.may(t)) continue;
        busy.add(t.lane);
        const rows = await db.all<TurnRow>(
          `update turn set state = 'running', started = ?, token_hash = ?, expires = ?, agent = ?, updated = ? where n = ? and state = 'queued' returning ${TURN_COLUMNS}`,
          [o.now, o.tokenHash, o.expires(t), o.agent(t) ?? null, o.now, t.n],
        );
        if (rows[0]) return toTurn(rows[0]);
      }
      return undefined;
    },

    async getTurn(n) {
      const r = (await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where n = ?`, [n]))[0];
      return r ? toTurn(r) : undefined;
    },

    async turnByToken(hash) {
      const r = (await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where token_hash = ? and state = 'running'`, [hash]))[0];
      return r ? toTurn(r) : undefined;
    },

    async turns(f = {}) {
      const { where, args } = turnCond(f);
      return (await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn${whereOf(where)} order by n desc limit ?`, [...args, Math.max(1, Math.min(1000, f.limit ?? 100))])).map(toTurn);
    },

    async turnsPage(scope, narrow, ask) {
      const more = wordsCond(ask.q, ["player", "name", "text", "reply", "cast(n as text)"]);
      if (narrow.kind) {
        more.where.push("kind = ?");
        more.args.push(narrow.kind);
      }
      const page = await pageOf<TurnRow>(db, { columns: TURN_COLUMNS, from: "turn", n: "n", scope: turnCond(scope), narrow: more, sorts: { when: "n" }, ask });
      return { ...page, rows: page.rows.map(toTurn) };
    },

    async turnChoices(scope) {
      return { kind: choicesOf(await tally(db, "turn", ["kind"], turnCond(scope)), (v) => v[0]) };
    },

    async countTurnCall(n) {
      const r = (await db.all<{ calls: number | string }>("update turn set calls = calls + 1 where n = ? and state = 'running' returning calls", [n]))[0];
      return r ? Number(r.calls) : undefined;
    },

    async endTurn(n, e) {
      const rows = await db.all(
        `update turn set state = ?, ended = ?, reply = coalesce(?, reply), why = ?, tokens_in = coalesce(?, tokens_in), tokens_out = coalesce(?, tokens_out),
           tokens_cached = coalesce(?, tokens_cached), model = coalesce(?, model), stopped_by = coalesce(?, stopped_by), cost = coalesce(?, cost), token_hash = null, updated = ?
         where n = ? and state in ('queued', 'running') returning n`,
        [e.state, e.now, e.reply ?? null, e.why ?? null, e.tokensIn ?? null, e.tokensOut ?? null, e.tokensCached ?? null, e.model ?? null, e.stoppedBy ?? null, e.cost ?? null, e.now, n],
      );
      return rows.length === 1;
    },

    async turnRanWith(n, w) {
      await db.run("update turn set prompt = ?, lessons = ? where n = ?", [w.prompt, JSON.stringify(w.lessons), n]);
    },

    async keepTurnGiven(n, given) {
      await db.run("update turn set given = ? where n = ?", [given, n]);
    },

    async turnGiven(n) {
      return (await db.all<{ given: string | null }>("select given from turn where n = ?", [n]))[0]?.given ?? undefined;
    },

    async turnUndelivered(n, why, now) {
      await db.run("update turn set state = 'undelivered', why = ?, updated = ? where n = ? and state = 'done'", [why, now, n]);
    },

    async laneHistory(lane, limit) {
      const rows = await db.all<TurnRow>(`select ${TURN_COLUMNS} from turn where lane = ? and state not in ('queued', 'running') order by n desc limit ?`, [lane, Math.max(1, limit)]);
      return rows.map(toTurn).reverse();
    },

    async laneTurnsSince(lane, since) {
      return Number((await db.all<{ v: number | string }>("select count(*) as v from turn where lane = ? and kind = 'tell' and created >= ? and state <> 'expired'", [lane, since]))[0]?.v ?? 0);
    },

    async nameEventTurnsSince(name, since) {
      return Number((await db.all<{ v: number | string }>("select count(*) as v from turn where lower(name) = ? and kind <> 'tell' and created >= ? and state <> 'expired'", [name.trim().toLowerCase(), since]))[0]?.v ?? 0);
    },

    async nameCostSince(name, since) {
      const r = await db.all<{ v: number | string | null }>("select sum(coalesce(cost, 0)) as v from turn where lower(name) = ? and created >= ?", [name.trim().toLowerCase(), since]);
      return Number(r[0]?.v ?? 0);
    },

    async nameTokensSince(name, since) {
      const r = await db.all<{ v: number | string | null }>("select sum(coalesce(tokens_in, 0) + coalesce(tokens_out, 0)) as v from turn where lower(name) = ? and created >= ?", [name.trim().toLowerCase(), since]);
      return Number(r[0]?.v ?? 0);
    },

    async forgetTurns(before) {
      return (await db.all("delete from turn where state not in ('queued', 'running') and created < ? returning n", [before])).length;
    },

    async kvGet(key) {
      return (await db.all<{ v: string }>("select v from kv where k = ?", [key]))[0]?.v;
    },

    async addResourceReading(r, more) {
      await db.run("update resource_reading set data = '' where data <> ''");
      await db.run("insert into resource_reading (ts, game_time, save_age, types, data) values (?, ?, ?, ?, ?)", [r.ts, r.gameTime, r.saveAge ?? null, r.types, r.data]);
      for (const p of more.prices) {
        await db.run("insert into resource_price (ts, resource, class, lots, low, median, high) values (?, ?, ?, ?, ?, ?, ?)", [p.ts, p.resource, p.class, p.lots, p.low ?? null, p.median ?? null, p.high ?? null]);
      }
      for (const c of more.changes) {
        await db.run("insert into resource_change (ts, kind, resource, class, planets, data) values (?, ?, ?, ?, ?, ?)", [c.ts, c.kind, c.resource, c.class, c.planets, c.data]);
      }
      for (const table of ["resource_reading", "resource_price", "resource_change"]) await db.run(`delete from ${table} where ts < ?`, [more.keepSince]);
    },

    async lastResourceReading() {
      const r = (await db.all<ResourceReadingDbRow & { data: string }>("select n, ts, game_time, save_age, types, data from resource_reading order by n desc limit 1"))[0];
      return r ? { ...toResourceReading(r), data: r.data } : undefined;
    },

    async resourceReadings(limit = 100) {
      return (await db.all<ResourceReadingDbRow>("select n, ts, game_time, save_age, types from resource_reading order by n desc limit ?", [Math.max(1, Math.min(5000, limit))])).map(toResourceReading);
    },

    async resourcePrices(f = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (f.resource) {
        where.push("resource = ?");
        args.push(f.resource);
      }
      if (f.since) {
        where.push("ts >= ?");
        args.push(f.since);
      }
      args.push(Math.max(1, Math.min(20000, f.limit ?? 5000)));
      const rows = await db.all<{ ts: string; resource: string; class: string; lots: number | string | null; low: number | string | null; median: number | string | null; high: number | string | null }>(
        `select ts, resource, class, lots, low, median, high from (select n, ts, resource, class, lots, low, median, high from resource_price${where.length ? ` where ${where.join(" and ")}` : ""} order by n desc limit ?) newest order by n asc`,
        args,
      );
      return rows.map((r) => ({
        ts: r.ts,
        resource: r.resource,
        class: r.class,
        lots: r.lots === null ? null : Number(r.lots),
        ...(r.low !== null ? { low: Number(r.low) } : {}),
        ...(r.median !== null ? { median: Number(r.median) } : {}),
        ...(r.high !== null ? { high: Number(r.high) } : {}),
      }));
    },

    async resourceChanges(f = {}) {
      const args: unknown[] = f.since ? [f.since] : [];
      args.push(Math.max(1, Math.min(2000, f.limit ?? 200)));
      const rows = await db.all<{ n: number | string; ts: string; kind: string; resource: string; class: string; planets: string; data: string }>(
        `select n, ts, kind, resource, class, planets, data from resource_change${f.since ? " where ts >= ?" : ""} order by n desc limit ?`,
        args,
      );
      return rows.map((r) => ({ ...r, n: Number(r.n) }));
    },

    async kvSet(key, value) {
      // Portable upsert: both SQLite and PostgreSQL take this form.
      await db.run("insert into kv (k, v) values (?, ?) on conflict (k) do update set v = excluded.v", [key, value]);
    },

    async kvSwap(key, from, to) {
      if (from === undefined) {
        return to !== undefined && (await db.all("insert into kv (k, v) values (?, ?) on conflict (k) do nothing returning k", [key, to])).length === 1;
      }
      if (to === undefined) return (await db.all("delete from kv where k = ? and v = ? returning k", [key, from])).length === 1;
      return (await db.all("update kv set v = ? where k = ? and v = ? returning k", [to, key, from])).length === 1;
    },

    async kvDelete(key) {
      await db.run("delete from kv where k = ?", [key]);
    },

    async kvPrefix(prefix) {
      // substr, not like: a prefix may hold _ or %, and both backends count characters from 1
      return db.all<{ k: string; v: string }>("select k, v from kv where substr(k, 1, ?) = ? order by k", [prefix.length, prefix]);
    },

    async characters() {
      const rows = await db.all<{ player: string; stories: number | string; open: number | string; calls: number | string; events: number | string; last: string | null }>(
        `select p.player as player,
                (select count(*) from story s where s.player = p.player) as stories,
                (select count(*) from story s where s.player = p.player and s.status = 'open') as open,
                (select count(*) from tool_call c where c.player = p.player) as calls,
                (select count(*) from game_event e where e.player = p.player) as events,
                (select max(t) from (
                   select max(updated) as t from story s where s.player = p.player
                   union all select max(ts) from tool_call c where c.player = p.player
                   union all select max(ts) from game_event e where e.player = p.player) x) as last
           from (select player from story union select player from tool_call where player is not null
                 union select player from game_event where player is not null) p
          order by last desc`,
      );
      return rows.map((r) => ({ player: r.player, stories: Number(r.stories), openStories: Number(r.open), calls: Number(r.calls), events: Number(r.events), lastSeen: r.last ?? "" }));
    },

    async heads() {
      const one = async (sql: string) => (await db.all<{ v: number | string | null }>(sql))[0]?.v;
      return {
        call: Number((await one("select max(n) as v from tool_call")) ?? 0),
        event: Number((await one("select max(n) as v from game_event")) ?? 0),
        story: String((await one("select max(updated) as v from story")) ?? ""),
        arc: String((await one("select max(updated) as v from arc_run")) ?? ""),
        world: String((await one("select max(updated) as v from world_change")) ?? ""),
        approval: String((await one("select max(updated) as v from approval")) ?? ""),
        gift: String((await one("select max(updated) as v from gift")) ?? ""),
        agent: String((await one("select max(updated) as v from agent")) ?? ""),
        news: String((await one("select max(updated) as v from news")) ?? ""),
        ticket: String((await one("select max(updated) as v from ticket")) ?? ""),
        // a tell that was answered changes no number: the count of answers moves instead
        tell: Number((await one("select max(n) as v from tell")) ?? 0) + Number((await one("select count(answered) as v from tell")) ?? 0),
        name: `${String((await one("select max(updated) as v from name")) ?? "")} ${String((await one("select count(*) as v from name")) ?? 0)}`.trim(),
        turn: String((await one("select max(updated) as v from turn")) ?? ""),
      };
    },

    async counts(since) {
      const one = async (sql: string, params: unknown[] = []) => Number((await db.all<{ v: number | string | null }>(sql, params))[0]?.v ?? 0);
      return {
        openStories: await one("select count(*) as v from story where status = 'open'"),
        closedStories: await one("select count(*) as v from story where status <> 'open'"),
        calls: await one("select count(*) as v from tool_call where ts >= ?", [since]),
        failedCalls: await one("select count(*) as v from tool_call where ts >= ? and is_error = 1", [since]),
        // a rehearsed scene's lines (#334) are in the game log, marked, and not counted
        events: await one("select count(*) as v from game_event where ts >= ? and (kind is null or kind <> 'rehearsal')", [since]),
        tells: await one("select count(*) as v from tell where ts >= ?", [since]),
        turnsRunning: await one("select count(*) as v from turn where state = 'running'"),
      };
    },

    async exportAll() {
      const stories = (await db.all<StoryRow>(`select ${STORY_COLUMNS} from story s order by s.created`)).map(toStory);
      const notes = await db.all<StoryNote & { story: string }>("select story, ts, kind, text from story_note order by n");
      const rows = await db.all<{ ts: string; role: string; client: string; tool: string; args: string; result: string; is_error: number; ms: number; story: string | null; player: string | null; agent: string | null }>(
        "select ts, role, client, tool, args, result, is_error, ms, story, player, agent from tool_call order by n",
      );
      const calls = rows.map((r) => ({ ts: r.ts, role: r.role, client: r.client, tool: r.tool, args: r.args, result: r.result, isError: Number(r.is_error) === 1, ms: Number(r.ms), story: r.story ?? undefined, player: r.player ?? undefined, ...(r.agent ? { agent: r.agent } : {}) }));
      return { stories, notes, calls };
    },

    async importAll(dump) {
      const done = { stories: 0, notes: 0, calls: 0, skipped: 0 };
      const fresh = new Set<string>();
      for (const s of dump.stories) {
        if ((await db.all("select id from story where id = ?", [s.id])).length) {
          done.skipped++;
          continue;
        }
        await db.run("insert into story (id, player, title, status, result, archived, brief, created, updated) values (?, ?, ?, ?, ?, ?, ?, ?, ?)", [s.id, s.player, s.title, s.status, s.result ?? null, s.archived ? 1 : 0, s.brief, s.created, s.updated]);
        fresh.add(s.id);
        done.stories++;
      }
      for (const n of dump.notes) {
        if (!fresh.has(n.story)) continue;
        await db.run("insert into story_note (story, ts, kind, text) values (?, ?, ?, ?)", [n.story, n.ts, n.kind, n.text]);
        done.notes++;
      }
      for (const c of dump.calls) {
        await this.recordCall(c);
        done.calls++;
      }
      return done;
    },

    close: () => db.close(),
  };
}

export interface StoreConfig {
  /** A PostgreSQL connection URL. Wins over `file`. */
  databaseUrl?: string;
  /** The SQLite file. Neither set: memory. */
  file?: string;
}

/** Open the store and bring its schema up to date. */
export async function openStore(config: StoreConfig): Promise<Store> {
  if (config.databaseUrl) {
    const db = await postgresDb(config.databaseUrl);
    try {
      await migrate(db, "postgres");
    } catch (error) {
      await db.close().catch(() => undefined);
      throw error;
    }
    return build(db, "postgres", describeUrl(config.databaseUrl));
  }
  const db = sqliteDb(config.file);
  await migrate(db, "sqlite");
  return build(db, config.file ? "sqlite" : "memory", config.file ?? "memory");
}

/** Wait for a PostgreSQL service that is still starting before accepting work. */
export async function waitForStore(open: () => Promise<Store>): Promise<Store> {
  for (let retry = 0; ; retry++) {
    try {
      return await open();
    } catch (error) {
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      if (retry === 30 || (code !== "ECONNREFUSED" && code !== "ECONNRESET" && code !== "57P03" && code !== "EAI_AGAIN" && code !== "ENOTFOUND")) throw error;
      await delay(1000);
    }
  }
}

const shared = new Map<string, Promise<Store>>();
const sharedInMemory = new WeakMap<object, Promise<Store>>();

/**
 * One store per configuration in a process, so the tools and the activity log write to the same
 * one. With no file and no database the store is memory: then it is one per `owner` (a server's
 * settings object), so two servers in one process do not share it.
 */
export function sharedStore(config: StoreConfig, owner: object): Promise<Store> {
  const key = config.databaseUrl ?? config.file;
  if (!key) {
    let store = sharedInMemory.get(owner);
    if (!store) {
      store = openStore(config);
      sharedInMemory.set(owner, store);
    }
    return store;
  }
  let store = shared.get(key);
  if (!store) {
    store = openStore(config);
    // A failed open is not kept: the next call tries again.
    store.catch(() => shared.delete(key));
    shared.set(key, store);
  }
  return store;
}

/** A story id from its title: lower-case words joined by -, with a short suffix so two stories never collide. */
export function storyId(title: string, random: number): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36)
    .replace(/-+$/, "");
  const suffix = Math.floor(random * 36 ** 4)
    .toString(36)
    .padStart(4, "0");
  return `${slug || "story"}-${suffix}`;
}
