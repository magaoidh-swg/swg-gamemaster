// What the Agents and Model use pages say, as rules without React: the line for an MCP client's
// configuration, a token count and an estimated cost as a person reads them.

/** The entry for an MCP client's configuration: this server's address and the agent's token. */
export function clientConfig(origin: string, token: string): string {
  return JSON.stringify({ mcpServers: { "swg-gamemaster": { type: "http", url: `${origin.replace(/\/+$/, "")}/mcp`, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
}

/** A number of tokens: 950, 12.3 thousand, 4.56 million. */
export function tokenCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n < 1000) return String(Math.round(n));
  if (n < 999_500) return `${(n / 1000).toFixed(n < 10_000 ? 2 : 1)} thousand`;
  return `${(n / 1_000_000).toFixed(2)} million`;
}

/** Dollars, the smallest amounts with more places: $12.40, $0.14, $0.0031. */
export function dollars(n: number): string {
  if (n === 0) return "$0";
  return n >= 0.01 ? `$${n.toFixed(2)}` : `$${n.toFixed(4)}`;
}

/** How a line's cost is known: every call priced, part of them, none, or a model on the owner's machine. */
export type Priced = "known" | "part" | "unknown" | "free";

/** The estimated cost of a line of the Model use page, in words that never show a guess as a fact. */
export function costWords(line: { cost: number | null; priced: Priced; calls: number; unpriced_calls: number }): string {
  if (!line.calls) return "";
  if (line.priced === "free") return "nothing (your own machine)";
  if (line.priced === "unknown" || line.cost === null) return "unknown";
  if (line.priced === "part") return `about ${dollars(line.cost)}, and ${line.unpriced_calls} call(s) with no known price`;
  return `about ${dollars(line.cost)}`;
}

/** What the Agents page needs to know of an agent. */
export interface AgentLike {
  name: string;
  role: string;
  /** The mode of an agent the product defines; absent for one made by hand. */
  defined?: string;
  /** It has a connection key made in this web application. */
  keyed: boolean;
  off?: string;
  revoked?: string;
  runs?: "here" | "outside";
}

/** On, off, or withdrawn (an agent made by hand whose key was taken back for good). */
export function agentState(a: AgentLike): "on" | "off" | "withdrawn" {
  if (a.revoked) return "withdrawn";
  return a.off ? "off" : "on";
}

/**
 * What switching an agent off does that its switch cannot show (#425): the line a person confirms. `variable`: the key
 * of the server's configuration that opens it, which is refused too.
 */
export function offMeans(a: Pick<AgentLike, "defined">, variable?: string): string {
  return `Every request of it is refused until a person switches it on again${variable ? `, with the key ${variable} too` : ""}.${a.defined === "author" ? " The Writers' room chat cannot read the game or save drafts while it is off." : ""}`;
}

/** How an agent connects, in a sentence: a key made here, its mode's key in the server's configuration, both, or nothing yet. */
export function connectsWith(a: AgentLike, fixed: ReadonlyArray<{ role: string; variable: string }>): string {
  if (a.revoked) return "Withdrawn: its key is refused, and its calls stay in the log under its name.";
  const configured = a.defined ? fixed.find((f) => f.role === a.defined) : undefined;
  // The Studio service's authoring agent connects with its mode's key of the configuration; every other agent that runs here gets a key for each turn.
  if (a.runs === "here" && a.defined === "author") return configured ? `It runs in this application. It connects with the key ${configured.variable} of the server's configuration, which the Studio service holds: there is nothing to set up.` : "It runs in this application. The server's configuration has no key for it, so it cannot connect.";
  if (a.runs === "here") {
    // a key given to a program before every agent ran here (issue #229) still opens it, until a person takes it away
    const left = [...(a.keyed ? ["a key made here before"] : []), ...(configured ? [`the key ${configured.variable} of the server's configuration`] : [])];
    return `It runs in this application: each of its turns gets a key of its own, and there is nothing to set up.${left.length ? ` A program can still connect as it with ${left.join(", or with ")}: take it away when nothing outside should act as it.` : ""}`;
  }
  const ways = [...(a.keyed ? ["a connection key made here"] : []), ...(configured ? [`the key ${configured.variable} of the server's configuration`] : [])];
  if (!ways.length) return "No program connects as it yet. Connect a program to give it a key.";
  return `A program connects as it with ${ways.join(", or with ")}.`;
}

/** The two kinds of key a coding agent connects with, on the page Connect a coding agent (#332). */
export const KEY_KINDS = [
  {
    mode: "qa",
    label: "Tester key",
    may: "Reads everything, and changes the test characters only.",
    use: "For a coding agent's automated tests: set a test character up, run the change, read what happened. A change to any other character is refused.",
  },
  {
    mode: "developer",
    label: "Developer key",
    may: "Everything, code in the game, the database and the console included.",
    use: "For the owner's own coding agent while it builds the server. Whoever holds it can run code in the game and restart it.",
    warning:
      "A Developer key opens everything: code in the game server, writes to its database, console commands and a restart, on every character. Give it only to a program you run yourself, never to anything a player's message can reach. A Tester key is enough for automated tests.",
  },
] as const;

export type KeyKind = (typeof KEY_KINDS)[number];

/** The kind of key an agent is, for the two agents that connect from outside; undefined for every other agent. */
export const keyKindOf = (a: Pick<AgentLike, "defined" | "runs">): KeyKind | undefined => (a.runs === "outside" ? KEY_KINDS.find((k) => k.mode === a.defined) : undefined);

/** The agents a coding agent connects as, in the order of KEY_KINDS; and the rest, for the Agents page. */
export function splitAgents<T extends AgentLike>(agents: readonly T[]): { coding: T[]; others: T[] } {
  const coding = KEY_KINDS.flatMap((k) => agents.filter((a) => a.defined === k.mode && a.runs === "outside"));
  return { coding, others: agents.filter((a) => !coding.includes(a)) };
}

/** The configuration a coding harness takes, for this server's address and one key: each with what it is for. */
export function harnessConfigs(origin: string, token: string): Array<{ label: string; about: string; text: string }> {
  const url = `${origin.replace(/\/+$/, "")}/mcp`;
  return [
    { label: "Claude Code, from a terminal", about: "Run it in the folder of the project the coding agent works on.", text: `claude mcp add --transport http swg-gamemaster ${url} --header "Authorization: Bearer ${token}"` },
    { label: "A project's .mcp.json", about: "Claude Code and other harnesses that read an MCP configuration file. Keep the file out of git: it holds the key.", text: clientConfig(origin, token) },
    { label: "Any other MCP client", about: "Streamable HTTP, with this header on every request.", text: `${url}\nAuthorization: Bearer ${token}` },
  ];
}

/** What this server's ruleset makes of a key, in one sentence; undefined when the ruleset changes nothing for it. `code`: the switch "Code, SQL and the console over MCP". */
export function keyUnderRules(kind: KeyKind, code: string | undefined, ruleset: string | undefined): string | undefined {
  if (kind.mode !== "developer") return undefined;
  const which = ruleset === "official" ? "the Official ruleset" : "this server's ruleset";
  if (code === "test") return `Under ${which} a Developer key changes the test characters only: a change that names any other character is refused, and code, a database write or a console command, which name nobody, waits for a person on the Approvals page.`;
  if (code === "on") return `Under ${which} a Developer key may do everything its approval policy below lets through.`;
  return undefined;
}
