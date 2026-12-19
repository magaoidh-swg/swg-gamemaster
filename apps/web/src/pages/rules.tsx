// Rules: what this server allows at all, for everyone (#322, #426, #511). Four profiles by the kind of server, Official,
// Personal, Testing or Custom, each a card with the kind of server it is for, whether the character builder fits it, a
// tick for what it allows and a cross for what it refuses, and under Custom each switch and each agent's tools
// (rules-tools.tsx, #427).
// Every line comes from the service (packages/core/ruleset.ts): the page writes none of them. The service holds each
// switch on every call; loosening asks for the web application's password again.
import { useEffect, useState } from "react";
import { Check, Lock, X } from "lucide-react";
import { toast } from "sonner";
import { Loading, Page, Section } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAgain } from "@/components/password-again";
import { TestCharacters } from "@/components/agent-parts";
import { useScrollToHash } from "@/hooks/use-scroll-to-hash";
import { api, type ModeList } from "@/lib/api";
import { useHas } from "@/lib/server";
import { when } from "@/lib/format";
import { useLoad } from "@/lib/live";
import { choiceButton, grouped, looserLine, loosens, profileLines, rulesSource, type RuleLine, type RulesView } from "@/lib/rules";
import { ActionsOff } from "@/pages/operate";
import { AgentToolsSection, useAgentTools } from "@/pages/rules-tools";
import { canProposeToolRestore } from "@/lib/agent-tools";
import { PageFormLines, usePageForm } from "@/components/page-form";
import { rulesForm } from "@/lib/plain-forms";

type Change = { ruleset?: string | null; switches?: Record<string, string> };

function useSave(onSaved: (v: RulesView) => void) {
  const again = useAgain();
  const [busy, setBusy] = useState(false);
  const save = async (change: Change) => {
    setBusy(true);
    try {
      const v = await again((password) => api.saveRuleset({ ...change, ...(password ? { password } : {}) }));
      onSaved(v);
      toast.success(v.line ? `${v.line[0]?.toUpperCase()}${v.line.slice(1)}.` : "Saved.");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { save, busy };
}

/**
 * The switches a server can use (#330): a rehearsal needs stories, and the test list a Tester key. One that cannot hold
 * anything on this server is not shown, here or in a profile's list.
 */
export function useShownSwitches(): (v: RulesView) => RulesView {
  const there = useHas();
  const modes = useLoad(() => api.modes().catch(() => undefined), []);
  const tester = Boolean(modes.data?.modes.some((m) => m.name === "qa" && m.testCharacters));
  return (v) => ({ ...v, switches: v.switches.filter((s) => (s.id !== "rehearsals" || there("stories")) && (s.id !== "testList" || tester)) });
}

/** A green tick for what is allowed, a red cross for what is refused, said in words to a screen reader. */
export function Mark({ allowed }: { allowed: boolean }) {
  return (
    <>
      {allowed ? <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <X aria-hidden className="mt-0.5 size-4 shrink-0 text-red-600" />}
      <span className="sr-only">{allowed ? "Allowed: " : "Refused: "}</span>
    </>
  );
}

/** A list of what is allowed and refused. */
function Lines({ lines }: { lines: RuleLine[] }) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {lines.map((l) => (
        <li key={l.switch} className="flex items-start gap-2">
          <Mark allowed={l.allowed} />
          <span>{l.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** The four profiles, a card each: the kind of server it is for, the character builder, what it allows and refuses, and the button that chooses it. */
export function Choice({ v: all, onSaved }: { v: RulesView; onSaved: (v: RulesView) => void }) {
  const { save, busy } = useSave(onSaved);
  const v = useShownSwitches()(all);
  return (
    <div className="grid gap-4 sm:grid-cols-2 @min-[65rem]/main:grid-cols-4">
      {v.rulesets.map((r) => {
        const current = v.ruleset === r.id;
        const lines = profileLines(v, r);
        const button = choiceButton(v, r);
        return (
          <Card key={r.id} className={current ? "ring-2 ring-primary" : undefined} aria-current={current ? "true" : undefined}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                {r.label}
                {current ? <Badge>This server</Badge> : null}
              </CardTitle>
              <CardDescription className="@min-[65rem]/main:min-h-16">{r.means}.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col gap-3">
              {r.builder ? <p className="text-xs text-muted-foreground">{r.builder}.</p> : null}
              {lines.length ? <Lines lines={lines} /> : null}
              {r.holds?.length ? (
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Still holds</p>
                  <ul className="flex flex-col gap-1 text-sm">
                    {r.holds.map((h) => (
                      <li key={h} className="flex items-start gap-2">
                        <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">Restarts, dangerous code, and changes to another player's protected character carry approval reasons under every profile, which a Developer key set to “Nothing waits” skips.</p>
                </div>
              ) : null}
              {button ? (
                <Button size="sm" className="mt-auto" variant={current ? "outline" : "default"} disabled={busy} onClick={() => void save({ ruleset: r.id })}>
                  {button}
                </Button>
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

/** One switch, a row: its value (a select under Custom, else a badge), each value with its tick or cross, and what a refusal looks like. */
function SwitchRow({ s, v, onSaved }: { s: RulesView["switches"][number]; v: RulesView; onSaved: (v: RulesView) => void }) {
  const { save, busy } = useSave(onSaved);
  const value = s.values.find((x) => x.value === s.value);
  const editable = v.actions && v.ruleset === "custom";
  return (
    <div id={`switch-${s.id}`} className="grid scroll-mt-4 gap-x-6 gap-y-2 py-3 first:pt-0 last:pb-0 md:grid-cols-[17rem_1fr]">
      <div className="flex flex-col items-start gap-2">
        <h3 className="text-sm font-medium">{s.title}</h3>
        {editable ? (
          <Select value={s.value} disabled={busy} onValueChange={(x) => void save({ switches: { [s.id]: x } })}>
            <SelectTrigger size="sm" className="w-56" aria-label={s.title}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {s.values.map((x) => (
                <SelectItem key={x.value} value={x.value}>
                  {x.label}
                  {loosens(s, x.value) ? " (looser)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Badge variant="secondary">{value?.label ?? s.value}</Badge>
        )}
        {s.held ? null : <Badge variant="outline">Not held by this version yet</Badge>}
      </div>
      <div className="flex flex-col gap-1.5">
        <ul className="flex flex-col gap-1 text-sm">
          {s.values.map((x) => (
            <li key={x.value} title={x.means} className={`flex items-start gap-2 ${x.value === s.value ? "" : "text-muted-foreground"}`} aria-current={x.value === s.value ? "true" : undefined}>
              <Mark allowed={x.allowed ?? false} />
              <span>
                <span className={x.value === s.value ? "font-medium" : undefined}>{x.label}</span>: {x.line}
              </span>
            </li>
          ))}
        </ul>
        {s.whenRefused ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium">When it refuses: </span>
            {s.whenRefused}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function RulesPage() {
  const loaded = useLoad(() => api.ruleset(), []);
  const shown = useShownSwitches();
  const [saved, setSaved] = useState<RulesView>();
  useEffect(() => setSaved(undefined), [loaded.data]);
  const { save, busy } = useSave(setSaved);
  const tools = useAgentTools((saved ?? loaded.data)?.ruleset);
  return (
    <Page title="Rules" hint="What this server allows, for everyone.">
      <Loading of={loaded}>
        {(first: RulesView) => {
          const v = shown(saved ?? first);
          return (
            <>
              {v.actions ? null : <ActionsOff />}
              <RulesWriter v={v} save={save} on={v.actions && !canProposeToolRestore(tools.view, tools.open)} />
              <Section title="Profile">
                <Choice v={saved ?? first} onSaved={setSaved} />
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="flex flex-col gap-0.5">
                    <p className="text-sm">{rulesSource(v, when)}</p>
                    <p className={v.open ? "text-sm text-amber-600 dark:text-amber-400" : "text-xs text-muted-foreground"} role={v.open ? "note" : undefined}>
                      {looserLine(v)}
                    </p>
                    {(v.notes ?? []).map((n) => (
                      <p key={n} className="text-sm text-amber-600 dark:text-amber-400" role="note">
                        {n}
                      </p>
                    ))}
                  </div>
                  {v.actions && v.from === "saved" ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void save({ ruleset: null })}>
                      Use the configuration
                    </Button>
                  ) : null}
                </div>
              </Section>
              {grouped(v).map((g) => (
                <Section key={g.id} title={g.title}>
                  <Card>
                    <CardContent className="flex flex-col divide-y">
                      {g.switches.map((s) => (
                        <SwitchRow key={s.id} s={s} v={v} onSaved={setSaved} />
                      ))}
                    </CardContent>
                  </Card>
                </Section>
              ))}
              <AgentToolsSection {...tools} />
              <TestList />
            </>
          );
        }}
      </Loading>
    </Page>
  );
}

/**
 * The Rules as the Writer can reach them (#481): every change here is saved at once, so the Writer only proposes. A
 * proposal waits under the page until the person presses Use, which is the same save as choosing it here: a change that
 * loosens the server asks for the password again.
 */
function RulesWriter({ v, save, on }: { v: RulesView; save: (change: Change) => Promise<boolean>; on: boolean }) {
  const form = rulesForm(v);
  // what the page shows is what is saved: every change here is saved as it is made
  const values = { profile: v.ruleset, ...Object.fromEntries(v.switches.map((s) => [s.id, s.value])) };
  const writer = usePageForm(form, values, () => undefined, {
    saved: values,
    // each of the Rules' proposals is one field's: the profile, or one switch
    use: async (taken) => {
      const change = Object.entries(taken)[0];
      if (!change) return false;
      const [field, value] = change;
      return save(field === "profile" ? { ruleset: value } : { switches: { [field]: value } });
    },
    on,
  });
  return <PageFormLines form={form} writer={writer} />;
}

/** What being on the test list means: the same ticks and crosses as a profile's card. */
const TEST_LIST_LINES: RuleLine[] = [
  { switch: "tester", allowed: true, text: "A Tester key may change them, and nobody else" },
  { switch: "exempt", allowed: true, text: "Exempt from the switches above" },
  { switch: "players", allowed: false, text: "A player's character, or a protected one" },
];

/**
 * The test list (#328: from the Modes page): who a Tester key may change, and who the ruleset exempts. Kept with the QA
 * mode's settings; a server whose driver has no tester has none.
 */
function TestList() {
  const modes = useLoad(() => api.modes().catch(() => undefined), []);
  const [saved, setSaved] = useState<ModeList>();
  useEffect(() => setSaved(undefined), [modes.data]);
  const list = saved ?? modes.data;
  const qa = list?.modes.find((m) => m.name === "qa" && m.testCharacters);
  useScrollToHash(Boolean(qa));
  if (!list || !qa) return null;
  return (
    <section id="test-list" className="flex scroll-mt-4 flex-col gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">Test list</h2>
      <Card>
        <CardContent className="flex flex-col gap-3">
          <Lines lines={TEST_LIST_LINES} />
          <TestCharacters mode={qa} actions={list.actions} onSaved={setSaved} />
        </CardContent>
      </Card>
    </section>
  );
}
