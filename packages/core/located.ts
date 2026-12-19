/**
 * Where in an entry's data a problem is (#590). A refusal of a story or an arc carries, beside its sentence, the path
 * to each part it concerns: the keys and the indexes from the entry's data down to it ("quests", 0, "steps", 2). The
 * web application opens every part on that path and marks its folded line; the sentence stays what a person and an
 * agent read. A problem about the entry as a whole has no path.
 *
 * The paths are made where the problems are: checkPlan, planRewardLocated, storyCastProblems, the driver's story and
 * arc checks, checkPhases and checkOutcomes, storyProblemsAt. `arcPhaseAt` reads the phase from the words of the arc
 * checks that still give only a sentence (where an arc applies).
 */
import type { Plan, PlanReward, PlanStep } from "./plan.js";

/** The keys and indexes from an entry's data down to one part: ["quests", 0, "steps", 2, "options", 1]. */
export type PartPath = ReadonlyArray<string | number>;

/** A problem, and the parts it concerns (none: the entry as a whole). */
export interface Located {
  text: string;
  at: PartPath[];
}

export const located = (text: string, at: readonly PartPath[] = []): Located => ({ text, at: [...at] });

/** The sentences alone. */
export const textsOf = (problems: readonly Located[]): string[] => problems.map((p) => p.text);

/** A problem a check gave as a sentence alone, or with where it is. */
export const asLocated = (p: string | Located): Located => (typeof p === "string" ? located(p) : p);

/** The same problems, each sentence once: a second one with the same sentence adds its parts to the first. */
export function distinctLocated(problems: readonly Located[]): Located[] {
  const out = new Map<string, Located>();
  for (const p of problems) {
    const had = out.get(p.text);
    if (!had) out.set(p.text, located(p.text, p.at));
    else for (const at of p.at) if (!had.at.some((x) => x.join(".") === at.join("."))) had.at.push(at);
  }
  return [...out.values()];
}

// ---------------------------------------------------------------- a story's parts

/** One step of a plan and where it is: a quest's step, or a step of an answer of a quest's choice. */
export interface PlanStepAt {
  step: PlanStep;
  at: PartPath;
}

/** Every step of a plan with its path, a choice's answers' steps after the choice. */
export function planStepsAt(plan: Plan): PlanStepAt[] {
  const out: PlanStepAt[] = [];
  (plan.quests ?? []).forEach((quest, qi) => {
    (quest.steps ?? []).forEach((step, si) => {
      const at: PartPath = ["quests", qi, "steps", si];
      out.push({ step, at });
      if (step.kind === "choice") {
        (step.options ?? []).forEach((option, oi) => (option.steps ?? []).forEach((branch, bi) => out.push({ step: branch, at: [...at, "options", oi, "steps", bi] })));
      }
    });
  });
  return out;
}

/** Where a quest's choice's answer is: the choice is the quest's last step. Undefined when the quest has no choice. */
export function answerAt(plan: Plan, quest: number, option: number): PartPath | undefined {
  const steps = plan.quests?.[quest]?.steps ?? [];
  const choice = steps.findIndex((s) => s.kind === "choice");
  return choice < 0 ? undefined : ["quests", quest, "steps", choice, "options", option];
}

/** Every quest and answer that pays, with its path: the rewards and the rewards to choose are its lists. */
export function planPayersAt(plan: Plan): Array<{ rewards: readonly PlanReward[]; choose: readonly PlanReward[]; at: PartPath }> {
  const out: Array<{ rewards: readonly PlanReward[]; choose: readonly PlanReward[]; at: PartPath }> = [];
  (plan.quests ?? []).forEach((quest, qi) => {
    out.push({ rewards: quest.rewards ?? [], choose: quest.choose ?? [], at: ["quests", qi] });
    const steps = quest.steps ?? [];
    const last = steps[steps.length - 1];
    if (last?.kind === "choice") last.options.forEach((option, oi) => out.push({ rewards: option.rewards ?? [], choose: option.choose ?? [], at: ["quests", qi, "steps", steps.length - 1, "options", oi] }));
  });
  return out;
}

/** The kinds of name of the game a plan holds (packages/core/names.ts, NameRef). */
export type PlanNameKind = "creature" | "item" | "buff" | "xp" | "badge" | "relic" | "template" | "quest" | "planet" | "loot";

/**
 * The parts of a plan that hold a name of the game: a hunt's creature, a scene's cast group (by its creature, or by
 * the creature of its cast entry, `mobileOf`), a reward and a reward to choose, a message's comm relic, a thing's
 * template, a notice's quest, a step's planet. Every part that holds it, so each is opened.
 */
export function planNameAt(plan: Plan, kind: PlanNameKind, name: string, mobileOf?: (castId: string) => string | undefined): PartPath[] {
  const out: PartPath[] = [];
  for (const { step, at } of planStepsAt(plan)) {
    if (kind === "creature" && step.kind === "hunt" && step.creature === name) out.push(at);
    if (kind === "creature" && step.kind === "scene") step.cast.forEach((c, ci) => (c.creature === name || (c.cast && mobileOf?.(c.cast) === name) ? out.push([...at, "cast", ci]) : undefined));
    if (kind === "relic" && step.kind === "message" && step.speaker === name) out.push(at);
    if (kind === "template" && step.kind === "find" && step.thing.template === name) out.push(at);
    if (kind === "quest" && step.kind === "notice" && step.notice === "task" && step.quest.replace(/^quest\//, "") === name.replace(/^quest\//, "")) out.push(at);
    if (kind === "planet" && "planet" in step && step.planet === name) out.push(at);
  }
  const rewardKind = { item: "static_item", buff: "buff", xp: "xp", badge: "badge", loot: "loot" } as Record<string, string>;
  if (rewardKind[kind]) {
    for (const payer of planPayersAt(plan)) {
      payer.rewards.forEach((r, ri) => (r.kind === rewardKind[kind] && r.name === name ? out.push([...payer.at, "rewards", ri]) : undefined));
      payer.choose.forEach((r, ri) => (r.kind === rewardKind[kind] && r.name === name ? out.push([...payer.at, "choose", ri]) : undefined));
    }
  }
  return out;
}

// ---------------------------------------------------------------- an arc's parts

/**
 * The phases an arc's sentence names, for the checks that give a sentence alone (where an arc applies, scope.ts):
 * each of them says "phase N" for the phase it is about.
 */
export function arcPhaseAt(text: string): PartPath[] {
  return [...new Set([...text.matchAll(/\bphase (\d+)\b/gi)].map((m) => Number(m[1])))].filter((n) => n >= 1).map((n) => ["phases", n - 1]);
}

/** An arc's phase. */
export const phaseAt = (i: number): PartPath => ["phases", i];
