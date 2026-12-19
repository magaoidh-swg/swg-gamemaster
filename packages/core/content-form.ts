/**
 * A content entry's fields, described once (#433).
 *
 *   the checks' own constants (store.ts, content.ts, arc.ts, world.ts, pattern.ts, schedule.ts, attendance.ts, scope.ts, news.ts)
 *     → CONTENT_FORM: every limit, every list of choices and every shape of a name
 *       → contentSchema(): the JSON Schema of an entry, read by the tool `draft` (its parameters)
 *       → apps/web/src/lib/content-form.generated.ts (`bun run gen`): the same two for the pages, which cannot
 *         import this package: the form's rules (arc-form.ts, lore-form.ts) and the form tools the Writer is
 *         offered read it there
 *
 * Nothing here decides: the checks do, when an entry is saved or checked (content-check.ts). This says the same
 * numbers and names to whoever fills a form in, a person or an agent, and packages/core/content-form.test.ts holds
 * every one of them to what the checks refuse. Pure: no I/O.
 */
import { ARC_AUDIENCE_MAX, ARC_COUNT_BY, ARC_COUNT_MAX, ARC_COUNTS_MAX, ARC_OUTCOME_ID, ARC_OUTCOME_LABEL_MAX, ARC_OUTCOMES_MAX, ARC_OUTCOMES_MIN, ARC_PHASE_DAYS_MAX, ARC_PHASE_STORIES_MAX, ARC_PHASE_TEXT_MAX, ARC_PHASE_TITLE_MAX, ARC_PHASES_MAX, ARC_REWARD_COUNT_MAX, ARC_REWARD_KINDS, ARC_REWARD_NAME, ARC_REWARDS_MAX, RESOURCE_PLANET, RESOURCE_TYPE } from "./arc.js";
import { LEVEL_MAX, LOOT_REWARD_COUNT_MAX, LOOT_REWARD_NAME } from "./budget.js";
import { ATTENDANCE_MINUTES_DEFAULT, ATTENDANCE_MINUTES_MAX, ATTENDANCE_WORD, EVENT_REWARD_COUNT_MAX } from "./attendance.js";
import { RESOURCE_DAYS_MAX, WAR_SHARE_MIN, WAR_SIDES } from "./conditions.js";
import { CONTENT_DATA_MAX } from "./content.js";
import { HOLIDAY_NAMES } from "./holidays.js";
import { KIND_DATA_FIELDS } from "./kind-fields.js";
import { NEWS_DAYS, NEWS_DAYS_MAX, NEWS_PLANET, NEWS_TEXT_MAX } from "./news.js";
import { PATTERN_CLASS, PATTERN_CLASSES_MAX, PATTERN_MIN_DAYS_DEFAULT, PATTERN_SLOTS } from "./pattern.js";
import { SCHEDULE_AFTER_DAYS_MAX, SCHEDULE_FOLLOWS_MAX, SCHEDULE_MAX_DAYS, SCHEDULE_MINUTES_MAX, SCHEDULE_NOT_WITH_MAX, SCHEDULE_PLAYERS_MAX } from "./schedule.js";
import { SCOPE_LEVEL_MAX, SCOPE_LEVEL_MIN, SCOPE_PLANETS_MAX, SIDES } from "./scope.js";
import { wordsOf } from "./when.js";
import { CONTENT_ID, CONTENT_KINDS, CONTENT_SUMMARY_MAX, CONTENT_TEXT_MAX, CONTENT_TITLE_MAX } from "./store.js";
import { LAIR_TYPE, WORLD_ABOUT_MAX, WORLD_CAST, WORLD_CHANGES_MAX, WORLD_COORDINATE_MAX, WORLD_COUNT_MAX, WORLD_KINDS, WORLD_LEVEL_MAX, WORLD_MOBILE, WORLD_MOOD, WORLD_NAME_MAX, WORLD_PLANET, WORLD_POINTS_MAX, WORLD_RADIUS_MAX, WORLD_REGION, WORLD_RESPAWN_MAX, WORLD_RESPAWN_MIN, WORLD_SIDES, WORLD_TEMPLATE, WORLD_WEATHERS, WORLD_YAW_MAX, WORLD_YAW_MIN } from "./world.js";

/** Every limit, choice and shape of a content entry's fields. Each value is a constant one of the checks uses. */
export const CONTENT_FORM = {
  kinds: [...CONTENT_KINDS],
  /** The limits of an entry's own fields and of an arc's. */
  limits: {
    title: CONTENT_TITLE_MAX,
    summary: CONTENT_SUMMARY_MAX,
    text: CONTENT_TEXT_MAX,
    /** The structured fields together, as they are stored. */
    data: CONTENT_DATA_MAX,
    audience: ARC_AUDIENCE_MAX,
    phases: ARC_PHASES_MAX,
    phaseTitle: ARC_PHASE_TITLE_MAX,
    phaseText: ARC_PHASE_TEXT_MAX,
    phaseDays: ARC_PHASE_DAYS_MAX,
    count: ARC_COUNT_MAX,
    counts: ARC_COUNTS_MAX,
    rewards: ARC_REWARDS_MAX,
    phaseStories: ARC_PHASE_STORIES_MAX,
    rewardCount: ARC_REWARD_COUNT_MAX,
    /** A loot reward (#392): the most rolls, and the highest level its table is rolled at. */
    lootRolls: LOOT_REWARD_COUNT_MAX,
    lootLevel: LEVEL_MAX,
    untilDays: RESOURCE_DAYS_MAX,
    /** The least share of a war region's score a war rule may name, in percent (#499). */
    warShareMin: WAR_SHARE_MIN,
    outcomesMin: ARC_OUTCOMES_MIN,
    outcomesMax: ARC_OUTCOMES_MAX,
    outcomeLabel: ARC_OUTCOME_LABEL_MAX,
    worldChanges: WORLD_CHANGES_MAX,
    worldCount: WORLD_COUNT_MAX,
    worldRadius: WORLD_RADIUS_MAX,
    worldName: WORLD_NAME_MAX,
    worldAbout: WORLD_ABOUT_MAX,
    warPoints: WORLD_POINTS_MAX,
    level: WORLD_LEVEL_MAX,
    coordinate: WORLD_COORDINATE_MAX,
    yawMin: WORLD_YAW_MIN,
    yawMax: WORLD_YAW_MAX,
    patternClasses: PATTERN_CLASSES_MAX,
    patternDays: RESOURCE_DAYS_MAX,
    /** The fewest days left a pattern asks of a type when it names none. */
    patternDaysDefault: PATTERN_MIN_DAYS_DEFAULT,
    scheduleMaxDays: SCHEDULE_MAX_DAYS,
    schedulePlayers: SCHEDULE_PLAYERS_MAX,
    scheduleMinutes: SCHEDULE_MINUTES_MAX,
    scheduleAfterDays: SCHEDULE_AFTER_DAYS_MAX,
    scheduleFollows: SCHEDULE_FOLLOWS_MAX,
    scheduleNotWith: SCHEDULE_NOT_WITH_MAX,
  },
  /** The limits of the other kinds' fields: a world change's delay, an event's attendance, where an entry applies, a headline. */
  more: {
    /** The most planets "where it applies" may name. */
    planets: SCOPE_PLANETS_MAX,
    /** The lowest and the highest level "who and where" may name. */
    levelMin: SCOPE_LEVEL_MIN,
    levelMax: SCOPE_LEVEL_MAX,
    respawnMin: WORLD_RESPAWN_MIN,
    respawnMax: WORLD_RESPAWN_MAX,
    attendanceMinutes: ATTENDANCE_MINUTES_MAX,
    attendanceMinutesDefault: ATTENDANCE_MINUTES_DEFAULT,
    eventRewardCount: EVENT_REWARD_COUNT_MAX,
    /** A headline of the news: its length, and how many days it is news. */
    newsText: NEWS_TEXT_MAX,
    newsDays: NEWS_DAYS_MAX,
    newsDaysDefault: NEWS_DAYS,
  },
  choices: {
    rewardKinds: [...ARC_REWARD_KINDS],
    /** What a phase may count by itself (#497). */
    countBy: [...ARC_COUNT_BY],
    worldKinds: [...WORLD_KINDS],
    sides: [...WORLD_SIDES],
    /** The sides "who and where" may name: a character on leave counts as neutral. */
    whoSides: [...SIDES],
    weathers: [...WORLD_WEATHERS],
    /** The slots a pattern's words may hold. */
    slots: [...PATTERN_SLOTS],
    holidays: [...HOLIDAY_NAMES],
  },
  /** The shape a name is taken in, as the source of a regular expression. A name that passes is still looked up in the game. */
  shapes: {
    /** An item, an experience type or a buff, as a reward names it. */
    rewardName: ARC_REWARD_NAME.source,
    /** A reviewed loot table as a loot reward names it (#392): table or table:column. */
    lootName: LOOT_REWARD_NAME.source,
    creature: WORLD_MOBILE.source,
    cast: WORLD_CAST.source,
    template: WORLD_TEMPLATE.source,
    lair: LAIR_TYPE.source,
    planet: WORLD_PLANET.source,
    region: WORLD_REGION.source,
    mood: WORLD_MOOD.source,
    resourceType: RESOURCE_TYPE.source,
    resourcePlanet: RESOURCE_PLANET.source,
    resourceClass: PATTERN_CLASS.source,
    outcomeId: ARC_OUTCOME_ID.source,
    contentId: CONTENT_ID.source,
    attendanceWord: ATTENDANCE_WORD.source,
    newsPlanet: NEWS_PLANET.source,
  },
} as const;

type Json = Record<string, unknown>;

const L = CONTENT_FORM.limits;
const M = CONTENT_FORM.more;
const C = CONTENT_FORM.choices;
const S = CONTENT_FORM.shapes;

const line = (max: number, description: string): Json => ({ type: "string", minLength: 1, maxLength: max, description });
const whole = (min: number, max: number, description: string): Json => ({ type: "integer", minimum: min, maximum: max, description });
const name = (pattern: string, description: string): Json => ({ type: "string", pattern, description });
const coordinate = (axis: string): Json => ({ type: "number", minimum: -L.coordinate, maximum: L.coordinate, description: `${axis}, from -${L.coordinate} to ${L.coordinate}: a point a player can stand on.` });

/** An entry's own fields, whatever its kind: the ones every form has. */
export function commonFields(): Json {
  return {
    title: line(L.title, `One line of up to ${L.title} characters.`),
    summary: line(L.summary, `One or two sentences an agent can skim: one line of up to ${L.summary} characters.`),
    text: { type: "string", minLength: 1, maxLength: L.text, description: `The content itself, up to ${L.text} characters.` },
  };
}

/** When an entry runs, and who and where it is for: beside its own fields, not in `data`. */
export function placingFields(): Json {
  return {
    starts: { type: "string", description: "Themes, events and arcs: when it begins, e.g. 2026-12-19T18:00:00Z. An event needs it." },
    ends: { type: "string", description: "Themes, events and arcs: when it ends. A theme or an event that does not repeat is ended by the clock then." },
    planets: {
      type: "array",
      maxItems: M.planets,
      items: name(S.planet, "A planet, as the game names it: tatooine."),
      description: "Where it applies: the planets it is for, such as [\"tatooine\", \"rori\"]. Leave out for everywhere (on a rewrite: as it was); [] for everywhere. Not for a place, a story, or an event that names a holiday.",
    },
    sides: {
      type: "array",
      maxItems: C.whoSides.length,
      items: { type: "string", enum: [...C.whoSides] },
      description: `A theme, a server event or an arc: the sides it is for, such as ["rebel"]: ${C.whoSides.join(", ")} (a character on leave counts as neutral). Leave out for every side (on a rewrite: as it was); [] for every side. The service tells it only to characters of those sides and puts no other in an arc's ledger. Not for an event that names a holiday or counts attendance.`,
    },
    levels: {
      type: "object",
      additionalProperties: false,
      properties: {
        min: whole(M.levelMin, M.levelMax, "The lowest level it is for. Left out: 1."),
        max: whole(M.levelMin, M.levelMax, "The highest level it is for. Left out: 90."),
      },
      description: `A theme, a server event or an arc: the levels it is for, such as {"min": 20, "max": 40}, each from ${M.levelMin} to ${M.levelMax}. Leave out for every level (on a rewrite: as it was); {} for every level. The service tells it only to characters of those levels and puts no other in an arc's ledger. Not for an event that names a holiday or counts attendance.`,
    },
  };
}

/** A headline of the news, as the News page's form and the tool `news` take one. */
export function newsFields(): Json {
  return {
    text: line(M.newsText, `The headline: one or two sentences as a news bulletin would put it, one line of up to ${M.newsText} characters.`),
    planet: name(S.newsPlanet, "The planet it is news on, as the game names it: naboo. Left out or empty: everywhere."),
    days: { type: "number", minimum: 1, maximum: M.newsDays, description: `How many days it is news, from 1 to ${M.newsDays} (${M.newsDaysDefault} when left out).` },
  };
}

/** One reward of an arc's phase. */
export function rewardSchema(): Json {
  return {
    type: "object",
    required: ["kind"],
    additionalProperties: false,
    properties: {
      kind: { type: "string", enum: C.rewardKinds, description: "What is paid: credits and xp need count; static_item, xp, buff and loot need name. loot: rolls of one of the game's reviewed loot tables; the game decides what each roll makes, and the budgets count each roll at the most its table can make." },
      name: name(S.rewardName, "static_item: the item (catalog kind=item). xp: the experience type (catalog kind=xp). buff: the buff (catalog kind=buff). loot: a reviewed loot table, table or table:column (catalog kind=loot). As the game names it. Not for credits."),
      count: whole(1, L.rewardCount, `The amount of credits or experience, how many of the item, or for loot the rolls (1 to ${L.lootRolls}, default 1).`),
      level: whole(1, L.lootLevel, "loot: the level its table is rolled at. Left out: each character's level when it is paid. Not for the other kinds."),
    },
  };
}

/** One world change of an arc's phase: what the phase puts into the world while it runs. */
export function worldChangeSchema(): Json {
  return {
    type: "object",
    required: ["kind"],
    additionalProperties: false,
    properties: {
      kind: { type: "string", enum: C.worldKinds, description: "npc: characters kept at a place. object: a thing placed there. lair: one of the game's lairs. weather: a planet's weather. gcw: a push on a region's war score." },
      planet: name(S.planet, "The planet, as the game names it: tatooine. Not for a gcw push that names region."),
      x: coordinate("x"),
      z: coordinate("z"),
      mobile: name(S.creature, "npc: the creature (catalog kind=creature), or cast, never both."),
      cast: name(S.cast, "npc: the id of a cast entry of the lore, in place of mobile."),
      name: { type: "string", maxLength: L.worldName, description: `npc, object: the name shown, one line of up to ${L.worldName} characters.` },
      count: whole(1, L.worldCount, "npc: how many."),
      radius: whole(0, L.worldRadius, "npc: how far around the point they stand, in metres."),
      level: whole(1, L.level, "npc: their level. lair: the level of what it spawns (needed)."),
      attackable: { type: "boolean", description: "npc: can be fought." },
      respawn: whole(M.respawnMin, M.respawnMax, "npc: seconds until one that was defeated is back."),
      loot: { type: "string", enum: ["none", "stock"], description: "npc, lair: what a creature drops when killed. none (the default): nothing. stock: its own loot table and cash, a gift the ruleset may hold back." },
      xp: { type: "string", enum: ["stock", "none"], description: "npc, lair: the combat experience a kill gives. stock (the default): the game's own. none: nothing." },
      wander: { type: "boolean", description: "npc: walks around the point." },
      listens: { type: "boolean", description: "npc: one an agent speaks through. Never with answers, attackable or a count above 1." },
      answers: { type: "boolean", description: "npc: one that answers players by itself. Needs cast or about." },
      about: { type: "string", maxLength: L.worldAbout, description: `npc: who it is, for one that answers by itself, up to ${L.worldAbout} characters.` },
      offers: {
        type: "object",
        description: "npc: offers one of this phase's stories to whoever says the word near it, in the game's yes/no window, while the server lets characters offer stories. One character; never with listens or attackable.",
        required: ["story", "word"],
        additionalProperties: false,
        properties: { story: name(S.contentId, "The id of a story this phase names (stories)."), word: name(S.attendanceWord, "One word a player says near the character, such as Bounty.") },
      },
      mood: name(S.mood, "npc: its bearing, as the game names it."),
      yaw: whole(L.yawMin, L.yawMax, "npc, object: the way it faces, in degrees."),
      template: name(S.template, "object: the server object template, under object/static/ or object/tangible/."),
      lair: name(S.lair, "lair: the lair type, a table of the game's datatables/npc_lair/, such as bantha_herd."),
      weather: { type: "string", enum: C.weathers, description: "weather: what the whole planet gets." },
      side: { type: "string", enum: C.sides, description: "gcw: the side that gains." },
      points: whole(1, L.warPoints, "gcw: the points it gains."),
      region: name(S.region, "gcw: the war score category, such as gcw_region_tatooine_9; or give planet, x and z for the region at that point."),
      onMap: { type: "object", description: "npc, object, lair: list the place on the planetary map while the phase runs.", required: ["name", "category"], additionalProperties: false, properties: { name: line(L.worldName, "As players read it on the map."), category: { type: "string", description: "One of the game's map categories." } } },
    },
  };
}

/**
 * A fact of the game an `until` names (packages/core/arc.ts, checkUntil): kind resource takes type, planet and days; kind
 * war takes region, side and share (#499). One flat object, so every model's tool schema takes it; the service refuses
 * a field of the other kind.
 */
function untilSchema(what: string): Json {
  return {
    type: "object",
    description: `${what}: kind resource, a resource type is gone or has days left or fewer (type, planet, days); kind war, a side holds a war region (region, side, share).`,
    required: ["kind"],
    additionalProperties: false,
    properties: {
      kind: { type: "string", enum: ["resource", "war"] },
      type: name(S.resourceType, "resource: the resource type's name as the resource report gives it, such as Oxaxis."),
      planet: name(S.resourcePlanet, "resource: gone from this planet; left out, from every planet."),
      days: whole(1, L.untilDays, "resource: days left or fewer; left out, gone."),
      region: name(S.region, "war: the war region as the game's score names it, such as gcw_region_tatooine_9."),
      side: { type: "string", enum: [...WAR_SIDES], description: "war: the side that holds it." },
      share: whole(L.warShareMin, 100, "war: the least share of the region's score, in percent; left out, more than half."),
    },
  };
}

/** One phase of an arc. */
export function phaseSchema(): Json {
  const outcome = (when: string): Json => name(S.outcomeId, `The last phase only: the id of the outcome the arc ends with when the phase ends on ${when}.`);
  return {
    type: "object",
    required: ["title", "text"],
    additionalProperties: false,
    properties: {
      title: line(L.phaseTitle, `One line of up to ${L.phaseTitle} characters.`),
      text: { type: "string", minLength: 1, maxLength: L.phaseText, description: `What is true while the phase runs and what a game master should stage, up to ${L.phaseText} characters.` },
      days: { type: "number", exclusiveMinimum: 0, maximum: L.phaseDays, description: "Ends the phase by the clock." },
      count: whole(1, L.count, "Ends the phase when that many are counted. Needs counts."),
      counts: line(L.counts, `What is counted, in a few words: up to ${L.counts} characters.`),
      atLeastDays: { type: "number", exclusiveMinimum: 0, maximum: L.phaseDays, description: "With count: the phase does not end on its count before that many days. Never more than days." },
      rewards: { type: "array", maxItems: L.rewards, description: "Paid to everyone in the phase's ledger when it ends.", items: rewardSchema() },
      until: untilSchema("Ends the phase on a fact of the game"),
      world: { type: "array", maxItems: L.worldChanges, description: "What the phase puts into the world while it runs.", items: worldChangeSchema() },
      stories: {
        type: "array",
        maxItems: L.phaseStories,
        uniqueItems: true,
        description: "The playable stories of the lore that belong to the phase, by id: each approved, and played inside where the arc applies. A character who finishes one while the phase runs is in its ledger, once for each story.",
        items: name(S.contentId, "The id of an approved playable story (lore kind=story)."),
      },
      countBy: { type: "string", enum: C.countBy, description: "story: the count is moved by the service, one for each character's first finished story of the phase, and not by arc action=count. Needs count, counts and stories." },
      onTime: outcome("its days"),
      onCount: outcome("its count"),
      onFact: outcome("its until"),
    },
  };
}

/** The fields of a group that are named, in the group's own order: the words of a schedule one kind takes. */
function wordsOnly(group: Json, names: readonly string[]): Json {
  return { ...group, properties: Object.fromEntries(Object.entries(group.properties as Json).filter(([key]) => names.includes(key))) };
}

/**
 * `data.schedule`, with every word a schedule may hold (`WHEN_WORDS`, when.ts). A theme, a server event and an arc
 * each take some of them: `wordsOf(kind)`, which `KIND_DATA_FIELDS` names under `only` and `checkWhen` holds.
 */
export function scheduleSchema(): Json {
  const id = name(S.contentId, "The id of an entry of the lore.");
  return {
    type: "object",
    description: "When it runs or is in force, beside starts and ends. An arc: its words below; a person still puts it on the roadmap; not with pattern. A server event: repeat only. A theme: its words below, all of which must hold at once; none: always in force.",
    additionalProperties: false,
    properties: {
      startBy: { type: "string", format: "date-time", description: "Not started by then, it is missed." },
      maxDays: whole(1, L.scheduleMaxDays, "An arc: it ends after that many days at the latest. A theme: how many days it stays in force after the arc it follows ended (needs follows)."),
      players: { type: "object", additionalProperties: false, description: "Characters online: min, max or both.", properties: { min: whole(0, L.schedulePlayers, "At least."), max: whole(0, L.schedulePlayers, "At most."), minutes: whole(0, L.scheduleMinutes, "For that long.") } },
      follows: {
        type: "array",
        maxItems: L.scheduleFollows,
        description: "It follows other arcs. An arc: it may start when one ended. A theme: in force from the day one ended with one of the outcomes named.",
        items: { type: "object", required: ["arc"], additionalProperties: false, properties: { arc: { type: "array", minItems: 1, maxItems: L.scheduleFollows, items: id }, outcomes: { type: "array", maxItems: 8, items: name(S.outcomeId, "An outcome's id.") }, afterDays: whole(0, L.scheduleAfterDays, "Days more.") } },
      },
      notWith: { type: "array", maxItems: L.scheduleNotWith, description: "Arcs it does not run with.", items: id },
      during: name(S.contentId, "The id of an event of the lore. An arc: it may start only while that event is in force. A theme: in force exactly while that event is."),
      with: name(S.contentId, "A theme: the id of an arc of the lore; the theme is in force while that arc runs."),
      until: untilSchema("A theme: out of force when this fact of the game is true"),
      endsWithEvent: { type: "boolean", description: "It ends when that event ends. Needs during." },
      hold: { type: "object", required: ["playersBelow"], additionalProperties: false, description: "It stands still while few are online.", properties: { playersBelow: whole(1, L.schedulePlayers, "Fewer characters online than this."), minutes: whole(0, L.scheduleMinutes, "For that long.") } },
      repeat: { type: "string", enum: ["yearly"], description: "Every year. A server event and a theme: the window (starts to ends, both needed, shorter than a year) comes back each year by itself, and the entry is never ended. An arc: when it is over, next year's draft is written for a person to approve." },
    },
  };
}

/** A theme's structured fields: when it is in force, and the two lines the news prints when it turns (#486). */
export function themeFields(): Json {
  return {
    schedule: wordsOnly(scheduleSchema(), wordsOf("theme")),
    headlines: {
      type: "object",
      description: "A theme: what the news says when it comes into force and when it goes out of it. Both optional; without one, nothing is said.",
      additionalProperties: false,
      properties: {
        begins: line(M.newsText, `The headline when the theme comes into force: one line of up to ${M.newsText} characters.`),
        ends: line(M.newsText, `The headline when it goes out of force: one line of up to ${M.newsText} characters.`),
      },
    },
  };
}

/** An arc's structured fields: phases, how it can end, when it runs, a pattern, who it is for. */
export function arcFields(): Json {
  return {
    phases: { type: "array", minItems: 1, maxItems: L.phases, description: "An arc: its phases, in order.", items: phaseSchema() },
    outcomes: {
      type: "array",
      minItems: L.outcomesMin,
      maxItems: L.outcomesMax,
      description: "An arc: the ways it can end, or left out.",
      items: { type: "object", required: ["id", "label"], additionalProperties: false, properties: { id: name(S.outcomeId, 'Such as "held".'), label: line(L.outcomeLabel, `What the news says: one line of up to ${L.outcomeLabel} characters.`) } },
    },
    audience: line(L.audience, `An arc: a line of who it is for, up to ${L.audience} characters, kept from before an entry said its sides and levels (#496). It is told as written and holds nobody; no form offers it. Say who an arc is for with sides and levels.`),
    // an arc's words of when: the rows of the one schedule (scheduleSchema) an arc takes
    schedule: wordsOnly(scheduleSchema(), wordsOf("arc")),
    pattern: {
      type: "object",
      description: `An arc written once for every new resource type that fits; its words hold the slots ${C.slots.join(" ")}. No schedule and no dates.`,
      required: ["classes"],
      additionalProperties: false,
      properties: {
        classes: { type: "array", minItems: 1, maxItems: L.patternClasses, items: name(S.resourceClass, "A resource class as the game's tables name it: iron_kammris.") },
        planet: name(S.resourcePlanet, "Only types on this planet."),
        rare: { type: "boolean", description: "Rare types only." },
        minDays: whole(1, L.patternDays, `The fewest days left a type may have (${L.patternDaysDefault} when left out).`),
      },
    },
  };
}

/** The other kinds' structured fields: a place, a cast member, an event. */
export function otherFields(): Json {
  return {
    planet: name(S.planet, "A place: its planet, as the game names it."),
    x: coordinate("A place: x"),
    z: coordinate("A place: z"),
    // a cast member's names are looked up in the game when it is saved; no check of its shape stands before that
    mobile: { type: "string", description: "A cast member: the creature it appears as (catalog kind=creature)." },
    mood: { type: "string", description: "A cast member: its bearing, as the game names it." },
    knows: { type: "array", items: { type: "string" }, description: "A cast member: short facts it knows. When it answers players by itself, it knows nothing beyond them." },
    holiday: { type: "string", enum: C.holidays, description: "An event: one of the game's own holidays, started on starts and stopped on ends." },
    attendance: {
      type: "object",
      description: "An event that counts who came and pays each the same token when it ends. Needs ends.",
      required: ["herald", "reward"],
      additionalProperties: false,
      properties: {
        herald: {
          type: "object",
          description: "The character who counts who came. It always listens and cannot be fought.",
          required: ["planet", "x", "z"],
          additionalProperties: false,
          properties: {
            planet: name(S.planet, "Its planet."),
            x: coordinate("x"),
            z: coordinate("z"),
            mobile: name(S.creature, "The creature, or cast."),
            cast: name(S.cast, "The id of a cast entry of the lore, in place of mobile."),
            name: { type: "string", maxLength: L.worldName },
            yaw: whole(L.yawMin, L.yawMax, "The way it faces, in degrees."),
            mood: name(S.mood, "Its bearing."),
            onMap: { type: "object" },
          },
        },
        minutes: whole(1, M.attendanceMinutes, `How long near the herald counts as present (${M.attendanceMinutesDefault} when left out).`),
        word: name(S.attendanceWord, "One word a player says to the herald to be counted."),
        reward: { type: "object", required: ["kind", "name"], additionalProperties: false, properties: { kind: { type: "string", enum: ["badge", "static_item"] }, name: { type: "string", description: "One of the game's tokens an event pays." }, count: whole(1, M.eventRewardCount, "How many each attendee gets; 1 for a badge.") } },
      },
    },
  };
}

/** Every structured field `data` may hold, by its name: an arc's, a theme's and the other kinds'. A story's quests are the driver's (its steps are its tools'). */
export function dataFields(): Json {
  // the schedule with every word: each kind's table and form shows the words it takes (KIND_DATA_FIELDS, `only`)
  return { ...arcFields(), ...otherFields(), ...themeFields(), schedule: scheduleSchema() };
}

/**
 * Which of `dataFields()` each kind's `data` holds, which of them a save refuses to go without, and which fields the
 * service writes itself: said once in kind-fields.ts, where the save reads it (checkContent refuses a field that is
 * not there, #494), and handed on here for the field tables of docs/design/domain.md and for the pages
 * (`bun run gen`). tests/generated.test.ts holds it to the checks. A story is not in it: its fields are PLAN_FIELDS
 * (plan.ts).
 */
export { KIND_DATA_FIELDS } from "./kind-fields.js";

/** What the pages get (`bun run gen` writes it to apps/web/src/lib/content-form.generated.ts). */
export function formDefinition(): Json {
  return {
    ...CONTENT_FORM,
    /** The fields each kind's `data` holds: the Server lore page says which of an entry's fields its kind does not have. */
    kindFields: KIND_DATA_FIELDS,
    schema: { common: commonFields(), placing: placingFields(), arc: arcFields(), other: otherFields(), theme: themeFields(), news: newsFields() },
  };
}
