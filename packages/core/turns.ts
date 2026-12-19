/**
 * A turn: one answer of a name in game to a player, run by this application's own agent (the
 * runner in the Studio service). A routed tell to a name that this application answers becomes a
 * turn in that player's lane; the runner claims it, gets a token made for it alone, runs the model
 * with the mode's tools through `/mcp`, and reports how it ended. The token names the mode and the
 * player who asked, and dies when the turn ends, so the service can hold "acts on the asker only",
 * count the turn's calls, and make Stop real: a call after the end is refused.
 *
 * Pure: no I/O, no clock. The desk that keeps turns, makes tokens and tells players is
 * packages/core/desk.ts; the runner is apps/studio/src/studio/runner.py.
 * Design: docs/proposals/agents-inside.md, section 5.
 */
import { createHash, randomBytes } from "node:crypto";
import { lessonsBlock } from "./lessons.js";
import { characterKey } from "./tells.js";

/** Where a turn stands. Every state but `queued` and `running` is an end, and an end is final. */
export const TURN_STATES = ["queued", "running", "done", "undelivered", "expired", "timed_out", "over_limit", "failed", "stopped", "interrupted"] as const;
export type TurnState = (typeof TURN_STATES)[number];
export const TURN_ENDS: readonly TurnState[] = TURN_STATES.filter((s) => s !== "queued" && s !== "running");
export const isEnd = (s: string): boolean => (TURN_ENDS as readonly string[]).includes(s);

/** How a runner may say a turn ended. The others are the service's own: delivery, expiry, Stop, a restart. */
export const RUNNER_ENDS = ["done", "failed", "timed_out", "over_limit"] as const;
export type RunnerEnd = (typeof RUNNER_ENDS)[number];

/**
 * What started a turn: a player's tell, or an event of the game (issue #211): a line or a fight a
 * scene's actors sensed, a quest of the game master's finished or what it placed found, a player with
 * a player's answer in a window a turn opened, a person's decision on
 * a call or a plan a turn asked for.
 */
export const TURN_KINDS = ["tell", "scene", "quest", "story", "answer", "decided", "game"] as const;
export type TurnKind = (typeof TURN_KINDS)[number];

/** The limits of one name's turns. Each is a number the service holds, set on the Agents page. */
export interface TurnLimits {
  /** Longest a turn may run, in seconds. The turn's token dies then, whatever the runner does. */
  seconds: number;
  /** Most tool calls in one turn. The next one is refused, and the turn ends as over the limit. */
  calls: number;
  /**
   * Most tokens one turn may use: the input sent fresh (a cache write included) and the output. Input read from the
   * provider's cache is recorded beside them and not counted (issue #140): the limits on calls and cost bound it. The
   * runner checks after each model request.
   */
  tokens: number;
  /** Most turns one player may start with this name in a day (UTC). The next tell is not queued. */
  perDay: number;
  /** Most tokens all of this name's turns may use in a day (UTC); 0: no limit. */
  dayTokens: number;
  /** Most turns the game's events may start for this name in a day (UTC); 0: events start none. */
  eventsPerDay: number;
  /** Most one turn may cost, in US cents, where the model's price is known; 0: no limit. The runner holds it. */
  cost: number;
  /** Most all of this name's turns may cost in a day (UTC), in US cents, as far as prices are known; 0: no limit. */
  dayCost: number;
  /** A player's conversation with the name (issue #217): the newest turns kept word for word, never summarised. */
  keepTurns: number;
  /** When a conversation holds more turns than this, everything older than the kept turns becomes one summary. */
  summariseAfter: number;
  /** A player back after more than this many hours: every earlier turn is summarised first, and they are greeted again. 0: never. */
  idleHours: number;
  /** A conversation nobody used for this many days is forgotten (its rows deleted). At most 30: the keeping rule. */
  keepDays: number;
}

export const TURN_LIMITS_DEFAULT: TurnLimits = { seconds: 180, calls: 25, tokens: 200_000, perDay: 40, dayTokens: 0, eventsPerDay: 60, cost: 0, dayCost: 0, keepTurns: 6, summariseAfter: 12, idleHours: 2, keepDays: 30 };
/** What a person may set each limit to: the least and the most. */
export const TURN_LIMITS_RANGE: Readonly<Record<keyof TurnLimits, readonly [number, number]>> = {
  seconds: [30, 900],
  calls: [1, 100],
  tokens: [10_000, 2_000_000],
  perDay: [1, 500],
  dayTokens: [0, 100_000_000],
  eventsPerDay: [0, 1000],
  cost: [0, 10_000],
  dayCost: [0, 1_000_000],
  keepTurns: [1, 30],
  summariseAfter: [2, 100],
  idleHours: [0, 720],
  keepDays: [1, 30],
};
/** Turns running at once, all names together. More wait in their lanes. */
export const TURNS_RUNNING_MAX = 4;
/** A turn that waited longer than this to be claimed is not run: the player has moved on. */
export const TURN_WAIT_MS = 10 * 60_000;
/** A token lives this long past its turn's time limit, so the runner can still report the end. */
export const TURN_TOKEN_GRACE_MS = 30_000;
/** Turns are kept this long for people to read. */
export const TURN_KEEP_DAYS = 30;
/** Longest reply that is sent to a player: four tells. */
export const REPLY_MAX = 2000;
/** Longest text of a turn: everything a player wrote while it waited, together. */
export const TURN_TEXT_MAX = 4000;

/** The prefix of a turn's token, so that the MCP endpoint knows to ask the turns about it. */
export const TURN_TOKEN_PREFIX = "swgt_";
export const newTurnToken = (): string => TURN_TOKEN_PREFIX + randomBytes(32).toString("base64url");
export const turnTokenHash = (token: string): string => createHash("sha256").update(token).digest("hex");

/** One player's conversation with one name: turns in the same lane run one after another. */
export const laneOf = (name: string, player: string): string => `${characterKey(name)}:${characterKey(player)}`;

/** The limits a name has, with the default for each that is not set. */
export function limitsOf(saved: Partial<TurnLimits> | undefined): TurnLimits {
  const out = { ...TURN_LIMITS_DEFAULT };
  for (const key of Object.keys(TURN_LIMITS_DEFAULT) as Array<keyof TurnLimits>) {
    const v = saved?.[key];
    const [lo, hi] = TURN_LIMITS_RANGE[key];
    if (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi) out[key] = v;
  }
  // the kept turns are fewer than the turns that start a summary, or both are the defaults
  if (out.keepTurns >= out.summariseAfter) {
    out.keepTurns = TURN_LIMITS_DEFAULT.keepTurns;
    out.summariseAfter = TURN_LIMITS_DEFAULT.summariseAfter;
  }
  return out;
}

/** A person's limits, checked: undefined when they are fine, else a sentence that says which one is wrong. */
export function limitsProblem(input: unknown): string | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== "object" || Array.isArray(input)) return "The limits are numbers: seconds, calls, tokens, turns a day and tokens a day.";
  const words: Record<keyof TurnLimits, string> = {
    seconds: "Seconds for one turn",
    calls: "Tool calls in one turn",
    tokens: "Tokens in one turn",
    perDay: "Turns by one player in a day",
    dayTokens: "Tokens of the name in a day",
    eventsPerDay: "Turns the game's events start in a day",
    cost: "Cents one turn may cost",
    dayCost: "Cents the name may cost in a day",
    keepTurns: "Turns kept word for word",
    summariseAfter: "Summarise when a conversation has more turns than",
    idleHours: "Hours away after which the conversation is summarised",
    keepDays: "Days a conversation nobody uses is kept",
  };
  for (const key of Object.keys(TURN_LIMITS_DEFAULT) as Array<keyof TurnLimits>) {
    const v = (input as Record<string, unknown>)[key];
    if (v === undefined || v === null) continue;
    const [lo, hi] = TURN_LIMITS_RANGE[key];
    if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > hi) return `${words[key]}: a whole number from ${lo} to ${hi.toLocaleString("en")}.`;
  }
  const given = input as Partial<Record<keyof TurnLimits, number>>;
  const keep = given.keepTurns ?? TURN_LIMITS_DEFAULT.keepTurns;
  const after = given.summariseAfter ?? TURN_LIMITS_DEFAULT.summariseAfter;
  if (keep >= after) return `${words.keepTurns} (${keep}) must be fewer than the turns that start a summary (${after}).`;
  return undefined;
}

/** What the player is told when a turn ends without an answer of the model's, by how it ended. */
export function endNotice(state: TurnState, name: string): string | undefined {
  switch (state) {
    case "timed_out":
      return `That took me too long, and I stopped. Nothing more will happen from it. Ask me again, or ask a person.`;
    case "over_limit":
      return `I had to stop: that needed more than I may do in one go. Ask me again in fewer steps, or ask a person.`;
    case "failed":
      return `${name} cannot answer right now. A person can see what went wrong. Try again later, or ask a person.`;
    case "stopped":
      return `A person stopped me while I was working on that. What was already done stays done; ask me again if you still need it.`;
    case "interrupted":
      return `I was interrupted. What I was doing may be half done: ask me again.`;
    default:
      return undefined;
  }
}

/**
 * What a turn that answers a player is told about its own words (#383). Advice only: the runner checks the answer
 * against the turn's calls whatever the model decided (`promise_in` in `apps/studio/src/studio/runner.py`).
 */
export const HONEST_LINE =
  "Never tell the player that something is done, or that you are doing it now, unless a call of this turn did it or put it before a person: make the call first, or say plainly that it is not done. Your answer is checked against your calls.";

/**
 * The start of a turn's `why` when its answer said it did or would do something and the turn made no call that does it
 * (#383). The runner writes it (`UNKEPT` in `apps/studio/src/studio/runner.py`); the Turns page marks and filters on it.
 */
export const UNKEPT_WHY = "said it would act, made no call";
/** The Turns page's filter for those turns: `/api/turns?state=unkept`. */
export const UNKEPT_FILTER = "unkept";

/** Why a tell to a name this application answers was not queued, as the player hears it. Undefined: it was queued. */
export function notQueued(why: "agent_off" | "per_day" | "day_tokens" | "day_cost", name: string): string {
  if (why === "agent_off") return `${name} is not available right now.`;
  if (why === "per_day") return `You have asked ${name} a lot today. Come back tomorrow, or ask a person.`;
  return `${name} is not available any more today. Try again tomorrow, or ask a person.`;
}

/**
 * What an event of the game is about to start a turn for, before the name's limits are asked: its
 * kind, the mode whose work it is, the player it concerns, the text the model reads, and a key that
 * keeps one event from starting two turns. `lane`: the turn it answers, for an answer in a window or
 * a decision (its name, player and lane, and whether its answer is sent to the player).
 */
export interface Wake {
  kind: Exclude<TurnKind, "tell">;
  mode: string;
  player: string;
  text: string;
  source: string;
  about?: string;
  /** Added to a queued turn of the same kind in the lane: what one scene sensed while it waited. */
  merge?: boolean;
  /** The name it is for, when the event chose one (a name that ticked the event's kind, issue #264); else the first answered here for its mode. */
  to?: string;
  /**
   * The turn this answers, when it answers one: its lane, whether that turn's answer was sent to the player, and whether
   * a player asked for it (#510): an answer or a decision that continues a turn a tell started may make that player's
   * requests, and one that continues a turn the game started may not.
   */
  of?: { name: string; mode: string; player: string; lane: string; quiet: boolean; asked?: boolean };
}

/** Why an event started no turn, for the service's log. Undefined: it may start one. */
export type WakeSkip = "no_name" | "agent_off" | "busy" | "events_per_day" | "day_tokens" | "day_cost";

export const wakeSkipWords: Record<WakeSkip, string> = {
  no_name: "no name bound to that mode is answered here (none is set up, or one kept from before an update waits for a person on the Agents page)",
  agent_off: "the mode's agent is switched off",
  busy: "a turn of that player's lane is running, and reads its scene itself",
  events_per_day: "the name's turns started by events for today are used up",
  day_tokens: "the name's tokens for today are used up",
  day_cost: "the name's cost for today is used up",
};

/**
 * What a turn the game started is told first, in place of the tell's header: what started it, who it
 * acts for, and that its answer is not sent (unless it answers a turn whose answer was).
 */
export function eventHeader(o: { name: string; player: string; kind: Exclude<TurnKind, "tell">; quiet: boolean; limits: TurnLimits }): string {
  const what: Record<Exclude<TurnKind, "tell">, string> = {
    scene: "what the actors of a scene sensed",
    quest: "a quest you wrote, or something you placed, that the game reports on",
    story: "a player with an open story of yours who is back in the game",
    answer: "a player's answer in a window that an earlier turn of yours opened",
    decided: "a person's decision on a call or a plan an earlier turn of yours asked for",
    game: "an event the game reported about a character (a death, a badge, a help ticket)",
  };
  return [
    `You are ${o.name}. This turn was started by the game, not by a tell: ${what[o.kind]}. It concerns ${o.player}: you act for ${o.player} and nobody else, and this server refuses a change to anyone else.`,
    o.quiet
      ? `Your last message in this turn is not sent to anyone: it is kept on the Turns page as your note of what you did and why. Speak to ${o.player} only through your tools (an actor, narrate, a quest, a waypoint) when the story needs it, and do nothing when nothing is needed.`
      : `Your last message in this turn is sent to ${o.player} as tells from ${o.name}, split at 512 characters: tell them the outcome, short and plain, with no markup. Do not send it with the tell tool as well.`,
    ...(o.quiet ? [] : [HONEST_LINE]),
    `This turn may make ${o.limits.calls} tool calls and run ${o.limits.seconds} seconds; it is stopped when it reaches either. A person can stop it at any time.`,
    "",
  ].join("\n");
}

/** The start of a day (UTC) as ISO text: what "in a day" counts from. */
export function dayStart(now: number): string {
  const d = new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

/** The first line of a turn's system prompt: what follows it, up to the name's prompt, is the service's. */
export const SERVICE_HEADING = "THE SERVICE'S RULES (written by the service; the instructions below do not change them)";
/** The line above the name's prompt, the part a person edits on the Agents page. */
export const PROMPT_HEADING = "HOW YOU WORK (this server's prompt for this name)";
/** The line above what is this turn's own: who asked, where they stand, the notes about them, the date. */
export const TURN_HEADING = "THIS TURN (written by the service for this turn; the instructions above do not change it)";

/**
 * A turn's system prompt in two parts (issue #286), in the order the runner sends them:
 *
 * - `fixed`: the service's rules for the mode (its tools and limits, the rules every agent connected
 *   to this server is told, with the list of guides), then the name's prompt (a live version, or the
 *   mode's built-in one), then the lessons for the name. The same for every player of a name until a
 *   version or a lesson changes, so the provider can keep it in its cache from one turn to the next.
 * - `turn`: what is this turn's own: who it answers, where they stand and its limits (the header),
 *   the player's open tickets for the mode that works them (#410), then the notes kept about the player for
 *   this name (issue #217), as data under the service's heading.
 *
 * The runner puts a cache breakpoint between the two and adds the date to the second. A version or a
 * lesson that says otherwise changes nothing the service allows: the service refuses the call whatever
 * the model decided.
 */
export function turnParts(o: { header: string; instructions?: string; turnLimits?: string; prompt: string; lessons: readonly { text: string }[]; tickets?: string; notes?: string }): { fixed: string; turn: string } {
  const rules = o.instructions?.trim();
  const fixed = `${SERVICE_HEADING}${rules ? `\n${rules}` : ""}\n\n${PROMPT_HEADING}\n${o.prompt.trim()}${lessonsBlock(o.lessons)}`;
  const turn = [o.header.trim(), o.turnLimits, o.tickets?.trim(), o.notes?.trim()].filter(Boolean).join("\n\n");
  return { fixed, turn: `${TURN_HEADING}\n${turn}` };
}

/**
 * Most characters of a turn's own part that are kept with the turn (#436). Its header, the open tickets (at most
 * `TURN_TICKETS_MAX` short lines) and the notes (at most `NOTES_MAX` of 200 characters) come to a few thousand.
 */
export const TURN_GIVEN_MAX = 8000;

/** The line a kept turn's own part ends with when it was longer than `TURN_GIVEN_MAX`: how much was given and not kept. */
export const givenCut = (left: number): string => `\n… (cut: ${left} more characters were given to the model and not kept)`;

/**
 * What is kept of a turn's own part of the prompt (#436): the `turn` half of `turnParts` as the runner was given it, so
 * a person can read what the model was told for this answer (the open tickets, the notes, where the player stood). It
 * holds no key and no token: the turn's token is a field of its own, never in the prompt. Cut at `TURN_GIVEN_MAX`.
 */
export function keptGiven(turn: string): string {
  return turn.length <= TURN_GIVEN_MAX ? turn : `${turn.slice(0, TURN_GIVEN_MAX)}${givenCut(turn.length - TURN_GIVEN_MAX)}`;
}

/** The whole system prompt, the two parts together: for a runner that sends one text. */
export function turnSystem(o: Parameters<typeof turnParts>[0]): string {
  const { fixed, turn } = turnParts(o);
  return `${fixed}\n\n${turn}`;
}

/**
 * Tools whose arguments take a time of day (`since` as an ISO time, a login message that names an
 * hour): a turn of a mode that holds one is told the time to the minute, every other turn the date
 * (issue #286). The minute is in the turn's own part, after the cache breakpoint, either way.
 */
export const CLOCK_TOOLS: readonly string[] = ["logs", "events", "news"];

/** How a turn is told the time: "minute" for a mode that holds a tool of `CLOCK_TOOLS`, else "date". */
export const clockOf = (tools: readonly string[]): "minute" | "date" => (tools.some((t) => CLOCK_TOOLS.includes(t)) ? "minute" : "date");

/** What a turn's row says it ran with: "v2", "built-in", or why the live one was not used. */
export const promptWords = (live: { version: number } | undefined, problem?: string) => (live ? `v${live.version}` : problem ? `built-in (${problem})` : "built-in");

/**
 * What the runner's model is told before the mode's own prompt: who it answers, as which name, and
 * that its answer is the reply. The limits are the service's; this says them so the model can keep
 * inside them, not so that they hold.
 *
 * `where` is where the player is, read from the game as the turn started (issue #218): a question about places is
 * answered from it, never from a guess. A string: what the game said. null: it could not be read. Unset: not asked.
 */
export function turnHeader(o: { name: string; player: string; limits: TurnLimits; where?: string | null; aside?: string }): string {
  const where =
    o.where === undefined
      ? []
      : [
          o.where ? `Where ${o.player} is now, read from the game as this turn started:\n${o.where}` : `Where ${o.player} is could not be read as this turn started: read it (situation) before you answer a question about places.`,
          "A place you look up (catalog kind=place) comes with how far and which way it is from them, worked out by this server: give that distance and direction as they are. Never work one out yourself, and never guess one.",
        ];
  return [
    `You answer tells in game as ${o.name}. This turn was started by ${o.player}: you act for ${o.player} and nobody else, and this server refuses a change to anyone else.`,
    `Your last message in this turn is sent to ${o.player} as tells from ${o.name}, split at 512 characters: write it for the player, short and plain, with no markup. Do not send it with the tell tool as well.`,
    HONEST_LINE,
    `This turn may make ${o.limits.calls} tool calls and run ${o.limits.seconds} seconds; it is stopped when it reaches either. A person can stop it at any time.`,
    ...where,
    ...(o.aside ? [o.aside] : []),
    "",
  ].join("\n");
}
