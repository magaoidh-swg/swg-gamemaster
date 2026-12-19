// The arc form's rules, without React: what each field of an arc may hold, said on the field while a
// person types, and the list that keeps the save button off. They say what the service refuses when an
// arc is saved (packages/core: content.ts, arc.ts, world.ts, pattern.ts, schedule.ts), so the form never
// takes what the service would reject. Every limit, choice and shape is read from the one description of
// a content entry's fields (packages/core/content-form.ts, which `bun run gen` writes for the pages as
// content-form.generated.ts): none is written here. Tested as it is (packages/web/arc-form.test.ts,
// against the service's own checks).
//
// One function answers for a whole arc: `arcProblems`. Each problem names its field by a path into
// the arc as the service stores it (`data.phases.1.rewards.0.count`), so anything that builds an arc
// (the form, or a tool that fills the form) can ask the same question and say where the answer
// belongs.
import { CONTENT_FORM } from "./content-form.generated";

/** The limits of an arc's fields: the service's own constants. */
export const ARC_LIMITS = CONTENT_FORM.limits;

/** The service's choices, in the order the form offers them; one the form does not know yet comes last. */
function offered<T extends string>(choices: readonly T[], order: readonly string[]): readonly T[] {
  const at = (c: string) => (order.includes(c) ? order.indexOf(c) : order.length);
  return [...choices].sort((a, b) => at(a) - at(b));
}

export const ARC_REWARD_KINDS = offered(CONTENT_FORM.choices.rewardKinds, ["credits", "xp", "static_item", "buff", "loot"]);
export const ARC_WORLD_KINDS = offered(CONTENT_FORM.choices.worldKinds, ["npc", "object", "lair", "weather", "gcw"]);
export const ARC_SIDES = CONTENT_FORM.choices.sides;
export const ARC_WEATHERS = CONTENT_FORM.choices.weathers;
/** The slots a pattern's words may hold, in the order the form offers them. */
export const ARC_SLOTS = CONTENT_FORM.choices.slots;

const shape = (source: string): RegExp => new RegExp(source);

/** The shapes the service takes a name in. A name that passes is still looked up in the game when the arc is saved. */
export const ARC_SHAPES = {
  /** An item, an experience type or a buff, as a reward names it. */
  rewardName: shape(CONTENT_FORM.shapes.rewardName),
  /** A reviewed loot table, as a loot reward names it (#392). */
  lootName: shape(CONTENT_FORM.shapes.lootName),
  creature: shape(CONTENT_FORM.shapes.creature),
  cast: shape(CONTENT_FORM.shapes.cast),
  template: shape(CONTENT_FORM.shapes.template),
  lair: shape(CONTENT_FORM.shapes.lair),
  planet: shape(CONTENT_FORM.shapes.planet),
  region: shape(CONTENT_FORM.shapes.region),
  mood: shape(CONTENT_FORM.shapes.mood),
  resourceType: shape(CONTENT_FORM.shapes.resourceType),
  /** A planet as a resource rule or a pattern names it. */
  resourcePlanet: shape(CONTENT_FORM.shapes.resourcePlanet),
  resourceClass: shape(CONTENT_FORM.shapes.resourceClass),
  outcomeId: shape(CONTENT_FORM.shapes.outcomeId),
  contentId: shape(CONTENT_FORM.shapes.contentId),
} as const;

/** One thing the service would refuse: where it is, and why, in words for the field. */
export interface ArcProblem {
  /** The field, as a path into the arc: `title`, `data.phases.0.title`, `data.pattern.classes`. */
  path: string;
  /** Where it is, for the list beside the save button: "Phase 2, reward 1". */
  where: string;
  /** Why, for the field itself: "credits need an amount". */
  why: string;
  /** Nothing is there yet, so the field says so only once a person has been in it; a wrong value says so at once. */
  missing: boolean;
}

/** How a problem reads when its field is still empty. */
const MISSING = /^(needed|give |say |name |choose |credits need|experience needs|an arc has)/;

/** What an arc is checked as: its words, its structured fields, its dates, and the lists the game gave. */
export interface ArcInput {
  title: string;
  summary: string;
  text: string;
  /** The arc's structured fields, as an object or as the text the form keeps. */
  data: unknown;
  /** Not before and end by, as the form's date fields hold them; empty when not set. */
  starts?: string;
  ends?: string;
  /**
   * What this server can list, when it could: a value outside a list is refused here although the service checks only
   * its shape. Left out, only the shape is checked.
   */
  lists?: { classes?: readonly string[]; regions?: readonly string[] };
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : undefined);
const given = (v: unknown): boolean => v !== undefined && v !== null && v !== "";
const text = (v: unknown): string => (typeof v === "string" ? v : "");
const oneLine = (v: unknown, max: number): boolean => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max && !/[\r\n]/.test(v);
const whole = (v: unknown, min: number, max: number): boolean => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const above = (v: unknown, max: number): boolean => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max;
const n = (x: number) => x.toLocaleString("en-US");

function parse(data: unknown): Rec {
  if (typeof data !== "string") return rec(data) ?? {};
  try {
    return rec(JSON.parse(data || "{}")) ?? {};
  } catch {
    return {};
  }
}

/** Values that pass every check, in place of a pattern's slots: the service checks a pattern filled the same way. */
const SAMPLE = { type: "Sample", class: "Sample Class", planet: "tatooine", x: 0, z: 0, density: 0.5 };

/** What fills a pattern's slots. */
export interface SlotValues {
  type: string;
  class: string;
  planet: string;
  x?: number;
  z?: number;
  /** 0 to 1. */
  density?: number;
}

/** A text with its slots filled, as the service fills a pattern into a draft. A slot with no value stays as written. */
export function fillSlots(words: string, s: SlotValues): string {
  return words
    .replaceAll("{type}", s.type)
    .replaceAll("{class}", s.class)
    .replaceAll("{planet}", s.planet)
    .replaceAll("{x}", s.x === undefined ? "{x}" : String(Math.round(s.x)))
    .replaceAll("{z}", s.z === undefined ? "{z}" : String(Math.round(s.z)))
    .replaceAll("{density}", s.density === undefined ? "{density}" : `${Math.round(s.density * 100)} %`);
}

function fillValue(v: unknown, s: SlotValues): unknown {
  if (v === "{x}" && s.x !== undefined) return Math.round(s.x);
  if (v === "{z}" && s.z !== undefined) return Math.round(s.z);
  if (typeof v === "string") return fillSlots(v, s);
  if (Array.isArray(v)) return v.map((x) => fillValue(x, s));
  const r = rec(v);
  return r ? Object.fromEntries(Object.entries(r).map(([k, x]) => [k, fillValue(x, s)])) : v;
}

/** A slot put into a text where the cursor is (or over what is selected): the new text, and where the cursor goes. */
export function insertAt(value: string, start: number, end: number, slot: string): { value: string; caret: number } {
  const a = Math.max(0, Math.min(start, value.length));
  const b = Math.max(a, Math.min(end, value.length));
  return { value: value.slice(0, a) + slot + value.slice(b), caret: a + slot.length };
}

/** Does this arc carry a pattern (it is written once for every new resource type that fits)? */
export const hasPattern = (data: unknown): boolean => given(parse(data).pattern);

// ---------------------------------------------------------------- the checks, field by field

type Add = (path: string, where: string, why: string) => void;

function rewardProblems(value: unknown, path: string, where: string, add: Add): void {
  if (!given(value)) return;
  if (!Array.isArray(value) || value.length > ARC_LIMITS.rewards) return add(path, where, `at most ${ARC_LIMITS.rewards} rewards`);
  value.forEach((raw, i) => {
    const at = `${path}.${i}`;
    const what = `${where}, reward ${i + 1}`;
    const r = rec(raw);
    if (!r || !(ARC_REWARD_KINDS as readonly unknown[]).includes(r.kind)) return add(`${at}.kind`, what, "choose what is paid");
    if (r.kind !== "loot" && given(r.level)) add(`${at}.level`, what, "only a loot roll has a level");
    if (r.kind === "loot") {
      // rolls of a reviewed loot table (#392): which table, how many rolls, and the level they are rolled at
      if (!given(r.name)) add(`${at}.name`, what, "name the loot table");
      else if (typeof r.name !== "string" || !ARC_SHAPES.lootName.test(r.name.trim())) add(`${at}.name`, what, "the loot table is one of the reviewed tables (pick it from the list)");
      if (given(r.count) && !whole(r.count, 1, ARC_LIMITS.lootRolls)) add(`${at}.count`, what, `the rolls: a whole number from 1 to ${ARC_LIMITS.lootRolls}`);
      if (given(r.level) && !whole(r.level, 1, ARC_LIMITS.lootLevel)) add(`${at}.level`, what, `the level: a whole number from 1 to ${ARC_LIMITS.lootLevel}`);
      return;
    }
    const amount = r.kind === "static_item" ? "how many" : "the amount";
    if (r.count !== undefined && r.count !== null && !whole(r.count, 1, ARC_LIMITS.rewardCount)) add(`${at}.count`, what, `${amount}: a whole number of 1 or more`);
    if (r.kind === "credits") {
      if (!given(r.count)) add(`${at}.count`, what, "credits need an amount");
      return;
    }
    const name = r.kind === "xp" ? "the experience type" : r.kind === "buff" ? "the buff" : "the item";
    if (!given(r.name)) add(`${at}.name`, what, `name ${name}`);
    else if (typeof r.name !== "string" || !ARC_SHAPES.rewardName.test(r.name.trim())) add(`${at}.name`, what, `${name} is a name of the game's, with no spaces`);
    if (r.kind === "xp" && !given(r.count)) add(`${at}.count`, what, "experience needs an amount");
  });
}

/**
 * What is wrong with a war rule (#499), a phase's or a theme's until: a region of this game's war score table (`regions`,
 * when it could be read), a side, and a share from 51 to 100 when given. The same sentences for the arc form and the
 * theme's time.
 */
export function warRuleProblems(value: unknown, regions: readonly string[] = []): Array<{ what: "region" | "side" | "share"; problem: string }> {
  const u = rec(value) ?? {};
  const out: Array<{ what: "region" | "side" | "share"; problem: string }> = [];
  if (typeof u.region !== "string" || !ARC_SHAPES.region.test(u.region.trim())) out.push({ what: "region", problem: "choose the war region" });
  else if (regions.length && !regions.includes(u.region.trim())) out.push({ what: "region", problem: "not a war region of this game: choose one of its list" });
  if (u.side !== "imperial" && u.side !== "rebel") out.push({ what: "side", problem: "choose the side that holds it" });
  if (given(u.share) && !whole(u.share, ARC_LIMITS.warShareMin, 100)) out.push({ what: "share", problem: `the least share: a whole number from ${ARC_LIMITS.warShareMin} to 100, or empty for more than half` });
  return out;
}

function untilProblems(value: unknown, path: string, where: string, add: Add, regions: readonly string[] = []): void {
  if (!given(value)) return;
  const u = rec(value);
  if (u?.kind === "war") {
    for (const p of warRuleProblems(u, regions)) add(`${path}.${p.what}`, where, p.problem);
    return;
  }
  if (!u || u.kind !== "resource") return add(`${path}.type`, where, "choose the resource type");
  if (typeof u.type !== "string" || !ARC_SHAPES.resourceType.test(u.type.trim())) add(`${path}.type`, where, "the resource type: its name as the resource report gives it, such as Oxaxis");
  if (given(u.planet) && (typeof u.planet !== "string" || !ARC_SHAPES.resourcePlanet.test(u.planet.trim().toLowerCase()))) add(`${path}.planet`, where, "choose a planet of this game");
  if (given(u.days) && !whole(u.days, 1, ARC_LIMITS.untilDays)) add(`${path}.days`, where, `days left: a whole number from 1 to ${ARC_LIMITS.untilDays}`);
}

const NPC_ONLY = ["mobile", "cast", "count", "radius", "level", "attackable", "respawn", "wander", "listens", "answers", "about", "mood", "offers"] as const;
/** What a placed creature pays (GM bridge 10, #566): for characters and lairs only. */
const PAYOUT_KEYS = ["loot", "xp"] as const;

/** loot and xp of characters or a lair, in the game's own words. */
function payoutProblems(w: Rec, at: string, what: string, add: Add): void {
  if (given(w.loot) && w.loot !== "none" && w.loot !== "stock") add(`${at}.loot`, what, "loot: none (the default) or stock");
  if (given(w.xp) && w.xp !== "stock" && w.xp !== "none") add(`${at}.xp`, what, "xp: stock (the default) or none");
}
/** The word a player says to be offered a story: as an event's herald's word (packages/core/attendance.ts). */
const OFFER_WORD = /^[A-Za-z][A-Za-z'-]{1,29}$/;

function placeProblems(w: Rec, path: string, where: string, add: Add): void {
  if (typeof w.planet !== "string" || !ARC_SHAPES.planet.test(w.planet.trim().toLowerCase())) add(`${path}.planet`, where, "choose the planet");
  for (const key of ["x", "z"] as const) {
    if (w[key] === undefined || w[key] === null) add(`${path}.${key}`, where, `give ${key}, from -${n(ARC_LIMITS.coordinate)} to ${n(ARC_LIMITS.coordinate)}`);
    else if (typeof w[key] !== "number" || !Number.isFinite(w[key]) || Math.abs(w[key] as number) > ARC_LIMITS.coordinate) add(`${path}.${key}`, where, `${key}: a number from -${n(ARC_LIMITS.coordinate)} to ${n(ARC_LIMITS.coordinate)}`);
  }
}

function worldProblems(value: unknown, path: string, where: string, add: Add, regions: readonly string[] | undefined, stories: readonly unknown[] = []): void {
  if (!given(value)) return;
  if (!Array.isArray(value) || value.length > ARC_LIMITS.worldChanges) return add(path, where, `at most ${ARC_LIMITS.worldChanges} world changes`);
  value.forEach((raw, i) => {
    const at = `${path}.${i}`;
    const what = `${where}, world change ${i + 1}`;
    const w = rec(raw);
    if (!w || !(ARC_WORLD_KINDS as readonly unknown[]).includes(w.kind)) return add(`${at}.kind`, what, "choose what is put into the world");
    const not = (keys: readonly string[], why: string) => keys.filter((k) => given(w[k])).forEach((k) => add(`${at}.${k}`, what, `${k} ${why}`));
    if (w.kind === "gcw") {
      if (!(ARC_SIDES as readonly unknown[]).includes(w.side)) add(`${at}.side`, what, "choose the side that gains");
      if (!given(w.points)) add(`${at}.points`, what, `give the points, from 1 to ${n(ARC_LIMITS.warPoints)}`);
      else if (!whole(w.points, 1, ARC_LIMITS.warPoints)) add(`${at}.points`, what, `points: a whole number from 1 to ${n(ARC_LIMITS.warPoints)}`);
      if (given(w.region)) {
        if (typeof w.region !== "string" || !ARC_SHAPES.region.test(w.region.trim())) add(`${at}.region`, what, "choose the region");
        else if (regions?.length && !regions.includes(w.region.trim())) add(`${at}.region`, what, `${w.region} is not a war region of this game: choose one`);
      } else if (given(w.planet) || given(w.x) || given(w.z)) placeProblems(w, at, what, add);
      else add(`${at}.region`, what, "choose the region, or the place whose region it is");
      return not([...NPC_ONLY, ...PAYOUT_KEYS, "template", "name", "yaw", "onMap", "weather", "lair"], "is not for a push on the war score");
    }
    not(["region", "side", "points"], "is for a push on the war score");
    if (w.kind === "weather") {
      if (typeof w.planet !== "string" || !ARC_SHAPES.planet.test(w.planet.trim().toLowerCase())) add(`${at}.planet`, what, "choose the planet whose weather it sets");
      if (!(ARC_WEATHERS as readonly unknown[]).includes(w.weather)) add(`${at}.weather`, what, "choose the weather");
      return not([...NPC_ONLY, ...PAYOUT_KEYS, "x", "z", "template", "name", "yaw", "onMap", "lair"], "is not for the weather: it is the whole planet's");
    }
    not(["weather"], "is for the weather");
    placeProblems(w, at, what, add);
    if (w.kind === "lair") {
      if (!given(w.lair)) add(`${at}.lair`, what, "name the lair type");
      else if (typeof w.lair !== "string" || !ARC_SHAPES.lair.test(w.lair.trim())) add(`${at}.lair`, what, "the lair type: lower-case letters, digits and _, such as bantha_herd");
      if (!given(w.level)) add(`${at}.level`, what, `give the level, from 1 to ${ARC_LIMITS.level}`);
      else if (!whole(w.level, 1, ARC_LIMITS.level)) add(`${at}.level`, what, `level: a whole number from 1 to ${ARC_LIMITS.level}`);
      payoutProblems(w, at, what, add);
      return not([...NPC_ONLY.filter((k) => k !== "level"), "template", "name", "yaw"], "is not for a lair: its table says what spawns");
    }
    not(["lair"], "is for a lair");
    if (given(w.yaw) && !whole(w.yaw, ARC_LIMITS.yawMin, ARC_LIMITS.yawMax)) add(`${at}.yaw`, what, `facing: a whole number of degrees from ${ARC_LIMITS.yawMin} to ${ARC_LIMITS.yawMax}`);
    if (given(w.name) && (typeof w.name !== "string" || w.name.trim().length > ARC_LIMITS.worldName || /[\r\n]/.test(w.name))) add(`${at}.name`, what, `the name shown: one line of up to ${ARC_LIMITS.worldName} characters`);
    if (w.kind === "object") {
      if (!given(w.template)) add(`${at}.template`, what, "name the object's template");
      else if (typeof w.template !== "string" || !ARC_SHAPES.template.test(w.template.trim())) add(`${at}.template`, what, "the template: a path under object/static/ or object/tangible/ that ends in .iff");
      return not([...NPC_ONLY, ...PAYOUT_KEYS], "is for characters");
    }
    not(["template"], "is for an object");
    payoutProblems(w, at, what, add);
    if (given(w.mobile) === given(w.cast)) add(`${at}.mobile`, what, given(w.mobile) ? "a creature or a cast member, not both" : "name the creature, or choose a cast member");
    else if (given(w.mobile) && (typeof w.mobile !== "string" || !ARC_SHAPES.creature.test(w.mobile.trim()))) add(`${at}.mobile`, what, "the creature: lower-case letters, digits and _, such as tusken_raider");
    else if (given(w.cast) && (typeof w.cast !== "string" || !ARC_SHAPES.cast.test(w.cast.trim()))) add(`${at}.cast`, what, "choose a cast member of the lore");
    if (given(w.count) && !whole(w.count, 1, ARC_LIMITS.worldCount)) add(`${at}.count`, what, `how many: a whole number from 1 to ${ARC_LIMITS.worldCount}`);
    if (given(w.radius) && !whole(w.radius, 0, ARC_LIMITS.worldRadius)) add(`${at}.radius`, what, `spread: a whole number of metres from 0 to ${ARC_LIMITS.worldRadius}`);
    if (given(w.level) && !whole(w.level, 1, ARC_LIMITS.level)) add(`${at}.level`, what, `level: a whole number from 1 to ${ARC_LIMITS.level}`);
    if (given(w.about) && (typeof w.about !== "string" || w.about.trim().length > ARC_LIMITS.worldAbout)) add(`${at}.about`, what, `who it is: up to ${n(ARC_LIMITS.worldAbout)} characters`);
    for (const key of ["attackable", "wander", "listens", "answers"] as const) {
      if (given(w[key]) && typeof w[key] !== "boolean") add(`${at}.${key}`, what, `${key}: on or off`);
    }
    if (given(w.respawn) && !whole(w.respawn, CONTENT_FORM.more.respawnMin, CONTENT_FORM.more.respawnMax)) add(`${at}.respawn`, what, `back after a defeat: a whole number of seconds from ${CONTENT_FORM.more.respawnMin} to ${n(CONTENT_FORM.more.respawnMax)}`);
    if (given(w.mood) && (typeof w.mood !== "string" || !ARC_SHAPES.mood.test(w.mood.trim()))) add(`${at}.mood`, what, "mood: lower-case letters, digits and _");
    const many = typeof w.count === "number" && w.count > 1;
    if (w.listens === true && w.answers === true) add(`${at}.answers`, what, "it answers by itself or an agent speaks through it, not both");
    for (const [key, words] of [["listens", "one an agent speaks through"], ["answers", "one that answers by itself"]] as const) {
      if (w[key] !== true) continue;
      if (w.attackable === true) add(`${at}.attackable`, what, `${words} cannot be fought`);
      if (many) add(`${at}.count`, what, `${words} is one character`);
    }
    if (given(w.about) && text(w.about).trim() && w.answers !== true) add(`${at}.about`, what, "who it is: only for a character that answers by itself");
    // a character that offers one of the phase's stories to whoever says its word (#500)
    const offers = rec(w.offers);
    if (given(w.offers)) {
      if (!offers || !text(offers.story).trim()) add(`${at}.offers.story`, what, "choose the story it offers, one of the phase's");
      else if (!stories.includes(text(offers.story).trim())) add(`${at}.offers.story`, what, "the story it offers is one the phase names: add it to the phase's stories first");
      if (!offers || !OFFER_WORD.test(text(offers.word).trim())) add(`${at}.offers.word`, what, "the word: one word of 2 to 30 letters, such as Bounty");
      if (w.listens === true) add(`${at}.listens`, what, "one that offers a story is answered by the service, not spoken through by an agent");
      if (w.attackable === true) add(`${at}.attackable`, what, "one that offers a story cannot be fought");
      if (many) add(`${at}.count`, what, "one that offers a story is one character");
    }
    if (w.answers === true && !given(w.cast) && !text(w.about).trim()) add(`${at}.about`, what, "say who it is, or choose a cast member");
  });
}

/** A phase's playable stories and whether it counts by them (#497). Whether each is an approved story inside where the arc applies is the save's check. */
function storyProblems(p: Rec, at: string, where: string, add: Add, counts: boolean): void {
  const stories = p.stories;
  if (given(stories)) {
    if (!Array.isArray(stories) || stories.length > ARC_LIMITS.phaseStories) add(`${at}.stories`, where, `its stories: up to ${ARC_LIMITS.phaseStories}`);
    else if (stories.some((s) => typeof s !== "string" || !ARC_SHAPES.contentId.test(s.trim()))) add(`${at}.stories`, where, "its stories: choose stories of the lore");
    else if (new Set(stories.map((s) => (s as string).trim())).size !== stories.length) add(`${at}.stories`, where, "its stories: each story once");
  }
  if (!given(p.countBy)) return;
  if (p.countBy !== "story") add(`${at}.countBy`, where, "counted by its stories, or by hand");
  else if (!counts) add(`${at}.countBy`, where, "counted by its stories: give it a count first");
  else if (!Array.isArray(stories) || !stories.length) add(`${at}.countBy`, where, "counted by its stories: choose at least one story");
}

function phaseProblems(data: Rec, add: Add, regions: readonly string[] | undefined): void {
  const phases = data.phases;
  if (!Array.isArray(phases) || phases.length < 1 || phases.length > ARC_LIMITS.phases) return add("data.phases", "Phases", `an arc has 1 to ${ARC_LIMITS.phases} phases`);
  const outcomes = Array.isArray(data.outcomes) ? data.outcomes.map((o) => text(rec(o)?.id).trim()) : [];
  phases.forEach((raw, i) => {
    const at = `data.phases.${i}`;
    const where = `Phase ${i + 1}`;
    const p = rec(raw);
    if (!p) return add(at, where, "a phase has a title and a text");
    if (!text(p.title).trim()) add(`${at}.title`, where, "give it a title");
    else if (!oneLine(p.title, ARC_LIMITS.phaseTitle)) add(`${at}.title`, where, `the title: one line of up to ${ARC_LIMITS.phaseTitle} characters`);
    if (!text(p.text).trim()) add(`${at}.text`, where, "say what is true while it runs");
    else if (text(p.text).trim().length > ARC_LIMITS.phaseText) add(`${at}.text`, where, `the text: up to ${n(ARC_LIMITS.phaseText)} characters`);
    if (given(p.days) && !above(p.days, ARC_LIMITS.phaseDays)) add(`${at}.days`, where, `days: a number above 0, up to ${ARC_LIMITS.phaseDays}`);
    const counts = given(p.count);
    if (counts) {
      if (!whole(p.count, 1, ARC_LIMITS.count)) add(`${at}.count`, where, `the count: a whole number from 1 to ${n(ARC_LIMITS.count)}`);
      if (!text(p.counts).trim()) add(`${at}.counts`, where, "say what is counted");
      else if (text(p.counts).trim().length > ARC_LIMITS.counts) add(`${at}.counts`, where, `what is counted: up to ${ARC_LIMITS.counts} characters`);
    }
    if (given(p.atLeastDays)) {
      if (!above(p.atLeastDays, ARC_LIMITS.phaseDays)) add(`${at}.atLeastDays`, where, `not before: a number of days above 0, up to ${ARC_LIMITS.phaseDays}`);
      else if (!counts) add(`${at}.atLeastDays`, where, "not before: only with a count to hold back");
      else if (typeof p.days === "number" && (p.atLeastDays as number) > p.days) add(`${at}.atLeastDays`, where, `not before: more than its ${p.days} day(s)`);
    }
    storyProblems(p, at, where, add, counts);
    rewardProblems(p.rewards, `${at}.rewards`, where, add);
    untilProblems(p.until, `${at}.until`, where, add, regions);
    worldProblems(p.world, `${at}.world`, where, add, regions, Array.isArray(p.stories) ? p.stories.map((s) => text(s).trim()) : []);
    const last = i === phases.length - 1;
    for (const [key, needs, words] of [["onTime", "days", "its days"], ["onCount", "count", "its count"], ["onFact", "until", "its fact of the game"]] as const) {
      const v = p[key];
      if (!given(v)) continue;
      if (!last) add(`${at}.${key}`, where, "only the last phase gives an outcome");
      else if (typeof v !== "string" || !outcomes.includes(v.trim())) add(`${at}.${key}`, where, "choose one of the arc's outcomes");
      else if (!given(p[needs])) add(`${at}.${key}`, where, `it cannot end on ${words}: it has none`);
    }
  });
}

function outcomeProblems(data: Rec, add: Add): void {
  const raw = data.outcomes;
  if (!given(raw) || (Array.isArray(raw) && raw.length === 0)) return;
  if (!Array.isArray(raw) || raw.length < ARC_LIMITS.outcomesMin || raw.length > ARC_LIMITS.outcomesMax) return add("data.outcomes", "How it can end", `${ARC_LIMITS.outcomesMin} to ${ARC_LIMITS.outcomesMax} outcomes, or none`);
  const ids = raw.map((o) => text(rec(o)?.id).trim());
  raw.forEach((o, i) => {
    const r = rec(o) ?? {};
    const where = `Outcome ${i + 1}`;
    if (!text(r.label).trim()) return add(`data.outcomes.${i}.label`, where, "say how it ends");
    if (!oneLine(r.label, ARC_LIMITS.outcomeLabel)) return add(`data.outcomes.${i}.label`, where, `one line of up to ${ARC_LIMITS.outcomeLabel} characters`);
    if (!ARC_SHAPES.outcomeId.test(ids[i] ?? "")) return add(`data.outcomes.${i}.label`, where, "use letters or digits");
    if (ids.indexOf(ids[i] ?? "") !== i) add(`data.outcomes.${i}.label`, where, "the same as another outcome");
  });
}

function patternProblems(data: Rec, input: ArcInput, add: Add): void {
  const p = rec(data.pattern);
  const where = "Resource market";
  if (!p) return add("data.pattern.classes", where, "choose a resource class");
  const classes = p.classes;
  if (!Array.isArray(classes) || classes.length < 1) add("data.pattern.classes", where, "choose at least one resource class");
  else if (classes.length > ARC_LIMITS.patternClasses) add("data.pattern.classes", where, `at most ${ARC_LIMITS.patternClasses} resource classes`);
  else {
    const odd = classes.find((c) => typeof c !== "string" || !ARC_SHAPES.resourceClass.test(c.trim()) || (input.lists?.classes?.length ? !input.lists.classes.includes(c.trim()) : false));
    if (odd !== undefined) add("data.pattern.classes", where, `${String(odd)} is not a class this game makes resource types of: remove it`);
  }
  if (given(p.planet) && (typeof p.planet !== "string" || !ARC_SHAPES.resourcePlanet.test(p.planet.trim().toLowerCase()))) add("data.pattern.planet", where, "choose a planet of this game");
  if (given(p.rare) && typeof p.rare !== "boolean") add("data.pattern.rare", where, "rare only: on or off");
  if (given(p.minDays) && !whole(p.minDays, 1, ARC_LIMITS.patternDays)) add("data.pattern.minDays", where, `days left: a whole number from 1 to ${ARC_LIMITS.patternDays}`);
  if (data.schedule !== undefined || input.starts || input.ends) add("data.schedule", where, "an arc started from the resource market has no schedule and no dates: each draft gets its own");
}

function scheduleProblems(data: Rec, input: ArcInput, add: Add): void {
  const where = "When it runs";
  if (data.schedule === undefined || data.schedule === null) {
    if (input.starts && input.ends && Date.parse(input.starts) > Date.parse(input.ends)) add("ends", where, "end by is before not before");
    return;
  }
  const s = rec(data.schedule);
  if (!s) return add("data.schedule", where, "the schedule cannot be read");
  const at = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : undefined);
  const starts = at(input.starts);
  const ends = at(input.ends);
  if (starts !== undefined && ends !== undefined && starts > ends) add("ends", where, "end by is before not before");
  if (given(s.startBy)) {
    const by = at(s.startBy);
    if (by === undefined) add("data.schedule.startBy", where, "start by: a date and a time");
    else if (starts !== undefined && by < starts) add("data.schedule.startBy", where, "start by is before not before: the window would never open");
    else if (ends !== undefined && ends < by) add("ends", where, "end by is before start by: it could expire before it may start");
  }
  const range = (v: unknown, path: string, what: string, min: number, max: number) => {
    if (given(v) && !whole(v, min, max)) add(`data.schedule.${path}`, where, `${what}: a whole number from ${n(min)} to ${n(max)}`);
  };
  range(s.maxDays, "maxDays", "at most days", 1, ARC_LIMITS.scheduleMaxDays);
  if (given(s.players)) {
    const p = rec(s.players) ?? {};
    range(p.min, "players.min", "characters online, at least", 0, ARC_LIMITS.schedulePlayers);
    range(p.max, "players.max", "characters online, at most", 0, ARC_LIMITS.schedulePlayers);
    range(p.minutes, "players.minutes", "minutes", 0, ARC_LIMITS.scheduleMinutes);
    if (!given(p.min) && !given(p.max)) add("data.schedule.players.min", where, "characters online: give at least, at most or both");
    else if (typeof p.min === "number" && typeof p.max === "number" && p.min > p.max) add("data.schedule.players.max", where, "characters online: at least is above at most");
  }
  if (given(s.follows)) {
    if (!Array.isArray(s.follows) || s.follows.length > ARC_LIMITS.scheduleFollows) add("data.schedule.follows", where, `at most ${ARC_LIMITS.scheduleFollows} arcs it follows`);
    else
      s.follows.forEach((raw, i) => {
        const f = rec(raw) ?? {};
        const arcs = typeof f.arc === "string" ? [f.arc] : f.arc;
        if (!Array.isArray(arcs) || !arcs.length || arcs.some((a) => typeof a !== "string" || !ARC_SHAPES.contentId.test(a.trim()))) add(`data.schedule.follows.${i}.arc`, where, "choose the arc it follows");
        range(f.afterDays, `follows.${i}.afterDays`, "days more", 0, ARC_LIMITS.scheduleAfterDays);
      });
  }
  if (Array.isArray(s.notWith) && s.notWith.length > ARC_LIMITS.scheduleNotWith) add("data.schedule.notWith", where, `at most ${ARC_LIMITS.scheduleNotWith} arcs it does not run with`);
  if (s.endsWithEvent === true && !given(s.during)) add("data.schedule.endsWithEvent", where, "choose the event it ends with");
  if (given(s.hold)) {
    const h = rec(s.hold) ?? {};
    if (!whole(h.playersBelow, 1, ARC_LIMITS.schedulePlayers)) add("data.schedule.hold.playersBelow", where, `it stands still below: a whole number from 1 to ${n(ARC_LIMITS.schedulePlayers)}`);
    range(h.minutes, "hold.minutes", "minutes", 0, ARC_LIMITS.scheduleMinutes);
  }
}

/**
 * Everything the service would refuse in this arc when it is saved, as far as it can be told without the game: none
 * means the save's own check of its shape passes. What only the game can answer (a creature that does not exist, a
 * place where nobody can stand, a schedule that names an arc that is gone) is still the service's to refuse.
 */
export function arcProblems(input: ArcInput): ArcProblem[] {
  const out: ArcProblem[] = [];
  const add: Add = (path, where, why) => {
    if (!out.some((p) => p.path === path)) out.push({ path, where, why, missing: MISSING.test(why) });
  };
  for (const [key, label, max] of [["title", "Title", ARC_LIMITS.title], ["summary", "Summary", ARC_LIMITS.summary]] as const) {
    if (!input[key].trim()) add(key, label, "needed");
    else if (!oneLine(input[key], max)) add(key, label, `one line of up to ${max} characters`);
  }
  if (!input.text.trim()) add("text", "Text", "needed");
  else if (input.text.trim().length > ARC_LIMITS.text) add("text", "Text", `up to ${n(ARC_LIMITS.text)} characters`);
  const data = parse(input.data);
  if (JSON.stringify(data).length > ARC_LIMITS.data) add("data", "The arc", `its phases, rewards, world changes and schedule together are longer than is kept (${n(ARC_LIMITS.data)} characters): shorten a phase's text or remove a row`);
  const pattern = given(data.pattern);
  if (pattern) patternProblems(data, input, add);
  // a pattern is checked as the arc it makes: with its slots filled, as the service fills them
  const { pattern: _pattern, ...rest } = data;
  const filled = pattern ? (fillValue(rest, { ...SAMPLE, planet: text(rec(data.pattern)?.planet).trim().toLowerCase() || SAMPLE.planet }) as Rec) : data;
  phaseProblems(filled, add, input.lists?.regions);
  outcomeProblems(filled, add);
  if (!pattern) scheduleProblems(filled, input, add);
  if (given(filled.audience) && (typeof filled.audience !== "string" || filled.audience.trim().length > ARC_LIMITS.audience || /[\r\n]/.test(filled.audience))) {
    add("data.audience", "Who it is for", `one line of up to ${ARC_LIMITS.audience} characters`);
  }
  return out;
}

/** The problem of one field, by its path; undefined when the field is fine. */
export const problemAt = (problems: readonly ArcProblem[], path: string): string | undefined => problems.find((p) => p.path === path)?.why;

/** The problems as the list beside the save button: "Phase 2, reward 1: credits need an amount". */
export const missingList = (problems: readonly ArcProblem[]): string[] => problems.map((p) => `${p.where}: ${p.why}`);

// ---------------------------------------------------------------- the preview of a pattern's words

/** One live resource type, as far as the preview needs it (the resource report's view of it). */
export interface LiveType {
  name: string;
  class: string;
  label: string;
  planets: readonly string[];
  daysLeft: number;
  rare?: { onePlanet: boolean; top: readonly string[] };
}

/** A pattern as the form holds it. */
export interface PatternFields {
  classes: readonly string[];
  planet?: string;
  rare?: boolean;
  minDays?: number;
}

/** The planet a live type fits a pattern on, as the service decides it; undefined when it does not fit. */
export function fitsPattern(p: PatternFields, t: LiveType): string | undefined {
  if (!p.classes.includes(t.class)) return undefined;
  if (p.rare && !(t.rare && (t.rare.onePlanet || t.rare.top.length))) return undefined;
  if (t.daysLeft < (p.minDays ?? ARC_LIMITS.patternDaysDefault)) return undefined;
  if (p.planet) return t.planets.includes(p.planet) ? p.planet : undefined;
  return [...t.planets].sort()[0];
}

/** What the preview is filled with, and how true it is. */
export interface PreviewSample {
  values: SlotValues;
  /**
   * `fits`: a live type that would make a draft of this arc today. `live`: a live type, though none fits now.
   * `example`: made up, because this server has no resource report to take one from.
   */
  from: "fits" | "live" | "example";
}

/** The made-up type a preview shows when the server has no live one. */
export const EXAMPLE_SLOTS: SlotValues = { type: "Oxaxis", class: "Kammris Iron", planet: "tatooine", x: -1300, z: -3600, density: 0.91 };

/**
 * What to fill a pattern's preview with: a live type that fits, else any live type, else the example. The richest
 * point is asked of the planet's game server only when a draft is written, so its three slots are always the example's.
 */
export function previewSample(pattern: PatternFields, live: readonly LiveType[]): PreviewSample {
  const place = { x: EXAMPLE_SLOTS.x, z: EXAMPLE_SLOTS.z, density: EXAMPLE_SLOTS.density };
  for (const t of live) {
    const planet = fitsPattern(pattern, t);
    if (planet) return { values: { type: t.name, class: t.label, planet, ...place }, from: "fits" };
  }
  const any = live[0];
  if (any) return { values: { type: any.name, class: any.label, planet: (pattern.planet && any.planets.includes(pattern.planet) ? pattern.planet : [...any.planets].sort()[0]) ?? EXAMPLE_SLOTS.planet, ...place }, from: "live" };
  return { values: EXAMPLE_SLOTS, from: "example" };
}

// ---------------------------------------------------------------- war regions

export interface WarRegion {
  /** The id the game knows it by, which is what an arc saves: gcw_region_tatooine_9. */
  name: string;
  planet?: string;
  region: boolean;
  /** The game's own name for it, when the server could read it: "Tatooine Bestine". */
  label?: string;
}

/** The regions of one planet that a side can hold, in the game's own order of their numbers. */
export function regionsOf(regions: readonly WarRegion[], planet: string | undefined): WarRegion[] {
  const number = (r: WarRegion) => Number(/_(\d+)$/.exec(r.name)?.[1] ?? 0);
  return regions.filter((r) => r.region && r.planet === planet).sort((a, b) => number(a) - number(b));
}

/** The planet a region belongs to, by the game's table; undefined for one the table does not list. */
export const regionPlanet = (regions: readonly WarRegion[], name: string | undefined): string | undefined => regions.find((r) => r.name === name)?.planet;

/** The game's name for a region, by its id; undefined when the game's names could not be read or it has none. */
export const regionLabel = (regions: readonly WarRegion[], name: string | undefined): string | undefined => regions.find((r) => r.name === name)?.label;

/** A region for a sentence, as the service words it (packages/core/world.ts, regionWords): the game's name with the id after it, or the id alone. */
export function regionWords(regions: readonly WarRegion[], name: string): string {
  const label = regionLabel(regions, name);
  return label ? `${label} (${name})` : name;
}
