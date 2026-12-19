/**
 * Arcs: a story for the whole server, in phases, over days or weeks.
 *
 * The arc itself is a piece of the lore (kind `arc`) that a person approved; its phases are in
 * its structured fields. A run is the arc in motion: which phase it is in, since when, and what
 * has been counted. This server is the clock: a phase ends when its days are over or its count is
 * reached, whichever comes first, or when someone advances it. Nothing here touches the game.
 */
import { arcPlanet, headlineFrom, newsPeople, postNews, type NewsFact, type NewsOptions } from "./news.js";
import { CONTENT_ID, type ArcRun, type Content, type Store } from "./store.js";
import { checkWorld, worldText, type WorldSpec } from "./world.js";
import { check, RESOURCE_DAYS_MAX, sentence, WAR_SHARE_MIN, WAR_SIDES, warNow, type Condition, type Facts } from "./conditions.js";
import { phaseAt, type PartPath } from "./located.js";
import { LEVEL_MAX, LOOT_REWARD_COUNT_MAX, LOOT_REWARD_NAME, rewardFieldProblem } from "./budget.js";

/** A phase's `until` (and a theme's): a fact of the game. A resource type is gone or has N days left, or a side holds a war region (packages/core/conditions.ts). */
export type UntilCondition = Extract<Condition, { kind: "resource" | "war" }>;
export type ResourceCondition = Extract<Condition, { kind: "resource" }>;
export type WarCondition = Extract<Condition, { kind: "war" }>;
/** The facts an `until` is checked against: the resource report's newest reading, and the war score as the service last read it. */
export type GameFacts = Pick<Facts, "resource" | "resourceRead" | "war">;

/** A resource type's name as the game makes it, or the slot of a pattern it is filled from. */
const UNTIL_TYPE = /^(?:[A-Za-z0-9_]{1,60}|\{type\})$/;
const UNTIL_PLANET = /^(?:[a-z][a-z0-9_]{1,31}|\{planet\})$/;
/** The same two without a pattern's slot: what a filled arc holds (the form's rules and the draft's schema: content-form.ts). */
export const RESOURCE_TYPE = /^[A-Za-z0-9_]{1,60}$/;
export const RESOURCE_PLANET = /^[a-z][a-z0-9_]{1,31}$/;
/** A war score category, as the game names a region: gcw_region_tatooine_9 (the bridge's own shape). */
export const WAR_REGION = /^[a-z0-9_]{3,64}$/;

/** A phase's `until`, checked. Throws ArcProblem naming what is wrong. */
export function checkUntil(raw: unknown, what: string): UntilCondition {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ArcProblem(`${what}: {kind: "resource", type, planet?, days?} or {kind: "war", region, side, share?}, such as {kind: "resource", type: "Oxaxis"}`);
  const r = raw as Record<string, unknown>;
  if (r.kind === "war") return checkWar(r, what);
  if (r.kind !== "resource") throw new ArcProblem(`${what} kind: resource (a resource type is gone, or has a few days left) or war (a side holds a war region)`);
  if (typeof r.type !== "string" || !UNTIL_TYPE.test(r.type.trim())) throw new ArcProblem(`${what} type: a resource type's name as the resource report gives it, such as Oxaxis`);
  const out: ResourceCondition = { kind: "resource", type: r.type.trim() };
  if (r.planet !== undefined && r.planet !== null && r.planet !== "") {
    if (typeof r.planet !== "string" || !UNTIL_PLANET.test(r.planet.trim().toLowerCase())) throw new ArcProblem(`${what} planet: a planet as the game names it, such as tatooine; leave it out for every planet`);
    out.planet = r.planet.trim().toLowerCase();
  }
  if (r.days !== undefined && r.days !== null && r.days !== "") {
    const days = typeof r.days === "string" && /^\d+$/.test(r.days.trim()) ? Number(r.days) : r.days;
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > RESOURCE_DAYS_MAX) throw new ArcProblem(`${what} days: a whole number of days left, from 1 to ${RESOURCE_DAYS_MAX}; leave it out for "is gone"`);
    out.days = days;
  }
  return out;
}

/** A war `until` (#499): the region, the side, and the least share (51 to 100; left out: more than half). */
function checkWar(r: Record<string, unknown>, what: string): WarCondition {
  const extra = Object.keys(r).filter((k) => !["kind", "region", "side", "share"].includes(k));
  if (extra.length) throw new ArcProblem(`${what}: a war rule takes region, side and share only, not ${extra.join(", ")}`);
  if (typeof r.region !== "string" || !WAR_REGION.test(r.region.trim().toLowerCase())) throw new ArcProblem(`${what} region: a war region as the game's score names it, such as gcw_region_tatooine_9`);
  const side = typeof r.side === "string" ? r.side.trim().toLowerCase() : r.side;
  if (!(WAR_SIDES as readonly unknown[]).includes(side)) throw new ArcProblem(`${what} side: imperial or rebel, the side that holds the region`);
  const out: WarCondition = { kind: "war", region: r.region.trim().toLowerCase(), side: side as WarCondition["side"] };
  if (r.share !== undefined && r.share !== null && r.share !== "") {
    const share = typeof r.share === "string" && /^\d+$/.test(r.share.trim()) ? Number(r.share) : r.share;
    if (typeof share !== "number" || !Number.isInteger(share) || share < WAR_SHARE_MIN || share > 100) throw new ArcProblem(`${what} share: the least share of the region's score the side holds, a whole number from ${WAR_SHARE_MIN} to 100; leave it out for "more than half"`);
    out.share = share;
  }
  return out;
}

/** Why a phase ended on its `until`: the sentence, and the reading it was seen in. */
export const untilWhy = (c: UntilCondition, facts: GameFacts | undefined): string => {
  if (c.kind === "war") {
    const read = facts?.war?.(c.region)?.read;
    return `${sentence(c)}${read ? ` (the war score read ${read.slice(0, 16)}Z)` : ""}`;
  }
  return `${sentence(c)}${facts?.resourceRead ? ` (the resource report read ${facts.resourceRead.slice(0, 16)}Z)` : ""}`;
};

export const ARC_PHASES_MAX = 12;
export const ARC_PHASE_TITLE_MAX = 80;
export const ARC_PHASE_TEXT_MAX = 1500;
export const ARC_PHASE_DAYS_MAX = 60;
export const ARC_COUNT_MAX = 100_000;
export const ARC_COUNTS_MAX = 60;
export const ARC_REWARDS_MAX = 5;
/** The most playable stories one phase names (#497). */
export const ARC_PHASE_STORIES_MAX = 5;
/** What a phase may count by itself: each character's first finished story of the phase (#497). */
export const ARC_COUNT_BY = ["story"] as const;
/** What a phase can pay those who took part: the same kinds a quest can pay. */
/** The most a reward's count may be, and the shape of the item, experience type or buff it names. */
export const ARC_REWARD_COUNT_MAX = 2_000_000_000;
export const ARC_REWARD_NAME = /^[A-Za-z0-9_./:-]{1,200}$/;
export const ARC_REWARD_KINDS = ["static_item", "credits", "xp", "buff", "loot"] as const;

export interface ArcReward {
  kind: (typeof ARC_REWARD_KINDS)[number];
  name?: string;
  count?: number;
  /** loot (#392): the level its rolls are made at; left out, each character's level when it is paid. */
  level?: number;
}

export interface ArcPhase {
  title: string;
  /** What is true while this phase runs, and what the game master should stage. */
  text: string;
  /** The phase ends after this many days. */
  days?: number;
  /** The phase ends when this many have been counted. */
  count?: number;
  /** The phase does not end on its count before this many days (issue #191: pacing; acted on from slice 4). */
  atLeastDays?: number;
  /** What is counted, in a few words: "raiders defeated by anyone". */
  counts?: string;
  /** What everyone who took part in this phase is paid when it ends. */
  rewards?: ArcReward[];
  /** What this phase puts into the world while it runs: characters, objects, a push on a war score. */
  world?: WorldSpec[];
  /** The last phase of an arc that names outcomes: the outcome it gives when its days run out. */
  onTime?: string;
  /** The last phase of an arc that names outcomes: the outcome it gives when its count is reached. */
  onCount?: string;
  /** The phase ends when this fact of the game is true: a resource type is gone or has N days left, or a side holds a war region (packages/core/conditions.ts). */
  until?: UntilCondition;
  /** The last phase of an arc that names outcomes: the outcome it gives when it ends on its `until`. */
  onFact?: string;
  /**
   * The playable stories of the lore that belong to this phase, by id (#497): finishing one while the phase runs puts
   * the character in its ledger, by rule, once for a character and story.
   */
  stories?: string[];
  /** "story": the count is moved by the service, one for each character's first finished story of the phase, and not by `arc action=count`. */
  countBy?: (typeof ARC_COUNT_BY)[number];
}

/** One way an arc can end: an id followers name, and the words the news and the pages say. */
export interface ArcOutcome {
  id: string;
  label: string;
}

export const ARC_OUTCOMES_MIN = 2;
export const ARC_OUTCOMES_MAX = 6;
export const ARC_OUTCOME_LABEL_MAX = 60;
/** An outcome's id: what a following arc names and an agent gives to `advance`. */
export const ARC_OUTCOME_ID = /^[a-z0-9-]{1,40}$/;

/** How a run ended: its last phase, its date or its event (#191), a cancel, or its content leaving the lore. */
export const ARC_END_CAUSES = ["last_phase", "expired", "event", "cancelled", "out_of_canon"] as const;
export type ArcEndCause = (typeof ARC_END_CAUSES)[number];

/**
 * The outcomes an arc's structured fields name, checked against its phases: 2 to 6, ids unique and
 * plain, and the last phase's `onTime` and `onCount` among them (`onCount` only with a count). An
 * arc may name none. Throws ArcProblem naming what is wrong.
 */
export function checkOutcomes(data: unknown, phases: readonly ArcPhase[]): ArcOutcome[] {
  const raw = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as { outcomes?: unknown }).outcomes : undefined;
  let outcomes: ArcOutcome[] = [];
  if (raw !== undefined && raw !== null && !(Array.isArray(raw) && raw.length === 0)) {
    if (!Array.isArray(raw) || raw.length < ARC_OUTCOMES_MIN || raw.length > ARC_OUTCOMES_MAX) throw new ArcProblem(`data.outcomes: ${ARC_OUTCOMES_MIN} to ${ARC_OUTCOMES_MAX} ways the arc can end, each {id, label}, or none`);
    outcomes = raw.map((o, i) => {
      const what = `outcome ${i + 1}`;
      if (typeof o !== "object" || o === null || Array.isArray(o)) throw new ArcProblem(`${what}: an object with id and label`);
      const { id, label } = o as Record<string, unknown>;
      if (typeof id !== "string" || !ARC_OUTCOME_ID.test(id.trim())) throw new ArcProblem(`${what} id: lower-case letters, digits and - only, such as "held"`);
      if (typeof label !== "string" || !label.trim() || label.trim().length > ARC_OUTCOME_LABEL_MAX || /[\r\n]/.test(label)) throw new ArcProblem(`${what} label: what the news says, one line of 1 to ${ARC_OUTCOME_LABEL_MAX} characters, such as "Anchorhead held"`);
      return { id: id.trim(), label: label.trim() };
    });
    const ids = outcomes.map((o) => o.id);
    const twice = ids.find((id, i) => ids.indexOf(id) !== i);
    if (twice) throw new ArcProblem(`outcome ${twice} is named twice: each outcome needs its own id`);
  }
  const ids = outcomes.map((o) => o.id);
  phases.forEach((ph, i) => inPhase(i, () => {
    const last = i === phases.length - 1;
    for (const key of ["onTime", "onCount", "onFact"] as const) {
      const v = ph[key];
      if (v === undefined) continue;
      if (!last) throw new ArcProblem(`phase ${i + 1} ${key}: only the last phase gives an outcome`);
      if (!ids.length) throw new ArcProblem(`phase ${i + 1} ${key}: the arc names no outcomes (data.outcomes)`);
      if (!ids.includes(v)) throw new ArcProblem(`phase ${i + 1} ${key}: ${v} is not one of the arc's outcomes (${ids.join(", ")})`);
    }
    if (ph.onCount !== undefined && ph.count === undefined) throw new ArcProblem(`phase ${i + 1} onCount: the phase counts nothing, so it cannot end on its count`);
    if (ph.onTime !== undefined && ph.days === undefined) throw new ArcProblem(`phase ${i + 1} onTime: the phase has no days, so it cannot end on time`);
    if (ph.onFact !== undefined && ph.until === undefined) throw new ArcProblem(`phase ${i + 1} onFact: the phase has no until, so it cannot end on a fact of the game`);
  }));
  return outcomes;
}

/** The outcomes of a stored arc; none when its fields name none, or cannot be read. */
export function outcomesOf(arc: Content): ArcOutcome[] {
  try {
    const data: unknown = JSON.parse(arc.data);
    return checkOutcomes(data, checkPhases(data));
  } catch {
    return [];
  }
}

/** An outcome's words, by its id; the id itself when the arc no longer names it. */
export const outcomeLabel = (outcomes: readonly ArcOutcome[], id: string | undefined): string | undefined => (id === undefined ? undefined : (outcomes.find((o) => o.id === id)?.label ?? id));

function checkRewards(value: unknown, n: number): ArcReward[] {
  if (!Array.isArray(value) || value.length > ARC_REWARDS_MAX) throw new ArcProblem(`phase ${n} rewards: a list of up to ${ARC_REWARDS_MAX} rewards, each {kind, name, count}`);
  return value.map((raw, i) => {
    const what = `phase ${n} reward ${i + 1}`;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ArcProblem(`${what}: an object with kind, and name or count`);
    const r = raw as Record<string, unknown>;
    // a field a reward does not take (an allow list, a typo) is refused, never kept unread (#392)
    const extra = rewardFieldProblem(r, what);
    if (extra) throw new ArcProblem(extra);
    if (typeof r.kind !== "string" || !(ARC_REWARD_KINDS as readonly string[]).includes(r.kind)) throw new ArcProblem(`${what} kind must be one of ${ARC_REWARD_KINDS.join(", ")}`);
    const kind = r.kind as ArcReward["kind"];
    // a level where it does not belong is said first: it is the one field only one kind takes (#392)
    const level = typeof r.level === "string" && /^[0-9]+$/.test(r.level.trim()) ? Number(r.level) : r.level;
    const hasLevel = level !== undefined && level !== null && level !== "";
    if (hasLevel && kind !== "loot") throw new ArcProblem(`${what} level: only a loot reward has a level (the level its table is rolled at)`);
    const count = typeof r.count === "string" && /^[0-9]+$/.test(r.count.trim()) ? Number(r.count) : r.count;
    if (count !== undefined && count !== null && (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > ARC_REWARD_COUNT_MAX)) throw new ArcProblem(`${what} count: a whole number of 1 or more`);
    if (kind === "loot") {
      // rolls of one of the game's reviewed loot tables (#392): which tables, and what a roll is worth, the driver checks
      if (typeof r.name !== "string" || !LOOT_REWARD_NAME.test(r.name.trim())) throw new ArcProblem(`${what} name: a reviewed loot table, table or table:column (catalog kind=loot), such as creature/krayt_dragon_high`);
      if (typeof count === "number" && count > LOOT_REWARD_COUNT_MAX) throw new ArcProblem(`${what} count: at most ${LOOT_REWARD_COUNT_MAX} rolls`);
      if (hasLevel && (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > LEVEL_MAX)) throw new ArcProblem(`${what} level: a whole number from 1 to ${LEVEL_MAX}`);
      return { kind, name: r.name.trim(), count: typeof count === "number" ? count : 1, ...(hasLevel ? { level: level as number } : {}) };
    }
    if (kind === "credits") {
      if (typeof count !== "number") throw new ArcProblem(`${what}: credits need count, the amount`);
      return { kind, count };
    }
    if (typeof r.name !== "string" || !ARC_REWARD_NAME.test(r.name.trim())) throw new ArcProblem(`${what} name: the item, xp type or buff`);
    if (kind === "xp" && typeof count !== "number") throw new ArcProblem(`${what}: xp needs count, the amount`);
    return { kind, name: r.name.trim(), ...(typeof count === "number" && kind !== "buff" ? { count } : {}) };
  });
}

export class ArcProblem extends Error {
  /** The parts of the arc it is about (#590): the phase. None: the arc as a whole. */
  at: PartPath[] = [];
}

/** Within one phase: what it throws is about that phase. */
function inPhase<T>(i: number, check: () => T): T {
  try {
    return check();
  } catch (e) {
    if (e instanceof ArcProblem && !e.at.length) e.at = [phaseAt(i)];
    throw e;
  }
}

/** A phase's stories as sent: up to ARC_PHASE_STORIES_MAX ids of the lore, each once. Whether each is an approved story is asked of the store (arc-stories.ts). */
function checkStories(value: unknown, n: number): string[] {
  if (!Array.isArray(value) || value.length > ARC_PHASE_STORIES_MAX) throw new ArcProblem(`phase ${n} stories: a list of up to ${ARC_PHASE_STORIES_MAX} ids of approved playable stories of the lore (lore kind=story)`);
  const ids = value.map((v, i) => {
    if (typeof v !== "string" || !CONTENT_ID.test(v.trim())) throw new ArcProblem(`phase ${n} story ${i + 1}: the id of a playable story of the lore, such as "the-lost-shipment-k2x9"`);
    return v.trim();
  });
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) throw new ArcProblem(`phase ${n} stories names ${twice} twice`);
  return ids;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The phases in an arc's structured fields, checked. Throws ArcProblem naming what is wrong. */
export function checkPhases(data: unknown): ArcPhase[] {
  const phases = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as { phases?: unknown }).phases : undefined;
  if (!Array.isArray(phases) || phases.length < 1 || phases.length > ARC_PHASES_MAX) {
    throw new ArcProblem(`an arc needs data.phases: a list of 1 to ${ARC_PHASES_MAX} phases, each {title, text, days?, count?, counts?}`);
  }
  return phases.map((raw, i) => inPhase(i, () => {
    const n = i + 1;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ArcProblem(`phase ${n}: an object with title and text`);
    const p = { ...(raw as Record<string, unknown>) };
    // A model often sends a number as text: "3" is taken as 3.
    for (const key of ["days", "count", "atLeastDays"] as const) {
      const value = p[key];
      if (typeof value === "string" && /^[0-9]+([.][0-9]+)?$/.test(value.trim())) p[key] = Number(value);
    }
    if (typeof p.title !== "string" || !p.title.trim() || p.title.trim().length > ARC_PHASE_TITLE_MAX || /[\r\n]/.test(p.title)) throw new ArcProblem(`phase ${n} title: one line of 1 to ${ARC_PHASE_TITLE_MAX} characters`);
    if (typeof p.text !== "string" || !p.text.trim() || p.text.trim().length > ARC_PHASE_TEXT_MAX) throw new ArcProblem(`phase ${n} text: what is true in this phase and what to stage, 1 to ${ARC_PHASE_TEXT_MAX} characters`);
    const phase: ArcPhase = { title: p.title.trim(), text: p.text.trim() };
    if (p.days !== undefined && p.days !== null) {
      if (typeof p.days !== "number" || !Number.isFinite(p.days) || p.days <= 0 || p.days > ARC_PHASE_DAYS_MAX) throw new ArcProblem(`phase ${n} days: a number above 0, up to ${ARC_PHASE_DAYS_MAX}`);
      phase.days = p.days;
    }
    if (p.count !== undefined && p.count !== null) {
      if (typeof p.count !== "number" || !Number.isInteger(p.count) || p.count < 1 || p.count > ARC_COUNT_MAX) throw new ArcProblem(`phase ${n} count: a whole number from 1 to ${ARC_COUNT_MAX}`);
      if (typeof p.counts !== "string" || !p.counts.trim() || p.counts.trim().length > ARC_COUNTS_MAX) throw new ArcProblem(`phase ${n} counts: what is counted, in a few words (needed with count)`);
      phase.count = p.count;
      phase.counts = p.counts.trim();
    }
    if (p.atLeastDays !== undefined && p.atLeastDays !== null && p.atLeastDays !== "") {
      if (typeof p.atLeastDays !== "number" || !Number.isFinite(p.atLeastDays) || p.atLeastDays <= 0 || p.atLeastDays > ARC_PHASE_DAYS_MAX) throw new ArcProblem(`phase ${n} atLeastDays: a number above 0, up to ${ARC_PHASE_DAYS_MAX}`);
      if (phase.count === undefined) throw new ArcProblem(`phase ${n} atLeastDays: the phase counts nothing, so there is no count to hold back`);
      phase.atLeastDays = p.atLeastDays;
    }
    if (p.rewards !== undefined && p.rewards !== null) {
      const rewards = checkRewards(p.rewards, n);
      if (rewards.length) phase.rewards = rewards;
    }
    if (p.until !== undefined && p.until !== null && p.until !== "") {
      phase.until = checkUntil(p.until, `phase ${n} until`);
    }
    for (const key of ["onTime", "onCount", "onFact"] as const) {
      const v = p[key];
      if (v === undefined || v === null || v === "") continue;
      if (typeof v !== "string" || !ARC_OUTCOME_ID.test(v.trim())) throw new ArcProblem(`phase ${n} ${key}: the id of one of the arc's outcomes`);
      phase[key] = v.trim();
    }
    if (p.stories !== undefined && p.stories !== null) {
      const stories = checkStories(p.stories, n);
      if (stories.length) phase.stories = stories;
    }
    if (p.countBy !== undefined && p.countBy !== null && p.countBy !== "") {
      if (!(ARC_COUNT_BY as readonly unknown[]).includes(p.countBy)) throw new ArcProblem(`phase ${n} countBy: "story" (each character's first finished story of the phase counts one), or leave it out to count with arc action=count`);
      if (phase.count === undefined) throw new ArcProblem(`phase ${n} countBy: the phase counts nothing; give count (how many) and counts (in a few words, such as "characters who finished its story")`);
      if (!phase.stories?.length) throw new ArcProblem(`phase ${n} countBy: the phase names no stories to count by (stories)`);
      phase.countBy = "story";
    }
    if (p.world !== undefined && p.world !== null) {
      let world: WorldSpec[];
      try {
        world = checkWorld(p.world, `phase ${n} world`);
      } catch (e) {
        throw new ArcProblem(e instanceof Error ? e.message : String(e));
      }
      // a character of the phase offers only a story the phase names (#500): what it offers is approved with the arc
      for (const [i, spec] of world.entries()) {
        if (spec.offers && !phase.stories?.includes(spec.offers.story)) throw new ArcProblem(`phase ${n} world ${i + 1} offers the story ${spec.offers.story}, which the phase does not name: add it to the phase's stories, or offer one of them`);
      }
      if (world.length) phase.world = world;
    }
    return phase;
  }));
}

/** Longest "who it is for" of an arc. */
export const ARC_AUDIENCE_MAX = 200;

/** Who an arc is for, when it is not for everyone: one line a game master can judge a character against. Throws when it is not one line of text. */
export function checkAudience(data: unknown): string | undefined {
  const audience = typeof data === "object" && data !== null && !Array.isArray(data) ? (data as { audience?: unknown }).audience : undefined;
  if (audience === undefined || audience === null || audience === "") return undefined;
  if (typeof audience !== "string" || audience.trim().length > ARC_AUDIENCE_MAX || /[\r\n]/.test(audience)) {
    throw new ArcProblem(`data.audience: who the arc is for, in one line of up to ${ARC_AUDIENCE_MAX} characters (such as "Rebel characters on Tatooine"); leave it out for everyone`);
  }
  return audience.trim() || undefined;
}

/** Who a stored arc is for; undefined for everyone. */
export function audienceOf(arc: Content): string | undefined {
  try {
    return checkAudience(JSON.parse(arc.data));
  } catch {
    return undefined;
  }
}

/** The phases of a stored arc; an empty list when its fields are not an arc's. */
export function phasesOf(arc: Content): ArcPhase[] {
  try {
    return checkPhases(JSON.parse(arc.data));
  } catch {
    return [];
  }
}

/**
 * Does this phase place a change like this one: a character or an object (never a push on a war
 * score or a planet's weather, which reach everyone there and are always held), on a planet where the phase itself places one of that kind? A game master's change by
 * hand that does is a risky reason a mode's autonomy may waive; any other is held for a person.
 */
export function phasePlaces(phase: Pick<ArcPhase, "world"> | undefined, spec: Pick<WorldSpec, "kind" | "planet">): boolean {
  if (!phase?.world || spec.kind === "gcw" || spec.kind === "weather" || !spec.planet) return false;
  return phase.world.some((w) => w.kind === spec.kind && w.planet === spec.planet);
}

/** When the current phase ends by the clock; undefined when it has no days, or the run is not running. */
export function phaseEnds(run: ArcRun, phases: readonly ArcPhase[]): number | undefined {
  const days = phases[run.phase]?.days;
  if (run.state !== "running" || days === undefined) return undefined;
  return Date.parse(run.phaseStarted) + days * DAY_MS;
}

/** Whether the phase has not run its least days yet (`atLeastDays`), so its count does not end it. */
export const beforeLeastDays = (run: ArcRun, phase: ArcPhase, now: number): boolean => phase.atLeastDays !== undefined && now - Date.parse(run.phaseStarted) < phase.atLeastDays * DAY_MS;

/** Whether the current phase is over at `now`, and why. */
export function phaseOver(run: ArcRun, phases: readonly ArcPhase[], now: number, facts?: GameFacts): "time" | "count" | "fact" | undefined {
  if (run.state !== "running") return undefined;
  const phase = phases[run.phase];
  if (!phase) return undefined;
  // a count reached early waits for the phase's least days: pacing, so a busy evening does not finish a month's arc
  if (phase.count !== undefined && run.count >= phase.count && !beforeLeastDays(run, phase, now)) return "count";
  const ends = phaseEnds(run, phases);
  if (ends !== undefined && ends <= now) return "time";
  // a fact of the game that cannot be read now is not true: the phase waits for a reading that says so
  return phase.until && check(phase.until, { now, runs: new Map(), eventsInForce: new Set(), ...facts }).met === true ? "fact" : undefined;
}

/** One line on where a run stands: "phase 2 of 3 "The raids": 12 of 30 raiders defeated, 2 d left". */
export function standing(run: ArcRun, phases: readonly ArcPhase[], now: number, facts?: GameFacts): string {
  if (run.state === "ended" || run.state === "cancelled") return run.state;
  const phase = phases[run.phase];
  if (!phase) return run.state;
  const parts: string[] = [];
  if (phase.count !== undefined) parts.push(`${run.count} of ${phase.count} ${phase.counts ?? "counted"}${run.count >= phase.count && beforeLeastDays(run, phase, now) ? `, reached: it ends when its ${phase.atLeastDays} least day(s) are over` : ""}`);
  const ends = phaseEnds(run, phases);
  if (ends !== undefined) {
    const left = ends - now;
    parts.push(
      left <= 0
        ? "time is up"
        : left >= DAY_MS
          ? `${Math.round((left / DAY_MS) * 10) / 10} d left`
          : left >= 3_600_000
            ? `${Math.round(left / 3_600_000)} h left`
            : `${Math.max(1, Math.round(left / 60_000))} min left`,
    );
  }
  // a war rule says who holds the region now, as the service last read it (#499): the page and the agent see the same
  if (phase.until) parts.push(`until ${sentence(phase.until)}${phase.until.kind === "war" && facts ? ` (now: ${warNow(phase.until.region, facts)})` : ""}`);
  if (!parts.length && run.state === "running") parts.push("ends when it is advanced");
  return `${run.state === "suspended" ? "SUSPENDED, " : ""}phase ${run.phase + 1} of ${phases.length} "${phase.title}"${parts.length ? `: ${parts.join(", ")}` : ""}`;
}

export interface ArcMove {
  arc: string;
  title: string;
  what: "phase" | "ended";
  text: string;
}

/** How a phase came to its end, and what the news needs to know to report it. */
export interface AdvanceOptions {
  /** count: its count was reached; time: its days were over. Neither: `why` is the outcome someone gave. */
  cause?: "count" | "time" | "fact";
  /**
   * The outcome the arc ends with, when this is its last phase and it names outcomes: the one
   * someone gave to `advance`. Unset with a cause: the last phase's `onCount` or `onTime`.
   */
  outcome?: string;
  news?: NewsOptions;
}

/** The outcome the last phase gives by rule when it ends on its count or its days; undefined when it names none. */
export function outcomeByRule(phases: readonly ArcPhase[], cause: "count" | "time" | "fact" | undefined): string | undefined {
  const last = phases[phases.length - 1];
  return cause === "count" ? last?.onCount : cause === "time" ? last?.onTime : cause === "fact" ? last?.onFact : undefined;
}

/**
 * The headline for a phase that ended: the outcome that was given (or the count, or the time), who
 * took part, and what comes next. Never throws: the news is not worth an arc that cannot move on.
 */
async function phaseNews(store: Store, arc: Content, run: ArcRun, phases: readonly ArcPhase[], why: string, now: string, o: AdvanceOptions, outcome?: string): Promise<void> {
  try {
    const phase = phases[run.phase];
    if (!phase) return;
    const players = [...new Set((await store.participation({ arc: arc.id, phase: run.phase, limit: 2000 })).map((p) => p.player))].reverse();
    const fact: NewsFact = {
      what: "phase_ended",
      arc: arc.id,
      title: arc.title,
      index: run.phase,
      phase: phase.title,
      why: o.cause === "count" && phase.count !== undefined ? { by: "count", count: phase.count, counts: phase.counts ?? "counted" } : o.cause === "time" ? { by: "time" } : { by: "outcome", text: why },
      next: phases[run.phase + 1]?.title,
      ...(outcome ? { outcome } : {}),
      who: await newsPeople(players, o.news),
    };
    await postNews(store, headlineFrom(fact, o.news?.names !== false), arcPlanet(phases, arc.scope), now);
  } catch (e) {
    console.error(`[swg-gamemaster] the news of arc ${arc.id} could not be written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Move one run on from its current phase: to the next, or to its end after the last. The arc's
 * content is marked ended with it. `why` goes into the arc's log, and the end of the phase is news.
 */
export async function advanceArc(store: Store, arc: Content, run: ArcRun, phases: readonly ArcPhase[], why: string, now: string, o: AdvanceOptions = {}): Promise<ArcMove> {
  const next = run.phase + 1;
  const outcomes = next >= phases.length ? outcomesOf(arc) : [];
  const outcome = outcomes.length ? (o.outcome ?? outcomeByRule(phases, o.cause)) : undefined;
  const label = outcomeLabel(outcomes, outcome);
  await queuePayouts(store, arc, run, phases, now);
  await phaseNews(store, arc, run, phases, why, now, o, label);
  if (next >= phases.length) {
    await store.updateArcRun(run.arc, { state: "ended", ended: now, endCause: "last_phase", ...(outcome ? { outcome } : {}) }, now);
    await store.addArcLog(run.arc, "ended", `the arc ended after phase ${run.phase + 1} "${phases[run.phase]?.title ?? ""}" (${why})${label ? `, with the outcome ${label} (${outcome})` : ""}`, now);
    if (arc.state !== "ended") await store.setContentState(arc.id, "ended", "clock", now);
    return { arc: arc.id, title: arc.title, what: "ended", text: `"${arc.title}" ended (${why})${label ? `: ${label}` : ""}` };
  }
  await store.updateArcRun(run.arc, { phase: next, phaseStarted: now, count: 0 }, now);
  const text = `phase ${next + 1} of ${phases.length} "${phases[next]?.title ?? ""}" began (${why})`;
  await store.addArcLog(run.arc, "phase", text, now);
  return { arc: arc.id, title: arc.title, what: "phase", text: `"${arc.title}": ${text}` };
}

/**
 * The phase that is ending owes its rewards to everyone in the ledger for it. The payouts are
 * queued here; whoever can reach the game pays them when each player is online.
 */
export async function queuePayouts(store: Store, arc: Content, run: ArcRun, phases: readonly ArcPhase[], now: string): Promise<number> {
  const rewards = phases[run.phase]?.rewards;
  const players = [...new Set((await store.participation({ arc: arc.id, phase: run.phase, limit: 2000 })).map((p) => p.player))];
  if (!players.length) return 0;
  if (!rewards?.length) {
    await store.addArcLog(arc.id, "ledger", `phase ${run.phase + 1}: ${players.length} took part (${players.slice(0, 20).join(", ")}${players.length > 20 ? ", …" : ""}); the phase pays nothing`, now);
    return 0;
  }
  let queued = 0;
  for (const player of players) {
    if (await store.addPayout({ player, arc: arc.id, phase: run.phase, rewards: JSON.stringify(rewards) }, now)) queued += 1;
  }
  if (queued) await store.addArcLog(arc.id, "ledger", `phase ${run.phase + 1}: ${players.length} took part; ${queued} payout(s) queued, paid to each when they are online`, now);
  return queued;
}

/**
 * The clock's tick: every running arc whose phase is over moves on. An arc whose content is no
 * longer in the lore (ended or archived by a person, or gone) is ended with it. Returns what moved.
 */
export async function tickArcs(store: Store, nowMs: number, news?: NewsOptions, facts?: GameFacts): Promise<ArcMove[]> {
  const now = new Date(nowMs).toISOString();
  const moves: ArcMove[] = [];
  for (const first of await store.listArcRuns(["running"])) {
    const arc = await store.getContent(first.arc);
    if (!arc || arc.kind !== "arc" || arc.state === "ended" || arc.state === "archived" || arc.state === "draft") {
      await store.updateArcRun(first.arc, { state: "ended", ended: now, endCause: "out_of_canon" }, now);
      await store.addArcLog(first.arc, "ended", "the arc was taken out of the lore, so its run ended", now);
      moves.push({ arc: first.arc, title: arc?.title ?? first.arc, what: "ended", text: `"${arc?.title ?? first.arc}" ended: it is no longer in the lore` });
      continue;
    }
    const phases = phasesOf(arc);
    // A long gap (this server was down) can end more than one phase; each later phase then starts now.
    for (let guard = 0; guard <= ARC_PHASES_MAX; guard++) {
      const run = await store.getArcRun(first.arc);
      if (!run) break;
      const over = phaseOver(run, phases, nowMs, facts);
      if (!over) break;
      const phase = phases[run.phase];
      const why = over === "count" ? `${run.count} of ${phase?.count} ${phase?.counts ?? "counted"}` : over === "fact" && phase?.until ? untilWhy(phase.until, facts) : `its ${phase?.days} day(s) were over`;
      moves.push(await advanceArc(store, arc, run, phases, why, now, { cause: over, news }));
    }
  }
  return moves;
}

/** A person's correction of an outcome cannot be made, and why. */
export class OutcomeProblem extends Error {}

/**
 * The arcs that follow this one: their schedule names it (`data.schedule.follows`, issue #191) and
 * they have started. An outcome is a record once one has: the year has moved on from it.
 */
export async function followersStarted(store: Store, arc: string): Promise<string[]> {
  const out: string[] = [];
  for (const other of await store.listContent({ kind: "arc" })) {
    if (other.id === arc) continue;
    let follows: unknown;
    try {
      follows = (JSON.parse(other.data) as { schedule?: { follows?: unknown } }).schedule?.follows;
    } catch {
      continue;
    }
    const named = Array.isArray(follows) && follows.some((f) => typeof f === "object" && f !== null && [(f as { arc?: unknown }).arc].flat().includes(arc));
    if (named && (await store.getArcRun(other.id))) out.push(other.id);
  }
  return out;
}

/**
 * A person corrects the outcome an arc ended with: only for an arc that names outcomes and ended
 * after its last phase, and only until an arc that follows it has started. Logged, with who.
 */
export async function correctOutcome(store: Store, arc: Content, outcome: string, by: string, now: string): Promise<ArcRun> {
  const outcomes = outcomesOf(arc);
  if (!outcomes.length) throw new OutcomeProblem(`"${arc.title}" names no outcomes`);
  const run = await store.getArcRun(arc.id);
  if (!run || run.state !== "ended" || run.endCause !== "last_phase") throw new OutcomeProblem(`"${arc.title}" has not ended after its last phase, so it has no outcome to correct`);
  if (!outcomes.some((o) => o.id === outcome)) throw new OutcomeProblem(`${outcome} is not one of the outcomes of "${arc.title}" (${outcomes.map((o) => o.id).join(", ")})`);
  const started = await followersStarted(store, arc.id);
  if (started.length) throw new OutcomeProblem(`an arc that follows "${arc.title}" has started (${started.join(", ")}): its outcome is a record now`);
  if (run.outcome === outcome) return run;
  await store.updateArcRun(arc.id, { outcome }, now);
  await store.addArcLog(arc.id, "outcome", `the outcome was corrected by ${by}: ${outcomeLabel(outcomes, run.outcome) ?? "none"} became ${outcomeLabel(outcomes, outcome)}`, now);
  return (await store.getArcRun(arc.id)) as ArcRun;
}

/**
 * The world changes of an arc's phases whose creatures drop their own loot (`loot=stock`, GM bridge 10, #566), each named
 * for a person: `phase 2 "The raid", world change 1: <what it places>`. A ruleset that refuses them refuses the arc's
 * approval, its place on the roadmap and its start, naming these rows (`stockLootRule` in ruleset.ts).
 */
export function stockLootRows(phases: readonly ArcPhase[]): string[] {
  const out: string[] = [];
  phases.forEach((phase, i) => (phase.world ?? []).forEach((w, j) => {
    if (w.loot === "stock") out.push(`phase ${i + 1} "${phase.title}", world change ${j + 1}: ${worldText(w)}`);
  }));
  return out;
}
