/**
 * Modes, as every driver has them. A mode is a role, and a role is four things the service
 * enforces: the tools it holds, its limits, its approval policy, and who it may act on. A role is
 * chosen by the bearer token a client connects with: SWG_MCP_TOKEN is the developer's,
 * SWG_MCP_TOKEN_<ROLE> any other's, an agent's key its agent's mode, a turn's token its name's
 * mode. An agent is told only about its role's tools, and a call outside the role's limits is
 * refused here, before the tool runs, whatever the agent's prompt was talked into.
 *
 * Each driver defines its own modes (drivers/<driver>/roles.ts) as a `RoleBook`: the roles, which
 * calls change something, and what its roles may never do beyond the rules below. Everything else
 * (the limits every role has, a role's view of the server, the settings of the modes in
 * modes.ts, the approvals in mode-approvals.ts, the turns in desk.ts) is the same for both.
 */
import { NeedsApproval, type ApprovalPolicy } from "./approvals.js";
import type { Autonomy } from "./autonomy.js";
import type { McpOptions } from "./mcp.js";
import type { ToolDefinition } from "./tool.js";
import type { TemplateRead } from "./world.js";
import { rulesetNamed, SWITCHES, valueWords, type RulesetNow, type SwitchId } from "./ruleset.js";
import { switchedOffRefusal, TOOLS_UNREAD_REFUSAL, toolsMode, toolsOff, type ToolGroup } from "./agent-tools.js";

/**
 * Who a role may act on, as a rule the service checks before a tool that names a character runs:
 * `anyone`; `test`: only the characters on the test list, and a change must name one; `nobody`:
 * it changes no character at all; `asker`: only the character whose tell started the turn
 * (turns.ts), and nothing at all from outside a turn.
 */
export type ActsOn = "anyone" | "test" | "nobody" | "asker";

/**
 * One of a role's limits in words, and which of two things it is (#468). A **refusal** is what the agent may never do:
 * the service refuses the call, whatever a person would approve (`refusal` below, a driver's `more`, a role's `only`).
 * A **bound** is what it does and how far: who it acts on, what it reads, what waits for a person. A page draws a
 * cross beside the first and a tick beside the second, and guesses neither from the words.
 */
export interface RoleLimit {
  kind: "refusal" | "bound";
  /** One or two whole sentences. A refusal says what is never done; a bound says what is done. */
  text: string;
}
/** A limit that is a refusal: what the agent may never do. */
export const never = (text: string): RoleLimit => ({ kind: "refusal", text });
/** A limit that is a bound: what the agent does, and how far. */
export const within = (text: string): RoleLimit => ({ kind: "bound", text });
/** A role's limits as the agent is told them: every sentence, in the role's order. */
export const limitsText = (role: Pick<Role, "limits">): string => role.limits.map((l) => l.text).join(" ");

/**
 * What is wrong with the limits of these roles as they are written, for each driver's tests (#468): a limit that does
 * not say which it is, one that is not whole sentences, a refusal that does not say what is never done, a bound that
 * opens with what is never done, and a role that names nothing it may never do (the developer aside, which holds every
 * tool) or nothing it does. Empty: every limit of every role says which it is.
 */
export function limitProblems(roles: readonly Role[]): string[] {
  const problems: string[] = [];
  for (const r of roles) {
    for (const l of r.limits) {
      const at = `${r.name}: "${l.text}"`;
      if (l.kind !== "refusal" && l.kind !== "bound") problems.push(`${at} does not say whether it is a refusal or a bound`);
      if (!l.text.trim() || !l.text.endsWith(".")) problems.push(`${at} is not a whole sentence`);
      if (l.kind === "refusal" && !/\b(?:no|never|not|nothing|nobody|cannot|refused)\b/i.test(l.text)) problems.push(`${at} is a refusal that does not say what is never done`);
      if (l.kind === "bound" && /^(?:no|never|nobody|nothing)\b/i.test(l.text)) problems.push(`${at} is a bound that opens with what is never done`);
    }
    if (r.tools !== "all" && !r.limits.some((l) => l.kind === "refusal")) problems.push(`${r.name} names nothing it may never do`);
    if (!r.limits.some((l) => l.kind === "bound")) problems.push(`${r.name} names nothing it does`);
  }
  return problems;
}

export interface Role {
  /** Lower-case; the token variable is SWG_MCP_TOKEN_<NAME in upper case>. */
  name: string;
  /** What people call it. */
  title: string;
  /** One line for people. */
  summary: string;
  /** Who it is for, and what for. */
  purpose: string;
  /** The tools this role is given; "all" for the developer. */
  tools: readonly string[] | "all";
  /** Where read and find may read: the game's data only, or the server's configuration too. */
  reads: "data" | "all";
  /**
   * Of a tool, the values of one argument this role may use; any other is refused. `absent` is
   * the value the tool takes when the argument is left out.
   */
  only?: Readonly<Record<string, { arg: string; values: readonly string[]; absent?: string }>>;
  /**
   * Its limits in words, for people, each saying which it is (`never`, `within`). Each one is code in the driver's
   * `refusal`, or in `only`.
   */
  limits: readonly RoleLimit[];
  /** What waits for a person, until the owner sets another on the Agents page or in the settings file. */
  policy: ApprovalPolicy;
  /**
   * This mode may be set to ask nobody (`none`): the developer and QA only. For any other mode a
   * `none` that was saved or set in the settings file is read as `autonomous` when the mode has a
   * list of what it may do alone, else as `risky`.
   */
  mayAskNobody?: true;
  /**
   * What this mode may do alone at the policy `autonomous`, and how many in a UTC day
   * (autonomy.ts). A mode without it is not offered `autonomous`. It is the role's definition: a
   * page chooses whether to use it, never what it says.
   */
  autonomy?: Autonomy;
  /** Tools of its that are never parked for being a change, when its policy is `all`: its own words to a player. */
  free?: readonly string[];
  /**
   * `ticket`: it changes the game only as a call of a support ticket's approved plan (ticket
   * action=act). Any other changing call of its is refused, whatever its policy: a person approves
   * the plan as a whole, not each call. Its `free` tools are left out.
   */
  changes?: "ticket";
  acts: ActsOn;
  /** `acts` in words, for people. */
  actsText: string;
  /** Names this role had before: a token or a setting under one still means this role. */
  was?: readonly string[];
  /** A starting system prompt for an agent in this role. */
  prompt: string;
  /**
   * This application's runner may answer a name bound to this mode (turns.ts). A player's tell
   * then reaches a model with this role's tools, acting on that player only. Never for a role that
   * holds every tool, code or the database.
   */
  inside?: true;
  /**
   * It gives what it is asked for to the one who asks: never bound to a name everyone may use, or
   * any player could ask it for credits (route.ts, `checkName`).
   */
  forStaff?: true;
  /**
   * This role is the words-only part of another (#326): a name of that mode set to start words only runs as this
   * role. It is on no list (Modes, Agents, Names): no name is bound to it, and nothing on a page names it. Its own
   * key of the configuration still opens it, and only it: it must never become a former name (`was`) of the role
   * it is folded into, or that key would open the whole of that role.
   */
  folded?: string;
}

/** What a role's limits ask of the server around it. */
export interface RoleContext {
  /** The characters QA may change, as the settings stand now. */
  testCharacters(): Promise<readonly string[]> | readonly string[];
  /**
   * Do the game's own quest tables name this item? Undefined when the game cannot be asked: then
   * the item is refused.
   */
  questItem?(name: string, signal?: AbortSignal): Promise<boolean | undefined>;
  /** The places on the planets' own maps, as the game has them. Undefined when they cannot be read. */
  mapPlaces?(signal?: AbortSignal): Promise<ReadonlyArray<{ planet: string; x: number; z: number }> | undefined>;
  /** Does this character's inventory hold this static item now? Undefined when it cannot be told. */
  holds?(player: string, item: string, signal?: AbortSignal): Promise<boolean | undefined>;
  /** What an object template does, read from the game's own files (issue #267). Unset: nothing can be read, and a placement is refused. */
  templateClass?(template: string, signal?: AbortSignal): Promise<TemplateRead>;
  /** A fit refusal in the same words as the catalog, checked before a call can wait for approval. */
  objectFitRefusal?(name: string, use: "place" | "give", signal?: AbortSignal): Promise<string | undefined>;
  /** The ruleset as it stands now (packages/core/ruleset-now.ts). Unset: no switch is held, as before rulesets. */
  rules?(): Promise<RulesetNow> | RulesetNow;
  /**
   * The tool names a person switched off for this mode's agent, as the store holds them now (#427,
   * packages/core/agent-tools-now.ts): empty under every profile but Custom. Unset: none. It throws when the store
   * cannot be read, and the call is then refused: nothing runs on a guess of what a person took away.
   */
  toolsOff?(mode: string): Promise<readonly string[]> | readonly string[];
  /**
   * Is this character on the server's team: an admin of the game, as the game says now (#510)? Undefined when the game
   * cannot say, and the character is then not taken for one. Unset: nobody is, but those a name for the team let in.
   */
  team?(player: string, signal?: AbortSignal): Promise<boolean | undefined> | boolean | undefined;
  /**
   * What a call does that its arguments do not say (#543), read by the driver from its own records before the call is
   * decided: who a story, an actor or a chronicle acts on, whether it puts creatures anyone can fight into the world,
   * what it pays, the story it serves. Undefined: the arguments say all of it. It throws when it cannot be read, and the
   * call is then refused: nothing is decided on a guess.
   */
  callFacts?(tool: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<CallFacts | undefined> | CallFacts | undefined;
  /**
   * The story the game's event that started this turn was about (#543): its own, or the one a scene, a question or a
   * decision it continues belongs to. Undefined: none, or it cannot be read. A staged call in a turn the game started
   * is story work only for this story.
   */
  turnStory?(turn: number, signal?: AbortSignal): Promise<string | undefined> | string | undefined;
}

/**
 * What a call does beyond its arguments (#543, `RoleContext.callFacts`). The service reads it from its own records: a
 * model's words never set it.
 */
export interface CallFacts {
  /** The character it acts on when its arguments name a story or an object instead: a story's, from its plan or its run; an actor's, from its scene. */
  for?: string;
  /** It puts creatures anyone can fight into the world (a story's hunt that spawns them): held as a scene is (`staged`). */
  stages?: boolean;
  /** What it gives, as `RoleBook.gives` says it, read from what it starts: a story whose quests pay is "earned". */
  gives?: boolean | "earned";
  /** The story it serves, as the service has it (an actor's, from the scene that placed it). Unset: its `story` argument. */
  story?: string;
  /** Why it cannot be decided in a turn: the service does not know what it acts on (an actor no scene of its placed). */
  unknown?: string;
  /**
   * It acts on what the game already holds for its character (`for`): a story the server runs, an actor a scene placed
   * (#543). From outside a turn only a person makes such a call: a key that no turn binds has no authority over them.
   */
  existing?: boolean;
  /**
   * It is a request whatever its class (#543): it can complete a quest's task, as chronicle action=advance does (a story
   * restaged on a plain message, or on a scene with nobody to defeat), so it is held by the same rules.
   */
  request?: boolean;
}

export const NO_CONTEXT: RoleContext = { testCharacters: () => [] };

/** One driver's modes: its roles, and the two rules that differ between drivers. */
export interface RoleBook {
  /** Every mode, the developer (the main token) first. */
  modes: readonly Role[];
  /** Does this call change something? Anything not known to be a read counts as a change. */
  changes(tool: string, args: Record<string, unknown>): boolean;
  /**
   * Does this call give a character something (#323)? `true`: credits, an item, experience, a skill, a badge, a quest
   * completed, given by the agent's own call. `"earned"`: what the game's own systems pay for something the character
   * does (a quest written with a reward, a quest of the game granted), #510. The ruleset's "Gifts given because someone
   * asked" holds both in a turn a player asked; "What an agent may give: only what was earned" holds the first alone.
   * Unset: the driver has no tool that gives.
   */
  gives?(tool: string, args: Record<string, unknown>): boolean | "earned";
  /**
   * What this driver's roles may never do beyond the rules every driver has (`refusal` below):
   * asked after a role's `only` and before who it may act on. Undefined when it may.
   */
  more?(role: Role, tool: string, args: Record<string, unknown>, ctx: RoleContext, signal?: AbortSignal): Promise<string | undefined> | string | undefined;
  /** The same tool, held to what this role may read (a role that reads the game's data only). Unset: as it is. */
  reading?(role: Role, tool: ToolDefinition): ToolDefinition;
  /**
   * What a tool is, for the headings of an agent's list of tools on the Rules page (#427, `groupOf` in
   * agent-tools.ts): asked for a tool that is not a gift. `role`: the agent whose list it is, for a tool that is
   * less in one role's hands than in another's (the news, which most roles only read). Undefined: the driver has
   * not said, and a tool that changes nothing whatever its arguments is then a read.
   */
  group?(tool: string, role?: Pick<Role, "name" | "only">): ToolGroup | undefined;
  /**
   * What each tool of the driver's in-game roles does (#510), one table: `CallClass` says what each class means. A tool
   * that changes something and has no class here (or an action of it that has none) is taken for a request, the
   * narrowest; each driver's test fails for a tool of an in-game role with no class. Unset: the driver has none.
   */
  classes?: Readonly<Record<string, ClassSpec>>;
}

/**
 * What a call of an agent reached in game does, which the service decides who may ask for (#510):
 * - `read`: changes nothing in the game.
 * - `request`: done for the character it names because a player asked (move me, heal me, give me, spawn these, a badge,
 *   a quest granted or completed). Held by `forSelf` for the one who asked and `forOthers` for anyone else, and never
 *   made in a turn no player's tell started, nor from outside a turn.
 * - `others`: reaches another character by what it is (a tell to someone): `forOthers` when it names anyone but the asker.
 * - `world`: changes the world for every player (an arc, a world change, a headline, the login message): `forWorld`.
 * - `story`: the game master's own storytelling for the character it names (a quest it writes, words, a window, a
 *   waypoint, a story of the lore started, an actor of a scene directed). Held by who it names, not by `forSelf`.
 * - `staged`: creatures or objects put beside a character (a scene, a prop) by a model's call. Story work in a turn the
 *   game started (it acts on its own character, for the story or scene that woke it); in a turn a player asked, and
 *   with a key outside a turn, a request under the same switch as spawn, whatever story it names (`asCalled`). The
 *   story runner's own staging of an approved step is the service's (`asService`), not a model's call, and is no call
 *   of a role at all.
 */
export type CallClass = "read" | "request" | "others" | "world" | "story" | "staged";
export const CALL_CLASSES: readonly CallClass[] = ["read", "request", "others", "world", "story", "staged"];

/** A tool's class: one for every call, one for each value of an argument (its action), or one read from its arguments. */
export type ClassSpec = CallClass | { arg: string; values: Readonly<Record<string, CallClass>>; absent?: CallClass } | ((args: Record<string, unknown>) => CallClass);

/**
 * What a call is for who may ask (#510, #543): its class in the driver's table, a changing call with none a request, a
 * story that puts creatures anyone can fight into the world `staged` (`facts.stages`), and a `staged` call resolved by
 * the turn it is made in. Story work only in a turn the game started, and only for the story that woke it (`ours`: the
 * call serves the turn's story, as the service has both); in a turn a player asked, outside a turn, and in a game's turn
 * for another story or none, a request: a model names any story it likes, so naming one proves nothing.
 */
export function asCalled(book: Pick<RoleBook, "classes">, tool: string, args: Record<string, unknown>, of: TurnOf | undefined, facts?: CallFacts, ours = false): Exclude<CallClass, "staged"> {
  const kind = classed(book, tool, args, facts);
  if (kind !== "staged") return kind;
  return of !== undefined && !of.asked && ours ? "story" : "request";
}

/**
 * A call's class with what the service read of it (#543): one that can complete a quest's task is a request, as an
 * advance is; a story that stages creatures that fight is held as a scene is.
 */
const classed = (book: Pick<RoleBook, "classes">, tool: string, args: Record<string, unknown>, facts: CallFacts | undefined): CallClass => {
  if (facts?.request) return "request";
  const kind = classOf(book, tool, args) ?? "request";
  return kind === "story" && facts?.stages ? "staged" : kind;
};

/** A call's class in a driver's table; undefined when the tool, or the value of its action, has none. */
export function classOf(book: Pick<RoleBook, "classes">, tool: string, args: Record<string, unknown>): CallClass | undefined {
  const spec = book.classes?.[tool];
  if (spec === undefined) return undefined;
  if (typeof spec === "string") return spec;
  if (typeof spec === "function") return spec(args);
  const v = args[spec.arg];
  if (v === undefined || v === null || v === "") return spec.absent;
  return typeof v === "string" ? spec.values[v] : undefined;
}

/**
 * What is missing from a driver's class table for these tools (#510), for each driver's test: a tool with no class; an
 * enum argument that is neither the one its class reads (its discriminator, whose every value the table names) nor one
 * the driver lists as a value of the call (`parameters`: a planet, a colour, a kind of thing to look up); a value of the
 * discriminator with no class, or one the tool does not have any more; and a call classed `read` that changes something,
 * or one that changes nothing classed otherwise (`samples`: more calls to try, for a class read from the arguments). A
 * new variant of what a tool does fails here until a person gives it a class.
 */
export function classGaps(
  book: Pick<RoleBook, "classes" | "changes">,
  tools: readonly Pick<ToolDefinition, "name" | "parameters">[],
  names: readonly string[],
  parameters: Readonly<Record<string, readonly string[]>> = {},
  samples: Readonly<Record<string, ReadonlyArray<Record<string, unknown>>>> = {},
): { missing: string[]; wrong: string[] } {
  const missing: string[] = [];
  const wrong: string[] = [];
  for (const name of new Set(names)) {
    const spec = book.classes?.[name];
    if (spec === undefined) {
      missing.push(`${name}: no class`);
      continue;
    }
    const props = ((tools.find((t) => t.name === name)?.parameters as { properties?: Record<string, { enum?: unknown[] }> } | undefined)?.properties ?? {}) as Record<string, { enum?: unknown[] }>;
    const enums = Object.entries(props).filter(([, v]) => Array.isArray(v.enum)) as Array<[string, { enum: unknown[] }]>;
    const by = typeof spec === "object" ? spec : undefined;
    for (const [arg, def] of enums) {
      if (parameters[name]?.includes(arg)) continue;
      if (by?.arg !== arg) {
        missing.push(`${name}: its argument ${arg} (${def.enum.join(", ")}) is neither what its class is read from nor a value of the call`);
        continue;
      }
      for (const v of def.enum) if (typeof v !== "string" || !(v in by.values)) missing.push(`${name} ${arg}=${String(v)}: no class`);
    }
    if (by) {
      const has = props[by.arg]?.enum;
      if (!has) missing.push(`${name}: its class is read from ${by.arg}, which has no list of values`);
      else for (const v of Object.keys(by.values)) if (!has.includes(v)) wrong.push(`${name} ${by.arg}=${v} is classed, and the tool has no such value`);
    }
    // each value of the discriminator that has a class (one with none is said above)
    const classed = by ? (props[by.arg]?.enum ?? []).filter((v): v is string => typeof v === "string" && v in by.values) : [];
    const calls: Array<Record<string, unknown>> = [{}, ...classed.map((v) => ({ [by!.arg]: v })), ...(samples[name] ?? [])];
    for (const args of calls) {
      const kind = classOf(book, name, args);
      // a discriminator that is required has no class for no value: the tool refuses that call itself
      if (kind === undefined && by && args[by.arg] === undefined) continue;
      if (kind === undefined || !CALL_CLASSES.includes(kind)) missing.push(`${name} ${JSON.stringify(args)}: no class`);
      else if ((kind === "read") === book.changes(name, args)) wrong.push(`${name} ${JSON.stringify(args)} is ${kind}`);
    }
  }
  return { missing, wrong };
}

/**
 * The turn a call is made in, as only the service says it (desk.ts): the character it is about (`asker`), whether a
 * player's tell started it, or an answer or a decision that continues one (`asked`), and whether the asker is on the
 * team by the name's own list (`team`; the game's admins are asked through `RoleContext.team`). A bare name is a turn
 * a player's tell started.
 */
export interface TurnOf {
  asker: string;
  asked: boolean;
  team?: boolean;
  /** The turn's number: the story the game's event that started it was about is read by it (`RoleContext.turnStory`). */
  turn?: number;
}

/** The role name the activity log gives the operator's own calls. */
export const OPERATOR_ROLE = "operator";

/** The main token's role, in every driver. */
export const DEVELOPER_NAME = "developer";

/** A role by its name, or by a name it had before. */
export function roleIn(book: Pick<RoleBook, "modes">, name: string): Role | undefined {
  return book.modes.find((r) => r.name === name) ?? book.modes.find((r) => r.was?.includes(name));
}

/**
 * For a mode whose key is as good as a shell on the host: it holds every tool, or one the web
 * application never runs (`blocked`, the driver's OPERATOR_BLOCKED: code in the game, QA commands,
 * a restart). The variable of the configuration that sets its key; undefined for any other mode.
 * The web application makes such a key only with its password asked again (#277).
 */
export function hostKeyVariable(book: Pick<RoleBook, "modes">, blocked: Readonly<Record<string, string>>, name: string): string | undefined {
  const role = roleIn(book, name);
  if (!role) return undefined;
  return role.tools === "all" || role.tools.some((t) => t in blocked) ? tokenVariable(role.name) : undefined;
}

/** The names a role's rows carry in the log and the approvals: its own, and the ones it had before. */
export function namesIn(book: Pick<RoleBook, "modes">, role: string): string[] {
  const r = roleIn(book, role);
  return r ? [r.name, ...(r.was ?? [])] : [role];
}

/** The modes this application's runner may run a turn as: those a name is bound to, and their words-only roles. */
export const insideModes = (book: Pick<RoleBook, "modes">): string[] => book.modes.filter((r) => r.inside).map((r) => r.name);

/** The modes a person sees and binds a name to: every mode but a words-only part of another (#326). */
export const listedModes = (book: Pick<RoleBook, "modes">): Role[] => book.modes.filter((r) => !r.folded);

/** The modes that have a words-only role, and that role (#326): `{ gamemaster: "narrator" }` on swg-source. */
export const wordsRoles = (book: Pick<RoleBook, "modes">): Record<string, string> => Object.fromEntries(book.modes.filter((r) => r.folded && r.inside).map((r) => [r.folded as string, r.name]));

/** The environment variable a role's token is set with. */
export const tokenVariable = (name: string) => (name === DEVELOPER_NAME ? "SWG_MCP_TOKEN" : `SWG_MCP_TOKEN_${name.toUpperCase()}`);

/**
 * The tokens of a driver's roles other than the developer's, as `read` finds them by role name. A
 * token set under a name a role had before opens the role that replaced it, and `notes` says so
 * for the log: a running server does not break on the rename, and its owner is told what to change.
 */
export function roleTokensIn(book: Pick<RoleBook, "modes">, read: (name: string) => string | undefined): { tokens: Array<{ role: Role; token: string; as?: string }>; notes: string[] } {
  const tokens: Array<{ role: Role; token: string; as?: string }> = [];
  const notes: string[] = [];
  for (const role of book.modes.filter((r) => r.name !== DEVELOPER_NAME)) {
    for (const name of [role.name, ...(role.was ?? [])]) {
      const token = read(name);
      if (!token) continue;
      if (name === role.name) tokens.push({ role, token });
      else {
        tokens.push({ role, token, as: tokenVariable(name) });
        notes.push(`${tokenVariable(name)} is an old name: its token now opens the ${role.name} role (${role.summary}) Rename it to ${tokenVariable(role.name)}; the old name stops working in the release after this one.`);
      }
    }
  }
  return { tokens, notes };
}

export function holds(role: Role, tool: string): boolean {
  return role.tools === "all" || role.tools.includes(tool);
}

/**
 * The arguments that name a character a tool acts on. Every tool of every driver uses one of
 * these; a tool that named a character any other way would slip past a role's target rule.
 */
export const PLAYER_ARGS = ["player", "to", "target"] as const;

/** The characters a call names, lower case, without repeats. */
export function playersNamed(args: Record<string, unknown>): string[] {
  const out = new Set<string>();
  for (const key of PLAYER_ARGS) {
    const v = args[key];
    if (typeof v === "string" && v.trim()) out.add(v.trim().toLowerCase());
  }
  return [...out];
}

const listed = (names: readonly string[]) => (names.length ? names.join(", ") : "nobody yet");

/**
 * Why this role may not make this call; undefined when it may. Checked for every call of a role
 * before its approval policy and before the tool: an approval cannot get a call past it, because
 * the approved call is run through here again. `planned`: the call is the next call of a support
 * ticket's approved plan (or is being checked as a call of a plan that is being written).
 * `turn`: the turn of this application's runner the call is made in (`TurnOf`); only a turn's token sets it.
 * `person`: a person stands behind this run (the operator, or whoever approved the parked call).
 *
 * It throws `NeedsApproval` for a call outside a turn that acts on what the game holds for a character (#543): a story
 * the server runs, an actor a scene placed. A person decides it; no key decides it alone.
 */
export async function refusal(
  book: RoleBook,
  role: Role,
  tool: string,
  args: Record<string, unknown>,
  ctx: RoleContext = NO_CONTEXT,
  signal?: AbortSignal,
  planned = false,
  turn?: string | TurnOf,
  person?: string,
): Promise<string | undefined> {
  const of: TurnOf | undefined = typeof turn === "string" ? { asker: turn, asked: true } : turn;
  const only = role.only?.[tool];
  if (only) {
    const given = args[only.arg] === undefined || args[only.arg] === null || args[only.arg] === "" ? only.absent : args[only.arg];
    if (typeof given !== "string" || !only.values.includes(given)) {
      return `the ${role.name} role uses ${tool} with ${only.arg}=${only.values.join(", ")} only${typeof given === "string" ? `; ${only.arg}=${given} is not this role's, and no approval changes that` : ""}`;
    }
  }
  const more = await book.more?.(role, tool, args, ctx, signal);
  if (more !== undefined) return more;
  const changes = book.changes(tool, args);
  // What the call does beyond its arguments (#543): who a story, an actor or a chronicle acts on, what it stages and
  // pays. Read for every role but the developer's own key (mode-approvals.ts holds that one), and for any call in a turn.
  let facts: CallFacts | undefined;
  if (ctx.callFacts && changes && (of !== undefined || role.tools !== "all")) {
    try {
      facts = await ctx.callFacts(tool, args, signal);
    } catch (e) {
      return `what ${tool} acts on cannot be read now (${e instanceof Error ? e.message : String(e)}): nothing was done`;
    }
  }
  // A key that no turn binds acts on no character's running story or placed actor by itself (#543): the character it acts
  // on is the one the service read, whatever the arguments name, and a person decides. A role that keeps only a story's
  // notes (`group` "reads") is refused by the tool itself.
  // An actor whose placement the service does not know is held so too: whom it acts on is not known.
  if (of === undefined && !planned && person === undefined && (facts?.existing || facts?.unknown !== undefined) && role.tools !== "all" && book.group?.(tool, role) !== "reads") {
    const what = `${tool}${typeof args.action === "string" ? ` action=${args.action}` : typeof args.do === "string" ? ` do=${args.do}` : ""}`;
    const on = facts.unknown !== undefined ? `: ${facts.unknown}` : ` acts on ${facts.for ?? "a character"}${facts.story ? ` (story ${facts.story})` : ""}`;
    throw new NeedsApproval(`${what}${on}, and it came from outside a turn of the game or of a player's tell: the ${role.name} role does that only in a turn that is for the character it acts on, or with a person behind it`);
  }
  const ruled = await givingRefusal(book, role, tool, args, ctx, planned, of, facts);
  if (ruled !== undefined) return ruled;
  // A role that works through tickets: a change is made as a call of an approved plan, or not at all.
  // `planned` is said by the service alone, when it makes the next call of a ticket's approved plan.
  if (role.changes === "ticket" && !planned && tool !== "ticket" && !role.free?.includes(tool) && changes) {
    return `the ${role.name} role changes the game only through a ticket, and this call is not the next call of a ticket's approved plan: nothing was done, and it is not kept for approval. Open a ticket (ticket action=open), verify by reading, and write this call into the plan (action=plan); when a person has approved the plan, ticket action=act makes it`;
  }
  // A role for the one who asks (Core3's Game master): nothing from outside a turn a player's tell started, a change names
  // the asker, and nobody else, whatever the Rules say of another player (#510): it does what the team asks for themselves.
  if (role.acts === "asker" && changes) {
    if (of === undefined || !of.asked) return `the ${role.name} role acts only for the member of the team who asked in game, in a turn their tell started: this call came from outside one, and nothing was done`;
    const named = [...new Set([...playersNamed(args), ...(facts?.for ? [facts.for.trim().toLowerCase()] : [])])];
    if (!named.length) return `the ${role.name} role acts on ${of.asker}, who asked, and this call names no character: give ${of.asker} as the player`;
    const others = named.filter((n) => n !== of.asker);
    if (others.length) return `this turn was started by ${of.asker}, and the ${role.name} role acts on ${of.asker} only: ${tool} for ${others.join(", ")} is refused, whatever the Rules say of another player, and not kept for approval`;
  }
  // A call made in a turn of this application's runner is held by what it does and who it touches (#510): the player
  // who asked, another player, or everyone. Only a turn's token sets the turn. The ticket tool holds it for tickets.
  if (of !== undefined && tool !== "ticket" && changes) {
    const touched = await touchRefusal(book, role, tool, args, ctx, of, planned, facts, signal);
    if (touched !== undefined) return touched;
  }
  // A request is made for the player who asked in game, in a turn: never from outside one (#510). The developer holds
  // every tool and QA changes test characters; a ticket's planned call is a person's approval.
  // A staged call (a scene, a prop, a story that spawns a hunt) is a request here too.
  if (of === undefined && !planned && role.inside && role.tools !== "all" && changes && asCalled(book, tool, args, of, facts) === "request") {
    return `${tool} is a request a player makes for a character, and the ${role.name} role makes one only for the player who asked in game, in a turn their tell started: this call came from outside one, and nothing was done`;
  }
  // Who it may act on. Reads are for everyone a role's tools can read.
  if ((role.acts === "test" || role.acts === "nobody") && changes) {
    const who = playersNamed(args);
    if (role.acts === "nobody") return who.length ? `the ${role.name} role changes no character: ${tool} for ${who.join(", ")} is not this role's` : undefined;
    const test = (await ctx.testCharacters()).map((n) => n.toLowerCase());
    if (!who.length) return `the ${role.name} role changes test characters only, and this call names no character: give the test character it is for (the test list: ${listed(test)})`;
    const others = who.filter((n) => !test.includes(n));
    if (others.length) return `the ${role.name} role changes test characters only: ${others.join(", ")} ${others.length === 1 ? "is" : "are"} not on the test list (${listed(test)}). It is refused, not kept for approval; a person adds a test character on the Rules page`;
  }
  return undefined;
}

/** A switch of the ruleset as a refusal names it: `the rule "What a player may ask for themselves" (Nobody) of this server's ruleset (Official)`. */
export function ruleNamed(rules: Pick<RulesetNow, "ruleset" | "switches">, id: SwitchId): string {
  const def = SWITCHES.find((s) => s.id === id);
  return `the rule "${def?.title ?? id}" (${valueWords(id, rules.switches[id]).label}) of ${rulesetNamed(rules)}`;
}

/**
 * What a call in a turn does and who it touches, and whether the ruleset lets it be done (#510). The call's class is
 * the driver's table (`classOf`; a changing call with none is a request).
 *
 * A turn the game or the clock started (`asked` false: a scene's moment or a quest's report)
 * was asked for by nobody: it acts on its character alone, makes no request, and stages what its story needs.
 *
 * A turn a player's tell started (or an answer or a decision that continues one): another player named is `forOthers`;
 * a change for everyone is `forWorld`; a request for the asker alone is `forSelf` (a `staged` call is one: `asCalled`).
 * `forSelf` is checked on every call, also for a role that does nothing but requests (`forStaff`, whose tells are
 * routed by the same switch): a queued turn or a parked approval is held to the rule as it is when the call runs, not
 * as it was when the tell was routed. "The team" is a player on the told name's
 * own list (`team`), or one the game says is an admin now (`ctx.team`); never what a name's access is. With no ruleset to
 * read (a test of the roles alone) another player is refused and the rest is allowed, as before rulesets. A call of a
 * support ticket's approved plan (`planned`) is held to the first two, not to who may ask for themselves.
 */
async function touchRefusal(book: RoleBook, role: Role, tool: string, args: Record<string, unknown>, ctx: RoleContext, of: TurnOf, planned: boolean, facts: CallFacts | undefined, signal?: AbortSignal): Promise<string | undefined> {
  const asker = of.asker;
  if (facts?.unknown) return `${facts.unknown}: who it acts on cannot be held, so it is refused, and not kept for approval`;
  const staged = classed(book, tool, args, facts) === "staged";
  // A staged call in a turn the game started is story work for the story that woke it, and for no other (#543).
  let ours = false;
  let woke: string | undefined;
  let serves: string | undefined;
  if (staged && !of.asked) {
    woke = of.turn !== undefined ? await Promise.resolve(ctx.turnStory?.(of.turn, signal)).catch(() => undefined) : undefined;
    serves = facts?.story ?? (typeof args.story === "string" && args.story.trim() ? args.story.trim() : undefined);
    ours = woke !== undefined && serves !== undefined && serves === woke;
  }
  const kind = asCalled(book, tool, args, of, facts, ours);
  // who it acts on: the characters it names, and the one its story, actor or quest is for (#543)
  const named = [...new Set([...playersNamed(args), ...(facts?.for ? [facts.for.trim().toLowerCase()] : [])])];
  const others = named.filter((n) => n !== asker);
  const what = `${tool}${typeof args.action === "string" ? ` action=${args.action}` : typeof args.do === "string" ? ` do=${args.do}` : ""}`;
  if (!of.asked) {
    if (others.length) return `this turn was started by the game about ${asker}, not by a player's tell: it acts on ${asker} only, and ${tool} for ${others.join(", ")} is refused, and not kept for approval`;
    if (kind === "request" && !planned) {
      const why = staged
        ? woke
          ? `it puts something into the world, which a turn the game started does only for the story that woke it (${woke}), and this call ${serves ? `is for ${serves}` : "is for no story of it"}`
          : "it puts something into the world, which a turn the game started does only for the story that woke it, and this turn was woken by none"
        : `this turn was started by the game about ${asker}, not by a tell of theirs: nobody asked`;
      return staged
        ? `${what} is a request a player makes for a character unless it is story work: ${why}. It is refused, and not kept for approval`
        : `${what} is a request a player makes for a character, and ${why}, so it is refused, and not kept for approval`;
    }
    return undefined;
  }
  const rules = ctx.rules ? await ctx.rules() : undefined;
  const value = (id: "forSelf" | "forOthers" | "forWorld"): string => rules?.switches[id] ?? (id === "forOthers" ? "nobody" : "everyone");
  // with no ruleset to read, only the rule of before rulesets refuses: another player is never touched
  const rule = (id: "forSelf" | "forOthers" | "forWorld") => (rules ? ruleNamed(rules, id) : "the rule that an agent asked by a player acts on that player only");
  let team: Promise<boolean | undefined> | undefined;
  const onTeam = () => team ??= askerOnTeam(ctx, of, rules, signal);
  /** Why the asker may not ask for what this switch holds; undefined when they may. */
  const may = async (id: "forSelf" | "forOthers" | "forWorld"): Promise<string | undefined> => {
    const v = value(id);
    if (v === "everyone") return undefined;
    if (v === "nobody") return `${rule(id)} lets nobody ask for it`;
    const is = await onTeam();
    if (is) return undefined;
    return `${rule(id)} lets the team alone ask for it, and ${is === false ? `${asker} is not on the team` : `the game could not confirm that ${asker} is on the team`}`;
  };
  if (others.length) {
    const why = await may("forOthers");
    // the words of the rule before #510 stay at the head: "it acts on the asker only"
    if (why !== undefined) return `this turn was started by ${asker}, and it acts on ${asker} only: ${tool} for ${others.join(", ")} touches another player, and ${why}. It is refused, and not kept for approval`;
  }
  if (kind === "world") {
    const why = await may("forWorld");
    if (why !== undefined) return `${what} touches everyone, and ${why}: this turn was started by ${asker}. It is refused, and not kept for approval`;
  }
  // a call of a ticket's approved plan is a person's: who may ask for themselves does not hold it
  if (planned) return undefined;
  if (kind === "request") {
    if (!named.length) return `${tool} is a request for a character, and this call names none: give ${asker}, who asked, as the player`;
    if (!others.length) {
      const why = await may("forSelf");
      const as = facts?.stages
        ? ", because the story spawns creatures anyone can fight, as spawn does"
        : staged
          ? ", because it puts something beside them in a turn they asked for, whatever story it names"
          : "";
      if (why !== undefined) return `${what} for ${asker} is a request for themselves${as}, and ${why}. It is refused, and not kept for approval`;
    }
  }
  return undefined;
}

function askerOnTeam(ctx: RoleContext, of: TurnOf, rules: RulesetNow | undefined, signal?: AbortSignal): Promise<boolean | undefined> {
  // In Testing a tell name's list grants access to that name. Requests reserved to the team require a game admin.
  if (of.team && rules?.ruleset !== "testing") return Promise.resolve(true);
  return Promise.resolve(ctx.team?.(of.asker, signal)).catch(() => undefined);
}

/**
 * What the ruleset allows for the asker of a Game master turn, by who a request affects (#511): the asker, another player,
 * everyone; read with the same switches and the same "on the team" as `touchRefusal`, which holds them on every call.
 * Other limits still apply. A role that acts on the asker alone (Core3's Game master) never touches another player.
 */
async function turnLimitsText(role: Role, ctx: RoleContext, turn?: TurnOf): Promise<string | undefined> {
  if (!turn || (role.name !== "gamemaster" && !role.forStaff) || !ctx.rules) return undefined;
  if (!turn.asked) return "This turn was started by the game. It cannot do requests for the player.";
  const rules = await ctx.rules();
  let team: boolean | undefined;
  const may = async (id: "forSelf" | "forOthers" | "forWorld"): Promise<boolean> => {
    const v = rules.switches[id];
    if (v === "team") team ??= (await askerOnTeam(ctx, turn, rules)) === true;
    return v === "everyone" || (v === "team" && team === true);
  };
  const self = (await may("forSelf")) ? "requests for the asker are allowed" : "requests for the asker are refused (including spawn)";
  const others = role.acts !== "asker" && (await may("forOthers")) ? "requests that touch another player are allowed (a protected character waits for a person)" : "requests that touch another player are refused";
  const world = role.forStaff ? "" : (await may("forWorld")) ? "; changes for everyone are allowed" : "; changes for everyone (an arc, a world change, a headline) are refused";
  const gift = rules.switches.askedGifts === "never"
    ? role.forStaff ? "gifts are refused" : "gifts and rewards attached to written quests are refused"
    : role.forStaff ? "gifts may be given within your other limits" : "written quests may include rewards within your other limits";
  return `In this turn under ${rulesetNamed(rules)}, ${self}; ${others}${world}. Under its reward rule, ${gift}.`;
}

/**
 * What the ruleset says about a call that gives (#323, #510): under "gifts given because someone asked: never", nothing
 * in a turn a player asked, neither a gift nor a quest that pays (`gives` "earned"); under "what an agent may give: only
 * what was earned", nothing outside what the game's own systems pay (a quest's own reward, an arc's payout, a ticket's
 * approved plan). The developer's grant is a grant by hand, held by the gift keeper (gifts.ts) and the code switch; QA
 * gives to test characters only, who are exempt.
 */
async function givingRefusal(book: RoleBook, role: Role, tool: string, args: Record<string, unknown>, ctx: RoleContext, planned: boolean, of?: TurnOf, facts?: CallFacts): Promise<string | undefined> {
  // what it starts pays, as the service read it (#543: a story whose quests name rewards), or what its arguments say
  const gives = facts?.gives || book.gives?.(tool, args);
  if (planned || !gives || role.name === DEVELOPER_NAME || role.acts === "test" || !ctx.rules) return undefined;
  const rules = await ctx.rules();
  if (of?.asked && rules.switches.askedGifts === "never") {
    const what = gives === "earned" ? `${tool}${typeof args.action === "string" ? ` action=${args.action}` : ""} pays what the game pays for it, and ` : "";
    return `${rulesetNamed(rules)} gives nothing because it was asked: credits, items, experience and skills come from what a player does. ${what}${tool} for ${of.asker} is refused, and not kept for approval`;
  }
  if (gives === true && rules.switches.agentGives === "earned") {
    return `${rulesetNamed(rules)} gives only what was earned: credits, items, experience and skills come from what a player does, through a quest's own reward, an arc's payout or a ticket's approved plan. ${tool} by the ${role.name} role is refused, and not kept for approval`;
  }
  return undefined;
}

/**
 * The server as one role sees it: its tools, its limits, its prompt, and a first line saying what it is.
 *
 * A tool a person switched off for the role's agent (#427, agent-tools.ts) is read from the store for every request
 * and every call, through `ctx.toolsOff`, and held twice. `offered` leaves it out of the tools a client lists and
 * of "Your tools are …", so the agent is never told about it. `limits` refuses a call to it before the approval
 * policy: a client with an old list, a ticket's plan and an approval parked before the change all come through
 * there. `tools` itself keeps every tool of the role, so that such a call is answered with the sentence and not
 * with "unknown tool".
 */
export function roleView(book: RoleBook, base: McpOptions, role: Role, ctx: RoleContext = NO_CONTEXT): McpOptions {
  if (role.tools === "all") return { ...base, role: role.name };
  const mine = role.tools;
  const tools = base.tools.filter((t) => mine.includes(t.name)).map((t) => book.reading?.(role, t) ?? t);
  const missing = mine.filter((n) => !base.tools.some((t) => t.name === n));
  if (missing.length) throw new Error(`role ${role.name} names tools this server does not have: ${missing.join(", ")}`);
  const prompt = { name: "system_prompt", description: `A starting system prompt for an agent in the ${role.name} role. Replace the <…> parts with your server's names.`, text: role.prompt };
  /** The tools of this role that are switched off now; it throws when that cannot be read. */
  const offNow = async (): Promise<readonly string[]> => (ctx.toolsOff ? toolsOff(role, await ctx.toolsOff(toolsMode(role))) : []);
  // With a tool switched off, the role's own prompt and the guides may still name it: the agent is told that what is
  // not in its list is not its, without being told which tool a person took away.
  const instructionsFor = (listed: readonly ToolDefinition[]) =>
    [
      `You are connected in the ${role.name} role: ${role.summary}`,
      listed.length === tools.length
        ? `Your tools are ${listed.map((t) => t.name).join(", ")}. Other tools named in the rules and guides below belong to other roles and do not exist for you: do not try to call them; say that it is another role's job.`
        : `Your tools are ${listed.map((t) => t.name).join(", ")}. Other tools named in the rules and guides below belong to other roles, or are switched off on this server, and do not exist for you: do not try to call them; say that it is not yours to do here.`,
      `Your limits, which this server enforces: ${limitsText(role)} Who you may act on: ${role.actsText}`,
      "",
      base.instructions ?? "",
    ].join("\n");
  return {
    ...base,
    name: `${base.name} [${role.name}]`,
    role: role.name,
    tools,
    limits: async (tool, args, signal, by) => {
      let off: readonly string[];
      try {
        off = await offNow();
      } catch {
        return TOOLS_UNREAD_REFUSAL;
      }
      if (off.includes(tool)) return switchedOffRefusal(tool);
      return refusal(book, role, tool, args, ctx, signal, by?.ticket !== undefined, by?.asker !== undefined ? { asker: by.asker, asked: by.asked === true, ...(by.team ? { team: true } : {}), ...(by.turn !== undefined ? { turn: by.turn } : {}) } : undefined, by?.person);
    },
    // What cannot be read is not guessed: the whole list is told, and `limits` refuses every call until it can be.
    offered: async (turn) => {
      const off = await offNow().catch(() => [] as readonly string[]);
      const turnLimits = await turnLimitsText(role, ctx, turn);
      if (!off.length && !turnLimits) return undefined;
      const listed = off.length ? tools.filter((t) => !off.includes(t.name)) : tools;
      return { tools: listed, instructions: instructionsFor(listed), ...(turnLimits ? { turnLimits } : {}) };
    },
    instructions: instructionsFor(tools),
    prompts: [prompt],
    resources: (base.resources ?? []).map((r) => (r.uri === "swg://prompts/system" ? { ...r, text: role.prompt, description: prompt.description } : r)),
  };
}
