import type { ArcOutcome, ArcPhase, ArcReward } from "./arc-fields";
import type { Reach } from "./access";
import type { Runs, Waits } from "./approvals";
// The game master service's data API (/api) and the Studio service's API (/studio), typed.
import type { CatalogKind, CatalogRow, CatalogState } from "@/lib/catalog";
import type { RulesView } from "@/lib/rules";
import type { AgentToolsView, ToolsChange } from "@/lib/agent-tools";
import type { LoginView } from "./login";
import type { FieldSpec } from "@/lib/schema";
import type { ClosedAs, PlannedCall, TicketState } from "@/lib/tickets";
import type { ZoneLine } from "@/lib/zones";
import type { Located } from "@/lib/parts";
import type { PromptScenarios } from "@/lib/scenarios";
import type { AgentModel } from "@/lib/team";

export interface Story {
  id: string;
  player: string;
  title: string;
  status: "open" | "closed";
  /** How a closed story ended. */
  result?: "done" | "failed" | "abandoned";
  archived?: boolean;
  brief: string;
  created: string;
  updated: string;
  notes?: number;
  lastNote?: string;
}

export interface StoryNote {
  ts: string;
  kind: string;
  text: string;
}

export interface ToolCall {
  ts: string;
  role: string;
  client: string;
  tool: string;
  args: string;
  result: string;
  isError: boolean;
  ms: number;
  story?: string;
  player?: string;
  /** The agent whose token the call came with (its id), and its name. */
  agent?: string;
  agentName?: string;
  /** The support ticket it belongs to. */
  ticket?: number;
  /** Its number in the activity log. */
  n?: number;
}

/** One page of a list the service pages (issue #455): its rows, where they start, how many rows the filters leave, how many there are without them. */
export interface Paged<T> {
  rows: T[];
  offset: number;
  matched: number;
  total: number;
}

/** The choices of a served list's selects, by the select's id, counted over the whole record. */
export type Choices = Record<string, Array<{ value: string; count: number; word?: string }>>;

/** An agent: a name, a mode, a switch, and whether it has a connection key. The key is never in this. */
export interface Agent {
  id: string;
  name: string;
  /** The mode it works in. */
  role: string;
  created: string;
  /** The mode of an agent the product defines; absent for one made by hand. */
  defined?: string;
  /** What a defined agent is for, and where it runs. */
  about?: string;
  runs?: "here" | "outside";
  /** Players reach it in game, by a tell to one of its names (#510); an agent without it is external. */
  inGame?: boolean;
  /** For an external agent: where it is reached, as a tell to its name is answered. */
  reached?: string;
  /** It has a connection key made on the Agents page. */
  keyed: boolean;
  /** Its key is as good as a shell on the host: made only with the web application's password asked again (#277). */
  asksAgain?: boolean;
  /** On a deployment with no password: why such a key is never made here, and how the person who runs the service sets one. */
  refused?: string;
  /** When it was switched off, and by whom. */
  off?: string;
  offBy?: string;
  lastUsed?: string;
  /** When the key of an agent made by hand was withdrawn. */
  revoked?: string;
  /** How many calls of its wait for a person. */
  waiting: number;
}

/** A name players can tell in game: the mode it is bound to and who may use it. */
export interface TellName {
  name: string;
  mode: string;
  /** everyone, staff (the game's own admins) or list (the characters named). */
  access: string;
  characters: string[];
  on: boolean;
  greeting: string;
  /** False only for a name kept from before every name was answered here (issue #229): nothing answers it until a person saves it. */
  answers: boolean;
  /** The limits of its turns. */
  limits: TurnLimits;
  /** For a name for the server's team: the lowest admin level the game must report. Unset: any admin. */
  level?: number;
  /** The game's events that start a turn of this name (a Core3 server, issue #264). */
  events?: string[];
  /** What a tell to it may start (#326): words only (a recap, a letter, the news), or stories and quests too. Unset: stories. */
  starts?: "words" | "stories";
  updated?: string;
  updatedBy?: string;
}

/** The limits of a name's turns (packages/core/turns.ts). */
export interface TurnLimits {
  seconds: number;
  calls: number;
  tokens: number;
  perDay: number;
  /** 0: no limit. */
  dayTokens: number;
  /** Turns the game's events may start in a day; 0: none. */
  eventsPerDay: number;
  /** US cents one turn, and the name in a day, may cost where the price is known; 0: no limit. */
  cost: number;
  dayCost: number;
  /** A player's conversation with the name (issue #217): turns kept word for word, when a summary is made, hours away, days kept. */
  keepTurns: number;
  summariseAfter: number;
  idleHours: number;
  keepDays: number;
}

/** A player's kept conversation with a name, as the pages list it (issue #217). Never its bytes. */
export interface SessionRow {
  /** The session: <name>.<player>. */
  id: string;
  /** The row's key, to read it. */
  key: string;
  name: string;
  player: string;
  /** The mode its agent answered in. */
  agent: string;
  size: number;
  updated: string;
}

/** One line of a kept conversation: never the system prompt, never the model's thinking. */
export interface SessionLine {
  role: "user" | "assistant";
  kind: "said" | "tool" | "result" | "summary";
  text: string;
}

/** One answer of a name to a player, run by this application's runner. */
export interface Turn {
  n: number;
  kind: string;
  name: string;
  mode: string;
  player: string;
  state: string;
  tells: number[];
  text: string;
  reply?: string;
  why?: string;
  created: string;
  started?: string;
  ended?: string;
  calls: number;
  /** It steered a rehearsal of a draft (#334). */
  rehearsal?: boolean;
  tokensIn?: number;
  tokensOut?: number;
  /** Input read from the model's cache: shown beside the tokens, not counted in the limit. */
  tokensCached?: number;
  model?: string;
  agent?: string;
  stoppedBy?: string;
  /** What its name's prompt was when it started: "v2", or "built-in". */
  prompt?: string;
  /** The lessons it was given, by number. */
  lessons?: number[];
  /** What started it, when the game did (issue #211): `scene:<…>`, `quest:<…>`, `approval:<n>`. */
  source?: string;
  /** What it is about: a scene, a story, an approval. */
  about?: string;
  /** Its answer is not sent to the player, who gets no notices either: the game started it. */
  quiet: boolean;
  /** What its model use cost, in US dollars, where the price is known. */
  cost?: number;
}

export interface TurnList {
  /** Whether this server lets the web application stop a turn. */
  actions: boolean;
  turns: Turn[];
}

export interface TurnDetail {
  actions: boolean;
  turn: Turn;
  /** The calls the service recorded for this turn, newest first. */
  calls: ToolCall[];
  /** What the turn was given for itself, its own part of the prompt (#436); absent when none was kept. */
  given?: string;
}

/** The ruleset's switches about names. */
export interface NameRules {
  /** What a player may ask for themselves (#510): the widest a name of an agent that does nothing but requests may be. */
  forSelf?: "nobody" | "team" | "everyone";
  adminLevel?: "yes" | "no";
}

export interface NameList {
  /** Whether this server lets the web application change the names. */
  actions: boolean;
  /** Whether the service reads the game's tells: on, or off. */
  intake: string;
  /** The one name the game's chat server writes tells for today. */
  chatName: string;
  /** What a name can be bound to. everyTool: never for a name everyone may use. */
  /** `prompt`: what a name of the mode works from until a version of its own is live; `tools`: the mode's tools, for a lesson about one. */
  modes: Array<{ name: string; title: string; everyTool: boolean; inside?: boolean; forStaff?: boolean; prompt?: string; tools?: string[]; events?: boolean }>;
  /** The game's events a name may choose to start its turns from (a Core3 server); empty where the driver's own rules decide. */
  eventKinds?: Array<{ kind: string; label: string; means: string }>;
  /** The modes whose names may be set to start words only, and the role such a name's turns run as (#326): `{ gamemaster: "narrator" }`. */
  words?: Record<string, string>;
  /** The ruleset's switches about names (the Rules page): the widest a name of an agent that does nothing but requests may be, and whether a name may be the team's alone. */
  rules?: NameRules;
  /** Every name the game's chat server writes tells for, as the service's setting chatNames says: it cannot read the game's configuration. */
  chatNames?: string[];
  /** The names (lower case) a tell from the game has come for, with when the newest came (#510): the game hands those over. */
  heard?: Record<string, string>;
  names: TellName[];
}

/** One tell a player sent to a name, with what was decided about it. */
export interface Tell {
  n: number;
  ts: string;
  from: string;
  to: string;
  text: string;
  where?: string;
  name?: string;
  mode?: string;
  decision: "routed" | "refused";
  reason: string;
  note: string;
  /** When the sender was told why they were refused. */
  answered?: string;
}

export interface AgentList {
  /** Whether this server lets the web application switch agents and make or take away their keys. */
  actions: boolean;
  /** Whether the web application has a password: without one, a key as good as a shell on the host is never made here. */
  password?: boolean;
  /** The defined agents first, then any made by hand, newest first, withdrawn ones too. */
  agents: Agent[];
  /** The modes whose key is set in the server's configuration, with the variable: that key is the mode's own agent's. */
  fixed: Array<{ role: string; variable: string }>;
}

/** An agent with a new connection key: the only answer that ever holds one. */
export interface NewAgent {
  agent: Omit<Agent, "waiting">;
  token: string;
}

/** One line of the Model use page: a day, a job or a model. */
export interface UseLine {
  key: string;
  label: string;
  /** Runs of a job, and how many requests to the model they made. */
  calls: number;
  failures: number;
  requests: number;
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
  seconds: number;
  /** An estimate in US dollars for the runs whose model has a price; null when none has. */
  cost: number | null;
  priced: "known" | "part" | "unknown" | "free";
  unpriced_calls: number;
}

/** The runs of one model at one effort (#505). `effort` is as the Studio service stored it: "default" is the provider's own. */
export type ModelUseLine = UseLine & { provider?: string; model?: string; effort?: string };

/** A job whose newest runs all failed. */
export interface FailingJob {
  job: string;
  failures: number;
  /** The class of the newest failure, such as RateLimitError. */
  error: string;
  since: string;
}

/** What the application's own model calls used in the last days. */
export interface ModelUse {
  days: number;
  total: UseLine;
  by_day: UseLine[];
  by_job: UseLine[];
  /** A line for each model and effort that was used (#505). A Studio before 0.55 has one line a model, with no effort. */
  by_model: ModelUseLine[];
  /** The runner's turns by the in-game name they answered for: the page adds them up by agent (#328). Absent from an older Studio. */
  by_name?: UseLine[];
  /** The same by name and model (#363): which model each agent answered on. Absent from a Studio before 0.45. */
  by_name_model?: Array<UseLine & { name: string; provider: string; model: string }>;
  unknown: Array<{ provider: string; model: string; calls: number; why: string }>;
  failing: FailingJob[];
  prices_written: string;
  prices_source: string;
  prices: Array<{ provider: string; family: string; input: number; output: number; cache_read: number; cache_write: number; note: string }>;
  local: string[];
}

export interface GameEvent {
  n: number;
  ts: string;
  type: string;
  player?: string;
  scene?: string;
  actor?: string;
  kind?: string;
  raw: string;
}

export interface Character {
  player: string;
  stories: number;
  openStories: number;
  calls: number;
  events: number;
  lastSeen: string;
}

// An arc's fields are described in a file of their own, which the form's change functions read too.
export { REWARD_KINDS, WORLD_KINDS, WORLD_WEATHERS, type ArcOutcome, type ArcPhase, type ArcReward, type WorldSpec } from "./arc-fields";

/** The seven kinds a new entry may have (CONTENT_KINDS in packages/core/store.ts, #482). */
export const CONTENT_KINDS = ["setting", "theme", "event", "cast", "place", "story", "arc"] as const;
/** The three template kinds, retired (#482): an entry of them is archived and read only. */
export const RETIRED_KINDS = ["story_template", "scene_template", "chronicle_template"] as const;
/** Every kind the store holds, in the order the Server lore list sorts them. */
export const STORED_KINDS = [...CONTENT_KINDS, ...RETIRED_KINDS] as const;

/** Where a story the server runs stands. */
export interface QueuedStoryStart {
  plan: string;
  player: string;
  expires: string;
}

export interface StoryRun {
  content: string;
  version: number;
  player: string;
  state: "running" | "done" | "abandoned";
  quest: number;
  quests: number;
  questTitle?: string;
  step: number;
  steps: number;
  stepTitle?: string;
  stepKind?: string;
  onTheWay: boolean;
  /** A choice: how its question stands (open in a window, closed without an answer, answered). */
  question?: "open" | "closed" | "answered";
  /** The answer the player gave at a choice, when the quest in the journal is its branch. */
  branch?: string;
  scene?: { played: boolean; toDefeat: number };
  /** The open step is on a zone that is not up ("down") or that was switched off ("off"): nothing is placed until it is. */
  waiting?: { zone: string; why: string; since: string };
  outline?: string;
}
export type ContentKind = (typeof CONTENT_KINDS)[number];
export type RetiredKind = (typeof RETIRED_KINDS)[number];
/** The kind of an entry as the store holds it: a retired one too. */
export type StoredKind = (typeof STORED_KINDS)[number];
export const isRetired = (kind: string): kind is RetiredKind => (RETIRED_KINDS as readonly string[]).includes(kind);
export const CONTENT_STATES = ["draft", "approved", "active", "ended", "archived"] as const;
export type ContentState = (typeof CONTENT_STATES)[number];

/** Who and where an entry is for, as the service keeps it (packages/core/scope.ts). A word left out is everyone. */
export interface Scope {
  /** None is everywhere. */
  planets: string[];
  /** rebel, imperial, neutral; left out, every side. */
  sides?: string[];
  /** Both ends counted, 1 to 90; left out, every level. */
  levels?: { min: number; max: number };
}

/** Who and where as a form sends it: either end of the levels may be left out (the lowest, the highest). */
export type ScopeSent = Omit<Scope, "levels"> & { levels?: { min?: number; max?: number } };

export interface Content {
  id: string;
  kind: StoredKind;
  title: string;
  summary: string;
  text: string;
  data: string;
  state: ContentState;
  author: string;
  starts?: string;
  ends?: string;
  /** Who and where it is for: its planets, sides and levels. Unset: everyone, everywhere. */
  scope?: Scope;
  /** The planets it applies on as the service reads them: its scope, a place's planet, a story's steps. Empty: everywhere. */
  planets?: string[];
  /** A draft arc: what its dates overlap of what runs or is on the roadmap, in sentences (#318). Warnings, never refusals. */
  warnings?: string[];
  /** A server event or a theme in the lore: whether it is in force now, in a few words ("in force until 2027-01-06"; packages/core/when.ts, themes.ts). */
  when?: string;
  /** A theme: how it stands, its switch and its time in words (#486). */
  theme?: ThemeView;
  created: string;
  updated: string;
  version: number;
}

export interface ContentHistory {
  ts: string;
  who: string;
  what: string;
  title: string;
  text: string;
}

/** The GM bridge's lease, as the service holds it (drivers/swg-source/lease.ts). */
export interface LeaseView {
  /** Whether the game master is switched on in the game; off: no lease is held anywhere. */
  on: boolean;
  off?: { why: string; by: string; at: string };
  /** Why nothing can be leased: the game is down, its bridge is older than 10, the switch cannot be read. */
  note?: string;
  /** The switch cannot be read: nothing is renewed until it can be (fail closed). */
  unreadable?: string;
  /** Each process as the game last answered about its lease (`at`), with the seconds left it said then: never counted down. */
  processes: Array<{ pid: string; ospid: string; scene: string; state: "leased" | "off" | "refused" | "unanswered" | "lost" | "handback"; at: string; left?: number; why?: string }>;
  /** What the last switch-off gave back that the lease does not (the weather and the login message), and what it could not. */
  giveBack?: { at: string; done: string[]; notDone: string[] };
}

/** What the bridge left (GET /api/handback, #540): server-wide, or one character's page. */
export interface HandbackView {
  text: string;
  processes?: Array<{ pid: string; scene: string; read?: { motd: boolean; mode: boolean; scene: string }; problem?: string }>;
  player?: { player: string; scripts: string[]; objvars: string[]; items: Array<{ oid: string; scripts: string[]; objvars: string[] }>; from: number; looked: number; more: boolean };
  /** A character cleaned since this service started, read from their clean (no observer is left to answer, #566). */
  clean?: HandbackClean;
  at?: string;
  /** Without a player: the last clean of each character since this service started. */
  cleans?: Array<{ player: string; at: string; how: string; clean: HandbackClean }>;
  /** Without a player: each game server's handback mode, its jobs counted against what it queued (#566). */
  sweeps?: HandbackSweep[];
}

/** One game server's handback mode: the clean jobs it queued, how many ended and how, and what is unaccounted for after the wait (#566). */
export interface HandbackSweep {
  id: string;
  pid: string;
  scene: string;
  queued: number;
  at: string;
  waitS: number;
  cleaned: number;
  notClean: number;
  stopped: number;
  failed: number;
  missing: number;
  late: boolean;
  logins: number;
  lines: string[];
}

/** How a clean of one character ended (GM bridge 10, #566). */
export type HandbackClean =
  | { how: "cleaned"; player: string; items: number; looked: number; checked: number; kept: string[]; left: Array<{ oid: string; scripts: string[]; objvars: string[] }>; more: number; observer: "detached" | "stays"; ok: boolean }
  | { how: "stopped" | "failed"; player: string; why: string };

/** What an operator's handback act answered (POST /api/handback, #566). */
export interface HandbackActed {
  text: string;
  ok: boolean;
  modes?: Array<{ pid: string; scene?: string; mode?: boolean; queued?: number; refused?: string }>;
  clean?: HandbackClean;
}

export interface Overview {
  version?: string;
  driver?: string;
  tools?: number;
  roles?: string[];
  setting?: string;
  online?: string;
  /** What the game's bridge said it is (its hello), and what this service uses that it lacks. Null while the game or its bridge does not answer; left out by a driver with no bridge. */
  bridge?: null | {
    text: string;
    bridge: number;
    hello: boolean;
    protocol: number;
    eval?: boolean;
    /** bridge 10: what the game does with a template that has scripts of its own (`refuse`, unless the call keeps them). */
    scripted?: string;
    /** bridge 10: what a placed creature pays when a call does not say. */
    payout?: { loot: string; xp: string };
    /** bridge 10: the game server that answered is in handback mode; and whether handback action=clean is there. */
    handbackMode?: boolean;
    handbackClean?: boolean;
    /** Whether the game was started with the character builder on, and whether it hands out credits; left out when the game did not say (bridge 7 or older). */
    builder?: boolean;
    builderCredits?: boolean;
    verbs: string[];
    lacks: Array<{ verb: string; since: number; use: string }>;
    /** The bridge this service speaks (10), and whether the game runs it. */
    required?: number;
    speaks?: boolean;
    /**
     * The lease as the service last confirmed it with the game (bridge 10): held on every game server process, the seconds
     * left the game said in the oldest of those answers, and when that answer came. Left out until a process has answered.
     */
    lease?: boolean;
    leaseLeft?: number;
    leaseAt?: string;
    /** bridge 10's hello: the interests a character keeps, the reserved names. */
    interestCap?: number;
    reserved?: { gm: boolean; support: boolean };
    /** Plain sentences of what is wrong and what to do (an older bridge, a name the game does not reserve). */
    warnings?: string[];
  };
  /** The bridge's lease on each game server process (bridge 10, #539). Null while there is no game; left out by a driver with no bridge. */
  lease?: null | LeaseView;
  /** Characters that answer by themselves and reached their hourly ceiling in the last hour. */
  voiceCeilings?: Array<{ scene: string; character?: string; ts: string }>;
  error?: string;
  store: { kind: string; where: string; schema: number };
  last24h: { openStories: number; closedStories: number; calls: number; failedCalls: number; events: number; tells?: number; turnsRunning?: number };
}

export interface Conversation {
  id: string;
  title: string;
  created: string;
  updated: string;
  /** The model chosen in the chat for it (lib/chat-choice.ts); null until one is chosen. */
  choice: unknown;
}

export interface StudioInfo {
  provider: string;
  model: string;
  tools: string[];
  ready: boolean;
  problem?: string;
}

/** "500 credits", "item_x x2", "2000 quest_combat xp", "buff burstRun". */
export const rewardText = (r: ArcReward) =>
  r.kind === "credits"
    ? `${r.count ?? "?"} credits`
    : r.kind === "xp"
      ? `${r.count ?? "?"} ${r.name ?? "?"} xp`
      : r.kind === "loot"
        ? `${r.count ?? 1} roll${(r.count ?? 1) === 1 ? "" : "s"} of the loot table ${r.name ?? "?"}${r.level ? ` at level ${r.level}` : ""}`
        : `${r.kind === "buff" ? "buff " : ""}${r.name ?? "?"}${r.count && r.count > 1 ? ` x${r.count}` : ""}`;

/** A place on a planet's own map, as a player sees it in game. */
export interface MapPlace {
  name: string;
  category: string;
  sub?: string;
  /** What kind of place it is, for a person: "Cantina", "Trainer medic". */
  label: string;
  x: number;
  z: number;
}

/** Whether a player can stand at a point, as the planet's game server says: the verdict, and one line for a person. */
export interface PlaceCheck {
  planet: string;
  state: "ok" | "bad" | "unchecked";
  x: number;
  z: number;
  /** One line: "a player can stand here", or what is wrong and the nearest good point. */
  text: string;
  /** For a bad point: the nearest good one the game found. */
  near?: { x: number; z: number; metres: number; direction: string };
}

/** What a search of the game's names answers: `problem` is a sentence when the game could not be read (then `rows` is empty). */
export interface CatalogAnswer {
  kind: CatalogKind;
  rows: CatalogRow[];
  more: boolean;
  problem?: string;
  /** The rows are the list shipped with this version, because the game's own could not be read. */
  shipped?: boolean;
}

/** What the game says about one name: `rows` holds its row when it is known, `close` the names like it when it is not. */
export interface CatalogOne {
  kind: CatalogKind;
  id: string;
  state: CatalogState;
  rows: CatalogRow[];
  close?: string[];
  problem?: string;
}

/** Every planet's map, as this server read it from the game. */
export interface Places {
  planets: Array<{ planet: string; read: string; places: MapPlace[] }>;
  categories: Array<{ id: string; label: string; count: number }>;
  /** The game's planets that have no map yet: the game starts them when a player first travels there. */
  notStarted?: string[];
  /** Planets a person switched off (World, Zones): nothing is placed there. */
  off?: string[];
  problem?: string;
}

/** Which zones of the game are up, since when, and what waits for each (GET /api/zones). */
export interface Zones {
  /** Whether the game could be asked which zones run. */
  known: boolean;
  /** Whether the game is up. */
  game: boolean;
  asked?: string;
  zones: ZoneLine[];
  problem?: string;
}

/** A world change as the service remembers it, with one line that says what it is. */
export interface WorldChange {
  id: string;
  key: string;
  arc?: string;
  phase?: number;
  kind: string;
  spec: string;
  state: "wanted" | "applied" | "failed" | "removed";
  objects: string;
  boot?: string;
  result?: string;
  created: string;
  updated: string;
  text: string;
  /** A character that answers by itself: the last lines said with it. */
  said?: Array<{ t: number; who: string; text: string; /** The game would not say it (#446): why. */ unsaid?: string }>;
  /** A change with a place on the planetary map: whether the game had it at the last look (null: it did not answer), and when. */
  map?: { on: boolean | null; at: string };
}

/** One phase of an arc: what is true while it runs, and what ends it. */
/** One headline of the server's news. */
export interface Headline {
  id: string;
  created: string;
  updated: string;
  text: string;
  /** The planet it is news on; empty for everywhere. */
  planet: string;
  sourceKind: "arc" | "story" | "operator" | "agent" | "resources";
  sourceId: string;
  /** The arc's or the story's title, when it came from one. */
  sourceTitle?: string;
  state: "published" | "waiting" | "removed";
  expires: string;
  /** Published and not yet expired: it can be in an edition. */
  live: boolean;
  /** A model wrote it again from a rule-made headline; it takes that one's place when it is published. */
  byModel?: boolean;
}

/** What a player on one planet reads; planet empty: what every planet's edition carries. */
export interface Edition {
  planet: string;
  title: string;
  headlines: string[];
  text: string;
}

export interface News {
  /** Whether characters are named in headlines written by rule. */
  names: boolean;
  /** What a character that answers by itself remembers after the news: the newest `count` arcs that ended on its planet within `days`. */
  past: { count: number; days: number };
  /** The game's login message; left out by a server that has none. */
  login?: LoginView;
  editions: Edition[];
  headlines: Headline[];
  /** What the game's bridge said it is, and whether it has the verb that sends the editions to the NewsNet terminals. Left out while the game is not up. */
  bridge?: { bridge: number; hello: boolean; news: boolean };
  /** The switch "A model writes the news": since when it is on, null when off. Left out on a server with no model for it. */
  model?: { since: string | null };
}

/** One line of an arc's ledger: a player took part in a phase. */
export interface Participation {
  ts: string;
  player: string;
  arc: string;
  phase: number;
  what: string;
  amount: number;
  text: string;
}

/** Where a row of an arc's ledger stands with its payout (issue #489). */
export type LedgerPaid = "none" | "owed" | "paid" | "cut" | "over" | "problem";

/** One character in one phase of an arc's ledger, as the service pages it (`/api/ledger`, issue #489). */
export interface LedgerLine {
  n: number;
  arc: string;
  /** Counted from 0. */
  phase: number;
  player: string;
  amount: number;
  entries: number;
  ts: string;
  /** The newest notes, at most three. */
  notes: string[];
  paid: LedgerPaid;
  payout?: { rewards: string; paid?: string; result?: string };
}

/** What a player is owed for a phase; paid when they are online. */
export interface Payout {
  n: number;
  player: string;
  arc: string;
  phase: number;
  rewards: string;
  created: string;
  paid?: string;
  result?: string;
}

export interface ArcRun {
  arc: string;
  state: "running" | "suspended" | "ended" | "cancelled";
  phase: number;
  phaseStarted: string;
  count: number;
  started: string;
  updated: string;
  suspendedAt?: string;
  ended?: string;
  /** How it ended: last_phase, expired, event, cancelled, out_of_canon. */
  endCause?: string;
  /** The outcome it ended with, by its id. */
  outcome?: string;
  /** Who paused it: person, stop (Stop everything) or rule (a hold). */
  suspendedBy?: string;
}

/** One lesson of the server's memory. */
export interface Lesson {
  n: number;
  text: string;
  scope: string;
  state: "active" | "retired";
  source: string;
  proposal?: number;
  feedback: number[];
  by: string;
  created: string;
  updated: string;
  retiredBy?: string;
  given: number;
}

export interface LessonList {
  actions: boolean;
  lessons: Lesson[];
}

/** A note about a player (issue #217): one line, for one character and one name answered here. */
export interface PlayerNote {
  n: number;
  player: string;
  name: string;
  text: string;
  source: "agent" | "person";
  by: string;
  turn?: number;
  created: string;
  updated: string;
}

export interface NoteList {
  actions: boolean;
  /** The names answered here: a note belongs to one of them. */
  names: string[];
  notes: PlayerNote[];
}

export type FeedbackKind = "ticket" | "story" | "approval" | "studio_turn" | "turn";
export type FeedbackVerdict = "good" | "not_good" | "should_have_asked";

/** A run of the review job (#144, slice 7). */
export interface ReviewRun {
  n: number;
  scope: { name?: string; mode?: string };
  by: string;
  state: "queued" | "running" | "done" | "failed" | "timed_out" | "interrupted";
  created: string;
  started?: string;
  ended?: string;
  summary?: string;
  model?: string;
  cost?: number;
}

/** What the review job drafted, waiting for a person (#144, slice 7). An issue's text comes with every character's name replaced. */
export interface Proposal {
  n: number;
  kind: "lesson" | "prompt" | "issue";
  state: "draft" | "approved" | "dismissed" | "stale";
  scope: string;
  text: string;
  title?: string;
  base?: number;
  why: string;
  feedback: number[];
  run?: number;
  by: string;
  created: string;
  decidedBy?: string;
  decidedAt?: string;
  decidedWhy?: string;
  result?: string;
  /** An issue: GitHub's new-issue page with its title and body filled in, for your own browser. */
  open?: string;
  /** A lesson or prompt version of a name: the built-in rules of its mode it may go against (#144). */
  against?: { of: string; touches: string[]; drops: string[] };
}

export interface ProposalList {
  actions: boolean;
  /** This server has the review job. */
  review: boolean;
  weekly: boolean;
  runs: ReviewRun[];
  proposals: Proposal[];
  /** The review job's agent (#327): not on the Agents page, its switch beside Review feedback. `off`: since when it is off. */
  reviewer?: { id: string; name: string; off?: string; switchable: boolean };
}

/** A person's feedback on one subject, with the copy of the subject made when it was written. */
export interface Feedback {
  n: number;
  kind: FeedbackKind;
  subject: string;
  name?: string;
  mode?: string;
  verdict: FeedbackVerdict;
  text: string;
  context: string;
  by: string;
  ts: string;
  updated: string;
  state: "open" | "used" | "dismissed";
}

/** One version of a job's prompt, kept by the game master service. */
export interface PromptVersion {
  slot: string;
  version: number;
  text: string;
  /** The hash of the built-in text it was written from. */
  baseHash: string;
  by: string;
  created: string;
  why?: string;
}

/** One job's prompt: its versions, newest first, and which is live (none: the built-in one). */
export interface PromptSlotView {
  slot: string;
  live?: { version: number; by: string; since: string };
  versions: PromptVersion[];
}

export interface PromptsView {
  actions: boolean;
  slots: PromptSlotView[];
  /** Each name answered here: its prompt's versions, its built-in text (its mode's), and its latest turns. */
  names: NamePromptView[];
}

/** A name's prompt (issue #144): its versions, the mode's prompt it starts as, and what its latest turns ran with. */
export interface NamePromptView extends PromptSlotView {
  name: string;
  mode: string;
  text: string;
  hash: string;
  runs: Array<{ at: string; prompt: string; ok: boolean; turn: number }>;
}

/** A job's built-in prompt as the Studio service has it, and what its newest runs used. */
export interface BuiltInPrompt {
  slot: string;
  job: "chat" | "story" | "arc";
  label: string;
  text: string;
  hash: string;
  runs: Array<{ at: string; prompt: string; ok: boolean }>;
}

/** An arc's place on the roadmap: armed by a person, and what the schedule made of it. */
export interface ArcScheduleRow {
  arc: string;
  state: "armed" | "started" | "missed" | "disarmed";
  armedBy?: string;
  armedAt?: string;
  armedVersion?: number;
  /** Why it waits, why it was missed, or how it started. */
  status: string;
  updated: string;
}

/** How a person sees an arc's place on the roadmap. */
export type RoadmapPlace = "scheduled" | "waiting" | "started" | "missed";

/** The schedule's settings, and how many arcs it holds. */
export interface ScheduleView {
  on: boolean;
  /** The countdown bar of a phase's last hour is shown to the characters of its ledger who are online (#396). */
  bar: boolean;
  atOnce: number;
  onBy?: string;
  onSince?: string;
  held?: { why: string; by: string; since: string };
  /** Arcs on the roadmap that have not started. */
  armed: number;
  /** Runs that are running or paused. */
  running: number;
  /** Whether this page may change them. */
  actions?: boolean;
  /** How many themes are in force on one planet at once (#486), and the most it may be set to. */
  themesAtOnce: number;
  themesAtOnceMax: number;
}

/** An arc of the lore with its run, when it has been started. */
/** One arc on the roadmap (packages/core/roadmap.ts, Bar). */
export interface RoadmapBar {
  id: string;
  title: string;
  summary: string;
  kind: "ran" | "running" | "scheduled" | "estimated" | "draft" | "missed" | "unplanned";
  from?: number;
  to?: number;
  estimatedFrom?: number;
  window?: { from?: number; to?: number };
  openEnded?: string;
  follows: Array<{ arcs: string[]; titles: string[]; outcomes: string[]; afterDays: number }>;
  outcome?: string;
  status: string;
  planets: string[];
  /** A draft: what its dates overlap of what runs or is on the roadmap (#318). */
  warnings?: string[];
}

/** How a theme stands now (packages/core/themes.ts): in force, off, waiting for room, coming, out of its time, over, or unknown. */
export type ThemeState = "in_force" | "off" | "waiting" | "coming" | "out" | "over" | "unknown";

/** A theme's standing as the pages read it: its state, its switch, its time in words, and why it is in force or not. */
export interface ThemeView {
  state: ThemeState;
  on: boolean;
  switchedBy?: string;
  switchedAt?: string;
  /** Its time as its fields say it: "every year from 20 December to 6 January"; "always" for none. */
  time: string;
  why: string;
}

/** One span of a theme's time on the roadmap. */
export interface ThemeSpan {
  from?: number;
  to?: number;
}

/** A theme on the roadmap's lane: the spans its dates and its event give in the year shown and the next, and how it stands. */
export interface RoadmapTheme extends ThemeView {
  id: string;
  title: string;
  /** The entry's own state: approved, draft, ended, archived. */
  entry: ContentState;
  planets: string[];
  /** How it stands, in a few words: "in force until 2027-01-06", "off: out of its time until 2027-12-20". */
  words: string;
  spans: ThemeSpan[];
  next: ThemeSpan[];
  /** It also waits for something no date says (an arc, a fact of the game): the spans are the most it can be. */
  open: boolean;
  problem?: string;
}

/** One window of a server event on the roadmap. `repeat`: it comes back every year. `ended`: the event is ended. */
export interface RoadmapEvent {
  id: string;
  title: string;
  from: number;
  to?: number;
  repeat?: boolean;
  ended?: boolean;
}

/** The roadmap of a year (issue #191, slice 5). */
export interface RoadmapView {
  actions: boolean;
  year: number;
  now: number;
  schedule: { on: boolean; atOnce: number; held?: { why: string; by: string; since: string } };
  counts: { running: number; scheduled: number; waiting: number };
  bars: RoadmapBar[];
  /** A server event's windows that touch the year shown: one for dates that do not repeat, one a year for those that do (packages/core/when.ts). */
  events: RoadmapEvent[];
  /** The windows that begin the year after: what comes back. */
  eventsNext: RoadmapEvent[];
  conflicts: string[];
  /** For an arc, the approved arcs that follow it (and those that follow them): what "Arm the chain" offers. */
  chains: Record<string, string[]>;
  /** The ended, cancelled and missed arcs of the year, not archived yet. */
  archivable: string[];
  /** The themes, each on the lane with its spans and its switch (#486). */
  themes: RoadmapTheme[];
  /** How many themes are in force on one planet at once. */
  themesAtOnce: number;
}

/** A playable story a phase of an arc names (#497). */
export interface NamedStory {
  phase: number;
  phaseTitle: string;
  story: string;
  title?: string;
  /** Why it is not an approved playable story now: "archived, not in the lore". Unset when it is one. */
  gone?: string;
}

export interface ArcView {
  /** A line of who the arc is for, kept from before an entry said its sides and levels: told as written, held by nothing. */
  audience?: string;
  /** The sides and levels the service holds the arc to, in words, when it names any (#496). */
  who?: string;
  arc: Content;
  run?: ArcRun;
  phases: ArcPhase[];
  /** The playable stories its phases name (#497), each with why it is not an approved story of the lore now, when it is not. */
  stories?: NamedStory[];
  /** The ways it can end; none when it names none. */
  outcomes: ArcOutcome[];
  /** An arc pattern: what it drafts, in a sentence. It is never started itself. */
  pattern?: string;
  /** An arc that follows this one has started: its outcome is a record and cannot be corrected. */
  outcomeFixed?: boolean;
  /** When it runs, in sentences, and what its schedule would do now for an arc that has not started. */
  schedule?: { words: string[]; would?: { what: "start" } | { what: "wait"; why: string[]; open: boolean } | { what: "missed"; why: string } };
  /** One line on where the run stands. */
  standing?: string;
  /** Its place on the roadmap, when it was ever put there. */
  armed?: ArcScheduleRow;
  place?: RoadmapPlace;
  log?: Array<{ ts: string; kind: string; text: string }>;
  world?: WorldChange[];
  /** The arc's budget for all it gives, and what it has given or promised. */
  budget?: BudgetLeft;
  given?: Gift[];
}

/** One tool of the game master service. */
export interface Tool {
  name: string;
  label?: string;
  description: string;
  parameters: { properties?: Record<string, ToolParameter>; required?: string[] };
  /** Roles that hold it, besides the developer (the main token), who holds every tool. */
  roles: string[];
  /** Why it cannot be run from here. */
  blocked?: string;
}

export type ToolParameter = FieldSpec;

/** One entry of the change journal: something a tool changed in the game. */
export interface Change {
  t: string;
  id: string;
  tool: string;
  player?: string;
  detail: string;
  ok?: boolean;
  undoable: boolean;
  undoes?: string;
  objects?: string[];
  undone: boolean;
}

/** One thing the game master gave a character, or promised as a quest's reward. */
export interface Gift {
  n: number;
  ts: string;
  /** Who gave it: the role, and the client's own name. "service" for the service's own payouts. */
  role: string;
  client: string;
  /** The agent that gave it (its id), and its name. */
  agent?: string;
  agentName?: string;
  /** The person who stood behind it. */
  person?: string;
  player: string;
  kind: string;
  name?: string;
  /** Credits or experience, or a number of objects. */
  amount: number;
  /** In credits' worth, which the budgets count. */
  value: number;
  source: "tool" | "quest" | "arc" | "event";
  story?: string;
  arc?: string;
  phase?: number;
  approval?: number;
  /** A grant request whose delivery is still unknown. */
  unsettledRequest?: string;
  /** promised: a quest reward or a grant awaiting its result. dropped: never paid. */
  state: "promised" | "given" | "dropped";
  text: string;
}

export interface BudgetGiftAmounts {
  spent: number;
  given: number;
  promised: number;
  reserved: number;
}

/** A budget and how it stands. */
export interface BudgetLeft extends BudgetGiftAmounts {
  budget: number;
  left: number;
  /** An arc: what one character who takes part in every phase is paid; null while a loot table's worth cannot be read (#392). */
  cost?: number | null;
  /** An arc: false while the ruleset's reward caps and budgets are off, and this budget stops no payout. */
  capped?: boolean;
}

/** What was given in the last days, with totals, and how today's budgets stand. */
export interface Given {
  /** False: the ruleset's reward caps and budgets are off, and the budgets limit nothing. */
  capped?: boolean;
  days: number;
  since: string;
  totals: {
    total: number;
    count: number;
    byDay: Array<{ day: string; value: number; count: number }>;
    byAgent: Array<{ role: string; client: string; agent?: string; agentName?: string; value: number; count: number }>;
    byCharacter: Array<{ player: string; value: number; count: number }>;
  };
  gifts: Gift[];
  budgets: { characterDay: number; arc: number; agentDay: number };
  today: {
    characters: Array<{ player: string; left: number } & BudgetGiftAmounts>;
    agents: Array<{ role: string; client: string; agent?: string; agentName?: string; left: number } & BudgetGiftAmounts>;
    arcs: Array<{ arc: string; title: string; state: string; left: number } & BudgetGiftAmounts>;
  };
}

/** A tool call that waits, or waited, for a person. */
export interface Approval {
  id: number;
  created: string;
  /** Who asked: the role, and the client's own name. */
  role: string;
  client: string;
  /** The agent that asked (its id), its name, and when its token was withdrawn, if it was. */
  agent?: string;
  agentName?: string;
  agentWithdrawn?: string;
  tool: string;
  /** The arguments as they were sent (JSON). */
  args: string;
  /** Why it needs a person. */
  reason: string;
  /** waiting; approved while it runs; done or failed once it ran; refused and expired never ran. */
  state: "waiting" | "approved" | "refused" | "expired" | "done" | "failed";
  decidedBy?: string;
  decidedAt?: string;
  /** What the call answered, or why it was refused. */
  result?: string;
  expires: string;
  updated: string;
  /** Set when this is the approval of a support ticket's plan, not of one call. */
  ticket?: number;
  /** With a ticket's plan: the ticket, what was verified, and each call. */
  plan?: ApprovalPlan;
  /** `autonomy`: nobody was asked; it ran by its mode's autonomy. */
  how?: "autonomy";
}

/** A read call kept with a verification. */
export interface ReadCall {
  ts: string;
  tool: string;
  args: string;
  ok: boolean;
  result: string;
}

export type { ClosedAs, PlannedCall, TicketState };

/** A support ticket: a player's problem from the first message to "is it fixed?". */
export interface Ticket {
  id: number;
  opened: string;
  updated: string;
  player: string;
  /** What they say is wrong, in their words. */
  words: string;
  state: TicketState;
  closedAs?: ClosedAs;
  role: string;
  client: string;
  verified: "no" | "yes" | "unverified";
  approval?: number;
  /** How many calls of the plan have run. */
  step: number;
  asked?: string;
  fixed?: boolean;
  summary?: string;
}

/** One line of a ticket's timeline, with its data read. */
export interface TicketEntry {
  n: number;
  ticket: number;
  ts: string;
  kind: string;
  who: string;
  text: string;
  data: { calls?: unknown[]; approval?: number; step?: number; of?: number; tool?: string; args?: Record<string, unknown>; ok?: boolean; result?: string; fixed?: boolean; as?: string };
}

export interface ApprovalPlan {
  ticket: Pick<Ticket, "id" | "player" | "words" | "state" | "opened">;
  verified: TicketEntry[];
  /** What the plan puts right and why, in the agent's words. */
  text: string;
  calls: PlannedCall[];
}

export interface TicketList {
  /** Whether this server lets the web application add a note and close a ticket. */
  actions: boolean;
  tickets: Ticket[];
}

export interface TicketDetail {
  actions: boolean;
  /** Whether the plan's approval can be decided here. */
  decide: boolean;
  ticket: Ticket;
  plan: PlannedCall[];
  entries: TicketEntry[];
  approval?: Approval;
  calls: ToolCall[];
}

export interface ApprovalList {
  /** Whether this server lets the web application decide. */
  actions: boolean;
  /** Newest first. */
  approvals: Approval[];
  /** What waits for a person on this server, as the service declares it beside its reasons, what is held first (#428). */
  waits: Waits[];
  /** Examples of what runs with nobody asked; `reads`: the service counts it as a read. */
  runs: Runs[];
}

/** One mode (a role): what it is for, what it may do, and what of its calls waits for a person. */
export interface Mode {
  name: string;
  title: string;
  /** Players reach it in game by a tell (#510): its tab is on In-game agents, any other's on External agents. */
  inGame?: boolean;
  summary: string;
  purpose: string;
  tools: string[];
  /** Of `tools`, the ones a person switched off for this agent, as held now: empty under every profile but Custom (#427). */
  toolsOff?: string[];
  everyTool: boolean;
  /** Of a tool, the values of one argument it may use. */
  only: Array<{ tool: string; arg: string; values: string[] }>;
  /** Its limits, each saying whether it is a refusal or a bound (#468). A service from before it sends the sentences alone. */
  limits: Array<{ kind: "refusal" | "bound"; text: string } | string>;
  /** anyone, test (the test characters only) or nobody. */
  acts: string;
  actsText: string;
  /** none, autonomous, risky or all. */
  policy: string;
  /** The policy as saved or in the settings file, when the mode is held to another (a none this mode is not offered). */
  policySaid?: string;
  /** The policies a person may choose for it. */
  policies: string[];
  /** What it may do alone at `autonomous`, its counts with today's use, and its pause. */
  autonomy?: { may: string[]; rules?: string; counts: Array<{ words: string; perDay: number; used: number }>; paused?: { by: string; at: string; why: string } };
  policyFrom: "saved" | "file" | "built in";
  policyBuiltIn: string;
  policySavedBy?: string;
  policySavedAt?: string;
  /** Tools never kept for approval for being a change. */
  free: string[];
  /** It changes the game only as a call of a support ticket's approved plan. */
  throughTickets?: boolean;
  /** A token is set for it in the server's configuration. */
  token: boolean;
  /** How many connection keys made on the Agents page work in this mode. */
  agents: number;
  /** The old variable its token was set under. */
  tokenAs?: string;
  tokenVariable: string;
  was: string[];
  testCharacters?: { names: string[]; from: "saved" | "file" | "none" };
}

export interface ModeList {
  /** Whether this server lets the web application change a mode. */
  actions: boolean;
  modes: Mode[];
}

export interface ToolRun {
  text: string;
  isError: boolean;
}

export class SignedOut extends Error {}

/** A control that asks for the web application's password again (#277): the message says what for. The page asks, and sends it again with `password`. */
export class AskAgain extends Error {}

/** A refusal that says, beside its sentence, the parts of a story or an arc each problem is about (#590, packages/core/located.ts). */
export class Refused extends Error {
  readonly located: Located[];
  constructor(message: string, located: Located[]) {
    super(message);
    this.located = located;
  }
}

/** The audit report as POST /api/audit answers it (drivers/swg-source/audit.ts). */
/** One line of the game's own log about the team (packages/core/game-log.ts, GameLogAction). `on`: the command's target. */
export interface GameLogRow {
  ts: string;
  who: string;
  kind: string;
  what: string;
  on?: string;
  outside?: boolean;
  housekeeping?: boolean;
}

export interface AuditReport {
  since: string;
  days: number;
  given: {
    budget: BudgetGiftAmounts;
    byGiver: Array<{ giver: string; gifts: number; value: number }>;
    recent: Array<{ ts: string; giver: string; player: string; what: string; value: number; source: string; state: string }>;
  };
  changes: Array<{ ts: string; who: string; tool: string; player?: string; result: string }>;
  testList: Array<{ ts: string; who: string; result: string }>;
  team: { from: string[]; accounts: Array<{ account: string; characters: string[] }>; listings: Array<{ seller: string; account: string; item: string; buyNow: number; minBid: number }>; why?: string };
  logging: { toLogServer: string; customerService: string; godMode: string; files?: { customerService?: string; godMode?: string }; why?: string };
  /** What the game's own customer service and god mode logs say the team did (packages/core/game-log.ts). */
  gameLog: {
    files: Array<{ log: string; path: string; bytes: number; read: number }>;
    actions: GameLogRow[];
    /** The client's own requests of the team's characters in god mode (#389): counted, and their lines for the page to show on request. */
    housekeeping?: { count: number; by: Array<{ who: string; count: number; commands: Record<string, number> }>; actions: GameLogRow[] };
    lines: number;
    team: number;
    matched: "account" | "name";
    why?: string;
    problems: string[];
  };
  notCovered: Array<{ source: string; state: string; what: string }>;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin", ...init });
  if (response.status === 401) throw new SignedOut("signed out");
  const body: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    // The Studio service answers with its refusal under `detail`: a sentence, or the same object the data API sends.
    const detail = typeof body === "object" && body !== null && "detail" in body ? (body as { detail: unknown }).detail : undefined;
    const said = typeof detail === "object" && detail !== null ? detail : body;
    const message = typeof said === "object" && said !== null && "error" in said ? String((said as { error: unknown }).error) : detail !== undefined ? String(detail) : `request failed (${response.status})`;
    if (typeof said === "object" && said !== null && (said as { again?: unknown }).again === true) throw new AskAgain(message);
    if (typeof said === "object" && said !== null && Array.isArray((said as { located?: unknown }).located)) throw new Refused(message, (said as { located: Located[] }).located);
    throw new Error(message);
  }
  return body as T;
}

const post = <T>(path: string, body: unknown) => request<T>(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  places: (refresh = false) => request<Places>(`/api/places${refresh ? "?refresh=1" : ""}`),
  placeCheck: (planet: string, x: number, z: number) => request<PlaceCheck>(`/api/places/check?planet=${encodeURIComponent(planet)}&x=${x}&z=${z}`),
  get: <T>(path: string) => request<T>(`/api/${path}`),
  /** One page of a list the service pages: `scope` is the page's own parameters, `ask` what the table asks (offset, limit, q, sort, the selects). */
  paged: <T, More = unknown>(route: string, scope: string, ask: URLSearchParams) => request<Paged<T> & More>(`/api/${route}?${[scope, ask.toString()].filter(Boolean).join("&")}`),
  /** The choices of that list's selects. */
  choices: (route: string, scope: string) => request<Choices>(`/api/${route}?${[scope, "choices=1"].filter(Boolean).join("&")}`),
  /** The game's names of one kind that hold a text, for a form's select (#432); `problem` when the game is not answering. */
  catalog: (kind: CatalogKind, text: string, limit?: number) => request<CatalogAnswer>(`/api/catalog?kind=${kind}${text ? `&q=${encodeURIComponent(text)}` : ""}${limit ? `&limit=${limit}` : ""}`),
  /** Whether the game has one name, with its row when it does. Saves nothing. */
  catalogOne: (kind: CatalogKind, id: string) => request<CatalogOne>(`/api/catalog?kind=${kind}&id=${encodeURIComponent(id)}`),
  /** The classes the game makes resource types of, by the name players see; `problem` when there is no list. */
  resourceClasses: () => request<{ classes: Array<{ name: string; label: string; planets: string[] }>; problem?: string }>("/api/resources/classes"),
  /** The game's war score categories, each with its planet; `problem` when there is no list. */
  warRegions: () => request<{ regions: Array<{ name: string; planet?: string; region: boolean; label?: string }>; problem?: string }>("/api/war-regions"),
  /** The first-run setup finished or skipped (true), or offered again (false) (#329). */
  setupDone: (done: boolean) => post<{ offered: boolean; done: boolean }>("/api/setup", { done }),
  /** The game master switched on or off in the game (#539): the bridge's lease given up on every game server, or taken again. */
  setLease: (on: boolean, why?: string) => post<LeaseView | null>("/api/lease", { on, ...(why ? { why } : {}) }),
  /** The operator's handback acts (#566): clean or resume handback mode on every game server, or clean one character. */
  handback: (action: "clean" | "resume", player?: string) => post<HandbackActed>("/api/handback", { action, ...(player ? { player } : {}) }),
  roadmap: (year: number, archived = false) => request<RoadmapView>(`/api/roadmap?year=${year}${archived ? "&archived=1" : ""}`),
  /** access: how this web application is reached (#386): behind a password, declared private, or open. */
  me: () => request<{ signedIn: boolean; auth?: boolean; access?: "password" | "private" | "open"; reach?: Reach }>("/api/me"),
  login: (password: string) => post<{ signedIn: boolean }>("/api/login", { password }),
  logout: () => post<{ signedIn: boolean }>("/api/logout", {}),
  saveContent: (content: Omit<Partial<Content>, "data" | "scope"> & { data?: unknown; scope?: ScopeSent | null }) => post<Content>("/api/content", content),
  /** What the service would refuse of an entry, and the game names it could not confirm. Saves nothing (#433). */
  checkContent: (content: Omit<Partial<Content>, "data" | "scope"> & { data?: unknown; scope?: ScopeSent | null }) =>
    post<{ ok: boolean; saved: false; problems: string[]; located?: Located[]; unconfirmed: Array<{ kind: string; name: string; why: string }> }>("/api/content/check", content),
  setContentState: (id: string, state: ContentState) => post<Content>(`/api/content/${id}/state`, { state }),
  /** A theme's switch (#486): Off takes it out of force at once and keeps its time and its text; On brings it back. */
  switchTheme: (id: string, on: boolean) => post<Content>(`/api/content/${id}/switch`, { on }),
  /** Close an event that counts attendance before its end (#325): it pays every account that came, once. */
  closeEvent: (id: string) => post<{ text: string }>(`/api/events/${id}/close`, {}),
  /** A new draft with the same words: to tell an arc again, or to start from a piece that worked. */
  copyContent: (id: string) => post<Content>(`/api/content/${id}/copy`, {}),
  correctOutcome: (arc: string, outcome: string) => post<ArcRun>(`/api/arcs/${arc}/outcome`, { outcome }),
  /** The schedule's settings: whether arcs start and end by their schedules, how many at once, and whether Stop everything holds it. */
  schedule: () => request<ScheduleView>("/api/schedule"),
  saveSchedule: (change: { on?: boolean; atOnce?: number; themesAtOnce?: number; bar?: boolean }) => post<ScheduleView>("/api/schedule", change),
  /** Feedback, newest first: open unless a state (or all) is asked; one subject's when it is named. */
  feedback: (f: { state?: string; kind?: string; subject?: string; limit?: string } = {}) =>
    request<Feedback[]>(`/api/feedback?${new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => typeof e[1] === "string")).toString()}`),
  /** Keep a person's feedback; `paused` names the mode a "should have asked" paused. */
  sendFeedback: (f: { kind: FeedbackKind; subject: string; verdict: FeedbackVerdict; text: string; asked?: string; answered?: string }) => post<{ feedback: Feedback; paused?: string }>("/api/feedback", f),
  feedbackAction: (n: number, what: "dismiss" | "reopen" | "delete") => post<unknown>(`/api/feedback/${n}/${what}`, {}),
  /** The review job's runs and drafts. */
  proposals: () => request<ProposalList>("/api/proposals"),
  /** Ask for a review of the open feedback: for one name, one mode, or everything. */
  startReview: (scope: { name?: string; mode?: string } = {}) => post<ReviewRun>("/api/reviews", scope),
  setWeeklyReview: (on: boolean) => post<{ weekly: boolean }>("/api/reviews/weekly", { on }),
  /** Decide a draft. approve: a prompt version written from the built-in text takes that text's hash (base). dismiss: why. filed: the issue's address. */
  proposalAction: (n: number, what: "approve" | "dismiss" | "filed", body: { base?: string; why?: string; url?: string } = {}) => post<Proposal>(`/api/proposals/${n}/${what}`, body),
  /** The server's lessons, active and retired. */
  lessons: () => request<LessonList>("/api/lessons"),
  addLesson: (l: { text: string; scope: string }) => post<Lesson>("/api/lessons", l),
  lessonAction: (n: number, what: "retire" | "restore") => post<Lesson>(`/api/lessons/${n}/${what}`, {}),
  /** Notes about players, every character's or one's. */
  notes: (player?: string) => request<NoteList>(`/api/notes${player ? `?player=${encodeURIComponent(player)}` : ""}`),
  addNote: (x: { player: string; name: string; text: string }) => post<PlayerNote>("/api/notes", x),
  editNote: (n: number, text: string) => post<PlayerNote>(`/api/notes/${n}`, { text }),
  deleteNote: (n: number) => post<{ deleted: boolean }>(`/api/notes/${n}/delete`, {}),
  /** Kept conversations (issue #217): one character's, one name's, or all; one read as lines; forgotten. */
  sessions: (f: { player?: string; name?: string } = {}) => request<{ actions: boolean; sessions: SessionRow[] }>(`/api/sessions?${new URLSearchParams(f as Record<string, string>)}`),
  readSession: (key: string) => request<{ lines: SessionLine[]; created?: string }>(`/api/sessions/read?key=${encodeURIComponent(key)}`),
  forgetSessions: (f: { session?: string; player?: string; name?: string }) => post<{ forgotten: number }>("/api/sessions/forget", f),
  /** The versions of each job's and each name's prompt, and which is live. */
  prompts: () => request<PromptsView>("/api/prompts"),
  /** Keep an edit of a slot (`job:story`, `name:support`) as a new version, not live yet. `base`: the hash of the built-in text it was written from. */
  savePrompt: (slot: string, version: { text: string; base: string; why?: string }) => post<PromptSlotView>(`/api/prompts/${slot.replace(":", "/")}`, version),
  /** Make a version live; null: back to the built-in one. */
  setLivePrompt: (slot: string, version: number | null, password?: string) => post<PromptSlotView>(`/api/prompts/${slot.replace(":", "/")}/live`, { version, ...(password ? { password } : {}) }),
  /** A name's scenarios: what a run costs, and each version's run (issue #144, slice 9). */
  promptScenarios: (slot: string) => request<PromptScenarios>(`/api/prompts/${slot.replace(":", "/")}/scenarios`),
  /** Run the name's scenarios on one version of its prompt. It spends money: the page says how much first. */
  runPromptScenarios: (slot: string, version: number) => post<PromptScenarios>(`/api/prompts/${slot.replace(":", "/")}/scenarios`, { version }),
  news: (all = false) => request<News>(`/api/news${all ? "?all=1" : ""}`),
  addNews: (headline: { text: string; planet: string; days: number }) => post<Headline>("/api/news", headline),
  /** Would this headline be published? The save's own check; nothing is written (#433). */
  checkNews: (headline: { text: string; planet: string; days: number }) => post<{ ok: boolean; saved: false; problems: string[] }>("/api/news/check", headline),
  editNews: (id: string, change: { text?: string; planet?: string; days?: number }) => post<Headline>(`/api/news/${id}`, change),
  removeNews: (id: string) => post<Headline>(`/api/news/${id}/remove`, {}),
  keepSpot: (change: string, title?: string) => post<unknown>(`/api/world/${change}/spot`, title ? { title } : {}),
  publishNews: (id: string) => post<Headline>(`/api/news/${id}/publish`, {}),
  setNewsModel: (on: boolean) => post<{ on: boolean; since: string | null }>("/api/news/model", { on }),
  setNewsNames: (names: boolean) => post<{ names: boolean }>("/api/news/names", { names }),
  setNewsPast: (count: number, days: number) => post<{ past: { count: number; days: number } }>("/api/news/past", { count, days }),
  /** The game's login message: set it, clear it, and the switch that follows a running arc. Each answers how it stands after. */
  setLogin: (text: string) => post<LoginView>("/api/news/login", { text }),
  clearLogin: () => post<LoginView>("/api/news/login", { clear: true }),
  setLoginArc: (on: boolean) => post<LoginView>("/api/news/login/arc", { on }),
  /** The switch "Characters that offer stories" (#500): whether a phase's character offers its story to whoever says its word. */
  offers: () => request<{ on: boolean }>("/api/offers"),
  setOffers: (on: boolean) => post<{ on: boolean }>("/api/offers", { on }),
  /** Which zones are up, and what waits for each. `fresh` asks the game again. */
  zones: (fresh = false) => request<Zones>(`/api/zones${fresh ? "?fresh=1" : ""}`),
  /** The switch "do not use": false makes the service treat the zone as absent. */
  setZoneUse: (zone: string, use: boolean) => post<{ zone: string; use: boolean }>("/api/zones/use", { zone, use }),
  /** The tools, whether the pages may run them, and what this server has: its driver and its features. */
  tools: () => request<{ driver?: string; features?: string[]; actions: boolean; tools: Tool[] }>("/api/tools"),
  /** Run a tool as the operator: the same guards and the same activity log as an agent's call. */
  runTool: (name: string, args: Record<string, unknown>) => post<ToolRun>(`/api/tools/${name}`, { args }),
  /** The server's ruleset: its profile (Official, Personal, Testing or Custom), and every switch with its words. */
  ruleset: () => request<RulesView>("/api/ruleset"),
  /** Change the ruleset, or under Custom some switches. ruleset null: back to the configuration's. A change that loosens it carries the password. */
  saveRuleset: (change: { ruleset?: string | null; switches?: Record<string, string>; password?: string }) => post<RulesView>("/api/ruleset", change),
  /** Each agent's tools under the service's headings, and which a person switched off (#427). Not there on a server from before it. */
  agentTools: () => request<AgentToolsView>("/api/agent-tools"),
  /** Switch tools of one agent off or back on. Switching one back on carries the password. */
  saveAgentTools: (mode: string, change: ToolsChange & { password?: string }) => post<AgentToolsView>(`/api/agent-tools/${mode}`, change),
  /** Every mode of this server: its tools, limits, approval policy, who it may act on, and whether a token is set. */
  modes: () => request<ModeList>("/api/modes"),
  /** Save a person's choice for one mode. policy null: back to the settings file's or the mode's own. testCharacters (QA): the whole list, or null for the settings file's. */
  saveMode: (name: string, change: { policy?: string | null; testCharacters?: string[] | null; paused?: boolean; why?: string; password?: string }) => post<ModeList>(`/api/modes/${name}`, change),
  /** The calls that wait for a person ("waiting"), or the ones already decided ("decided"). */
  approvals: (state: "waiting" | "decided" | "unasked") => request<ApprovalList>(`/api/approvals?state=${state}`),
  /** Say yes: the parked call runs now, with the arguments it was parked with. Returns how it ended. */
  approve: (id: number, password?: string) => post<Approval>(`/api/approvals/${id}/approve`, password ? { password } : {}),
  /** Say no: it never runs. */
  refuse: (id: number, why?: string) => post<Approval>(`/api/approvals/${id}/refuse`, why ? { why } : {}),
  /** Who holds a token: the agents made here, and the tokens of the server's configuration. */
  agents: () => request<AgentList>("/api/agents"),
  /** Make an agent in a mode. The answer holds its token, once. */
  /** Switch an agent on or off. Off: every request of it is refused. */
  switchAgent: (id: string, on: boolean) => post<{ agent: Agent }>(`/api/agents/${id}/${on ? "on" : "off"}`, {}),
  /** A new connection key for an agent: shown once; a key it had before stops working. */
  /** The owner's audit report (#333): asked for with the password every time. */
  audit: (days: number, password?: string) => post<AuditReport>("/api/audit", { days, ...(password ? { password } : {}) }),
  connectAgent: (id: string, password?: string) => post<NewAgent>(`/api/agents/${id}/connect`, password ? { password } : {}),
  /** Take an agent's connection key away. */
  disconnectAgent: (id: string) => post<{ agent: Agent }>(`/api/agents/${id}/disconnect`, {}),
  /** Withdraw the key of an agent made by hand: its next request is refused. */
  withdrawAgent: (id: string) => post<{ agent: Agent }>(`/api/agents/${id}/withdraw`, {}),
  /** The names players can tell in game, what a name can be bound to, and what the service does with the game's tells. */
  names: () => request<NameList>("/api/names"),
  /** Add a name, or change the one with this name. */
  saveName: (name: { name: string; mode: string; access: string; characters: string; on: boolean; greeting: string; limits: Partial<TurnLimits>; level?: number; events?: string[]; starts?: string }) => post<{ names: TellName[] }>("/api/names", name),
  removeName: (name: string) => post<{ names: TellName[] }>(`/api/names/${encodeURIComponent(name)}/remove`, {}),
  /** The runner's turns, newest first. */
  turns: ({ limit, ...filter }: { name?: string; state?: string; player?: string; limit?: number } = {}) => {
    const q = new URLSearchParams(Object.entries(filter).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
    if (limit) q.set("limit", String(limit));
    return request<TurnList>(`/api/turns${q.size ? `?${q.toString()}` : ""}`);
  },
  turn: (n: number) => request<TurnDetail>(`/api/turns/${n}`),
  /** Stop a turn: its token dies at once, and the player is told. */
  stopTurn: (n: number) => post<{ turn: Turn }>(`/api/turns/${n}/stop`, {}),
  /** Support tickets: the open ones, the closed ones, or all; newest first. */
  tickets: (state: "open" | "closed" | "all") => request<TicketList>(`/api/tickets?state=${state}`),
  ticket: (id: number) => request<TicketDetail>(`/api/tickets/${id}`),
  /** A person's note on a ticket. */
  noteTicket: (id: number, text: string) => post<Ticket>(`/api/tickets/${id}/note`, { text }),
  /** Close a ticket with how it ended and a summary. Refused as fixed unless the player was asked and said yes. */
  closeTicket: (id: number, as: ClosedAs, summary: string) => post<Ticket>(`/api/tickets/${id}/close`, { as, summary }),
};

export type ProviderId = "anthropic" | "openai" | "xai" | "compatible" | "ollama";
export type JobId = "chat" | "story" | "arc" | "suggest" | "voice" | "answer" | "news" | "review";
export type Effort = "default" | "low" | "medium" | "high" | "xhigh" | "max";

/** A provider as the Settings page shows it. Its key is never sent to the browser. */
export interface ProviderSetting {
  id: ProviderId;
  label: string;
  help: string;
  needs_key: boolean;
  needs_url: boolean;
  base_url: string | null;
  default_url: string | null;
  has_key: boolean;
  key_hint: string | null;
  /** A key saved on the page, or one the server was started with (the page cannot remove that one). */
  key_source: "settings" | "environment" | null;
  /**
   * Reached with a key at its provider's own, standard endpoint (#481): false for a local provider, and for an OpenAI or
   * xAI key whose endpoint was changed to another address, which may be a model on the person's own machine.
   */
  hosted: boolean;
  efforts: Effort[];
  /** It has a switch for thinking apart from the effort: the chat offers on, off and the model's default. */
  thinking: boolean;
}

export interface JobSetting {
  job: JobId;
  label: string;
  help: string;
  provider: ProviderId;
  model: string;
  effort: Effort;
  source: "settings" | "inherited" | "environment";
  ready: boolean;
  problem: string | null;
  /** Why the model is known to be too small for this job, or null. */
  warning?: string | null;
  /** What this product recommends for the job with a key that is set, or null when none is set. */
  recommended?: { provider: ProviderId; model: string; effort: Effort } | null;
  /** The model has a price in the Studio service's list: a name's cents limit needs one (#288). */
  priced?: boolean;
}

export interface StudioSettings {
  providers: ProviderSetting[];
  jobs: JobSetting[];
  elsewhere: Array<[string, string]>;
  /** What the person who runs the stack should change in its configuration, each a sentence (the runner key, #283). */
  warnings?: string[];
  /** Which of the Studio service's jobs this stack has, when it lacks some (#297): one sentence, or empty. */
  jobs_note?: string;
  /** The model of each agent answered in game (#328): its own, or the answer job's. Absent from an older Studio. */
  agents?: AgentModel[];
}

const send = <T>(method: string, path: string, body?: unknown) => request<T>(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** The Studio service's exam of the model that speaks for characters: eight questions, each reply graded by rule. */
export interface VoiceExam {
  ok: boolean;
  passed: number;
  total: number;
  seconds: number;
  model: string;
  answers: Array<{ question: string; answerable: boolean; about: string; reply: string; passed: boolean; why: string; seconds: number }>;
  /** The model could not be asked: the exam stopped there. */
  problem: string | null;
}

export const studio = {
  settings: () => request<StudioSettings>("/studio/settings"),
  saveProvider: (id: ProviderId, change: { api_key?: string; base_url?: string; clear_key?: boolean; password?: string }) => send<StudioSettings>("PUT", `/studio/settings/providers/${id}`, change),
  models: (id: ProviderId) => request<{ models: string[]; problem: string | null }>(`/studio/settings/providers/${id}/models`),
  saveJob: (job: JobId, choice: { provider: ProviderId; model: string; effort: Effort }) => send<StudioSettings>("PUT", `/studio/settings/jobs/${job}`, choice),
  clearJob: (job: JobId) => send<StudioSettings>("DELETE", `/studio/settings/jobs/${job}`),
  tryJob: (job: JobId) => send<{ ok: boolean; seconds: number; text: string }>("POST", `/studio/settings/jobs/${job}/try`),
  /** An agent's own model (#328): its turns run on it; cleared, they follow the job "Answering a player in game". */
  saveAgentModel: (role: string, choice: { provider: ProviderId; model: string; effort: Effort }) => send<StudioSettings>("PUT", `/studio/settings/agents/${role}`, choice),
  clearAgentModel: (role: string) => send<StudioSettings>("DELETE", `/studio/settings/agents/${role}`),
  tryAgentModel: (role: string) => send<{ ok: boolean; seconds: number; text: string }>("POST", `/studio/settings/agents/${role}/try`),
  examVoice: () => send<VoiceExam>("POST", "/studio/settings/jobs/voice/exam"),
  /** The built-in prompt of each job whose prompt can be edited, and what its newest runs used. */
  prompts: () => request<BuiltInPrompt[]>("/studio/prompts"),
  info: () => request<StudioInfo>("/studio/info"),
  /** What the application's own model calls used in the last days, by day, by job and by model. */
  usage: (days: number) => request<ModelUse>(`/studio/usage?days=${days}`),
  /** The jobs whose newest runs failed, three or more in a row. */
  failing: () => request<FailingJob[]>("/studio/usage/failing"),
  conversations: () => request<Conversation[]>("/studio/conversations"),
  create: (title: string) => post<Conversation>("/studio/conversations", { title }),
  remove: (id: string) => send<{ deleted: boolean }>("DELETE", `/studio/conversations/${id}`),
};
