// Rules, "Agents' tools" (#427): under the Custom profile, each agent of this server with how many of its role's
// tools it has, and a list that switches each one off or back on. The service holds the choice on every call
// (packages/core/agent-tools.ts): a tool that is off is not offered to the agent and is refused when called. The
// headings, which tool stands under which and what cannot be switched off all come from the service; switching a
// tool back on asks for the web application's password again.
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { PageFormLines, usePageForm } from "@/components/page-form";
import { Empty, Section } from "@/components/rows";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAgain } from "@/components/password-again";
import { useScrollToHash } from "@/hooks/use-scroll-to-hash";
import { agentOfAnchor, agentToolsId, canProposeToolRestore, changedLine, groupChange, groupedTools, keptLine, toolChange, toolsCount, type AgentToolsAgent, type AgentToolsView, type ToolsChange } from "@/lib/agent-tools";
import { anchorOf } from "@/lib/anchor";
import { api } from "@/lib/api";
import { when } from "@/lib/format";
import { useLoad } from "@/lib/live";
import { restoreToolForm } from "@/lib/plain-forms";
import { roleWord } from "@/lib/team";

/** One agent's tools under their headings: a filter, a checkbox for each tool, and all or none of a heading. */
function ToolList({ view, agent, name, busy, save }: { view: AgentToolsView; agent: AgentToolsAgent; name: string; busy: boolean; save: (change: ToolsChange) => Promise<boolean> }) {
  const [filter, setFilter] = useState("");
  const groups = groupedTools(view, agent, filter);
  const editable = view.actions;
  const form = restoreToolForm(agent.mode, agent.tools);
  const values = { tool: "off" };
  const writer = usePageForm(form, values, () => undefined, {
    on: canProposeToolRestore(view, agent.mode),
    saved: values,
    fresh: async () => {
      const current = await api.agentTools();
      const tools = current.held && current.actions ? current.agents.find((a) => a.mode === agent.mode)?.tools : undefined;
      return { form: restoreToolForm(agent.mode, tools ?? []), saved: values };
    },
    use: async ({ tool }) => tool ? save(toolChange({ name: tool }, true)) : false,
  });
  return (
    <div id={`${agentToolsId(agent.mode)}-list`} className="mt-3 flex flex-col gap-4">
      <Input type="search" className="max-w-xs" aria-label={`Filter the tools of ${name}`} placeholder="Filter, for example grant" value={filter} onChange={(e) => setFilter(e.target.value)} />
      <PageFormLines form={form} writer={writer} />
      {groups.length ? (
        groups.map((g) => {
          // a heading and a tool can share a word (the tool "world" under World changes): each id says which it is
          const heading = `${agentToolsId(agent.mode)}-heading-${g.id}`;
          const all = groupChange(g.tools, true);
          const none = groupChange(g.tools, false);
          return (
            <div key={g.id} role="group" aria-labelledby={heading} className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h4 id={heading} className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {g.title}
                </h4>
                <span className="text-xs text-muted-foreground">
                  {g.on} of {g.total}
                </span>
                {editable ? (
                  <span className="flex gap-1">
                    <Button size="xs" variant="ghost" disabled={busy || !all} aria-label={`All of ${g.title}`} onClick={() => (all ? save(all) : undefined)}>
                      All
                    </Button>
                    <Button size="xs" variant="ghost" disabled={busy || !none} aria-label={`None of ${g.title}`} onClick={() => (none ? save(none) : undefined)}>
                      None
                    </Button>
                  </span>
                ) : null}
              </div>
              <ul className="grid gap-x-6 gap-y-2.5 md:grid-cols-2">
                {g.tools.map((t) => {
                  const id = `${agentToolsId(agent.mode)}-tool-${t.name}`;
                  return (
                    <li key={t.name} className="flex items-start gap-2.5">
                      <Checkbox id={id} className="mt-0.5" checked={t.on} disabled={!editable || busy || Boolean(t.locked)} onCheckedChange={(checked) => save(toolChange(t, checked === true))} />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <Label htmlFor={id}>{t.label ?? t.name.replace(/_/g, " ")}</Label>
                        <span className="text-xs text-muted-foreground">{t.about}</span>
                        {t.only ? (
                          <span className="text-xs text-muted-foreground">
                            Only {t.only.arg}: {t.only.values.join(", ")}
                          </span>
                        ) : null}
                        {t.locked ? (
                          <span className="flex items-start gap-1 text-xs text-muted-foreground">
                            <Lock aria-hidden className="mt-0.5 size-3 shrink-0" />
                            {t.locked}
                          </span>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })
      ) : (
        <Empty>
          No tool of {name} matches “{filter.trim()}”.
        </Empty>
      )}
    </div>
  );
}

/**
 * The open list and its tool settings determine which form Rules lends to the Writer.
 * Read the settings again whenever the server's profile changes.
 */
export function useAgentTools(profile: string | undefined) {
  const loaded = useLoad(() => profile ? api.agentTools().catch(() => undefined) : Promise.resolve(undefined), [profile], { keyed: true });
  const [saved, setSaved] = useState<{ profile: string | undefined; view: AgentToolsView }>();
  useEffect(() => setSaved(undefined), [loaded.data]);
  const again = useAgain();
  const [busy, setBusy] = useState(false);
  const { hash } = useLocation();
  const [open, setOpen] = useState<string | undefined>(() => agentOfAnchor(anchorOf(hash)));
  useEffect(() => {
    const named = agentOfAnchor(anchorOf(hash));
    if (named) setOpen(named);
  }, [hash]);
  const view = saved && saved.profile === profile ? saved.view : loaded.data;
  const save = async (mode: string, change: ToolsChange) => {
    setBusy(true);
    try {
      const v = await again((password) => api.saveAgentTools(mode, { ...change, ...(password ? { password } : {}) }));
      setSaved({ profile, view: v });
      toast.success(v.line ? `${v.line}.` : "Saved.");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { view, open, setOpen, busy, save };
}

/** Under a profile other than Custom, show only a line about any kept tool settings. */
export function AgentToolsSection({ view, open, setOpen, busy, save }: ReturnType<typeof useAgentTools>) {
  useScrollToHash(Boolean(view?.held));
  if (!view) return null;
  const kept = keptLine(view);
  if (!view.held) {
    return kept ? (
      <Section title="Agents' tools">
        <p className="text-sm">{kept}</p>
      </Section>
    ) : null;
  }
  return (
    <section id="agent-tools" className="flex scroll-mt-4 flex-col gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">Agents&apos; tools</h2>
      <p className="text-sm">A tool that is switched off is not offered to that agent, and a call to it is refused.</p>
      <Card>
        <CardContent className="flex flex-col divide-y">
          {view.agents.map((a) => {
            const name = roleWord(a.mode, a.title);
            const shown = open === a.mode;
            const changed = changedLine(a, when);
            return (
              <div key={a.mode} id={agentToolsId(a.mode)} className="scroll-mt-4 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="flex flex-col gap-0.5">
                    <h3 className="text-sm font-medium">{name}</h3>
                    <p className="text-sm text-muted-foreground">
                      {toolsCount(a.total, a.off)}
                      {changed ? ` · ${changed}` : ""}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" aria-expanded={shown} aria-controls={`${agentToolsId(a.mode)}-list`} aria-label={`${shown ? "Hide" : view.actions ? "Choose" : "Show"} the tools of ${name}`} onClick={() => setOpen(shown ? undefined : a.mode)}>
                    {shown ? "Hide tools" : view.actions ? "Choose tools" : "Show tools"}
                  </Button>
                </div>
                {shown ? <ToolList view={view} agent={a} name={name} busy={busy} save={(change) => save(a.mode, change)} /> : null}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </section>
  );
}
