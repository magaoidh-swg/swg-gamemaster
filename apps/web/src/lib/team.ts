// The Agents pages' rules, without React (#328, #425, #510): which agents each shows (the in-game agents, the
// external ones, as the service says) and in what order, which tab an address opens, which names are each
// agent's and which of them the game hands over, the model each agent's turns run on, the part of the ruleset
// that holds each, when each last answered, which of an agent's limits is a refusal, and the Model use page's
// lines added up by agent. No imports of the application's but types, so it is tested as it is
// (packages/web/team.test.ts).

/** The In-game agents page's address. */
export const AGENTS_PAGE = "/agents";
/** The External agents page's address (#510). */
export const EXTERNAL_PAGE = "/agents/external";

/** The two Agents pages (#510): the agents players reach in game by a tell, and the ones that work outside it. */
export type AgentGroup = "in-game" | "external";

/**
 * The agents of the Agents pages, in the order of their tabs, with the title a person reads; which page each is on is
 * the service's word (`inGame`). The Game Master is the one agent a player tells for requests and stories (#510):
 * Core3's has the mode id staff, which was the Sandbox's.
 */
export const TEAM: ReadonlyArray<{ role: string; title: string }> = [
  { role: "support", title: "Support" },
  { role: "gamemaster", title: "Game Master" },
  { role: "staff", title: "Game Master" },
  { role: "author", title: "Writer" },
];

/** An agent as the Agents page needs it. */
export interface TeamAgentLike {
  id: string;
  name: string;
  /** The mode of an agent the product defines. */
  defined?: string;
  runs?: "here" | "outside";
  revoked?: string;
  /** Players reach it in game (the service's word, #510): it is on the In-game agents page, and any other on External agents. */
  inGame?: boolean;
}

/** The group of an agent, as the service says it (#510). */
export function groupOf(a: Pick<TeamAgentLike, "inGame">): AgentGroup {
  return a.inGame ? "in-game" : "external";
}

/**
 * The agents of one of this server's Agents pages (#510): the product's own that run in this application, of that group,
 * in the order of its tabs; with no group, both. The Tester and Developer keys are on Connect a coding agent; the hidden
 * ones (the narrator, the reviewer) are never listed.
 */
export function teamAgents<T extends TeamAgentLike>(agents: readonly T[], group?: AgentGroup): T[] {
  const at = (a: T) => {
    const i = TEAM.findIndex((t) => t.role === a.defined);
    return i < 0 ? TEAM.length : i;
  };
  return agents.filter((a) => a.defined !== undefined && a.runs === "here" && !a.revoked && (group === undefined || groupOf(a) === group)).sort((a, b) => at(a) - at(b));
}

/** The modes whose settings are on Connect a coding agent: its two keys. */
const ON_CONNECT = ["qa", "developer"];

/**
 * Where a mode's settings are (#510): the Tester's and the Developer's keys on Connect a coding agent, the reviewer's
 * switch beside Review feedback, an agent players reach in game (`inGame`, the service's word) on In-game agents, any
 * other on External agents.
 */
export function agentAddress(role: string, inGame: boolean | undefined): string {
  if (ON_CONNECT.includes(role)) return `/connect#${role}`;
  if (role === "reviewer") return "/feedback";
  return `${inGame ? AGENTS_PAGE : EXTERNAL_PAGE}#${encodeURIComponent(role)}`;
}

/** The title of an agent on the Agents page: the page's own, else the agent's name. */
export const teamTitle = (role: string, name?: string): string => TEAM.find((t) => t.role === role)?.title ?? name ?? role;

/**
 * Every role id as the pages name it (#330): the agents by their title on the Agents pages, and what the others are to a
 * person. The ids stay in the store, the log and the keys; a page never shows one. staff is the Game Master: Core3's
 * Game Master has that id, which was the Sandbox's (#510).
 */
export const ROLE_WORDS: Readonly<Record<string, string>> = {
  support: "Support",
  gamemaster: "Game Master",
  narrator: "Game Master (words only)",
  staff: "Game Master",
  author: "Writer",
  reviewer: "Review feedback",
  qa: "Tester key",
  developer: "Developer key",
};

/** A role id as a page names it: its word, else the name the server gave, else the id. */
export const roleWord = (role: string, name?: string): string => ROLE_WORDS[role] ?? name ?? role;

const ROLE_NAMED: Readonly<Record<string, string>> = { support: "Support", gamemaster: "the Game Master", narrator: "the Game Master", staff: "the Game Master", author: "the Writer", reviewer: "Review feedback", qa: "the Tester key", developer: "the Developer key" };

/** The agent's name in an action or password prompt. */
export const agentNamed = (role: string): string => ROLE_NAMED[role] ?? role;

/** The names of one agent: those bound to its role, in name order. */
export function namesOf<T extends { name: string; mode: string }>(names: readonly T[], role: string): T[] {
  return names.filter((n) => n.mode === role).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The agent a turn belongs to, by role id, as the service decides it (`agentModeOf` in packages/core/desk.ts): its name's
 * role; for a turn whose name is gone, the role it ran as, read back from a words-only role to its agent (#326).
 */
export function turnAgent(turn: { name: string; mode: string }, names: ReadonlyArray<{ name: string; mode: string }>, words: Readonly<Record<string, string>> = {}): string {
  const named = names.find((n) => n.name.toLowerCase() === turn.name.toLowerCase());
  if (named) return named.mode;
  return Object.entries(words).find(([, role]) => role === turn.mode)?.[0] ?? turn.mode;
}

/** When an agent last answered a player: its newest turn that ended done; undefined when none is among those read. */
export function lastAnswered(
  turns: ReadonlyArray<{ name: string; mode: string; state: string; ended?: string }>,
  names: ReadonlyArray<{ name: string; mode: string }>,
  words: Readonly<Record<string, string>>,
  role: string,
): string | undefined {
  return turns
    .filter((t) => t.state === "done" && t.ended && turnAgent(t, names, words) === role)
    .map((t) => t.ended as string)
    .sort()
    .at(-1);
}

/** The model of one agent as the Studio service says it (`agents` of /studio/settings). */
export interface AgentModel {
  role: string;
  /** Chosen for the agent itself; else the job "Answering a player in game"'s, which its turns use. */
  own: boolean;
  provider: string;
  model: string;
  effort: string;
  ready: boolean;
  problem?: string | null;
  warning?: string | null;
  recommended?: { provider: string; model: string; effort: string } | null;
  priced?: boolean;
}

/** The job "Answering a player in game" as the Studio service says it, enough to stand for an agent with no model of its own. */
export interface AnswerJob {
  provider: string;
  model: string;
  effort: string;
  ready: boolean;
  problem?: string | null;
  warning?: string | null;
  priced?: boolean;
}

/**
 * The model an agent's turns run on: its own, else the answer job's. A Studio older than a model for each agent lists no
 * agents: every agent is the job's then. Undefined when the Studio service does not answer, or has no answer job on this stack.
 */
export function modelOf(role: string, agents: readonly AgentModel[] | undefined, answer: AnswerJob | undefined): AgentModel | undefined {
  const own = agents?.find((a) => a.role === role);
  if (own) return own;
  if (!answer) return undefined;
  return { role, own: false, provider: answer.provider, model: answer.model, effort: answer.effort, ready: answer.ready, problem: answer.problem ?? null, warning: answer.warning ?? null, priced: answer.priced ?? false };
}

/** Whether the agent's turns already run on the model recommended for it, its own or the job's it follows: nothing is recommended then. */
export const runsRecommended = (m: AgentModel): boolean => Boolean(m.recommended && m.recommended.provider === m.provider && m.recommended.model === m.model && m.recommended.effort === m.effort);

/**
 * The switches of the ruleset that hold an agent, by its role: what its card shows as the ruleset's part. The Game Master
 * is held by who a request touches (#510): the one who asks, another player, everyone.
 */
const RULES_OF: Readonly<Record<string, readonly string[]>> = {
  support: ["askedGifts", "agentGives", "adminLevel"],
  gamemaster: ["forSelf", "forOthers", "forWorld", "askedGifts", "agentGives", "adminLevel", "rehearsals"],
  staff: ["forSelf", "forOthers", "askedGifts", "agentGives"],
};

/** The ruleset's part of an agent: each switch that holds it, with the value it has on this server and what that means. */
export function rulesFor(
  role: string,
  view: { switches: ReadonlyArray<{ id: string; title: string; value: string; values: ReadonlyArray<{ value: string; label: string; means: string }> }> } | undefined,
): Array<{ id: string; title: string; label: string; means: string }> {
  if (!view) return [];
  return (RULES_OF[role] ?? []).flatMap((id) => {
    const s = view.switches.find((x) => x.id === id);
    if (!s) return [];
    const v = s.values.find((x) => x.value === s.value);
    return [{ id, title: s.title, label: v?.label ?? s.value, means: v?.means ?? "" }];
  });
}

/** One line of the Model use page (the Studio service's `Line`). */
export interface UseLineLike {
  key: string;
  label: string;
  calls: number;
  failures: number;
  requests: number;
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
  seconds: number;
  cost: number | null;
  priced: "known" | "part" | "unknown" | "free";
  unpriced_calls: number;
}

/** The prefix of the model calls of a scenario run (issue #144): never an agent's. */
const SCENARIO = "scenario: ";

/**
 * The runner's model use added up by agent (#328): the Studio service keeps each turn's name, and a name's agent is read from the
 * names. A name that is gone is its own line, "no longer a name here"; a scenario run is not an agent's.
 */
export function byAgent(lines: readonly UseLineLike[], names: ReadonlyArray<{ name: string; mode: string }>, title: (role: string) => string): UseLineLike[] {
  const out = new Map<string, UseLineLike & { free: number }>();
  for (const line of lines) {
    if (line.key.startsWith(SCENARIO)) continue;
    const named = names.find((n) => n.name.toLowerCase() === line.key.toLowerCase());
    const key = named?.mode ?? "";
    const sum = out.get(key) ?? { key: key || "gone", label: key ? title(key) : "Names no longer on this server", calls: 0, failures: 0, requests: 0, input: 0, output: 0, cache_read: 0, cache_write: 0, seconds: 0, cost: null, priced: "known", unpriced_calls: 0, free: 0 };
    sum.calls += line.calls;
    sum.failures += line.failures;
    sum.requests += line.requests;
    sum.input += line.input;
    sum.output += line.output;
    sum.cache_read += line.cache_read;
    sum.cache_write += line.cache_write;
    sum.seconds = Math.round((sum.seconds + line.seconds) * 10) / 10;
    sum.unpriced_calls += line.unpriced_calls;
    if (line.cost !== null) sum.cost = (sum.cost ?? 0) + line.cost;
    if (line.priced === "free") sum.free += line.calls;
    out.set(key, sum);
  }
  return [...out.values()]
    .map(({ free, ...s }) => ({
      ...s,
      cost: s.cost === null ? null : Math.round(s.cost * 10_000) / 10_000,
      priced: (!s.calls ? "known" : s.unpriced_calls === s.calls ? "unknown" : s.unpriced_calls ? "part" : free === s.calls ? "free" : "known") as UseLineLike["priced"],
    }))
    .sort((a, b) => b.calls - a.calls);
}

/** A line of the runner's model use by in-game name and model, as the Studio service adds it up (#363). */
export interface NameModelLineLike extends UseLineLike {
  name: string;
  provider: string;
  model: string;
}

/** A row of "By agent answered in game" with its model (#363): the agent's title, and the model as "provider model". */
export interface AgentModelLine extends UseLineLike {
  agent: string;
  model: string;
}

/**
 * The runner's model use added up by agent and model (#363): one row for each model an agent answered on, so an agent
 * given a model of its own on the Agents page shows its turns there, and one that changed model in the period has a row
 * for each. The agents come in the order of their runs, each agent's models together, most runs first.
 */
export function byAgentAndModel(lines: readonly NameModelLineLike[], names: ReadonlyArray<{ name: string; mode: string }>, title: (role: string) => string): AgentModelLine[] {
  const groups = new Map<string, NameModelLineLike[]>();
  for (const line of lines) {
    if (line.name.startsWith(SCENARIO)) continue;
    const mode = names.find((n) => n.name.toLowerCase() === line.name.toLowerCase())?.mode ?? "";
    const pair = `${mode}|${line.provider}/${line.model}`;
    groups.set(pair, [...(groups.get(pair) ?? []), { ...line, key: line.name }]);
  }
  const rows = [...groups.entries()].map(([pair, group]) => {
    const mode = pair.slice(0, pair.indexOf("|"));
    // the names of one agent on one model, added up as byAgent adds names up: one line
    const [sum] = byAgent(group, mode ? group.map((l) => ({ name: l.name, mode })) : [], title);
    const first = group[0] as NameModelLineLike;
    return { ...(sum as UseLineLike), key: `${mode || "gone"}|${first.provider}/${first.model}`, label: first.label, agent: sum?.label ?? "", model: first.label, mode };
  });
  const total = new Map<string, number>();
  for (const r of rows) total.set(r.mode, (total.get(r.mode) ?? 0) + r.calls);
  // names no longer on this server come after every agent
  const order = (mode: string) => (mode ? (total.get(mode) ?? 0) : -1);
  return rows.sort((a, b) => order(b.mode) - order(a.mode) || a.mode.localeCompare(b.mode) || b.calls - a.calls).map(({ mode: _mode, ...r }) => r);
}

/** What an address's `#name` names, decoded; empty for none. `hash` with or without its "#". */
function anchorIn(hash: string): string {
  const raw = hash.replace(/^#/, "");
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

/** The id of a name's row on the Agents page, which /agents#name-<name> lands on. */
export const nameAnchor = (name: string): string => `name-${name.toLowerCase()}`;

/**
 * The tab an address opens (#425): the agent its hash names (#support), or the agent of the name it names (a name's row
 * #name-<name>, its prompt #prompt-<name>). With no hash, or one that names nothing here, the first tab. `roles`: the
 * tabs in their order. Undefined only when there is no tab at all.
 */
export function tabOf(hash: string, roles: readonly string[], names: ReadonlyArray<{ name: string; mode: string }>): string | undefined {
  const anchor = anchorIn(hash).toLowerCase();
  if (roles.includes(anchor)) return anchor;
  const named = /^(?:name|prompt)-(.+)$/.exec(anchor)?.[1];
  const of = named ? names.find((n) => n.name.toLowerCase() === named)?.mode : undefined;
  return of && roles.includes(of) ? of : roles[0];
}

/**
 * An agent's limits as the page lists them (#425, #468): a cross beside what it may never do, a tick beside what it
 * does and how far. Which is which is the service's word (`kind`, written in the role), never read out of the
 * sentence. A service from before #468 sends the sentences alone: they are listed without a mark.
 */
export function limitMarks(limits: ReadonlyArray<{ kind: "refusal" | "bound"; text: string } | string>): Array<{ text: string; key: string; mark?: "yes" | "no" }> {
  return limits.map((l) => (typeof l === "string" ? { text: l, key: l } : { text: l.text, key: l.text, mark: l.kind === "refusal" ? ("no" as const) : ("yes" as const) }));
}
