// A playable story: what a plan may say, how it reads, which names it carries, and how its steps map to journal tasks.
import { describe, expect, it } from "vitest";
import { checkContent } from "./content.ts";
import { branchQuest, checkPlan, choiceOf, everyQuest, pickOptions, planLootNames, planOutline, planRefs, PlanProblem, planRewardProblems, stepOfTask, taskOfStep, unlevelledRewardProblems } from "./plan.ts";

/** A debt collected in Mos Eisley: a call, a journey, a talk that turns into an ambush, a letter, a call. */
export const PLAN = {
  for: "Kira",
  by: "Dravis",
  quests: [
    {
      title: "What Pell Owes",
      text: "Dravis wants his money. Pell was last seen at the cantina in Mos Eisley.",
      steps: [
        { kind: "message", title: "Dravis calls", text: "Hear what Dravis wants.", message: "Pell owes me four thousand. Find him. Do not be gentle.", speaker: "relic_comm_trandoshan_male" },
        {
          kind: "scene",
          title: "Pell at the cantina",
          text: "Find Pell outside the cantina and make him pay.",
          planet: "tatooine",
          x: 3470,
          z: -4850,
          place: "The cantina",
          cast: [
            { id: "pell", creature: "smuggler", name: "Pell", fights: true },
            { id: "thugs", creature: "thug", name: "one of Pell's men", count: 8, fights: true, enters: "ambush" },
          ],
          beats: [
            { actor: "pell", say: "You. Dravis sent you, did he?" },
            { wait: 3 },
            { actor: "pell", emote: "shrug" },
            { actor: "pell", say: "I am sorry. Truly." },
            { narrate: "He is laughing." },
            { ambush: "thugs" },
            { actor: "thugs", say: "Take the offworlder!" },
          ],
        },
        { kind: "find", title: "What he carried", text: "Search what Pell dropped.", planet: "tatooine", x: 3472, z: -4853, place: "Outside the cantina", thing: { name: "A folded letter", text: "A letter, never sent.", letter: "If you read this, I did not get away. Forget the money." } },
        { kind: "hunt", title: "The rest of them", text: "Pell's crew camp north of town.", planet: "tatooine", x: 3600, z: -4300, place: "Pell's camp", creature: "thug", count: "6", level: 12 },
        { kind: "go", title: "Back to Dravis", text: "Report at the starport.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" },
      ],
      rewards: [{ kind: "credits", count: 4000 }, { kind: "static_item", name: "item_stimpack_a_02_01", count: 2 }],
    },
  ],
};

describe("a story's level and its rewards (#112)", () => {
  it("a story that says its level pays inside the reward table there, or its save is refused with the numbers", () => {
    // 4,000 credits: above the table at level 5, inside it at level 30
    const low = checkPlan({ ...PLAN, level: 5 });
    expect(low.level).toBe(5);
    expect(planRewardProblems(low)).toEqual(['quest 1 ("What Pell Owes") pays 4,000 credits to a character (level 5): the game\'s own quests pay at most 1,335 there: lower the reward, or the story\'s level if it is written for higher']);
    expect(planRewardProblems(checkPlan({ ...PLAN, level: 30 }))).toEqual([]);
    // no level: nothing here; the table of the character it is started for still holds
    expect(planRewardProblems(checkPlan(PLAN))).toEqual([]);
    expect(planOutline(checkPlan({ ...PLAN, level: 30 })).split("\n")[1]).toBe("For level 30: its rewards are inside the reward table there.");
    expect(() => checkPlan({ ...PLAN, level: 91 })).toThrow(/level \(the level the story is written for\)/);
  });

  it("an answer's rewards are held to the same table", () => {
    const quest = PLAN.quests[0]!;
    const steps = [...quest.steps, { kind: "choice", title: "The money", text: "Decide.", question: "Keep it?", options: [{ label: "Keep it", rewards: [{ kind: "credits", count: 900_000 }], steps: [{ kind: "go", title: "Run", text: "Run.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" }] }, { label: "Return it" }] }];
    const plan = checkPlan({ ...PLAN, level: 30, quests: [{ ...quest, steps: steps.filter((s) => s.kind !== "go") }] });
    expect(planRewardProblems(plan)).toEqual([expect.stringMatching(/^quest 1's answer 1 \("Keep it"\) pays 900,000 credits to a character \(level 30\)/)]);
  });

  it("a story that names no level is held to the table for level 1 when it is drafted (#314)", () => {
    const pays = (count: number) => checkPlan({ ...PLAN, quests: [{ ...PLAN.quests[0]!, rewards: [{ kind: "credits", count }] }] });
    // level 1 pays at most 960 credits (three missions of 320)
    expect(unlevelledRewardProblems(pays(960))).toEqual([]);
    expect(unlevelledRewardProblems(pays(50_000))).toEqual([
      'quest 1 ("What Pell Owes") pays 50,000 credits to a character (level 1): the game\'s own quests pay at most 960 there. The story names no level, so it is held to the table for level 1, the lowest: give the level it is written for as data.level (beside quests), or lower the reward',
    ]);
    // a level given: that level's table, and none of this
    expect(unlevelledRewardProblems(checkPlan({ ...PLAN, level: 30 }))).toEqual([]);
    // the outline says what the saved plan holds, never a level it does not
    expect(planOutline(pays(500)).split("\n")[1]).toBe("No level named: the reward table of the character it is started for holds.");
  });
});

describe("a field a plan does not have (#314)", () => {
  const quest = PLAN.quests[0]!;
  const refused = (data: unknown): string => {
    try {
      checkPlan(data);
    } catch (e) {
      return (e as Error).message;
    }
    return "saved";
  };

  it("a level put one data too deep is refused with where it belongs, not dropped", () => {
    // what the model sent on a deployed server: the level inside a second data
    const message = refused({ by: "Courier", data: { level: 5 }, quests: [{ ...quest, rewards: [{ kind: "credits", count: 50_000 }] }] });
    expect(message).toContain(`the story's data has a field "data", an object inside the data: its fields belong in the story's data itself, as {"level": 5, "quests": [...]} (the level is data.level, not data.data.level)`);
  });

  it("a field of the whole story put on a quest or a step says where it goes", () => {
    expect(refused({ quests: [{ ...quest, level: 5 }] })).toContain(`quest 1 has "level", which is a field of the whole story: put it in the story's data itself, beside quests (data.level)`);
    expect(refused({ quests: [{ ...quest, steps: [{ ...quest.steps[0]!, for: "kira" }] }] })).toContain(`quest 1 step 1 has "for", which is a field of the whole story`);
  });

  it("every part of a plan refuses a field it does not take, and an empty one is let be", () => {
    const steps = quest.steps;
    const scene = steps[1] as { cast: Array<Record<string, unknown>>; beats: Array<Record<string, unknown>> };
    const cases: Array<[unknown, string]> = [
      [{ ...PLAN, budget: 10 }, `the story's data has "budget", which it does not take (it takes for, by, level, quests)`],
      [{ quests: [{ ...quest, reward: [] }] }, `quest 1 has "reward", which it does not take (it takes title, text, steps, rewards, choose)`],
      [{ quests: [{ ...quest, rewards: [{ kind: "credits", count: 10, amount: 10 }] }] }, `quest 1 reward 1 has "amount"`],
      [{ quests: [{ ...quest, steps: [{ ...steps[0]!, delay: 5 }] }] }, `quest 1 step 1 has "delay", which it does not take (it takes kind, title, text, message, speaker)`],
      [{ quests: [{ ...quest, steps: [{ ...steps[4]!, creature: "thug" }] }] }, `quest 1 step 1 has "creature"`],
      [{ quests: [{ ...quest, steps: [{ ...steps[1]!, cast: [{ ...scene.cast[0], hp: 100 }, scene.cast[1]] }] }] }, `quest 1 step 1 cast 1 has "hp"`],
      [{ quests: [{ ...quest, steps: [{ ...steps[1]!, beats: [{ ...scene.beats[0], mood: "angry" }] }] }] }, `quest 1 step 1 beat 1 has "mood"`],
      [{ quests: [{ ...quest, steps: [{ ...steps[2]!, thing: { name: "A note", text: "x", value: 5 } }] }] }, `quest 1 step 1 thing has "value"`],
      [{ quests: [{ ...quest, steps: [{ kind: "choice", title: "C", text: "x", question: "Which?", options: [{ label: "A", pays: 5 }, { label: "B" }] }] }] }, `quest 1 step 1 option 1 has "pays"`],
      [{ quests: [{ ...quest, choose: [{ label: "A", kind: "credits", count: 5, amount: 5 }, { label: "B", kind: "credits", count: 6 }] }] }, `quest 1 choose 1 has "amount", which it does not take (it takes label, kind, name, count, level)`],
    ];
    for (const [data, says] of cases) expect(refused(data)).toContain(says);
    // nothing in it: nothing is lost by leaving it out
    expect(refused({ ...PLAN, note: null, extra: "" })).toBe("saved");
  });

  it("what the checked plan holds is read the same when it is checked again", () => {
    const plan = checkPlan({ ...PLAN, level: 30 });
    expect(checkPlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
  });
});

describe("a playable story", () => {
  it("is checked, with defaults filled in", () => {
    const plan = checkPlan(PLAN);
    expect(plan.for).toBe("kira");
    expect(plan.by).toBe("Dravis");
    const scene = plan.quests[0]?.steps[1];
    expect(scene).toMatchObject({ kind: "scene", cast: [{ id: "pell", count: 1, fights: true, enters: "start" }, { id: "thugs", count: 8, enters: "ambush" }] });
    expect(plan.quests[0]?.steps[3]).toMatchObject({ kind: "hunt", count: 6, spawn: true, level: 12 });
    // checking again changes nothing: it is stored as checked
    expect(checkPlan(plan)).toEqual(plan);
  });

  it("lists everything that is wrong at once, each with where it is", () => {
    const broken = {
      quests: [
        {
          title: "",
          text: "x",
          steps: [
            { kind: "go", title: "A", text: "x", planet: "corellia", x: 12345, z: 67890, place: "The hideout" },
            { kind: "hunt", title: "B", text: "x", planet: "corellia", x: 1, z: 2, place: "Somewhere", creature: "Crime Lord", count: 99 },
            { kind: "find", title: "C", text: "x", planet: "corellia", x: 1, z: 2, place: "Somewhere" },
            { kind: "scene", title: "D", text: "x", planet: "corellia", x: 1, z: 2, place: "Somewhere", cast: [{ id: "lord", creature: "noble" }, { id: "men", creature: "thug", enters: "ambush" }], beats: [{ actor: "nobody", say: "hello" }, { actor: "men", say: "too early" }, { ambush: "lord" }, { actor: "lord", emote: "spreads his hands" }] },
            { kind: "dance", title: "E", text: "x" },
          ],
          rewards: [{ kind: "gold" }, { kind: "credits" }],
        },
      ],
    };
    let problems: string[] = [];
    try {
      checkPlan(broken);
    } catch (e) {
      if (e instanceof PlanProblem) problems = e.problems;
    }
    expect(problems).toEqual([
      "quest 1 title: one line of 1 to 60 characters",
      "quest 1 step 1 x: a whole number from -8000 to 8000",
      "quest 1 step 1 z: a whole number from -8000 to 8000",
      "quest 1 step 2 creature: a creature name of lower-case letters, digits and _",
      "quest 1 step 2 count: a whole number from 1 to 30",
      "quest 1 step 3 thing: what is found there, {name, text} (text is what the player reads when they open it)",
      "quest 1 step 4 cast 2: a group that enters as an ambush fights (fights: true)",
      "quest 1 step 4 beat 1 actor: one of the cast ids of this scene (lord, men)",
      'quest 1 step 4 beat 2: "men" has not entered yet: it enters as an ambush, so put its line after the {ambush: "men"} beat',
      "quest 1 step 4 beat 3 ambush: the id of a cast group that enters as an ambush",
      "quest 1 step 4 beat 4 emote: one of laugh, nod, shake_head, shrug, bow, wave, point (say anything else with narrate)",
      "quest 1 step 5 kind must be one of message, go, hunt, find, scene, choice, notice",
      "quest 1 reward 1 kind must be one of static_item, credits, xp, buff, loot",
      "quest 1 reward 2 count (the amount): a whole number from 1 to 2000000000",
    ]);
    expect(() => checkPlan({})).toThrow(/quests: a list of 1 to 5 quests/);
    expect(() => checkPlan("a story")).toThrow(/a story needs data/);
    // a beat that is two things, or nothing, says what it has
    const beats = (list: unknown[]) => () => checkPlan({ quests: [{ title: "T", text: "x", steps: [{ kind: "scene", title: "S", text: "x", planet: "naboo", x: 1, z: 2, place: "P", cast: [{ id: "a", creature: "noble" }], beats: list }] }] });
    expect(beats([{ actor: "a", say: "Hello.", emote: "laugh" }])).toThrow(/beat 1: it has say and emote together\. A beat is one thing: make them 2 beats/);
    expect(beats([{ actor: "a", text: "Hello." }])).toThrow(/beat 1: it has none of say, emote, narrate, wait, ambush \(it has: actor, text\)/);
    // twelve journal tasks, and a scene takes two
    const scene = PLAN.quests[0]?.steps[1];
    expect(() => checkPlan({ quests: [{ title: "T", text: "x", steps: new Array(7).fill(scene) }] })).toThrow(/need 14 journal tasks and the game allows 12/);
  });

  it("reads as an outline a person can approve", () => {
    const text = planOutline(checkPlan(PLAN));
    expect(text).toContain("Written for kira.");
    expect(text).toContain("QUEST 1 of 1: What Pell Owes");
    expect(text).toContain('1. [message] Dravis calls: A message from relic_comm_trandoshan_male: "Pell owes me four thousand. Find him. Do not be gentle."');
    expect(text).toContain("2. [scene] Pell at the cantina: A scene at The cantina (tatooine 3470, -4850). The player travels there; then:");
    expect(text).toContain("Cast: Pell [smuggler] (fights); 8 x one of Pell's men [thug] (ambush) (fights)");
    expect(text).toContain('Pell: "I am sorry. Truly."');
    expect(text).toContain("(He is laughing.)");
    expect(text).toContain("one of Pell's men appear and attack.");
    expect(text).toContain("Then Pell and one of Pell's men attack. The step is done when all of them are defeated.");
    expect(text).toContain('3. [find] What he carried: Find "A folded letter" at Outside the cantina (tatooine 3472, -4853). Opened, it reads: "A letter, never sent.", then a window with: "If you read this, I did not get away. Forget the money."');
    expect(text).toContain("4. [hunt] The rest of them: Defeat 6 x thug at Pell's camp (tatooine 3600, -4300); they are put there when the step opens.");
    expect(text).toContain("Pays: 4000 credits, item_stimpack_a_02_01 x2");
  });

  it("a scene's group names a cast entry in place of a creature, and never both (#498)", () => {
    const scene = (cast: Record<string, unknown>) => ({ quests: [{ title: "Hear her", text: "She waits at the well.", steps: [{ kind: "scene", title: "At the well", text: "Hear her out.", planet: "tatooine", x: 3470, z: -4850, place: "The well", cast: [cast], beats: [{ actor: "vess", say: "You came." }] }] }] });
    const plan = checkPlan(scene({ id: "vess", cast: "vess-tarkin-k3f9" }));
    const step = plan.quests[0]?.steps[0];
    const group = step?.kind === "scene" ? step.cast[0] : undefined;
    expect(group).toEqual({ id: "vess", cast: "vess-tarkin-k3f9", count: 1, fights: false, enters: "start" });
    expect(planRefs(plan).creatures).toEqual([]);
    const titles = new Map([["vess-tarkin-k3f9", "Mara Venn"]]);
    // the title, and the group's name when it gives one, with the entry's id after; the speaker uses that name (#524)
    expect(planOutline(plan, titles)).toContain("Cast: Mara Venn [cast vess-tarkin-k3f9]");
    expect(planOutline(plan, titles)).toContain('Mara Venn: "You came."');
    const named = planOutline(checkPlan(scene({ id: "vess", cast: "vess-tarkin-k3f9", name: "Vess" })), titles);
    expect(named).toContain("Cast: Mara Venn (Vess) [cast vess-tarkin-k3f9]");
    expect(named).toContain('Mara Venn (Vess): "You came."');
    // looked up and not in the lore: the id, and that it is gone. No lookup: the id, and nothing claimed
    const gone = planOutline(plan, new Map());
    expect(gone).toContain("Cast: vess-tarkin-k3f9 (no longer in the lore) [cast vess-tarkin-k3f9]");
    expect(gone).toContain('vess-tarkin-k3f9 (no longer in the lore): "You came."');
    expect(planOutline(plan)).toContain("Cast: cast vess-tarkin-k3f9 [cast vess-tarkin-k3f9]");
    expect(() => checkPlan(scene({ id: "vess", creature: "noble", cast: "vess-tarkin-k3f9" }))).toThrow(/give creature .* or cast .* one of them/);
    expect(() => checkPlan(scene({ id: "vess" }))).toThrow(/give creature .* or cast .* one of them/);
    expect(() => checkPlan(scene({ id: "vess", cast: "Vess" }))).toThrow(/cast: the id of a cast entry of the lore/);
  });

  it("names what must exist in the game, and maps steps to journal tasks", () => {
    const plan = checkPlan(PLAN);
    expect(planRefs(plan)).toEqual({ planets: ["tatooine"], creatures: ["smuggler", "thug"], items: ["item_stimpack_a_02_01"], buffs: [], relics: ["relic_comm_trandoshan_male"], templates: [] });
    const quest = plan.quests[0]!;
    // message 1; scene: its journey 2 and itself 3; find 4; hunt 5; go 6
    expect(quest.steps.map((_, i) => taskOfStep(quest, i))).toEqual([1, 3, 4, 5, 6]);
    expect(stepOfTask(quest, 1)).toMatchObject({ index: 0, journey: false });
    expect(stepOfTask(quest, 2)).toMatchObject({ index: 1, journey: true });
    expect(stepOfTask(quest, 3)).toMatchObject({ index: 1, journey: false });
    expect(stepOfTask(quest, 6)).toMatchObject({ index: 4, journey: false });
    expect(stepOfTask(quest, 7)).toBeUndefined();
  });

  it("is a kind of content: refused when it is not complete, and a place must be on the map", () => {
    const base = { kind: "story", title: "What Pell Owes", summary: "A debt, a talk that turns, a letter.", text: "Dravis wants his money back from Pell…" };
    expect(JSON.parse(checkContent({ ...base, data: PLAN }, "what-pell-owes-0000").data).quests[0].steps).toHaveLength(5);
    expect(() => checkContent({ ...base, data: {} }, "what-pell-owes-0000")).toThrow(/the story is not complete\. quests: a list of 1 to 5 quests/);
    expect(() => checkContent(base, "what-pell-owes-0000")).toThrow(/the story is not complete/);
    const place = { kind: "place", title: "The hideout", summary: "S", text: "X" };
    expect(() => checkContent({ ...place, data: { planet: "corellia", x: 12345, z: 67890 } }, "the-hideout-0000")).toThrow(/a place needs data: planet .* x and z from -8000 to 8000/);
    expect(() => checkContent(place, "the-hideout-0000")).toThrow(/a place needs data/);
    expect(checkContent({ ...place, data: { planet: "corellia", x: -178, z: -4504 } }, "the-hideout-0000").kind).toBe("place");
  });
});

describe("a choice in a playable story", () => {
  const go = (title: string) => ({ kind: "go", title, text: "Go.", planet: "tatooine", x: 10, z: 20, place: "There" });
  const choice = {
    kind: "choice",
    title: "Dravis's offer",
    text: "Decide.",
    question: "Do you take the job?",
    options: [
      { label: "Take the job", title: "The run", text: "Bring the crate.", steps: [go("To Bestine"), { kind: "hunt", title: "Clear the gate", text: "x", planet: "naboo", x: 1, z: 2, place: "Gate", creature: "thug", count: 3 }], rewards: [{ kind: "static_item", name: "item_crate_key" }] },
      { label: "Walk away", ends: true },
    ],
  };
  const PLAN = { quests: [{ title: "The Offer", text: "Dravis has work.", steps: [{ kind: "message", title: "Dravis calls", text: "Hear him.", message: "A crate." }, choice] }, { title: "The payment", text: "He pays.", steps: [go("Back")] }] };

  it("is checked: the last step of its quest, 2 to 8 answers, a branch of steps without another choice", () => {
    const plan = checkPlan(PLAN);
    const step = choiceOf(plan.quests[0]!);
    expect(step?.options.map((o) => [o.label, o.steps.length, o.ends, o.rewards.length])).toEqual([["Take the job", 2, false, 1], ["Walk away", 0, true, 0]]);
    expect(choiceOf(plan.quests[1]!)).toBeUndefined();
    const problems = (steps: unknown[]): string[] => {
      try {
        checkPlan({ quests: [{ title: "Q", text: "x", steps }] });
        return [];
      } catch (e) {
        return e instanceof PlanProblem ? e.problems : [String(e)];
      }
    };
    expect(problems([choice, go("After")])[0]).toMatch(/^quest 1 step 1: a choice is the last step of its quest\. The game fixes a quest's tasks when it is written/);
    expect(problems([{ ...choice, options: [choice.options[0]] }])).toEqual(["quest 1 step 1 options: a list of 2 to 8 answers, each {label, steps}"]);
    expect(problems([{ ...choice, options: new Array(9).fill({ label: "x" }) }])[0]).toMatch(/options: a list of 2 to 8 answers/);
    expect(problems([{ ...choice, question: "" }])).toEqual(["quest 1 step 1 question (what the window asks): 1 to 500 characters"]);
    expect(problems([{ ...choice, options: [{ label: "A", steps: [choice] }, { label: "B" }] }])).toEqual(["quest 1 step 1 option 1 step 1: a branch cannot hold another choice. End the branch here; a later quest of the plan can ask again"]);
    expect(problems([{ ...choice, options: [{ label: "Yes|No" }, { label: "yes|no" }] }])).toEqual([
      "quest 1 step 1 option 1 label: it cannot hold the character | (the game separates the answers with it)",
      "quest 1 step 1 option 2 label: it cannot hold the character | (the game separates the answers with it)",
      'quest 1 step 1 option 2 label: "yes|no" is there twice',
    ]);
    expect(problems([{ ...choice, options: [{ label: "A", rewards: [{ kind: "credits", count: 5 }] }, { label: "B", ends: "yes" }] }])).toEqual([
      "quest 1 step 1 option 1: rewards are paid when the branch's steps are done, and it has none. Put the reward on the quest, or give the branch a step",
      "quest 1 step 1 option 2 ends: true or false",
    ]);
    // a problem inside a branch says where it is
    expect(problems([{ ...choice, options: [{ label: "A", steps: [{ kind: "go", title: "", text: "x", planet: "tatooine", x: 1, z: 2, place: "P" }] }, { label: "B" }] }])).toEqual(["quest 1 step 1 option 1 step 1 title: one line of 1 to 60 characters"]);
  });

  it("a branch is a quest of its own, and everything a branch names is looked up like the rest", () => {
    const plan = checkPlan(PLAN);
    expect(branchQuest(plan.quests[0]!, 0)).toMatchObject({ title: "The run", text: "Bring the crate.", rewards: [{ kind: "static_item", name: "item_crate_key" }] });
    // without a title and a text of its own: the label, and a line that says what was chosen
    expect(branchQuest(plan.quests[0]!, 1)).toEqual({ title: "Walk away", text: 'The Offer: you chose "Walk away".', steps: [], rewards: [] });
    expect(branchQuest(plan.quests[0]!, 2)).toBeUndefined();
    expect(branchQuest(plan.quests[1]!, 0)).toBeUndefined();
    // the journal can hold: each quest, and each branch that has steps
    expect(everyQuest(plan).map((q) => q.title)).toEqual(["The Offer", "The run", "The payment"]);
    expect(planRefs(plan)).toEqual({ planets: ["tatooine", "naboo"], creatures: ["thug"], items: ["item_crate_key"], buffs: [], relics: [], templates: [] });
    // a choice is one journal task, and the last
    expect(stepOfTask(plan.quests[0]!, 2)).toMatchObject({ index: 1, journey: false });
    expect(stepOfTask(plan.quests[0]!, 3)).toBeUndefined();
  });

  it("reads as an outline: the question, each answer, what it leads to and where the story goes after", () => {
    const text = planOutline(checkPlan(PLAN));
    expect(text).toContain('2. [choice] Dravis\'s offer: A choice, asked in a window: "Do you take the job?"');
    expect(text).toContain('a) "Take the job": a quest of its own in the journal, "The run"; then the story goes on with the next quest');
    expect(text).toContain("1. [go] To Bestine: Travel at There (tatooine 10, 20).");
    expect(text).toContain("Pays: item_crate_key");
    expect(text).toContain('b) "Walk away": the story ends at once');
  });
});

describe("a reward with a choice in a playable story (#402)", () => {
  const go = { kind: "go", title: "To the starport", text: "Go.", planet: "tatooine", x: 3600, z: -4780, place: "The starport" };
  const choose = [
    { label: "A medical stimpack", kind: "static_item", name: "item_stimpack_a_02_01" },
    { label: "Three hundred credits", kind: "credits", count: 300 },
    { label: "Combat experience", kind: "xp", name: "quest_combat", count: 2000 },
  ];
  const problems = (data: unknown): string[] => {
    try {
      checkPlan(data);
      return [];
    } catch (e) {
      return e instanceof PlanProblem ? e.problems : [String(e)];
    }
  };

  it("a quest, and a branch with steps, may offer 2 to 8 labelled rewards, each checked as a reward is", () => {
    const plan = checkPlan({ quests: [{ title: "The Crate", text: "x", steps: [go], rewards: [{ kind: "credits", count: 100 }], choose }] });
    expect(plan.quests[0]!.choose).toEqual([
      { label: "A medical stimpack", kind: "static_item", name: "item_stimpack_a_02_01" },
      { label: "Three hundred credits", kind: "credits", count: 300 },
      { label: "Combat experience", kind: "xp", name: "quest_combat", count: 2000 },
    ]);
    // what the game must have, and what the budgets read
    expect(planRefs(plan).items).toEqual(["item_stimpack_a_02_01"]);
    expect(pickOptions(plan.quests[0]!.choose)).toEqual([
      { label: "A medical stimpack", gifts: [{ kind: "static_item", name: "item_stimpack_a_02_01", amount: 1 }] },
      { label: "Three hundred credits", gifts: [{ kind: "credits", amount: 300 }] },
      { label: "Combat experience", gifts: [{ kind: "xp", name: "quest_combat", amount: 2000 }] },
    ]);
    expect(checkPlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
    expect(planOutline(plan)).toContain('  Pays: 100 credits\n  And one reward the player picks in a list window when it is done: a) "A medical stimpack" (item_stimpack_a_02_01); b) "Three hundred credits" (300 credits); c) "Combat experience" (2000 quest_combat xp)');
    // a branch's: carried into the quest the branch is written as
    const branched = checkPlan({ quests: [{ title: "The Offer", text: "x", steps: [{ kind: "choice", title: "C", text: "x", question: "Which?", options: [{ label: "Go", steps: [go], choose }, { label: "Stay" }] }] }] });
    expect(branchQuest(branched.quests[0]!, 0)?.choose).toHaveLength(3);
    expect(everyQuest(branched).map((q) => q.choose?.length ?? 0)).toEqual([0, 3]);

    expect(problems({ quests: [{ title: "Q", text: "x", steps: [go], choose: [choose[0]] }] })).toEqual(["quest 1 choose: a list of 2 to 8 rewards the player picks one of, each {label, kind, name, count}"]);
    expect(problems({ quests: [{ title: "Q", text: "x", steps: [go], choose: [{ ...choose[0], label: "A|B" }, { ...choose[1], label: "a medical stimpack" }, { label: "", kind: "gold" }] }] })).toEqual([
      "quest 1 choose 1 label: it cannot hold the character | (the game separates the answers with it)",
      "quest 1 choose 3 label (the line the player picks in the window): one line of 1 to 80 characters",
      "quest 1 choose 3 kind must be one of static_item, credits, xp, buff, loot",
    ]);
    expect(problems({ quests: [{ title: "Q", text: "x", steps: [go], choose: [choose[0], { ...choose[1], label: "A MEDICAL STIMPACK" }] }] })).toEqual(['quest 1 choose 2 label: "A MEDICAL STIMPACK" is there twice']);
    // a branch with no steps pays nothing, and so offers no choice either
    expect(problems({ quests: [{ title: "Q", text: "x", steps: [{ kind: "choice", title: "C", text: "x", question: "Which?", options: [{ label: "Go", choose }, { label: "Stay" }] }] }] })).toEqual([
      "quest 1 step 1 option 1: rewards are paid when the branch's steps are done, and it has none. Put the reward on the quest, or give the branch a step",
    ]);
  });

  it("each option is held to the reward table with the quest's rewards, and named by its label", () => {
    const pays = (level: number | undefined, credits: number) => checkPlan({ ...(level ? { level } : {}), quests: [{ title: "The Crate", text: "x", steps: [go], rewards: [{ kind: "credits", count: 900 }], choose: [choose[0], { label: "A fortune", kind: "credits", count: credits }] }] });
    // level 5 pays at most 1,335 credits: 900 and 300 fit, 900 and 600 do not
    expect(planRewardProblems(pays(5, 300))).toEqual([]);
    expect(planRewardProblems(pays(5, 600))).toEqual(['quest 1 ("The Crate") with the reward "A fortune" pays 1,500 credits to a character (level 5): the game\'s own quests pay at most 1,335 there: lower the reward, or the story\'s level if it is written for higher']);
    expect(unlevelledRewardProblems(pays(undefined, 100))).toEqual([expect.stringMatching(/^quest 1 \("The Crate"\) with the reward "A fortune" pays 1,000 credits to a character \(level 1\): the game's own quests pay at most 960 there\. The story names no level/)]);
  });
});

describe("a loot reward in a playable story (#392)", () => {
  const go = { kind: "go", title: "To the bones", text: "Find them.", planet: "tatooine", x: 1, z: 2, place: "The bones" };
  const problems = (data: unknown): string[] => {
    try {
      checkPlan(data);
      return [];
    } catch (e) {
      return e instanceof PlanProblem ? e.problems : [String(e)];
    }
  };
  it("takes rolls of a table, a count and a level, in rewards and in choose, and the loot tables it names", () => {
    const plan = checkPlan({ quests: [{ title: "Q", text: "x", steps: [go], rewards: [{ kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 40 }], choose: [{ label: "A share", kind: "loot", name: "creature/ris_armor_components:woolamander" }, { label: "Credits", kind: "credits", count: 5 }] }] });
    expect(plan.quests[0]?.rewards).toEqual([{ kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 40 }]);
    expect(plan.quests[0]?.choose?.[0]).toEqual({ label: "A share", kind: "loot", name: "creature/ris_armor_components:woolamander", count: 1 });
    expect(planLootNames(plan)).toEqual(["creature/krayt_dragon_high", "creature/ris_armor_components:woolamander"]);
    expect(pickOptions(plan.quests[0]?.choose, new Map([["creature/ris_armor_components:woolamander", 8_700]]))?.[0]?.gifts).toEqual([{ kind: "loot", name: "creature/ris_armor_components:woolamander", amount: 1, value: 8_700 }]);
    expect(planOutline(plan)).toContain("Pays: 2 rolls of the loot table creature/krayt_dragon_high at level 40");
  });
  it("refuses a name that is not a table, too many rolls, a level out of range, and a level on another kind", () => {
    const q = (rewards: unknown[]) => ({ quests: [{ title: "Q", text: "x", steps: [go], rewards }] });
    expect(problems(q([{ kind: "loot", name: "item_stimpack" }]))).toEqual([expect.stringContaining("quest 1 reward 1 name")]);
    expect(problems(q([{ kind: "loot", name: "creature/krayt_dragon_high", count: 51 }]))).toEqual([expect.stringContaining("quest 1 reward 1 count (the rolls)")]);
    expect(problems(q([{ kind: "loot", name: "creature/krayt_dragon_high", level: 91 }]))).toEqual([expect.stringContaining("quest 1 reward 1 level")]);
    expect(problems(q([{ kind: "static_item", name: "item_stimpack", level: 5 }]))).toEqual(["quest 1 reward 1 level: only a loot reward has a level (the level its table is rolled at)"]);
  });
});
