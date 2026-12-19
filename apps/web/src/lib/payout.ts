// What a phase of an arc really pays a character, by level (issue #268), without React: the service cuts a phase's
// credits and experience to the reward table for each character's level (packages/core/budget.ts, payoutAt), and the
// arc form shows what a participant of each level receives. No imports, so it is tested as it is
// (packages/web/payout.test.ts, against the service's own rule).

/** One line of the reward table, as the data API gives it (/api/reward-table). */
export interface TableRow {
  level: number;
  credits: number;
  xp: number;
}

export interface Reward {
  kind: string;
  name?: string;
  count?: number;
}

/** The rewards a character of this table line is paid: credits and experience cut to the line, in the order written. */
export function payoutAt<R extends Reward>(rewards: readonly R[], row: TableRow): R[] {
  const room: Record<string, number> = { credits: row.credits, xp: row.xp };
  const out: R[] = [];
  for (const r of rewards) {
    if (r.kind !== "credits" && r.kind !== "xp") {
      out.push(r);
      continue;
    }
    const give = Math.min(r.count ?? 1, room[r.kind] ?? 0);
    room[r.kind] = (room[r.kind] ?? 0) - give;
    if (give > 0) out.push({ ...r, count: give });
  }
  return out;
}

const n = (x: number) => Math.round(x).toLocaleString("en-US");

/** A reward in a few words: "1,335 credits", "1,040 quest_combat experience", "item_stimpack_a_02_01". */
function words(r: Reward): string {
  if (r.kind === "credits") return `${n(r.count ?? 1)} credits`;
  if (r.kind === "xp") return `${n(r.count ?? 1)} ${r.name ?? ""} experience`.replace(/ {2}/, " ");
  return `${r.kind === "buff" ? "the buff " : ""}${r.name ?? "?"}${r.count && r.count > 1 ? ` x${r.count}` : ""}`;
}

/**
 * What the lowest and the highest level would be paid, one line each, for a phase that pays credits or experience;
 * none when it pays neither (objects are paid as written at every level). `cut`: the table took something off.
 */
export function payoutPreview(rewards: readonly Reward[], table: readonly TableRow[]): Array<{ level: number; text: string; cut: boolean }> {
  if (!rewards.some((r) => (r.kind === "credits" || r.kind === "xp") && (r.count ?? 0) > 0) || !table.length) return [];
  const sorted = [...table].sort((a, b) => a.level - b.level);
  const ends = [sorted[0], sorted[sorted.length - 1]].filter((row): row is TableRow => row !== undefined);
  return ends.map((row) => {
    const pay = payoutAt(rewards, row);
    const sum = (list: readonly Reward[], kind: string) => list.filter((r) => r.kind === kind).reduce((s, r) => s + (r.count ?? 1), 0);
    const cut = sum(pay, "credits") < sum(rewards, "credits") || sum(pay, "xp") < sum(rewards, "xp");
    return { level: row.level, text: pay.length ? pay.map(words).join(", ") : "nothing", cut };
  });
}

/** One line of the picture across levels: what a character of this level is paid of the credits and experience written. */
export interface LevelPay {
  level: number;
  credits: number;
  xp: number;
  /** The table took something off at this level. */
  cut: boolean;
  /** The lowest level from which everything written is paid: the cap stops cutting here. */
  full?: boolean;
  /** The line is for every level from `level` to this one: the reward caps are off, so each is paid the same. */
  to?: number;
}

/**
 * The whole picture of a phase's credits and experience across levels: the first level, every tenth, the last, and
 * the exact level from which nothing is cut any more (the table dips once, at level 20, so that is the level after the
 * last one that is cut). `asked` is what was written; `fullFrom` is undefined when even the last level is cut. None
 * when the phase pays neither credits nor experience.
 *
 * `held` false: the ruleset's reward caps are off (#426), the service cuts nothing (drivers/swg-source/gm.ts, the
 * payout), and the picture is one line for every level, paid as written.
 */
export function payoutLevels(rewards: readonly Reward[], table: readonly TableRow[], held = true): { asked: { credits: number; xp: number }; fullFrom?: number; rows: LevelPay[] } | undefined {
  const sum = (list: readonly Reward[], kind: string) => list.filter((r) => r.kind === kind).reduce((s, r) => s + (r.count ?? 1), 0);
  const asked = { credits: sum(rewards, "credits"), xp: sum(rewards, "xp") };
  if ((!asked.credits && !asked.xp) || !table.length) return undefined;
  const sorted = [...table].sort((a, b) => a.level - b.level);
  if (!held) {
    const from = sorted[0]?.level ?? 1;
    return { asked, fullFrom: from, rows: [{ level: from, to: sorted[sorted.length - 1]?.level ?? from, ...asked, cut: false }] };
  }
  const all = sorted.map((row): LevelPay => {
    const pay = payoutAt(rewards, row);
    const credits = sum(pay, "credits");
    const xp = sum(pay, "xp");
    return { level: row.level, credits, xp, cut: credits < asked.credits || xp < asked.xp };
  });
  const lastCut = all.map((r) => r.cut).lastIndexOf(true);
  const full = all[lastCut + 1];
  const first = all[0]?.level ?? 1;
  const last = all[all.length - 1]?.level ?? first;
  const rows = all.filter((r) => r.level === first || r.level === last || r.level % 10 === 0 || r.level === full?.level).map((r) => (r.level === full?.level && lastCut >= 0 ? { ...r, full: true } : r));
  return { asked, ...(full ? { fullFrom: full.level } : {}), rows };
}

/**
 * The line under a loot reward of a phase (#392): what is rolled, and what it counts as against the budgets, the most one
 * roll of its table can make (the catalog row's worth), or that it is not known until a table is read.
 */
export function lootRowWords(worth: number | undefined, count: number | undefined): string {
  const rolls = count ?? 1;
  const said = "Rolled by the game from its own loot table, at the character's level when no level is given.";
  if (worth === undefined) return `${said} Each roll counts against the budgets as the most its table can make, read from the game once a table is picked.`;
  return `${said} Each roll counts against the budgets as the most its table can make: ${n(worth)} credits' worth${rolls > 1 ? `, ${n(worth * rolls)} for ${n(rolls)} rolls` : ""}.`;
}

/**
 * What one character who takes part is counted as against the arc's budget, in credits' worth: the service's own sum
 * (packages/core/budget.ts, creditValue). `tokens`: the items the service counts at a worth of their own, by name.
 * Undefined while a loot reward's table has no worth read yet (#392): the total is not known, and no number is shown.
 */
export function creditsWorth(rewards: readonly Reward[], tokens: Readonly<Record<string, number>> = {}, loot: Readonly<Record<string, number>> = {}): number | undefined {
  let unknown = false;
  const sum = rewards.reduce((s, r) => {
    const count = r.count ?? 1;
    // a loot roll counts at the most its table can make (#392): its worth from the catalog; one not read yet makes the total unknown
    if (r.kind === "loot") {
      const worth = r.name ? loot[r.name] : undefined;
      if (worth === undefined) unknown = true;
      return s + (worth ?? 0) * Math.round(count);
    }
    const token = r.kind === "static_item" && r.name ? tokens[r.name] : undefined;
    if (token !== undefined) return s + token * Math.round(count);
    if (r.kind === "credits") return s + Math.round(count);
    if (r.kind === "xp") return s + Math.ceil(count / 10);
    if (r.kind === "buff") return s + 100;
    return s + 1000 * Math.round(count);
  }, 0);
  return unknown ? undefined : sum;
}

/** One line of a list of what is allowed (a tick) and what is refused (a cross). */
export type PayRule = [allowed: boolean, text: string];

/**
 * Whether a phase should pay anything, and what is cut: the arc form's list, said once for all the phases. `held`
 * false: the ruleset's reward caps and budgets are off (#426), so the two lines that cut are the two that do not.
 * `budget`: the arc's budget in credits' worth, when the server said it.
 */
export function rewardRules(held: boolean, budget: number | undefined): PayRule[] {
  const of = budget === undefined ? "the arc's budget" : `the arc's budget (${n(budget)} credits' worth)`;
  return [
    [true, "Leave rewards empty when in doubt: a phase with none pays nothing, and that is a complete arc."],
    [true, "The game already pays for what players do in a phase. Its missions, quests and kills pay as always, whatever is written here."],
    [true, "Write a reward only for taking part itself. An arc is not a quest of the game, so the game's own quest rewards do not cover it."],
    [true, "Items and buffs are paid as written, at every level. A loot roll gives what the game's own table rolls, at the level written or each character's own."],
    held ? [false, "Credits and experience above the reward table for a character's level are not paid."] : [true, "Credits and experience are paid as written, at every level."],
    held ? [false, `A payout that would take the arc over ${of} is not paid. Credits count as they are, 10 experience as 1, an item as 1,000, a buff as 100, a loot roll as the most its table can make.`] : [true, "No budget stops a payout."],
  ];
}

/**
 * What a running arc's budget means, under its bar on the arc's page. `cost`: what its phases pay one character who
 * takes part in all of them. `held` false: the budget stops no payout (#426), and the bar only counts.
 */
export function arcBudgetHint(cost: number | null | undefined, budget: number, held: boolean): string {
  if (cost === null) return "What its phases pay one character is not known now: a loot table's worth could not be read from the game. The budget still stops a payout that would go over.";
  const pays = cost ? `Its phases pay ${n(cost)} credits' worth to a character who takes part in all of them` : "Its phases pay nothing";
  if (!held) return `${pays}. The budget is not held: this server's rules turn the reward caps and budgets off, and what is paid is still recorded here.`;
  if (!cost) return `${pays}. The rewards of quests written for the arc count against this budget.`;
  return `${pays}, so the budget covers ${Math.floor(budget / cost)} such character(s). A payout that would go over is not paid, and the log below says so. The rewards of quests written for the arc count too.`;
}

/**
 * What one character who takes part in every phase costs, and what the arc's budget makes of it: none for an arc that
 * pays nothing. `over`: the service refuses to approve the arc as written (packages/web/api.ts, the state route), which
 * it does only while the caps are held.
 */
export function budgetLine(cost: number | undefined, budget: number | undefined, held: boolean): { text: string; over: boolean } | undefined {
  // a loot table not read yet (#392): the total is unknown, and the service will not approve the arc until it is read
  if (cost === undefined) return { text: "What a character who takes part in every phase is paid is not known until every loot table's worth is read from the game. The arc cannot be approved before then.", over: false };
  if (!cost) return undefined;
  const paid = `A character who takes part in every phase is paid ${n(cost)} credits' worth.`;
  if (!held || budget === undefined) return { text: paid, over: false };
  if (cost > budget) return { text: `${paid} That is more than the arc's budget (${n(budget)} credits' worth): the arc cannot be approved until its rewards are lowered or the budget is raised.`, over: true };
  const many = Math.floor(budget / cost);
  return { text: `${paid} The budget pays ${many === 1 ? "one such character" : `${n(many)} such characters`}, then nothing more.`, over: false };
}
