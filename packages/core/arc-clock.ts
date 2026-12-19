/**
 * The schedule at work: the part of the service's one-minute clock that starts, expires and misses
 * arcs by the schedule a person approved and armed (issue #191). No model and no agent is asked:
 * the decisions are `mayStart` and `mustEnd` (schedule.ts) on the facts of the minute, and a start
 * goes through `startArc`, the same function a person's start uses.
 *
 * Every state is in the store: the arc's place on the roadmap (`arc_schedule`), the run, the
 * settings (on or off, how many at once, held by Stop everything). A restart loses nothing: the
 * next tick does what was due and says how late it was.
 */
import { phasesOf, queuePayouts, tickArcs, type ArcMove, type ArcPhase } from "./arc.js";
import { patternOf, patternText } from "./pattern.js";
import type { GameFacts } from "./arc.js";
import { arcBudgetLine, arcCost, fmt, UnpricedLoot, type LootWorth } from "./budget.js";
import { dateWords, type Facts, type RunFact } from "./conditions.js";
import { inForce, whenOf, windows } from "./when.js";
import { arcPlanet, headlineFrom, postNews, type NewsOptions } from "./news.js";
import { holdNow, mayStart, mustEnd, nextSince, runFacts, scheduleOf, type Schedule } from "./schedule.js";
import { nextYear, yearlyDeclinedKey, yearlyKey, yearOn } from "./yearly.js";
import type { ArcRun, ArcSchedule, Content, Store, StoredSetting } from "./store.js";
import { parseOff, switchedOff, ZONES_OFF_KEY } from "./zones.js";

/** The setting that switches the schedule off ("off"); absent or anything else: on. */
export const SCHEDULE_ON_KEY = "arcSchedule";
/** The setting that shows the game's countdown bar in a phase's last hour ("on"); absent or anything else: off (#396). */
export const PHASE_BAR_KEY = "arcPhaseBar";
/** The setting of how many arcs the schedule runs at once. */
export const ARCS_AT_ONCE_KEY = "arcsAtOnce";
/** Set by Stop everything: while it is there the schedule starts, expires and misses nothing. */
export const SCHEDULE_HELD_KEY = "arcs:schedule_held";
export const ARCS_AT_ONCE_DEFAULT = 2;
export const ARCS_AT_ONCE_MAX = 20;
/** When the schedule last ran (key-value table): a gap since then is time it did not run. */
const LAST_RUN_KEY = "arcs:schedule_ran";
/** A start or an expiry this much after its date says how late it is. */
const LATE_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Since when a run's hold rule has held (fewer online, or back again), by arc: the key-value table, so a restart keeps the count. */
const HOLD_SINCE_KEY = (arc: string) => `arcs:hold_since:${arc}`;
/** Who a run is suspended by when its hold rule holds it: only the rule releases what the rule held. */
export const HELD_BY_RULE = "rule";

/** A stored "since when" record: each timed requirement's start in ms; empty when it cannot be read. */
export function sinceOf(raw: string | undefined): Record<string, number> {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1])));
  } catch {
    return {};
  }
}

/** The schedule's settings as they stand. */
export interface ScheduleSettings {
  on: boolean;
  /** The countdown bar of a phase's last hour is shown to the characters of its ledger who are online (#396). Off unless a person switched it on. */
  bar: boolean;
  atOnce: number;
  /** Who switched it, when: undefined while it was never switched. */
  onBy?: string;
  onSince?: string;
  /** Held by Stop everything (or an agent's stop a person approved): why, by whom, since when. */
  held?: { why: string; by: string; since: string };
}

/** The schedule's settings, from the store's settings. */
export function scheduleSettings(saved: Readonly<Record<string, StoredSetting>>): ScheduleSettings {
  const on = saved[SCHEDULE_ON_KEY];
  const many = Number(saved[ARCS_AT_ONCE_KEY]?.value);
  const held = saved[SCHEDULE_HELD_KEY];
  let why = "";
  try {
    const v = JSON.parse(held?.value ?? "{}") as { why?: unknown };
    why = typeof v.why === "string" ? v.why : "";
  } catch {
    why = held?.value ?? "";
  }
  return {
    on: on?.value !== "off",
    bar: saved[PHASE_BAR_KEY]?.value === "on",
    atOnce: Number.isInteger(many) && many >= 1 && many <= ARCS_AT_ONCE_MAX ? many : ARCS_AT_ONCE_DEFAULT,
    ...(on ? { onBy: on.by, onSince: on.updated } : {}),
    ...(held ? { held: { why: why || "Stop everything", by: held.by, since: held.updated } } : {}),
  };
}

/** The value Stop everything keeps under SCHEDULE_HELD_KEY. */
export const heldValue = (why: string) => JSON.stringify({ why: why.trim().slice(0, 300) });

/** A length of time in words: "3 h 12 min", "2 d 4 h", "5 min". */
export function lateWords(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h${min % 60 ? ` ${min % 60} min` : ""}`;
  return `${Math.floor(h / 24)} d${h % 24 ? ` ${h % 24} h` : ""}`;
}

const zoneOf = (w: NonNullable<ArcPhase["world"]>[number]): string | undefined => (w.kind === "gcw" && w.region ? undefined : w.planet);

/**
 * Why this arc cannot be started now, as one sentence for a person or an agent; undefined when it
 * can. The same checks for a person's start, an agent's, and the schedule's: it runs once, it is
 * approved, it has phases, it needs no zone a person switched off, and its phases do not pay one
 * character more than an arc's budget. Asked of the store, not of the game.
 */
export async function startProblem(store: Store, arc: Content, budgetArc: number, worth?: LootWorth): Promise<string | undefined> {
  const run = await store.getArcRun(arc.id);
  if (run) return `arc ${arc.id} was already started (${run.state}). An arc runs once: write a new arc to run the story again.`;
  const place = await store.getArcSchedule(arc.id);
  if (place?.state === "missed") return `arc ${arc.id} was missed (${place.status}). An arc runs once, and a missed one is kept as what happened: write it again as a new draft to run it`;
  if (arc.state !== "approved" && arc.state !== "active") return `arc ${arc.id} is ${arc.state}: a person approves it on the Server lore page before it can start`;
  const pattern = patternOf(arc);
  if (pattern) return `arc ${arc.id} is a pattern, and a pattern is never started itself: ${patternText(pattern)}, with its slots filled from the resource report. Approve and start that draft instead.`;
  const phases = phasesOf(arc);
  if (!phases.length) return `arc ${arc.id} has no phases that can run (data.phases)`;
  const offNow = parseOff(await store.kvGet(ZONES_OFF_KEY));
  const off = [...new Set(phases.flatMap((ph) => (ph.world ?? []).map(zoneOf)))].filter((z): z is string => !!z && offNow.includes(z));
  if (off.length) return `arc ${arc.id} cannot start: ${off.map(switchedOff).join(". ")}. Switch the zone on again (World page, Zones), or take those changes out of the arc.`;
  // a loot reward's worth not read (#392): nothing starts on a guess; it waits until the game says it
  let cost: number;
  try {
    cost = arcCost(phases, worth);
  } catch (e) {
    if (e instanceof UnpricedLoot) return `arc ${arc.id} cannot start: ${e.message}`;
    throw e;
  }
  if (cost > budgetArc) {
    return `arc ${arc.id} cannot start: its phases pay ${fmt(cost)} credits' worth to one character who takes part in all of them, which is more than the budget of an arc (${fmt(budgetArc)}, the setting budgetArc)`;
  }
  return undefined;
}

/**
 * Start an arc at its first phase, after `startProblem` found nothing: the run first (one per arc:
 * a second start fails on its key), the log, the content active, the news. The world changes are
 * placed by whoever calls (syncWorld). Answers the budget line, when the arc pays anything.
 */
export async function startArc(store: Store, arc: Content, o: { now: string; by: string; budgetArc: number; news?: NewsOptions; log?: string; worth?: LootWorth }): Promise<string | undefined> {
  const phases = phasesOf(arc);
  await store.startArcRun(arc.id, o.now);
  await store.addArcLog(arc.id, "started", o.log ?? `the arc began with phase 1 of ${phases.length} "${phases[0]?.title}"`, o.now);
  if (arc.state !== "active") await store.setContentState(arc.id, "active", o.by, o.now);
  try {
    await postNews(store, headlineFrom({ what: "arc_started", arc: arc.id, title: arc.title, phase: phases[0]?.title ?? "" }, true), arcPlanet(phases, arc.scope), o.now);
  } catch (e) {
    // the news is not worth an arc that cannot start: the log says it started
    console.error(`[swg-gamemaster] the news of arc ${arc.id} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  const pays = arcBudgetLine(phases, o.budgetArc, o.worth);
  if (pays) await store.addArcLog(arc.id, "budget", pays, o.now);
  return pays;
}

/**
 * An arc that ran past its end by date, its most days, or its event: it ends now, in whatever phase.
 * Those in the ledger of the phase in progress are paid as if it had ended on time (its budget still
 * holds). It has no outcome: an arc that follows it on `expired` may start.
 */
export async function expireArc(store: Store, arc: Content, run: ArcRun, cause: "expired" | "event", why: string, now: string, o: { news?: NewsOptions; late?: string } = {}): Promise<ArcMove> {
  const phases = phasesOf(arc);
  await queuePayouts(store, arc, run, phases, now);
  try {
    await postNews(store, headlineFrom({ what: "arc_expired", arc: arc.id, title: arc.title }, o.news?.names !== false), arcPlanet(phases, arc.scope), now);
  } catch (e) {
    console.error(`[swg-gamemaster] the news of arc ${arc.id} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
  await store.updateArcRun(arc.id, { state: "ended", ended: now, endCause: cause }, now);
  await store.addArcLog(arc.id, "expired", `the arc expired in phase ${run.phase + 1} "${phases[run.phase]?.title ?? ""}": ${why}${o.late ?? ""}`, now);
  if (arc.state !== "ended") await store.setContentState(arc.id, "ended", "clock", now);
  return { arc: arc.id, title: arc.title, what: "ended", text: `"${arc.title}" expired: ${why}` };
}

/** What the clock needs from the driver. */
export interface ClockDeps {
  /** The budget of an arc; Infinity while the ruleset's reward caps and budgets are off (`arcBudgetNow`). */
  budgetArc: number;
  news?: NewsOptions;
  /** Is the game answering? Asked once a minute, and only when an armed arc may start. */
  gameUp: () => Promise<boolean>;
  /** An arc was started by its schedule: place its world changes. */
  started?: (arc: string) => void;
  /** The resource report's newest reading, for a phase that ends on a fact of the game (#172). */
  facts?: GameFacts;
  /**
   * How many characters are online now; undefined when it cannot be said. Asked at most once a
   * minute, and only when an armed arc in its window needs players, or a running arc has a hold rule.
   * Unset: never known, and an arc that needs players waits.
   */
  online?: () => Promise<number | undefined>;
  /**
   * Why this arc must not start now under the rules in force (an arc whose creatures drop their own loot, under
   * Official); undefined when it may. Asked after `startProblem`, before anything is started or posted.
   */
  cannotStart?: (arc: Content) => Promise<string | undefined>;
  /**
   * What one roll of each loot table the arc's phases pay is worth at most (#392), read from the game's tables by the
   * driver; a sentence when a table cannot be checked now (the arc waits). Unset: loot is counted unpriced (budget.ts).
   */
  lootWorth?: (arc: Content) => Promise<LootWorth | string>;
}

/** The facts of this minute, as the conditions read them. */
async function factsNow(store: Store, nowMs: number): Promise<{ facts: Facts; contents: Map<string, Content> }> {
  const arcs = await store.listContent({ kind: "arc" });
  const events = await store.listContent({ kind: "event" });
  const contents = new Map([...arcs, ...events].map((c) => [c.id, c]));
  const running = events.filter((c) => inForce(c, nowMs).state === "in_force");
  return {
    contents,
    facts: { now: nowMs, runs: runFacts(await store.listArcRuns()), eventsInForce: new Set(running.map((e) => e.id)), titles: new Map([...contents.values()].map((c) => [c.id, c.title])) },
  };
}

/** When the end that was met was due (ms): its end by date, its most days, or its event's end. */
function endDue(s: Schedule, self: RunFact, contents: ReadonlyMap<string, Content>, cause: "expired" | "event", nowMs: number): number | undefined {
  if (cause === "event") {
    // the end of the event's last window: its `ends`, or, for one that comes back every year, this year's
    const event = s.during ? contents.get(s.during) : undefined;
    const when = event ? whenOf(event).when : undefined;
    const ended = (when ? windows(when, 0, nowMs) : []).flatMap((x) => (x.to !== undefined && x.to <= nowMs ? [x.to] : []));
    return ended.length ? Math.max(...ended) : undefined;
  }
  if (s.endBy && Date.parse(s.endBy) <= nowMs) return Date.parse(s.endBy);
  return s.maxDays ? Date.parse(self.started) + s.maxDays * DAY_MS : undefined;
}

/** When an arc that may start now could first have started: its not before, or the end of an arc it follows and its days after. */
function startDue(s: Schedule, f: Facts): number | undefined {
  const times = [s.notBefore ? Date.parse(s.notBefore) : Number.NaN];
  for (const fl of s.follows ?? []) {
    const ended = fl.arc.map((a) => Date.parse(f.runs.get(a)?.ended ?? "")).filter((t) => !Number.isNaN(t));
    if (ended.length) times.push(Math.min(...ended) + (fl.afterDays ?? 0) * DAY_MS);
  }
  const known = times.filter((t) => !Number.isNaN(t));
  return known.length ? Math.max(...known) : undefined;
}

/** A schedule's place, moved: written only when something in it changed, so nothing grows every minute. */
async function put(store: Store, was: ArcSchedule, change: Partial<ArcSchedule>, now: string): Promise<ArcSchedule> {
  const next = { ...was, ...change };
  if (next.state === was.state && next.status === was.status && next.metSince === was.metSince) return was;
  await store.putArcSchedule({ ...next, updated: now });
  return next;
}

/** One thing the schedule did this minute. */
export interface ScheduleMove {
  arc: string;
  title: string;
  what: "started" | "expired" | "missed" | "disarmed" | "held" | "released" | "drafted";
  text: string;
}

/**
 * The arcs' part of the clock, every minute, in this order so that an arc that follows another can
 * start in the minute the other ends:
 *
 * 1. ends: a running, paused or held run past its end by, its most days, or its event expires;
 * 2. holds: a running arc whose hold rule holds (too few online for its minutes) is suspended by the
 *    rule, and released when they are back for as long; a person's pause and Stop everything are not;
 * 3. the phases (`tickArcs`): on time or count, as before;
 * 4. starts: armed arcs, the earliest not before first, then the one armed first, up to the limit
 *    of arcs at once, while the game answers;
 * 5. missed: armed arcs whose window closed, or whose followed arc ended another way.
 *
 * While the schedule is switched off or held by Stop everything, only step 3 runs: running arcs keep
 * their phases, and nothing starts, expires or is missed. What was due meanwhile is judged at the
 * next tick after it runs again, and its log says how late.
 */
export async function clockArcs(store: Store, nowMs: number, deps: ClockDeps): Promise<{ moves: ArcMove[]; schedule: ScheduleMove[] }> {
  const now = new Date(nowMs).toISOString();
  const settings = scheduleSettings(await store.settings());
  const runs = settings.on && !settings.held;
  const schedule: ScheduleMove[] = [];
  const lastRaw = runs ? await store.kvGet(LAST_RUN_KEY) : undefined;
  const last = lastRaw ? Date.parse(lastRaw) : Number.NaN;
  // Late only when the date fell in a gap in which the schedule did not run, and after it was armed (`since`).
  const inGap = (due: number | undefined, since?: string): due is number => due !== undefined && !Number.isNaN(last) && due > last && (!since || due > Date.parse(since)) && nowMs - due > LATE_MS;
  const late = (due: number | undefined, since?: string) => (inGap(due, since) ? `, ${lateWords(nowMs - due)} after its date (the service was not running, or the schedule was held or switched off)` : "");
  // Who is online: asked once this minute at most, and only when something needs it.
  let asked = false;
  let onlineNow: number | undefined;
  const online = async () => {
    if (!asked) {
      asked = true;
      onlineNow = await deps.online?.().catch(() => undefined);
    }
    return onlineNow;
  };

  if (runs) {
    // 1. ends
    const { facts, contents } = await factsNow(store, nowMs);
    for (const run of await store.listArcRuns(["running", "suspended"])) {
      const arc = contents.get(run.arc);
      const self = facts.runs.get(run.arc);
      if (!arc || !self) continue;
      const s = scheduleOf(arc);
      const end = mustEnd(s, { ...facts, self });
      if (!end) continue;
      const move = await expireArc(store, arc, run, end.cause, end.why, now, { news: deps.news, late: late(endDue(s, self, contents, end.cause, nowMs)) });
      schedule.push({ arc: arc.id, title: arc.title, what: "expired", text: move.text });
    }

    // 2. holds: by the rule the arc was approved with; never on a guess, never a person's pause
    for (const run of await store.listArcRuns(["running", "suspended"])) {
      const arc = contents.get(run.arc);
      const s = arc ? scheduleOf(arc) : undefined;
      if (!arc || !s?.hold) continue;
      if (run.state === "suspended" && run.suspendedBy !== HELD_BY_RULE) continue;
      const n = await online();
      const key = HOLD_SINCE_KEY(arc.id);
      const was = sinceOf(await store.kvGet(key));
      const since = nextSince(s, { ...facts, online: n, since: was });
      if (JSON.stringify(since) !== JSON.stringify(was)) await store.kvSet(key, JSON.stringify(since));
      const held = run.state === "suspended";
      const decision = holdNow(s, { ...facts, online: n, since }, held);
      if (decision === "hold") {
        await store.updateArcRun(arc.id, { state: "suspended", suspendedAt: now, suspendedBy: HELD_BY_RULE }, now);
        const why = `fewer than ${s.hold.playersBelow} online for ${s.hold.minutes} minute${s.hold.minutes === 1 ? "" : "s"}`;
        await store.addArcLog(arc.id, "suspended", `held by its rule: ${why}. Its clock stands still until they are back`, now);
        schedule.push({ arc: arc.id, title: arc.title, what: "held", text: `"${arc.title}" is held by its rule: ${why}` });
      } else if (decision === "release") {
        const stood = run.suspendedAt ? Math.max(0, nowMs - Date.parse(run.suspendedAt)) : 0;
        await store.updateArcRun(arc.id, { state: "running", phaseStarted: new Date(Date.parse(run.phaseStarted) + stood).toISOString(), suspendedAt: null, suspendedBy: null }, now);
        const why = `${n} online for ${s.hold.minutes} minute${s.hold.minutes === 1 ? "" : "s"}`;
        await store.addArcLog(arc.id, "resumed", `released by its rule: ${why}, after ${lateWords(stood)} held`, now);
        schedule.push({ arc: arc.id, title: arc.title, what: "released", text: `"${arc.title}" is released by its rule: ${why}` });
      }
    }
  }

  // 3. the phases, as always
  const moves = await tickArcs(store, nowMs, deps.news, deps.facts);

  if (runs) {
    const armed = await store.listArcSchedules(["armed"]);
    if (armed.length) {
      const { facts, contents } = await factsNow(store, nowMs);
      const runsNow = new Map(facts.runs);
      let live = [...runsNow.values()].filter((r) => r.state === "running" || r.state === "suspended").length;
      let up: boolean | undefined;
      const order = armed
        .map((row) => ({ row, arc: contents.get(row.arc) }))
        .sort((a, b) => (a.arc?.starts ? Date.parse(a.arc.starts) : 0) - (b.arc?.starts ? Date.parse(b.arc.starts) : 0) || (a.row.armedAt ?? "").localeCompare(b.row.armedAt ?? ""));
      for (const { row: armedRow, arc } of order) {
        let row = armedRow;
        // Content that left the lore takes its place on the roadmap with it.
        if (!arc || arc.kind !== "arc" || (arc.state !== "approved" && arc.state !== "active")) {
          const why = arc ? `it is ${arc.state} now, no longer approved` : "it is no longer in the lore";
          await put(store, row, { state: "disarmed", status: `taken off the roadmap: ${why}` }, now);
          if (arc) await store.addArcLog(arc.id, "schedule", `taken off the roadmap by the clock: ${why}`, now);
          schedule.push({ arc: row.arc, title: arc?.title ?? row.arc, what: "disarmed", text: `"${arc?.title ?? row.arc}" was taken off the roadmap: ${why}` });
          continue;
        }
        if (runsNow.has(arc.id)) {
          await put(store, row, { state: "started", status: `started by hand, ${dateWords(runsNow.get(arc.id)?.started ?? now)}` }, now);
          continue;
        }
        const s = scheduleOf(arc);
        const f: Facts = { ...facts, runs: runsNow };
        // Players online: asked only for an arc whose window is open, and counted since they first were (met_since).
        if (s.players && (!s.notBefore || Date.parse(s.notBefore) <= nowMs)) {
          f.online = await online();
          f.since = nextSince(s, { ...f, since: sinceOf(row.metSince) });
          row = await put(store, row, { metSince: JSON.stringify(f.since) }, now);
        }
        const decision = mayStart(s, f);
        if (decision.what === "missed") {
          const gap = inGap(s.startBy ? Date.parse(s.startBy) : undefined, row.armedAt) ? ", while the service was not running or the schedule was held" : "";
          await put(store, row, { state: "missed", status: `${decision.why}${gap}` }, now);
          await store.addArcLog(arc.id, "missed", `missed: ${decision.why}${gap}. An arc runs once: to tell it again, write it again as a new draft`, now);
          schedule.push({ arc: arc.id, title: arc.title, what: "missed", text: `"${arc.title}" was missed: ${decision.why}` });
          continue;
        }
        if (decision.what === "wait") {
          await put(store, row, { status: decision.why.join("; ") }, now);
          continue;
        }
        if (live >= settings.atOnce) {
          await put(store, row, { status: `${live === 1 ? "1 arc is" : `${live} arcs are`} running, the most this server runs at once (arcs at once, on the Settings page)` }, now);
          continue;
        }
        up ??= await deps.gameUp().catch(() => false);
        if (!up) {
          await put(store, row, { status: "the game is not answering" }, now);
          continue;
        }
        const priced = await deps.lootWorth?.(arc);
        const worth = typeof priced === "string" ? undefined : priced;
        const problem = typeof priced === "string" ? `arc ${arc.id} cannot start: ${priced}` : await startProblem(store, arc, deps.budgetArc, worth);
        if (problem) {
          const status = problem.replace(/^arc \S+ (cannot start: )?/, "");
          if (status !== row.status) await store.addArcLog(arc.id, "schedule", `waits: ${status}`, now);
          await put(store, row, { status }, now);
          continue;
        }
        const blocked = await deps.cannotStart?.(arc);
        if (blocked) {
          if (blocked !== row.status) await store.addArcLog(arc.id, "schedule", `waits: ${blocked}`, now);
          await put(store, row, { status: blocked }, now);
          continue;
        }
        const phases = phasesOf(arc);
        const lateBy = late(startDue(s, f), row.armedAt);
        try {
          await startArc(store, arc, { now, by: "clock", budgetArc: deps.budgetArc, news: deps.news, worth, log: `the arc began by its schedule with phase 1 of ${phases.length} "${phases[0]?.title}"${lateBy}` });
        } catch (e) {
          // another process started it first: its run is there, and this one does nothing more
          if (await store.getArcRun(arc.id)) continue;
          throw e;
        }
        await put(store, row, { state: "started", status: `started by its schedule, ${dateWords(now)}` }, now);
        const started = await store.getArcRun(arc.id);
        if (started) runsNow.set(arc.id, { state: started.state, started: started.started });
        live += 1;
        deps.started?.(arc.id);
        schedule.push({ arc: arc.id, title: arc.title, what: "started", text: `"${arc.title}" started by its schedule${lateBy}` });
      }
    }
    await store.kvSet(LAST_RUN_KEY, now);
  }
  // 6. a year of arcs: next year's draft of a yearly arc that is over. Writing a draft starts nothing,
  // so it is done while the schedule is held or switched off too.
  schedule.push(...(await yearlyDrafts(store, now)));
  return { moves, schedule };
}

/**
 * Next year's draft of every arc approved with "repeats yearly" that has ended, expired or been
 * missed, once for each arc (issue #191, slice 7). The draft is not approved and not armed: a
 * person does both. Its id is kept under the arc (`yearlyKey`), and the arc's log says it.
 *
 * An arc that never ran and was not missed is not over: archiving it (next year's draft, most
 * often) is a person's "no", not its end. It gets no copy, and the arc it was copied from records
 * once that the year's copy was declined (`yearlyDeclinedKey`, issue #305).
 */
export async function yearlyDrafts(store: Store, now: string): Promise<ScheduleMove[]> {
  const moves: ScheduleMove[] = [];
  const missed = new Set((await store.listArcSchedules(["missed"])).map((r) => r.arc));
  const all = await store.listContent({ kind: "arc" });
  // an archived arc that ran (a run of any state), looked up one by one: the list of runs is the newest only
  const ran = new Set<string>();
  for (const a of all) if (a.state === "archived" && scheduleOf(a).repeat === "yearly" && (await store.getArcRun(a.id))) ran.add(a.id);
  const over = (a: Content) => a.state === "ended" || (a.state === "archived" && (ran.has(a.id) || missed.has(a.id))) || (missed.has(a.id) && a.state !== "draft");
  const yearlyArcs = all.filter((c) => scheduleOf(c).repeat === "yearly");
  // the copies already written, so a follower's copy follows the copy of what it followed
  const copies = new Map<string, string>();
  for (const a of yearlyArcs) {
    const id = await store.kvGet(yearlyKey(a.id));
    if (id) copies.set(a.id, id);
  }
  // a copy a person archived before it ran: the year was declined, said once on the arc it came from
  const byId = new Map(all.map((a) => [a.id, a]));
  for (const [from, copy] of copies) {
    const c = byId.get(copy);
    if (!c || c.state !== "archived" || over(c) || (await store.kvGet(yearlyDeclinedKey(from)))) continue;
    const year = c.starts ? new Date(c.starts).getUTCFullYear() : undefined;
    await store.kvSet(yearlyDeclinedKey(from), copy);
    await store.addArcLog(from, "schedule", `next year's draft ${copy} was archived before it ran: a person declined it${year ? ` for ${year}` : ""}. No other copy is written for that year`, now);
  }
  const yearly = yearlyArcs.filter(over);
  if (!yearly.length) return moves;
  // Every copy is named first (its id is the arc's and the year's, the same in every process that
  // shares the store), so that a follower's copy follows the copy of what it followed, in any order.
  const due = yearly.filter((a) => !copies.has(a.id));
  for (const arc of due) {
    const year = new Date(nextYear(arc, copies).starts ?? yearOn(now) ?? now).getUTCFullYear();
    copies.set(arc.id, `${arc.id.replace(/-y[0-9]{4}$/, "").slice(0, 52)}-y${year}`);
  }
  for (const arc of due) {
    const id = copies.get(arc.id) as string;
    await store.kvSet(yearlyKey(arc.id), id);
    await store.saveContent({ id, kind: "arc", ...nextYear(arc, copies) }, "clock", now);
    await store.addArcLog(arc.id, "schedule", `it repeats yearly: next year's draft ${id} was written, its dates a year on. It is not armed: a person approves and arms it`, now);
    moves.push({ arc: arc.id, title: arc.title, what: "drafted", text: `"${arc.title}" repeats yearly: next year's draft ${id} waits for a person` });
  }
  return moves;
}

/** How a person sees an arc's place on the roadmap. */
export type RoadmapState = "scheduled" | "waiting" | "started" | "missed";

/**
 * Put an approved arc on the roadmap: from now on the clock starts it by its schedule. Only for an
 * approved arc that has not run, whose schedule names what exists; an arc that was missed is not
 * armed again (it runs once). Throws an Error with a sentence.
 */
export async function armArc(store: Store, arc: Content, by: string, now: string): Promise<ArcSchedule> {
  const problem = await armProblem(store, arc);
  if (problem) throw new Error(problem);
  const row: ArcSchedule = { arc: arc.id, state: "armed", armedBy: by, armedAt: now, armedVersion: arc.version, status: "armed: the clock looks at it within a minute", metSince: "{}", updated: now };
  await store.putArcSchedule(row);
  await store.addArcLog(arc.id, "schedule", `put on the roadmap by ${by} (version ${arc.version}): it starts by itself when its schedule allows`, now);
  return row;
}

/** Why this arc cannot go on the roadmap, in a sentence; undefined when it can. */
export async function armProblem(store: Store, arc: Content): Promise<string | undefined> {
  const run = await store.getArcRun(arc.id);
  if (run) return `arc ${arc.id} has already started (${run.state}): the roadmap is for arcs that have not run`;
  if (arc.state !== "approved") return `arc ${arc.id} is ${arc.state}: a person approves it on the Server lore page before it can go on the roadmap`;
  if (patternOf(arc)) return `arc ${arc.id} is a pattern: it is never started, so it has no place on the roadmap. Put the draft it writes there instead`;
  const was = await store.getArcSchedule(arc.id);
  if (was?.state === "armed") return `arc ${arc.id} is already on the roadmap (armed by ${was.armedBy ?? "someone"}, ${dateWords(was.armedAt ?? was.updated)})`;
  if (was?.state === "missed") return `arc ${arc.id} was missed (${was.status}). An arc runs once: write it again as a new draft to put it on the roadmap again`;
  return undefined;
}

/** Take an arc off the roadmap: it no longer starts by itself. The safe direction: nobody is asked. */
export async function disarmArc(store: Store, arc: Content, by: string, now: string): Promise<ArcSchedule> {
  const was = await store.getArcSchedule(arc.id);
  if (was?.state !== "armed") throw new Error(`arc ${arc.id} is not on the roadmap${was ? ` (${was.state}: ${was.status})` : ""}`);
  const row: ArcSchedule = { ...was, state: "disarmed", status: `taken off the roadmap by ${by}`, updated: now };
  await store.putArcSchedule(row);
  await store.addArcLog(arc.id, "schedule", `taken off the roadmap by ${by}`, now);
  return row;
}

/** The arc's place on the roadmap as a person sees it, from its row and its window. Undefined: not on the roadmap. */
export function roadmapState(row: Pick<ArcSchedule, "state"> | undefined, arc: Pick<Content, "starts">, nowMs: number): RoadmapState | undefined {
  if (!row || row.state === "disarmed") return undefined;
  if (row.state !== "armed") return row.state;
  return arc.starts && Date.parse(arc.starts) > nowMs ? "scheduled" : "waiting";
}
