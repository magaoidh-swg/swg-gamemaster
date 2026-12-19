/**
 * Budgets: what the game master may give, counted over time.
 *
 * A cap for one call is not a budget: ten calls under the cap are ten times the cap. The service
 * keeps a record of everything it gives (the store's `gift` table) and holds every gift against
 * three budgets and one table:
 *
 *   - a character in a day, an agent in a day (the agent a token was made for; for a token of the
 *     server's configuration, the role and the client's name), an arc in all;
 *   - the reward table: the most credits and experience one quest should pay a character of a
 *     level, taken from what the game's own quests pay.
 *
 * This file is the rules alone: no store, no game. Who is asked when a rule says no is decided
 * where the gift is made (drivers/swg-source/gm.ts): an agent's call waits for a person, a
 * person's own call goes on and is recorded, the service's own payout from an arc is not paid.
 */
import { tokenWorth } from "./tokens.js";

/** The three budgets, each in credits' worth (see `creditValue`). */
export interface Budgets {
  /** One character, in one day (UTC). */
  characterDay: number;
  /** One arc, from its start to its end: its phases' payouts and the rewards of quests written for it. */
  arc: number;
  /** One agent (the holder of a token of its own; else a role and a client name), in one day (UTC). */
  agentDay: number;
}

/**
 * The defaults, set against the reward table below. The most the table allows one quest at level
 * 90 is worth about 45,000 (30,579 credits, and 142,005 experience counted as 14,201). A
 * character's day is two of those; an agent's day is three characters' days; an arc is five
 * characters' days in all. For scale: the best-paid quest the game ships pays 169,946 credits,
 * and two of its quests in three pay none.
 */
export const BUDGET_DEFAULTS: Budgets = { characterDay: 100_000, agentDay: 300_000, arc: 500_000 };

/**
 * The most credits one call gives before a person is asked: what one mission from a terminal pays
 * a character of level 90 (10,193). The table still says less for a character of a lower level.
 * It was one million, about a hundred such missions.
 */
export const CREDITS_CAP_DEFAULT = 10_000;
/** The most objects one call gives before a person is asked. A quest table of the game holds up to three reward items. */
export const BULK_COUNT_DEFAULT = 5;

/** The highest level a character reaches. */
export const LEVEL_MAX = 90;

/**
 * Credits by level, 1 to 90: the most one destroy mission from a terminal pays a character of
 * that level (sku.0 sys.server datatables/missions/destroy/destroy_rewards.tab, intMaxReward).
 * One quest should pay at most `MISSIONS_PER_QUEST` of these.
 *
 * Why the missions and not the quests: a quest's credits follow no rule in the game. Each quest
 * table names its own QUEST_REWARD_BANK_CREDITS, about one in three pays any, and the middle of
 * what they pay goes up and down with level (half of the paying quests of levels 21 to 30 pay
 * under 9,878, of levels 61 to 70 under 2,000). The mission table rises steadily with level.
 * Three missions is inside what the game's paying quests give at most levels (levels 31 to 40:
 * half pay under 14,898; this table says 10,137 at level 34).
 */
const MISSION_CREDITS: readonly number[] = [
  320, 344, 372, 406, 445, 488, 536, 589, 647, 710, 777, 848, 924, 1005, 1089, 1178, 1271, 1368, 1469, 1574, 1683, 1795, 1911, 2030, 2152, 2278, 2406, 2538, 2672, 2809,
  2948, 3089, 3233, 3379, 3527, 3677, 3828, 3980, 4134, 4289, 4446, 4602, 4760, 4918, 5077, 5235, 5394, 5553, 5711, 5869, 6026, 6183, 6338, 6493, 6646, 6798, 6948, 7097, 7244, 7389,
  7532, 7672, 7810, 7946, 8079, 8209, 8336, 8460, 8580, 8698, 8812, 8922, 9029, 9132, 9231, 9326, 9417, 9504, 9586, 9664, 9738, 9808, 9872, 9932, 9988, 10038, 10084, 10125, 10161, 10193,
];
/** A quest of the game master's pays at most what this many missions of the character's level pay. */
export const MISSIONS_PER_QUEST = 3;

/**
 * Experience by level, 1 to 90: the game's own table of what a quest pays
 * (sku.0 sys.shared datatables/quest/quest_experience.tab), its column TIER_3_EXPERIENCE. Tier 3
 * is the tier most of the game's quests use (331 of the 788 that name a tier from 1 to 6). The
 * dip at level 20 is the game's.
 */
const XP_BY_LEVEL: readonly number[] = [
  127, 303, 534, 787, 1040, 1315, 1617, 1947, 2305, 2684, 3086, 3493, 3922, 4378, 4857, 5363, 5896, 6452, 7035, 5979, 6474, 6991, 7524, 8080, 8652, 9246, 9862, 10494, 11149, 11842,
  12551, 13288, 14058, 14850, 15681, 16533, 17424, 18337, 19283, 20257, 21263, 22314, 23403, 24530, 25702, 26906, 28155, 29442, 30767, 32137, 33561, 35024, 36531, 38093, 39721, 41382,
  43104, 44886, 46728, 48631, 50589, 52630, 54725, 56903, 59142, 61457, 63855, 66330, 68882, 71517, 74250, 77061, 79970, 82984, 86092, 89298, 92604, 96030, 99572, 103219, 106997,
  110902, 114917, 119075, 123376, 127809, 132385, 137115, 142005, 142005,
];

export interface RewardLimit {
  /** The level the limit is for. */
  level: number;
  /** False when the character's level could not be read: the limit is then the one for level 1. */
  known: boolean;
  /** The most credits one quest should pay. */
  credits: number;
  /** The most experience one quest should pay. */
  xp: number;
}

/**
 * The reward table: the most credits and experience one quest should pay a character of this
 * level. A level that is not known (the character is offline, the game did not answer) is taken
 * as level 1: when in doubt, the smallest reward.
 */
export function rewardTable(level: number | undefined): RewardLimit {
  const known = typeof level === "number" && Number.isFinite(level) && level >= 1;
  const l = known ? Math.min(LEVEL_MAX, Math.floor(level)) : 1;
  return { level: l, known, credits: MISSIONS_PER_QUEST * (MISSION_CREDITS[l - 1] ?? 0), xp: XP_BY_LEVEL[l - 1] ?? 0 };
}

/** What every level may be paid without asking for the level: the table's first line. */
export const TABLE_FLOOR: RewardLimit = rewardTable(1);

/** Something given: a kind, a name where the kind has one, and how much (credits, experience, or a number of objects). */
export interface GiftItem {
  kind: string;
  name?: string;
  amount: number;
  /** A bounded payout whose value was derived from the game data. */
  value?: number;
}

/** What one object is counted as. The service cannot see what an item sells for, so every object counts the same. */
export const ITEM_VALUE = 1_000;
/** Experience is counted at one credit for every ten points. */
export const XP_PER_CREDIT = 10;
/** A skill is counted as five objects: it is permanent. */
export const SKILL_VALUE = 5_000;
/** A buff wears off; it is counted so that many of them still show. */
export const BUFF_VALUE = 100;

/**
 * A gift in credits' worth, which is what the budgets count. Credits are their amount; experience
 * is a tenth of its amount, rounded up; an object (an item, a template, a badge, the builder
 * terminal) is 1,000 each, unless it is one of the game's tokens with a worth of its own
 * (`EVENT_TOKENS` in tokens.ts: 100 for a holiday coin); a skill is 5,000; a buff is 100.
 */
export function creditValue(kind: string, amount: number, name?: string): number {
  const n = Number.isFinite(amount) && amount > 0 ? amount : 1;
  const worth = tokenWorth(kind, name);
  if (worth !== undefined) return worth * Math.round(n);
  switch (kind) {
    case "credits":
      return Math.round(n);
    case "xp":
      return Math.ceil(n / XP_PER_CREDIT);
    case "skill":
      return SKILL_VALUE;
    case "buff":
      return BUFF_VALUE;
    default:
      return ITEM_VALUE * Math.round(n);
  }
}

/**
 * A reward of rolls of one of the game's reviewed loot tables (#392): `name` is the table (or table:column), `count` the
 * rolls, `level` the level they are rolled at (the character's level when it is paid, when left out). The game decides
 * what each roll makes, so the budgets count each roll at the most one roll of that table can be worth.
 */
export const LOOT_REWARD = "loot";
/** A reviewed loot table's name as a reward names it: `<folder>/<table>` or `<folder>/<table>:<column>`. */
export const LOOT_REWARD_NAME = /^[a-z0-9_]+\/[a-z0-9_]+(?::[a-z0-9_]+)?$/;
/** The most rolls one loot reward asks for: what one grant of the game's bridge rolls at most. */
export const LOOT_REWARD_COUNT_MAX = 50;
/**
 * What one roll of each loot table can be worth at most, in credits' worth, by table name: read by the driver from the
 * game's tables before anything is counted (drivers/swg-source/loot.ts, the same bound `grant kind=loot` holds).
 */
export type LootWorth = ReadonlyMap<string, number>;
/**
 * A loot reward whose table's worth was not read (#392): it has no price, and nothing is decided on a guess. Every
 * decision that counts it (a start, an approval, a reservation, a payout) refuses or waits with this sentence; a line
 * that only shows a total says the total is not known.
 */
export class UnpricedLoot extends Error {
  constructor(readonly tables: readonly string[]) {
    super(`what ${tables.length === 1 ? `the loot table ${tables[0]}` : `the loot tables ${tables.join(", ")}`} can make could not be read from the game now, so what ${tables.length === 1 ? "it is" : "they are"} worth is not known`);
    this.name = "UnpricedLoot";
  }
}

/** The fields a reward takes, wherever rewards are written (a chronicle's, a story quest's, an arc phase's). */
export const REWARD_FIELDS = ["kind", "name", "count", "level"] as const;

/**
 * A field a reward does not take, in one sentence with the reward's path (#392): undefined when it has none. `more`: the
 * fields the place adds (a reward with a choice has its label).
 */
export function rewardFieldProblem(r: Record<string, unknown>, what: string, more: readonly string[] = []): string | undefined {
  const known: readonly string[] = [...REWARD_FIELDS, ...more];
  const extra = Object.keys(r).filter((k) => !known.includes(k) && r[k] !== undefined && r[k] !== null);
  if (!extra.length) return undefined;
  return `${what} has ${extra.map((k) => `"${k}"`).join(", ")}, which a reward does not take (it takes ${known.join(", ")}): leave ${extra.length === 1 ? "it" : "them"} out`;
}

/** A loot reward in words: "3 rolls of the loot table creature/krayt_dragon_high at level 40". */
export const lootRewardText = (r: { name?: string; count?: number; level?: number }): string =>
  `${r.count ?? 1} roll${(r.count ?? 1) === 1 ? "" : "s"} of the loot table ${r.name ?? "?"}${r.level ? ` at level ${r.level}` : " at the character's level"}`;

/** The loot tables a list of rewards rolls, each once: what the driver reads the worth of. */
export const lootNames = (rewards: ReadonlyArray<{ kind: string; name?: string }> | undefined): string[] =>
  [...new Set((rewards ?? []).flatMap((r) => (r.kind === LOOT_REWARD && r.name ? [r.name] : [])))];

/**
 * A list of rewards as a quest, a story or a phase writes them ({kind, name, count}) as gifts. A loot reward is valued
 * at its table's worth per roll times its rolls (`worth`, from the driver). One whose table's worth is not in `worth`
 * throws `UnpricedLoot`: no decision is made on a price nobody read.
 */
export function rewardGifts(rewards: ReadonlyArray<{ kind: string; name?: string; count?: number }> | undefined, worth?: LootWorth): GiftItem[] {
  const unpriced = lootNames(rewards).filter((name) => worth?.get(name) === undefined);
  if (unpriced.length) throw new UnpricedLoot(unpriced);
  return rewardItems(rewards).map((gift) => (gift.kind === LOOT_REWARD ? { ...gift, value: (worth?.get(gift.name ?? "") as number) * gift.amount } : gift));
}

/**
 * The same as gifts with no worth read: for what only the reward table judges (credits and experience), never a budget.
 * A loot reward has no value here.
 */
export function rewardItems(rewards: ReadonlyArray<{ kind: string; name?: string; count?: number }> | undefined): GiftItem[] {
  return (rewards ?? []).map((r) => ({ kind: r.kind, ...(r.name ? { name: r.name } : {}), amount: r.count ?? 1 }));
}

export const totalValue = (gifts: readonly GiftItem[]): number => gifts.reduce((sum, g) => sum + (g.value ?? creditValue(g.kind, g.amount, g.name)), 0);

/** One answer of a reward with a choice (#402): the line the player picks, and what it pays. */
export interface GiftOption {
  label: string;
  gifts: GiftItem[];
}

/**
 * The option of a reward with a choice that is worth the most: what the budgets count until the player has picked,
 * since any of them may be the one paid. The first of equals; undefined for no options.
 */
export function mostValuable<T extends { gifts: readonly GiftItem[] }>(options: readonly T[] | undefined): T | undefined {
  let best: T | undefined;
  for (const o of options ?? []) if (!best || totalValue(o.gifts) > totalValue(best.gifts)) best = o;
  return best;
}

const sumOf = (gifts: readonly GiftItem[], kind: string) => gifts.filter((g) => g.kind === kind).reduce((sum, g) => sum + g.amount, 0);

/** A number as a person reads it: 12,000. */
export const fmt = (n: number): string => Math.round(n).toLocaleString("en-US");

/** Whether these gifts are inside the table for every level, so the level need not be asked for. */
export function insideFloor(gifts: readonly GiftItem[]): boolean {
  return sumOf(gifts, "credits") <= TABLE_FLOOR.credits && sumOf(gifts, "xp") <= TABLE_FLOOR.xp;
}

/**
 * Inside the table or above it: what one quest (or one grant) pays in credits and in experience,
 * against the table for the character's level. Returns one sentence for each that is above; none
 * when it is inside.
 */
export function aboveTable(what: string, player: string, gifts: readonly GiftItem[], limit: RewardLimit): string[] {
  const at = limit.known ? `level ${limit.level}` : "whose level could not be read, so the table for level 1 applies";
  const out: string[] = [];
  const credits = sumOf(gifts, "credits");
  const xp = sumOf(gifts, "xp");
  if (credits > limit.credits) out.push(`${what} pays ${fmt(credits)} credits to ${player} (${at}): the game's own quests pay at most ${fmt(limit.credits)} there`);
  if (xp > limit.xp) out.push(`${what} pays ${fmt(xp)} experience to ${player} (${at}): the game's own quests pay at most ${fmt(limit.xp)} there`);
  return out;
}

/** What is left of a budget; never below nothing. */
export const left = (budget: number, spent: number): number => Math.max(0, Math.round(budget - spent));

export interface BudgetQuestion {
  budgets: Budgets;
  /** What is about to be given, in credits' worth. */
  value: number;
  player: string;
  /** Given to this character today, promised rewards of open quests included. */
  characterToday: number;
  /** The agent that asks, by its name (or as "role" or "role (client)" for a token of the configuration), and what it gave today. Left out for a person's own action. */
  agent?: { name: string; today: number };
  /** The arc this is given for, and what the arc has given so far. */
  arc?: { id: string; spent: number };
}

/** The budgets this gift would go over, each as one sentence with the numbers. None: it fits. */
export interface BudgetReason {
  key: "character" | "agent" | "arc" | "table";
  text: string;
}

export function overBudgetReasons(q: BudgetQuestion): BudgetReason[] {
  const out: BudgetReason[] = [];
  if (q.characterToday + q.value > q.budgets.characterDay) {
    out.push({ key: "character", text: `this would bring ${q.player} to ${fmt(q.characterToday + q.value)} of ${fmt(q.budgets.characterDay)} credits today (the budget for one character in a day)` });
  }
  if (q.agent && q.agent.today + q.value > q.budgets.agentDay) {
    out.push({ key: "agent", text: `this would bring what ${q.agent.name} gave today to ${fmt(q.agent.today + q.value)} of ${fmt(q.budgets.agentDay)} credits (the budget for one agent in a day)` });
  }
  if (q.arc && q.arc.spent + q.value > q.budgets.arc) {
    out.push({ key: "arc", text: `this would bring the arc ${q.arc.id} to ${fmt(q.arc.spent + q.value)} of ${fmt(q.budgets.arc)} credits (the budget for one arc in all)` });
  }
  return out;
}

export function overBudget(q: BudgetQuestion): string[] {
  return overBudgetReasons(q).map((reason) => reason.text);
}

/** The start of the day `nowMs` is in (UTC), as the store's timestamps are written: budgets for a day count from here. */
export function dayStart(nowMs: number): string {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}

/** What one character who takes part in every phase of an arc is paid, in credits' worth. */
export function arcCost(phases: ReadonlyArray<{ rewards?: ReadonlyArray<{ kind: string; name?: string; count?: number }> }>, worth?: LootWorth): number {
  return phases.reduce((sum, ph) => sum + totalValue(rewardGifts(ph.rewards, worth)), 0);
}

/** The loot tables an arc's phases pay rolls of. */
export const arcLootNames = (phases: ReadonlyArray<{ rewards?: ReadonlyArray<{ kind: string; name?: string }> }>): string[] => [...new Set(phases.flatMap((ph) => lootNames(ph.rewards)))];

/** A reward as a quest, a story or a phase writes it. */
export interface RewardLine {
  kind: string;
  name?: string;
  count?: number;
  /** A loot reward's level (#392). */
  level?: number;
}

/**
 * One phase's payout for one character, held to the reward table for that character's level like any other gift
 * (issue #268): its credits and its experience are cut to what the table allows there, in the order they are
 * written; objects, skills and buffs are paid as written (the table says nothing of them; the budgets count them).
 * `cut` says, one sentence each, what was not paid and why; empty when nothing was cut.
 */
export function payoutAt<R extends RewardLine>(rewards: readonly R[], limit: RewardLimit): { pay: R[]; cut: string[] } {
  const room: Record<string, number> = { credits: limit.credits, xp: limit.xp };
  const asked: Record<string, number> = { credits: 0, xp: 0 };
  const pay: R[] = [];
  for (const r of rewards) {
    if (r.kind !== "credits" && r.kind !== "xp") {
      pay.push(r);
      continue;
    }
    const want = r.count ?? 1;
    asked[r.kind] = (asked[r.kind] ?? 0) + want;
    const give = Math.min(want, room[r.kind] ?? 0);
    room[r.kind] = (room[r.kind] ?? 0) - give;
    if (give > 0) pay.push({ ...r, count: give });
  }
  const at = limit.known ? `level ${limit.level}` : "a level that could not be read, so the table for level 1";
  const cut: string[] = [];
  for (const [kind, words] of [["credits", "credits"], ["xp", "experience"]] as const) {
    const most = kind === "credits" ? limit.credits : limit.xp;
    if ((asked[kind] ?? 0) > most) cut.push(`${fmt((asked[kind] ?? 0) - most)} of ${fmt(asked[kind] ?? 0)} ${words} not paid: the reward table allows ${fmt(most)} at ${at}`);
  }
  return { pay, cut };
}

/** How an arc's rewards stand against its budget, in one sentence; undefined when it pays nothing. */
export function arcBudgetLine(phases: Parameters<typeof arcCost>[0], budget: number, worth?: LootWorth): string | undefined {
  let cost: number;
  try {
    cost = arcCost(phases, worth);
  } catch (e) {
    if (!(e instanceof UnpricedLoot)) throw e;
    return `What its phases pay one character is not known: ${e.message}.`;
  }
  if (!cost) return undefined;
  // no budget holds it: the ruleset's reward caps and budgets are off (packages/core/ruleset.ts, `caps`)
  if (!Number.isFinite(budget)) return `Its phases pay ${fmt(cost)} credits' worth to a character who takes part in all of them. This server's ruleset holds no budget and no reward cap: every payout is paid as written, and recorded.`;
  return `Its phases pay ${fmt(cost)} credits' worth to a character who takes part in all of them; the budget of an arc (${fmt(budget)}) covers ${Math.floor(budget / cost)} such character(s). A payout beyond it is not paid.`;
}

/** A recorded gift, as far as the totals need it. */
export interface GivenRow {
  ts: string;
  role: string;
  client: string;
  /** The agent that gave it, when the call came with an agent's token: such gifts are counted by agent. */
  agent?: string;
  agentName?: string;
  player: string;
  value: number;
}

export interface GivenTotals {
  total: number;
  count: number;
  /** Oldest day first; every day of the span is there, also the ones with nothing. */
  byDay: Array<{ day: string; value: number; count: number }>;
  /** Largest first. */
  byAgent: Array<{ role: string; client: string; agent?: string; agentName?: string; value: number; count: number }>;
  byCharacter: Array<{ player: string; value: number; count: number }>;
}

/** Totals by day, by agent and by character of the gifts of the last `days` days, today included. */
export function givenTotals(rows: readonly GivenRow[], nowMs: number, days: number): GivenTotals {
  const byDay = new Map<string, { day: string; value: number; count: number }>();
  const first = Date.parse(dayStart(nowMs)) - (days - 1) * 86_400_000;
  for (let i = 0; i < days; i++) {
    const day = new Date(first + i * 86_400_000).toISOString().slice(0, 10);
    byDay.set(day, { day, value: 0, count: 0 });
  }
  const agents = new Map<string, GivenTotals["byAgent"][number]>();
  const characters = new Map<string, { player: string; value: number; count: number }>();
  let total = 0;
  let count = 0;
  for (const r of rows) {
    const day = byDay.get(r.ts.slice(0, 10));
    if (!day) continue;
    day.value += r.value;
    day.count += 1;
    total += r.value;
    count += 1;
    // An agent with a token of its own is one line whatever its client calls itself; the rest are a role and a client.
    const key = r.agent ? `agent\n${r.agent}` : `${r.role}\n${r.client}`;
    const a = agents.get(key) ?? { role: r.role, client: r.client, ...(r.agent ? { agent: r.agent, agentName: r.agentName ?? r.agent } : {}), value: 0, count: 0 };
    a.value += r.value;
    a.count += 1;
    agents.set(key, a);
    const c = characters.get(r.player) ?? { player: r.player, value: 0, count: 0 };
    c.value += r.value;
    c.count += 1;
    characters.set(r.player, c);
  }
  const largest = <T extends { value: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.value - a.value);
  return { total, count, byDay: [...byDay.values()], byAgent: largest(agents), byCharacter: largest(characters) };
}
