/**
 * What is given, held to the reward table and the budgets before it is sent, and recorded after
 * (budget.ts has the rules, the store keeps the record that the Given page reads). The same for
 * every driver: a new way of giving something calls `holdToBudget` before it sends anything to
 * the game, and `recordGift` once it was given.
 */
import { callerNow, isService, NeedsApproval, needsPerson } from "./approvals.js";
import { DEVELOPER_NAME, OPERATOR_ROLE } from "./roles.js";
import { capsHeld, rulesetNamed, type RulesetNow } from "./ruleset.js";
import { aboveTable, creditValue, dayStart, insideFloor, mostValuable, overBudgetReasons, type BudgetReason, rewardTable, totalValue, type Budgets, type GiftItem, type GiftOption } from "./budget.js";
import type { Gift, GiftFilter, GiftSource, Store, StoryStartKey, StoryStartLimits } from "./store.js";

export const UNSETTLED_GRANT_PREFIX = "grant:unsettled:";
/** The rows of what characters are owed (drivers/swg-source/earned.ts `EARNED_ROW`, #392). */
export const EARNED_ROW_PREFIX = "earned:";

export interface LootOutcome {
  unitValue: number;
  maxUnits: number;
  stacks: boolean;
}

export interface UnsettledGrant {
  id: string;
  t: string;
  detail: string;
  item: GiftItem;
  promise?: number;
  loot?: { level: number; outcomes: Readonly<Record<string, LootOutcome>> };
  /** Written just before the request goes to the game: a claim without it was never sent, and is released (#392). */
  sent?: true;
}

/** The web gift lists show which promises are awaiting a grant result and give the request id. */
export async function giftsWithRequests(store: Store, gifts: Gift[]): Promise<Array<Gift & { unsettledRequest?: string }>> {
  if (!gifts.some((gift) => gift.state === "promised")) return gifts;
  const claims = (await store.kvPrefix(UNSETTLED_GRANT_PREFIX)).map(({ v }) => JSON.parse(v) as UnsettledGrant);
  // an owed reward's try whose result is not known is on its own ledger row (drivers/swg-source/earned.ts, #392)
  const owed = (await store.kvPrefix(EARNED_ROW_PREFIX)).flatMap(({ v }) => {
    try {
      const e = JSON.parse(v) as { state?: string; attempt?: { id?: string; sent?: string }; from?: { promise?: number } };
      return e.state === "paying" && e.attempt?.sent && e.attempt.id && e.from?.promise !== undefined ? [{ promise: e.from.promise, id: e.attempt.id }] : [];
    } catch {
      return [];
    }
  });
  const byPromise = new Map([...claims, ...owed].map(({ promise, id }) => [promise, id]));
  const byRef = new Map(claims.map(({ id }) => [`grant:${id}`, id]));
  return gifts.map((gift) => {
    const request = gift.state === "promised" ? byPromise.get(gift.n) ?? byRef.get(gift.ref ?? "") : undefined;
    return request ? { ...gift, unsettledRequest: request } : gift;
  });
}

/** Who gave: the role, the client, the agent, and the person who stood behind it. */
export interface Giver {
  role: string;
  client: string;
  /** The agent whose token the call came with (its id). */
  agent?: string;
  person?: string;
  approval?: number;
}

/** Where a gift comes from when it is not the tool call itself: a quest's reward, a phase's payout. */
export interface GiftFrom {
  source: GiftSource;
  story?: string;
  arc?: string;
  phase?: number;
  ref?: string;
  text?: string;
  /** The promise this grant keeps: that row becomes the record of it. */
  promise?: number;
  giver?: Giver;
}

/**
 * What one quest (or one grant) pays: its gifts, and, for a reward with a choice (#402), the options of which the
 * player is paid one. The table holds each option with the gifts; the budgets count the gifts and the most valuable
 * option.
 */
export interface QuestGifts {
  what: string;
  gifts: GiftItem[];
  options?: GiftOption[];
  /** The game controls this payout. Use its upper bound for budgets and hold the authored rewards to the level table. */
  budgetOnly?: boolean;
}

/** What a quest may pay at most: its gifts and the option worth the most. */
export const worstCase = (q: QuestGifts): GiftItem[] => [...q.gifts, ...(mostValuable(q.options)?.gifts ?? [])];

export interface GiftKeeperDeps {
  store: () => Promise<Store>;
  budgets: Budgets;
  iso: () => string;
  /** The character's level as the game has it now; undefined when it cannot be read (offline, the game is down). */
  levelOf: (player: string, signal?: AbortSignal) => Promise<number | undefined>;
  /** The ruleset as it stands now (packages/core/ruleset-now.ts). Unset: a person's grant is free, as before rulesets. */
  rules?: () => Promise<RulesetNow>;
  /** The test characters as they stand now: a grant by hand to one is never held. */
  testCharacters?: () => Promise<readonly string[]> | readonly string[];
}


export interface GiftKeeper {
  /** Who is behind the running call; the service itself when nobody is. */
  giver(): Giver;
  /**
   * Hold what is about to be given against the reward table and the budgets, before anything is
   * sent to the game. `quests` is each quest's rewards on their own (a plain grant is one): the
   * table is for one quest, the budgets are for all of it together. What is over goes to
   * `needsPerson`: an agent's call waits for a person under every policy but the developer's and
   * QA's `none`, a person's own call goes on with the reasons kept. The service's own work was
   * approved before it began and is not asked about here. A story or Chronicle passes `bound` so an
   * operator can approve an over-budget payout bound under a ruleset that holds direct grants.
   * A bound also returns the limits to recheck when writing a reservation. The arc's limit
   * applies to every capped start. Daily budget exceptions follow the reasons that passed.
   */
  holdToBudget(player: string, quests: readonly QuestGifts[], arc: string | undefined, signal?: AbortSignal, exceptStart?: StoryStartKey, bound?: boolean): Promise<StoryStartLimits>;
  /**
   * Why these quests would be over the reward table or a budget (the arc's, when one is named) for the character, as a
   * person's or the service's own start of them is held, with no agent's day; empty when they are inside, or when the
   * ruleset's caps and budgets are off. Nothing waits and nothing is parked: a rule that may not ask a person (a story a
   * character offers, #500) asks this and does nothing when it is over.
   */
  overFor(player: string, quests: readonly QuestGifts[], arc: string | undefined, signal?: AbortSignal, exceptStart?: StoryStartKey): Promise<string[]>;
  /** Write a gift, or a quest's promised reward, into the record. Never fails the call that gave it. */
  recordGift(player: string, item: GiftItem, state: Gift["state"], from: GiftFrom | undefined): Promise<number | undefined>;
}

export function createGiftKeeper(d: GiftKeeperDeps): GiftKeeper {
  function giver(): Giver {
    const c = callerNow();
    return c ? { role: c.role, client: c.client, ...(c.agent ? { agent: c.agent.id } : {}), ...(c.person !== undefined ? { person: c.person } : {}), ...(c.approval !== undefined ? { approval: c.approval } : {}) } : { role: "service", client: "" };
  }

  // A call approved for an agent still counts as that agent's. An operator's own call does not.
  function budgetCaller() {
    const caller = callerNow();
    return caller && (caller.person === undefined || caller.approval !== undefined) ? caller : undefined;
  }

  function limits(reasons: readonly BudgetReason[], withAgent: boolean): StoryStartLimits {
    const daily = (key: "character" | "agent", limit: number) =>
      reasons.some((reason) => reason.key === key) ? Number.POSITIVE_INFINITY : limit;
    return {
      characterDay: daily("character", d.budgets.characterDay),
      ...(withAgent && budgetCaller() ? { agentDay: daily("agent", d.budgets.agentDay) } : {}),
      arc: d.budgets.arc,
    };
  }

  /**
   * Why this gift is over the reward table or a budget; none when it is inside them. `withAgent`: an agent's
   * call is held to the agent's day too; a grant by hand is not an agent's.
   */
  async function reasonsFor(player: string, quests: readonly QuestGifts[], arc: string | undefined, withAgent: boolean, signal?: AbortSignal, exceptStart?: StoryStartKey): Promise<BudgetReason[]> {
    const all = quests.flatMap(worstCase);
    const reasons: BudgetReason[] = [];
    // a reward with a choice: the quest pays its rewards and one option, so each option is held to the table with them
    const each = quests.filter((q) => !q.budgetOnly).flatMap((q) => (q.options?.length ? q.options.map((o) => ({ what: `${q.what} with the reward "${o.label}"`, gifts: [...q.gifts, ...o.gifts] })) : [q]));
    if (!each.every((q) => insideFloor(q.gifts))) {
      const limit = rewardTable(await d.levelOf(player, signal));
      for (const q of each) reasons.push(...aboveTable(q.what, player, q.gifts, limit).map((text): BudgetReason => ({ key: "table", text })));
    }
    const store = await d.store();
    const now = d.iso();
    const since = dayStart(Date.parse(now));
    const today = (f: Pick<GiftFilter, "player" | "agent" | "role" | "client">) => store.budgetGiftSum({ ...f, since }, exceptStart, now);
    // A call that names no agent counts as the role's and the client's.
    const asks = withAgent ? budgetCaller() : undefined;
    const agent = !asks
      ? undefined
      : asks.agent
        ? { name: asks.agent.name, today: await today({ agent: asks.agent.id }) }
        : { name: asks.client ? `${asks.role} (${asks.client})` : asks.role, today: await today({ role: asks.role, client: asks.client, agent: null }) };
    reasons.push(
      ...overBudgetReasons({
        budgets: d.budgets,
        value: totalValue(all),
        player,
        characterToday: await today({ player }),
        ...(agent ? { agent } : {}),
        ...(arc ? { arc: { id: arc, spent: await store.budgetGiftSum({ arc }, exceptStart, now) } } : {}),
      }),
    );
    return reasons;
  }

  function hold(over: BudgetReason[]): void {
    const reasons = over.map((r) => r.text);
    if (reasons.length) needsPerson(reasons.join("; "), over.map((r) => r.key));
  }

  return {
    giver,

    async holdToBudget(player, quests, arc, signal, exceptStart, bound = false) {
      const all = quests.flatMap(worstCase);
      if (!all.length || isService()) return bound && capsHeld(await d.rules?.()) ? limits([], false) : {};
      const c = callerNow();
      // The ruleset's switch "Reward caps and budgets" (#426): off, nothing is over anything. A grant by hand that the
      // ruleset holds still waits for its approval below; what is given is recorded as always (recordGift).
      const rules = await d.rules?.();
      const capped = capsHeld(rules);
      // A grant by hand: the operator's own (or its run once a person approved it), or a program's with the Developer key.
      // Under a ruleset that holds it (#323), one to a character who is not on the test list waits like an agent's, and
      // is held to the reward table and the budgets when it is approved: over them it is refused, not approvable.
      if (c && rules && (c.role === OPERATOR_ROLE || c.role === DEVELOPER_NAME)) {
        const test = ((await d.testCharacters?.()) ?? []).map((n) => n.toLowerCase());
        if (rules.switches.byHand === "held" && !test.includes(player.trim().toLowerCase())) {
          const over = capped ? await reasonsFor(player, quests, arc, false, signal, exceptStart) : [];
          if (over.length && bound) {
            if (c.approval === undefined) throw new NeedsApproval(`the story or quest payout bound is over budget: ${over.map((r) => r.text).join("; ")}`);
            hold(over);
          } else if (over.length) throw new Error(`${rulesetNamed(rules)} holds a grant by hand like an agent's, and this one is over: ${over.map((r) => r.text).join("; ")}. It is refused, not kept for approval: a refund above the table is made with the game's own commands, and shows in the audit report`);
          if (c.approval === undefined) throw new NeedsApproval(`under ${rulesetNamed(rules)} a grant by hand to ${player}, who is not on the test list, waits like an agent's, and is held to the reward table for their level`);
          return capped && bound ? limits(over, false) : {};
        }
      }
      const reasons = capped ? await reasonsFor(player, quests, arc, true, signal, exceptStart) : [];
      hold(reasons);
      return capped && bound ? limits(reasons, true) : {};
    },

    async overFor(player, quests, arc, signal, exceptStart) {
      if (!quests.flatMap(worstCase).length || !capsHeld(d.rules ? await d.rules() : undefined)) return [];
      return (await reasonsFor(player, quests, arc, false, signal, exceptStart)).map((reason) => reason.text);
    },

    async recordGift(player, item, state, from) {
      try {
        const by = from?.giver ?? giver();
        return await (await d.store()).addGift({
          ts: d.iso(),
          role: by.role,
          client: by.client,
          ...(by.agent ? { agent: by.agent } : {}),
          ...(by.person !== undefined ? { person: by.person } : {}),
          ...(by.approval !== undefined ? { approval: by.approval } : {}),
          player,
          kind: item.kind,
          ...(item.name ? { name: item.name } : {}),
          amount: item.amount,
          value: item.value ?? creditValue(item.kind, item.amount, item.name),
          source: from?.source ?? "tool",
          ...(from?.story ? { story: from.story } : {}),
          ...(from?.arc ? { arc: from.arc } : {}),
          ...(from?.phase !== undefined ? { phase: from.phase } : {}),
          ...(from?.ref ? { ref: from.ref } : {}),
          state,
          text: from?.text ?? "",
        });
      } catch (e) {
        console.error(`[swg-gamemaster] a gift to ${player} was not recorded: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}
