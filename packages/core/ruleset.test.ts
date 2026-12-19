// The ruleset (issue #322): what is read from the rows, what a change writes, and which changes loosen. The profiles by
// the kind of server (#511): Official, Personal, Testing and Custom.
import { describe, expect, it } from "vitest";
import { ALWAYS_HELD, builderFits, changeLine, capsHeld, linesOf, loosened, OFFICIAL, PERSONAL, planRuleset, PRESETS, RulesetProblem, RULESETS, RULESET_WORDS, rulesetConfig, rulesetFrom, SWITCH_GROUPS, SWITCHES, SWITCH_IDS, TESTING, unknownRulesetNote, unknownSavedRulesetNote, type SettingRow, type SwitchDef } from "./ruleset.ts";
import { CUSTOM_BASE } from "./ruleset.fixture.ts";
import { webRuleset } from "./ruleset-now.ts";

const row = (value: string, by = "operator"): SettingRow => ({ value, by, updated: "2026-12-17T10:00:00.000Z" });
const customRows: Record<string, SettingRow> = {
  ruleset: row("custom"),
  ...Object.fromEntries(SWITCH_IDS.map((id) => [`ruleset.${id}`, row(CUSTOM_BASE[id])])),
};

describe("the ruleset as it stands", () => {
  it("reads as Official when nothing was chosen, and from the configuration until a person saves one", () => {
    expect(rulesetFrom({})).toEqual({ ruleset: "official", switches: OFFICIAL, from: "unset" });
    expect(rulesetFrom({}, { ruleset: "testing" })).toMatchObject({ ruleset: "testing", switches: TESTING, from: "configuration" });
    // under Custom the configuration's rules, and Official's for a switch it leaves out
    expect(rulesetFrom({}, { ruleset: "custom", rules: { forSelf: "team" } }).switches).toEqual({ ...OFFICIAL, forSelf: "team" });
    // no backwards compatibility (#510): the configuration's old key sandbox is not read
    expect(rulesetFrom({}, { ruleset: "custom", rules: { sandbox: "everyone" } as never }).switches).toEqual(OFFICIAL);
    expect(rulesetFrom({ ruleset: row("official") }, { ruleset: "personal" })).toMatchObject({ ruleset: "official", from: "saved", by: "operator", configured: "personal" });
  });

  it("reads a Custom switch with no row, or a value it does not know, as Official's", () => {
    expect(rulesetFrom({ ruleset: row("custom"), "ruleset.forSelf": row("everyone"), "ruleset.code": row("whatever") }).switches).toEqual({ ...OFFICIAL, forSelf: "everyone" });
    // a row of the old switch sandbox is not read (#510: store migration 47 writes it out as forSelf)
    expect(rulesetFrom({ ruleset: row("custom"), "ruleset.sandbox": row("team") }).switches).toEqual(OFFICIAL);
    // a ruleset it does not know is not a choice
    expect(rulesetFrom({ ruleset: row("lenient") }).ruleset).toBe("official");
  });

  it("reads a saved Relaxed or Developer, both removed (#511), as no choice: the configuration's, else Official, with nothing carried over", () => {
    for (const gone of ["relaxed", "developer"]) {
      expect(rulesetFrom({ ruleset: row(gone) })).toEqual({ ruleset: "official", switches: OFFICIAL, from: "unset" });
      expect(rulesetFrom({ ruleset: row(gone), "ruleset.caps": row("off") }, { ruleset: "testing" })).toMatchObject({ ruleset: "testing", switches: TESTING, from: "configuration" });
      expect(rulesetConfig(gone, undefined)).toEqual({});
      expect(() => planRuleset(rulesetFrom({}), { ruleset: gone })).toThrow("The ruleset is one of official, personal, testing, custom.");
    }
  });

  it("takes from the configuration only what it knows, and has a line for the log when it names no profile", () => {
    expect(rulesetConfig(" Testing ", { forOthers: "team", code: "maybe", nothing: "x" })).toEqual({ ruleset: "testing", rules: { forOthers: "team" } });
    // the old name of the switch is not read (#510)
    expect(rulesetConfig("custom", { sandbox: "team" })).toEqual({ ruleset: "custom" });
    expect(rulesetConfig("lenient", [])).toEqual({});
    for (const v of ["official", " Personal ", "testing", "custom", undefined, "", "  "]) expect(unknownRulesetNote(v)).toBeUndefined();
    for (const v of ["relaxed", "developer", "lenient"]) {
      expect(unknownRulesetNote(v)).toBe(`The configuration's ruleset (SWG_MCP_RULESET) is "${v}", which is no profile: the profiles are official, personal, testing, custom. Until a person chooses one on the Rules page, Official stands.`);
    }
  });

  it("names an unknown saved profile and the effective fallback in the startup log", () => {
    const saved = (value: string) => ({ ruleset: { value, by: "operator", updated: "T" } });
    expect(unknownSavedRulesetNote({}, {})).toBeUndefined();
    for (const profile of RULESETS) expect(unknownSavedRulesetNote(saved(profile), {})).toBeUndefined();
    expect(unknownSavedRulesetNote(saved("relaxed"), {})).toBe('The saved ruleset is "relaxed", which is no profile. Official is in force until a person chooses a profile on the Rules page.');
    expect(unknownSavedRulesetNote(saved("developer"), { ruleset: "testing" })).toBe('The saved ruleset is "developer", which is no profile. Testing is in force until a person chooses a profile on the Rules page.');
    expect(unknownSavedRulesetNote(saved("unknown\nprofile"), { ruleset: "personal" })).toContain('"unknown\\nprofile"');
  });

  it("orders every switch's values strictest first: Official sets the first but for what touches everyone, Personal the last", () => {
    for (const s of SWITCHES) {
      if (s.id !== "forWorld") expect(OFFICIAL[s.id]).toBe(s.values[0].value);
      expect(PERSONAL[s.id]).toBe(s.values[s.values.length - 1].value);
      expect(s.values.map((v) => v.value)).toContain(TESTING[s.id]);
      expect(s.values.map((v) => v.value)).toContain(CUSTOM_BASE[s.id]);
      expect(s.what.length).toBeGreaterThan(20);
      // one line, and no quotation to read through
      expect(s.whenRefused.length).toBeGreaterThan(20);
      expect(s.whenRefused.length).toBeLessThan(120);
      expect(SWITCH_GROUPS.map((g) => g.id)).toContain(s.group);
    }
    expect(SWITCH_GROUPS.every((g) => SWITCHES.some((s) => s.group === g.id))).toBe(true);
    // under Official the team may still ask for a change to everyone: a live server's game masters ran its events
    expect(OFFICIAL.forWorld).toBe("team");
  });

  it("has four profiles by the kind of server (#511), each decided by who a request affects", () => {
    expect(RULESETS).toEqual(["official", "personal", "testing", "custom"]);
    // Official: nothing because it was asked, for anyone; a change for everyone is the team's
    expect(OFFICIAL).toEqual({ forSelf: "nobody", forOthers: "nobody", forWorld: "team", askedGifts: "never", byHand: "held", adminLevel: "no", agentGives: "earned", caps: "held", code: "test", rehearsals: "off", testList: "held" });
    // Personal: what anyone asks, for themselves, another player or everyone, with no caps
    expect(PERSONAL).toEqual({ forSelf: "everyone", forOthers: "everyone", forWorld: "everyone", askedGifts: "yes", byHand: "free", adminLevel: "yes", agentGives: "anything", caps: "off", code: "on", rehearsals: "on", testList: "free" });
    // Testing: yourself, anyone; another player or everyone, the team alone; the Developer key on test characters only
    expect(TESTING).toEqual({ forSelf: "everyone", forOthers: "team", forWorld: "team", askedGifts: "yes", byHand: "free", adminLevel: "yes", agentGives: "anything", caps: "off", code: "test", rehearsals: "on", testList: "free" });
    expect([capsHeld({ switches: OFFICIAL }), capsHeld({ switches: PERSONAL }), capsHeld({ switches: TESTING }), capsHeld(undefined)]).toEqual([true, false, false, true]);
    // from Official to Testing to Personal nothing is made stricter, and each step loosens something
    expect(loosened(TESTING, OFFICIAL)).toEqual([]);
    expect(loosened(PERSONAL, TESTING)).toEqual([]);
    expect(loosened(OFFICIAL, TESTING)).toEqual(["forSelf", "forOthers", "askedGifts", "byHand", "adminLevel", "agentGives", "caps", "rehearsals", "testList"]);
    expect(loosened(TESTING, PERSONAL)).toEqual(["forOthers", "forWorld", "code"]);
    expect(RULESETS.map((r) => RULESET_WORDS[r].label)).toEqual(["Official", "Personal", "Testing", "Custom"]);
    for (const r of RULESETS) {
      // one line on the kind of server, and one on the character builder, without a full stop: the page adds it
      expect(RULESET_WORDS[r].means.length).toBeGreaterThan(10);
      expect(RULESET_WORDS[r].builder).toMatch(/character builder/);
      for (const line of [RULESET_WORDS[r].means, RULESET_WORDS[r].builder]) expect(line.endsWith(".")).toBe(false);
    }
  });

  it("says the character builder fits a server where every player may ask for themselves and gifts are given when asked (#511)", () => {
    expect([OFFICIAL, PERSONAL, TESTING].map(builderFits)).toEqual([false, true, true]);
    expect(builderFits(CUSTOM_BASE)).toBe(false);
    expect(builderFits({ ...CUSTOM_BASE, forSelf: "everyone" })).toBe(true);
    expect(builderFits({ ...PERSONAL, askedGifts: "never" })).toBe(false);
    expect([OFFICIAL, PERSONAL, TESTING].map((switches) => webRuleset({ ruleset: "official", switches, from: "saved" }).builderFits)).toEqual([false, true, true]);
  });

  it("gives every value of every switch one phrase, what it allows or what it refuses, and a profile its list from them", () => {
    for (const s of SWITCHES as readonly SwitchDef[]) {
      for (const v of s.values) {
        const phrase = v.allows ?? v.refuses;
        expect(phrase.length).toBeGreaterThan(10);
        expect(phrase.length).toBeLessThan(70);
        expect(phrase.endsWith(".")).toBe(false);
        expect(v.allows === undefined).not.toBe(v.refuses === undefined);
      }
      // the strictest value refuses and the loosest allows
      expect(s.values[0]?.refuses).toBeDefined();
      expect(s.values.at(-1)?.allows).toBeDefined();
    }
    // Official allows only what the team asks that touches everyone; Personal refuses nothing
    expect(linesOf(OFFICIAL).filter((l) => l.allowed).map((l) => l.switch)).toEqual(["forWorld"]);
    expect(linesOf(PERSONAL).filter((l) => !l.allowed)).toEqual([]);
    // a line for each switch, in the order of the page's headings, so that two profiles read line against line
    expect(linesOf(TESTING)).toEqual([
      { switch: "forSelf", allowed: true, text: "Requests for oneself, from every player" },
      { switch: "forOthers", allowed: true, text: "Requests that touch another player, from the team" },
      { switch: "forWorld", allowed: true, text: "Requests that touch everyone, from the team" },
      { switch: "adminLevel", allowed: true, text: "Names that answer the team alone" },
      { switch: "askedGifts", allowed: true, text: "Gifts because a player asked" },
      { switch: "byHand", allowed: true, text: "A grant by hand without approval" },
      { switch: "agentGives", allowed: true, text: "Gifts that were not earned in game" },
      { switch: "caps", allowed: true, text: "Gifts above the reward caps or over a budget" },
      { switch: "code", allowed: false, text: "The Developer key, on more than test characters" },
      { switch: "rehearsals", allowed: true, text: "Rehearsing a draft in game" },
      { switch: "testList", allowed: true, text: "Adding a test character without the password" },
    ]);
    expect(linesOf(OFFICIAL).map((l) => l.switch)).toEqual(linesOf(PERSONAL).map((l) => l.switch));
  });

  it("gives the Rules page each profile's list and words, what Personal still holds, and what each profile sets for a switch", () => {
    const view = webRuleset(rulesetFrom({ ruleset: row("testing") }));
    expect(view.rulesets.map((r) => [r.id, r.lines.length, r.holds])).toEqual([["official", 11, undefined], ["personal", 11, [...ALWAYS_HELD]], ["testing", 11, undefined], ["custom", 0, undefined]]);
    expect(view.rulesets.map((r) => r.builder)).toEqual(RULESETS.map((r) => RULESET_WORDS[r].builder));
    // protected characters, against others, and the record: no profile lifts them (#511)
    expect(ALWAYS_HELD).toEqual(["A change to a protected character that someone else asked for, or nobody did, waits for a person", "Everything given is recorded"]);
    expect(view.groups.map((g) => g.title)).toEqual(["Who agents answer", "Gifts", "Development and testing"]);
    const forOthers = view.switches.find((s) => s.id === "forOthers");
    expect(forOthers).toMatchObject({ group: "answers", value: "team", sets: { official: "nobody", personal: "everyone", testing: "team" } });
    expect(forOthers?.values.map((v) => [v.value, v.allowed])).toEqual([["nobody", false], ["team", true], ["everyone", true]]);
    expect(view.switches.filter((s) => s.group === "answers").map((s) => s.id)).toEqual(["forSelf", "forOthers", "forWorld", "adminLevel"]);
    for (const s of view.switches) for (const p of ["official", "personal", "testing"] as const) expect(s.sets[p]).toBe(PRESETS[p][s.id]);
    // nothing about an old profile is said: no note, no name it had
    expect(Object.keys(view).sort()).toEqual(["builderFits", "from", "groups", "ruleset", "rulesets", "switches", "at", "by"].sort());
  });
});

describe("a change", () => {
  const now = rulesetFrom(customRows);

  it("to Official writes the row, takes Custom's away, and loosens nothing", () => {
    const plan = planRuleset(now, { ruleset: "official" });
    expect(plan.writes[0]).toEqual(["ruleset", "official"]);
    expect(plan.writes.slice(1).every(([k, v]) => k.startsWith("ruleset.") && v === undefined)).toBe(true);
    expect(plan.writes).toHaveLength(1 + SWITCH_IDS.length);
    expect(plan.loosens).toEqual([]);
  });

  it("to Personal loosens every switch it sets looser; to Testing only what Testing sets looser", () => {
    expect(planRuleset(now, { ruleset: "personal" }).loosens).toEqual(["forSelf", "forOthers", "caps", "rehearsals"]);
    expect(planRuleset(rulesetFrom({}), { ruleset: "personal" }).loosens).toEqual(SWITCH_IDS);
    // Testing against the base: everyone asks for themselves, the team for another player, no caps, rehearsals
    expect(planRuleset(now, { ruleset: "testing" })).toMatchObject({ loosens: ["forSelf", "forOthers", "caps", "rehearsals"], after: TESTING });
    // from Personal every other profile is stricter or the same, and asks nothing
    for (const to of ["official", "testing"]) expect(planRuleset(rulesetFrom({ ruleset: row("personal") }), { ruleset: to }).loosens).toEqual([]);
  });

  it("of one switch under Custom writes that switch alone, and says whether it loosens", () => {
    const tighter = planRuleset(now, { switches: { forSelf: "nobody" } });
    expect(tighter.writes).toEqual([["ruleset.forSelf", "nobody"]]);
    expect(tighter.loosens).toEqual([]);
    expect(planRuleset(now, { switches: { forSelf: "everyone" } }).loosens).toEqual(["forSelf"]);
    expect(planRuleset(now, { switches: { forOthers: "team" } }).loosens).toEqual(["forOthers"]);
    expect(changeLine(now, tighter)).toBe("the ruleset stays Custom; What a player may ask for themselves: Nobody");
  });

  it("to Custom from a profile starts every switch from that profile, and writes each", () => {
    const official = rulesetFrom({ ruleset: row("official") });
    const plan = planRuleset(official, { ruleset: "custom", switches: { code: "on" } });
    expect(plan.after).toEqual({ ...OFFICIAL, code: "on" });
    expect(plan.writes).toContainEqual(["ruleset", "custom"]);
    expect(plan.writes.filter(([k]) => SWITCH_IDS.some((id) => k === `ruleset.${id}`))).toHaveLength(SWITCH_IDS.length);
    expect(plan.loosens).toEqual(["code"]);
    // A name's list can count as the team under Custom, even when the switch values are carried over from Testing.
    const testing = rulesetFrom({ ruleset: row("testing") });
    const fromTesting = planRuleset(testing, { ruleset: "custom", switches: { forSelf: "team" } });
    expect(fromTesting).toMatchObject({ after: { ...TESTING, forSelf: "team" }, loosens: ["forOthers", "forWorld"] });
    expect(planRuleset(testing, { ruleset: "custom", switches: { forOthers: "nobody", forWorld: "nobody" } }).loosens).toEqual([]);
  });

  it("back to the configuration takes every row away", () => {
    const plan = planRuleset(now, { ruleset: null }, { ruleset: "personal" });
    expect(plan.cleared).toBe(true);
    expect(plan.writes.every(([, v]) => v === undefined)).toBe(true);
    expect(plan.after).toEqual(PERSONAL);
    expect(planRuleset(now, { ruleset: null }).after).toEqual(OFFICIAL);
  });

  it("is refused with a sentence when it is not one", () => {
    expect(() => planRuleset(now, { ruleset: "lenient" })).toThrow(RulesetProblem);
    expect(() => planRuleset(rulesetFrom({ ruleset: row("official") }), { switches: { forSelf: "team" } })).toThrow(/under Custom only/);
    expect(() => planRuleset(rulesetFrom({ ruleset: row("testing") }), { switches: { forSelf: "team" } })).toThrow("Switches are chosen one by one under Custom only: Testing sets every one of them. Choose Custom first.");
    expect(() => planRuleset(now, { switches: { forSelf: "friends" } })).toThrow(/What a player may ask for themselves is one of nobody, team, everyone/);
    // the old name is no switch to save: a saved name never gets another meaning in place
    expect(() => planRuleset(now, { switches: { sandbox: "team" } })).toThrow(/no switch sandbox/);
    expect(() => planRuleset(now, { switches: { cheat: "on" } })).toThrow(/no switch cheat/);
    expect(() => planRuleset(now, { ruleset: "custom" })).toThrow(/Nothing to save/);
  });

  it("loosens when any switch moves toward its last value", () => {
    expect(loosened(OFFICIAL, CUSTOM_BASE)).toEqual(["forSelf", "forWorld", "askedGifts", "byHand", "adminLevel", "agentGives", "code", "testList"]);
    expect(loosened(PERSONAL, OFFICIAL)).toEqual([]);
  });
});
