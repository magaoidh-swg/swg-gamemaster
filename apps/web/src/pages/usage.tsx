// Model use: what the application's own model calls used, and what that is worth. Every run of a
// job in the Studio service (chat, a story, an arc) and every line a character says by itself is counted:
// which model, the tokens in and out, how long, whether it worked. The cost is an estimate from a
// price list this application carries; a model that is not in the list is shown as unknown.
import { useState } from "react";
import { Link } from "react-router";
import { DataTable, type Column } from "@/components/data-table";
import { Expand, Loading, Page, Section } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, studio, type ModelUse, type UseLine } from "@/lib/api";
import { byAgent, byAgentAndModel, teamTitle, type AgentModelLine } from "@/lib/team";
import { costWords, dollars, tokenCount } from "@/lib/agents";
import { when } from "@/lib/format";
import { useLoad } from "@/lib/live";
import { byModelAndEffort, unpricedText } from "@/lib/usage";

const PROVIDER: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI", xai: "xAI", compatible: "OpenAI-compatible server", ollama: "Ollama" };

type Line = UseLine | AgentModelLine;

const nameOf = (r: Line): string => ("agent" in r ? r.agent : r.label);
const RIGHT = "text-right tabular-nums";
/** A count of tokens, with the exact number under the pointer. */
const tokens = (n: number) => <span title={String(n)}>{tokenCount(n)}</span>;

/** One of the page's sums: a row for each job, agent, model or day. `prefix` keeps its filter and order apart from the others' in the address. */
function Lines({ what, rows, empty, prefix, find, first = "asc" }: { what: string; rows: Line[]; empty: string; prefix: string; find: string; first?: "asc" | "desc" }) {
  // the rows of "By agent answered in game" carry their model (#363): a column and a select of its own
  const withModel = rows.some((r) => "model" in r);
  const columns: Column<Line>[] = [
    { id: "name", head: what, sort: nameOf, first, className: "whitespace-normal", cell: nameOf },
    ...(withModel ? [{ id: "model", head: "Model", sort: (r: Line) => ("model" in r ? r.model : ""), className: "whitespace-nowrap", cell: (r: Line) => ("model" in r ? r.model : "") }] : []),
    { id: "runs", head: "Runs", sort: (r) => r.calls, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => <span title={`${r.requests} request(s) to the model`}>{r.calls}</span> },
    { id: "failed", head: "Failed", sort: (r) => r.failures, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => (r.failures ? <Badge variant="destructive">{r.failures}</Badge> : "0") },
    { id: "in", head: "Tokens in", sort: (r) => r.input, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => tokens(r.input) },
    { id: "out", head: "Tokens out", sort: (r) => r.output, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => tokens(r.output) },
    { id: "read", head: "Read from cache", sort: (r) => r.cache_read, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => tokens(r.cache_read) },
    { id: "written", head: "Written to cache", sort: (r) => r.cache_write, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => tokens(r.cache_write) },
    { id: "time", head: "Time", sort: (r) => r.seconds, first: "desc", className: RIGHT, headClassName: "text-right", cell: (r) => (r.seconds >= 90 ? `${Math.round(r.seconds / 60)} min` : `${Math.round(r.seconds)} s`) },
    { id: "cost", head: "Estimated cost", sort: (r) => r.cost, first: "desc", className: "whitespace-normal", cell: (r) => costWords(r) },
  ];
  return (
    <DataTable
      rows={rows.filter((r) => r.calls > 0)}
      rowKey={(r) => r.key}
      columns={columns}
      {...(withModel ? { filters: [{ id: "on", label: "Model", value: (r: Line) => ("model" in r ? r.model : undefined) }] } : {})}
      text={(r) => `${nameOf(r)} ${"model" in r ? r.model : ""}`}
      find={find}
      empty={empty}
      prefix={prefix}
    />
  );
}

type Price = ModelUse["prices"][number];

const PRICE_COLUMNS: Column<Price>[] = [
  { id: "model", head: "Model", sort: (p) => p.family, className: "font-mono text-xs", cell: (p) => p.family },
  { id: "in", head: "In, per million tokens", sort: (p) => p.input, first: "desc", className: RIGHT, headClassName: "text-right", cell: (p) => dollars(p.input) },
  { id: "out", head: "Out", sort: (p) => p.output, first: "desc", className: RIGHT, headClassName: "text-right", cell: (p) => dollars(p.output) },
  { id: "read", head: "Read from cache", sort: (p) => p.cache_read, first: "desc", className: RIGHT, headClassName: "text-right", cell: (p) => dollars(p.cache_read) },
  { id: "written", head: "Written to cache", sort: (p) => p.cache_write, first: "desc", className: RIGHT, headClassName: "text-right", cell: (p) => dollars(p.cache_write) },
  { id: "note", head: "", className: "text-xs whitespace-normal text-muted-foreground", cell: (p) => p.note },
];

export function ModelUsePage() {
  const [days, setDays] = useState("7");
  const use = useLoad(() => studio.usage(Number(days)), [days]);
  // a name's agent, to add the runner's turns up by agent (#328)
  const names = useLoad(() => api.names().catch(() => undefined), []);
  return (
    <Page
      title="Model use"
      hint="What this application's own model calls used: the jobs of the Studio service, the characters that answer by themselves, and the agents' answers in game. Tokens are what the provider counted. The cost is an estimate, and shown only where the model's price is known. A program you connect yourself, such as your own coding agent, is not counted here."
      actions={
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-40" aria-label="How many days">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7">The last 7 days</SelectItem>
            <SelectItem value="30">The last 30 days</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      <Loading of={use}>
        {(u: ModelUse) => (
          <>
            {u.failing.map((f) => (
              <Card key={f.job} className="border-destructive/60" role="alert">
                <CardHeader>
                  <CardTitle className="text-base">
                    {u.by_job.find((j) => j.key === f.job)?.label ?? f.job}: the last {f.failures} runs failed
                  </CardTitle>
                  <CardDescription>
                    Since {when(f.since)}, each time with <span className="font-mono text-xs">{f.error}</span>. Try the job&apos;s model on the <Link to="/settings">Settings page</Link>: it shows what the provider answers.
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                { label: `runs in ${u.days} days`, value: String(u.total.calls) },
                { label: "failed", value: String(u.total.failures) },
                { label: "tokens in and out", value: tokenCount(u.total.input + u.total.output + u.total.cache_read + u.total.cache_write) },
                { label: "estimated cost", value: u.total.calls ? costWords(u.total) : "nothing yet" },
              ].map((s) => (
                <Card key={s.label}>
                  <CardHeader>
                    <CardDescription>{s.label}</CardDescription>
                    <CardTitle className="text-xl tabular-nums">{s.value}</CardTitle>
                  </CardHeader>
                </Card>
              ))}
            </div>
            {u.unknown.length ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Models with no known price</CardTitle>
                  <CardDescription>Their tokens are counted above. Their cost is not estimated: a wrong price would be worse than none. Read it on the provider&apos;s own bill.</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                    {u.unknown.map((m) => (
                      <li key={`${m.provider}/${m.model}`}>
                        <span className="font-mono text-xs">{m.model}</span> ({PROVIDER[m.provider] ?? m.provider}), {m.calls} run(s). {m.why}
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            ) : null}
            <Section title="By job">
              <Lines what="Job" rows={u.by_job} empty="No model was called in these days." prefix="job." find="Job, e.g. story" />
            </Section>
            {u.by_name ? (
              <Section title="By agent answered in game">
                <p className="text-sm text-muted-foreground">
                  The runs of &quot;Answering a player in game&quot;, by the agent whose name was told and the model it answered on: each agent runs on its own model when its tab on the <Link to="/agents">Agents page</Link> gives it one, and an agent that changed model in these days has a row for each.
                </p>
                <Lines
                  what="Agent"
                  rows={u.by_name_model ? byAgentAndModel(u.by_name_model, names.data?.names ?? [], (role) => teamTitle(role)) : byAgent(u.by_name, names.data?.names ?? [], (role) => teamTitle(role))}
                  empty="No player was answered in these days."
                  prefix="agent."
                  find="Agent or model, e.g. Support"
                />
              </Section>
            ) : null}
            <Section title="By model">
              <p className="text-sm text-muted-foreground">A row for each model and the effort its runs were made at: more effort costs more. &quot;Default&quot; is the provider&apos;s own effort.</p>
              <Lines what="Model and effort" rows={byModelAndEffort(u.by_model)} empty="No model was called in these days." prefix="model." find="Model or effort, e.g. sonnet" />
            </Section>
            <Section title="By day (UTC)">
              <Lines what="Day" rows={[...u.by_day].reverse()} empty="No model was called in these days." prefix="day." find="Day, e.g. 2026-12-18" first="desc" />
            </Section>
            <Section title="How the cost is estimated">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Tokens times the price, from a list written on {u.prices_written}</CardTitle>
                  <CardDescription>
                    {u.prices_source}. A price can change after that day, and a provider may bill differently (a discount, a long prompt, a longer cache): the provider&apos;s bill is the truth. Models on your own machine ({u.local.map((p) => PROVIDER[p] ?? p).join(", ")})
                    cost nothing per token. {unpricedText(u.prices)} Never recorded: what was asked of a model and what it answered.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Expand summary={`The price list: ${u.prices.length} models`}>
                    <DataTable
                      rows={u.prices}
                      rowKey={(p) => `${p.provider}/${p.family}`}
                      columns={PRICE_COLUMNS}
                      filters={[{ id: "provider", label: "Provider", value: (p) => PROVIDER[p.provider] ?? p.provider }]}
                      text={(p) => `${p.family} ${p.note}`}
                      find="Model, e.g. sonnet"
                      empty="The price list is empty."
                      prefix="prices."
                    />
                    <p className="text-xs text-muted-foreground">
                      Where the list has no cache price for a model, reading from the cache is counted at a tenth of the input price and writing to it at a quarter more than the input price, which is the provider&apos;s general rule.
                    </p>
                  </Expand>
                </CardContent>
              </Card>
            </Section>
          </>
        )}
      </Loading>
    </Page>
  );
}
