// A playable story: what a person described, written down so completely that the game can run
// it. One or more quests, each a list of steps the player sees in the journal: a message, a
// journey, a hunt, something to find, a scene with its cast and its lines in order, and at the end
// of a quest a choice: a question in a window whose answer decides which steps come next.
//
// A choice and the journal. The game fixes a quest's tasks when the quest is written, and has no
// way to hide or skip one: a task that was not taken could only be completed for the player, who
// would then read "completed" for something they never did. So a choice is the LAST step of its
// quest, and the branch the player takes is written into the journal as a quest of its own when
// they choose: the journal only ever lists what the player was asked to do. After the branch the
// story goes on with the next quest of the plan (it rejoins), or ends there (`ends`).
//
// This file is the part that knows no game: what a plan may say, how it reads, and which names in
// it must exist in a game. A driver checks those names and runs the plan
// (drivers/swg-source/storyrun.ts).
import { aboveTable, LEVEL_MAX, LOOT_REWARD_COUNT_MAX, LOOT_REWARD_NAME, lootNames, lootRewardText, rewardGifts, rewardItems, rewardTable, type GiftOption, type LootWorth } from "./budget.js";
import { WORLD_CAST } from "./world.js";
import { answerAt, textsOf, type Located, type PartPath } from "./located.js";

export const PLAN_QUESTS_MAX = 5;
/** Steps in one quest. A scene takes two journal tasks (the way there, and the scene), so ten steps always fit the game's twelve. */
export const PLAN_STEPS_MAX = 10;
export const PLAN_TASKS_MAX = 12;
export const PLAN_STEP_KINDS = ["message", "go", "hunt", "find", "scene", "choice", "notice"] as const;
/**
 * What a notice step waits for the game to notice (bridge 10, `interest`; #556, #558): a step of one of the game's own
 * ground quests completed, the player in a group with another player present (a named one, when `with` is given), or a
 * collection slot of theirs crossing a value. The story goes on only when the game reports it.
 */
export const PLAN_NOTICE_KINDS = ["task", "group", "collection"] as const;
export type PlanNoticeKind = (typeof PLAN_NOTICE_KINDS)[number];
/** A ground quest as the bridge takes it, and a step of one: its number from 0 (at most 15), or its TASK_NAME. */
const NOTICE_QUEST = /^[a-z0-9_/]{1,100}$/;
const NOTICE_TASK = /^([0-9]|1[0-5]|[A-Za-z][A-Za-z0-9_]{0,63})$/;
/** A collection slot as the bridge takes it (a row of the game's collection table). */
const NOTICE_SLOT = /^[a-z0-9_]{1,100}$/;
/** Another character's first name, as the bridge's group interest takes it. */
const NOTICE_WITH = /^[a-z'-]{2,40}$/;
export const PLAN_NOTICE_VALUE_MAX = 1_000_000;
export type PlanStepKind = (typeof PLAN_STEP_KINDS)[number];
export const PLAN_HUNT_MAX = 30;
/** A choice: how many options, how long an option's line in the window, and how long the question. */
export const PLAN_OPTIONS_MIN = 2;
export const PLAN_OPTIONS_MAX = 8;
export const PLAN_OPTION_MAX = 80;
export const PLAN_QUESTION_MAX = 500;
export const PLAN_CAST_MAX = 6;
/** Most characters of one cast entry. A dozen fills a square. */
export const PLAN_CAST_COUNT_MAX = 12;
export const PLAN_BEATS_MAX = 40;
export const PLAN_WAIT_MAX = 30;
export const PLAN_REWARDS_MAX = 5;
export const PLAN_REWARD_KINDS = ["static_item", "credits", "xp", "buff", "loot"] as const;
/** A reward with a choice (#402): how many rewards the player picks one of, in the game's list window. */
export const PLAN_PICKS_MIN = 2;
export const PLAN_PICKS_MAX = 8;
export const PLAN_TOUGHNESS = ["normal", "elite", "boss"] as const;
/** The gestures an actor can make in a beat, and the animation each one plays. */
export const PLAN_EMOTES = { laugh: "laugh", nod: "nod_head_once", shake_head: "shake_head_no", shrug: "shrug_shoulders", bow: "bow", wave: "wave1", point: "point_accusingly" } as const;
export type PlanEmote = keyof typeof PLAN_EMOTES;

const TITLE_MAX = 60;
const QUEST_TEXT_MAX = 500;
const STEP_TEXT_MAX = 300;
const MESSAGE_MAX = 500;
const PLACE_MAX = 40;
const NAME_MAX = 40;
const LINE_MAX = 400;
const THING_TEXT_MAX = 300;
const LETTER_MAX = 1000;
const CREATURE = /^[a-z0-9_]{1,64}$/;
const RELIC = /^relic_[a-z0-9_]{1,74}$/;
const PLANET = /^[a-z0-9_]{2,32}$/;
const PERSON = /^[A-Za-z][A-Za-z '-]{1,30}$/;
const CAST_ID = /^[a-z][a-z0-9_]{0,19}$/;
/** A thing to find is a thing: under object/static/ or object/tangible/. What it does is checked apart (drivers/swg-source/templates.ts). */
const TEMPLATE = /^object\/(static|tangible)\/[a-z0-9_/]{1,140}\.iff$/;
const ITEM = /^[A-Za-z0-9_./:-]{1,200}$/;

/**
 * Every field each part of a plan has. A field that is not here is refused with where it belongs, never dropped: a
 * story's level put one object too deep (data.data.level) once vanished, and with it the check of its rewards (#314).
 */
export const PLAN_FIELDS = {
  story: ["for", "by", "level", "quests"],
  quest: ["title", "text", "steps", "rewards", "choose"],
  reward: ["kind", "name", "count", "level"],
  pick: ["label", "kind", "name", "count", "level"],
  message: ["kind", "title", "text", "message", "speaker"],
  go: ["kind", "title", "text", "planet", "x", "z", "place"],
  hunt: ["kind", "title", "text", "planet", "x", "z", "place", "creature", "count", "spawn", "name", "level"],
  find: ["kind", "title", "text", "planet", "x", "z", "place", "thing"],
  thing: ["name", "text", "letter", "template"],
  scene: ["kind", "title", "text", "planet", "x", "z", "place", "cast", "beats"],
  cast: ["id", "creature", "cast", "name", "count", "level", "toughness", "fights", "enters"],
  beat: ["actor", "say", "emote", "narrate", "wait", "ambush"],
  choice: ["kind", "title", "text", "question", "options"],
  notice: ["kind", "title", "text", "notice", "quest", "task", "with", "slot", "value"],
  option: ["label", "title", "text", "steps", "rewards", "choose", "ends"],
} as const satisfies Record<string, readonly string[]>;

export interface PlanReward {
  kind: (typeof PLAN_REWARD_KINDS)[number];
  name?: string;
  count?: number;
  /** loot (#392): the level its rolls are made at; left out, the character's level when it is paid. */
  level?: number;
}

/** One reward of a reward with a choice: the line the player picks in the window, and what it pays (#402). */
export interface PlanPick extends PlanReward {
  label: string;
}

export interface PlanPlace {
  planet: string;
  x: number;
  z: number;
  /** The waypoint's name in the journal. */
  place: string;
}

/** One group of characters in a scene. */
export interface PlanCast {
  /** What the beats call it. */
  id: string;
  /** A creature of the game. Not together with `cast`. */
  creature?: string;
  /** The id of a cast entry of the lore, in place of `creature`. Not together with `creature`. */
  cast?: string;
  name?: string;
  count: number;
  level?: number;
  toughness?: (typeof PLAN_TOUGHNESS)[number];
  /** Attacks the player when the talking is over. A scene with fighters ends when all of them are defeated. */
  fights: boolean;
  /** start: there when the player arrives. ambush: appears at the beat that says so, or when the talking is over. */
  enters: "start" | "ambush";
}

/** One moment of a scene, in order. */
export type PlanBeat =
  | { actor: string; say: string }
  | { actor: string; emote: PlanEmote }
  | { narrate: string }
  | { wait: number }
  | { ambush: string };

interface StepBase {
  /** The objective's title in the journal. */
  title: string;
  /** What the journal says about it. */
  text: string;
}

/** A step of a branch: any step but another choice. */
export type PlanBranchStep =
  | (StepBase & { kind: "message"; message: string; speaker?: string })
  | (StepBase & PlanPlace & { kind: "go" })
  | (StepBase & PlanPlace & { kind: "hunt"; creature: string; count: number; name?: string; level?: number; spawn: boolean })
  | (StepBase & PlanPlace & { kind: "find"; thing: { name: string; text: string; letter?: string; template?: string } })
  | (StepBase & PlanPlace & { kind: "scene"; cast: PlanCast[]; beats: PlanBeat[] })
  | (StepBase & PlanNotice);

/** What a notice step waits for (`PLAN_NOTICE_KINDS`). */
export type PlanNotice =
  | { kind: "notice"; notice: "task"; quest: string; task: string }
  | { kind: "notice"; notice: "group"; with?: string }
  | { kind: "notice"; notice: "collection"; slot: string; value?: number };

/** One answer to a choice, and what follows from it. */
export interface PlanOption {
  /** The line the player picks in the window. */
  label: string;
  /** The branch's name and text in the journal, when it has steps. Without them: the label, and a line that says what was chosen. */
  title?: string;
  text?: string;
  /** The steps that follow this answer, as a quest of their own. None: the story goes straight on. */
  steps: PlanBranchStep[];
  /** What finishing the branch pays. */
  rewards: PlanReward[];
  /** And one of these, which the player picks in a list window when the branch is done (#402). */
  choose?: PlanPick[];
  /** true: the story ends after this branch. false: it goes on with the next quest of the plan. */
  ends: boolean;
}

export type PlanStep = PlanBranchStep | (StepBase & { kind: "choice"; question: string; options: PlanOption[] });

export interface PlanQuest {
  title: string;
  text: string;
  steps: PlanStep[];
  rewards: PlanReward[];
  /** And one of these, which the player picks in a list window when the quest is done (#402). */
  choose?: PlanPick[];
}

export interface Plan {
  /** The character it was written for, when it was written for one. */
  for?: string;
  /**
   * The level it is written for (1 to 90). When given, every quest's and branch's rewards must be inside the reward
   * table for that level when the draft is saved (`planRewardProblems`, issue #112); the table for the character it is
   * started for holds as well.
   */
  level?: number;
  /** Whose name the quests carry in the journal. */
  by?: string;
  quests: PlanQuest[];
}

export class PlanProblem extends Error {
  /** Each problem with the part of the story it is about (#590), in the order of `problems`. */
  readonly located: Located[];
  constructor(
    readonly problems: string[],
    located?: Located[],
  ) {
    super(problems.length === 1 ? (problems[0] ?? "") : `${problems.length} things are wrong:\n${problems.map((p, i) => `${i + 1}. ${p}`).join("\n")}`);
    this.located = located ?? problems.map((p) => ({ text: p, at: [] }));
  }
}

/**
 * A plan, checked. Every problem is collected, so whoever wrote it can fix them all at once.
 * Throws PlanProblem listing them.
 */
export function checkPlan(data: unknown): Plan {
  const problems: string[] = [];
  // Where each part is (#590): every name a problem starts with ("quest 1 step 2") is kept with its path in the data,
  // so a problem carries the path of the innermost part it names.
  const paths = new Map<string, PartPath>();
  const part = (where: string, at: PartPath): string => {
    paths.set(where, at);
    return where;
  };
  const pathOf = (what: string): PartPath[] => {
    let best = "";
    for (const where of paths.keys()) if (where.length > best.length && what.startsWith(where) && !/[0-9]/.test(what.charAt(where.length))) best = where;
    const at = paths.get(best);
    return at ? [at] : [];
  };
  const found: Located[] = [];
  const bad = (what: string): undefined => {
    problems.push(what);
    found.push({ text: what, at: pathOf(what) });
    return undefined;
  };
  const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
  const given = (v: unknown): boolean => v !== undefined && v !== null && v !== "";
  const line = (v: unknown, what: string, max: number): string => {
    if (typeof v !== "string" || !v.trim() || v.trim().length > max || /[\r\n]/.test(v)) {
      bad(`${what}: one line of 1 to ${max} characters${typeof v === "string" && v.trim().length > max ? ` (it has ${v.trim().length})` : ""}`);
      return "";
    }
    return v.trim();
  };
  const block = (v: unknown, what: string, max: number): string => {
    if (typeof v !== "string" || !v.trim() || v.trim().length > max) {
      bad(`${what}: 1 to ${max} characters${typeof v === "string" && v.trim().length > max ? ` (it has ${v.trim().length})` : ""}`);
      return "";
    }
    return v.trim();
  };
  const whole = (v: unknown, what: string, min: number, max: number, fallback?: number): number => {
    if (!given(v) && fallback !== undefined) return fallback;
    const n = typeof v === "string" && /^-?[0-9]+([.][0-9]+)?$/.test(v.trim()) ? Number(v) : v;
    if (typeof n !== "number" || !Number.isFinite(n) || Math.round(n) < min || Math.round(n) > max) {
      bad(`${what}: a whole number from ${min} to ${max}`);
      return fallback ?? min;
    }
    return Math.round(n);
  };
  const flag = (v: unknown, what: string, fallback: boolean): boolean => {
    if (!given(v)) return fallback;
    if (v === true || v === false) return v;
    bad(`${what}: true or false`);
    return fallback;
  };
  const named = (v: unknown, what: string, pattern: RegExp, hint: string): string => {
    if (typeof v !== "string" || !pattern.test(v.trim())) {
      bad(`${what}: ${hint}`);
      return "";
    }
    return v.trim();
  };
  // A field this part does not have: refused, with where it belongs when that is known (#314).
  const only = (r: Record<string, unknown>, what: string, part: keyof typeof PLAN_FIELDS): void => {
    const known: readonly string[] = PLAN_FIELDS[part];
    for (const key of Object.keys(r)) {
      if (known.includes(key) || !given(r[key])) continue;
      if (key === "data") {
        bad(`${what} has a field "data", an object inside the data: its fields belong in the story's data itself, as {"level": 5, "quests": [...]} (the level is data.level, not data.data.level). Nothing in it was kept`);
      } else if (part !== "story" && (PLAN_FIELDS.story as readonly string[]).includes(key)) {
        bad(`${what} has "${key}", which is a field of the whole story: put it in the story's data itself, beside quests (data.${key})`);
      } else {
        bad(`${what} has "${key}", which it does not take (it takes ${known.join(", ")}): move it where it belongs, or leave it out`);
      }
    }
  };
  const place = (r: Record<string, unknown>, what: string): PlanPlace => ({
    planet: named(typeof r.planet === "string" ? r.planet.toLowerCase() : r.planet, `${what} planet`, PLANET, "the planet's name, such as corellia"),
    x: whole(r.x, `${what} x`, -8000, 8000),
    z: whole(r.z, `${what} z`, -8000, 8000),
    place: line(r.place, `${what} place (the waypoint's name in the journal)`, PLACE_MAX),
  });

  const readRewards = (rawRewards: unknown, of: string, ofAt: PartPath, rewards: PlanReward[]): void => {
    if (!given(rawRewards)) return;
    if (!Array.isArray(rawRewards) || rawRewards.length > PLAN_REWARDS_MAX) {
      bad(`${of} rewards: a list of up to ${PLAN_REWARDS_MAX}, each {kind, name, count}`);
      return;
    }
    rawRewards.forEach((rawReward, ri) => {
      const r = part(`${of} reward ${ri + 1}`, [...ofAt, "rewards", ri]);
      const reward = obj(rawReward);
      if (!reward) return bad(`${r}: an object with kind, and name or count`);
      only(reward, r, "reward");
      readReward(reward, r, rewards);
    });
  };
  /** One reward's kind, name and count, checked; pushed onto `rewards` when it is good. */
  const readReward = (reward: Record<string, unknown>, r: string, rewards: PlanReward[]): void => {
    if (typeof reward.kind !== "string" || !(PLAN_REWARD_KINDS as readonly string[]).includes(reward.kind)) return bad(`${r} kind must be one of ${PLAN_REWARD_KINDS.join(", ")}`);
    const kind = reward.kind as PlanReward["kind"];
    if (kind !== "loot" && given(reward.level)) bad(`${r} level: only a loot reward has a level (the level its table is rolled at)`);
    if (kind === "loot") {
      // rolls of one of the game's reviewed loot tables (#392): which tables, and what a roll is worth, the driver checks
      const name = named(reward.name, `${r} name`, LOOT_REWARD_NAME, "a reviewed loot table, table or table:column (catalog kind=loot), such as creature/krayt_dragon_high");
      const count = given(reward.count) ? whole(reward.count, `${r} count (the rolls)`, 1, LOOT_REWARD_COUNT_MAX) : 1;
      rewards.push({ kind, name, count, ...(given(reward.level) ? { level: whole(reward.level, `${r} level (the level its table is rolled at)`, 1, LEVEL_MAX) } : {}) });
      return;
    }
    if (kind === "credits") {
      rewards.push({ kind, count: whole(reward.count, `${r} count (the amount)`, 1, 2_000_000_000) });
      return;
    }
    const name = named(reward.name, `${r} name`, ITEM, kind === "static_item" ? "the item's name" : kind === "xp" ? "the xp type" : "the buff's name");
    if (kind === "xp") {
      rewards.push({ kind, name, count: whole(reward.count, `${r} count (the amount)`, 1, 2_000_000_000) });
      return;
    }
    rewards.push({ kind, name, ...(kind === "static_item" && given(reward.count) ? { count: whole(reward.count, `${r} count`, 1, 1000) } : {}) });
  };

  /** A reward with a choice: 2 to 8 rewards, each with the line the player picks it by, and each checked as a reward is. */
  const readChoose = (raw: unknown, of: string, ofAt: PartPath): PlanPick[] | undefined => {
    if (!given(raw)) return undefined;
    if (!Array.isArray(raw) || raw.length < PLAN_PICKS_MIN || raw.length > PLAN_PICKS_MAX) {
      bad(`${of} choose: a list of ${PLAN_PICKS_MIN} to ${PLAN_PICKS_MAX} rewards the player picks one of, each {label, kind, name, count}`);
      return undefined;
    }
    const picks: PlanPick[] = [];
    raw.forEach((rawPick, pi) => {
      const r = part(`${of} choose ${pi + 1}`, [...ofAt, "choose", pi]);
      const pick = obj(rawPick);
      if (!pick) return bad(`${r}: an object with label, kind, and name or count`);
      only(pick, r, "pick");
      const label = line(pick.label, `${r} label (the line the player picks in the window)`, PLAN_OPTION_MAX);
      if (label.includes("|")) bad(`${r} label: it cannot hold the character | (the game separates the answers with it)`);
      if (label && picks.some((x) => x.label.toLowerCase() === label.toLowerCase())) bad(`${r} label: "${label}" is there twice`);
      const one: PlanReward[] = [];
      readReward(pick, r, one);
      if (one[0]) picks.push({ label, ...one[0] });
    });
    return picks;
  };

  const root = obj(data);
  if (!root) throw new PlanProblem(["a story needs data: {quests: [{title, text, steps: [...], rewards: [...]}]}"]);
  const plan: Plan = { quests: [] };
  only(root, "the story's data", "story");
  if (given(root.for)) plan.for = named(typeof root.for === "string" ? root.for.toLowerCase() : root.for, "for", /^[a-z'-]{2,40}$/, "the first name of the character the story is for");
  if (given(root.by)) plan.by = named(root.by, "by", PERSON, "whose name the quests carry in the journal: letters, 2 to 31 characters");
  if (given(root.level)) plan.level = whole(root.level, "level (the level the story is written for)", 1, LEVEL_MAX);
  if (!Array.isArray(root.quests) || root.quests.length < 1 || root.quests.length > PLAN_QUESTS_MAX) {
    const all = `quests: a list of 1 to ${PLAN_QUESTS_MAX} quests, played one after the other`;
    throw new PlanProblem([...problems, all], [...found, { text: all, at: [] }]);
  }
  root.quests.forEach((rawQuest, qi) => {
    const qAt: PartPath = ["quests", qi];
    const q = part(`quest ${qi + 1}`, qAt);
    const quest = obj(rawQuest);
    if (!quest) return bad(`${q}: an object with title, text and steps`);
    only(quest, q, "quest");
    const out: PlanQuest = { title: line(quest.title, `${q} title`, TITLE_MAX), text: block(quest.text, `${q} text (what the journal says the quest is)`, QUEST_TEXT_MAX), steps: [], rewards: [] };
    if (!Array.isArray(quest.steps) || quest.steps.length < 1 || quest.steps.length > PLAN_STEPS_MAX) {
      bad(`${q} steps: a list of 1 to ${PLAN_STEPS_MAX} steps, played in order`);
    } else {
      const readSteps = (raws: unknown[], of: string, ofAt: PartPath, steps: PlanStep[], inBranch: boolean): void => raws.forEach((rawStep, si) => {
        const sAt: PartPath = [...ofAt, "steps", si];
        const s = part(`${of} step ${si + 1}`, sAt);
        const step = obj(rawStep);
        if (!step) return bad(`${s}: an object with kind, title and text`);
        if (typeof step.kind !== "string" || !(PLAN_STEP_KINDS as readonly string[]).includes(step.kind)) return bad(`${s} kind must be one of ${PLAN_STEP_KINDS.join(", ")}`);
        only(step, s, step.kind as PlanStepKind);
        if (inBranch && step.kind === "choice") return bad(`${s}: a branch cannot hold another choice. End the branch here; a later quest of the plan can ask again`);
        const base = { title: line(step.title, `${s} title`, TITLE_MAX), text: block(step.text, `${s} text (what the journal says to do)`, STEP_TEXT_MAX) };
        switch (step.kind as PlanStepKind) {
          case "message": {
            const message = block(step.message, `${s} message (what is said to the player)`, MESSAGE_MAX);
            const speaker = given(step.speaker) ? named(step.speaker, `${s} speaker`, RELIC, "a comm relic, such as relic_comm_trandoshan_male (leave it out for a plain window)") : undefined;
            steps.push({ kind: "message", ...base, message, ...(speaker ? { speaker } : {}) });
            break;
          }
          case "notice": {
            const what = step.notice;
            if (what === "task") {
              const quest = named(step.quest, `${s} quest`, NOTICE_QUEST, "one of the game's own ground quests, such as quest/naboo_theed_herald (a-z, 0-9, _ and /)");
              const task = named(typeof step.task === "number" ? String(step.task) : step.task, `${s} task`, NOTICE_TASK, "the quest's step: its number from 0 to 15, or its TASK_NAME");
              for (const extra of ["with", "slot", "value"] as const) if (given(step[extra])) bad(`${s} ${extra}: only for notice=${extra === "with" ? "group" : "collection"}`);
              steps.push({ kind: "notice", ...base, notice: "task", quest: quest.replace(/^quest\//, ""), task });
            } else if (what === "group") {
              const withName = given(step.with) ? named(typeof step.with === "string" ? step.with.toLowerCase() : step.with, `${s} with`, NOTICE_WITH, "another character's first name (leave it out for anyone)") : undefined;
              for (const extra of ["quest", "task", "slot", "value"] as const) if (given(step[extra])) bad(`${s} ${extra}: only for notice=${extra === "quest" || extra === "task" ? "task" : "collection"}`);
              steps.push({ kind: "notice", ...base, notice: "group", ...(withName ? { with: withName } : {}) });
            } else if (what === "collection") {
              const slot = named(step.slot, `${s} slot`, NOTICE_SLOT, "a collection slot the game shows players, a row of its collection table (collection action=status lists a collection's slots)");
              const value = given(step.value) ? whole(step.value, `${s} value`, 1, PLAN_NOTICE_VALUE_MAX) : undefined;
              for (const extra of ["quest", "task", "with"] as const) if (given(step[extra])) bad(`${s} ${extra}: only for notice=${extra === "with" ? "group" : "task"}`);
              steps.push({ kind: "notice", ...base, notice: "collection", slot, ...(value !== undefined ? { value } : {}) });
            } else {
              bad(`${s} notice must be one of ${PLAN_NOTICE_KINDS.join(", ")}: a step of a quest of the game's own (quest, task), a group the player joins (with), or a collection slot crossing a value (slot, value)`);
            }
            break;
          }
          case "go":
            steps.push({ kind: "go", ...base, ...place(step, s) });
            break;
          case "hunt": {
            const creature = named(step.creature, `${s} creature`, CREATURE, "a creature name of lower-case letters, digits and _");
            const hunt: PlanStep = { kind: "hunt", ...base, ...place(step, s), creature, count: whole(step.count, `${s} count`, 1, PLAN_HUNT_MAX), spawn: flag(step.spawn, `${s} spawn`, true) };
            if (given(step.name)) hunt.name = line(step.name, `${s} name`, NAME_MAX);
            if (given(step.level)) hunt.level = whole(step.level, `${s} level`, 1, 90);
            steps.push(hunt);
            break;
          }
          case "find": {
            const thing = obj(step.thing);
            if (!thing) {
              bad(`${s} thing: what is found there, {name, text} (text is what the player reads when they open it)`);
              break;
            }
            only(thing, `${s} thing`, "thing");
            const found: { name: string; text: string; letter?: string; template?: string } = { name: line(thing.name, `${s} thing name`, NAME_MAX), text: block(thing.text, `${s} thing text (shown when it is opened)`, THING_TEXT_MAX) };
            if (given(thing.letter)) found.letter = block(thing.letter, `${s} thing letter (a longer text shown in a window after it is opened)`, LETTER_MAX);
            if (given(thing.template)) found.template = named(thing.template, `${s} thing template`, TEMPLATE, "a server object template under object/static/ or object/tangible/, ending in .iff");
            steps.push({ kind: "find", ...base, ...place(step, s), thing: found });
            break;
          }
          case "scene": {
            const cast: PlanCast[] = [];
            if (!Array.isArray(step.cast) || step.cast.length < 1 || step.cast.length > PLAN_CAST_MAX) {
              bad(`${s} cast: a list of 1 to ${PLAN_CAST_MAX} groups of characters, each {id, creature or cast, name, count}`);
            } else {
              step.cast.forEach((rawCast, ci) => {
                const c = part(`${s} cast ${ci + 1}`, [...sAt, "cast", ci]);
                const one = obj(rawCast);
                if (!one) return bad(`${c}: an object with id, and creature or cast`);
                only(one, c, "cast");
                const fights = flag(one.fights, `${c} fights`, false);
                const hasCreature = given(one.creature);
                const hasCast = given(one.cast);
                if (hasCreature === hasCast) bad(`${c}: give creature (a creature name of the game) or cast (the id of a cast entry of the lore), one of them`);
                const entry: PlanCast = {
                  id: named(one.id, `${c} id`, CAST_ID, "a short name the beats use for it, lower-case letters, digits and _, starting with a letter"),
                  count: whole(one.count, `${c} count`, 1, PLAN_CAST_COUNT_MAX, 1),
                  fights,
                  enters: "start",
                };
                if (hasCreature) entry.creature = named(one.creature, `${c} creature`, CREATURE, "a creature name of lower-case letters, digits and _");
                if (hasCast) entry.cast = named(one.cast, `${c} cast`, WORLD_CAST, "the id of a cast entry of the lore");
                if (given(one.enters)) {
                  if (one.enters === "start" || one.enters === "ambush") entry.enters = one.enters;
                  else bad(`${c} enters: start (there when the player arrives) or ambush (appears later)`);
                }
                if (entry.enters === "ambush" && !fights) bad(`${c}: a group that enters as an ambush fights (fights: true)`);
                if (given(one.name)) entry.name = line(one.name, `${c} name`, NAME_MAX);
                if (given(one.level)) entry.level = whole(one.level, `${c} level`, 1, 90);
                if (given(one.toughness)) {
                  if ((PLAN_TOUGHNESS as readonly unknown[]).includes(one.toughness)) entry.toughness = one.toughness as PlanCast["toughness"];
                  else bad(`${c} toughness: normal, elite or boss`);
                }
                if (cast.some((x) => x.id === entry.id && entry.id)) bad(`${c} id: "${entry.id}" is used twice in this scene`);
                cast.push(entry);
              });
            }
            const ids = new Set(cast.map((c) => c.id));
            const speakers = new Set(cast.filter((c) => c.enters === "start").map((c) => c.id));
            const beats: PlanBeat[] = [];
            if (given(step.beats) && !Array.isArray(step.beats)) bad(`${s} beats: a list of moments in order`);
            const rawBeats = Array.isArray(step.beats) ? step.beats : [];
            if (rawBeats.length > PLAN_BEATS_MAX) bad(`${s} beats: at most ${PLAN_BEATS_MAX}`);
            rawBeats.slice(0, PLAN_BEATS_MAX).forEach((rawBeat, bi) => {
              const b = part(`${s} beat ${bi + 1}`, [...sAt, "beats", bi]);
              const beat = obj(rawBeat);
              if (!beat) return bad(`${b}: one of {actor, say}, {actor, emote}, {narrate}, {wait}, {ambush}`);
              only(beat, b, "beat");
              const kinds = ["say", "emote", "narrate", "wait", "ambush"].filter((k) => given(beat[k]));
              if (kinds.length === 0) {
                return bad(`${b}: it has none of say, emote, narrate, wait, ambush (it has: ${Object.keys(beat).join(", ") || "nothing"}). A spoken line is {actor, say}; a line of narration is {narrate}`);
              }
              if (kinds.length > 1) return bad(`${b}: it has ${kinds.join(" and ")} together. A beat is one thing: make them ${kinds.length} beats, one after the other`);
              if (kinds[0] === "say" || kinds[0] === "emote") {
                const actor = typeof beat.actor === "string" ? beat.actor.trim() : "";
                if (!ids.has(actor)) return bad(`${b} actor: one of the cast ids of this scene (${[...ids].join(", ") || "none"})`);
                if (!speakers.has(actor) && !beats.some((x) => "ambush" in x && x.ambush === actor)) return bad(`${b}: "${actor}" has not entered yet: it enters as an ambush, so put its line after the {ambush: "${actor}"} beat`);
                if (kinds[0] === "say") beats.push({ actor, say: block(beat.say, `${b} say`, LINE_MAX) });
                else if (typeof beat.emote === "string" && beat.emote in PLAN_EMOTES) beats.push({ actor, emote: beat.emote as PlanEmote });
                else bad(`${b} emote: one of ${Object.keys(PLAN_EMOTES).join(", ")} (say anything else with narrate)`);
              } else if (kinds[0] === "narrate") {
                beats.push({ narrate: block(beat.narrate, `${b} narrate`, LINE_MAX) });
              } else if (kinds[0] === "wait") {
                beats.push({ wait: whole(beat.wait, `${b} wait (seconds)`, 1, PLAN_WAIT_MAX) });
              } else {
                const who = typeof beat.ambush === "string" ? beat.ambush.trim() : "";
                const group = cast.find((c) => c.id === who);
                if (!group || group.enters !== "ambush") return bad(`${b} ambush: the id of a cast group that enters as an ambush`);
                if (beats.some((x) => "ambush" in x && x.ambush === who)) return bad(`${b}: "${who}" has already entered`);
                beats.push({ ambush: who });
              }
            });
            steps.push({ kind: "scene", ...base, ...place(step, s), cast, beats });
            break;
          }
          case "choice": {
            const question = block(step.question, `${s} question (what the window asks)`, PLAN_QUESTION_MAX);
            const options: PlanOption[] = [];
            if (!Array.isArray(step.options) || step.options.length < PLAN_OPTIONS_MIN || step.options.length > PLAN_OPTIONS_MAX) {
              bad(`${s} options: a list of ${PLAN_OPTIONS_MIN} to ${PLAN_OPTIONS_MAX} answers, each {label, steps}`);
            } else {
              step.options.forEach((rawOption, oi) => {
                const oAt: PartPath = [...sAt, "options", oi];
                const o = part(`${s} option ${oi + 1}`, oAt);
                const option = obj(rawOption);
                if (!option) return bad(`${o}: an object with label, and the steps that follow it`);
                only(option, o, "option");
                const label = line(option.label, `${o} label (the line the player picks)`, PLAN_OPTION_MAX);
                if (label.includes("|")) bad(`${o} label: it cannot hold the character | (the game separates the answers with it)`);
                if (label && options.some((x) => x.label.toLowerCase() === label.toLowerCase())) bad(`${o} label: "${label}" is there twice`);
                const made: PlanOption = { label, steps: [], rewards: [], ends: flag(option.ends, `${o} ends`, false) };
                if (given(option.title)) made.title = line(option.title, `${o} title (the branch's name in the journal)`, TITLE_MAX);
                if (given(option.text)) made.text = block(option.text, `${o} text (what the journal says the branch is)`, QUEST_TEXT_MAX);
                if (given(option.steps)) {
                  if (!Array.isArray(option.steps) || option.steps.length > PLAN_STEPS_MAX) bad(`${o} steps: a list of up to ${PLAN_STEPS_MAX} steps, played in order after this answer (none: the story goes straight on)`);
                  else readSteps(option.steps, o, oAt, made.steps, true);
                }
                const branchTasks = made.steps.reduce((n, x) => n + (x.kind === "scene" ? 2 : 1), 0);
                if (branchTasks > PLAN_TASKS_MAX) bad(`${o}: its steps need ${branchTasks} journal tasks and the game allows ${PLAN_TASKS_MAX} (a scene takes two)`);
                readRewards(option.rewards, o, oAt, made.rewards);
                const choose = readChoose(option.choose, o, oAt);
                if (choose) made.choose = choose;
                if ((made.rewards.length || choose) && !made.steps.length) bad(`${o}: rewards are paid when the branch's steps are done, and it has none. Put the reward on the quest, or give the branch a step`);
                options.push(made);
              });
            }
            steps.push({ kind: "choice", ...base, question, options });
            break;
          }
        }
      });
      readSteps(quest.steps, q, qAt, out.steps, false);
    }
    const tasks = out.steps.reduce((n, step) => n + (step.kind === "scene" ? 2 : 1), 0);
    if (tasks > PLAN_TASKS_MAX) bad(`${q}: its steps need ${tasks} journal tasks and the game allows ${PLAN_TASKS_MAX} (a scene takes two): move some steps to another quest`);
    const choiceAt = out.steps.findIndex((step) => step.kind === "choice");
    if (choiceAt >= 0 && choiceAt !== out.steps.length - 1) {
      bad(`${q} step ${choiceAt + 1}: a choice is the last step of its quest. The game fixes a quest's tasks when it is written, so what follows an answer is a branch (the option's steps), and what follows every branch is the next quest of the plan: move the steps after the choice there`);
    }
    readRewards(quest.rewards, q, qAt, out.rewards);
    const choose = readChoose(quest.choose, q, qAt);
    if (choose) out.choose = choose;
    plan.quests.push(out);
  });
  if (problems.length) throw new PlanProblem(problems, found);
  return plan;
}

/** The options of a reward with a choice as the budgets read them; undefined for none. */
export function pickOptions(choose: readonly PlanPick[] | undefined, worth?: LootWorth): GiftOption[] | undefined {
  return choose?.length ? choose.map((p) => ({ label: p.label, gifts: rewardGifts([p], worth) })) : undefined;
}

/** The loot tables a plan's quests and branches pay rolls of (#392), each once. */
export const planLootNames = (plan: Plan): string[] => [...new Set(everyQuest(plan).flatMap((q) => [...lootNames(q.rewards), ...lootNames(q.choose)]))];

/** Above the table: what a quest or a branch pays, each reward it lets the player choose taken with its rewards. */
function paysAbove(what: string, pays: { rewards: PlanReward[]; choose?: PlanPick[] }, limit: ReturnType<typeof rewardTable>): string[] {
  // the table judges credits and experience only: no loot table's worth is read for it
  if (!pays.choose?.length) return aboveTable(what, "a character", rewardItems(pays.rewards), limit);
  return pays.choose.flatMap((p) => aboveTable(`${what} with the reward "${p.label}"`, "a character", rewardItems([...pays.rewards, p]), limit));
}

/**
 * What a plan pays above the reward table for the level it is written for, one sentence for each quest or branch that
 * does; none when it names no level (the table of the character it is started for still holds) or pays inside it.
 */
export const planRewardProblems = (plan: Plan): string[] => textsOf(planRewardLocated(plan));

/** What a quest or an answer of a plan pays above a table, each with the quest's or the answer's path (#590). */
function paysAboveAt(plan: Plan, limit: ReturnType<typeof rewardTable>): Located[] {
  const out: Located[] = [];
  plan.quests.forEach((quest, qi) => {
    for (const text of paysAbove(`quest ${qi + 1} ("${quest.title}")`, quest, limit)) out.push({ text, at: [["quests", qi]] });
    choiceOf(quest)?.options.forEach((option, oi) => {
      const at = answerAt(plan, qi, oi);
      for (const text of paysAbove(`quest ${qi + 1}'s answer ${oi + 1} ("${option.label}")`, option, limit)) out.push({ text, at: at ? [at] : [] });
    });
  });
  return out;
}

/** `planRewardProblems`, each with the part of the story that pays it. */
export function planRewardLocated(plan: Plan): Located[] {
  if (plan.level === undefined) return [];
  return paysAboveAt(plan, rewardTable(plan.level)).map((p) => ({ ...p, text: `${p.text}: lower the reward, or the story's level if it is written for higher` }));
}

/**
 * What a drafted plan that names no level pays above the table for level 1, the lowest (#314). A story with no level
 * could be started for a character of any level, so what it may pay without naming one is what every level may be
 * paid. Asked when a draft is saved, not when an approved story starts: then the table of the character holds.
 */
export const unlevelledRewardProblems = (plan: Plan): string[] => textsOf(unlevelledRewardLocated(plan));

/** `unlevelledRewardProblems`, each with the part of the story that pays it. */
export function unlevelledRewardLocated(plan: Plan): Located[] {
  if (plan.level !== undefined) return [];
  return paysAboveAt(plan, rewardTable(1)).map((p) => ({ ...p, text: `${p.text}. The story names no level, so it is held to the table for level 1, the lowest: give the level it is written for as data.level (beside quests), or lower the reward` }));
}

/** What a plan names that must exist in the game: a driver looks each one up. */
export interface PlanRefs {
  planets: string[];
  creatures: string[];
  items: string[];
  buffs: string[];
  relics: string[];
  templates: string[];
}

/** The choice a quest ends with, when it ends with one. */
export function choiceOf(quest: PlanQuest): Extract<PlanStep, { kind: "choice" }> | undefined {
  const last = quest.steps[quest.steps.length - 1];
  return last?.kind === "choice" ? last : undefined;
}

/** The branch of one answer as the quest it is written into the journal as; undefined when the quest has no such option. */
export function branchQuest(quest: PlanQuest, option: number): PlanQuest | undefined {
  const picked = choiceOf(quest)?.options[option];
  if (!picked) return undefined;
  return { title: picked.title ?? picked.label.slice(0, TITLE_MAX), text: picked.text ?? `${quest.title}: you chose "${picked.label}".`.slice(0, QUEST_TEXT_MAX), steps: picked.steps, rewards: picked.rewards, ...(picked.choose ? { choose: picked.choose } : {}) };
}

/** Every quest a plan can write into a journal: its quests, and after each one the branches of its choice that have steps. */
export function everyQuest(plan: Plan): PlanQuest[] {
  return plan.quests.flatMap((quest) => [quest, ...(choiceOf(quest)?.options ?? []).flatMap((option, i) => (option.steps.length ? [branchQuest(quest, i) as PlanQuest] : []))]);
}

export function planRefs(plan: Plan): PlanRefs {
  const sets = { planets: new Set<string>(), creatures: new Set<string>(), items: new Set<string>(), buffs: new Set<string>(), relics: new Set<string>(), templates: new Set<string>() };
  for (const quest of everyQuest(plan)) {
    for (const step of quest.steps) {
      if (step.kind === "choice" || step.kind === "notice") continue;
      if (step.kind !== "message") sets.planets.add(step.planet);
      if (step.kind === "message" && step.speaker) sets.relics.add(step.speaker);
      if (step.kind === "hunt") sets.creatures.add(step.creature);
      if (step.kind === "find" && step.thing.template) sets.templates.add(step.thing.template);
      if (step.kind === "scene") for (const c of step.cast) if (c.creature) sets.creatures.add(c.creature);
    }
    for (const r of [...quest.rewards, ...(quest.choose ?? [])]) {
      if (r.kind === "static_item" && r.name) sets.items.add(r.name);
      if (r.kind === "buff" && r.name) sets.buffs.add(r.name);
    }
  }
  return { planets: [...sets.planets], creatures: [...sets.creatures], items: [...sets.items], buffs: [...sets.buffs], relics: [...sets.relics], templates: [...sets.templates] };
}

/** A reward with a choice, in a line a person reads. */
export const chooseLine = (choose: readonly PlanPick[]): string => `And one reward the player picks in a list window when it is done: ${choose.map((p, i) => `${String.fromCharCode(97 + i)}) "${p.label}" (${rewardLine(p)})`).join("; ")}`;

const rewardLine = (r: PlanReward) => (r.kind === "credits" ? `${r.count} credits` : r.kind === "xp" ? `${r.count} ${r.name} xp` : r.kind === "loot" ? lootRewardText(r) : `${r.kind === "buff" ? "buff " : ""}${r.name}${r.count && r.count > 1 ? ` x${r.count}` : ""}`);

/**
 * How one cast group is named where a story's steps are listed (#524).
 * `titles` is the lore's title of each entry the caller looked up. An id it does not have is no
 * longer in the lore. With no lookup, the id is shown as before, and nothing is claimed to be gone.
 */
function castWords(c: PlanCast, titles: ReadonlyMap<string, string> | undefined): { who: string; as: string } {
  if (!c.cast) return { who: c.name ?? c.creature ?? c.id, as: c.creature ?? "?" };
  const title = titles?.get(c.cast);
  if (titles && !title) {
    const gone = `${c.cast} (no longer in the lore)`;
    return { who: c.name ? `${c.name}, ${gone}` : gone, as: `cast ${c.cast}` };
  }
  if (!title) return { who: c.name ?? `cast ${c.cast}`, as: `cast ${c.cast}` };
  return { who: c.name ? `${title} (${c.name})` : title, as: `cast ${c.cast}` };
}

/** What happens in one step, in a sentence or a few lines a person can read. `titles`: cast entries named in it (#524). */
export function stepOutline(step: PlanStep, titles?: ReadonlyMap<string, string>): string[] {
  if (step.kind === "choice") {
    const lines = [`A choice, asked in a window: "${step.question}"`];
    step.options.forEach((option, oi) => {
      const after = option.ends ? "the story ends" : "the story goes on with the next quest";
      lines.push(`  ${String.fromCharCode(97 + oi)}) "${option.label}": ${option.steps.length ? `a quest of its own in the journal, "${option.title ?? option.label.slice(0, TITLE_MAX)}"; then ${after}` : `${after} at once`}`);
      option.steps.forEach((branchStep, si) => {
        const [first, ...rest] = stepOutline(branchStep, titles);
        lines.push(`     ${si + 1}. [${branchStep.kind}] ${branchStep.title}: ${first ?? ""}`, ...rest.map((l) => `      ${l}`));
      });
      if (option.rewards.length) lines.push(`     Pays: ${option.rewards.map(rewardLine).join(", ")}`);
      if (option.choose?.length) lines.push(`     ${chooseLine(option.choose)}`);
    });
    return lines;
  }
  if (step.kind === "notice") return [noticeLine(step)];
  const at = step.kind === "message" ? "" : ` at ${step.place} (${step.planet} ${step.x}, ${step.z})`;
  switch (step.kind) {
    case "message":
      return [`A message${step.speaker ? ` from ${step.speaker}` : ""}: "${step.message}"`];
    case "go":
      return [`Travel${at}.`];
    case "hunt":
      return [`Defeat ${step.count} x ${step.creature}${step.name ? ` ("${step.name}")` : ""}${at}${step.spawn ? "; they are put there when the step opens" : "; they live there already"}.`];
    case "find":
      return [`Find "${step.thing.name}"${at}. Opened, it reads: "${step.thing.text}"${step.thing.letter ? `, then a window with: "${step.thing.letter}"` : ""}`];
    case "scene": {
      const lines = [`A scene${at}. The player travels there; then:`];
      const named = (c: PlanCast) => castWords(c, titles);
      const who = (c: PlanCast) => named(c).who;
      const as = (c: PlanCast) => named(c).as;
      const label = (id: string) => {
        const c = step.cast.find((x) => x.id === id);
        return c ? who(c) : id;
      };
      lines.push(`  Cast: ${step.cast.map((c) => `${c.count > 1 ? `${c.count} x ` : ""}${who(c)} [${as(c)}${c.level ? `, level ${c.level}` : ""}${c.toughness && c.toughness !== "normal" ? `, ${c.toughness}` : ""}]${c.enters === "ambush" ? " (ambush)" : ""}${c.fights ? " (fights)" : ""}`).join("; ")}`);
      for (const beat of step.beats) {
        if ("say" in beat) lines.push(`  ${label(beat.actor)}: "${beat.say}"`);
        else if ("emote" in beat) lines.push(`  ${label(beat.actor)} [${beat.emote}]`);
        else if ("narrate" in beat) lines.push(`  (${beat.narrate})`);
        else if ("wait" in beat) lines.push(`  … ${beat.wait} s`);
        else lines.push(`  ${label(beat.ambush)} appear${(step.cast.find((c) => c.id === beat.ambush)?.count ?? 1) > 1 ? "" : "s"} and attack${(step.cast.find((c) => c.id === beat.ambush)?.count ?? 1) > 1 ? "" : "s"}.`);
      }
      const fighters = step.cast.filter((c) => c.fights);
      lines.push(fighters.length ? `  Then ${fighters.map((c) => who(c)).join(" and ")} attack. The step is done when all of them are defeated.` : "  The step is done when the last line has been said.");
      return lines;
    }
  }
}

/** What a notice step waits for, in a sentence. */
export function noticeLine(step: PlanNotice): string {
  const then = "The story goes on when the game reports it, never on a guess.";
  if (step.notice === "task") return `Waits until the game reports step ${step.task} of its own quest ${step.quest} completed for the player. ${then}`;
  if (step.notice === "group") return `Waits until the game reports the player in a group with ${step.with ? `${step.with}` : "another player"} present (within 100 m). ${then}`;
  return `Waits until the game reports the player's collection slot ${step.slot} at ${step.value ?? "its top"} or more. ${then}`;
}

/** The whole plan as an outline a person can read and approve. `titles`: cast entries named in it (#524). */
export function planOutline(plan: Plan, titles?: ReadonlyMap<string, string>): string {
  const out: string[] = [];
  if (plan.for) out.push(`Written for ${plan.for}.`);
  if (plan.level !== undefined) out.push(`For level ${plan.level}: its rewards are inside the reward table there.`);
  else out.push("No level named: the reward table of the character it is started for holds.");
  plan.quests.forEach((quest, qi) => {
    out.push(`QUEST ${qi + 1} of ${plan.quests.length}: ${quest.title}`, `  ${quest.text}`);
    quest.steps.forEach((step, si) => {
      const [first, ...rest] = stepOutline(step, titles);
      out.push(`  ${si + 1}. [${step.kind}] ${step.title}: ${first ?? ""}`, ...rest.map((l) => `   ${l}`));
    });
    out.push(quest.rewards.length ? `  Pays: ${quest.rewards.map(rewardLine).join(", ")}` : quest.choose?.length ? "  Pays nothing else." : "  Pays nothing.");
    if (quest.choose?.length) out.push(`  ${chooseLine(quest.choose)}`);
  });
  return out.join("\n");
}

/** Which journal task (from 1) a step of a quest is; a scene's is the task after its journey. */
export function taskOfStep(quest: PlanQuest, stepIndex: number): number {
  let task = 0;
  for (let i = 0; i <= stepIndex; i++) task += quest.steps[i]?.kind === "scene" ? 2 : 1;
  return task;
}

/** The step a journal task (from 1) belongs to, and whether the task is a scene's journey. */
export function stepOfTask(quest: PlanQuest, task: number): { index: number; step: PlanStep; journey: boolean } | undefined {
  let n = 0;
  for (const [index, step] of quest.steps.entries()) {
    if (step.kind === "scene") {
      if (task === n + 1) return { index, step, journey: true };
      n += 2;
    } else {
      n += 1;
    }
    if (task === n) return { index, step, journey: false };
  }
  return undefined;
}
