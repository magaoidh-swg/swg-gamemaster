// The rules of giving: the reward table by level, a gift's worth, the three budgets, the totals.
import { describe, expect, it } from "vitest";
import {
  aboveTable,
  arcBudgetLine,
  arcCost,
  arcLootNames,
  BUDGET_DEFAULTS,
  CREDITS_CAP_DEFAULT,
  creditValue,
  dayStart,
  fmt,
  givenTotals,
  insideFloor,
  left,
  LEVEL_MAX,
  UnpricedLoot,
  rewardItems,
  lootNames,
  lootRewardText,
  mostValuable,
  overBudget,
  payoutAt,
  rewardGifts,
  rewardTable,
  TABLE_FLOOR,
  totalValue,
} from "./budget.ts";

describe("a phase's payout for one character (#268)", () => {
  it("cuts credits and experience to the table for the level, in the order written; objects are paid as written", () => {
    const rewards = [{ kind: "credits", count: 1_000 }, { kind: "xp", name: "quest_combat", count: 5_000 }, { kind: "credits", count: 500 }, { kind: "static_item", name: "item_x", count: 2 }];
    expect(payoutAt(rewards, rewardTable(1))).toEqual({
      pay: [{ kind: "credits", count: 960 }, { kind: "xp", name: "quest_combat", count: 127 }, { kind: "static_item", name: "item_x", count: 2 }],
      cut: ["540 of 1,500 credits not paid: the reward table allows 960 at level 1", "4,873 of 5,000 experience not paid: the reward table allows 127 at level 1"],
    });
    expect(payoutAt(rewards, rewardTable(90))).toEqual({ pay: rewards, cut: [] });
    expect(payoutAt(rewards, rewardTable(undefined)).cut[0]).toContain("at a level that could not be read, so the table for level 1");
    expect(payoutAt([], rewardTable(5))).toEqual({ pay: [], cut: [] });
  });
});

describe("the reward table", () => {
  it("is the game's own numbers: three missions of the level in credits, a tier 3 quest in experience", () => {
    expect(rewardTable(1)).toEqual({ level: 1, known: true, credits: 960, xp: 127 });
    expect(rewardTable(10)).toMatchObject({ credits: 2130, xp: 2684 });
    expect(rewardTable(34)).toMatchObject({ credits: 10137, xp: 14850 });
    expect(rewardTable(90)).toMatchObject({ credits: 30579, xp: 142005 });
  });

  it("never pays less for a higher level in credits, and holds at the highest level", () => {
    for (let l = 2; l <= LEVEL_MAX; l++) expect(rewardTable(l).credits).toBeGreaterThan(rewardTable(l - 1).credits);
    expect(rewardTable(250)).toEqual({ ...rewardTable(90), level: 90 });
    expect(rewardTable(34.9).level).toBe(34);
  });

  it("takes a level that is not known as level 1: when in doubt, the smallest reward", () => {
    for (const unknown of [undefined, 0, -3, Number.NaN]) expect(rewardTable(unknown)).toEqual({ ...TABLE_FLOOR, known: false });
  });

  it("says inside or above, for credits and for experience, with the numbers", () => {
    const quest = rewardGifts([{ kind: "credits", count: 6000 }, { kind: "credits", count: 5000 }, { kind: "xp", name: "quest_combat", count: 14850 }, { kind: "static_item", name: "item_x", count: 3 }]);
    expect(aboveTable('the quest "Rich"', "kira", quest, rewardTable(34))).toEqual(['the quest "Rich" pays 11,000 credits to kira (level 34): the game\'s own quests pay at most 10,137 there']);
    expect(aboveTable("this grant", "kira", quest, rewardTable(60))).toEqual([]);
    expect(aboveTable("this grant", "kira", [{ kind: "xp", name: "quest_combat", amount: 5000 }], rewardTable(undefined))).toEqual([
      "this grant pays 5,000 experience to kira (whose level could not be read, so the table for level 1 applies): the game's own quests pay at most 127 there",
    ]);
    // items are not in the table: the budgets count them
    expect(aboveTable("this grant", "kira", [{ kind: "static_item", name: "item_x", amount: 50 }], rewardTable(1))).toEqual([]);
  });

  it("knows what needs no level at all", () => {
    expect(insideFloor([{ kind: "credits", amount: 960 }, { kind: "buff", name: "b", amount: 1 }])).toBe(true);
    expect(insideFloor([{ kind: "credits", amount: 961 }])).toBe(false);
    expect(insideFloor([{ kind: "xp", name: "x", amount: 128 }])).toBe(false);
  });
});

describe("what a gift is worth", () => {
  it("credits as they are, experience a tenth, an object 1,000, a skill 5,000, a buff 100", () => {
    expect(creditValue("credits", 12_345)).toBe(12_345);
    expect(creditValue("xp", 2001)).toBe(201);
    expect(creditValue("static_item", 3)).toBe(3000);
    expect(creditValue("template", 1)).toBe(1000);
    expect(creditValue("frog", 1)).toBe(1000);
    expect(creditValue("skill", 1)).toBe(5000);
    expect(creditValue("buff", 1)).toBe(100);
    expect(totalValue(rewardGifts([{ kind: "credits", count: 500 }, { kind: "static_item", name: "item_x" }, { kind: "buff", name: "b" }]))).toBe(1600);
    expect(totalValue(rewardGifts(undefined))).toBe(0);
  });
});

describe("the budgets", () => {
  const budgets = { characterDay: 10_000, agentDay: 25_000, arc: 40_000 };

  it("a gift that fits all three says nothing", () => {
    expect(overBudget({ budgets, value: 2000, player: "kira", characterToday: 8000, agent: { name: "gm (openclaw)", today: 23_000 }, arc: { id: "the-war", spent: 38_000 } })).toEqual([]);
  });

  it("each budget it would go over is named with the numbers", () => {
    expect(overBudget({ budgets, value: 4000, player: "kira", characterToday: 8000, agent: { name: "gm (openclaw)", today: 22_000 }, arc: { id: "the-war", spent: 38_000 } })).toEqual([
      "this would bring kira to 12,000 of 10,000 credits today (the budget for one character in a day)",
      "this would bring what gm (openclaw) gave today to 26,000 of 25,000 credits (the budget for one agent in a day)",
      "this would bring the arc the-war to 42,000 of 40,000 credits (the budget for one arc in all)",
    ]);
  });

  it("a person's own action has no agent's budget, and a gift outside an arc no arc's", () => {
    expect(overBudget({ budgets, value: 4000, player: "kira", characterToday: 0 })).toEqual([]);
    expect(overBudget({ budgets, value: 10_001, player: "kira", characterToday: 0 })).toHaveLength(1);
  });

  it("what is left is never below nothing", () => {
    expect(left(10_000, 2500)).toBe(7500);
    expect(left(10_000, 12_000)).toBe(0);
  });

  it("a day is a UTC day", () => {
    expect(dayStart(Date.parse("2026-12-16T23:59:59Z"))).toBe("2026-12-16T00:00:00.000Z");
    expect(dayStart(Date.parse("2026-12-17T00:00:00Z"))).toBe("2026-12-17T00:00:00.000Z");
  });

  it("an arc costs what one character who takes part in every phase is paid", () => {
    const phases = [{ rewards: [{ kind: "credits", count: 500 }, { kind: "static_item", name: "item_x" }] }, {}, { rewards: [{ kind: "xp", name: "quest_combat", count: 2000 }] }];
    expect(arcCost(phases)).toBe(1700);
    expect(arcBudgetLine(phases, 40_000)).toBe("Its phases pay 1,700 credits' worth to a character who takes part in all of them; the budget of an arc (40,000) covers 23 such character(s). A payout beyond it is not paid.");
    expect(arcBudgetLine([{}, {}], 40_000)).toBeUndefined();
  });

  it("the defaults fit the table: the cap is a level 90 mission, a character's day two of the best quests", () => {
    const top = rewardTable(90);
    expect(CREDITS_CAP_DEFAULT).toBeLessThanOrEqual(top.credits);
    expect(BUDGET_DEFAULTS.characterDay).toBeGreaterThanOrEqual(2 * (top.credits + creditValue("xp", top.xp)));
    expect(BUDGET_DEFAULTS.characterDay).toBeLessThan(BUDGET_DEFAULTS.agentDay);
    expect(BUDGET_DEFAULTS.agentDay).toBeLessThan(BUDGET_DEFAULTS.arc);
    expect(BUDGET_DEFAULTS.arc).toBeLessThan(1_000_000);
  });
});

describe("totals of what was given", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");
  const rows = [
    { ts: "2026-12-16T11:00:00.000Z", role: "gm", client: "openclaw", player: "kira", value: 4000 },
    { ts: "2026-12-16T09:00:00.000Z", role: "service", client: "", player: "tobin", value: 1500 },
    { ts: "2026-12-14T09:00:00.000Z", role: "gm", client: "openclaw", player: "tobin", value: 6000 },
    { ts: "2026-12-01T09:00:00.000Z", role: "gm", client: "openclaw", player: "vess", value: 99_000 },
  ];

  it("by day with every day of the span, by agent and by character, largest first", () => {
    const t = givenTotals(rows, now, 7);
    expect(t.total).toBe(11_500);
    expect(t.count).toBe(3);
    expect(t.byDay).toHaveLength(7);
    expect(t.byDay[0]).toEqual({ day: "2026-12-10", value: 0, count: 0 });
    expect(t.byDay.slice(-3)).toEqual([
      { day: "2026-12-14", value: 6000, count: 1 },
      { day: "2026-12-15", value: 0, count: 0 },
      { day: "2026-12-16", value: 5500, count: 2 },
    ]);
    expect(t.byAgent).toEqual([
      { role: "gm", client: "openclaw", value: 10_000, count: 2 },
      { role: "service", client: "", value: 1500, count: 1 },
    ]);
    expect(t.byCharacter.map((c) => `${c.player} ${c.value}`)).toEqual(["tobin 7500", "kira 4000"]);
  });

  it("today alone", () => {
    expect(givenTotals(rows, now, 1)).toMatchObject({ total: 5500, count: 2, byDay: [{ day: "2026-12-16", value: 5500, count: 2 }] });
  });

  it("numbers are written for a person", () => {
    expect(fmt(1_234_567.4)).toBe("1,234,567");
  });
});

describe("a reward with a choice (#402)", () => {
  it("is counted at its most valuable option until the player picks: the first of equals, none for none", () => {
    const item = { label: "A stimpack", gifts: [{ kind: "static_item", name: "item_stimpack_a_02_01", amount: 1 }] };
    const credits = { label: "300 credits", gifts: [{ kind: "credits", amount: 300 }] };
    const xp = { label: "2,000 xp", gifts: [{ kind: "xp", name: "quest_combat", amount: 2000 }] };
    expect(mostValuable([credits, item, xp])).toBe(item);
    expect(mostValuable([credits, { label: "Also 300", gifts: [{ kind: "credits", amount: 300 }] }])).toBe(credits);
    expect(mostValuable([])).toBeUndefined();
    expect(mostValuable(undefined)).toBeUndefined();
  });
});

describe("a loot reward (#392)", () => {
  const krayt = "creature/krayt_dragon_high";
  it("counts each roll at its table's most, as the driver read it, and refuses to price one that was not read", () => {
    const worth = new Map([[krayt, 8_700]]);
    expect(rewardGifts([{ kind: "loot", name: krayt, count: 3 }], worth)).toEqual([{ kind: "loot", name: krayt, amount: 3, value: 26_100 }]);
    expect(totalValue(rewardGifts([{ kind: "credits", count: 500 }, { kind: "loot", name: krayt }], worth))).toBe(9_200);
    // a path that did not ask the driver decides nothing on a guess: no price is made up (#392)
    expect(() => rewardGifts([{ kind: "loot", name: krayt, count: 2 }])).toThrow(UnpricedLoot);
    expect(() => rewardGifts([{ kind: "loot", name: krayt, count: 2 }])).toThrow(`what the loot table ${krayt} can make could not be read from the game now`);
    expect(() => arcCost([{ rewards: [{ kind: "loot", name: krayt }] }])).toThrow(UnpricedLoot);
    expect(arcBudgetLine([{ rewards: [{ kind: "loot", name: krayt }] }], 500_000)).toMatch(/^What its phases pay one character is not known: /);
    // the reward table judges credits and experience only: it needs no price
    expect(rewardItems([{ kind: "loot", name: krayt, count: 2 }])).toEqual([{ kind: "loot", name: krayt, amount: 2 }]);
    expect(arcCost([{ rewards: [{ kind: "loot", name: krayt, count: 2 }] }, { rewards: [{ kind: "static_item", name: "x" }] }], worth)).toBe(17_400 + 1_000);
    expect(arcLootNames([{ rewards: [{ kind: "loot", name: krayt }, { kind: "credits" }] }, { rewards: [{ kind: "loot", name: krayt }] }])).toEqual([krayt]);
    expect(lootNames([{ kind: "loot", name: "a/b" }, { kind: "static_item", name: "a/b" }])).toEqual(["a/b"]);
  });

  it("is said in words, and is never cut by the reward table (it pays no credits or experience)", () => {
    expect(lootRewardText({ name: krayt, count: 2, level: 40 })).toBe(`2 rolls of the loot table ${krayt} at level 40`);
    expect(lootRewardText({ name: krayt })).toBe(`1 roll of the loot table ${krayt} at the character's level`);
    const r = { kind: "loot", name: krayt, count: 2, level: 40 };
    expect(payoutAt([r], rewardTable(1))).toEqual({ pay: [r], cut: [] });
    expect(aboveTable("q", "kira", rewardGifts([r], new Map([[krayt, 8_700]])), rewardTable(1))).toEqual([]);
  });
});
