// The arc form's rules (apps/web/src/lib/arc-form.ts), held to what the service refuses when an arc is saved: the
// form says no exactly where the service's own check of an arc's shape would, and its limits are the service's.
import { describe, expect, it } from "vitest";
import { ARC_LIMITS, ARC_REWARD_KINDS, ARC_SHAPES, ARC_SIDES, ARC_SLOTS, ARC_WEATHERS, ARC_WORLD_KINDS, arcProblems, fillSlots, fitsPattern, hasPattern, insertAt, missingList, previewSample, problemAt, regionLabel, regionsOf, regionPlanet, regionWords, type ArcInput, type LiveType } from "../../apps/web/src/lib/arc-form.ts";
import { arcBudgetHint, budgetLine, creditsWorth, lootRowWords, payoutLevels, rewardRules, type TableRow } from "../../apps/web/src/lib/payout.ts";
import { EVENT_TOKEN_OPTIONS } from "../../apps/web/src/lib/attendance.ts";
import { ARC_AUDIENCE_MAX, ARC_COUNT_MAX, ARC_COUNTS_MAX, ARC_OUTCOME_ID, ARC_OUTCOME_LABEL_MAX, ARC_OUTCOMES_MAX, ARC_OUTCOMES_MIN, ARC_PHASE_DAYS_MAX, ARC_PHASE_STORIES_MAX, ARC_PHASE_TEXT_MAX, ARC_PHASE_TITLE_MAX, ARC_PHASES_MAX, ARC_REWARD_KINDS as CORE_REWARD_KINDS, ARC_REWARDS_MAX } from "../core/arc.ts";
import { arcCost, LEVEL_MAX, LOOT_REWARD_COUNT_MAX, payoutAt, rewardTable } from "../core/budget.ts";
import { RESOURCE_DAYS_MAX, WAR_SHARE_MIN } from "../core/conditions.ts";
import { checkContent, CONTENT_DATA_MAX, ContentProblem } from "../core/content.ts";
import { fillPattern, fits, PATTERN_CLASSES_MAX, PATTERN_MIN_DAYS_DEFAULT, PATTERN_SLOTS } from "../core/pattern.ts";
import type { TypeView } from "../core/resources.ts";
import { SCHEDULE_AFTER_DAYS_MAX, SCHEDULE_FOLLOWS_MAX, SCHEDULE_MAX_DAYS, SCHEDULE_MINUTES_MAX, SCHEDULE_NOT_WITH_MAX, SCHEDULE_PLAYERS_MAX } from "../core/schedule.ts";
import { CONTENT_SUMMARY_MAX, CONTENT_TEXT_MAX, CONTENT_TITLE_MAX } from "../core/store.ts";
import { regionWords as serviceRegionWords } from "../core/world.ts";
import { LAIR_TYPE, WORLD_ABOUT_MAX, WORLD_CHANGES_MAX, WORLD_COUNT_MAX, WORLD_KINDS, WORLD_NAME_MAX, WORLD_POINTS_MAX, WORLD_RADIUS_MAX, WORLD_SIDES, WORLD_TEMPLATE, WORLD_WEATHERS } from "../core/world.ts";

type Data = Record<string, unknown>;
const words = { title: "The raids", summary: "Raiders press on Anchorhead.", text: "Tusken raiders come down from the Jundland Wastes." };

/** Would the service save this arc? Its own check of the shape, as the save route and the tool `draft` run it. */
function serviceTakes(input: ArcInput): boolean {
  try {
    checkContent({ kind: "arc", title: input.title, summary: input.summary, text: input.text, data: input.data, starts: input.starts || undefined, ends: input.ends || undefined }, "the-raids");
    return true;
  } catch (e) {
    if (e instanceof ContentProblem) return false;
    throw e;
  }
}

const TWO = [
  { id: "held", label: "Anchorhead held" },
  { id: "fell", label: "Anchorhead fell" },
];

/** An arc that uses every part of the form, and passes. */
const full = (): Data => ({
  audience: "Rebel characters on Tatooine",
  outcomes: TWO,
  phases: [
    {
      title: "The raids",
      text: "Raiders gather north of Anchorhead.",
      days: 5,
      count: 30,
      counts: "raiders defeated by anyone",
      atLeastDays: 2,
      stories: ["the-lost-shipment"],
      countBy: "story",
      rewards: [
        { kind: "credits", count: 500 },
        { kind: "xp", name: "quest_combat", count: 2000 },
        { kind: "static_item", name: "item_stimpack_a_02_01", count: 2 },
        { kind: "buff", name: "event_buff_01" },
      ],
      world: [
        { kind: "npc", mobile: "tusken_raider", name: "a sand raider", planet: "tatooine", x: 60, z: -5100, count: 6, radius: 25, wander: true, attackable: true, level: 20 },
        { kind: "npc", cast: "vess-tarkin-k3f9", planet: "tatooine", x: 40, z: -5300, answers: true },
        { kind: "npc", mobile: "commoner", planet: "tatooine", x: 41, z: -5301, answers: true, about: "A moisture farmer.\nThe well went dry nine days ago." },
        { kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", name: "a tent", planet: "tatooine", x: 62, z: -5102, yaw: 90 },
        { kind: "lair", lair: "bantha_herd", level: 12, planet: "tatooine", x: 900, z: -4100 },
        { kind: "weather", planet: "tatooine", weather: "heavy" },
        { kind: "gcw", side: "rebel", points: 5000, region: "gcw_region_tatooine_9" },
        { kind: "gcw", side: "imperial", points: 100, planet: "tatooine", x: -1300, z: -3600 },
      ],
    },
    { title: "The last stand", text: "They come for the town.", days: 3, count: 10, counts: "chiefs defeated", until: { kind: "resource", type: "Oxaxis", planet: "tatooine", days: 2 }, onTime: "fell", onCount: "held", onFact: "fell" },
  ],
  schedule: { startBy: "2027-03-12T00:00:00.000Z", maxDays: 30, players: { min: 2, max: 40, minutes: 10 }, follows: [{ arc: ["the-well"], outcomes: ["dry"], afterDays: 2 }], notWith: ["life-day"], during: "the-fair", endsWithEvent: true, hold: { playersBelow: 2, minutes: 15 }, repeat: "yearly" },
});

const arc = (data: Data, more: Partial<ArcInput> = {}): ArcInput => ({ ...words, data, ...more });
const phase = (patch: Data): Data => ({ phases: [{ title: "The raids", text: "Raiders gather.", ...patch }] });
const world = (w: Data): Data => phase({ world: [w] });
const ends = (patch: Data): Data => ({ ...phase(patch), outcomes: TWO });
const npc = { kind: "npc", mobile: "tusken_raider", planet: "tatooine", x: 60, z: -5100 };
const tent = { kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 1, z: 2 };
const lair = { kind: "lair", lair: "bantha_herd", level: 10, planet: "tatooine", x: 1, z: 2 };
const push = { kind: "gcw", side: "rebel", points: 100, region: "gcw_region_tatooine_9" };
const w0 = "data.phases.0.world.0";

describe("the arc form's limits", () => {
  it("are the service's own, so a range on a field is the range the service takes", () => {
    expect(ARC_LIMITS).toEqual({
      title: CONTENT_TITLE_MAX,
      summary: CONTENT_SUMMARY_MAX,
      text: CONTENT_TEXT_MAX,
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
      rewardCount: 2_000_000_000,
      lootRolls: LOOT_REWARD_COUNT_MAX,
      lootLevel: LEVEL_MAX,
      untilDays: RESOURCE_DAYS_MAX,
      outcomesMin: ARC_OUTCOMES_MIN,
      outcomesMax: ARC_OUTCOMES_MAX,
      outcomeLabel: ARC_OUTCOME_LABEL_MAX,
      worldChanges: WORLD_CHANGES_MAX,
      worldCount: WORLD_COUNT_MAX,
      worldRadius: WORLD_RADIUS_MAX,
      worldName: WORLD_NAME_MAX,
      worldAbout: WORLD_ABOUT_MAX,
      warPoints: WORLD_POINTS_MAX,
      warShareMin: WAR_SHARE_MIN,
      level: LEVEL_MAX,
      coordinate: 8000,
      yawMin: -180,
      yawMax: 360,
      patternClasses: PATTERN_CLASSES_MAX,
      patternDays: RESOURCE_DAYS_MAX,
      patternDaysDefault: PATTERN_MIN_DAYS_DEFAULT,
      scheduleMaxDays: SCHEDULE_MAX_DAYS,
      schedulePlayers: SCHEDULE_PLAYERS_MAX,
      scheduleMinutes: SCHEDULE_MINUTES_MAX,
      scheduleAfterDays: SCHEDULE_AFTER_DAYS_MAX,
      scheduleFollows: SCHEDULE_FOLLOWS_MAX,
      scheduleNotWith: SCHEDULE_NOT_WITH_MAX,
    });
  });

  it("offer the service's choices, each of them and no other", () => {
    expect([...ARC_REWARD_KINDS].sort()).toEqual([...CORE_REWARD_KINDS].sort());
    expect([...ARC_WORLD_KINDS].sort()).toEqual([...WORLD_KINDS].sort());
    expect([...ARC_SIDES]).toEqual([...WORLD_SIDES]);
    expect([...ARC_WEATHERS]).toEqual([...WORLD_WEATHERS]);
    expect([...ARC_SLOTS]).toEqual([...PATTERN_SLOTS]);
    expect(ARC_SHAPES.template.source).toBe(WORLD_TEMPLATE.source);
    expect(ARC_SHAPES.lair.source).toBe(LAIR_TYPE.source);
    expect(ARC_SHAPES.outcomeId.source).toBe(ARC_OUTCOME_ID.source);
  });
});

describe("an arc the form takes", () => {
  it("is one the service saves: an arc that uses every part of the form", () => {
    const dated = { starts: "2027-03-10T00:00:00.000Z", ends: "2027-04-30T00:00:00.000Z" };
    expect(arcProblems(arc(full(), dated))).toEqual([]);
    expect(serviceTakes(arc(full(), dated))).toBe(true);
    expect(arcProblems(arc(phase({})))).toEqual([]);
    expect(serviceTakes(arc(phase({})))).toBe(true);
    // the form keeps an arc's fields as text
    expect(arcProblems(arc(JSON.stringify(full()) as unknown as Data))).toEqual([]);
  });

  // Each of these is one wrong thing in an arc that is otherwise right. The form and the service must both refuse it.
  const wrong: Array<[what: string, input: ArcInput, path: string]> = [
    ["no title", arc(phase({}), { title: " " }), "title"],
    ["a title of two lines", arc(phase({}), { title: "The\nraids" }), "title"],
    ["a title too long", arc(phase({}), { title: "x".repeat(81) }), "title"],
    ["no summary", arc(phase({}), { summary: "" }), "summary"],
    ["a summary too long", arc(phase({}), { summary: "x".repeat(301) }), "summary"],
    ["no text", arc(phase({}), { text: "" }), "text"],
    ["a text too long", arc(phase({}), { text: "x".repeat(8001) }), "text"],
    ["no phases", arc({}), "data.phases"],
    ["thirteen phases", arc({ phases: Array.from({ length: 13 }, () => ({ title: "a", text: "b" })) }), "data.phases"],
    ["fields longer than the service keeps", arc({ phases: Array.from({ length: 7 }, () => ({ title: "a", text: "x".repeat(1400) })) }), "data"],
    ["an audience of two lines", arc({ ...phase({}), audience: "Rebels\nand others" }), "data.audience"],
    ["an audience too long", arc({ ...phase({}), audience: "x".repeat(201) }), "data.audience"],
    ["a phase with no title", arc(phase({ title: "" })), "data.phases.0.title"],
    ["a phase's title too long", arc(phase({ title: "x".repeat(81) })), "data.phases.0.title"],
    ["a phase with no text", arc(phase({ text: " " })), "data.phases.0.text"],
    ["a phase's text too long", arc(phase({ text: "x".repeat(1501) })), "data.phases.0.text"],
    ["no days at all", arc(phase({ days: 0 })), "data.phases.0.days"],
    ["too many days", arc(phase({ days: 61 })), "data.phases.0.days"],
    ["a count of a half", arc(phase({ count: 1.5, counts: "raiders" })), "data.phases.0.count"],
    ["a count too high", arc(phase({ count: 100_001, counts: "raiders" })), "data.phases.0.count"],
    ["a count of nothing named", arc(phase({ count: 30 })), "data.phases.0.counts"],
    ["what is counted, too long", arc(phase({ count: 30, counts: "x".repeat(61) })), "data.phases.0.counts"],
    ["least days with no count", arc(phase({ days: 5, atLeastDays: 2 })), "data.phases.0.atLeastDays"],
    ["least days above its days", arc(phase({ days: 2, count: 3, counts: "raiders", atLeastDays: 3 })), "data.phases.0.atLeastDays"],
    ["least days too many", arc(phase({ count: 3, counts: "raiders", atLeastDays: 61 })), "data.phases.0.atLeastDays"],
    ["six stories", arc(phase({ stories: ["s-one", "s-two", "s-three", "s-four", "s-five", "s-six"] })), "data.phases.0.stories"],
    ["a story named twice", arc(phase({ stories: ["the-lost-shipment", "the-lost-shipment"] })), "data.phases.0.stories"],
    ["a story of no id's shape", arc(phase({ stories: ["The Lost Shipment"] })), "data.phases.0.stories"],
    ["counted by its stories with no count", arc(phase({ stories: ["the-lost-shipment"], countBy: "story" })), "data.phases.0.countBy"],
    ["counted by its stories with none named", arc(phase({ count: 2, counts: "finished it", countBy: "story" })), "data.phases.0.countBy"],
    ["counted by something else", arc(phase({ count: 2, counts: "finished it", stories: ["the-lost-shipment"], countBy: "kills" })), "data.phases.0.countBy"],
    ["six rewards", arc(phase({ rewards: Array.from({ length: 6 }, () => ({ kind: "credits", count: 1 })) })), "data.phases.0.rewards"],
    ["a reward of no kind", arc(phase({ rewards: [{ kind: "skill", name: "x" }] })), "data.phases.0.rewards.0.kind"],
    ["credits with no amount", arc(phase({ rewards: [{ kind: "credits" }] })), "data.phases.0.rewards.0.count"],
    ["credits of nothing", arc(phase({ rewards: [{ kind: "credits", count: 0 }] })), "data.phases.0.rewards.0.count"],
    ["credits of a half", arc(phase({ rewards: [{ kind: "credits", count: 10.5 }] })), "data.phases.0.rewards.0.count"],
    ["experience of no type", arc(phase({ rewards: [{ kind: "xp", count: 100 }] })), "data.phases.0.rewards.0.name"],
    ["experience with no amount", arc(phase({ rewards: [{ kind: "xp", name: "quest_combat" }] })), "data.phases.0.rewards.0.count"],
    ["an item with a space in its name", arc(phase({ rewards: [{ kind: "static_item", name: "a stimpack" }] })), "data.phases.0.rewards.0.name"],
    ["a buff with no name", arc(phase({ rewards: [{ kind: "buff" }] })), "data.phases.0.rewards.0.name"],
    ["a resource rule with no type", arc(phase({ until: { kind: "resource", type: "" } })), "data.phases.0.until.type"],
    ["a resource rule with a type of two words", arc(phase({ until: { kind: "resource", type: "Ox axis" } })), "data.phases.0.until.type"],
    ["a resource rule with too many days", arc(phase({ until: { kind: "resource", type: "Oxaxis", days: 22 } })), "data.phases.0.until.days"],
    ["a resource rule on no planet of the game's naming", arc(phase({ until: { kind: "resource", type: "Oxaxis", planet: "9" } })), "data.phases.0.until.planet"],
    ["a war rule with no region", arc(phase({ until: { kind: "war", side: "imperial" } })), "data.phases.0.until.region"],
    ["a war rule with a region of no shape", arc(phase({ until: { kind: "war", region: "Bestine!", side: "imperial" } })), "data.phases.0.until.region"],
    ["a war rule with no side", arc(phase({ until: { kind: "war", region: "gcw_region_tatooine_9" } })), "data.phases.0.until.side"],
    ["a war rule with a share of half", arc(phase({ until: { kind: "war", region: "gcw_region_tatooine_9", side: "rebel", share: 50 } })), "data.phases.0.until.share"],
    ["a war rule with a share over 100", arc(phase({ until: { kind: "war", region: "gcw_region_tatooine_9", side: "rebel", share: 101 } })), "data.phases.0.until.share"],
    ["a war rule with a share in parts", arc(phase({ until: { kind: "war", region: "gcw_region_tatooine_9", side: "rebel", share: 60.5 } })), "data.phases.0.until.share"],
    ["nine world changes", arc(phase({ world: Array.from({ length: 9 }, () => npc) })), "data.phases.0.world"],
    ["a world change of no kind", arc(world({ kind: "storm" })), `${w0}.kind`],
    ["characters on no planet", arc(world({ ...npc, planet: undefined })), `${w0}.planet`],
    ["characters with no x", arc(world({ ...npc, x: undefined })), `${w0}.x`],
    ["characters off the map", arc(world({ ...npc, z: 8001 })), `${w0}.z`],
    ["characters of no creature", arc(world({ ...npc, mobile: undefined })), `${w0}.mobile`],
    ["a creature and a cast member", arc(world({ ...npc, cast: "vess-tarkin-k3f9" })), `${w0}.mobile`],
    ["a creature with a capital", arc(world({ ...npc, mobile: "Tusken Raider" })), `${w0}.mobile`],
    ["nine characters", arc(world({ ...npc, count: 9 })), `${w0}.count`],
    ["a spread too wide", arc(world({ ...npc, radius: 61 })), `${w0}.radius`],
    ["a level too high", arc(world({ ...npc, level: 91 })), `${w0}.level`],
    ["a name shown too long", arc(world({ ...npc, name: "x".repeat(41) })), `${w0}.name`],
    ["a facing past a turn", arc(world({ ...npc, yaw: 361 })), `${w0}.yaw`],
    ["one that listens and can be fought", arc(world({ ...npc, listens: true, attackable: true })), `${w0}.attackable`],
    ["three that listen", arc(world({ ...npc, listens: true, count: 3 })), `${w0}.count`],
    ["one that answers and listens", arc(world({ ...npc, answers: true, listens: true, about: "A farmer." })), `${w0}.answers`],
    ["one that answers and is nobody", arc(world({ ...npc, answers: true })), `${w0}.about`],
    ["who it is, for one that does not answer", arc(world({ ...npc, about: "A farmer." })), `${w0}.about`],
    ["one that offers a story the phase does not name", arc(world({ ...npc, offers: { story: "the-lost-shipment", word: "Crate" } })), `${w0}.offers.story`],
    ["one that offers a story for two words", arc(phase({ stories: ["the-lost-shipment"], world: [{ ...npc, offers: { story: "the-lost-shipment", word: "a crate" } }] })), `${w0}.offers.word`],
    ["one that offers a story and listens", arc(phase({ stories: ["the-lost-shipment"], world: [{ ...npc, listens: true, offers: { story: "the-lost-shipment", word: "Crate" } }] })), `${w0}.listens`],
    ["one that offers a story and can be fought", arc(phase({ stories: ["the-lost-shipment"], world: [{ ...npc, attackable: true, offers: { story: "the-lost-shipment", word: "Crate" } }] })), `${w0}.attackable`],
    ["a switch left off on a push on the war score", arc(world({ ...push, attackable: false })), `${w0}.attackable`],
    ["an object of no template", arc(world({ ...tent, template: undefined })), `${w0}.template`],
    ["an object that is a building", arc(world({ ...tent, template: "object/building/player/player_house.iff" })), `${w0}.template`],
    ["an object that walks", arc(world({ ...tent, wander: true })), `${w0}.wander`],
    ["a lair of no type", arc(world({ ...lair, lair: undefined })), `${w0}.lair`],
    ["a lair of no level", arc(world({ ...lair, level: undefined })), `${w0}.level`],
    ["a lair with a name shown", arc(world({ ...lair, name: "a herd" })), `${w0}.name`],
    ["weather on no planet", arc(world({ kind: "weather", weather: "heavy" })), `${w0}.planet`],
    ["weather of no kind", arc(world({ kind: "weather", planet: "tatooine", weather: "storm" })), `${w0}.weather`],
    ["weather at a point", arc(world({ kind: "weather", planet: "tatooine", weather: "heavy", x: 4 })), `${w0}.x`],
    ["a push for no side", arc(world({ ...push, side: undefined })), `${w0}.side`],
    ["a push of no points", arc(world({ ...push, points: undefined })), `${w0}.points`],
    ["a push of too many points", arc(world({ ...push, points: 20_001 })), `${w0}.points`],
    ["a push of half a point", arc(world({ ...push, points: 0.5 })), `${w0}.points`],
    ["a push on no region and no place", arc(world({ ...push, region: undefined })), `${w0}.region`],
    ["a push on a region with a space", arc(world({ ...push, region: "Bestine region" })), `${w0}.region`],
    ["a push at a place with no z", arc(world({ ...push, region: undefined, planet: "tatooine", x: 4 })), `${w0}.z`],
    ["a side for characters", arc(world({ ...npc, side: "rebel" })), `${w0}.side`],
    ["one outcome", arc({ ...phase({}), outcomes: [TWO[0]] }), "data.outcomes"],
    ["seven outcomes", arc({ ...phase({}), outcomes: Array.from({ length: 7 }, (_, i) => ({ id: `o${i}`, label: `Outcome ${i}` })) }), "data.outcomes"],
    ["an outcome with no words", arc({ ...phase({}), outcomes: [TWO[0], { id: "", label: "" }] }), "data.outcomes.1.label"],
    ["an outcome too long", arc({ ...phase({}), outcomes: [TWO[0], { id: "fell", label: "x".repeat(61) }] }), "data.outcomes.1.label"],
    ["an outcome with no id", arc({ ...phase({}), outcomes: [TWO[0], { id: "", label: "!!!" }] }), "data.outcomes.1.label"],
    ["two outcomes the same", arc({ ...phase({}), outcomes: [TWO[0], TWO[0]] }), "data.outcomes.1.label"],
    ["an outcome on its days, with no days", arc(ends({ onTime: "held" })), "data.phases.0.onTime"],
    ["an outcome on its count, with no count", arc(ends({ onCount: "held" })), "data.phases.0.onCount"],
    ["an outcome on its resource rule, with none", arc(ends({ onFact: "held" })), "data.phases.0.onFact"],
    ["an outcome the arc does not name", arc(ends({ days: 2, onTime: "lost" })), "data.phases.0.onTime"],
    ["an outcome with no outcomes", arc(phase({ days: 2, onTime: "held" })), "data.phases.0.onTime"],
    ["an outcome given by a phase that is not the last", arc({ phases: [{ title: "a", text: "b", days: 2, onTime: "held" }, { title: "c", text: "d" }], outcomes: TWO }), "data.phases.0.onTime"],
    ["end by before not before", arc(phase({}), { starts: "2027-03-10T00:00:00.000Z", ends: "2027-03-01T00:00:00.000Z" }), "ends"],
    ["start by before not before", arc({ ...phase({}), schedule: { startBy: "2027-03-01T00:00:00.000Z" } }, { starts: "2027-03-10T00:00:00.000Z" }), "data.schedule.startBy"],
    ["end by before start by", arc({ ...phase({}), schedule: { startBy: "2027-03-20T00:00:00.000Z" } }, { ends: "2027-03-10T00:00:00.000Z" }), "ends"],
    ["at most no days", arc({ ...phase({}), schedule: { maxDays: 0 } }), "data.schedule.maxDays"],
    ["at most too many days", arc({ ...phase({}), schedule: { maxDays: 366 } }), "data.schedule.maxDays"],
    ["players online: at least above at most", arc({ ...phase({}), schedule: { players: { min: 9, max: 3 } } }), "data.schedule.players.max"],
    ["players online: minutes alone", arc({ ...phase({}), schedule: { players: { minutes: 5 } } }), "data.schedule.players.min"],
    ["players online: too long a wait", arc({ ...phase({}), schedule: { players: { min: 2, minutes: 1441 } } }), "data.schedule.players.minutes"],
    ["it follows no arc", arc({ ...phase({}), schedule: { follows: [{ arc: [] }] } }), "data.schedule.follows.0.arc"],
    ["it follows after too many days", arc({ ...phase({}), schedule: { follows: [{ arc: ["the-well"], afterDays: 366 }] } }), "data.schedule.follows.0.afterDays"],
    ["it ends with no event", arc({ ...phase({}), schedule: { endsWithEvent: true } }), "data.schedule.endsWithEvent"],
    ["it stands still below nobody", arc({ ...phase({}), schedule: { hold: { minutes: 5 } } }), "data.schedule.hold.playersBelow"],
  ];

  it.each(wrong)("refuses %s, as the service does, and says where", (_what, input, path) => {
    expect(serviceTakes(input)).toBe(false);
    const problems = arcProblems(input);
    expect(problems.map((p) => p.path)).toContain(path);
    expect(problemAt(problems, path)).toBeTruthy();
  });

  it("says what is wrong with a war rule in the sentences the theme's time says too, and takes a whole one", () => {
    const at = (until: Data, regions?: string[]) => arcProblems({ ...arc(phase({ until })), ...(regions ? { lists: { regions } } : {}) }).filter((p) => p.path.startsWith("data.phases.0.until")).map((p) => `${p.path.slice("data.phases.0.until.".length)}: ${p.why}`);
    expect(at({ kind: "war", side: "imperial" })).toEqual(["region: choose the war region"]);
    expect(at({ kind: "war", region: "gcw_region_tatooine_9" })).toEqual(["side: choose the side that holds it"]);
    expect(at({ kind: "war", region: "gcw_region_tatooine_9", side: "rebel", share: 50 })).toEqual([`share: the least share: a whole number from ${WAR_SHARE_MIN} to 100, or empty for more than half`]);
    // a region the game's war score table does not list, when this server could read it
    expect(at({ kind: "war", region: "gcw_region_tatooine_99", side: "rebel" }, ["gcw_region_tatooine_9"])).toEqual(["region: not a war region of this game: choose one of its list"]);
    expect(at({ kind: "war", region: "gcw_region_tatooine_99", side: "rebel" }, [])).toEqual([]);
    // whole rules: more than half, a least share at each end of its range
    for (const until of [{ kind: "war", region: "gcw_region_tatooine_9", side: "rebel" }, { kind: "war", region: "gcw_region_tatooine_9", side: "imperial", share: 51 }, { kind: "war", region: "gcw_region_tatooine_9", side: "imperial", share: 100 }]) {
      expect(at(until, ["gcw_region_tatooine_9"])).toEqual([]);
      expect(serviceTakes(arc(phase({ until })))).toBe(true);
    }
  });

  it("names every problem once, for the list beside the save button", () => {
    const problems = arcProblems(arc(phase({ title: "", rewards: [{ kind: "credits" }], world: [{ kind: "gcw", side: "rebel", points: 100 }] }), { title: "" }));
    expect(missingList(problems)).toEqual(["Title: needed", "Phase 1: give it a title", "Phase 1, reward 1: credits need an amount", "Phase 1, world change 1: choose the region, or the place whose region it is"]);
    expect(problemAt(problems, "data.phases.0.text")).toBeUndefined();
  });

  it("refuses a value outside a list this server gave, which the service checks by its shape only", () => {
    const odd = arc(world({ ...push, region: "gcw_region_tatooine_99" }));
    expect(serviceTakes(odd)).toBe(true);
    expect(arcProblems(odd)).toEqual([]);
    expect(arcProblems({ ...odd, lists: { regions: ["gcw_region_tatooine_9"] } }).map((p) => p.path)).toEqual([`${w0}.region`]);
    // a server that could not read its list refuses nothing more than the shape
    expect(arcProblems({ ...odd, lists: { regions: [] } })).toEqual([]);
  });
});

describe("an arc started from the resource market (a pattern)", () => {
  const pattern = (patch: Data = {}, more: Data = {}): Data => ({
    pattern: { classes: ["iron_kammris"], planet: "tatooine", rare: true, minDays: 5, ...patch },
    phases: [
      { title: "The {type} rush", text: "Miners race for {type}, a {class}, on {planet} ({density} at {x} {z}).", until: { kind: "resource", type: "{type}", planet: "{planet}", days: 2 }, world: [{ kind: "npc", mobile: "miner", planet: "{planet}", x: "{x}", z: "{z}" }] },
      { title: "The vein runs dry", text: "{type} is gone.", until: { kind: "resource", type: "{type}" } },
    ],
    ...more,
  });
  const rush = { title: "The {type} rush on {planet}", summary: "A new {class} draws miners to {planet}.", text: "{type} was found at {x} {z}." };

  it("is checked with its slots filled, as the service checks it", () => {
    const input = { ...rush, data: pattern() };
    expect(hasPattern(input.data)).toBe(true);
    expect(hasPattern(phase({}))).toBe(false);
    expect(serviceTakes(input)).toBe(true);
    expect(arcProblems(input)).toEqual([]);
    // the fewest days left it asks for when it names none is the service's default
    const bare = { ...rush, data: pattern({ minDays: undefined, planet: undefined, rare: undefined }) };
    expect(serviceTakes(bare)).toBe(true);
    expect(arcProblems(bare)).toEqual([]);
  });

  const wrong: Array<[what: string, data: Data, more: Partial<ArcInput>, path: string]> = [
    ["no class", pattern({ classes: [] }), {}, "data.pattern.classes"],
    ["twenty-one classes", pattern({ classes: Array.from({ length: 21 }, (_, i) => `class_${i}`) }), {}, "data.pattern.classes"],
    ["a class as players call it", pattern({ classes: ["Kammris Iron"] }), {}, "data.pattern.classes"],
    ["days left of nothing", pattern({ minDays: 0 }), {}, "data.pattern.minDays"],
    ["days left beyond a type's life", pattern({ minDays: 22 }), {}, "data.pattern.minDays"],
    ["days left of a half", pattern({ minDays: 2.5 }), {}, "data.pattern.minDays"],
    ["a planet that is no name of the game's", pattern({ planet: "9" }), {}, "data.pattern.planet"],
    ["a schedule", pattern({}, { schedule: { maxDays: 5 } }), {}, "data.schedule"],
    ["a date", pattern(), { starts: "2027-03-10T00:00:00.000Z" }, "data.schedule"],
    ["a phase with no text, slots or not", pattern({}, { phases: [{ title: "The {type} rush", text: "" }] }), {}, "data.phases.0.text"],
  ];

  it.each(wrong)("refuses %s, as the service does", (_what, data, more, path) => {
    const input = { ...rush, data, ...more };
    expect(serviceTakes(input)).toBe(false);
    expect(arcProblems(input).map((p) => p.path)).toContain(path);
  });

  it("refuses a class the game does not make types of, when this server listed its classes", () => {
    const input = { ...rush, data: pattern({ classes: ["iron_kammris", "iron"] }) };
    expect(arcProblems({ ...input, lists: { classes: ["iron_kammris", "fiberplast_naboo"] } }).map((p) => p.why)).toEqual(["iron is not a class this game makes resource types of: remove it"]);
    expect(arcProblems(input)).toEqual([]);
  });

  it("fills its words as the service fills a draft", () => {
    const values = { type: "Oxaxis", class: "Kammris Iron", planet: "tatooine", x: -1300.4, z: -3600, density: 0.912 };
    const made = fillPattern({ id: "the-rush", ...rush, data: JSON.stringify(pattern()) }, values);
    expect(fillSlots(rush.title, values)).toBe(made.title);
    expect(fillSlots(rush.summary, values)).toBe(made.summary);
    expect(fillSlots(rush.text, values)).toBe(made.text);
    expect(fillSlots(rush.title, values)).toBe("The Oxaxis rush on tatooine");
    // a slot with no value stays as written
    expect(fillSlots("{type} at {x} {z}, {density}", { type: "Oxaxis", class: "Kammris Iron", planet: "naboo" })).toBe("Oxaxis at {x} {z}, {density}");
  });

  it("puts a slot where the cursor is, or over what is selected", () => {
    expect(insertAt("The  rush", 4, 4, "{type}")).toEqual({ value: "The {type} rush", caret: 10 });
    expect(insertAt("The NAME rush", 4, 8, "{type}")).toEqual({ value: "The {type} rush", caret: 10 });
    expect(insertAt("", 0, 0, "{planet}")).toEqual({ value: "{planet}", caret: 8 });
    expect(insertAt("abc", 99, 99, "{x}")).toEqual({ value: "abc{x}", caret: 6 });
  });

  const live: LiveType[] = [
    { name: "Vendu", class: "fiberplast_naboo", label: "Nabooian Fiberplast", planets: ["naboo"], daysLeft: 9, rare: { onePlanet: true, top: [] } },
    { name: "Lowpet", class: "iron_kammris", label: "Kammris Iron", planets: ["tatooine"], daysLeft: 1 },
    { name: "Oxaxis", class: "iron_kammris", label: "Kammris Iron", planets: ["tatooine", "naboo"], daysLeft: 6.5, rare: { onePlanet: false, top: ["res_quality"] } },
  ];

  it("previews with a live type that fits, decided as the service decides it", () => {
    const fields = { classes: ["iron_kammris"], rare: true };
    for (const t of live) expect(fitsPattern(fields, t)).toBe(fits({ classes: fields.classes, rare: true, minDays: PATTERN_MIN_DAYS_DEFAULT }, t as unknown as TypeView));
    const near = { classes: ["iron_kammris"], planet: "tatooine", minDays: 1 };
    for (const t of live) expect(fitsPattern(near, t)).toBe(fits(near, t as unknown as TypeView));
    expect(previewSample(fields, live)).toEqual({ from: "fits", values: { type: "Oxaxis", class: "Kammris Iron", planet: "naboo", x: -1300, z: -3600, density: 0.91 } });
    // none fits today: a live type all the same, said to be so
    expect(previewSample({ classes: ["gas_inert_kaylon"] }, live)).toMatchObject({ from: "live", values: { type: "Vendu", class: "Nabooian Fiberplast", planet: "naboo" } });
    // no report: the example, labelled
    expect(previewSample(fields, [])).toMatchObject({ from: "example", values: { type: "Oxaxis", planet: "tatooine" } });
  });
});

describe("the war regions of a planet", () => {
  const regions = [
    { name: "tatooine_pvp", planet: "tatooine", region: false },
    { name: "gcw_region_tatooine_10", planet: "tatooine", region: true },
    { name: "gcw_region_tatooine_9", planet: "tatooine", region: true },
    { name: "gcw_region_naboo_3", planet: "naboo", region: true },
  ];
  it("are the ones a side can hold there, by their number", () => {
    expect(regionsOf(regions, "tatooine").map((r) => r.name)).toEqual(["gcw_region_tatooine_9", "gcw_region_tatooine_10"]);
    expect(regionsOf(regions, "lok")).toEqual([]);
    expect(regionPlanet(regions, "gcw_region_naboo_3")).toBe("naboo");
    expect(regionPlanet(regions, "gcw_region_naboo_99")).toBeUndefined();
  });

  it("are shown by the game's own name where the server could read it, with the id still what is saved", () => {
    // two regions the game gives one name (as its Dantooine does): the id is what tells them apart
    const named = [
      { name: "gcw_region_tatooine_9", planet: "tatooine", region: true, label: "Tatooine Bestine" },
      { name: "gcw_region_dantooine_3", planet: "dantooine", region: true, label: "Dantooine Dantari Village" },
      { name: "gcw_region_dantooine_9", planet: "dantooine", region: true, label: "Dantooine Dantari Village" },
      { name: "gcw_region_naboo_3", planet: "naboo", region: true },
    ];
    expect(regionLabel(named, "gcw_region_tatooine_9")).toBe("Tatooine Bestine");
    expect([regionLabel(named, "gcw_region_naboo_3"), regionLabel(named, "gcw_region_lok_1"), regionLabel(named, undefined)]).toEqual([undefined, undefined, undefined]);
    expect(regionsOf(named, "dantooine").map((r) => [r.label, r.name])).toEqual([["Dantooine Dantari Village", "gcw_region_dantooine_3"], ["Dantooine Dantari Village", "gcw_region_dantooine_9"]]);
    // a sentence names a region as the service's own line of a world change does
    for (const r of named) expect(regionWords(named, r.name)).toBe(serviceRegionWords(r.name, r.label));
    expect(regionWords(named, "gcw_region_tatooine_9")).toBe("Tatooine Bestine (gcw_region_tatooine_9)");
    expect(regionWords(named, "gcw_region_lok_1")).toBe("gcw_region_lok_1");
    // the form's check of a region is by its id, named or not
    const push = (region: string) => arcProblems({ ...words, data: { phases: [{ title: "Raids", text: "Raids.", world: [{ kind: "gcw", side: "rebel", points: 100, region }] }] }, lists: { regions: named.map((r) => r.name) } });
    expect(push("gcw_region_tatooine_9")).toEqual([]);
    expect(push("gcw_region_lok_1").map((p) => p.path)).toEqual(["data.phases.0.world.0.region"]);
  });
});

describe("what a phase pays, across the levels", () => {
  const TABLE: TableRow[] = Array.from({ length: LEVEL_MAX }, (_, i) => {
    const t = rewardTable(i + 1);
    return { level: t.level, credits: t.credits, xp: t.xp };
  });
  const sum = (list: ReadonlyArray<{ kind: string; count?: number }>, kind: string) => list.filter((r) => r.kind === kind).reduce((s, r) => s + (r.count ?? 1), 0);

  it("is the first level, every tenth, the last, and the level from which nothing is cut", () => {
    const rewards = [{ kind: "credits", count: 10_000 }, { kind: "xp", name: "quest_combat", count: 5_000 }];
    const picture = payoutLevels(rewards, TABLE);
    expect(picture?.asked).toEqual({ credits: 10_000, xp: 5_000 });
    expect(picture?.rows.map((r) => r.level)).toEqual([1, 10, 20, 30, 34, 40, 50, 60, 70, 80, 90]);
    expect(picture?.fullFrom).toBe(34);
    expect(picture?.rows.find((r) => r.full)).toEqual({ level: 34, credits: 10_000, xp: 5_000, cut: false, full: true });
    // each line is what the service pays a character of that level
    for (const row of picture?.rows ?? []) {
      const { pay } = payoutAt(rewards, rewardTable(row.level));
      expect([row.credits, row.xp]).toEqual([sum(pay, "credits"), sum(pay, "xp")]);
    }
    // and the level before it is the last one that is cut
    expect(payoutAt(rewards, rewardTable(33)).cut).toHaveLength(1);
    expect(payoutAt(rewards, rewardTable(34)).cut).toHaveLength(0);
  });

  it("knows the game's dip at level 20, an amount no level is paid in full, and one that is never cut", () => {
    // 7,000 experience is inside the table at level 19 and above it again at level 20
    expect(rewardTable(19).xp).toBeGreaterThan(7_000);
    expect(rewardTable(20).xp).toBeLessThan(7_000);
    const dip = payoutLevels([{ kind: "xp", name: "quest_combat", count: 7_000 }], TABLE);
    expect(rewardTable((dip?.fullFrom ?? 0) - 1).xp).toBeLessThan(7_000);
    expect(TABLE.filter((r) => r.level >= (dip?.fullFrom ?? 0)).every((r) => r.xp >= 7_000)).toBe(true);
    expect(dip?.fullFrom).toBeGreaterThan(20);
    const most = payoutLevels([{ kind: "credits", count: 50_000 }], TABLE);
    expect(most?.fullFrom).toBeUndefined();
    expect(most?.rows.at(-1)).toEqual({ level: 90, credits: 30_579, xp: 0, cut: true });
    const small = payoutLevels([{ kind: "credits", count: 500 }], TABLE);
    expect(small?.fullFrom).toBe(1);
    expect(small?.rows.some((r) => r.full || r.cut)).toBe(false);
    expect(payoutLevels([{ kind: "static_item", name: "item_x" }], TABLE)).toBeUndefined();
    expect(payoutLevels([{ kind: "credits", count: 5 }], [])).toBeUndefined();
  });

  it("is every level paid as written while the reward caps are off, in one line", () => {
    // 50,000 credits is above the table at every level, and 7,000 experience at most of them
    const rewards = [{ kind: "credits", count: 30_000 }, { kind: "credits", count: 20_000 }, { kind: "xp", name: "quest_combat", count: 7_000 }];
    expect(payoutLevels(rewards, TABLE)?.rows.every((r) => r.cut)).toBe(true);
    expect(payoutLevels(rewards, TABLE, false)).toEqual({ asked: { credits: 50_000, xp: 7_000 }, fullFrom: 1, rows: [{ level: 1, to: LEVEL_MAX, credits: 50_000, xp: 7_000, cut: false }] });
    // held is the default, and nothing changes for it
    expect(payoutLevels(rewards, TABLE, true)).toEqual(payoutLevels(rewards, TABLE));
    expect(payoutLevels([{ kind: "static_item", name: "item_x" }], TABLE, false)).toBeUndefined();
  });

  it("lists what is cut while the caps are held, and that nothing is while they are off", () => {
    const held = rewardRules(true, 500_000);
    const off = rewardRules(false, 500_000);
    expect(held.filter(([ok]) => !ok).map(([, words]) => words)).toEqual([
      "Credits and experience above the reward table for a character's level are not paid.",
      "A payout that would take the arc over the arc's budget (500,000 credits' worth) is not paid. Credits count as they are, 10 experience as 1, an item as 1,000, a buff as 100, a loot roll as the most its table can make.",
    ]);
    expect(rewardRules(true, undefined).at(-1)?.[1]).toMatch(/^A payout that would take the arc over the arc's budget is not paid\./);
    // off: no line refuses, and none names the table or a budget as a limit
    expect(off.every(([ok]) => ok)).toBe(true);
    expect(off.slice(-2).map(([, words]) => words)).toEqual(["Credits and experience are paid as written, at every level.", "No budget stops a payout."]);
    expect(off.slice(0, 4)).toEqual(held.slice(0, 4));
  });

  it("says what a character costs, and what the budget makes of it only while it is held", () => {
    expect(budgetLine(0, 500_000, true)).toBeUndefined();
    expect(budgetLine(600, 500_000, true)).toEqual({ text: "A character who takes part in every phase is paid 600 credits' worth. The budget pays 833 such characters, then nothing more.", over: false });
    expect(budgetLine(300_000, 500_000, true)?.text).toMatch(/The budget pays one such character, then nothing more\.$/);
    expect(budgetLine(600_000, 500_000, true)).toEqual({ text: "A character who takes part in every phase is paid 600,000 credits' worth. That is more than the arc's budget (500,000 credits' worth): the arc cannot be approved until its rewards are lowered or the budget is raised.", over: true });
    expect(budgetLine(600_000, undefined, true)).toEqual({ text: "A character who takes part in every phase is paid 600,000 credits' worth.", over: false });
    // off: the same arc can be approved, and the form does not say otherwise
    expect(budgetLine(600_000, 500_000, false)).toEqual({ text: "A character who takes part in every phase is paid 600,000 credits' worth.", over: false });
    // a running arc's page: the bar's words
    expect(arcBudgetHint(500, 500_000, true)).toBe("Its phases pay 500 credits' worth to a character who takes part in all of them, so the budget covers 1000 such character(s). A payout that would go over is not paid, and the log below says so. The rewards of quests written for the arc count too.");
    expect(arcBudgetHint(0, 500_000, true)).toBe("Its phases pay nothing. The rewards of quests written for the arc count against this budget.");
    expect(arcBudgetHint(500, 500_000, false)).toBe("Its phases pay 500 credits' worth to a character who takes part in all of them. The budget is not held: this server's rules turn the reward caps and budgets off, and what is paid is still recorded here.");
    expect(arcBudgetHint(undefined, 500_000, false)).toMatch(/^Its phases pay nothing\. The budget is not held/);
  });

  it("counts a phase against the arc's budget as the service does", () => {
    const tokens = Object.fromEntries(EVENT_TOKEN_OPTIONS.filter((t) => t.kind === "static_item").map((t) => [t.name, t.worth]));
    const rewards = [{ kind: "credits", count: 500 }, { kind: "xp", name: "quest_combat", count: 2_005 }, { kind: "static_item", name: "item_stimpack_a_02_01", count: 2 }, { kind: "buff", name: "event_buff_01" }, { kind: "static_item", name: "item_event_halloween_coin", count: 3 }];
    expect(creditsWorth(rewards, tokens)).toBe(arcCost([{ rewards }]));
    expect(creditsWorth(rewards, tokens)).toBe(500 + 201 + 2000 + 100 + 300);
    // a loot roll at its table's most, from the catalog's row (#392), as the service counts it with the same worth
    const loot = [...rewards, { kind: "loot", name: "creature/krayt_dragon_high", count: 2 }];
    const worth = { "creature/krayt_dragon_high": 8_700 };
    expect(creditsWorth(loot, tokens, worth)).toBe(arcCost([{ rewards: loot }], new Map(Object.entries(worth))));
    // not read yet: the total is not known, and no number is shown until every table's worth is read
    expect(creditsWorth(loot, tokens)).toBeUndefined();
    expect(budgetLine(undefined, 500_000, true)).toEqual({ text: expect.stringMatching(/is not known until every loot table's worth is read from the game\. The arc cannot be approved before then\.$/), over: false });
    expect(arcBudgetHint(null, 500_000, true)).toMatch(/^What its phases pay one character is not known now/);
  });

  it("says under a loot reward what a roll counts as, once its table is read (#392)", () => {
    expect(lootRowWords(8_700, 2)).toBe("Rolled by the game from its own loot table, at the character's level when no level is given. Each roll counts against the budgets as the most its table can make: 8,700 credits' worth, 17,400 for 2 rolls.");
    expect(lootRowWords(8_700, undefined)).toMatch(/: 8,700 credits' worth\.$/);
    expect(lootRowWords(undefined, 2)).toMatch(/read from the game once a table is picked\.$/);
  });

  it("checks a phase's loot reward as the service does (#392)", () => {
    const one = (reward: Record<string, unknown>) => arcProblems(arc({ phases: [{ title: "The bones", text: "Find them.", rewards: [reward] }] }));
    expect(one({ kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 40 })).toEqual([]);
    expect(one({ kind: "loot" }).map((p) => p.path)).toEqual(["data.phases.0.rewards.0.name"]);
    expect(one({ kind: "loot", name: "krayt", count: 51, level: 91 }).map((p) => p.path)).toEqual(["data.phases.0.rewards.0.name", "data.phases.0.rewards.0.count", "data.phases.0.rewards.0.level"]);
    expect(one({ kind: "credits", count: 5, level: 3 }).map((p) => p.path)).toEqual(["data.phases.0.rewards.0.level"]);
  });
});
