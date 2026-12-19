// The change functions of a lore entry's form (#433): what each control of the form does to the entry's details,
// as a function from the details as they are to the details as they become. A person's click and a form tool the
// Writer calls both go through these, so a phase changed by either keeps the same shape: a count that goes takes
// "what is counted" with it, an outcome that goes is no longer what the last phase gives. No React and nothing
// that reads or writes; tested in packages/web/form-changes.test.ts.
//
// The details are kept by the form as one text of JSON (`data`), as the service stores them.
import type { ArcOutcome, ArcPhase, ArcReward, WorldSpec } from "./arc-fields";
import { outcomeId, type Pattern } from "./arcs";
import { isRecord } from "./schema";

export type Details = Record<string, unknown>;

/** The entry's details as an object; none when the text cannot be read. */
export function detailsOf(data: string): Details {
  try {
    const value: unknown = JSON.parse(data || "{}");
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

/** The details as the form keeps them. */
export const dataOf = (details: Details): string => JSON.stringify(details);

/** One detail set; an empty value takes it out. */
export function detailSet(details: Details, key: string, value: unknown): Details {
  const next = { ...details };
  if (value === undefined || value === "") delete next[key];
  else next[key] = value;
  return next;
}

/** A server event that comes back every year, or once: `schedule.repeat` set or taken out, and a schedule left empty with it. */
export function repeatSet(details: Details, yearly: boolean): Details {
  const { schedule, ...rest } = details;
  const held = typeof schedule === "object" && schedule !== null && !Array.isArray(schedule) ? (schedule as Record<string, unknown>) : {};
  const { repeat: _old, ...more } = held;
  const next = yearly ? { ...more, repeat: "yearly" } : more;
  return Object.keys(next).length ? { ...rest, schedule: next } : rest;
}

/** Who an arc is for; empty for everyone. */
export function audienceSet(details: Details, audience: string): Details {
  const { audience: _old, ...rest } = details;
  return audience ? { ...rest, audience } : rest;
}

// ---------------------------------------------------------------- an arc's phases

export const EMPTY_PHASE: ArcPhase = { title: "", text: "" };

/** An arc's phases, and its other details. An arc with no phase yet is shown with one empty phase. */
export function phasesOf(data: string): { rest: Details; phases: ArcPhase[] } {
  const { phases, ...rest } = detailsOf(data);
  return { rest, phases: Array.isArray(phases) && phases.length ? (phases as ArcPhase[]) : [{ ...EMPTY_PHASE }] };
}

/** The arc as the form shows it: what is missing is then said of its one empty phase. */
export function asShown(data: string): string {
  const { rest, phases } = phasesOf(data);
  return JSON.stringify({ ...rest, phases });
}

/** The details with these phases. */
export const withPhases = (rest: Details, phases: readonly ArcPhase[]): Details => ({ ...rest, phases: [...phases] });

/** A phase with nothing left in it that says nothing: no empty list, no count's words without a count, no outcome without its rule. */
export function phaseTidied(phase: ArcPhase): ArcPhase {
  const merged: ArcPhase = { ...phase };
  if (merged.days === undefined) delete merged.days;
  if (merged.count === undefined) {
    delete merged.count;
    delete merged.counts;
    delete merged.atLeastDays;
  }
  if (merged.atLeastDays === undefined) delete merged.atLeastDays;
  if (!merged.rewards?.length) delete merged.rewards;
  if (!merged.world?.length) delete merged.world;
  if (!merged.onTime) delete merged.onTime;
  if (!merged.onCount) delete merged.onCount;
  if (!merged.until) {
    delete merged.until;
    delete merged.onFact;
  }
  if (!merged.onFact) delete merged.onFact;
  if (!merged.stories?.length) delete merged.stories;
  // counting by its stories needs a count and stories to count by
  if (merged.countBy !== "story" || merged.count === undefined || !merged.stories) delete merged.countBy;
  return merged;
}

/** The phases with one of them changed. */
export const phaseChanged = (phases: readonly ArcPhase[], i: number, patch: Partial<ArcPhase>): ArcPhase[] => phases.map((p, n) => (n === i ? phaseTidied({ ...p, ...patch }) : p));

/** The phases with a new one: at the end, or before the phase at `at`. */
export function phaseAdded(phases: readonly ArcPhase[], phase: ArcPhase = { ...EMPTY_PHASE }, at: number = phases.length): ArcPhase[] {
  const i = Math.max(0, Math.min(at, phases.length));
  return [...phases.slice(0, i), phase, ...phases.slice(i)];
}

/** The phases without one. */
export const phaseRemoved = (phases: readonly ArcPhase[], i: number): ArcPhase[] => phases.filter((_, n) => n !== i);

// ---------------------------------------------------------------- what a phase pays

/** One reward changed: a new kind starts with no name, credits have none, a buff has no amount, only loot has a level. */
export function rewardChanged(rewards: readonly ArcReward[], n: number, patch: Partial<ArcReward>): ArcReward[] {
  return rewards.map((old, i) => {
    if (i !== n) return old;
    const merged: ArcReward = { ...old, ...patch };
    if (merged.kind === "credits" || (patch.kind && patch.kind !== old.kind)) delete merged.name;
    if (merged.kind === "buff" || merged.count === undefined) delete merged.count;
    if (merged.kind !== "loot" || merged.level === undefined) delete merged.level;
    return merged;
  });
}

// ---------------------------------------------------------------- what a phase puts into the world

/** A world change with nothing empty in it. An empty cast is kept while its member is being chosen. */
export function worldTidied(w: WorldSpec): WorldSpec {
  const out = { ...w };
  for (const key of Object.keys(out) as Array<keyof WorldSpec>) {
    if (out[key] === undefined || out[key] === false || (out[key] === "" && key !== "cast")) delete out[key];
  }
  return out;
}

/** What a world change starts as when its kind is chosen: the kinds share few fields. */
export function freshWorld(kind: WorldSpec["kind"], old: WorldSpec): WorldSpec {
  if (kind === "gcw") return { kind, side: "imperial" };
  if (kind === "weather") return { kind, planet: old.kind === "gcw" ? undefined : old.planet, weather: "heavy" };
  return old.kind === "gcw" || old.kind === "weather" ? { kind, planet: old.kind === "weather" ? old.planet : undefined } : { kind, planet: old.planet, x: old.x, z: old.z };
}

/** A world change with some of its fields set. Another kind starts it again. */
export const worldPatched = (w: WorldSpec, patch: Partial<WorldSpec>): WorldSpec => (patch.kind && patch.kind !== w.kind ? freshWorld(patch.kind, w) : { ...w, ...patch });

/** The world changes with one of them replaced. */
export const worldChanged = (world: readonly WorldSpec[], n: number, next: WorldSpec): WorldSpec[] => world.map((old, i) => (i === n ? worldTidied(next) : old));

// ---------------------------------------------------------------- how an arc can end

/** An arc's outcomes; none when it names none. */
export const outcomesOf = (details: Details): ArcOutcome[] => (Array.isArray(details.outcomes) ? (details.outcomes as ArcOutcome[]) : []);

/**
 * The arc with these outcomes, and its last phase with what it gives: an outcome that is gone is no longer what the
 * last phase gives. `rest` is the arc's details without its phases.
 */
export function outcomesChanged(rest: Details, phases: readonly ArcPhase[], next: readonly ArcOutcome[], patch: Partial<ArcPhase> = {}): { rest: Details; phases: ArcPhase[] } {
  const { outcomes: _old, ...others } = rest;
  const ids = next.map((o) => o.id);
  const last = phases.length - 1;
  const lp: ArcPhase = { ...(phases[last] ?? EMPTY_PHASE), ...patch };
  for (const key of ["onTime", "onCount", "onFact"] as const) {
    if (!lp[key] || !ids.includes(lp[key] as string)) delete lp[key];
  }
  return { rest: next.length ? { ...others, outcomes: [...next] } : others, phases: phases.map((p, n) => (n === last ? lp : p)) };
}

/** The outcomes with one's words changed. Its id follows its words until a person or an agent gave it one of its own. */
export const outcomeLabelled = (outcomes: readonly ArcOutcome[], i: number, label: string): ArcOutcome[] => outcomes.map((o, n) => (n !== i ? o : { label, id: !o.id || o.id === outcomeId(o.label) ? outcomeId(label) : o.id }));

/** The outcomes with one more row. The first row comes with a second: an arc names two outcomes or none. */
export const outcomeAdded = (outcomes: readonly ArcOutcome[]): ArcOutcome[] => [...outcomes, { id: "", label: "" }, ...(outcomes.length ? [] : [{ id: "", label: "" }])];

// ---------------------------------------------------------------- an arc started from the resource market

/** The arc with this pattern, or with none. */
export function patternSet(details: Details, pattern: Pattern | undefined): Details {
  const { pattern: _old, ...rest } = details;
  return pattern ? { ...rest, pattern } : rest;
}

/** A pattern with some of its fields set: no planet, "rare only" off and no days are left out. */
export function patternChanged(pattern: Pattern | undefined, patch: Partial<Pattern>): Pattern {
  const next: Pattern = { ...(pattern ?? { classes: [] }), ...patch };
  if (!next.planet) delete next.planet;
  if (!next.rare) delete next.rare;
  if (next.minDays === undefined) delete next.minDays;
  return next;
}
