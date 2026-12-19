/**
 * The ruleset of the server (issue #322, docs/proposals/rulesets-and-agents.md section 4): what this
 * server allows at all, for everyone. One choice of four profiles by the kind of server it is (#511):
 * Official (run as the original official servers were: nothing is given because it was asked),
 * Personal (a few friends: the Game master does what anyone asks, no caps), Testing (a test server:
 * every player may ask for themselves, and only the team for another player or for everyone), or
 * Custom, one value for each switch. Who a call affects decides: the one who asked (`forSelf`),
 * another player (`forOthers`), or everyone (`forWorld`).
 *
 * Pure: no I/O, no clock. The rows it reads are the store's `setting` rows `ruleset` and
 * `ruleset.<switch>` (ruleset-now.ts reads and writes them); the places that hold each boundary ask
 * this module what a switch says, and write the sentence it gives when they refuse. Nothing here is
 * a sentence in a prompt.
 */

/** The four profiles, strictest first; Custom is each switch on its own. */
export const RULESETS = ["official", "personal", "testing", "custom"] as const;
export type Ruleset = (typeof RULESETS)[number];

/**
 * A profile as a person reads it: its name, one line on the kind of server it is for, and one on whether the game's
 * character builder (the blue frogs) fits it.
 */
export const RULESET_WORDS: Record<Ruleset, { label: string; means: string; builder: string }> = {
  official: {
    label: "Official",
    means: "A server run as the original official servers were: what a character has comes from playing",
    builder: "For a game without the character builder: a frog would hand out what nobody here gives",
  },
  personal: {
    label: "Personal",
    means: "One to five friends with no rules: the Game master does what anyone asks, with no caps",
    builder: "Fits a game with the character builder on or off",
  },
  testing: {
    label: "Testing",
    means: "A test server: every player may ask for themselves, and only the team for others or for everyone",
    builder: "Fits a game started with the character builder on",
  },
  custom: {
    label: "Custom",
    means: "Choose each switch",
    builder: "Fits the character builder when every player may ask for themselves and gifts are given when asked",
  },
};

/**
 * What no profile lifts, Personal included: the Rules page lists it on the Personal card. A protected character is
 * guarded against others: another player's request that touches it, and an agent acting on it with nobody asking (#511).
 * What it asks for itself in a turn that its own tell started or that continues its tell follows `forSelf`.
 * Each driver's protected-character guard checks `ownRequest` (packages/core/approvals.ts).
 * The gift keeper (packages/core/gifts.ts) records gifts under every profile.
 */
export const ALWAYS_HELD: readonly string[] = ["A change to a protected character that someone else asked for, or nobody did, waits for a person", "Everything given is recorded"];

/**
 * One value of a switch: what it is called, what it means for this server, and one short phrase for
 * the Rules page's lists: `allows` (the thing, with a green tick) or `refuses` (the thing, with a red
 * cross), never both. The phrase names the thing and not the verdict, so that two profiles' lists read
 * line against line: "Gifts because a player asked" with a cross under one and a tick under the other.
 */
export type SwitchValue = { value: string; label: string; means: string } & ({ allows: string; refuses?: undefined } | { refuses: string; allows?: undefined });

/** The headings the Rules page groups the switches under, in its order. */
export const SWITCH_GROUPS = [
  { id: "answers", title: "Who agents answer" },
  { id: "gifts", title: "Gifts" },
  { id: "testing", title: "Development and testing" },
] as const;
export type SwitchGroup = (typeof SWITCH_GROUPS)[number]["id"];

/** One rule of a ruleset. */
export interface SwitchDef {
  /** The key: the setting row is `ruleset.<id>`. */
  id: string;
  /** Its title on the Rules page. */
  title: string;
  /** The heading it stands under on the Rules page. */
  group: SwitchGroup;
  /** What it does, in one sentence. */
  what: string;
  /** Its values, strictest first: a change to a value further down this list loosens the server. */
  values: readonly SwitchValue[];
  /** What a person sees when the service refuses because of it, in one line. */
  whenRefused: string;
  /** Where the service holds it. */
  heldWhere: string;
  /**
   * The service holds it in this version. False: it is saved and shown, and the service holds it
   * once the part named in `heldWhere` is built.
   */
  held: boolean;
}

/** The switches, in the order the Rules page shows them. */
export const SWITCHES = [
  {
    id: "forSelf",
    title: "What a player may ask for themselves",
    group: "answers",
    what: "A request a player makes of the Game master for their own character: move me, heal me, give me this, spawn these around me. Its stories, scenes and quests are not requests, and this does not hold them.",
    values: [
      { value: "nobody", label: "Nobody", means: "The Game master does no request for anyone; it still tells stories. A request is refused, and the agent is told this rule.", refuses: "Requests for oneself" },
      { value: "team", label: "The team", means: "A member of the team (an admin of the game, or a character a name for the team lets in) may ask for themselves; any other player's request is refused.", allows: "Requests for oneself, from the team" },
      { value: "everyone", label: "Everyone", means: "Any player may ask for themselves, inside the caps and the budgets.", allows: "Requests for oneself, from every player" },
    ],
    whenRefused: "The agent is told which rule refused the request, and tells the player. Nothing waits for approval.",
    heldWhere: "On every call of an agent in a turn a player started, and where a name of an agent that does nothing but requests is saved or told.",
    held: true,
  },
  {
    id: "forOthers",
    title: "What a player may ask that touches another player",
    group: "answers",
    what: "A call in a player's turn that names another character: move them, heal them, give them something, tell them something.",
    values: [
      { value: "nobody", label: "Nobody", means: "An agent asked by a player acts on that player only: a call that names anyone else is refused.", refuses: "Requests that touch another player" },
      { value: "team", label: "The team", means: "A member of the team may ask for something that touches another player. The Testing profile requires game admin status.", allows: "Requests that touch another player, from the team" },
      { value: "everyone", label: "Everyone", means: "Any player may ask for something that touches another player. A change requested for another player's protected character is held for approval.", allows: "Requests that touch another player, from every player" },
    ],
    whenRefused: "The agent is told which rule refused the call, and tells the player. Nothing waits for approval.",
    heldWhere: "On every call of an agent in a turn a player started.",
    held: true,
  },
  {
    id: "forWorld",
    title: "What a player may ask that touches everyone",
    group: "answers",
    what: "A call in a player's turn that changes the world for every player: an arc started, counted or ended, a world change, a headline, the login message.",
    values: [
      { value: "nobody", label: "Nobody", means: "No turn a player started changes the world. An arc still runs by its schedule, and a person still does it in the web application.", refuses: "Requests that touch everyone" },
      { value: "team", label: "The team", means: "A member of the team may ask for a change to the world. The Testing profile requires game admin status.", allows: "Requests that touch everyone, from the team" },
      { value: "everyone", label: "Everyone", means: "Any player's turn may ask for it. What touches everyone still waits for a person as the approvals say.", allows: "Requests that touch everyone, from every player" },
    ],
    whenRefused: "The agent is told which rule refused the call, and tells the player. Nothing waits for approval.",
    heldWhere: "On every call of an agent in a turn a player started.",
    held: true,
  },
  {
    id: "askedGifts",
    title: "Gifts given because someone asked",
    group: "gifts",
    what: "Whether an agent answering a player may give credits, items, experience or skills because it was asked, outside a ticket's approved plan.",
    values: [
      { value: "never", label: "Never", means: "An agent in a player's turn gives nothing because it was asked: what a player has comes from what they do.", refuses: "Gifts because a player asked" },
      { value: "yes", label: "Yes", means: "An agent may give what it is asked for, inside the reward table and the budgets; over them it waits for a person.", allows: "Gifts because a player asked" },
    ],
    whenRefused: "The agent is told this server gives nothing because it was asked. Nothing waits for approval.",
    heldWhere: "On every call of an agent, before anything waits for approval.",
    held: true,
  },
  {
    id: "byHand",
    title: "A person's grant",
    group: "gifts",
    what: "Whether a grant a person makes on the Tools page, or a program with the Developer key, is held like an agent's.",
    values: [
      { value: "held", label: "Held like an agent's", means: "A grant by hand to a character who is not on the test list waits on the Approvals page and is held to the reward table and the budgets; over them it is refused.", refuses: "A grant by hand without approval" },
      { value: "free", label: "Free", means: "A person's own grant goes through at once, also over the table and the budgets, and is recorded with the reasons.", allows: "A grant by hand without approval" },
    ],
    whenRefused: "The Tools page says the grant waits for approval; over the reward table or a budget it is refused.",
    heldWhere: "Where every gift is held to the reward table and the budgets.",
    held: true,
  },
  {
    id: "adminLevel",
    title: "Names for the team alone",
    group: "answers",
    what: "Whether a name in game may answer the game's admins (the team) and nobody else, a way to an agent that players do not have.",
    values: [
      { value: "no", label: "Not allowed", means: "Every name of Support and the Game Master is for everyone: the team's characters are treated as any player's.", refuses: "Names that answer the team alone" },
      { value: "yes", label: "Allowed", means: "A name may answer the game's admins only, or the characters it lists.", allows: "Names that answer the team alone" },
    ],
    whenRefused: "The name is not saved, and a tell to one kept from before is refused.",
    heldWhere: "Where a name is saved and where a tell is sent to it.",
    held: true,
  },
  {
    id: "agentGives",
    title: "What an agent may give",
    group: "gifts",
    what: "What an agent may give a character at all.",
    values: [
      { value: "earned", label: "Only what was earned", means: "What the game's own systems pay for something done: a quest's own reward, an arc's payout, an event's token, the one quest item of a ticket's plan.", refuses: "Gifts that were not earned in game" },
      { value: "anything", label: "Anything its tools give", means: "Held to the reward table and the budgets, like every gift.", allows: "Gifts that were not earned in game" },
    ],
    whenRefused: "The agent is told this server gives only what was earned.",
    heldWhere: "Where every gift is held to the reward table and the budgets.",
    held: true,
  },
  {
    id: "caps",
    title: "Reward caps and budgets",
    group: "gifts",
    what: "Whether a gift is held to the reward table for the character's level, the credit cap, the bulk count and the budgets (a character's day, an agent's day, an arc). Everything given is recorded either way, and what can be undone still can.",
    values: [
      { value: "held", label: "Held", means: "A gift above the reward table for the character's level, above the credit cap or the bulk count, or over a budget waits for a person; an arc's payout is cut to the table and stops at the arc's budget.", refuses: "Gifts above the reward caps or over a budget" },
      { value: "off", label: "Off", means: "Nothing is capped and no budget is a limit: a gift of any size goes on, and an arc pays what it is written to pay. Everything given is still recorded in the given ledger and the activity log.", allows: "Gifts above the reward caps or over a budget" },
    ],
    whenRefused: "The agent is told its call waits for approval, with the cap or the budget it is over; an arc's log says what was cut.",
    heldWhere: "Where every gift is held to the reward table and the budgets, where an arc is approved, started and paid, and where a story's rewards are checked.",
    held: true,
  },
  {
    id: "code",
    title: "What the Developer key may change",
    group: "testing",
    what: "What a program connected with the Developer key may change: code in the game, the database and the console included.",
    values: [
      { value: "test", label: "Test characters only", means: "A change that names a character must name one on the test list. Code, a database write or a console command names nobody, so it waits for a person; \"nothing waits\" counts as \"risky actions wait\".", refuses: "The Developer key, on more than test characters" },
      { value: "on", label: "Everything", means: "The Developer key may do everything its approval policy lets through.", allows: "The Developer key, on more than test characters" },
    ],
    whenRefused: "The coding agent is told the key changes test characters only, or that its call waits for approval.",
    heldWhere: "On every call, and in the Developer key's approval policy.",
    held: true,
  },
  {
    id: "rehearsals",
    title: "Rehearsing a draft in game",
    group: "testing",
    what: "Whether a draft story may be played in game for a team or test character, with nothing paid and nothing kept.",
    values: [
      { value: "off", label: "Off", means: "No draft is rehearsed in game.", refuses: "Rehearsing a draft in game" },
      { value: "on", label: "On", means: "A draft may be rehearsed for one character of the team or on the test list.", allows: "Rehearsing a draft in game" },
    ],
    whenRefused: "A draft has no Rehearse button, and a call says rehearsals are off.",
    heldWhere: "Where a rehearsal is started or steered. Ending one is always allowed.",
    held: true,
  },
  {
    id: "testList",
    title: "Who may be put on the test list",
    group: "testing",
    what: "A test character is exempt from these rules, so adding one is itself a rule.",
    values: [
      { value: "held", label: "Held", means: "Adding a test character asks for the web application's password again (an open one refuses it; one declared private does not ask), and is recorded for the audit report.", refuses: "Adding a test character without the password" },
      { value: "free", label: "As any setting", means: "The test list is changed like any other setting.", allows: "Adding a test character without the password" },
    ],
    whenRefused: "Adding a test character asks for the password again, and is recorded.",
    heldWhere: "Where the test list is saved.",
    held: true,
  },
] as const satisfies readonly SwitchDef[];

export type SwitchId = (typeof SWITCHES)[number]["id"];
export type Switches = { [K in (typeof SWITCHES)[number] as K["id"]]: K["values"][number]["value"] };

export const SWITCH_IDS: readonly SwitchId[] = SWITCHES.map((s) => s.id);

/**
 * What Official sets (#511): like the original official servers. Nothing is given because someone asked, the people who
 * run the server included: what a character has comes from playing. The Game master runs stories and events, and a
 * change for everyone is the team's to ask for.
 */
export const OFFICIAL: Switches = { forSelf: "nobody", forOthers: "nobody", forWorld: "team", askedGifts: "never", byHand: "held", adminLevel: "no", agentGives: "earned", caps: "held", code: "test", rehearsals: "off", testList: "held" };
/**
 * What Personal sets (#511): one to five friends, no rules. The Game master does what anyone asks, for themselves, for
 * another player or for everyone, with no caps and no budgets. A protected character still waits for a person when
 * someone else asks (`ALWAYS_HELD`).
 */
export const PERSONAL: Switches = { forSelf: "everyone", forOthers: "everyone", forWorld: "everyone", askedGifts: "yes", byHand: "free", adminLevel: "yes", agentGives: "anything", caps: "off", code: "on", rehearsals: "on", testList: "free" };
/**
 * What Testing sets (#511): like the official Test Center. Every player has tester powers for themselves (gifts,
 * spawns, a teleport, with no caps), no player affects another player or the world, and the team does anything. The
 * Developer key changes test characters only: the characters on a test server are the testers'.
 */
export const TESTING: Switches = { forSelf: "everyone", forOthers: "team", forWorld: "team", askedGifts: "yes", byHand: "free", adminLevel: "yes", agentGives: "anything", caps: "off", code: "test", rehearsals: "on", testList: "free" };

/** Are gifts held to the reward caps and the budgets? Asked by every place that cuts, parks or refuses for one. */
export const capsHeld = (now: Pick<RulesetNow, "switches"> | undefined): boolean => now?.switches.caps !== "off";

/**
 * What the ruleset says of creatures that drop their own loot (`loot=stock`, GM bridge 10, #566), asked when a call places
 * them, when an arc that names them is approved, put on the roadmap or started, and again at every placement and
 * put-back: `refused` where an agent gives only what was earned (they are a gift, never earned; unknown switches read
 * as Official), `person` while the caps are held (what they pay has no bound: only with a person behind them, every role
 * included), `free` otherwise.
 */
export function stockLootRule(switches: Pick<Switches, "agentGives" | "caps"> | undefined): "refused" | "person" | "free" {
  if (!switches || switches.agentGives !== "anything") return "refused";
  return switches.caps === "off" ? "free" : "person";
}

/** The sentence of `stockLootRule`'s `refused`, naming the ruleset in force. */
export const stockLootRefusal = (label: string): string => `${label} gives only what was earned, and creatures that drop their own loot (loot=stock) are a gift`;

/**
 * Does the game's character builder fit these switches (#511)? It hands any player items and skills for themselves, so
 * it fits a server where every player may ask for themselves and gifts are given when asked: Personal and Testing, and a
 * Custom that sets both. Home warns about a builder that is on only where it does not fit.
 */
export const builderFits = (switches: Pick<Switches, "forSelf" | "askedGifts">): boolean => switches.forSelf === "everyone" && switches.askedGifts === "yes";

export type Preset = Exclude<Ruleset, "custom">;
export const PRESETS: Record<Preset, Switches> = { official: OFFICIAL, personal: PERSONAL, testing: TESTING };

/** The setting row of the ruleset, and of each switch under Custom. */
export const RULESET_KEY = "ruleset";
export const switchKey = (id: SwitchId): string => `${RULESET_KEY}.${id}`;

/**
 * What the service logs at its start when the configuration names no profile (SWG_MCP_RULESET, or `ruleset` in the
 * settings file): which value, and that the strictest stands. Undefined when it names one, or nothing.
 */
export function unknownRulesetNote(ruleset: unknown): string | undefined {
  if (ruleset === undefined || ruleset === null || (typeof ruleset === "string" && !ruleset.trim())) return undefined;
  if (isRuleset(typeof ruleset === "string" ? ruleset.trim().toLowerCase() : ruleset)) return undefined;
  return `The configuration's ruleset (SWG_MCP_RULESET) is ${JSON.stringify(String(ruleset).slice(0, 40))}, which is no profile: the profiles are ${RULESETS.join(", ")}. Until a person chooses one on the Rules page, Official stands.`;
}

/** What the service logs at startup when the saved profile no longer exists. */
export function unknownSavedRulesetNote(saved: Readonly<Record<string, SettingRow>>, config: RulesetConfig): string | undefined {
  const row = saved[RULESET_KEY];
  if (!row || isRuleset(row.value)) return undefined;
  const { ruleset } = rulesetFrom(saved, config);
  return `The saved ruleset is ${JSON.stringify(row.value.slice(0, 40))}, which is no profile. ${RULESET_WORDS[ruleset].label} is in force until a person chooses a profile on the Rules page.`;
}
export const isRuleset = (v: unknown): v is Ruleset => typeof v === "string" && (RULESETS as readonly string[]).includes(v);

const def = (id: SwitchId): SwitchDef => SWITCHES.find((s) => s.id === id) as SwitchDef;

export const isSwitchValue = (id: SwitchId, v: unknown): boolean => typeof v === "string" && def(id).values.some((x) => x.value === v);

/** How loose a value is: 0 for the strictest. */
const looseness = (id: SwitchId, v: string): number => def(id).values.findIndex((x) => x.value === v);

/** The configuration's ruleset: the fallback until a person saves one, and the way an open deployment sets it. */
export interface RulesetConfig {
  /** `SWG_MCP_RULESET`, or `ruleset` in the settings file. */
  ruleset?: Ruleset;
  /** Under Custom, `rules` in the settings file: a value for each switch; a switch left out is Official's. */
  rules?: Partial<Record<SwitchId, string>>;
}

/** The ruleset as it stands now, and where it came from. */
export interface RulesetNow {
  ruleset: Ruleset;
  switches: Switches;
  /** `saved`: a person (or the upgrade) saved it; `configuration`: the settings; `unset`: nothing yet, read as Official. */
  from: "saved" | "configuration" | "unset";
  by?: string;
  at?: string;
  /** What the configuration says, when it says something: shown beside what was saved. */
  configured?: Ruleset;
}

/** A setting row, as the store keeps it. */
export interface SettingRow {
  value: string;
  by: string;
  updated: string;
}

/** The switches of a Custom ruleset: each given value, else Official's. */
function customOf(given: (id: string) => unknown): Switches {
  const out = { ...OFFICIAL } as Record<SwitchId, string>;
  for (const id of SWITCH_IDS) {
    const v = given(id);
    if (isSwitchValue(id, v)) out[id] = v as string;
  }
  return out as Switches;
}

/** Read the configuration's `ruleset` and `rules`: anything that is not one of them is left out. */
export function rulesetConfig(ruleset: unknown, rules: unknown): RulesetConfig {
  const out: RulesetConfig = {};
  const r = typeof ruleset === "string" ? ruleset.trim().toLowerCase() : undefined;
  if (isRuleset(r)) out.ruleset = r;
  if (typeof rules === "object" && rules !== null && !Array.isArray(rules)) {
    const given: Partial<Record<SwitchId, string>> = {};
    for (const id of SWITCH_IDS) {
      const v = (rules as Record<string, unknown>)[id];
      if (isSwitchValue(id, v)) given[id] = v as string;
    }
    if (Object.keys(given).length) out.rules = given;
  }
  return out;
}

/**
 * The ruleset as it stands: a valid saved profile, else the configuration's, else Official.
 */
export function rulesetFrom(saved: Readonly<Record<string, SettingRow>>, config: RulesetConfig = {}): RulesetNow {
  const configured = config.ruleset ? { configured: config.ruleset } : {};
  const row = saved[RULESET_KEY];
  if (row && isRuleset(row.value)) {
    const ruleset = row.value;
    const switches = ruleset === "custom" ? customOf((id) => saved[`${RULESET_KEY}.${id}`]?.value) : PRESETS[ruleset];
    return { ruleset, switches, from: "saved", by: row.by, at: row.updated, ...configured };
  }
  if (config.ruleset) {
    const switches = config.ruleset === "custom" ? customOf((id) => (config.rules as Readonly<Record<string, string>> | undefined)?.[id]) : PRESETS[config.ruleset];
    return { ruleset: config.ruleset, switches, from: "configuration", ...configured };
  }
  return { ruleset: "official", switches: OFFICIAL, from: "unset" };
}

/** The switches that a change from `before` to `after` loosens: toward the switch's last value. */
export function loosened(before: Switches, after: Switches): SwitchId[] {
  return SWITCH_IDS.filter((id) => looseness(id, after[id]) > looseness(id, before[id]));
}

/** What a person asked to save for the ruleset cannot be saved; `status` is the HTTP status the page gets. */
export class RulesetProblem extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 = 400,
  ) {
    super(message);
  }
}

/** A change a person asked for: a ruleset (null: back to the configuration), and under Custom some switches. */
export interface RulesetChange {
  ruleset?: unknown;
  switches?: unknown;
}

/** What saving a change writes, and the ruleset it leaves. */
export interface RulesetPlan {
  writes: Array<[key: string, value: string | undefined]>;
  after: Switches;
  ruleset: Ruleset;
  /** The switches the change loosens: a change that loosens any asks for the password again. */
  loosens: SwitchId[];
  /** Back to the configuration: never asked, as a mode's policy taken back is not (#277). */
  cleared: boolean;
}

/**
 * Check a change against the ruleset as it stands, and say what it writes. Throws RulesetProblem
 * with a sentence a person can act on.
 *
 * - `ruleset: null`: every row is taken away, and the configuration's ruleset (or Official) stands.
 * - Official, Personal or Testing: the row says so, and Custom's switch rows are taken away.
 * - Custom from another ruleset: every switch starts from the ruleset it was made from, and the
 *   switches given change some of them.
 * - Switches alone: only under Custom.
 */
export function planRuleset(now: RulesetNow, change: RulesetChange, config: RulesetConfig = {}): RulesetPlan {
  const asked = change.ruleset;
  const switchesGiven = change.switches !== undefined && change.switches !== null;
  if (asked === null) {
    if (switchesGiven) throw new RulesetProblem("Give either the ruleset or its switches, not both, when you go back to the configuration's.");
    const after = rulesetFrom({}, config);
    return { writes: [[RULESET_KEY, undefined], ...SWITCH_IDS.map((id): [string, undefined] => [switchKey(id), undefined])], after: after.switches, ruleset: after.ruleset, loosens: loosened(now.switches, after.switches), cleared: true };
  }
  if (asked !== undefined && !isRuleset(asked)) throw new RulesetProblem(`The ruleset is one of ${RULESETS.join(", ")}.`);
  const ruleset: Ruleset = asked ?? now.ruleset;
  let given: Partial<Record<SwitchId, string>> = {};
  if (switchesGiven) {
    if (typeof change.switches !== "object" || Array.isArray(change.switches)) throw new RulesetProblem("The switches are a value for each switch, by its name.");
    if (ruleset !== "custom") throw new RulesetProblem(`Switches are chosen one by one under Custom only: ${RULESET_WORDS[ruleset].label} sets every one of them. Choose Custom first.`);
    for (const [id, v] of Object.entries(change.switches as Record<string, unknown>)) {
      if (!(SWITCH_IDS as readonly string[]).includes(id)) throw new RulesetProblem(`There is no switch ${id.slice(0, 40)}: the switches are ${SWITCH_IDS.join(", ")}.`);
      const sw = def(id as SwitchId);
      if (!isSwitchValue(sw.id as SwitchId, v)) throw new RulesetProblem(`${sw.title} is one of ${sw.values.map((x) => x.value).join(", ")}.`);
      given[sw.id as SwitchId] = v as string;
    }
  }
  if (ruleset !== "custom") {
    const after = PRESETS[ruleset];
    return { writes: [[RULESET_KEY, ruleset], ...SWITCH_IDS.map((id): [string, undefined] => [switchKey(id), undefined])], after, ruleset, loosens: loosened(now.switches, after), cleared: false };
  }
  if (now.ruleset !== "custom" || now.from !== "saved") given = { ...now.switches, ...given };
  if (!Object.keys(given).length && now.ruleset === "custom" && now.from === "saved") throw new RulesetProblem("Nothing to save: the ruleset is Custom already. Give the switches to change.");
  const after = { ...now.switches, ...given } as Switches;
  const writes: Array<[string, string | undefined]> = [];
  if (now.ruleset !== "custom" || now.from !== "saved") writes.push([RULESET_KEY, "custom"]);
  for (const id of SWITCH_IDS) if (given[id] !== undefined) writes.push([switchKey(id), given[id]]);
  const loosens = loosened(now.switches, after);
  if (now.ruleset === "testing") {
    // Custom can use a name's character list as team membership. Testing requires game admin status.
    for (const id of ["forOthers", "forWorld"] as const) if (after[id] === "team") loosens.push(id);
  }
  return { writes, after, ruleset, loosens, cleared: false };
}

/** A switch's value in words: "The team". */
export function valueWords(id: SwitchId, value: string): SwitchValue {
  return def(id).values.find((v) => v.value === value) ?? { value, label: value, means: "", allows: value };
}

/** One line for the activity log and the page's notice: what a change set. */
export function changeLine(before: RulesetNow, plan: RulesetPlan): string {
  const name = RULESET_WORDS[plan.ruleset].label;
  if (plan.cleared) return `the ruleset saved here was taken away: the configuration's stands, ${name}`;
  const changed = SWITCH_IDS.filter((id) => before.switches[id] !== plan.after[id]).map((id) => `${def(id).title}: ${valueWords(id, plan.after[id]).label}`);
  const head = before.ruleset === plan.ruleset && before.from === "saved" ? `the ruleset stays ${name}` : `the ruleset is ${name}`;
  return changed.length ? `${head}; ${changed.join("; ")}` : head;
}

/** A ruleset's name, for a refusal: "this server's ruleset (Official)". */
export const rulesetNamed = (now: Pick<RulesetNow, "ruleset">): string => `this server's ruleset (${RULESET_WORDS[now.ruleset].label})`;

/** One line of a profile's list on the Rules page: a tick for what it allows, a cross for what it refuses. */
export interface RuleLine {
  switch: SwitchId;
  allowed: boolean;
  text: string;
}

/** A switch value's line: its `allows` phrase with a tick, or its `refuses` phrase with a cross. */
export function lineOf(id: SwitchId, value: string): RuleLine {
  const v = valueWords(id, value);
  return v.allows !== undefined ? { switch: id, allowed: true, text: v.allows } : { switch: id, allowed: false, text: v.refuses };
}

/** What a set of switches allows and refuses, one line for each switch, in the order of the Rules page's headings. */
export function linesOf(switches: Switches): RuleLine[] {
  return SWITCH_GROUPS.flatMap((g) => SWITCHES.filter((s) => s.group === g.id).map((s) => lineOf(s.id, switches[s.id])));
}
