// The plain forms the Writer fills (#481, step 5), as each page declares them: which field is free text it may set
// (`direct`), which one direction of a field is safe from the saved value (`safe`), and, by leaving the rest
// undeclared, which are proposals. Kept here, apart from the pages, so that packages/web/page-form.test.ts tests the
// very declarations the pages use: a change that could loosen the server is a proposal on every one of them.
// No React and only lib imports, so it is tested as it is.
import { ACCESS, ACCESS_WORDS, LIMIT_WORDS, tellNameProblem } from "./names";
import { restorableTools, type AgentTool } from "./agent-tools";
import type { PlainField, PlainForm, PlainGroup } from "./page-form";
import { datesProblem } from "./roadmap";
import { loosens, type RulesView } from "./rules";
import { agentNamed, teamTitle } from "./team";
import { CLOSED_AS } from "./tickets";

/** How wide each choice of who may use a name is: a wider one loosens the server. */
const WIDTH: Readonly<Record<string, number>> = { list: 0, staff: 1, everyone: 2 };
/** The one way the Writer may change who may use a name without a proposal: to a narrower choice than the saved one. */
export const narrower = (value: string, saved: string): boolean => (WIDTH[value] ?? 2) < (WIDTH[saved] ?? 2);
/** The one way the Writer may change how many arcs run at once without a proposal: fewer than are saved. */
export const fewer = (value: string, saved: string): boolean => /^\d+$/.test(value) && /^\d+$/.test(saved) && Number(value) < Number(saved);

/**
 * A name's form (pages/names.tsx). The greeting is free text; who may use it, the characters it is for, whether it is
 * on, and every limit are proposed, but for a narrower "who may use it" and a name switched off. A new name's name is
 * an identifier: proposed.
 */
export function nameForm(entry?: string): PlainForm {
  return {
    kind: "name",
    ...(entry ? { entry } : {}),
    fields: [
      ...(entry ? [] : [{ name: "name", label: "Name in game", type: "text" as const, max: 40, problem: tellNameProblem }]),
      { name: "access", label: "Who may use it", type: "choice", choices: ACCESS.map((a) => ({ value: a, label: ACCESS_WORDS[a].label })), safe: narrower },
      { name: "characters", label: "The characters it is for (when who may use it is the characters you name), by name, separated by commas", type: "text", max: 2000 },
      { name: "on", label: "Switched on", type: "switch", safe: (value) => value === "off" },
      { name: "greeting", label: "Greeting", type: "text", max: 200, direct: true },
      ...LIMIT_WORDS.map((l) => ({ name: l.key, label: `${l.label} (empty: the default)`, type: "number" as const, min: l.min, max: l.max })),
    ],
  };
}

/** The arc schedule's fields on Settings (components/arc-schedule.tsx): the switch is saved as it is changed, so always proposed. */
const SCHEDULE_FIELDS: readonly PlainField[] = [
  { name: "on", label: "Arcs start and end by their schedules", type: "switch" },
  { name: "at_once", label: "Arcs at once", type: "number", min: 1, max: 20, safe: fewer },
];

/**
 * The providers the Writer may propose for a job: the hosted ones reached with a key. A model on the person's own
 * machine (Ollama), and another OpenAI-compatible server (which may be one), are chosen by the person on the page and
 * never proposed: the Writer must never be the one who puts a live job on a local model.
 */
export const PROPOSED_PROVIDERS = ["anthropic", "openai", "xai"] as const;
/** The efforts a job may name (the Studio service's `Effort`). */
export const EFFORTS = ["default", "low", "medium", "high", "xhigh", "max"] as const;
/** A model's id as a provider names one: letters, digits and . _ : / @ - */
export const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/;

/** A job of the Studio service as the Settings page shows it: its id and what it is called. */
export interface JobShown {
  job: string;
  label: string;
}
/**
 * A provider as the Writer's checks see it: whether its key is set now (`ready`), and whether it is hosted at its
 * standard endpoint (`hosted`, the service's word: an OpenAI or xAI key whose endpoint was changed to an address of this
 * server's own may be a model on the person's own machine). Nothing of the key or the address.
 */
export interface ProviderShown {
  id: string;
  label: string;
  ready: boolean;
  hosted: boolean;
  efforts: readonly string[];
}

/** The three fields of one job's model, by the job: `<job>_provider`, `<job>_model`, `<job>_effort`. */
export const jobField = (job: string, part: "provider" | "model" | "effort"): string => `${job}_${part}`;
export const JOB_PARTS = ["provider", "model", "effort"] as const;

/**
 * One job's model (Settings, "A model for each job"): which provider, which model, how much effort. Every one of them
 * changes what a model costs and who is paid, so they are proposed, together: one proposal with one Use, which the
 * person saves with the job's own Save.
 */
function jobFields(job: JobShown, providers: readonly ProviderShown[]): PlainField[] {
  return [
    {
      name: jobField(job.job, "provider"),
      label: `${job.label}: provider`,
      type: "choice",
      choices: PROPOSED_PROVIDERS.map((id) => ({ value: id, label: providers.find((p) => p.id === id)?.label ?? id })),
      // a job or an agent saved on Ollama: the proposal line names it as the select does (#586)
      shown: Object.fromEntries(providers.map((p) => [p.id, p.label])),
    },
    {
      name: jobField(job.job, "model"),
      label: `${job.label}: model`,
      type: "text",
      max: 100,
      problem: (value) => (MODEL_ID.test(value) ? undefined : `${job.label}: model is a model's id as its provider names it, such as claude-sonnet-5-5`),
    },
    { name: jobField(job.job, "effort"), label: `${job.label}: effort`, type: "choice", choices: EFFORTS.map((e) => ({ value: e, label: e })) },
  ];
}

/**
 * The check of a job's proposal, whole: the provider the job would run on once it is used (proposed, or the one it holds
 * now) is a hosted one, its key is set now, and it is reached at its standard endpoint, never a model on the person's
 * own machine; a new provider comes with its model; the effort is one that provider takes. Run at the call and at Use.
 */
function jobGroup(job: JobShown, providers: readonly ProviderShown[]): PlainGroup {
  const [pf, mf, ef] = JOB_PARTS.map((part) => jobField(job.job, part)) as [string, string, string];
  return {
    name: job.job,
    label: job.label,
    fields: [pf, mf, ef],
    problem: (used, now, proposed) => {
      const id = used[pf] ?? "";
      const p = providers.find((x) => x.id === id);
      const name = p?.label ?? id;
      if (!(PROPOSED_PROVIDERS as readonly string[]).includes(id)) return `${job.label} runs on ${name}, whose models the person chooses: propose a hosted provider (${PROPOSED_PROVIDERS.join(", ")}) with the model`;
      if (!p?.ready) return `${name} is not set up on this server: its key is set under Providers first, by the person`;
      if (!p.hosted) return `${name} is reached at an address of this server's own, which may be a model on the person's own machine: the person chooses its models`;
      if (proposed[pf] !== undefined && proposed[pf] !== now[pf] && proposed[mf] === undefined) return `${job.label}: a new provider is proposed with its model`;
      if (!p.efforts.includes(used[ef] ?? "")) return `${name} takes the efforts ${p.efforts.join(", ")}`;
      return undefined;
    },
  };
}

/**
 * The Settings page's one form (#481, step 5): the arc schedule (on a server with arcs) and the model of each job the
 * Studio lists. A page lends the Writer one form at a time, so the page's two parts are one form.
 */
export function settingsForm(o: { schedule: boolean; jobs: readonly JobShown[]; providers: readonly ProviderShown[] }): PlainForm {
  return {
    kind: "settings",
    fields: [...(o.schedule ? SCHEDULE_FIELDS : []), ...o.jobs.flatMap((j) => jobFields(j, o.providers))],
    groups: o.jobs.map((j) => jobGroup(j, o.providers)),
  };
}

/** What the Settings page reads from the Studio service, as far as its form goes (lib/api.ts `StudioSettings`). */
export interface SettingsRead {
  jobs: readonly { job: string; label: string; provider: string; model: string; effort: string }[];
  providers: readonly { id: string; label: string; needs_key: boolean; needs_url: boolean; has_key: boolean; base_url: string | null; hosted: boolean; efforts: readonly string[] }[];
}
/** The arc schedule as the Settings page reads it. */
export interface ScheduleRead {
  /** Whether this page may change it. */
  actions?: boolean;
  on: boolean;
  atOnce: number;
}

/** Whether a provider can be used: its key, or its address, is set. */
export const providerReady = (p: SettingsRead["providers"][number]): boolean => (!p.needs_key || p.has_key) && (!p.needs_url || Boolean(p.base_url));

/**
 * The Settings form drawn from what the services hold, and what is saved in it: the schedule where the page may change
 * it, and each job. Only an id, a label, two yes-or-no and the efforts of each provider go into it: never a key, its
 * ending or an address (packages/web/page-form.test.ts holds it to that).
 */
export function settingsOf(read: SettingsRead | undefined, schedule: ScheduleRead | undefined): { form: PlainForm; saved: Record<string, string> } {
  const jobs = read?.jobs ?? [];
  const form = settingsForm({
    schedule: Boolean(schedule?.actions),
    jobs: jobs.map((j) => ({ job: j.job, label: j.label })),
    providers: (read?.providers ?? []).map((p) => ({ id: p.id, label: p.label, ready: providerReady(p), hosted: p.hosted, efforts: [...p.efforts] })),
  });
  const saved = {
    ...(schedule ? { on: schedule.on ? "on" : "off", at_once: String(schedule.atOnce) } : {}),
    ...Object.fromEntries(jobs.flatMap((j) => [[jobField(j.job, "provider"), j.provider], [jobField(j.job, "model"), j.model], [jobField(j.job, "effort"), j.effort]])),
  };
  return { form, saved };
}

/**
 * Every job of the Studio service and what it is called (`JOBS` in apps/studio/src/studio/models.py; the Studio service's test holds
 * the generated definition to it), and the hosted providers' names: what the service's definition of the Settings
 * form is made from (scripts/page-registry.ts). The page draws the form from what the Studio service says it has.
 */
export const STUDIO_JOBS: readonly JobShown[] = [
  { job: "chat", label: "Writers' room chat" },
  { job: "story", label: "Writing a story" },
  { job: "arc", label: "Writing an arc" },
  { job: "suggest", label: "Suggesting a value for one field" },
  { job: "voice", label: "A character answering a player" },
  { job: "answer", label: "Answering a player in game" },
  { job: "news", label: "Writing the news" },
  { job: "review", label: "Reviewing feedback" },
];
const HOSTED_NAMES: Readonly<Record<(typeof PROPOSED_PROVIDERS)[number], string>> = { anthropic: "Anthropic (Claude)", openai: "OpenAI", xai: "xAI (Grok)" };

/** The Settings form as the service defines its tool: the schedule and every job, with the hosted providers. */
export const settingsDefinition = (): PlainForm =>
  settingsForm({ schedule: true, jobs: STUDIO_JOBS, providers: PROPOSED_PROVIDERS.map((id) => ({ id, label: HOSTED_NAMES[id], ready: true, hosted: true, efforts: EFFORTS })) });

/**
 * The agents answered in game that may have a model of their own (`AGENT_ROLES` in
 * apps/studio/src/studio/models.py). The page draws the form from what the Studio service lists.
 */
export const STUDIO_AGENTS: readonly JobShown[] = [
  { job: "support", label: "Support" },
  { job: "gamemaster", label: "Game Master" },
  { job: "staff", label: "Game Master" },
];

/**
 * The Agents page's form of each in-game agent's own model (#586): the same three fields as a job on
 * Settings, one proposal per agent. A page lends the Writer one form at a time: while a name's form is
 * open the page lends that, and otherwise this.
 */
export function agentsForm(o: { agents: readonly JobShown[]; providers: readonly ProviderShown[] }): PlainForm {
  return {
    kind: "agents",
    fields: o.agents.flatMap((a) => jobFields(a, o.providers)),
    groups: o.agents.map((a) => jobGroup(a, o.providers)),
  };
}

/** What the Agents page reads from the Studio service, as far as its agents' models go. */
export interface AgentsRead {
  agents?: readonly { role: string; provider: string; model: string; effort: string }[];
  providers: SettingsRead["providers"];
}

/**
 * The Agents form drawn from what the Studio service holds, and what is saved in it: each agent answered in
 * game. Only an id, a label, two yes-or-no and the efforts of each provider go into it.
 */
export function agentsOf(read: AgentsRead | undefined): { form: PlainForm; saved: Record<string, string> } {
  const agents = read?.agents ?? [];
  const form = agentsForm({
    agents: agents.map((a) => ({ job: a.role, label: teamTitle(a.role) })),
    providers: (read?.providers ?? []).map((p) => ({ id: p.id, label: p.label, ready: providerReady(p), hosted: p.hosted, efforts: [...p.efforts] })),
  });
  const saved = Object.fromEntries(agents.flatMap((a) => [[jobField(a.role, "provider"), a.provider], [jobField(a.role, "model"), a.model], [jobField(a.role, "effort"), a.effort]]));
  return { form, saved };
}

/** The Agents form as the service defines its tool: every agent that may have a model of its own. */
export const agentsDefinition = (): PlainForm =>
  agentsForm({ agents: STUDIO_AGENTS, providers: PROPOSED_PROVIDERS.map((id) => ({ id, label: HOSTED_NAMES[id], ready: true, hosted: true, efforts: EFFORTS })) });

/** One arc's dates on the Roadmap: a range can be moved in one proposal and is checked as a whole. */
export function datesForm(entry: string): PlainForm {
  return {
    kind: "arc_dates",
    entry,
    proposeOnly: true,
    fields: [
      { name: "not_before", label: "Not before", type: "date" },
      { name: "start_by", label: "Start by", type: "date" },
      { name: "end_by", label: "End by", type: "date" },
    ],
    groups: [{
      name: "dates",
      label: "Arc dates",
      fields: ["not_before", "start_by", "end_by"],
      problem: (dates) => datesProblem(dates.not_before ?? "", dates.start_by ?? "", dates.end_by ?? "") ?? undefined,
    }],
  };
}

/** The Writer proposes a ticket note or closing summary. Use fills the draft and the person submits it. */
export function ticketForm(entry: string, open: boolean): PlainForm {
  return {
    kind: "ticket",
    entry,
    proposeOnly: true,
    fields: [
      { name: "note", label: "Note", type: "text", max: 2000 },
      ...(open
        ? [
            { name: "closed_as", label: "How it ended", type: "choice" as const, choices: CLOSED_AS.map((c) => ({ value: c.value, label: c.label })) },
            { name: "summary", label: "Summary", type: "text" as const, max: 2000 },
          ]
        : []),
    ],
  };
}

/** The Rules (pages/rules.tsx): every change there is saved at once, so nothing is set. */
export function rulesForm(v: Pick<RulesView, "ruleset" | "rulesets" | "switches">): PlainForm {
  return {
    kind: "rules",
    proposeOnly: true,
    fields: [
      { name: "profile", label: "Profile", type: "choice", choices: v.rulesets.map((r) => ({ value: r.id, label: r.label })) },
      ...(v.ruleset === "custom" ? v.switches.map((s) => ({ name: s.id, label: s.title, type: "choice" as const, choices: s.values.map((x) => ({ value: x.value, label: `${x.label}${loosens(s, x.value) ? " (looser)" : ""}` })) })) : []),
    ],
  };
}

/** Restore a tool from the open agent's Rules list. A human Use follows the same path as the checkbox. */
export function restoreToolForm(agent: string, tools: readonly AgentTool[]): PlainForm {
  const ids = restorableTools(tools).map((tool) => tool.name);
  const unavailable = ids.length
    ? `Choose a tool that is switched off for this agent: ${ids.join(", ")}`
    : "This agent has no tools that can be switched back on here";
  return {
    kind: "agent_tools",
    entry: agent,
    proposeOnly: true,
    fields: [{
      name: "tool",
      label: "Tool to switch back on",
      type: "text",
      max: 40,
      readAs: ids.length ? `Disabled tools that can be switched back on: ${ids.join(", ")}` : unavailable,
      proposalText: (tool) => `Switch ${tool} back on for ${agentNamed(agent)}`,
      problem: (name) => ids.includes(name) ? undefined : unavailable,
    }],
  };
}
