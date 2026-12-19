/**
 * Running a playable story (packages/core/plan.ts) for a character.
 *
 * A started story is a story record (the same kind an agent opens) plus a run: which quest and
 * which journal task the player is on, and what was put into the game for the step that is open.
 * The game's own events drive it: a task is done, the next one opens, and whatever that step
 * needs is placed. No model is asked anything. The in-game agent only answers when a player
 * speaks to one of a scene's characters.
 *
 *   step      journal task                         when it opens                    done when
 *   message   a comm call, or a task this server   a plain message: its window      the call is over; a plain
 *             completes                            is opened by this server         message: the player pressed
 *                                                                                   OK (bridge 8), or the window
 *                                                                                   was shown (bridge 7 or older)
 *   go        travel to a waypoint                 -                                the player arrives
 *   hunt      defeat N of a creature               the creatures are kept there     the game has counted N
 *   find      something to find at a waypoint      the thing is placed there        the player opens it
 *   scene     travel there, then the scene         cast placed, lines said in order its fighters are defeated,
 *                                                                                   or the last line is said
 *   choice    a task only this server completes    a window asks the question       the player picks an answer
 *   notice    a task only this server completes    the game is asked to notice      the game's interest event
 *                                                  one fact (bridge 10 interest)    says it happened
 *
 * A choice is the last step of its quest (packages/core/plan.ts says why). The answer is an event of
 * the game; the task is completed for the player, the quest completes, and the branch of that
 * answer is written into the journal as a quest of its own. When the branch is done the story goes
 * on with the next quest of the plan, or ends. A window that was closed without an answer is opened
 * again when the player next arrives (the game reports a login on every planet change), when they
 * speak near one of the game master's characters, and by story action=restage.
 *
 * A plain message on a game with bridge 8 is a window with an OK button only (ask kind=ok). OK completes the step.
 * Closing it any other way completes nothing: the message stays the step, and is shown again by the same three. A player
 * who logs out with it open sends nothing, and it is shown again at their next login.
 *
 * A notice step (#556, #558) waits on something the game itself decides: a step of one of the game's own quests done,
 * the player joining a group (with a named character, or anyone), a collection slot crossing a value. The game keeps
 * the interest in its memory only, so it is set again at every login of the player (the game reports one on every
 * planet change too) and by story action=restage; nothing assumes one survived. The step is done only on the game's
 * `interest` event for this run's open step, or at once when the game's own read at the add says the fact holds
 * already (the quest step already complete, the slot already there); never on a guess (interests.ts).
 *
 * Everything here goes through the functions it is given, so it can be run against a made-up game.
 */
import { castAppearance, castIds, castTitles, storyCastProblems, type CastAppearance } from "../../packages/core/cast.js";
import { branchQuest, choiceOf, everyQuest, noticeLine, planOutline, stepOfTask, PLAN_EMOTES, type Plan, type PlanCast, type PlanQuest, type PlanStep } from "../../packages/core/plan.js";
import { STORY_START_DAYS, storyStartCutoff, type Content, type Store, type StoryStart, type StoryStartLimits } from "../../packages/core/store.js";
import type { Giver } from "../../packages/core/gifts.js";
import { CHRONICLE_TASKS_MAX, FIND_TARGET, RELIC_FIND, RELIC_GOTO_ANYWHERE, playerArg, type AgentEvent } from "./bridge.js";
import { Refusal } from "./parse.js";
import { WINDOW_END_WORDS, WINDOW_SECONDS_MAX, windowGone, type EpochOf, type Sessions, type WindowEnd, type WindowMark } from "./windows.js";
import { knowsOf } from "./voice.js";
import { INTEREST_REFRESH_MS, INTEREST_TTL_S, NOTICE_RETRY_MS, noticeKey, noticeRun, noticeSaid, parseNotice, type AddOutcome, type InterestNotice, type Subject } from "./interests.js";
import { placedIn, waitSentence, type ZoneChange, type ZoneWait } from "../../packages/core/zones.js";

/** A comm relic that is a plain window: a message with no speaker's face. */
export const RELIC_MESSAGE_BOX = "relic_comm_message_box";
/** The target of a scene's journal task: no creature has this name, so only this server completes the task. */
export const SCENE_TARGET = "gm_scene";
/**
 * The target of a plain message's journal task: completed by this server when the player presses OK in its window
 * (bridge 8, issue #313), or once it has shown the window (bridge 7 or older). The game's own message window
 * (relic_comm_message_box) was seen not to complete its task when OK was pressed (issue #304).
 */
export const MESSAGE_TARGET = "gm_message";
/**
 * The target of the last journal task of a whole rehearsal's quest (#362): no creature has this name, and this server
 * never completes it. The game pays a chronicle's quest experience itself when its last task completes
 * (pgc_quests.setQuestComplete calls grantPgcNonChroniclesQuestXp: at least quest level 1 and weight 5, never
 * nothing), so a rehearsal's quest is never let complete: when the story's own tasks are done the game opens this one,
 * and the service takes the quest out of the journal instead (abandon pays nothing).
 */
export const REHEARSAL_TARGET = "gm_rehearsal";
/** The task that holds a whole rehearsal's quest open: the player sees it last, and it is taken out with the quest. */
export const REHEARSAL_HELD_TASK = { relic: RELIC_FIND, title: "The rehearsal ends here", text: "A rehearsal pays nothing: this quest is taken out of your journal.", count: 1, target: REHEARSAL_TARGET } as const;
/** The target of a choice's journal task: completed by this server when the player has answered. */
export const CHOICE_TARGET = "gm_choice";
/** The target of a notice step's journal task: completed by this server when the game reports what it was asked to notice. */
export const NOTICE_TARGET = "gm_notice";
/** A window that was closed is opened again at most this often when the player speaks. */
export const CHOICE_ASK_GAP_MS = 60_000;
/**
 * How long a story's window (a choice, a plain message's OK) stays open in the game: the longest the game allows. One
 * that ends without an answer waits as a closed one does: it is opened again when the player next arrives or speaks.
 */
export const STORY_WINDOW_S = WINDOW_SECONDS_MAX;
/** Most creatures a hunt keeps standing at once; the rest come as these are defeated. */
export const HUNT_STANDING_MAX = 8;
/** A scene's cast stays this long without being played out before it leaves. */
export const SCENE_MINUTES = 45;
/** A scene's characters who are still standing leave this long after the scene is over, not in the same second. */
export const SCENE_LINGER_MS = 45_000;
/** The game's limit of actors in one scene call. */
const SCENE_CALL_MAX = 6;

export interface RunState {
  giver?: Giver;
  story: string;
  /** The content it was started from, and the plan as it was then: a later edit does not change a story in play. */
  content: string;
  version: number;
  player: string;
  plan: Plan;
  /**
   * What each cast entry a scene names resolved to when this plan was taken (#498): the creature, the
   * title, the bearing, and who it is. A later edit of the entry does not change a story in play.
   * Keyed by the entry's id. Absent when the plan names none, and on a run started before entries could be named.
   */
  faces?: Record<string, CastAppearance>;
  /** Which quest (from 0) and which of its journal tasks (from 1; 0 before the first opens). */
  quest: number;
  task: number;
  /** The option (from 0) whose branch is the quest in the journal now; unset while the plan's own quest is. */
  branch?: number;
  /** The option the player picked at the choice of the plan's quest, kept until that quest completes. */
  chose?: number;
  /** The game's object id of the current quest. */
  chronicle?: string;
  /**
   * "service": its plain message steps are tasks this server completes after showing their window (MESSAGE_TARGET).
   * Unset in a run started before that: its journal holds the game's own window, which story action=restage completes.
   */
  messages?: "service";
  state: "running" | "done" | "abandoned";
  /** How many windows its steps have opened: each opening has an id of its own (`openingId`). */
  openings?: number;
  /**
   * The arc whose budget its quests' promises and payouts count against. This does not put the player in the arc's ledger: finishing the story does that, as for any story the phase names.
   */
  arc?: string;
  /** The question of the offer whose Yes started it (#500): a start a stop cut short is found by it, never made twice. */
  offer?: string;
  /**
   * A rehearsal of a draft (#334): played for one test or team character, with nothing paid and nothing kept. "story":
   * a real run in the journal, its quests written with no rewards. "step": one step's things placed, with no quest in
   * the journal. It ends at `until`, and when the game has restarted since `boot`. Its log is its own (rehearsalLog).
   */
  rehearsal?: {
    mode: "story" | "step";
    by: string;
    until: string;
    boot?: string;
    /** Its quests end with REHEARSAL_HELD_TASK (#362), so the game never completes one. Unset in a rehearsal started before. */
    held?: boolean;
  };
  /** The open task's step is on a zone that is not up, or that a person switched off: nothing is placed, and it is set up when the zone is up. */
  waiting?: { task: number; zone: string; why: ZoneWait; since: string; told?: boolean };
  /** What is in the game for the task that is open. */
  staged?: {
    task: number;
    boot?: string;
    world?: string;
    prop?: string;
    /**
     * A choice's question, or a plain message's OK window (bridge 8): the id of its current opening (each opening has one
     * of its own: an answer counts only for it), when it was opened, and how it stands; the answers the player saw in it
     * (an answer is taken for the option at its index only while that option is still the same); when the game closes
     * the window, the lease token it was opened under, its process and the player's session (windows.ts), and how a
     * window that ended without an answer ended when the player did not close it (its time, the lease, a login, a clean).
     */
    ask?: { id: string; at: string; state: "open" | "closed" | "answered"; options?: string[]; ends?: string; lease?: string; pid?: string; session?: string; endedBy?: WindowEnd };
    scene?: { id: string; actors: Record<string, string[]>; fighters: string[]; defeated: number; played: boolean; fallen?: string[] };
    /**
     * A notice step's interest (bridge 10): its key; the registration the game CONFIRMED (`run`, the run with its
     * revision as the game carries it back, and `at`, when); an add sent that the game has not confirmed (`trying`: in
     * flight, or its result lost, so possibly live); when an add was last tried and why the last did not take.
     */
    notice?: { key: string; run?: string; at?: string; trying?: { run: string; at: string }; tried?: string; why?: string };
  };
}

export interface StoryRunDeps {
  store: () => Promise<Store>;
  iso: () => string;
  /** Whose name quests carry in the journal when the plan names nobody. */
  agentName: string;
  sleep: (ms: number) => Promise<void>;
  online: (player: string) => Promise<boolean>;
  /** The character's level, for creatures a step leaves at the character's level; undefined when it cannot be read. */
  level: (player: string) => Promise<number | undefined>;
  boot: () => Promise<string | undefined>;
  /**
   * How a step's zone stands: why the step must wait (when it must), the mark of the zone's run (it changes when the
   * zone was started again), and whether the zone was seen up before. Unset: zones are not told apart.
   */
  zone?: (planet: string, fresh?: boolean) => Promise<{ wait?: ZoneWait; mark?: string; wasUp: boolean }>;
  /** Problems with a plan against the game as it is now: names that do not exist, planets that are not running. */
  verify: (plan: Plan) => Promise<string[]>;
  guardStart: (player: string) => void;
  checkStart: (content: Content, plan: Plan, player: string, queued?: StoryStart, signal?: AbortSignal) => Promise<{ reservation: StoryStart; giver: Giver; limits: StoryStartLimits }>;
  parkStart: (queued: StoryStart, reason: unknown) => Promise<boolean>;
  openStory: (player: string, title: string, brief: string) => Promise<string>;
  closeStory: (story: string, result: "done" | "abandoned", text: string) => Promise<void>;
  note: (story: string, kind: string, text: string) => Promise<void>;
  /**
   * chronicle, prop and scene as the service calls them: each answers the tool's text, and what the game's result said
   * (#543): whether it was done, and the objects it reported. An id is never read out of the text, which carries names
   * and titles a plan or a model wrote.
   */
  chronicle: (p: Record<string, unknown>, giver?: Giver, arc?: string) => Promise<Placed>;
  prop: (p: Record<string, unknown>) => Promise<Placed>;
  scene: (p: Record<string, unknown>) => Promise<Placed>;
  /**
   * A story closed before its end releases its authored rewards. Native XP stays reserved until the game confirms
   * the quest's outcome.
   */
  settle?: (oid: string) => Promise<void>;
  /** One action of one actor. False when the actor did not answer. */
  actor: (oid: string, action: string, extra?: { text?: string; target?: string }) => Promise<boolean>;
  /** Throws when the game answered that it could not show it. */
  narrate: (player: string, how: "message" | "box", text: string, title?: string) => Promise<void>;
  destroy: (oids: string[]) => Promise<void>;
  /** Keep something in the world under a key until it is dropped (packages/core/world.ts). */
  worldKeep: (key: string, spec: Record<string, unknown>) => Promise<void>;
  worldDrop: (key: string) => Promise<void>;
  /**
   * Open a window with a list of answers for a player that closes at `endsMs`. The answer comes later, as an "answer"
   * event with this id. Answers when it closes, the lease token it was opened under and its process. Throws when the
   * game did not open it.
   */
  ask?: (player: string, id: string, title: string, text: string, choices: string[], endsMs: number) => Promise<WindowMark>;
  /** Close every window of a question in the game (`ask action=close`). Never throws. Unset: nothing is closed. */
  askClose?: (player: string, id: string) => Promise<unknown>;
  /** The lease token now, of a process or of the galaxy (lease.ts `epoch`): a window opened under another one is closed in the game. Unset: no lease is kept. */
  leaseEpoch?: EpochOf;
  /** Each player's session (windows.ts): a login ends every window of an earlier one, and none of its own. Unset: a login ends every window. */
  sessions?: Sessions;
  /** A window of a story ended without an answer (its time, its lease, a login, a clean): a reward's window it held back may open. */
  windowEnded?: (player: string) => Promise<unknown>;
  /**
   * Open a window with the message and an OK button only (ask kind=ok, bridge 8); its answer comes later, as an "answer"
   * event with this id: "yes" for OK, "closed" otherwise. False, and nothing sent, when the game's bridge has no such
   * window (bridge 7 or older): the message is then shown with narrate and completed at once. Throws when the game
   * cannot show it. Unset: as on an older bridge.
   */
  okWindow?: (player: string, id: string, title: string, text: string, endsMs: number) => Promise<WindowMark | false>;
  /**
   * A character of a scene answers a player by itself: one line from a model, said through the character. Unset: the
   * server has no model to ask, and the in-game agent is woken to answer as before.
   */
  speak?: (ev: AgentEvent, part: { character: string; about: string; knows?: string[]; world: string; place: string; planet?: string; rehearsal?: boolean }) => Promise<void>;
  /**
   * A run was played to its end (never a rehearsal, never an abandoned run): the arcs whose running phase names its
   * story take the character into their ledger (#497, packages/core/arc-stories.ts). Answers a line for the story's
   * record, or nothing. Unset: no arc hears of it.
   */
  finished?: (run: RunState) => Promise<string | undefined>;
  /**
   * Ask the game to notice one fact for a player once (interests.ts `add`): kept, or the game's own read says it holds
   * already. Throws a sentence when it is refused. Unset: no notice step can be played.
   */
  notice?: (player: string, key: string, run: string, step: Extract<PlanStep, { kind: "notice" }>) => Promise<AddOutcome>;
  /** Take an interest back (a step left, a story ended): any key that may be live. Best effort. */
  unnotice?: (player: string, key: string) => Promise<void>;
  /**
   * Whether an interest event matches a registration the game confirmed exactly (interests.ts `accept`): its subject, or
   * undefined (dropped and logged there, nothing consumed). Unset: no event moves a step.
   */
  noticeAccept?: (n: InterestNotice) => Promise<Subject | undefined>;
  /** A confirmed registration done with, after its event was accepted (interests.ts `consume`). */
  noticeConsume?: (player: string, key: string, run: string) => Promise<void>;
}

/** What a verb the runner sends answered (#543): the tool's text, whether the game's result said it was done (undefined: no result came), and the objects that result reported. */
export interface Placed {
  text: string;
  ok?: boolean;
  objects: readonly string[];
  /** The bridge's request id, and its result's detail (#557: a grant's count of what it made). */
  id?: string;
  detail?: string;
}

/**
 * Does a step put creatures that fight into the world (#543): a hunt that spawns them, or a scene whose cast fights or
 * ambushes the player? A story that can reach one is held as a scene is (`staged`).
 */
export const stagesFight = (step: PlanStep): boolean =>
  (step.kind === "hunt" && step.spawn) || (step.kind === "scene" && (step.cast.some((c) => c.fights || c.enters === "ambush") || step.beats.some((b) => "ambush" in b)));

/**
 * Can setting a step up again complete its task by itself (#543): a plain message (its window on an older bridge, or a
 * journal that holds the game's own window), a scene with nobody to defeat, or a notice step (the game's read at the add
 * can say its fact holds already, and the step is done at once)? A restage of it is held as an advance is. The runner's
 * own setting up (an opened task, a login, the clock) is the service's, from the game's verified word, and is not a call.
 */
export const stepCompletes = (step: PlanStep): boolean => (step.kind === "message" && !step.speaker) || (step.kind === "scene" && !step.cast.some((c) => c.fights)) || step.kind === "notice";

/** A scene's id: its characters answer by themselves (sv-), or the in-game agent answers through them (st-). An agent's channel tells them apart by this. */
export const SCENE_ID_VOICED = /^sv-/;

/** The planet a step puts something on (creatures to hunt, a thing to find, a scene); none for a step that places nothing. */
export const stagedPlanet = (step: PlanStep): string | undefined => (step.kind === "find" || step.kind === "scene" || (step.kind === "hunt" && step.spawn) ? step.planet : undefined);

const RUN_OF = (chronicle: string) => `runof:${chronicle}`;

/** A rehearsal's id: it has no story record, so nothing of it reaches a character's history, the news or the Given page. */
export const REHEARSAL_ID = /^rh-[a-z0-9]{6,16}$/;
export const isRehearsal = (story: string): boolean => REHEARSAL_ID.test(story);
const REHEARSAL_LOG = (story: string) => `rhlog:${story}`;
/**
 * The mark of an object a rehearsal put into the game (its quest, a thing to find), by object id, kept after it ends
 * (#357): the game's events about it are read by nothing that keeps history (a character's history, the wakes of the
 * game master). Its value is the rehearsal's id.
 */
export const REHEARSED = (oid: string) => `rehearsed:${oid}`;
/** Lines a rehearsal's own log keeps, newest last. */
export const REHEARSAL_LOG_MAX = 40;
/** The rehearsals that ended, newest last, so that a draft's page shows how its last ones ended, with their logs (#379). */
const REHEARSALS_ENDED = "rh:ended";
/** How many ended rehearsals that list keeps, across every draft. Their runs and logs stay in the store as before. */
export const REHEARSALS_ENDED_MAX = 20;
/** How long a rehearsal lasts before the service ends it, unless a person ends it first. */
export const REHEARSAL_MINUTES = 120;
/** How a rehearsal is steered: the step again where the character stands, the next or the step before, or the end. */
export const REHEARSAL_MOVES = ["again", "next", "back", "end"] as const;
export type RehearsalMove = (typeof REHEARSAL_MOVES)[number];

/** The journal task of a quest's step (from 0): a scene's is its second task, the scene itself. */
export function taskOfStep(quest: PlanQuest, step: number): number | undefined {
  let n = 0;
  for (const [i, s] of quest.steps.entries()) {
    n += s.kind === "scene" ? 2 : 1;
    if (i === step) return n;
  }
  return undefined;
}

const says = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The journal tasks of one quest, as chronicle takes them. A scene is two: the way there, and the scene. */
export function questTasks(quest: PlanQuest): Record<string, unknown>[] {
  const tasks: Record<string, unknown>[] = [];
  for (const step of quest.steps) {
    const head = { title: step.title, text: step.text };
    if (step.kind === "message") {
      tasks.push(step.speaker ? { relic: step.speaker, ...head, message: step.message } : { relic: RELIC_FIND, ...head, count: 1, target: MESSAGE_TARGET });
      continue;
    }
    if (step.kind === "choice") {
      tasks.push({ relic: RELIC_FIND, ...head, count: 1, target: CHOICE_TARGET });
      continue;
    }
    if (step.kind === "notice") {
      tasks.push({ relic: RELIC_FIND, ...head, count: 1, target: NOTICE_TARGET });
      continue;
    }
    const where = { planet: step.planet, x: step.x, z: step.z, place: step.place };
    if (step.kind === "go") tasks.push({ relic: RELIC_GOTO_ANYWHERE, ...head, ...where });
    else if (step.kind === "hunt") tasks.push({ relic: RELIC_FIND, ...head, count: step.count, target: step.creature, ...where });
    else if (step.kind === "find") tasks.push({ find: true, ...head, ...where });
    else {
      tasks.push({ relic: RELIC_GOTO_ANYWHERE, title: `To ${step.place}`.slice(0, 60), text: `Go to ${step.place}.`, ...where });
      tasks.push({ relic: RELIC_FIND, ...head, count: 1, target: SCENE_TARGET, ...where });
    }
  }
  return tasks;
}

/** What the in-game agent is told about a story the service runs: its part is small and exact. */
const REST =
  "Stage nothing, grant nothing, complete nothing, and do not start another quest for this story. If the player is stuck, say so to the owner; story action=restage places the open step again.";

export function runBrief(title: string, player: string, plan: Plan, voiced = false, titles?: ReadonlyMap<string, string>): string {
  const head = [
    `THIS STORY IS RUN BY THE SERVER for ${player}: "${title}". Its quests, creatures, things to find and scenes are placed and completed by rule as the player goes.`,
    voiced
      ? `Its characters answer the player by themselves, in their own voice: you are not told what they hear, and you do not speak through them. ${REST}`
      : `Your part: when the player speaks to one of its characters, answer in that character's voice with actor, in keeping with what follows. ${REST}`,
    "",
  ].join("\n");
  const outline = planOutline(plan, titles);
  const room = 3900 - head.length;
  return head + (outline.length > room ? `${outline.slice(0, room - 40)}\n… (the rest is in the lore)` : outline);
}

/** The brief `story action=read` shows. A server-run story's step list is read again, so a cast entry is named as the lore holds it now (#524). A brief a person rewrote is left as they wrote it. */
export function briefNow(stored: string, live: string | undefined): string {
  if (!live || !stored.startsWith("THIS STORY IS RUN BY THE SERVER")) return stored;
  // The outline begins at its first line. A brief a person rewrote does not keep that opening, and is left as they wrote it.
  const mark = stored.search(/\n(?=Written for |For level |No level named:)/);
  if (mark < 0) return stored;
  const head = stored.slice(0, mark + 1);
  const room = 3900 - head.length;
  return head + (live.length > room ? `${live.slice(0, room - 40)}\n… (the rest is in the lore)` : live);
}

export function createStoryRunner(d: StoryRunDeps) {
  // One game master owns the game connection. Serialize admission through the reservation write so
  // parallel tool calls and login events see each other's reservations, including the agent's budget.
  let admissions: Promise<unknown> = Promise.resolve();
  function admit<T>(work: () => Promise<T>): Promise<T> {
    const next = admissions.then(work);
    admissions = next.catch(() => undefined);
    return next;
  }
  /** One thing at a time for one story: events and scenes would otherwise overtake each other. */
  const chains = new Map<string, Promise<unknown>>();
  const inTurn = <T>(story: string, work: () => Promise<T>): Promise<T> => {
    const next = (chains.get(story) ?? Promise.resolve()).then(work, work);
    chains.set(
      story,
      next.catch(() => undefined),
    );
    return next;
  };
  /** Events for a quest whose run is not saved yet (a first task can complete while the quest is still being written). */
  const early = new Map<string, AgentEvent[]>();
  /** The windows an answer came for after they ended: each is logged once. */
  const warnedLate = new Set<string>();

  /** A line of a run's log: a story's record, or a rehearsal's own log, which nothing that keeps history reads. */
  const note = async (story: string, kind: string, text: string): Promise<void> => {
    if (!isRehearsal(story)) return d.note(story, kind, text);
    try {
      const store = await d.store();
      const lines = await rehearsalLog(story);
      lines.push(`${d.iso().slice(0, 19)}Z ${kind}: ${text}`.slice(0, 500));
      await store.kvSet(REHEARSAL_LOG(story), JSON.stringify(lines.slice(-REHEARSAL_LOG_MAX)));
    } catch (e) {
      console.error(`[swg-gamemaster] cannot log to rehearsal ${story}: ${says(e)}`);
    }
  };
  const rehearsalLog = async (story: string): Promise<string[]> => {
    try {
      const list = JSON.parse((await (await d.store()).kvGet(REHEARSAL_LOG(story))) ?? "[]") as unknown;
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  const endedIds = async (): Promise<string[]> => {
    try {
      const list = JSON.parse((await (await d.store()).kvGet(REHEARSALS_ENDED)) ?? "[]") as unknown;
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string" && isRehearsal(x)) : [];
    } catch {
      return [];
    }
  };
  /** A rehearsal's draft as the lore holds it now: its plan and version, or why it cannot be played. */
  const draftNow = async (run: RunState): Promise<{ plan: Plan; version: number } | string> => {
    const content = await (await d.store()).getContent(run.content);
    if (!content || content.kind !== "story") return `the story ${run.content} of this rehearsal is no longer in the lore: end the rehearsal`;
    if (content.state === "archived") return `${content.id} is archived now: end the rehearsal`;
    try {
      const plan = JSON.parse(content.data) as Plan;
      if (Array.isArray(plan.quests) && plan.quests.length) return { plan, version: content.version };
    } catch {
      // said below
    }
    return `the plan of ${content.id} as it is now cannot be read, so nothing was set up`;
  };
  /** Mark an object a rehearsal put into the game, so that nothing that keeps history reads its events (#357). */
  const markRehearsed = async (oid: string, story: string): Promise<void> => {
    try {
      await (await d.store()).kvSet(REHEARSED(oid), story);
    } catch (e) {
      console.error(`[swg-gamemaster] rehearsal ${story}: object ${oid} was not marked as a rehearsal's: ${says(e)}`);
    }
  };
  /** A rehearsal's quests that could not be taken out of a journal when it ended (the player was away, the game down): taken out at their next login. */
  const LEFTOVER = (player: string) => `rhleft:${player}`;
  const leftovers = async (player: string): Promise<string[]> => {
    try {
      const list = JSON.parse((await (await d.store()).kvGet(LEFTOVER(player))) ?? "[]") as unknown;
      return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };

  /**
   * Take a quest out of a journal (#543): undefined once the game's result said it was done; otherwise why not (refused,
   * no answer, the player away), and the quest is kept to be taken out at the player's next login.
   */
  async function takeOut(player: string, oid: string): Promise<string | undefined> {
    let why: string;
    try {
      const r = await d.chronicle({ player, action: "abandon", chronicle: oid });
      if (r.ok === true) return undefined;
      why = r.ok === false ? `the game refused it (${r.text.split("\n").find((l) => l.startsWith("result:")) ?? "no reason given"})` : "the game did not answer";
    } catch (e) {
      why = says(e);
    }
    await (await d.store()).kvSet(LEFTOVER(player), JSON.stringify([...new Set([...(await leftovers(player)), oid])]));
    return why;
  }

  const load = async (story: string): Promise<RunState | undefined> => {
    const raw = await (await d.store()).storyRunData(story);
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as RunState;
    } catch {
      return undefined;
    }
  };
  const save = async (run: RunState): Promise<void> => {
    await (await d.store()).saveStoryRun(run, JSON.stringify(run));
  };
  const active = async (player?: string): Promise<string[]> => (await d.store()).activeStoryRuns(player);
  const worldKey = (run: RunState, task: number) => `story:${run.story}:${run.quest}:${task}`;
  /** The quest that is in the journal: the plan's own, or the branch of the answer the player gave. */
  const questOf = (run: RunState): PlanQuest | undefined => {
    const own = run.plan.quests[run.quest];
    return own && run.branch !== undefined ? branchQuest(own, run.branch) : own;
  };
  /** A question's id: the same for every window of one choice, so an answer to any of them counts. */
  const askId = (run: RunState, task: number) => `qs-${run.story.slice(-24)}-${run.quest + 1}-${task}`.replace(/[^A-Za-z0-9_-]/g, "x");

  /** Open the window of the choice that is the open task. */
  async function askChoice(run: RunState, task: number, step: Extract<PlanStep, { kind: "choice" }>): Promise<void> {
    if (!d.ask) throw new Refusal("this server cannot ask a player a question");
    const id = openingId(run, task);
    const at = d.iso();
    const options = step.options.map((o) => o.label);
    const session = d.sessions?.of(run.player);
    const mark = await d.ask(run.player, id, step.title, step.question, options, Date.parse(at) + STORY_WINDOW_S * 1000);
    run.staged = { task, boot: await d.boot(), ask: { id, at, state: "open", options, ...(session ? { session } : {}), ...markOf(mark) } };
    await save(run);
  }

  /**
   * The id of a new opening of a step's window: the step's own id and the run's count of openings, so that every opening
   * has its own (a restage, a reopen when the player speaks): an answer or a close of an earlier opening reaches nothing.
   */
  function openingId(run: RunState, task: number): string {
    run.openings = (run.openings ?? 0) + 1;
    const tail = `-${run.openings.toString(36)}`;
    return `${askId(run, task).slice(0, 40 - tail.length)}${tail}`;
  }

  /** What is kept of a window the game opened: its end, its lease token and its process. */
  const markOf = (mark: WindowMark | undefined): WindowMark => ({ ...(mark?.ends ? { ends: mark.ends } : {}), ...(mark?.lease ? { lease: mark.lease } : {}), ...(mark?.pid !== undefined ? { pid: mark.pid } : {}) });

  /** Take out whatever the open task put into the game. `now`: a scene's characters go at once (it is being staged again). */
  async function clear(run: RunState, now = false): Promise<void> {
    const staged = run.staged;
    if (!staged) return;
    run.staged = undefined;
    try {
      // a window of the step still up: closed in the game before anything opens again under the same id
      if (staged.ask?.state === "open") await d.askClose?.(run.player, staged.ask.id);
      if (staged.world) await d.worldDrop(staged.world);
      if (staged.prop) await d.destroy([staged.prop]);
      // any key that may be live in the game: confirmed, or an add whose result never came
      if (staged.notice) await d.unnotice?.(run.player, staged.notice.key);
      // The defeated lie where they fell, for the game to clear in its own time (a body can be searched).
      // Whoever still stands walks off a little later: a scene that vanishes with its last word looks broken.
      const fallen = new Set(staged.scene?.fallen ?? []);
      const standing = staged.scene ? Object.values(staged.scene.actors).flat().filter((oid) => !fallen.has(oid)) : [];
      if (standing.length) {
        void d
          .sleep(now ? 0 : SCENE_LINGER_MS)
          .then(() => d.destroy(standing))
          .catch(() => undefined);
      }
    } catch (e) {
      await note(run.story, "run", `could not clear everything of task ${staged.task}: ${says(e)}`);
    }
  }

  /**
   * What the plan's cast entries resolve to, keeping any resolution the run already holds. A new id is
   * read now; one already resolved stays as it was, so a later edit of the entry does not change a run.
   */
  async function facesFor(plan: Plan, kept?: RunState["faces"]): Promise<RunState["faces"]> {
    const out: NonNullable<RunState["faces"]> = { ...kept };
    const needed = castIds(plan).filter((id) => !out[id]);
    if (!needed.length) return Object.keys(out).length ? out : undefined;
    const store = await d.store();
    const { problems } = await storyCastProblems(plan, (id) => store.getContent(id));
    const fresh = problems.filter((problem) => needed.some((id) => problem.includes(id)));
    if (fresh.length) throw new Refusal(fresh.join("\n"));
    for (const id of needed) {
      const entry = await store.getContent(id);
      if (!entry) throw new Refusal(`${id} is not an approved cast entry of the lore`);
      const face = castAppearance(entry);
      out[id] = { ...face, knows: knowsOf(entry.data) };
    }
    return out;
  }

  /** How one group is staged: its own creature, or the cast entry as it was resolved for this run. */
  function stagedCast(run: RunState, group: PlanCast): { mobile: string; name?: string; mood?: string } {
    if (group.creature) return { mobile: group.creature, name: group.name };
    const face = group.cast ? run.faces?.[group.cast] : undefined;
    if (!face) throw new Refusal(`${group.cast ?? group.id} is not an approved cast entry of the lore`);
    return { mobile: face.mobile, name: group.name ?? face.title, ...(face.mood ? { mood: face.mood } : {}) };
  }

  /** Spawn one cast group next to the player; the game takes six at a time. */
  async function enter(run: RunState, sceneId: string, group: PlanCast, hold: boolean): Promise<string[]> {
    const look = stagedCast(run, group);
    const made: string[] = [];
    for (let left = group.count; left > 0; left -= SCENE_CALL_MAX) {
      const placed = await d.scene({
        player: run.player,
        scene: sceneId,
        mobile: look.mobile,
        name: look.name,
        count: Math.min(left, SCENE_CALL_MAX),
        radius: group.count > 1 ? 8 : 4,
        level: group.level,
        toughness: group.toughness,
        minutes: SCENE_MINUTES,
        hold,
        // a rehearsal has no story record to log to
        ...(run.rehearsal ? {} : { story: run.story }),
      });
      const ids = placed.ok === false ? [] : [...placed.objects];
      if (look.mood) for (const oid of ids) await d.actor(oid, "mood", { text: look.mood });
      made.push(...ids);
    }
    return made;
  }

  /** Play a scene: the cast that is there from the start, each beat in order, then the fight if it has one. */
  async function playScene(story: string, task: number): Promise<void> {
    const mine = async (): Promise<RunState | undefined> => {
      const run = await load(story);
      return run && run.state === "running" && run.task === task && run.staged?.task === task ? run : undefined;
    };
    let run = await mine();
    const at = run ? stepOfTask(questOf(run) as PlanQuest, task) : undefined;
    if (!run || !at || at.step.kind !== "scene" || at.journey) return;
    const step = at.step;
    const sceneId = `${d.speak ? "sv" : "st"}-${story.slice(-4)}-${run.quest + 1}-${task}`.replace(/[^a-z0-9_-]/g, "x");
    const scene: NonNullable<NonNullable<RunState["staged"]>["scene"]> = { id: sceneId, actors: {}, fighters: [], defeated: 0, played: false };
    try {
      for (const group of step.cast.filter((c) => c.enters === "start")) scene.actors[group.id] = await enter(run, sceneId, group, true);
      run.staged = { ...(run.staged ?? { task }), task, boot: (await zoneOf(step.planet))?.mark ?? (await d.boot()), scene };
      await save(run);
      if (!Object.values(scene.actors).flat().length && step.cast.some((c) => c.enters === "start")) throw new Refusal("the game placed none of the scene's characters");
      await d.sleep(3000);
      for (const beat of step.beats) {
        if (!(await mine())) return; // abandoned, restaged or moved on while it played
        if ("wait" in beat) {
          await d.sleep(beat.wait * 1000);
          continue;
        }
        if ("narrate" in beat) await d.narrate(run.player, "message", beat.narrate);
        else if ("ambush" in beat) {
          const group = step.cast.find((c) => c.id === beat.ambush);
          if (group) {
            scene.actors[group.id] = await enter(run, sceneId, group, false);
            for (const oid of scene.actors[group.id] ?? []) await d.actor(oid, "attack", { target: run.player });
          }
        } else {
          const speaker = scene.actors[beat.actor]?.[0];
          if (speaker) await ("say" in beat ? d.actor(speaker, "say", { text: beat.say, target: run.player }) : d.actor(speaker, "emote", { text: PLAN_EMOTES[beat.emote] }));
        }
        // a line needs a moment to be read before the next one
        if (!("ambush" in beat)) await d.sleep("say" in beat ? Math.min(6000, 1500 + beat.say.length * 40) : 1500);
      }
      run = await mine();
      if (!run) return;
      // The talking is over: whoever was to ambush and has not, does; everyone who fights, attacks.
      for (const group of step.cast.filter((c) => c.enters === "ambush" && !scene.actors[c.id])) scene.actors[group.id] = await enter(run, sceneId, group, false);
      for (const group of step.cast.filter((c) => c.fights)) {
        for (const oid of scene.actors[group.id] ?? []) {
          await d.actor(oid, "attack", { target: run.player });
          scene.fighters.push(oid);
        }
      }
      scene.played = true;
      run = await mine();
      if (!run) return;
      run.staged = { ...(run.staged ?? { task }), task, scene };
      await save(run);
      await note(story, "run", `scene "${step.title}" played${scene.fighters.length ? `; ${scene.fighters.length} to defeat` : ""}`);
      if (!scene.fighters.length) await advance(run, task);
    } catch (e) {
      await note(story, "run", `scene "${step.title}" could not be played: ${says(e)}. story action=restage story=${story} tries again.`);
    }
  }

  /** Complete a task that only this server can complete. */
  async function advance(run: RunState, task: number): Promise<void> {
    if (!run.chronicle) return;
    try {
      await d.chronicle({ player: run.player, action: "advance", chronicle: run.chronicle, task });
    } catch (e) {
      await note(run.story, "run", `task ${task} could not be completed for the player: ${says(e)}. story action=restage story=${run.story} tries again.`);
    }
  }

  const zoneOf = async (planet: string, fresh = false) => {
    try {
      return await d.zone?.(planet, fresh);
    } catch {
      return undefined; // not known this moment: the step is tried as before
    }
  };

  /**
   * The step's zone is not up, or a person switched it off: nothing is tried and nothing fails. The run waits, the
   * story's log says so once, and the player is told once, by a message. A message and not the journal: a quest's
   * text is written with the quest and cannot be changed after. And only when the place was there before (the zone
   * was up and went away, or was switched off): a planet that has merely not started yet starts when the player
   * travels there, and saying it cannot be reached would keep them from the one thing that starts it.
   */
  async function park(run: RunState, task: number, step: PlanStep, planet: string, zone: { wait?: ZoneWait; wasUp: boolean }, before: RunState["waiting"]): Promise<void> {
    const why = zone.wait ?? "down";
    const first = !before || before.zone !== planet || before.why !== why;
    let told = !first && before?.told === true;
    if (!told && (why === "off" || zone.wasUp)) {
      try {
        await d.narrate(run.player, "message", `${"place" in step ? step.place : planet} on ${planet} cannot be reached at the moment. "${step.title}" stays in your journal, and what waits for you there is set out when the planet is back.`);
        told = true;
      } catch {
        // not online now: told when the step is next looked at
      }
    }
    run.waiting = { task, zone: planet, why, since: first ? d.iso() : (before?.since ?? d.iso()), told };
    await save(run);
    if (first) await note(run.story, "run", `step "${step.title}" waits: ${waitSentence(planet, why)}. It is set up when ${planet} is up.`);
  }

  /**
   * A plain message step. On a game with bridge 8: a window with an OK button only, and the task is completed when the
   * player presses OK (the "answer" event). On an older one: its window, then the task completed for the player at once.
   * In a run whose journal holds the game's own window (started before #304), nothing is shown when the task opens (the
   * game shows its window), and a restage completes the task, since the game opens its window only once.
   */
  async function message(run: RunState, task: number, step: Extract<PlanStep, { kind: "message" }>, restage: boolean): Promise<void> {
    if (run.messages !== "service") {
      if (restage) await advance(run, task);
      return;
    }
    const id = openingId(run, task);
    const at = d.iso();
    const session = d.sessions?.of(run.player);
    let ok: WindowMark | false = false;
    try {
      ok = (await d.okWindow?.(run.player, id, step.title, step.message, Date.parse(at) + STORY_WINDOW_S * 1000)) ?? false;
      if (!ok) await d.narrate(run.player, "box", step.message, step.title);
    } catch (e) {
      await note(run.story, "run", `the message "${step.title}" could not be shown: ${says(e)}. It is shown when the player next logs in, and by story action=restage story=${run.story}.`);
      return;
    }
    if (ok) {
      // completed when the player presses OK
      run.staged = { task, boot: await d.boot(), ask: { id, at, state: "open", ...(session ? { session } : {}), ...markOf(ok) } };
      await save(run);
      return;
    }
    await advance(run, task);
  }

  /** A revision new at every add of an interest, carried in its run: an event of an earlier add never matches the new one. */
  let revs = 0;
  const revision = (): string => `${Date.parse(d.iso()).toString(36)}${(++revs).toString(36)}`;

  /**
   * A notice step: ask the game to notice its fact for the player (bridge 10 interest), with a run of a fresh revision.
   * Done at once when the game's own read says it holds already; otherwise the step waits for the game's interest event
   * of the confirmed registration. The registration confirmed before stays the step's until a new one is confirmed: an
   * add refused or unanswered leaves the game keeping what it kept. Refused, unanswered or the player away: the story's
   * log says so, and it is tried again at the player's next login, by the clock (`retryNotices`) and by restage.
   */
  async function watch(run: RunState, task: number, step: Extract<PlanStep, { kind: "notice" }>): Promise<void> {
    const key = noticeKey(run.story, run.quest, run.branch, task);
    const before = run.staged?.task === task && run.staged.notice?.key === key ? run.staged.notice : undefined;
    const kept = before?.run && before.at ? { run: before.run, at: before.at } : {};
    const tag = noticeRun(run.story, run.quest, run.branch, task, revision());
    const tried = d.iso();
    if (!d.notice) {
      run.staged = { task, notice: { key, ...kept, tried, why: "this server does not ask the game to notice anything" } };
      await save(run);
      await note(run.story, "run", `"${step.title}" cannot be watched: this server does not ask the game to notice anything. story action=restage story=${run.story} tries again.`);
      return;
    }
    if (!(await d.online(run.player))) {
      // set at the player's next login
      run.staged = { task, notice: { key, ...kept, ...(before?.trying ? { trying: before.trying } : {}), tried, why: `${run.player} was away` } };
      await save(run);
      return;
    }
    run.staged = { task, notice: { key, ...kept, trying: { run: tag, at: tried }, tried } };
    await save(run);
    let out: AddOutcome;
    try {
      out = await d.notice(run.player, key, tag, step);
    } catch (e) {
      // refused: the game keeps what it kept before under this key
      run.staged = { task, notice: { key, ...kept, ...(before?.trying ? { trying: before.trying } : {}), tried, why: says(e) } };
      await save(run);
      await note(run.story, "run", `"${step.title}" could not be watched: ${says(e)}. It is tried again by the clock, at ${run.player}'s next login and by story action=restage story=${run.story}.`);
      return;
    }
    if (out.state === "lost") {
      // possibly live in the game, never confirmed: an event of it is not accepted; it is cleared with the story and tried again
      run.staged = { task, notice: { key, ...kept, trying: { run: tag, at: tried }, tried, why: out.why } };
      await save(run);
      await note(run.story, "run", `"${step.title}": ${out.why}; it is not counted as watched, and it is tried again by the clock and at ${run.player}'s next login.`);
      return;
    }
    if (out.state === "holds") {
      run.staged = { task };
      await save(run);
      await note(run.story, "run", `"${step.title}": ${out.why}, so the step is done`);
      await advance(run, task);
      return;
    }
    run.staged = { task, notice: { key, run: tag, at: d.iso(), tried } };
    await save(run);
    await note(run.story, "run", `"${step.title}": the game watches for it (${noticeLine(step)})`);
  }

  /**
   * Every notice step the game is not confirmed to watch (refused, unanswered, the player was away or the lease was not
   * held), of a player online now, whose last add is at least `gapMs` old: added again. The clock calls it every minute
   * (gap NOTICE_RETRY_MS), and the lease when a game server holds it again (a short gap). Never throws.
   */
  async function retryNotices(gapMs: number): Promise<void> {
    try {
      const now = Date.parse(d.iso());
      for (const id of await active()) {
        const peek = await load(id);
        if (!peek || peek.state !== "running") continue;
        const notice = peek.staged?.task === peek.task ? peek.staged.notice : undefined;
        if (notice?.run || (notice?.tried && now - Date.parse(notice.tried) < gapMs)) continue;
        const at = stepOfTask(questOf(peek) as PlanQuest, peek.task);
        if (at?.step.kind !== "notice" || at.journey) continue;
        await inTurn(id, async () => {
          const run = await load(id);
          const again = run?.state === "running" ? stepOfTask(questOf(run) as PlanQuest, run.task) : undefined;
          const kept = run?.staged?.task === run?.task ? run?.staged?.notice : undefined;
          if (!run || again?.step.kind !== "notice" || again.journey || kept?.run || !(await d.online(run.player))) return;
          await watch(run, run.task, again.step);
        });
      }
    } catch (e) {
      console.error(`[swg-gamemaster] the notice steps were not looked at: ${says(e)}`);
    }
  }

  /** A task has opened: put into the game what its step needs. `restage`: a person or an agent asked for it again. */
  async function open(run: RunState, task: number, restage = false): Promise<void> {
    const quest = questOf(run);
    const at = quest ? stepOfTask(quest, task) : undefined;
    const before = run.waiting?.task === task ? run.waiting : undefined;
    run.task = task;
    run.staged = undefined;
    run.waiting = undefined;
    await save(run);
    if (!at || at.journey) return;
    const step: PlanStep = at.step;
    if (step.kind === "message") {
      if (!step.speaker) await message(run, task, step, restage);
      return;
    }
    const planet = stagedPlanet(step);
    const zone = planet ? await zoneOf(planet, true) : undefined;
    if (planet && zone?.wait) {
      await park(run, task, step, planet, zone, before);
      return;
    }
    try {
      if (step.kind === "hunt" && step.spawn) {
        const key = worldKey(run, task);
        const level = step.level ?? (await d.level(run.player));
        await d.worldKeep(key, { kind: "npc", mobile: step.creature, name: step.name, count: Math.min(step.count, HUNT_STANDING_MAX), radius: 14, wander: true, attackable: true, respawn: 30, level, planet: step.planet, x: step.x, z: step.z });
        run.staged = { task, world: key };
        await save(run);
      } else if (step.kind === "find") {
        const placed = await d.prop({ player: run.player, name: step.thing.name, text: step.thing.text, template: step.thing.template, planet: step.planet, x: step.x, z: step.z, ...(run.chronicle ? { chronicle: run.chronicle, task } : {}), minutes: 720, ...(run.rehearsal ? {} : { story: run.story }) });
        run.staged = { task, boot: zone?.mark ?? (await d.boot()), ...(placed.ok !== false && placed.objects[0] ? { prop: placed.objects[0] } : {}) };
        await save(run);
        if (run.rehearsal && run.staged.prop) await markRehearsed(run.staged.prop, run.story);
      } else if (step.kind === "scene") {
        run.staged = { task };
        await save(run);
        // long: it must not hold up the events that follow
        void playScene(run.story, task);
      } else if (step.kind === "choice") {
        await askChoice(run, task, step);
      } else if (step.kind === "notice") {
        await watch(run, task, step);
      }
    } catch (e) {
      await note(run.story, "run", `step "${step.title}" could not be set up: ${says(e)}. story action=restage story=${run.story} tries again.`);
    }
  }

  /** Write the quest into the player's journal and open its first task. */
  async function startQuest(run: RunState): Promise<void> {
    const quest = questOf(run);
    if (!quest) return;
    // A rehearsal's quest is written with no rewards and for no story record: nothing is promised, paid or kept.
    if (run.rehearsal && (quest.rewards.length || quest.choose)) await note(run.story, "run", `"${quest.title}" not paid: rehearsal (${quest.rewards.length} reward(s)${quest.choose ? " and the reward to choose" : ""} left out)`);
    const sent = {
      player: run.player,
      action: "create",
      ...(run.rehearsal ? {} : { story: run.story }),
      title: quest.title,
      text: quest.text,
      by: run.plan.by ?? d.agentName,
      tasks: run.rehearsal?.held ? [...questTasks(quest), REHEARSAL_HELD_TASK] : questTasks(quest),
      rewards: run.rehearsal ? [] : quest.rewards,
      // a reward with a choice: the chronicle asks for the pick in a list window when the quest completes (#402)
      ...(run.rehearsal || !quest.choose ? {} : { choose: quest.choose }),
    };
    // A story's quests promise and pay against the arc that started the run.
    const written = await d.chronicle(sent, run.giver, run.rehearsal ? undefined : run.arc);
    const oid = written.ok === false ? undefined : written.objects[0];
    if (!oid) throw new Refusal(`the quest "${quest.title}" was sent but the game gave no id for it: ${written.text.split("\n")[0] ?? ""}`);
    run.chronicle = oid;
    run.messages = "service";
    run.task = 0;
    run.staged = undefined;
    await save(run);
    const store = await d.store();
    await store.kvSet(RUN_OF(oid), run.story);
    if (!run.rehearsal) await store.useStoryReservation(run.story, await store.giftSum({ ref: `chronicle:${oid}` }));
    if (run.rehearsal) {
      await markRehearsed(oid, run.story);
      // a rehearsal's quest never completes: the game's own experience the service counts for a quest written is not
      // promised for it (#543)
      await (await d.store()).dropPromises(`chronicle:${oid}`, d.iso()).catch(() => undefined);
    }
    await open(run, 1);
    // what the game reported while the quest was being written
    const waiting = early.get(oid) ?? [];
    early.delete(oid);
    for (const ev of waiting) await questEvent(run.story, ev);
  }

  async function finish(run: RunState, how: "done" | "abandoned", text: string): Promise<void> {
    await clear(run, run.rehearsal !== undefined);
    run.state = how;
    await save(run);
    if (run.rehearsal) {
      // Ended before its last quest completed: the quest in the journal is abandoned. Its record has no story to close.
      if (how === "abandoned" && run.chronicle) {
        const why = await takeOut(run.player, run.chronicle);
        if (why) await note(run.story, "run", `its quest could not be taken out of the journal now: ${why}. It is taken out when ${run.player} next logs in`);
      }
      await note(run.story, "closed", text);
      try {
        const ended = (await endedIds()).filter((id) => id !== run.story);
        await (await d.store()).kvSet(REHEARSALS_ENDED, JSON.stringify([...ended, run.story].slice(-REHEARSALS_ENDED_MAX)));
      } catch (e) {
        console.error(`[swg-gamemaster] rehearsal ${run.story} ended and is not listed among the ended ones: ${says(e)}`);
      }
      return;
    }
    // the arcs hear of it first: the story's record is closed after, so their line is in it (#497)
    if (how === "done" && d.finished) {
      try {
        const line = await d.finished(run);
        if (line) await note(run.story, "arc", line);
      } catch (e) {
        await note(run.story, "run", `the arcs whose phase names this story could not be told it was finished: ${says(e)}`);
      }
    }
    try {
      await d.closeStory(run.story, how, text);
    } catch (e) {
      await note(run.story, "run", `the story could not be closed: ${says(e)}`);
    }
  }

  /**
   * Look at the open step of a run again: set it up when what it needs is gone (the game or its zone was started
   * again, a day away) or was never placed because its zone was not up; let it wait when its zone is not up now.
   * `player`: only this player's runs, at their login. `zones`: only steps on these zones, when they came or went.
   */
  async function again(id: string, only: { player?: string; zones?: ReadonlySet<string> }): Promise<void> {
    await inTurn(id, async () => {
      const run = await load(id);
      if (!run || run.state !== "running" || !run.chronicle || !run.task) return;
      if (only.player !== undefined && run.player !== only.player) return;
      const at = stepOfTask(questOf(run) as PlanQuest, run.task);
      if (!at || at.journey) return;
      const planet = stagedPlanet(at.step);
      if (only.zones && (!planet || !only.zones.has(planet))) return;
      const waiting = run.waiting?.task === run.task ? run.waiting : undefined;
      const zone = planet ? await zoneOf(planet, true) : undefined;
      if (planet && zone?.wait) {
        await park(run, run.task, at.step, planet, zone, waiting);
        return;
      }
      const mark = zone?.mark ?? (await d.boot());
      const staged = run.staged;
      const gone = !staged || (staged.boot !== undefined && !(mark !== undefined && placedIn(staged.boot, mark)));
      // A scene is played next to the player: it is staged again when they come back, never because a zone did.
      const scene = at.step.kind === "scene" && only.player !== undefined && (gone || !staged?.scene || (staged.scene.played && !staged.scene.fighters.length));
      // A choice's window is opened again for the player who is back: it is gone with the game's restart, was closed, or was never opened. One that may still be open is left alone.
      const unasked = at.step.kind === "choice" && only.player !== undefined && (gone || !staged?.ask || staged.ask.state === "closed");
      // A plain message this server shows: still the open task, so its window was not shown (the player was away), or,
      // with an OK window, not yet answered with OK (closed, or open when they logged out: the game sends nothing then).
      // One still open is of this session (the login ended every window of an earlier one first): the same login can have
      // just opened it (a story started at login), and it is left alone.
      const fresh = staged?.ask?.state === "open";
      const unshown = at.step.kind === "message" && !at.step.speaker && run.messages === "service" && only.player !== undefined && !fresh;
      // The game keeps an interest in memory only: dropped at logout and with a planet's restart, so it is set again at
      // every login of the player (the game reports one on every planet change too). Nothing assumes one survived.
      const watched = at.step.kind === "notice" && only.player !== undefined;
      const needs = waiting !== undefined || unasked || unshown || watched || (at.step.kind === "find" && (gone || !staged?.prop)) || scene;
      if (!needs) return;
      // what a step places is placed for a player who is there to see it
      if (only.player === undefined && !(await d.online(run.player))) return;
      await clear(run, true);
      await open(run, run.task);
      if (!run.waiting && !watched) await note(run.story, "run", `"${at.step.title}" was set up again ${only.player !== undefined ? "for the returning player" : `now that ${planet ?? "its planet"} is up`}`);
    });
  }

  /**
   * The window of a run's step ended without an answer and without the player closing it (its time, the lease it was
   * opened under, a login or planet change, a handback clean): it is closed in the game too, and waits as a closed one
   * does, opened again when the player next arrives or speaks, and by story action=restage. `opening`: the opening that
   * was seen to end; `still`: looked at again inside the story's turn, on the run as it is then, so a restage or a reopen
   * in between (another opening) is never closed by it. Never throws.
   */
  async function endWindow(id: string, opening: string, how: WindowEnd, still: (ask: NonNullable<NonNullable<RunState["staged"]>["ask"]>, run: RunState) => boolean): Promise<boolean> {
    let player: string | undefined;
    try {
      await inTurn(id, async () => {
        const run = await load(id);
        const ask = run?.staged?.ask;
        if (!run || run.state !== "running" || !ask || ask.id !== opening || ask.state !== "open" || !still(ask, run)) return;
        // no close after a handback clean (it closed the window and took the observer that would answer a close away), nor
        // for a close the game already confirmed (#596)
        if (how !== "clean" && how !== "unknown") await d.askClose?.(run.player, ask.id);
        ask.state = "closed";
        ask.endedBy = how;
        await save(run);
        const at = stepOfTask(questOf(run) as PlanQuest, run.task);
        await note(run.story, "run", `"${at?.step.title ?? "the step"}": its window ended without an answer (${WINDOW_END_WORDS[how]}). It is opened again when ${run.player} next arrives or speaks, and by story action=restage`);
        player = run.player;
      });
    } catch (e) {
      console.error(`[swg-gamemaster] the end of a story's window was not recorded: ${says(e)}`);
    }
    if (player !== undefined) await Promise.resolve(d.windowEnded?.(player)).catch(() => undefined);
    return player !== undefined;
  }

  /**
   * Every open window of this player's runs that the game closed: at a login (a planet change too), each of an earlier
   * session than the player's now (`Sessions`: none that this login's own handling opened); at a handback clean, each
   * opened before `at`. Never throws.
   */
  async function windowsGone(player: string, at: string, how: "login" | "clean"): Promise<number> {
    let n = 0;
    const who = player.toLowerCase();
    const before = Date.parse(at);
    const gone = (ask: { at: string; session?: string }): boolean => (how === "login" ? (d.sessions ? d.sessions.earlier(who, ask.session) : true) : Date.parse(ask.at) < before);
    for (const id of await active(who).catch(() => [] as string[])) {
      const ask = (await load(id).catch(() => undefined))?.staged?.ask;
      if (ask?.state !== "open" || !gone(ask)) continue;
      if (await endWindow(id, ask.id, how, gone)) n += 1;
    }
    return n;
  }

  /** The game confirmed a close of this opening that this service did not send (#596): its window ends as closed by someone unknown. Never throws. */
  async function closedInGame(opening: string): Promise<boolean> {
    try {
      for (const id of await active()) {
        const ask = (await load(id))?.staged?.ask;
        if (ask?.state === "open" && ask.id === opening) return endWindow(id, opening, "unknown", (now) => now.id === opening);
      }
    } catch (e) {
      console.error(`[swg-gamemaster] a close of the story window ${opening} in the game was not recorded: ${says(e)}`);
    }
    return false;
  }

  /** The windows the game closed by itself (their time, the lease they were opened under): each ends as windowsGone says. Never throws. */
  async function windowsLook(): Promise<number> {
    let n = 0;
    try {
      for (const id of await active()) {
        const ask = (await load(id))?.staged?.ask;
        if (ask?.state !== "open") continue;
        const gone = windowGone(ask, Date.parse(d.iso()), d.leaseEpoch);
        if (gone && (await endWindow(id, ask.id, gone, (now) => windowGone(now, Date.parse(d.iso()), d.leaseEpoch) === gone))) n += 1;
      }
    } catch (e) {
      console.error(`[swg-gamemaster] the windows of the stories were not looked at: ${says(e)}`);
    }
    return n;
  }

  /** One event of the game about a quest of a run. Called in the story's turn. */
  async function questEvent(story: string, ev: AgentEvent): Promise<void> {
    const run = await load(story);
    if (!run || run.state !== "running" || ev.oid !== run.chronicle) return;
    const quest = questOf(run);
    if (!quest) return;
    if (ev.kind === "abandoned" || ev.kind === "destroyed") {
      // the journal no longer holds it: a rehearsal has nothing to take out
      if (run.rehearsal) run.chronicle = undefined;
      await finish(run, "abandoned", `the player abandoned "${quest.title}"`);
      return;
    }
    if (ev.kind === "task") {
      let done = 0;
      try {
        done = Number((JSON.parse(ev.raw) as { task?: unknown }).task ?? 0);
      } catch {
        // without its number the task cannot be told from another
      }
      if (!Number.isInteger(done) || done < 1 || done < run.task) return; // told twice
      await clear(run);
      if (done < questTasks(quest).length) await open(run, done + 1);
      else if (run.rehearsal?.held) await setAside(run);
      else await save(run);
      return;
    }
    if (ev.kind !== "complete") return;
    await questDone(run);
  }

  /**
   * The story's own tasks of a whole rehearsal's quest are done, and the game has opened the task that holds it
   * (#362): the quest is taken out of the journal, so the game never completes it and pays no quest experience, and
   * the rehearsal goes on as if it had completed.
   */
  async function setAside(run: RunState): Promise<void> {
    const oid = run.chronicle;
    const title = questOf(run)?.title ?? "?";
    if (!oid) return;
    run.chronicle = undefined;
    await save(run);
    const why = await takeOut(run.player, oid);
    if (!why) await note(run.story, "run", `"${title}" played to its end and taken out of the journal: the game completes no quest of a rehearsal, so it pays no quest experience`);
    else await note(run.story, "run", `"${title}" played to its end, but its quest could not be taken out of the journal now: ${why}. It is taken out when ${run.player} next logs in`);
    await questDone(run);
  }

  /** A quest of a run is done: the branch of the answer, the next quest, or the end. */
  async function questDone(run: RunState): Promise<void> {
    await clear(run);
    // A quest that ended with a choice: the branch of the answer is the next quest in the journal.
    const own = run.plan.quests[run.quest] as PlanQuest;
    const picked = choiceOf(own)?.options[run.branch ?? run.chose ?? -1];
    if (run.branch === undefined && picked?.steps.length) {
      run.branch = run.chose;
      run.chose = undefined;
      run.chronicle = undefined;
      await save(run);
      try {
        await startQuest(run);
      } catch (e) {
        await note(run.story, "run", `the branch "${picked.label}" could not be started: ${says(e)}. story action=restage story=${run.story} tries again.`);
      }
      return;
    }
    run.branch = undefined;
    run.chose = undefined;
    if (picked?.ends) {
      await finish(run, "done", `played to the end the player chose ("${picked.label}"): ${run.plan.quests.slice(0, run.quest + 1).map((q) => `"${q.title}"`).join(", ")}`);
      return;
    }
    if (run.quest + 1 < run.plan.quests.length) {
      run.quest += 1;
      run.chronicle = undefined;
      await save(run);
      try {
        await startQuest(run);
      } catch (e) {
        await note(run.story, "run", `the next quest could not be started: ${says(e)}. story action=restage story=${run.story} tries again.`);
      }
      return;
    }
    await finish(run, "done", `played to the end: ${run.plan.quests.map((q) => `"${q.title}"`).join(", ")}`);
  }

  /** Start an approved story for a character who is online. */
  async function begin(content: Content, plan: Plan, player: string, extra: Pick<RunState, "arc" | "offer" | "giver">, expires?: string): Promise<string> {
    const store = await d.store();
    const faces = await facesFor(plan);
    const titles = await castTitles(plan, (id) => store.getContent(id));
    const start = { player, plan: content.id, version: content.version, arc: extra.arc, offer: extra.offer, expires };
    const missing = "the matching story reservation is missing or no longer available";
    if (!(await store.hasStoryStart(start, d.iso()))) throw new Refusal(missing);
    const story = await d.openStory(player, content.title.slice(0, 60), runBrief(content.title, player, plan, d.speak !== undefined, titles));
    const run: RunState = { story, content: content.id, version: content.version, player, plan, ...(faces ? { faces } : {}), quest: 0, task: 0, state: "running", ...extra };
    if (!(await store.admitStoryRun(run, JSON.stringify(run), start, d.iso()))) {
      await d.closeStory(story, "abandoned", missing);
      throw new Refusal(missing);
    }
    await note(story, "run", `started from ${content.id} (version ${content.version}) for ${player}: ${plan.quests.length} quest(s)`);
    try {
      await inTurn(story, () => startQuest(run));
    } catch (e) {
      await inTurn(story, () => finish(run, "abandoned", `it could not be started: ${says(e)}`));
      throw e;
    }
    return story;
  }

  async function start(contentId: string, wanted: string | undefined, queued?: StoryStart, signal?: AbortSignal): Promise<string> {
    const store = await d.store();
    const content = await store.getContent(contentId);
    if (!content || content.kind !== "story") throw new Refusal(`no story ${contentId} in the lore (lore kind=story)`);
    if (content.state !== "approved" && content.state !== "active") throw new Refusal(`${contentId} is ${content.state}: a person approves a story on the Server lore page before it can be started`);
    const plan = JSON.parse(content.data) as Plan;
    const player = playerArg(wanted ?? plan.for, "player (the character to start the story for)");
    if (!queued) d.guardStart(player);
    if (queued && queued.version !== content.version) throw new Refusal(`"${content.title}" was edited after it was queued. Request the new version again.`);
    const running = (await store.activeStoryRuns(player, contentId)).find((id) => !id.startsWith("rh-"));
    if (running) throw new Refusal(`${player} is already playing "${content.title}" (story ${running})`);
    if (!queued && (await store.queuedStoryStarts(player, storyStartCutoff(d.iso()))).some((s) => s.plan === contentId)) {
      return `"${content.title}" is already queued for ${player}.`;
    }
    const { reservation, giver, limits } = await d.checkStart(content, plan, player, queued, signal);
    const problems = await d.verify(plan);
    if (problems.length) throw new Refusal(`"${content.title}" cannot be started as the game is now:\n${problems.map((p, i) => `${i + 1}. ${p}`).join("\n")}`);
    const online = queued !== undefined || await d.online(player);
    const reserved = queued
      ? await store.resizeStoryStart(queued, reservation, limits)
      : await store.reserveStoryStart(reservation, limits);
    if (!reserved) {
      // The read before admission may have raced another writer. Re-read to give the same
      // approval reasons as the initial check, including when a queued start is parked again.
      await d.checkStart(content, plan, player, queued, signal);
      throw new Refusal(`"${content.title}" could not reserve its payout for ${player}. Check the story's reservations and budgets.`);
    }
    if (!online) return `${player} is not online: "${content.title}" starts when they next log in within ${STORY_START_DAYS} days.`;
    try {
      const story = await begin(content, plan, player, { giver, arc: reservation.arc });
      return `"${content.title}" started for ${player} as story ${story}: the first quest is in their journal. The server runs it from here; story action=read story=${story} shows how far they are.`;
    } catch (e) {
      await store.dropStoryStart(player, contentId);
      throw e;
    }
  }

  return {
    /** story action=start: start an approved story for a character; at their next login when they are offline. */
    start(contentId: string, player: string | undefined, signal?: AbortSignal): Promise<string> {
      return admit(() => start(contentId, player, undefined, signal));
    },

    /** Cancel a queued start and release its payout in the same admission queue as login. */
    cancel(plan: string, player: string): Promise<string> {
      return admit(async () => (await (await d.store()).dropStoryStart(player, plan))
        ? `Cancelled ${plan} for ${player}.`
        : `No queued start for ${plan} and ${player}.`);
    },

    /**
     * The start of a story a character offered, on the player's Yes (#500): online only, never queued for a later login
     * (the phase may be over by then, or offers switched off), with the arc its quests count against, the offer's
     * question that identifies its reservation. Throws when it cannot start now.
     */
    async startNow(contentId: string, player: string, { arc, offer, version, expires }: { arc: string; offer: string; version: number; expires: string }): Promise<string> {
      return admit(async () => {
        if (!(await d.online(player))) throw new Refusal(`${player} is not in the game`);
        const store = await d.store();
        const content = await store.getContent(contentId);
        if (!content || content.kind !== "story" || !["approved", "active"].includes(content.state)) throw new Refusal(`no approved story ${contentId} in the lore`);
        if (content.version !== version) throw new Refusal("the offered story changed while it was checked");
        const running = (await store.activeStoryRuns(player, contentId)).some((id) => !id.startsWith("rh-"));
        if (running) throw new Refusal(player + " is already playing this story");
        const plan = JSON.parse(content.data) as Plan;
        const problems = await d.verify(plan);
        if (problems.length) throw new Refusal(`"${content.title}" cannot be started as the game is now:\n${problems.join("\n")}`);
        if ((await store.queuedStoryStarts(player, storyStartCutoff(d.iso()))).some((start) => start.plan === contentId)) {
          throw new Refusal(`"${content.title}" is already queued for ${player}`);
        }
        if (!(await d.online(player))) throw new Refusal(player + " left the game while it was checked");
        if (d.iso() >= expires) throw new Refusal("the Yes is too old to start it now");
        return begin(content, plan, player, { arc, offer }, expires);
      });
    },

    /**
     * story action=close of a story the server runs (#543): its run ends as abandoned, through the runner, as a player's
     * abandon would: what it placed is taken out, its quest is taken out of the journal (nothing more is paid), and its
     * record is closed with `text`. Undefined when the server does not run this story, or it is not running.
     */
    async end(story: string, text: string): Promise<string | undefined> {
      const was = await load(story);
      if (!was || was.state !== "running" || was.rehearsal) return undefined;
      return inTurn(story, async () => {
        const run = await load(story);
        if (!run || run.state !== "running") return undefined;
        const quest = run.chronicle;
        // Release the service's rewards before the quest can report a late completion.
        if (quest) await d.settle?.(quest);
        await finish(run, "abandoned", text);
        let journal = "";
        if (quest) {
          // said taken out only when the game's result says so; otherwise it is taken out at the player's next login
          const why = await takeOut(run.player, quest);
          journal = why
            ? `; its quest could NOT be taken out of the journal now (${why}): it is taken out when ${run.player} next logs in, and this server pays nothing more for it`
            : ", and its quest was taken out of the journal";
          if (why) await note(run.story, "run", `its quest could not be taken out of the journal now: ${why}. It is taken out when ${run.player} next logs in`);
        }
        return `story ${story} closed (abandoned): the server stopped running it, what it placed was taken out${journal}`;
      });
    },

    /**
     * The step a restage of a running story would set up (#543): the open task's, or the first of the quest it writes
     * again. Undefined when it sets up none (on the way there, or a story that is not running).
     */
    async restaged(story: string): Promise<PlanStep | undefined> {
      const run = await load(story);
      if (!run || run.state !== "running") return undefined;
      const quest = questOf(run);
      const at = quest ? stepOfTask(quest, run.chronicle ? Math.max(1, run.task) : 1) : undefined;
      return at && !at.journey ? at.step : undefined;
    },

    /** story action=restage: put the open step of a story into the game again. */
    async restage(story: string): Promise<string> {
      return inTurn(story, async () => {
        const run = await load(story);
        if (!run) throw new Refusal(`story ${story} is not one the server runs`);
        if (run.state !== "running") throw new Refusal(`story ${story} is ${run.state}`);
        if (!(await d.online(run.player))) throw new Refusal(`${run.player} is not online: the step is placed again by itself when they log in`);
        if (!run.chronicle) {
          await startQuest(run);
          return `the quest "${questOf(run)?.title}" was started again for ${run.player}`;
        }
        const task = Math.max(1, run.task);
        await clear(run, true);
        await open(run, task, true);
        const at = stepOfTask(questOf(run) as PlanQuest, task);
        return `task ${task} of "${questOf(run)?.title}" (${at ? `${at.step.kind}${at.journey ? ", the way there" : ""}: ${at.step.title}` : "?"}) was set up again for ${run.player}`;
      });
    },

    /** Where a story the server runs stands, as lines for a person or an agent. Empty for a story it does not run. */
    async status(story: string): Promise<string[]> {
      const run = await load(story);
      if (!run) return [];
      const quest = questOf(run);
      const at = quest && run.task ? stepOfTask(quest, run.task) : undefined;
      const out = [`RUN BY THE SERVER from ${run.content} (version ${run.version}): ${run.state}`];
      const own = run.plan.quests[run.quest];
      if (run.state === "running" && run.branch !== undefined && own) out.push(`on the branch the player chose at "${own.title}": "${choiceOf(own)?.options[run.branch]?.label ?? "?"}"`);
      const ask = run.staged?.ask;
      const okWindow = at?.step.kind === "message";
      if (run.state === "running" && ask && ask.state !== "answered") {
        if (okWindow) out.push(ask.state === "open" ? "the message is open in a window: the step is done when the player presses OK" : "the player closed the message without pressing OK: it stays the step, and is shown again when they next arrive or speak, and by story action=restage");
        else out.push(ask.state === "open" ? "the question is open in a window" : "the player closed the window without an answer: it is asked again when they next arrive or speak, and by story action=restage");
      }
      if (run.state === "running" && quest) {
        out.push(`quest ${run.quest + 1} of ${run.plan.quests.length} "${quest.title}", journal task ${run.task} of ${questTasks(quest).length}${at ? `: [${at.step.kind}] ${at.step.title}${at.journey ? " (on the way there)" : ""}` : ""}`);
        if (run.waiting) out.push(`WAITING since ${run.waiting.since}: ${waitSentence(run.waiting.zone, run.waiting.why)}. The step is set up when ${run.waiting.zone} is up; nothing is tried until then.`);
        const scene = run.staged?.scene;
        if (scene) out.push(scene.played ? `the scene is played; ${scene.fighters.length} still to defeat` : "the scene is being played");
        const notice = run.staged?.notice;
        if (notice && at?.step.kind === "notice") {
          if (notice.run) out.push(`the game watches for it since ${notice.at} (${noticeLine(at.step)}); the step is done when the game reports it`);
          else out.push(`the game is not confirmed to watch for it now (${notice.why ?? (notice.trying ? "no answer yet" : `${run.player} was away`)}): it is tried again by the clock every ${NOTICE_RETRY_MS / 60_000} minutes while ${run.player} is online, at their next login, and by story action=restage`);
        }
      }
      return out;
    },

    /** The brief `story action=read` shows, with a server-run story's cast named from the lore as it is now (#524). */
    async shownBrief(story: string, stored: string): Promise<string> {
      const run = await load(story);
      if (!run) return stored;
      const store = await d.store();
      return briefNow(stored, planOutline(run.plan, await castTitles(run.plan, (id) => store.getContent(id))));
    },

    /** Every run the server knows that is not over, for the pages. A rehearsal is not one of them: rehearsals() lists those. */
    async runs(): Promise<RunState[]> {
      const out: RunState[] = [];
      for (const id of await active()) {
        const run = isRehearsal(id) ? undefined : await load(id);
        if (run) out.push(run);
      }
      return out;
    },

    /** The rehearsals that are not over, with their own logs. */
    async rehearsals(): Promise<Array<RunState & { log: string[] }>> {
      const out: Array<RunState & { log: string[] }> = [];
      for (const id of (await active()).filter(isRehearsal)) {
        const run = await load(id);
        if (run?.state === "running") out.push({ ...run, log: await rehearsalLog(id) });
      }
      return out;
    },

    /** The rehearsals that ended (#379), newest first, at most REHEARSALS_ENDED_MAX, each with its own log, whose last line says how it ended. */
    async endedRehearsals(): Promise<Array<RunState & { log: string[] }>> {
      const out: Array<RunState & { log: string[] }> = [];
      for (const id of (await endedIds()).reverse()) {
        const run = await load(id);
        if (run && run.state !== "running") out.push({ ...run, log: await rehearsalLog(id) });
      }
      return out;
    },

    rehearsalLog,

    /**
     * Rehearse a story of the lore for one character (#334): the whole story from its first quest (`step` unset), or one
     * step alone (`step`: the quest and the step, from 0), with nothing paid and nothing kept. Who may rehearse, for whom,
     * and under which ruleset is the caller's to hold (gm.ts); this places and runs.
     */
    async rehearse(contentId: string, player: string, by: string, step?: { quest: number; step: number }): Promise<string> {
      const store = await d.store();
      const content = await store.getContent(contentId);
      if (!content || content.kind !== "story") throw new Refusal(`no story ${contentId} in the lore (lore kind=story)`);
      if (content.state === "archived") throw new Refusal(`${contentId} is archived: a story is rehearsed while it is a draft or in force`);
      let plan: Plan;
      try {
        plan = JSON.parse(content.data) as Plan;
      } catch {
        throw new Refusal(`the plan of ${contentId} cannot be read`);
      }
      if (!Array.isArray(plan.quests) || !plan.quests.length) throw new Refusal(`${contentId} has no quest to rehearse`);
      const quest = step ? plan.quests[step.quest] : undefined;
      const task = step && quest ? taskOfStep(quest, step.step) : undefined;
      if (step && (!quest || task === undefined)) throw new Refusal(`"${content.title}" has no step ${step.step + 1} in quest ${step.quest + 1}`);
      if (!step) {
        // a whole rehearsal's quests take one task more than the story's (#362): the game must have room for it
        const full = everyQuest(plan).find((q) => questTasks(q).length + 1 > CHRONICLE_TASKS_MAX);
        if (full)
          throw new Refusal(
            `"${full.title}" takes ${questTasks(full).length} journal tasks, and a whole rehearsal adds one, the task that keeps the game from completing the quest and paying its quest experience; the game allows ${CHRONICLE_TASKS_MAX}. Rehearse its steps one at a time, or move a step to another quest`,
          );
      }
      for (const id of await active()) {
        const other = isRehearsal(id) ? await load(id) : undefined;
        if (other?.state === "running" && other.player === player) throw new Refusal(`${player} is rehearsing already (${id}): end that rehearsal first`);
      }
      if (!(await d.online(player))) throw new Refusal(`${player} is not online: a rehearsal is played for a character who is in the world`);
      const problems = await d.verify(plan);
      if (problems.length) throw new Refusal(`"${content.title}" cannot be rehearsed as the game is now:\n${problems.map((p, i) => `${i + 1}. ${p}`).join("\n")}`);
      const faces = await facesFor(plan);
      const id = `rh-${Math.random().toString(36).slice(2, 12).padEnd(8, "0")}`;
      const until = new Date(Date.parse(d.iso()) + REHEARSAL_MINUTES * 60_000).toISOString();
      const run: RunState = { story: id, content: content.id, version: content.version, player, plan, ...(faces ? { faces } : {}), quest: step?.quest ?? 0, task: 0, state: "running", rehearsal: { mode: step ? "step" : "story", by, until, boot: await d.boot(), ...(step ? {} : { held: true }) } };
      await save(run);
      await note(id, "run", `rehearsal of ${content.id} (version ${content.version}, ${content.state}) for ${player}, started by ${by}: ${step ? `step ${step.step + 1} of quest ${step.quest + 1} alone, no quest in the journal` : `the whole story, ${plan.quests.length} quest(s), nothing paid`}`);
      if (step && quest && task !== undefined) {
        await inTurn(id, () => open(run, task, true));
        const at = stepOfTask(quest, task);
        return `rehearsal ${id}: step ${step.step + 1} of "${quest.title}" (${at?.step.kind}: ${at?.step.title}) is set up for ${player}, with no quest in the journal. Nothing is paid or kept. It ends by itself at ${until.slice(11, 16)} UTC; again, next, back and end steer it.`;
      }
      try {
        await inTurn(id, () => startQuest(run));
      } catch (e) {
        await inTurn(id, () => finish(run, "abandoned", `it could not be started: ${says(e)}`));
        throw e;
      }
      return `rehearsal ${id}: "${content.title}" is played for ${player} from its first quest, which is in their journal. Its rewards are not paid, and the game pays no quest experience: each quest is taken out of the journal when its last step is done, never completed. Nothing of it is kept. It ends by itself at ${until.slice(11, 16)} UTC; again, next and end steer it.`;
    },

    /** Steer the running rehearsal of a character: the step again (where they stand now), the next step, the step before, or the end. */
    async steer(player: string, move: RehearsalMove, by: string): Promise<string> {
      let id: string | undefined;
      for (const s of await active()) {
        const run = isRehearsal(s) ? await load(s) : undefined;
        if (run?.state === "running" && run.player === player) id = s;
      }
      if (!id) throw new Refusal(`${player} has no rehearsal running: one is started from a story's page of the web application`);
      const story = id;
      return inTurn(story, async () => {
        const run = await load(story);
        if (!run?.rehearsal || run.state !== "running") throw new Refusal(`${player} has no rehearsal running`);
        const title = run.plan.quests[run.quest]?.title ?? "?";
        if (move === "end") {
          await finish(run, "abandoned", `ended by ${by}`);
          return `the rehearsal ${story} of "${title}" for ${player} ended: what it placed is taken out${run.chronicle ? ", and its quest is taken out of the journal" : ""}. Nothing was paid or kept.`;
        }
        if (!(await d.online(run.player))) throw new Refusal(`${run.player} is not online: a rehearsal is steered while the character is in the world`);
        if (run.rehearsal.mode === "story") {
          if (move === "back") throw new Refusal("a whole rehearsal cannot go back: the journal keeps a completed task. End it and rehearse again, or try the step alone");
          if (!run.chronicle) {
            await startQuest(run);
            return `the quest "${questOf(run)?.title}" was written again for ${player}`;
          }
          const task = Math.max(1, run.task);
          // The draft as it is now (#357): taken when the quest in the journal is the same (its tasks unchanged, so a
          // changed line or cast is heard); otherwise said, since the journal keeps the quest it was written with.
          const draft = await draftNow(run);
          let changed = "";
          if (typeof draft !== "string" && draft.version !== run.version) {
            const same = JSON.stringify(questTasks(draft.plan.quests[run.quest] as PlanQuest)) === JSON.stringify(questTasks(questOf(run) as PlanQuest));
            const problems = same ? await d.verify(draft.plan) : [];
            if (same && !problems.length) {
              changed = ` from the draft as it is now (version ${draft.version}; it was version ${run.version})`;
              run.faces = await facesFor(draft.plan, run.faces);
              run.plan = draft.plan;
              run.version = draft.version;
              await save(run);
            } else {
              changed = `. The quest in the journal is version ${run.version}'s, and the draft is now version ${draft.version}${same ? ", which cannot be played as the game is now" : ", whose quest has other tasks"}: end this rehearsal and rehearse it again, or try the step alone, to play the new text`;
            }
          }
          if (move === "next") {
            await advance(run, task);
            await note(story, "run", `task ${task} completed for ${player} by ${by}${changed}`);
            return `task ${task} of "${questOf(run)?.title}" was completed for ${player}: the next step opens${changed}`;
          }
          await clear(run, true);
          await open(run, task, true);
          await note(story, "run", `task ${task} set up again by ${by}${changed}`);
          return `task ${task} of "${questOf(run)?.title}" was set up again for ${player}, where they stand${changed}`;
        }
        // one step alone: the next or the step before, across the plan's quests (a choice's branches are not walked)
        const quest = run.plan.quests[run.quest] as PlanQuest;
        let q = run.quest;
        let index = stepOfTask(quest, Math.max(1, run.task))?.index ?? 0;
        if (move === "next") {
          if (index + 1 < quest.steps.length) index += 1;
          else if (q + 1 < run.plan.quests.length) [q, index] = [q + 1, 0];
          else throw new Refusal(`that was the last step of "${title}": again plays it once more, end ends the rehearsal`);
        } else if (move === "back") {
          if (index > 0) index -= 1;
          else if (q > 0) [q, index] = [q - 1, (run.plan.quests[q - 1]?.steps.length ?? 1) - 1];
          else throw new Refusal(`that was the first step of "${title}"`);
        }
        // A step alone is set up from the draft as it is now (#357): the point of "again" is to hear the change.
        const draft = await draftNow(run);
        if (typeof draft === "string") throw new Refusal(draft);
        if (!draft.plan.quests[q]?.steps[index]) throw new Refusal(`the draft of "${title}" (version ${draft.version}) has no step ${index + 1} in quest ${q + 1} any more: end the rehearsal and try a step of it as it is now`);
        if (draft.version !== run.version) {
          const problems = await d.verify(draft.plan);
          if (problems.length) throw new Refusal(`the draft as it is now (version ${draft.version}) cannot be played as the game is now, so nothing was set up:\n${problems.map((p, i) => `${i + 1}. ${p}`).join("\n")}`);
        }
        const changed = draft.version !== run.version ? ` from the draft as it is now (version ${draft.version}; it was version ${run.version})` : "";
        const faces = await facesFor(draft.plan, run.faces);
        await clear(run, true);
        run.faces = faces;
        run.plan = draft.plan;
        run.version = draft.version;
        run.quest = q;
        run.branch = undefined;
        run.chose = undefined;
        await save(run);
        const now = run.plan.quests[q] as PlanQuest;
        const task = taskOfStep(now, index) ?? 1;
        await open(run, task, true);
        const step = now.steps[index];
        await note(story, "run", `${move}: step ${index + 1} of quest ${q + 1} set up by ${by}${changed}`);
        return `step ${index + 1} of "${now.title}" (${step?.kind}: ${step?.title}) was set up for ${player}${changed}${step?.kind === "scene" ? ", its cast where they stand" : ""}`;
      });
    },

    /** The service's clock: a window the game closed by itself is ended; a rehearsal past its time is ended; an interest near its ttl is set again. Never throws. */
    async tick(): Promise<void> {
      await windowsLook();
      try {
        const now = Date.parse(d.iso());
        // an interest near its ttl is set again; one the game does not confirm to watch is tried again
        for (const id of await active()) {
          const peek = await load(id);
          const notice = peek?.staged?.notice;
          if (!peek || peek.state !== "running" || !notice?.run || !notice.at || now - Date.parse(notice.at) < INTEREST_TTL_S * 1000 - INTEREST_REFRESH_MS) continue;
          await inTurn(id, async () => {
            const run = await load(id);
            const at = run?.state === "running" && run.staged?.notice?.key === notice.key ? stepOfTask(questOf(run) as PlanQuest, run.task) : undefined;
            if (!run || at?.step.kind !== "notice" || at.journey || !(await d.online(run.player))) return;
            await watch(run, run.task, at.step);
          });
        }
        await retryNotices(NOTICE_RETRY_MS);
        for (const id of (await active()).filter(isRehearsal)) {
          await inTurn(id, async () => {
            const run = await load(id);
            if (run?.rehearsal && run.state === "running" && Date.parse(run.rehearsal.until) <= now) await finish(run, "abandoned", `its time ran out (${REHEARSAL_MINUTES} minutes)`);
          });
        }
      } catch (e) {
        console.error(`[swg-gamemaster] the rehearsals were not looked at: ${says(e)}`);
      }
    },

    run: load,

    /** The notice steps the game is not confirmed to watch, added again (`retryNotices`); `gapMs` since each one's last add. */
    retryNotices,

    /** Every open window of this player's runs opened before `at` ended: a handback clean closed it (a login is heard in onEvents). */
    windowsGone,

    /** A confirmed close of one opening that this service did not send (#596). */
    closedInGame,

    /** Zones came up, went away or were started again (packages/core/zones.ts): the steps on them wait, or are set up. Never throws. */
    async onZones(changes: readonly ZoneChange[]): Promise<void> {
      try {
        const all = changes.some((c) => c.kind === "game_up");
        const names = new Set(changes.flatMap((c) => ("zone" in c ? [c.zone] : [])));
        if (!all && !names.size) return;
        for (const id of await active()) await again(id, all ? {} : { zones: names });
      } catch (e) {
        console.error(`[swg-gamemaster] a story's zone was not looked at: ${says(e)}`);
      }
    },

    /** What the game reported. Never throws. */
    async onEvents(events: readonly AgentEvent[]): Promise<void> {
      for (const ev of events) {
        try {
          if (ev.type === "chronicle" && ev.oid && ev.kind) {
            const story = await (await d.store()).kvGet(RUN_OF(ev.oid));
            if (story) await inTurn(story, () => questEvent(story, ev));
            else if (ev.kind === "task" || ev.kind === "complete") {
              // perhaps a quest that is being written this moment: kept for a minute's worth of events
              early.set(ev.oid, [...(early.get(ev.oid) ?? []), ev].slice(-20));
              if (early.size > 50) early.delete(early.keys().next().value as string);
            }
          } else if (ev.type === "scene" && ev.kind === "heard" && ev.actor && ev.scene && SCENE_ID_VOICED.test(ev.scene) && d.speak) {
            // A player spoke in a scene of a story. Every character in earshot reports the line: one of them answers,
            // the one that is named in it, or else the one the scene's first line belongs to.
            for (const id of await active()) {
              const run = await load(id);
              const scene = run?.staged?.scene;
              if (!run || run.state !== "running" || !scene || scene.id !== ev.scene) continue;
              const at = stepOfTask(run.plan.quests[run.quest] as PlanQuest, run.task);
              if (at?.step.kind !== "scene") break;
              const step = at.step;
              const quest = run.plan.quests[run.quest] as PlanQuest;
              const present = step.cast.filter((c) => (scene.actors[c.id] ?? []).length);
              const said = (ev.text ?? "").toLowerCase();
              const called = (c: PlanCast) => c.name ?? (c.cast ? run.faces?.[c.cast]?.title : undefined);
              const lead = present.find((c) => {
                const name = called(c);
                return name !== undefined && said.includes(name.toLowerCase());
              }) ?? present.find((c) => step.beats.some((b) => "actor" in b && b.actor === c.id)) ?? present[0];
              if (!lead || scene.actors[lead.id]?.[0] !== ev.actor) break;
              const lines = step.beats.flatMap((b) => ("say" in b && b.actor === lead.id ? [`"${b.say}"`] : []));
              const face = lead.cast ? run.faces?.[lead.cast] : undefined;
              void d
                .speak(ev, {
                  character: lead.name ?? face?.title ?? (lead.creature ? lead.creature.replaceAll("_", " ") : lead.id),
                  about: [
                    face?.about ?? "",
                    `A character in the story "${quest.title}": ${quest.text}`,
                    `This scene, "${step.title}": ${step.text}`,
                    lines.length ? `What you say in this scene: ${lines.join(" ")}` : "",
                    lead.fights ? "When the talking is over you attack the player." : "You do not fight.",
                    "Stay with what this scene is about.",
                  ]
                    .filter(Boolean)
                    .join("\n"),
                  ...(face ? { knows: face.knows } : {}),
                  // the service adds what anyone on the planet knows: the setting, its news, the arcs that ended there (#335)
                  world: "",
                  place: `${step.place}, on the planet ${step.planet}`,
                  planet: step.planet,
                  // a rehearsal's lines are marked so, and nothing of them is kept (#334)
                  ...(run.rehearsal ? { rehearsal: true } : {}),
                })
                .catch(() => undefined);
              break;
            }
          } else if (ev.type === "answer" && ev.id) {
            // The window of a choice, or of a plain message (bridge 8), was answered or closed: only its current opening counts.
            let mine = false;
            for (const id of await active()) {
              await inTurn(id, async () => {
                const run = await load(id);
                const ask = run?.staged?.ask;
                if (!run || run.state !== "running" || !ask || ask.id !== ev.id) return;
                mine = true;
                if (ask.state === "answered") return;
                // the game answers only a window still in its time and under its lease: this should not happen any more
                if (ask.endedBy && !warnedLate.has(ask.id)) {
                  warnedLate.add(ask.id);
                  console.warn(`[swg-gamemaster] an answer came for the window ${ask.id} of story ${run.story}, which had ended (${WINDOW_END_WORDS[ask.endedBy]}); it is taken as the step's answer as before`);
                }
                const at = stepOfTask(questOf(run) as PlanQuest, run.task);
                if (at?.step.kind === "message" && !at.step.speaker) {
                  // OK completes the step; closing it completes nothing: the message stays the step
                  if (ev.answer !== "yes") {
                    ask.state = "closed";
                    await save(run);
                    await note(run.story, "run", `"${at.step.title}": the player closed the message without pressing OK. It stays the step, and is shown again when they next arrive or speak, and by story action=restage`);
                    return;
                  }
                  ask.state = "answered";
                  await save(run);
                  await note(run.story, "run", `"${at.step.title}": the player pressed OK`);
                  await advance(run, run.task);
                  return;
                }
                if (at?.step.kind !== "choice") return;
                const option = ev.answer === "choice" && ev.index !== undefined ? at.step.options[ev.index] : undefined;
                // the option at that index is not the one the player saw in this window (a draft revised since): nothing is taken
                if (option && ask.options && ask.options[ev.index as number] !== option.label) {
                  if (!warnedLate.has(`${ask.id}#options`)) {
                    warnedLate.add(`${ask.id}#options`);
                    console.warn(`[swg-gamemaster] an answer to the window ${ask.id} of story ${run.story} picked "${ask.options[ev.index as number] ?? "?"}", which is not the step's option ${(ev.index as number) + 1} now ("${option.label}"); it was not taken`);
                  }
                  return;
                }
                if (!option) {
                  ask.state = "closed";
                  await save(run);
                  await note(run.story, "run", `"${at.step.title}": the player closed the window without an answer. It is asked again when they next arrive or speak`);
                  return;
                }
                ask.state = "answered";
                run.chose = ev.index;
                await save(run);
                await note(run.story, "run", `"${at.step.title}": the player chose "${option.label}"`);
                await advance(run, run.task);
              });
            }
            // a story's window that is no step's current opening (replaced by a restage or a reopen, or its story moved on)
            if (!mine && ev.id.startsWith("qs-") && !warnedLate.has(ev.id)) {
              warnedLate.add(ev.id);
              if (warnedLate.size > 500) warnedLate.delete(warnedLate.values().next().value as string);
              console.warn(`[swg-gamemaster] an answer came for the story window ${ev.id}, which is not the current opening of any running story's step; it was not taken`);
            }
          } else if (ev.type === "scene" && ev.kind === "heard" && ev.who) {
            // The player spoke near one of the game master's characters: a question or a message they closed is shown again.
            const who = ev.who.toLowerCase();
            for (const id of await active()) {
              await inTurn(id, async () => {
                const run = await load(id);
                const ask = run?.staged?.ask;
                if (!run || run.state !== "running" || run.player !== who || ask?.state !== "closed" || Date.parse(d.iso()) - Date.parse(ask.at) < CHOICE_ASK_GAP_MS) return;
                const at = stepOfTask(questOf(run) as PlanQuest, run.task);
                if (at?.step.kind === "choice") await askChoice(run, run.task, at.step).catch(() => undefined);
                else if (at?.step.kind === "message" && !at.step.speaker) await message(run, run.task, at.step, false);
              });
            }
          } else if (ev.type === "scene" && ev.actor && (ev.kind === "defeated" || ev.kind === "expired")) {
            for (const id of await active()) {
              await inTurn(id, async () => {
                const run = await load(id);
                const scene = run?.staged?.scene;
                if (!run || run.state !== "running" || !scene || scene.id !== ev.scene || !scene.fighters.includes(ev.actor as string)) return;
                scene.fighters = scene.fighters.filter((o) => o !== ev.actor);
                if (ev.kind === "defeated") {
                  scene.defeated += 1;
                  scene.fallen = [...(scene.fallen ?? []), ev.actor as string];
                }
                await save(run);
                if (scene.played && !scene.fighters.length) {
                  // all gone: won when any was defeated; left alone too long otherwise, and staged again at the next login
                  if (scene.defeated > 0) await advance(run, run.task);
                  else {
                    run.staged = { task: run.task };
                    await save(run);
                    await note(run.story, "run", "the scene's characters left before the fight was fought; it is staged again when the player next logs in");
                  }
                }
              });
            }
          } else if (ev.type === "interest") {
            // What the game was asked to notice happened: the run that set it, and only while its run tag is the run's
            // open step, does its step. Anything else (a story ended, moved on or restaged since) is dropped and logged.
            const n = parseNotice(ev);
            if (!n) {
              console.error(`[swg-gamemaster] an interest event that cannot be read was dropped: ${ev.raw.slice(0, 200)}`);
              continue;
            }
            // only an event that matches a registration the game confirmed (player, key, revision, kind, subject) counts;
            // anything else is dropped and logged once there, and nothing is consumed
            const subject = d.noticeAccept ? await d.noticeAccept(n) : undefined;
            if (!subject) continue;
            let taken = false;
            for (const id of await active()) {
              await inTurn(id, async () => {
                const run = await load(id);
                const notice = run?.staged?.notice;
                if (!run || run.state !== "running" || run.player !== n.player || notice?.key !== n.key || notice.run !== n.run) return;
                const at = stepOfTask(questOf(run) as PlanQuest, run.task);
                if (at?.step.kind !== "notice") return;
                taken = true;
                run.staged = { task: run.task };
                await save(run);
                await d.noticeConsume?.(n.player, n.key, n.run);
                // only the fact that moves the step: never who else was there
                await note(run.story, "run", `"${at.step.title}": ${noticeSaid(n, subject)}`);
                await advance(run, run.task);
              });
              if (taken) break;
            }
            if (!taken) {
              // the game wrote it and forgot it: so does this service
              await d.noticeConsume?.(n.player, n.key, n.run);
              console.error(`[swg-gamemaster] interest ${n.key} (run ${n.run}) for ${n.player} dropped: no running story waits for it now (ended, moved on or set up again since)`);
            }
          } else if (ev.type === "prop" && ev.oid && (ev.kind === "found" || ev.kind === "expired")) {
            for (const id of await active()) {
              await inTurn(id, async () => {
                const run = await load(id);
                if (!run || run.state !== "running" || run.staged?.prop !== ev.oid) return;
                const at = stepOfTask(questOf(run) as PlanQuest, run.task);
                run.staged = { task: run.task };
                await save(run);
                if (ev.kind === "found" && at?.step.kind === "find" && at.step.thing.letter) await d.narrate(run.player, "box", at.step.thing.letter, at.step.thing.name);
              });
            }
          } else if (ev.type === "login" && ev.player) {
            const player = ev.player.toLowerCase();
            const store = await d.store();
            // 0. a rehearsal of this player from before the game restarted is over: its quest is taken out of the journal
            const boot = await d.boot();
            for (const id of (await active(player)).filter(isRehearsal)) {
              await inTurn(id, async () => {
                const run = await load(id);
                if (run?.rehearsal && run.state === "running" && run.player === player && boot !== undefined && run.rehearsal.boot !== undefined && run.rehearsal.boot !== boot) {
                  await finish(run, "abandoned", "the game restarted while it was played");
                }
              });
            }
            const left = await leftovers(player);
            if (left.length) {
              const kept: string[] = [];
              // kept until the game's result says it is out of the journal (#543)
              for (const oid of left) if ((await d.chronicle({ player, action: "abandon", chronicle: oid }).catch(() => undefined))?.ok !== true) kept.push(oid);
              await store.kvSet(LEFTOVER(player), JSON.stringify(kept));
            }
            // 1. stories that were waiting for this player
            await admit(async () => {
              for (const queued of await store.queuedStoryStarts(player)) {
                try {
                  if (queued.ts <= storyStartCutoff(d.iso())) throw new Refusal(`the queued start expired after ${STORY_START_DAYS} days`);
                  await start(queued.plan, player, queued);
                } catch (e) {
                  // A newly held start goes through Approvals again. If parking fails, this row still
                  // reserves its payout and the next login can retry it.
                  if (await d.parkStart(queued, e)) {
                    await store.dropStoryStart(player, queued.plan);
                    if (e instanceof Refusal) await store.recordCall({
                      ts: d.iso(), role: queued.role, client: queued.client, agent: queued.agent, tool: "story", player,
                      args: JSON.stringify({ action: "start", plan: queued.plan, player }),
                      result: `Queued start dropped at login: ${says(e)}`, isError: true, ms: 0,
                    });
                  }
                  console.error(`[swg-gamemaster] a story queued for ${player} could not be started: ${says(e)}`);
                }
              }
            });
            // 2. stories in play: a window of an earlier session is gone (the logout dropped it, a planet change closed
            // it), and what the open step needs may be gone (a restart, a day away), or was never placed because its zone was not up
            await windowsGone(player, ev.ts, "login");
            for (const id of await active(player)) await again(id, { player });
          }
        } catch (e) {
          console.error(`[swg-gamemaster] a story's event was not handled: ${says(e)}`);
        }
      }
    },
  };
}

export type StoryRunner = ReturnType<typeof createStoryRunner>;
