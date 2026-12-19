/**
 * The turn desk: the game master service's side of this application's runner
 * (packages/core/turns.ts has the rules; the runner is the Studio's). It
 *
 *   - queues a routed tell to a name that this application answers, in that player's lane, or says
 *     why it does not (the mode's agent is off, the player's turns for the day, the name's tokens);
 *   - hands the runner the next turn it may run, with a token made for that turn alone;
 *   - opens `/mcp` to that token as the turn's mode, for the player who asked, counting its calls;
 *   - takes the runner's report, sends the reply as tells from the name, and kills the token;
 *   - stops a turn for a person, for the stop switch, and when its agent is switched off;
 *   - ends what a restart interrupted, what waited too long and what ran too long.
 *
 * The working notices ("On it", "Still working") are sent from here while a turn runs.
 */
import type { ReviewDesk } from "./review.js";
import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { offText, type AgentIdentity } from "./agents.js";
import { lessonsForName } from "./lessons.js";
import { offeredNow, type McpOptions, type Offered, type Refused, type TurnCaller } from "./mcp.js";
import { notesBlock } from "./notes.js";
import { openTicketsBlock, TURN_TICKETS_MAX } from "./ticket.js";
import { agentOfKey, SESSION_BLOB_MAX, sessionIdOf, sessionOfKey, sessionOfPrefix, sessionParts } from "./sessions.js";
import { characterKey } from "./tells.js";
import { liveText, nameSlot } from "./prompts.js";
import { findName, onList, turnMode, type TellName } from "./route.js";
import type { Approval, Store, Tell, Turn } from "./store.js";
import {
  dayStart,
  endNotice,
  eventHeader,
  keptGiven,
  laneOf,
  limitsOf,
  newTurnToken,
  notQueued,
  promptWords,
  REPLY_MAX,
  RUNNER_ENDS,
  TURN_KEEP_DAYS,
  TURN_TOKEN_GRACE_MS,
  TURN_WAIT_MS,
  TURNS_RUNNING_MAX,
  turnHeader,
  turnParts,
  clockOf,
  turnTokenHash,
  type RunnerEnd,
  type TurnLimits,
  type Wake,
  type WakeSkip,
  wakeSkipWords,
} from "./turns.js";
import { startWorkingNotices } from "./notices.js";

export interface TurnDeskDeps {
  store: () => Promise<Store>;
  /** The defined agent of a mode: the turn runs as it, and only while it is on. */
  agentOf: (mode: string) => Promise<AgentIdentity | undefined>;
  /** The server as a mode sees it (its tools and limits); undefined for a mode the runner may not run. */
  view: (mode: string) => McpOptions | undefined;
  /**
   * Whether a tool only looks, whatever its arguments (#383): the runner does not count a call of it as doing what an
   * answer says was done. A tool that keeps the service's own records (a ticket, a note) is not one. Unset: none is.
   */
  looks?: (tool: string) => boolean;
  /** The mode's own prompt (roles.ts). */
  prompt: (mode: string) => string;
  /**
   * The modes that have a words-only role, and that role (#326): a turn of a name set to start words only runs as
   * it (its tools, its limits), and is still its mode's agent's: counted for it, refused while it is off. Unset: none.
   */
  words?: Readonly<Record<string, string>>;
  /** Send a tell to a player, from a name. Throws when it was not sent (the player is offline, the game is down). */
  sendTell: (from: string, to: string, text: string) => Promise<unknown>;
  /**
   * Whether a player is online now; undefined when it cannot be said. The game's `tell` verb answers
   * "sent" to an offline player too, so a reply is only sent to a player this does not call offline.
   */
  online?: (player: string) => Promise<boolean | undefined>;
  /**
   * Where a player is now (the WHERE lines of the game's situation report), read as a turn is claimed and given to
   * the model before it answers. Undefined: it could not be read. Unset: not asked.
   */
  where?: (player: string) => Promise<string | undefined>;
  /**
   * One line about the player a tell's turn is for that only the driver knows, given before the model answers: a
   * rehearsal of a draft they have running, to a mode that steers it (#357). Undefined: nothing to say. Unset: not asked.
   */
  aside?: (player: string, mode: string) => Promise<string | undefined>;
  /**
   * Whether a turn of this mode is given the player's open tickets from the store (#410): the mode that works tickets,
   * so that a summary of earlier turns is never its only source of what is open. Unset: no mode is.
   */
  tickets?: (mode: string) => boolean;
  /** The working notices: after `ackAfterMs` with nothing sent, "On it"; then every `stillWorkingMs`, at most five. */
  notices?: { ackAfterMs: number; stillWorkingMs: number; setTimer?: (fn: () => void, ms: number) => unknown; clearTimer?: (h: unknown) => void };
  now?: () => number;
  log?: (message: string) => void;
}

/** What the runner gets when it claims a turn. The token is given here and nowhere else. */
export interface ClaimedTurn {
  n: number;
  kind: string;
  name: string;
  /** The role the turn runs as: its tools. A Game Master name set to words only runs as the narrator's role (#326). */
  mode: string;
  /** The agent it belongs to, by role id: its name's mode. The Studio runs the turn on this agent's model (#328). */
  agentMode: string;
  player: string;
  /** What the player wrote: one tell, or the tells that waited, together. */
  text: string;
  /**
   * The player's conversation with the name (issue #217), kept by the runner as a Strands session under
   * `id` (its agent: the mode). The runner keeps the newest `keepTurns` turns word for word and has the
   * older ones summarised past `summariseAfter`; `returning`: the player is back after the name's hours
   * away, and every earlier turn is summarised before the answer.
   */
  session: { id: string; agent: string; keepTurns: number; summariseAfter: number; returning: boolean };
  /** The whole system prompt: `parts.fixed` then `parts.turn` (turnSystem). `<server name>` is the runner's to fill in. */
  system: string;
  /**
   * The same in two parts (issue #286): `fixed` is the same for every player of the name, `turn` is this
   * turn's own. The runner sends a cache breakpoint between them, then the date, to the minute when `clock` says so.
   */
  parts: { fixed: string; turn: string };
  clock: "minute" | "date";
  /** What the name's prompt was: "v2", or "built-in". Recorded on the turn too. */
  prompt: string;
  /** The lessons it was given, by number: those in `system` and those in `toolLessons`. */
  lessons: number[];
  /** Lessons for one tool, by the tool's name: the runner adds them under that tool's description. */
  toolLessons: Record<string, string[]>;
  /**
   * The turn's tools that only look, whatever their arguments (#383). An answer that says something was done, or is
   * being done, when the turn called nothing but these (and actions that read: list, read, status) is asked once
   * more, and is then answered honestly by the runner.
   */
  looks: string[];
  token: string;
  limits: TurnLimits;
  /** The mode's agent, as the records name it. */
  agent?: string;
}

/** What the runner reports at the end of a turn. */
export interface TurnReport {
  state: RunnerEnd;
  reply?: string;
  why?: string;
  /** Input sent fresh (a cache write included) and output: what the token limit counts. */
  tokensIn?: number;
  tokensOut?: number;
  /** Input read from the cache: recorded beside them (issue #140). */
  tokensCached?: number;
  model?: string;
  /** What the turn's model use cost in US dollars, when the runner knew the price. */
  cost?: number;
}

export interface TurnDesk {
  /** A routed tell to a name this application answers: queue it, or the sentence that tells the player why not. */
  take(tell: Tell, name: TellName): Promise<{ turn?: Turn; refused?: string }>;
  /**
   * An event of the game (issue #211): queue a turn of the name answered here for the event's mode
   * (or the turn it answers), inside that name's limits, or say why not. One event starts one turn.
   */
  wake(w: Wake): Promise<{ turn?: Turn; added?: boolean; skipped?: WakeSkip }>;
  /** A person decided a call or a plan: a turn that asked for it wakes, in its own lane, to tell the player the outcome. */
  decided(a: Approval): Promise<{ turn?: Turn; added?: boolean; skipped?: WakeSkip }>;
  /** The next turn the runner may run, with its token; undefined when there is none. */
  claim(): Promise<ClaimedTurn | undefined>;
  /** The view a turn's token opens: its mode for the player who asked. Undefined: no running turn has it. */
  open(token: string): Promise<(TurnCaller & { agent?: { id: string; name: string }; options: McpOptions }) | Refused | undefined>;
  /** The runner says how a turn ended. The reply is sent; a turn that had ended already (Stop) is left as it is. */
  report(n: number, r: TurnReport): Promise<Turn | undefined>;
  get(n: number): Promise<Turn | undefined>;
  /** A person stops a turn: its token dies at once and the player is told. */
  stop(n: number, by: string): Promise<Turn | undefined>;
  /** Stop every queued and running turn (the stop switch), or those of one mode (its agent was switched off). How many. */
  stopAll(by: string, why: string, mode?: string): Promise<number>;
  /** At start: a turn that was running when the service stopped is interrupted, and its player told. How many. */
  recover(): Promise<number>;
  /** Every minute: turns that waited too long expire, turns that ran too long time out, old turns are forgotten. */
  sweep(): Promise<void>;
}

const ACK_TEXT = "On it.";
const STILL_TEXT = "Still working on it.";

export function createTurnDesk(deps: TurnDeskDeps): TurnDesk {
  const now = deps.now ?? Date.now;
  const iso = () => new Date(now()).toISOString();
  /** The working notices of each running turn: stopped when it ends. */
  const notices = new Map<number, () => void>();

  const names = async () => (await deps.store()).tellNames();
  const words = deps.words ?? {};
  /** The role a name's turns run as: its mode, or its mode's words-only role (#326). */
  const runsAs = (n: TellName) => turnMode(n, words);
  /** The agent a turn belongs to: its name's mode's. A turn whose name is gone keeps the role it ran as. */
  const agentModeOf = (all: readonly TellName[], t: Pick<Turn, "name" | "mode">) => findName(all, t.name)?.mode ?? t.mode;
  const limitsFor = async (name: string) => findName(await names(), name)?.limits ?? limitsOf(undefined);
  const told = (from: string, to: string, text: string) =>
    deps.sendTell(from, to, text).then(
      () => true,
      (e: unknown) => {
        deps.log?.(`could not tell ${to} from ${from}: ${e instanceof Error ? e.message : String(e)}`);
        return false;
      },
    );

  /**
   * What a turn works from (issue #144): the live version of its name's prompt, or its mode's
   * built-in one, and the lessons for every name, for this name and for its tools. Recorded on the
   * turn when it starts: a change made while it runs reaches the next turn. A store that cannot be
   * read gives the built-in prompt and no lessons, and the row says why.
   */
  async function ranWith(store: Store, t: Turn): Promise<{ text: string; words: string; general: Array<{ text: string }>; given: number[]; tools: Record<string, string[]> }> {
    let live: { version: number; text: string } | undefined;
    let problem: string | undefined;
    try {
      live = await liveText(store, nameSlot(t.name));
    } catch (e) {
      problem = `the live one could not be read: ${e instanceof Error ? e.name : "error"}`;
    }
    let lessons: Awaited<ReturnType<typeof lessonsForName>> = { general: [], tools: {} };
    try {
      lessons = await lessonsForName(store, t.name, (await offeredOf(deps.view(t.mode))).tools.map((tool) => tool.name));
    } catch {
      // no lessons rather than no turn
    }
    const given = [...lessons.general, ...Object.values(lessons.tools).flat()].map((l) => l.n).sort((a, b) => a - b);
    const words = promptWords(live, problem);
    await store.turnRanWith(t.n, { prompt: words, lessons: given }).catch(() => undefined);
    if (given.length) await store.countGiven(given).catch(() => undefined);
    return {
      text: live?.text ?? deps.prompt(t.mode),
      words,
      general: lessons.general,
      given,
      tools: Object.fromEntries(Object.entries(lessons.tools).map(([tool, ls]) => [tool, ls.map((l) => l.text)])),
    };
  }

  /** What a mode's agent is offered now: its view without the tools a person switched off for it (#427). */
  const offeredOf = async (view: McpOptions | undefined): Promise<Offered> => (view ? offeredNow(view) : { tools: [], instructions: "" });

  function quiet(n: number): void {
    notices.get(n)?.();
    notices.delete(n);
  }

  /** End a turn the service ends (Stop, a restart, a time limit), telling the player when there is something to say. */
  async function close(t: Turn, state: Turn["state"], why: string, by?: string): Promise<boolean> {
    quiet(t.n);
    const store = await deps.store();
    const done = await store.endTurn(t.n, { state, now: iso(), why, ...(by ? { stoppedBy: by } : {}) });
    // A turn the game started was not the player's: they are not told how it ended.
    if (done && t.state === "running" && !t.quiet) {
      const say = endNotice(state, t.name);
      if (say) await told(t.name, t.player, say);
    }
    return done;
  }

  /**
   * Queue a turn an event of the game started (issue #211), for the name answered here that is bound
   * to the event's mode (or the name of the turn it answers), only while that mode's agent is on and
   * inside the name's limits for a day. A scene's moments wait while that lane's turn runs: it reads
   * the scene itself.
   */
  async function wake(w: Wake): Promise<{ turn?: Turn; added?: boolean; skipped?: WakeSkip }> {
    const store = await deps.store();
    const all = await names();
    // A name set to words only runs as its mode's words-only role: an event of its mode does not wake it (#326).
    const name = w.of ? findName(all, w.of.name) : w.to ? findName(all, w.to) : all.filter((n) => n.answers && runsAs(n) === w.mode).sort((a, b) => a.name.localeCompare(b.name))[0];
    if (!name || !name.answers || runsAs(name) !== (w.of?.mode ?? w.mode)) return skip(w, "no_name");
    const mode = runsAs(name) as string;
    const agent = await deps.agentOf(name.mode).catch(() => undefined);
    if (!agent || agent.off || !deps.view(mode)) return skip(w, "agent_off");
    const player = (w.of?.player ?? w.player).trim().toLowerCase();
    const lane = w.of?.lane ?? laneOf(name.name, player);
    if (w.kind === "scene" && (await store.turns({ lane, state: "running", limit: 1 })).length) return skip(w, "busy");
    const since = dayStart(now());
    if ((await store.nameEventTurnsSince(name.name, since)) >= name.limits.eventsPerDay) return skip(w, "events_per_day");
    if (name.limits.dayTokens > 0 && (await store.nameTokensSince(name.name, since)) >= name.limits.dayTokens) return skip(w, "day_tokens");
    if (name.limits.dayCost > 0 && (await store.nameCostSince(name.name, since)) * 100 >= name.limits.dayCost) return skip(w, "day_cost");
    const { turn, added } = await store.queueTurn(
      {
        kind: w.kind,
        name: name.name,
        mode,
        player,
        lane,
        text: w.text,
        source: w.source,
        ...(w.about ? { about: w.about } : {}),
        // what answers a turn whose answer was sent is sent too; everything else the game started is quiet
        quiet: w.of ? w.of.quiet : true,
        // a player asked for it only when it continues a turn a player's tell started (#510): the game's own events never
        asked: w.of?.asked === true,
        merge: w.merge === true,
      },
      iso(),
    );
    return { turn, added };
  }

  function skip(w: Wake, why: WakeSkip): { skipped: WakeSkip } {
    deps.log?.(`${w.kind} for ${w.player} (${w.source}) started no turn: ${wakeSkipWords[why]}`);
    return { skipped: why };
  }

  return {
    async take(tell, name) {
      const store = await deps.store();
      const mode = runsAs(name);
      const agent = await deps.agentOf(name.mode).catch(() => undefined);
      if (mode === undefined || !agent || agent.off || !deps.view(mode)) return { refused: notQueued("agent_off", name.name) };
      const lane = laneOf(name.name, tell.from);
      const since = dayStart(now());
      if ((await store.laneTurnsSince(lane, since)) >= name.limits.perDay) return { refused: notQueued("per_day", name.name) };
      if (name.limits.dayTokens > 0 && (await store.nameTokensSince(name.name, since)) >= name.limits.dayTokens) return { refused: notQueued("day_tokens", name.name) };
      if (name.limits.dayCost > 0 && (await store.nameCostSince(name.name, since)) * 100 >= name.limits.dayCost) return { refused: notQueued("day_cost", name.name) };
      const { turn } = await store.queueTurn({ kind: "tell", name: name.name, mode, player: tell.from, lane, tell: tell.n, text: tell.text, asked: true }, iso());
      return { turn };
    },

    wake,

    async decided(a) {
      if (a.turn === undefined) return { skipped: "no_name" };
      const store = await deps.store();
      const asked = await store.getTurn(a.turn);
      if (!asked) return { skipped: "no_name" };
      const what = a.ticket !== undefined ? `the plan of ticket ${a.ticket}` : `the call ${a.tool}`;
      const how =
        a.state === "refused"
          ? `refused it${a.result ? `: ${a.result}` : ""}. It was not done and will not be.`
          : a.state === "failed"
            ? `approved it, and it failed: ${a.result ?? "no reason given"}.`
            : a.ticket !== undefined
              ? `approved it. Nothing has run yet: make its calls with ticket action=act ticket=${a.ticket}, one at a time, then read again and ask the player whether it is fixed.`
              : `approved it, and it ran. It answered: ${a.result ?? ""}`;
      return wake({
        kind: "decided",
        mode: asked.mode,
        player: asked.player,
        source: `approval:${a.id}`,
        about: `approval ${a.id}`,
        text: `(decided ${a.id}) This is not a tell. You asked for approval ${a.id} (${what}) in turn ${asked.n}. ${a.decidedBy ?? "A person"} ${how}`.slice(0, 2000),
        of: { name: asked.name, mode: asked.mode, player: asked.player, lane: asked.lane, quiet: asked.quiet, asked: asked.asked },
      });
    },

    async claim() {
      const store = await deps.store();
      const at = now();
      const all = await names();
      // Which turns may run now: their name's agent is on, and the runner may run the role they run as.
      const agents = new Map<string, AgentIdentity | undefined>();
      for (const n of all) if (!agents.has(n.mode)) agents.set(n.mode, await deps.agentOf(n.mode).catch(() => undefined));
      const agentOfTurn = (q: Pick<Turn, "name" | "mode">) => (deps.view(q.mode) ? agents.get(agentModeOf(all, q)) : undefined);
      const token = newTurnToken();
      const t = await store.claimTurn({
        now: new Date(at).toISOString(),
        running: TURNS_RUNNING_MAX,
        tokenHash: turnTokenHash(token),
        expires: (q) => new Date(at + (findName(all, q.name)?.limits ?? limitsOf(undefined)).seconds * 1000 + TURN_TOKEN_GRACE_MS).toISOString(),
        agent: (q) => agentOfTurn(q)?.id,
        may: (q) => {
          const a = agentOfTurn(q);
          return a !== undefined && !a.off && at - Date.parse(q.created) <= TURN_WAIT_MS;
        },
      });
      if (!t) return undefined;
      const name = findName(all, t.name);
      const limits = name?.limits ?? limitsOf(undefined);
      // The player's conversation with the name (issue #217): the runner keeps it as a Strands session, whose rows are here.
      // A player back after the name's hours away has the earlier turns summarised first, and is greeted again.
      const session = sessionIdOf(t.name, t.player, await store.sessionRulesRevision());
      const kept = (await store.sessions({ player: characterKey(t.player), name: characterKey(t.name) }).catch(() => [])).find((r) => r.session === session && r.agent === t.mode);
      const returning = kept !== undefined && limits.idleHours > 0 && at - Date.parse(kept.updated) > limits.idleHours * 3_600_000;
      // A conversation that starts opens with the name's greeting, which also tells the player it was heard.
      const fresh = kept === undefined || returning;
      if (t.kind === "tell" && fresh && name?.greeting) await told(t.name, t.player, name.greeting);
      // A turn the game started says nothing to the player while it works.
      const stop = t.quiet ? () => undefined : startWorkingNotices({
        name: t.player,
        ackAfterMs: deps.notices?.ackAfterMs ?? 6000,
        ackText: ACK_TEXT,
        stillWorkingMs: deps.notices?.stillWorkingMs ?? 45_000,
        stillWorkingText: STILL_TEXT,
        send: (text) => deps.sendTell(t.name, t.player, text),
        now,
        ...(deps.notices?.setTimer ? { setTimer: deps.notices.setTimer } : {}),
        ...(deps.notices?.clearTimer ? { clearTimer: deps.notices.clearTimer } : {}),
        onError: () => undefined,
      });
      notices.set(t.n, stop);
      const agent = agentOfTurn(t);
      const ran = await ranWith(store, t);
      const where = deps.where ? ((await deps.where(t.player).catch(() => undefined)) ?? null) : undefined;
      const aside = t.kind === "tell" && deps.aside ? await deps.aside(t.player, t.mode).catch(() => undefined) : undefined;
      // What this name keeps about the player (issue #217): given every turn, so the model need not call notes to read them.
      const notes = await store.playerNotes({ player: t.player.toLowerCase(), name: t.name.toLowerCase() }).catch(() => []);
      // The player's open tickets, from the store, for the mode that works them (#410): nothing when they have none.
      const tickets = deps.tickets?.(t.mode) ? openTicketsBlock(t.player, await store.tickets({ open: true, player: t.player.toLowerCase(), limit: TURN_TICKETS_MAX }).catch(() => [])) : undefined;
      // What the turn is told of its tools is what its agent is offered now: a tool switched off is in none of it (#427).
      const modeView = deps.view(t.mode);
      const view = modeView && await offeredNow(modeView, { asker: t.player, asked: t.asked, team: t.asked && onList(name, t.player) });
      // The fixed part first, the same for every player of the name; this turn's own part after it (issue #286).
      const parts = turnParts({
        header:
          t.kind === "tell"
            ? turnHeader({ name: t.name, player: t.player, limits, ...(where === undefined ? {} : { where }), ...(aside ? { aside } : {}) })
            : eventHeader({ name: t.name, player: t.player, kind: t.kind, quiet: t.quiet, limits }),
        instructions: view?.instructions,
        turnLimits: view?.turnLimits,
        prompt: ran.text,
        lessons: ran.general,
        ...(tickets ? { tickets } : {}),
        notes: notesBlock(t.player, notes),
      });
      // What this turn was told for itself is kept with it (#436), so a person can read on the Turns page what the model
      // was given for this answer: the open tickets, the notes, where the player stood. No key or token is in it.
      await store.keepTurnGiven(t.n, keptGiven(parts.turn)).catch(() => undefined);
      return {
        n: t.n,
        kind: t.kind,
        name: t.name,
        mode: t.mode,
        // the agent it belongs to (#328): the Studio runs it on that agent's model. A words-only Game Master name's turn
        // runs as the narrator's role and is the Game Master's.
        agentMode: agentModeOf(all, t),
        player: t.player,
        text: t.text,
        session: { id: session, agent: t.mode, keepTurns: limits.keepTurns, summariseAfter: limits.summariseAfter, returning },
        system: `${parts.fixed}\n\n${parts.turn}`,
        parts,
        clock: clockOf((view?.tools ?? []).map((tool) => tool.name)),
        prompt: ran.words,
        lessons: ran.given,
        toolLessons: ran.tools,
        looks: deps.looks ? (view?.tools ?? []).map((tool) => tool.name).filter((tool) => deps.looks?.(tool) === true) : [],
        token,
        limits,
        ...(agent ? { agent: agent.name } : {}),
      };
    },

    async open(token) {
      const store = await deps.store();
      const t = await store.turnByToken(turnTokenHash(token));
      if (!t) return undefined;
      if (t.expires && Date.parse(t.expires) < now()) {
        await close(t, "timed_out", "its time ran out");
        return undefined;
      }
      const agent = await deps.agentOf(agentModeOf(await names(), t)).catch(() => undefined);
      if (agent?.off) return { refused: offText(agent.name) };
      const view = deps.view(t.mode);
      if (!view) return undefined;
      const limits = await limitsFor(t.name);
      // Who the turn is for, and whether that player asked for it (#510): only a turn a tell started, or an answer or a
      // decision that continues one, makes a request. On the team: the told name lists them; the game's admins are asked
      // through the roles' context on the call that needs it. Never what the name's access is.
      const turnOf = { asker: t.player, turn: t.n, asked: t.asked };
      const team = t.asked && onList(findName(await names(), t.name), t.player);
      const options: McpOptions = {
        ...view,
        // Every call of the turn is counted by the service, and the one over the limit ends it.
        limits: async (tool, args, signal, by) => {
          const calls = await store.countTurnCall(t.n);
          if (calls === undefined) return `turn ${t.n} has ended: nothing more is done in it`;
          if (calls > limits.calls) {
            const now = (await store.getTurn(t.n)) ?? t;
            await close(now, "over_limit", `it made more than its ${limits.calls} tool calls`);
            return `turn ${t.n} has made its ${limits.calls} tool calls, and it is over: this call was not made`;
          }
          return view.limits?.(tool, args, signal, { ...by, ...turnOf, team });
        },
      };
      return { ...(agent ? { agent: { id: agent.id, name: agent.name } } : {}), options, ...turnOf };
    },

    async report(n, r) {
      const store = await deps.store();
      const t = await store.getTurn(n);
      if (!t || t.state !== "running") return t;
      quiet(n);
      const reply = (r.reply ?? "").trim().slice(0, REPLY_MAX);
      const tokens = {
        ...(r.tokensIn !== undefined ? { tokensIn: r.tokensIn } : {}),
        ...(r.tokensOut !== undefined ? { tokensOut: r.tokensOut } : {}),
        ...(r.tokensCached !== undefined ? { tokensCached: r.tokensCached } : {}),
        ...(r.model ? { model: r.model.slice(0, 120) } : {}),
        ...(r.cost !== undefined ? { cost: r.cost } : {}),
      };
      const state = r.state === "done" && !reply ? "failed" : r.state;
      const why = (r.why ?? (state === "done" ? "the model answered" : state === "failed" && r.state === "done" ? "the model answered nothing" : "")).slice(0, 300);
      // The end is written first: a turn a person stopped meanwhile is not answered.
      if (!(await store.endTurn(n, { state, now: iso(), why, ...(reply ? { reply } : {}), ...tokens }))) return store.getTurn(n);
      // A turn the game started: its answer is its note on the Turns page, and nothing is sent.
      if (t.quiet) return store.getTurn(n);
      if (state === "done") {
        const on = await (deps.online?.(t.player) ?? Promise.resolve(undefined)).catch(() => undefined);
        if (on === false) await store.turnUndelivered(n, `${t.player} was offline when the answer was ready`, iso());
        else if (!(await told(t.name, t.player, reply))) await store.turnUndelivered(n, `the game did not take the answer for ${t.player}`, iso());
      } else {
        const say = endNotice(state, t.name);
        if (say) await told(t.name, t.player, say);
      }
      return store.getTurn(n);
    },

    async get(n) {
      return (await deps.store()).getTurn(n);
    },

    async stop(n, by) {
      const store = await deps.store();
      const t = await store.getTurn(n);
      if (!t) return undefined;
      if (t.state === "queued" || t.state === "running") await close(t, "stopped", `stopped by ${by}`, by);
      return store.getTurn(n);
    },

    async stopAll(by, why, mode) {
      const store = await deps.store();
      let count = 0;
      const all = mode === undefined ? [] : await names();
      for (const state of ["running", "queued"] as const) {
        for (const t of await store.turns({ state, limit: 1000 })) {
          if (mode !== undefined && agentModeOf(all, t) !== mode) continue;
          if (await close(t, "stopped", why, by)) count += 1;
        }
      }
      return count;
    },

    async recover() {
      const store = await deps.store();
      let count = 0;
      for (const t of await store.turns({ state: "running", limit: 1000 })) {
        if (await close(t, "interrupted", "the service stopped while it ran. It is not run again: it may have changed the game")) count += 1;
      }
      return count;
    },

    async sweep() {
      const store = await deps.store();
      const at = now();
      for (const t of await store.turns({ state: "queued", limit: 1000 })) {
        // Nobody claimed it in time (no runner, or its agent was off): the player has moved on, and is not answered.
        if (at - Date.parse(t.created) > TURN_WAIT_MS) await store.endTurn(t.n, { state: "expired", now: iso(), why: "nothing claimed it within ten minutes: is the Studio service's runner up, and the mode's agent on?" });
      }
      for (const t of await store.turns({ state: "running", limit: 1000 })) {
        if (t.expires && Date.parse(t.expires) < at) await close(t, "timed_out", "its time ran out before the runner reported an end");
      }
      await store.forgetTurns(new Date(at - TURN_KEEP_DAYS * 86_400_000).toISOString());
      // A kept conversation nobody used for its name's days is forgotten (issue #217); any older than the keeping rule, whatever its name.
      for (const n of await names()) await store.forgetSessions({ name: n.name.toLowerCase(), before: new Date(at - n.limits.keepDays * 86_400_000).toISOString() });
      await store.forgetSessions({ before: new Date(at - TURN_KEEP_DAYS * 86_400_000).toISOString() });
    },
  };
}

// ------------------------------------------------------------ the runner's routes

/** Where the runner asks for work. Not under /api (the operator's): the runner signs in with the secret the two services share. */
export const RUNNER_PATH = "/runner";

/** The Studio's jobs, by the id its Settings page uses (apps/studio/src/studio/models.py, JOBS). */
export const STUDIO_JOBS = ["chat", "story", "arc", "suggest", "voice", "answer", "news", "review"] as const;
export type StudioJob = (typeof STUDIO_JOBS)[number];

/**
 * Which of the Studio's jobs this instance has, from the parts it has (issue #297): the authoring jobs (the chat, a
 * story, an arc, and a suggestion for one field of a form) need a mode named author, the review job one named
 * reviewer, a character's voice and the news the service's address for each, and answering a player only the turn
 * desk, which every instance has. Never from the driver's name.
 */
export function studioJobs(parts: { modes: readonly string[]; voice: boolean; news: boolean }): StudioJob[] {
  const author = parts.modes.includes("author");
  return STUDIO_JOBS.filter((job) => (job === "chat" || job === "story" || job === "arc" || job === "suggest" ? author : job === "review" ? parts.modes.includes("reviewer") : job === "voice" ? parts.voice : job === "news" ? parts.news : true));
}
const BODY_MAX = 64 * 1024;

function reply(res: ServerResponse, status: number, body: unknown): true {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }).end(JSON.stringify(body));
  return true;
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > BODY_MAX) throw new Error("too large");
    parts.push(chunk as Buffer);
  }
  const v: unknown = JSON.parse(Buffer.concat(parts).toString("utf8") || "{}");
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error("not an object");
  return v as Record<string, unknown>;
}

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The bytes of a request, refused above `max`: undefined then. */
async function rawBody(req: IncomingMessage, max: number): Promise<Buffer | undefined> {
  let size = 0;
  const parts: Buffer[] = [];
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > max) return undefined;
    parts.push(chunk as Buffer);
  }
  return Buffer.concat(parts);
}

/**
 * `/runner/sessions/blob?key=…` (GET the bytes, PUT them, DELETE them) and `?prefix=…` (GET the keys):
 * Strands' `Storage` protocol over HTTP. Only keys under `session/<a session id the service makes>/`.
 */
async function sessionBlob(req: IncomingMessage, res: ServerResponse, store: Store, now: string): Promise<true> {
  const q = new URL(req.url ?? "/", "http://runner").searchParams;
  const prefix = q.get("prefix");
  if (prefix !== null) {
    if (req.method !== "GET") return reply(res, 405, { error: "a prefix is listed with GET" });
    if (!sessionOfPrefix(prefix)) return reply(res, 400, { error: "prefix: session/<conversation id>/ and below" });
    return reply(res, 200, { keys: await store.sessionKeys(prefix) });
  }
  const key = q.get("key") ?? "";
  const session = sessionOfKey(key);
  if (!session) return reply(res, 400, { error: "key: under session/<conversation id>/, in plain path segments" });
  if (req.method === "GET") {
    const data = await store.getSessionBlob(key);
    if (data === undefined) return reply(res, 404, { error: "no such key" });
    res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-store" }).end(Buffer.from(data, "utf8"));
    return true;
  }
  if (req.method === "DELETE") {
    await store.deleteSessionBlob(key);
    res.writeHead(204).end();
    return true;
  }
  if (req.method === "PUT") {
    const bytes = await rawBody(req, SESSION_BLOB_MAX);
    if (!bytes) return reply(res, 413, { error: `a kept conversation is at most ${SESSION_BLOB_MAX.toLocaleString("en")} bytes: this one was not kept` });
    let data: string;
    try {
      data = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return reply(res, 400, { error: "a kept conversation is text (UTF-8)" });
    }
    const who = sessionParts(session) as { name: string; player: string };
    await store.putSessionBlob({ key, session, name: who.name, player: who.player, agent: agentOfKey(key) ?? "", data }, now);
    res.writeHead(204).end();
    return true;
  }
  return reply(res, 405, { error: "method not allowed" });
}

/**
 * The runner's routes: `POST /runner/claim` (the next turn, or 204), `GET /runner/turns/<n>` (its
 * state, so the runner learns of a Stop between two calls), `POST /runner/turns/<n>/end` (how it
 * ended). `secret`: what the runner must send as its bearer token, the key the Studio already holds
 * (the author mode's); undefined: the runner cannot be served, and each route says why.
 */
export function runnerRoutes(
  desk: TurnDesk,
  secret: string | undefined,
  more: {
    prompt?: (slot: string) => Promise<{ version: number; text: string } | undefined>;
    lessons?: (slot: string) => Promise<Array<{ n: number; text: string }>>;
    /** The store a player's kept conversations are written to (issue #217): the bytes of the Studio's Strands storage. */
    sessions?: () => Promise<Store>;
    /** The review job's runs (#144, slice 7): the Studio claims one and says how it ended. */
    reviews?: ReviewDesk;
    /** The Studio's jobs this instance has (studioJobs): the Studio connects its authoring agent only when it has them (#297). */
    jobs?: readonly StudioJob[];
  } = {},
): (req: IncomingMessage, res: ServerResponse, path: string) => Promise<boolean> {
  return async (req, res, path) => {
    if (path !== RUNNER_PATH && !path.startsWith(`${RUNNER_PATH}/`)) return false;
    if (!secret) return reply(res, 503, { error: "this service has no key for the Studio's runner: set SWG_MCP_RUNNER_KEY (STUDIO_RUNNER_KEY on the Studio), or SWG_MCP_TOKEN_AUTHOR" });
    if (!timingSafeEqual(digest(req.headers.authorization ?? ""), digest(`Bearer ${secret}`))) return reply(res, 401, { error: "the runner signs in with its own key (SWG_MCP_RUNNER_KEY), or with the author token while none is set" });
    // Which of the Studio's jobs this service has: unset, every job (a service from before #297 said nothing).
    if (path === `${RUNNER_PATH}/jobs` && req.method === "GET") return reply(res, 200, { jobs: more.jobs ?? STUDIO_JOBS });
    if (path === `${RUNNER_PATH}/claim` && req.method === "POST") {
      const t = await desk.claim();
      if (!t) {
        res.writeHead(204).end();
        return true;
      }
      return reply(res, 200, { turn: t });
    }
    // A player's kept conversation (issue #217): the Studio's Strands storage reads, writes, lists and deletes its bytes here.
    if (path === `${RUNNER_PATH}/sessions/blob`) {
      if (!more.sessions) return reply(res, 404, { error: "this service keeps no conversations" });
      return sessionBlob(req, res, await more.sessions(), new Date().toISOString());
    }
    // The live prompt of one of the Studio's jobs (issue #144): its version and text, or nothing for the built-in one.
    const slot = /^\/runner\/prompt\/(job)\/([a-z]{1,20})$/.exec(path);
    if (slot && req.method === "GET") {
      if (!more.prompt) return reply(res, 404, { error: "this service keeps no prompts" });
      const name = `${slot[1]}:${slot[2]}`;
      const live = await more.prompt(name);
      // and the lessons of its scope, oldest first: each counted as given to this run
      const lessons = (await more.lessons?.(name)) ?? [];
      return reply(res, 200, { slot: name, ...(live ? { version: live.version, text: live.text } : { version: null }), lessons });
    }
    // The review job (#144, slice 7): the oldest queued run, with its token, and how a run ended.
    if (path.startsWith(`${RUNNER_PATH}/reviews`)) {
      if (!more.reviews) return reply(res, 404, { error: "this service keeps no reviews" });
      if (path === `${RUNNER_PATH}/reviews/claim` && req.method === "POST") {
        const b = (await body(req).catch(() => undefined)) ?? {};
        const lessons = Array.isArray(b.lessons) ? b.lessons.map(Number).filter((n: number) => Number.isInteger(n)) : undefined;
        const run = await more.reviews.claim({ ...(typeof b.prompt === "string" ? { prompt: b.prompt.slice(0, 200) } : {}), ...(lessons ? { lessons } : {}), ...(typeof b.server === "string" ? { server: b.server } : {}) });
        if (!run) {
          res.writeHead(204).end();
          return true;
        }
        return reply(res, 200, { review: run });
      }
      const r = /^\/runner\/reviews\/(\d{1,12})(\/end)?$/.exec(path);
      if (!r) return reply(res, 404, { error: "no such route of the runner" });
      const n = Number(r[1]);
      if (!r[2] && req.method === "GET") {
        const run = await more.reviews.get(n);
        return run ? reply(res, 200, { n, state: run.state }) : reply(res, 404, { error: `no review ${n}` });
      }
      if (r[2] && req.method === "POST") {
        const b = await body(req).catch(() => undefined);
        const ends = ["done", "failed", "timed_out"] as const;
        if (!b || typeof b.state !== "string" || !(ends as readonly string[]).includes(b.state)) return reply(res, 400, { error: `state: one of ${ends.join(", ")}` });
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
        const run = await more.reviews.report(n, {
          state: b.state as (typeof ends)[number],
          ...(typeof b.summary === "string" ? { summary: b.summary } : {}),
          ...(num(b.tokensIn) !== undefined ? { tokensIn: num(b.tokensIn) } : {}),
          ...(num(b.tokensOut) !== undefined ? { tokensOut: num(b.tokensOut) } : {}),
          ...(typeof b.model === "string" ? { model: b.model.slice(0, 200) } : {}),
          ...(typeof b.cost === "number" && Number.isFinite(b.cost) && b.cost >= 0 ? { cost: b.cost } : {}),
        });
        return run ? reply(res, 200, { n, state: run.state }) : reply(res, 404, { error: `no review ${n}` });
      }
      return reply(res, 405, { error: "method not allowed" });
    }
    const one = /^\/runner\/turns\/(\d{1,12})(\/end)?$/.exec(path);
    if (!one) return reply(res, 404, { error: "no such route of the runner" });
    const n = Number(one[1]);
    if (!one[2] && req.method === "GET") {
      const t = await desk.get(n);
      return t ? reply(res, 200, { n, state: t.state }) : reply(res, 404, { error: `no turn ${n}` });
    }
    if (one[2] && req.method === "POST") {
      const b = await body(req).catch(() => undefined);
      if (!b || typeof b.state !== "string" || !(RUNNER_ENDS as readonly string[]).includes(b.state)) return reply(res, 400, { error: `state: one of ${RUNNER_ENDS.join(", ")}` });
      const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : undefined);
      const str = (v: unknown) => (typeof v === "string" ? v : undefined);
      const r: TurnReport = { state: b.state as RunnerEnd };
      if (str(b.reply) !== undefined) r.reply = str(b.reply);
      if (str(b.why) !== undefined) r.why = str(b.why);
      if (num(b.tokensIn) !== undefined) r.tokensIn = num(b.tokensIn);
      if (num(b.tokensOut) !== undefined) r.tokensOut = num(b.tokensOut);
      if (num(b.tokensCached) !== undefined) r.tokensCached = num(b.tokensCached);
      if (str(b.model) !== undefined) r.model = str(b.model);
      if (typeof b.cost === "number" && Number.isFinite(b.cost) && b.cost >= 0) r.cost = b.cost;
      const t = await desk.report(n, r);
      return t ? reply(res, 200, { n, state: t.state }) : reply(res, 404, { error: `no turn ${n}` });
    }
    return reply(res, 405, { error: "method not allowed" });
  };
}
