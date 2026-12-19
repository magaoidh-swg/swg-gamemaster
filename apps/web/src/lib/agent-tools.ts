// The Rules page's rules for "Agents' tools" (#427), without React: an agent's count, its tools under the service's
// headings, the filter, and what "All" and "None" of a heading ask the service for. No imports of the application's,
// so it is tested as it is (packages/web/agent-tools-page.test.ts). The headings, which tool stands under which, and
// what cannot be switched off all come from the service (packages/core/agent-tools.ts): the page names none.

/** One tool of an agent, as /api/agent-tools answers it. */
export interface AgentTool {
  name: string;
  label?: string;
  /** One line about the tool, from the service. */
  about: string;
  /** The heading it stands under: an id of `groups`. */
  group: string;
  on: boolean;
  /** It cannot be switched off, and why. */
  locked?: string;
  /** Of the tool, the values of one argument this agent may use. */
  only?: { arg: string; values: string[] };
}

export interface AgentToolsAgent {
  mode: string;
  title: string;
  total: number;
  off: number;
  by?: string;
  at?: string;
  tools: AgentTool[];
}

/** Each agent's tools as /api/agent-tools answers them. */
export interface AgentToolsView {
  actions: boolean;
  open: boolean;
  access?: "password" | "private" | "open";
  /** Custom is this server's profile: the choices are held. Under any other they are kept, and not read. */
  held: boolean;
  /** The profile this server has now: "Testing". */
  profile: string;
  /** How many tools the kept choices switch off: what choosing Custom takes away. */
  kept: number;
  groups: Array<{ id: string; title: string }>;
  agents: AgentToolsAgent[];
  /** After a save: what it changed, in one line. */
  line?: string;
}

/** The tools the Writer may propose restoring from the open list. */
export const restorableTools = (tools: readonly AgentTool[]): AgentTool[] => tools.filter((tool) => !tool.on && !tool.locked && !tool.name.includes("*"));

export function canProposeToolRestore(view: AgentToolsView | undefined, open: string | undefined): boolean {
  const agent = view?.agents.find((a) => a.mode === open);
  return Boolean(view?.held && view.actions && agent && restorableTools(agent.tools).length);
}

/** What the service is asked to change for one agent. */
export interface ToolsChange {
  on?: string[];
  off?: string[];
}

/** "14 of 16 tools": how many of its role's tools an agent has now. With none switched off, "16 tools". */
export function toolsCount(total: number, off: number): string {
  const word = total === 1 ? "tool" : "tools";
  return off > 0 ? `${total - off} of ${total} ${word}` : `${total} ${word}`;
}

/** Does a tool match what was typed into the filter: its name, its label or its line. An empty filter matches all. */
export function matches(tool: Pick<AgentTool, "name" | "label" | "about">, filter: string): boolean {
  const q = filter.trim().toLowerCase();
  if (!q) return true;
  return [tool.name, tool.label ?? "", tool.about].some((s) => s.toLowerCase().includes(q));
}

export interface ToolGroupView {
  id: string;
  title: string;
  /** The tools of the heading that match the filter, in the agent's order. */
  tools: AgentTool[];
  /** Of every tool of the heading, filtered or not: how many are on, and how many there are. */
  on: number;
  total: number;
}

/**
 * An agent's tools under the service's headings, in the service's order. A heading with no tool of this agent, or
 * none that matches the filter, is left out. A tool whose heading the service did not send stands under the last.
 */
export function groupedTools(view: Pick<AgentToolsView, "groups">, agent: Pick<AgentToolsAgent, "tools">, filter = ""): ToolGroupView[] {
  const known = new Set(view.groups.map((g) => g.id));
  const last = view.groups.at(-1)?.id;
  return view.groups
    .map((g) => {
      const all = agent.tools.filter((t) => t.group === g.id || (g.id === last && !known.has(t.group)));
      return { id: g.id, title: g.title, tools: all.filter((t) => matches(t, filter)), on: all.filter((t) => t.on).length, total: all.length };
    })
    .filter((g) => g.tools.length);
}

/**
 * What "All" or "None" of a heading asks for, over the tools shown (the filter's, when one is typed): the ones that
 * are off, to switch on; or the ones that are on and may be switched off, to switch off. Undefined: nothing to do,
 * and the button is disabled.
 */
export function groupChange(tools: readonly AgentTool[], on: boolean): ToolsChange | undefined {
  const names = tools.filter((t) => (on ? !t.on : t.on && !t.locked)).map((t) => t.name);
  if (!names.length) return undefined;
  return on ? { on: names } : { off: names };
}

/** The change one checkbox asks for. */
export const toolChange = (tool: Pick<AgentTool, "name">, on: boolean): ToolsChange => (on ? { on: [tool.name] } : { off: [tool.name] });

/** Who last changed an agent's tools, in one line; none while nothing of its is off. `when` formats a time. */
export function changedLine(agent: Pick<AgentToolsAgent, "by" | "at" | "off">, when: (iso: string) => string): string | undefined {
  if (!agent.off || !agent.by) return undefined;
  return `Changed by ${agent.by}${agent.at ? ` on ${when(agent.at)}` : ""}.`;
}

/**
 * Under a profile other than Custom, with choices kept from a time under Custom: what happens to them, in one line.
 * Undefined under Custom, and when nothing is kept.
 */
export function keptLine(view: Pick<AgentToolsView, "held" | "kept" | "profile">): string | undefined {
  if (view.held || !view.kept) return undefined;
  const tools = view.kept === 1 ? "1 tool that was switched off under Custom is" : `${view.kept} tools that were switched off under Custom are`;
  return `${view.profile} gives every agent all the tools of its role: ${tools} on again. The choice is kept, and holds again when Custom is chosen.`;
}

/** The id of an agent's row on the Rules page, and the address that opens it. */
export const agentToolsId = (mode: string): string => `agent-tools-${mode}`;
export const agentToolsLink = (mode: string): string => `/rules#${agentToolsId(mode)}`;

/** The agent an address's `#agent-tools-<mode>` names, if it names one. */
export function agentOfAnchor(anchor: string | undefined): string | undefined {
  return anchor?.startsWith("agent-tools-") ? anchor.slice("agent-tools-".length) || undefined : undefined;
}
