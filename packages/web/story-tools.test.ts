// The form tool of a playable story (apps/web/src/lib/story-tools.ts, #433): that set_story is cut from what the
// driver's tool `draft` says a story's data holds, what it builds from the form as it is, and that what it sets is
// held to that description as the story's form holds a typed value to it.
import { describe, expect, it } from "vitest";
import { createDockerClient } from "../docker-engine/docker.ts";
import { createTools, resolveSettings } from "../../drivers/swg-source/tools.ts";
import { dataOf, detailsOf } from "../../apps/web/src/lib/form-changes.ts";
import { asked, EMPTY_DRAFT, readBack, started, undone, written, type LoreDraft } from "../../apps/web/src/lib/form-state.ts";
import { applied, type FormCheck } from "../../apps/web/src/lib/form-tools.ts";
import type { FieldSpec } from "../../apps/web/src/lib/schema.ts";
import { setStory, setStoryTool, shapeProblems, STORY_FIELDS, storyFields } from "../../apps/web/src/lib/story-tools.ts";

/** What /api/tools gives the page of `draft`'s data: the driver's own description. */
const draftTool = createTools(resolveSettings({}), createDockerClient({ socketPath: "/nonexistent.sock", timeoutMs: 1000 })).find((tool) => tool.name === "draft");
const DATA = (draftTool?.parameters as { properties: { data: { properties: Record<string, FieldSpec> } } }).properties.data.properties;
const LISTS = { planets: ["naboo", "tatooine"] };

const story = (more: Partial<LoreDraft> = {}): LoreDraft => ({ ...EMPTY_DRAFT, kind: "story", title: "The letter", ...more });
const go = { kind: "go", title: "The well", text: "Go to the well.", planet: "tatooine", x: 3900, z: -4600, place: "The well" };
const hunt = { kind: "hunt", title: "The raiders", text: "Drive them off.", planet: "tatooine", x: 3950, z: -4650, creature: "tusken_raider", count: 4 };
const quest = (more: Record<string, unknown> = {}) => ({ title: "The letter", text: "A letter was never sent.", steps: [go], ...more });
const refusal = (args: unknown, form: LoreDraft = story()): string[] => {
  const built = setStory(form, args, DATA, LISTS);
  return built.ok ? [] : built.problems;
};

describe("set_story", () => {
  it("is cut from what the driver says a story's data holds: no limit and no choice is written a second time", () => {
    const tool = setStoryTool(DATA);
    expect(tool?.name).toBe("set_story");
    expect(tool?.parameters).toEqual({ type: "object", additionalProperties: false, minProperties: 1, properties: { level: DATA.level, for: DATA.for, by: DATA.by, quests: DATA.quests } });
    expect(Object.keys(tool?.parameters.properties as object)).toEqual([...STORY_FIELDS]);
    expect(tool?.description).toContain("Saves nothing");
    // a driver that describes no quests has no such tool to offer
    expect(setStoryTool(undefined)).toBeUndefined();
    expect(setStoryTool({ level: { type: "integer" } })).toBeUndefined();
  });

  it("gives the Writer this server's planets as the choices of every step's planet, and changes nothing else", () => {
    const fields = storyFields(DATA, LISTS);
    const step = fields?.quests.items?.properties?.steps?.items?.properties;
    expect(step?.planet).toEqual({ ...DATA.quests?.items?.properties?.steps?.items?.properties?.planet, enum: ["naboo", "tatooine"] });
    // a branch's steps too
    expect(step?.options?.items?.properties?.steps?.items?.properties?.planet?.enum).toEqual(["naboo", "tatooine"]);
    const plain = (spec: unknown): unknown => JSON.parse(JSON.stringify(spec, (key, held: unknown) => (key === "enum" && JSON.stringify(held) === '["naboo","tatooine"]' ? undefined : held)));
    expect(plain(fields)).toEqual(plain(storyFields(DATA)));
    expect(refusal({ quests: [quest({ steps: [{ ...go, planet: "hoth" }] })] })).toEqual(["quest 1, step 1: planet: one of naboo, tatooine."]);
  });

  it("writes the quests whole and the level beside them, and leaves the rest of the form as it was", () => {
    const form = story({ summary: "A debt.", data: dataOf({ by: "Kira", quests: [quest({ title: "An old one" })] }) });
    const built = setStory(form, { quests: [quest(), quest({ title: "The debt", steps: [go, hunt], rewards: [{ kind: "credits", count: 300 }] })], level: 12 }, DATA, LISTS);
    if (!built.ok) throw new Error(built.problems.join(" "));
    expect(built.set).toEqual(["level", "quests"]);
    expect(built.line).toBe("Wrote the story: 2 quests with 3 steps. Set the level it is written for.");
    const data = detailsOf(built.draft.data);
    expect(data.level).toBe(12);
    expect(data.by).toBe("Kira");
    expect((data.quests as Array<{ title: string }>).map((q) => q.title)).toEqual(["The letter", "The debt"]);
    expect({ ...built.draft, data: "" }).toEqual({ ...form, data: "" });
    // the form given is not changed
    expect(detailsOf(form.data).quests).toEqual([quest({ title: "An old one" })]);
    // the Writer reads it back by quest and by step, numbered from 1
    expect(readBack(built.draft).quests?.split("\n").filter((line) => !line.startsWith("  text"))).toEqual([
      "quest 1: The letter",
      "  rewards: (none)",
      `  step 1: ${JSON.stringify(go)}`,
      "quest 2: The debt",
      '  rewards: [{"kind":"credits","count":300}]',
      `  step 1: ${JSON.stringify(go)}`,
      `  step 2: ${JSON.stringify(hunt)}`,
    ]);
  });

  it("sets the level, who it is for or whose name it carries without the quests, and an empty text takes one out", () => {
    const form = story({ data: dataOf({ for: "Kira", quests: [quest()] }) });
    const built = setStory(form, { level: 30, by: "Old Ben", for: "" }, DATA);
    if (!built.ok) throw new Error(built.problems.join(" "));
    expect(detailsOf(built.draft.data)).toEqual({ quests: [quest()], level: 30, by: "Old Ben" });
    expect(built.set).toEqual(["level", "for", "by"]);
    expect(built.line).toBe("Set the level it is written for, who it is for and whose name its quests carry.");
  });

  it("keeps a value as the form sends it: no empty text, no empty row", () => {
    const built = setStory(story(), { quests: [quest({ steps: [{ ...go, place: "" }, {}], rewards: [] })] }, DATA);
    if (!built.ok) throw new Error(built.problems.join(" "));
    const { place: _place, ...kept } = go;
    expect(detailsOf(built.draft.data).quests).toEqual([{ title: "The letter", text: "A letter was never sent.", steps: [kept] }]);
  });

  it("refuses what the story's form could not hold, in words the Writer can act on, and sets nothing", () => {
    const steps = DATA.quests?.items?.properties?.steps;
    const kinds = steps?.items?.properties?.kind?.enum ?? [];
    expect(refusal({ quests: [quest({ steps: [{ ...go, kind: "walk" }] })] })).toEqual([`quest 1, step 1: kind: one of ${kinds.join(", ")}.`]);
    expect(refusal({ quests: [quest({ steps: [{ kind: "go", title: "The well" }] })] })).toEqual(["quest 1, step 1: text is needed."]);
    // a field of another kind of step is not a field of this one: the form would not show it
    expect(refusal({ quests: [quest({ steps: [{ ...go, creature: "tusken_raider" }] })] })).toEqual(["quest 1, step 1: creature is for kind hunt, not for go. Leave it out."]);
    expect(refusal({ quests: [quest({ rewards: [{ kind: "credits", name: "credits", count: 100 }] })] })).toEqual(["quest 1, reward 1: name is for kind static_item, xp, buff, loot, not for credits. Leave it out."]);
    expect(refusal({ quests: [quest({ steps: [{ ...go, reward: 5 }] })] })[0]).toMatch(/^quest 1, step 1: it has no field reward\. It has: kind, title, text, /);
    expect(refusal({ quests: [quest({ steps: [{ ...hunt, count: 0 }] })] })).toEqual([`quest 1, step 1: count: a whole number from 1 to ${steps?.items?.properties?.count?.maximum}.`]);
    expect(refusal({ quests: [quest({ steps: [{ ...go, x: "east" }] })] })).toEqual([`quest 1, step 1: x: a whole number from ${steps?.items?.properties?.x?.minimum} to ${steps?.items?.properties?.x?.maximum}.`]);
    expect(refusal({ quests: [quest({ steps: [{ kind: "find", title: "T", text: "t", planet: "naboo", x: 1, z: 1, thing: { name: "A crate" } }] })] })).toEqual(["quest 1, step 1, thing: text is needed."]);
    // how many a list may hold is the description's own number
    const most = DATA.quests?.maxItems ?? 0;
    expect(refusal({ quests: Array.from({ length: most + 1 }, () => quest()) })).toEqual([`quests: 1 to ${most} of them, not ${most + 1}.`]);
    expect(refusal({ quests: [] })).toEqual([`quests: 1 to ${most} of them, not 0.`]);
    expect(refusal({ quests: [quest({ steps: Array.from({ length: (steps?.maxItems ?? 0) + 1 }, () => go) })] })).toEqual([`quest 1: steps: 1 to ${steps?.maxItems} of them, not ${(steps?.maxItems ?? 0) + 1}.`]);
    expect(refusal({ level: 0 })).toEqual([`level: a whole number from ${DATA.level?.minimum} to ${DATA.level?.maximum}.`]);
    expect(refusal({ level: 12.5 })).toHaveLength(1);
    expect(refusal({ by: 7 })).toEqual(["by: give it as text."]);
    expect(refusal({ quests: "two quests" })).toEqual(["quests: give it as a list."]);
    // every problem of a call is told at once
    expect(refusal({ level: 99, quests: [quest({ steps: [{ ...go, kind: "walk" }, { kind: "message", title: "T" }] })] })).toHaveLength(3);
    // a name it does not take, nothing at all, and a form that is not a story's
    expect(refusal({ title: "The letter" })).toEqual(["title: not a field of a story. It has: level, for, by, quests."]);
    expect(refusal({})).toEqual(["Give what to set: level, for, by, quests."]);
    expect(refusal("a story")).toEqual(["Give what to set: level, for, by, quests."]);
    expect(refusal({ level: 12 }, story({ kind: "theme" }))).toEqual(["set_story is for the form of a playable story, and this form is not one."]);
    expect(setStory(story(), { level: 12 }, undefined)).toEqual({ ok: false, problems: ["set_story is for the form of a playable story, and this form is not one."] });
  });

  it("takes a choice with its branches, each branch's steps held to the same description", () => {
    const choice = { kind: "choice", title: "Whose side", text: "Decide.", question: "Whom do you help?", options: [{ label: "The farmers", steps: [go] }, { label: "Nobody", ends: true }] };
    expect(refusal({ quests: [quest({ steps: [choice] })] })).toEqual([]);
    expect(refusal({ quests: [quest({ steps: [{ ...choice, options: [{ label: "The farmers", steps: [{ ...choice }] }, { label: "Nobody" }] }] })] })[0]).toMatch(/^quest 1, step 1, option 1, step 1: kind: one of message, go, hunt, find, scene, notice\.$/);
    expect(refusal({ quests: [quest({ steps: [{ ...choice, options: [{ label: "The farmers" }] }] })] })).toEqual(["quest 1, step 1: options: 2 to 8 of them, not 1."]);
  });

  it("a value by its description: the same rule for any group, list, choice or number", () => {
    expect(shapeProblems({ type: "boolean" }, "yes", [], "spawn")).toEqual(["spawn: true or false."]);
    expect(shapeProblems({ type: "number", minimum: 0 }, -1, ["row 1"], "share")).toEqual(["row 1: share: a number, 0 or more."]);
    expect(shapeProblems({ type: "array", maxItems: 2, items: { type: "string" } }, ["a", "b", 3], [], "lines")).toEqual(["lines: up to 2 of them, not 3.", "line 3: give it as text."]);
    expect(shapeProblems({ type: "object", properties: { a: { type: "string" } } }, [], [], "thing")).toEqual(["thing: give it as a group with its fields."]);
    // a group that takes other names is not refused for one
    expect(shapeProblems({ type: "object", additionalProperties: true, properties: { a: { type: "string" } } }, { a: "x", b: 1 })).toEqual([]);
  });

  it("is marked and taken back as one thing the Writer did", () => {
    const before = story({ data: dataOf({ quests: [quest({ title: "An old one" })] }) });
    const built = setStory(before, { quests: [quest()], level: 12 }, DATA);
    if (!built.ok) throw new Error(built.problems.join(" "));
    const form = written(asked(started(before)), built.draft, built.line ?? "");
    expect(Object.keys(form.marks).sort()).toEqual(["data.level", "data.quests"]);
    const back = undone(form, form.steps[0]?.id ?? 0);
    expect(back.draft).toEqual(before);
    expect(back.marks).toEqual({});
  });

  it("goes through the service's check like every form tool: what the game refuses is not set", async () => {
    const before = story();
    const check = async (form: LoreDraft): Promise<FormCheck> => (form.data.includes("no_such_creature") ? { ok: false, problems: ['the game has no creature named "no_such_creature"'] } : { ok: true, problems: [] });
    const refused = await applied({ now: () => before, build: (form) => setStory(form, { quests: [quest({ steps: [{ ...hunt, creature: "no_such_creature" }] })] }, DATA), check });
    expect(refused).toEqual({ ok: false, problems: ['the game has no creature named "no_such_creature"'] });
    const taken = await applied({ now: () => before, build: (form) => setStory(form, { quests: [quest({ steps: [hunt] })] }, DATA), check });
    expect(taken.ok && taken.line).toBe("Wrote the story: 1 quest with 1 step.");
  });
});
