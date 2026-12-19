// The change functions of the lore form (apps/web/src/lib/form-changes.ts, #433): what each control does to an
// entry's details. A person's click and a form tool of the Writer's go through the same functions.
import { describe, expect, it } from "vitest";
import type { ArcOutcome, ArcPhase, ArcReward, WorldSpec } from "../../apps/web/src/lib/arc-fields.ts";
import { asShown, audienceSet, dataOf, detailSet, detailsOf, EMPTY_PHASE, freshWorld, outcomeAdded, outcomeLabelled, outcomesChanged, outcomesOf, patternChanged, patternSet, phaseAdded, phaseChanged, phaseRemoved, phasesOf, phaseTidied, rewardChanged, withPhases, worldChanged, worldPatched, worldTidied } from "../../apps/web/src/lib/form-changes.ts";

const raids: ArcPhase = { title: "The raids", text: "Raiders gather." };
const siege: ArcPhase = { title: "The siege", text: "Anchorhead is cut off." };

describe("an entry's details", () => {
  it("are read from the text the form keeps, and nothing is read from a text that is not an object", () => {
    expect(detailsOf('{"planet":"tatooine","x":60}')).toEqual({ planet: "tatooine", x: 60 });
    for (const odd of ["", "  ", "not json", "[1,2]", "7", "null"]) expect(detailsOf(odd)).toEqual({});
    expect(dataOf({ planet: "tatooine" })).toBe('{"planet":"tatooine"}');
  });

  it("set one detail, and take it out when it is emptied; the details given are not changed", () => {
    const held = { planet: "tatooine", x: 60 };
    expect(detailSet(held, "z", -5100)).toEqual({ planet: "tatooine", x: 60, z: -5100 });
    expect(detailSet(held, "x", 0)).toEqual({ planet: "tatooine", x: 0 });
    expect(detailSet(held, "planet", "")).toEqual({ x: 60 });
    expect(detailSet(held, "x", undefined)).toEqual({ planet: "tatooine" });
    expect(held).toEqual({ planet: "tatooine", x: 60 });
  });

  it("say who an arc is for, or everyone", () => {
    expect(audienceSet({ phases: [raids] }, "Rebel characters")).toEqual({ phases: [raids], audience: "Rebel characters" });
    expect(audienceSet({ phases: [raids], audience: "Rebel characters" }, "")).toEqual({ phases: [raids] });
  });
});

describe("an arc's phases", () => {
  it("are shown with one empty phase while the arc has none", () => {
    expect(phasesOf("")).toEqual({ rest: {}, phases: [EMPTY_PHASE] });
    expect(phasesOf('{"audience":"all","phases":[]}')).toEqual({ rest: { audience: "all" }, phases: [EMPTY_PHASE] });
    expect(phasesOf(dataOf({ audience: "all", phases: [raids] }))).toEqual({ rest: { audience: "all" }, phases: [raids] });
    expect(JSON.parse(asShown(""))).toEqual({ phases: [EMPTY_PHASE] });
    expect(withPhases({ audience: "all" }, [raids])).toEqual({ audience: "all", phases: [raids] });
  });

  it("are added at the end or before another, and removed", () => {
    expect(phaseAdded([raids])).toEqual([raids, EMPTY_PHASE]);
    expect(phaseAdded([raids], siege)).toEqual([raids, siege]);
    expect(phaseAdded([raids], siege, 0)).toEqual([siege, raids]);
    expect(phaseAdded([raids], siege, 9)).toEqual([raids, siege]);
    expect(phaseRemoved([raids, siege], 0)).toEqual([siege]);
    expect(phaseRemoved([raids], 3)).toEqual([raids]);
  });

  it("change one phase and leave the others; the list given is not changed", () => {
    const phases = [raids, siege];
    expect(phaseChanged(phases, 1, { days: 5 })).toEqual([raids, { ...siege, days: 5 }]);
    expect(phaseChanged(phases, 7, { days: 5 })).toEqual(phases);
    expect(phases).toEqual([raids, siege]);
  });

  it("a count that goes takes what is counted and the days it waits with it", () => {
    const counted: ArcPhase = { ...raids, count: 30, counts: "raiders defeated", atLeastDays: 2 };
    expect(phaseChanged([counted], 0, { count: undefined })).toEqual([raids]);
    expect(phaseChanged([counted], 0, { atLeastDays: undefined })).toEqual([{ ...raids, count: 30, counts: "raiders defeated" }]);
    expect(phaseChanged([{ ...raids, days: 5 }], 0, { days: undefined })).toEqual([raids]);
  });

  it("keeps no empty list, no outcome that is not chosen, and no outcome of a rule that is gone", () => {
    const full: ArcPhase = { ...raids, rewards: [{ kind: "credits", count: 500 }], world: [{ kind: "weather", planet: "tatooine", weather: "heavy" }], until: { kind: "resource", type: "Oxaxis" }, onFact: "dry", onTime: "held", onCount: "fell" };
    expect(phaseTidied(full)).toEqual(full);
    expect(phaseChanged([full], 0, { rewards: [], world: [] })).toEqual([{ ...raids, until: full.until, onFact: "dry", onTime: "held", onCount: "fell" }]);
    expect(phaseChanged([full], 0, { until: undefined })[0]).not.toHaveProperty("onFact");
    expect(phaseChanged([full], 0, { until: undefined })[0]).not.toHaveProperty("until");
    const none = phaseChanged([full], 0, { onTime: "", onCount: undefined, onFact: "" })[0] as ArcPhase;
    expect(Object.keys(none).filter((key) => key.startsWith("on"))).toEqual([]);
  });
});

describe("what a phase pays", () => {
  const rewards: ArcReward[] = [{ kind: "credits", count: 500 }, { kind: "static_item", name: "item_token", count: 2 }];

  it("another kind starts with no name, credits have none, and a buff has no amount", () => {
    expect(rewardChanged(rewards, 1, { kind: "xp" })).toEqual([rewards[0], { kind: "xp", count: 2 }]);
    expect(rewardChanged(rewards, 1, { kind: "buff" })).toEqual([rewards[0], { kind: "buff" }]);
    // only loot has a level (#392): it goes with the kind
    const roll = rewardChanged([{ kind: "loot", name: "creature/krayt_dragon_high", count: 2 }], 0, { level: 40 });
    expect(roll).toEqual([{ kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 40 }]);
    expect(rewardChanged(roll, 0, { kind: "static_item" })).toEqual([{ kind: "static_item", count: 2 }]);
    expect(rewardChanged(rewards, 1, { kind: "credits" })).toEqual([rewards[0], { kind: "credits", count: 2 }]);
    expect(rewardChanged(rewards, 1, { name: "item_other" })).toEqual([rewards[0], { kind: "static_item", name: "item_other", count: 2 }]);
    expect(rewardChanged(rewards, 0, { count: undefined })).toEqual([{ kind: "credits" }, rewards[1]]);
    expect(rewardChanged([{ kind: "buff", name: "burstRun" }], 0, { count: 3 })).toEqual([{ kind: "buff", name: "burstRun" }]);
    expect(rewards[1]).toEqual({ kind: "static_item", name: "item_token", count: 2 });
  });
});

describe("what a phase puts into the world", () => {
  const raiders: WorldSpec = { kind: "npc", mobile: "tusken_raider", planet: "tatooine", x: 60, z: -5100, count: 6 };

  it("keeps nothing empty, but an empty cast while its member is being chosen", () => {
    expect(worldTidied({ ...raiders, name: "", wander: false, level: undefined })).toEqual(raiders);
    expect(worldTidied({ kind: "npc", cast: "" })).toEqual({ kind: "npc", cast: "" });
    expect(worldTidied({ ...raiders, x: 0 })).toEqual({ ...raiders, x: 0 });
  });

  it("another kind starts the change again, keeping the place where both kinds have one", () => {
    expect(freshWorld("object", raiders)).toEqual({ kind: "object", planet: "tatooine", x: 60, z: -5100 });
    expect(freshWorld("weather", raiders)).toEqual({ kind: "weather", planet: "tatooine", weather: "heavy" });
    expect(freshWorld("gcw", raiders)).toEqual({ kind: "gcw", side: "imperial" });
    expect(freshWorld("npc", { kind: "weather", planet: "naboo", weather: "mild" })).toEqual({ kind: "npc", planet: "naboo" });
    expect(freshWorld("lair", { kind: "gcw", side: "rebel", points: 500 })).toEqual({ kind: "lair", planet: undefined });
    expect(worldPatched(raiders, { kind: "object" })).toEqual({ kind: "object", planet: "tatooine", x: 60, z: -5100 });
    expect(worldPatched(raiders, { kind: "npc", count: 2 })).toEqual({ ...raiders, count: 2 });
    expect(worldPatched(raiders, { level: 20 })).toEqual({ ...raiders, level: 20 });
  });

  it("replaces one change, tidied, and leaves the others", () => {
    const weather: WorldSpec = { kind: "weather", planet: "tatooine", weather: "heavy" };
    expect(worldChanged([raiders, weather], 0, { ...raiders, attackable: false, level: 20 })).toEqual([{ ...raiders, level: 20 }, weather]);
    expect(worldChanged([raiders], 4, weather)).toEqual([raiders]);
  });
});

describe("how an arc can end", () => {
  const outcomes: ArcOutcome[] = [{ id: "held", label: "Anchorhead held" }, { id: "fell", label: "Anchorhead fell" }];
  const last: ArcPhase = { ...siege, days: 5, count: 30, counts: "raiders", onTime: "fell", onCount: "held" };

  it("reads the outcomes an arc names, or none", () => {
    expect(outcomesOf({ outcomes })).toEqual(outcomes);
    expect(outcomesOf({})).toEqual([]);
    expect(outcomesOf({ outcomes: "held" })).toEqual([]);
  });

  it("an outcome that goes is no longer what the last phase gives, and only the last phase is touched", () => {
    const changed = outcomesChanged({ audience: "all", outcomes }, [raids, last], [outcomes[0] as ArcOutcome, { id: "burned", label: "Anchorhead burned" }]);
    expect(changed.rest).toEqual({ audience: "all", outcomes: [outcomes[0], { id: "burned", label: "Anchorhead burned" }] });
    expect(changed.phases).toEqual([raids, { ...siege, days: 5, count: 30, counts: "raiders", onCount: "held" }]);
  });

  it("no outcomes at all leaves the arc without the field, and the last phase without what it gave", () => {
    const changed = outcomesChanged({ audience: "all", outcomes }, [raids, last], []);
    expect(changed.rest).toEqual({ audience: "all" });
    expect(changed.phases[1]).toEqual({ ...siege, days: 5, count: 30, counts: "raiders" });
  });

  it("sets what the last phase gives, when it is one of the outcomes", () => {
    expect(outcomesChanged({ outcomes }, [raids, siege], outcomes, { onTime: "held" }).phases[1]).toEqual({ ...siege, onTime: "held" });
    expect(outcomesChanged({ outcomes }, [raids, siege], outcomes, { onTime: "lost" }).phases[1]).toEqual(siege);
    expect(outcomesChanged({ outcomes }, [raids, last], outcomes, { onTime: undefined }).phases[1]).not.toHaveProperty("onTime");
  });

  it("an outcome's id follows its words until it has one of its own", () => {
    expect(outcomeLabelled([{ id: "", label: "" }], 0, "Anchorhead held")).toEqual([{ id: "anchorhead-held", label: "Anchorhead held" }]);
    expect(outcomeLabelled([{ id: "anchorhead-held", label: "Anchorhead held" }], 0, "Anchorhead stood")).toEqual([{ id: "anchorhead-stood", label: "Anchorhead stood" }]);
    expect(outcomeLabelled(outcomes, 0, "The town stood")).toEqual([{ id: "held", label: "The town stood" }, outcomes[1]]);
  });

  it("the first outcome comes with a second: an arc names two or none", () => {
    expect(outcomeAdded([])).toEqual([{ id: "", label: "" }, { id: "", label: "" }]);
    expect(outcomeAdded(outcomes)).toHaveLength(3);
  });
});

describe("an arc started from the resource market", () => {
  it("has a pattern or none", () => {
    expect(patternSet({ phases: [raids] }, { classes: ["iron_kammris"] })).toEqual({ phases: [raids], pattern: { classes: ["iron_kammris"] } });
    expect(patternSet({ phases: [raids], pattern: { classes: [] } }, undefined)).toEqual({ phases: [raids] });
  });

  it("leaves out no planet, rare only off and no days", () => {
    expect(patternChanged(undefined, { classes: ["iron_kammris"] })).toEqual({ classes: ["iron_kammris"] });
    const full = { classes: ["iron_kammris"], planet: "tatooine", rare: true, minDays: 3 };
    expect(patternChanged(full, {})).toEqual(full);
    expect(patternChanged(full, { planet: undefined, rare: false, minDays: undefined })).toEqual({ classes: ["iron_kammris"] });
    expect(patternChanged(full, { planet: "" })).toEqual({ classes: ["iron_kammris"], rare: true, minDays: 3 });
  });
});
