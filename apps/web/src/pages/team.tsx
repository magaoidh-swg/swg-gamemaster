// The Agents pages (#328, #425, #510): In-game agents, a tab for each agent players reach in game by a tell
// (Support, the Game Master), and External agents, a tab for each that works outside the game (the Writer),
// one agent shown at a time. Its header has the switch that turns it on or
// off; under it, short sections: its names in game, what it may do, its limits, its model, and its
// prompts and lessons. The address's hash opens a tab (/agents#support, /agents/external#author) or a
// name's row (/agents#name-holocron). The Tester and Developer keys are on Connect a coding agent; the
// reviewer's switch beside Review feedback.
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { Autonomy, Marks, Part, Policy } from "@/components/agent-parts";
import { DataList, type ListSort } from "@/components/data-table";
import { EFFORT_LABEL, ModelFields, useModelFieldsOf, type ModelChoice } from "@/components/model-picker";
import { PageFormLines, usePageForm, type PageFormWriter } from "@/components/page-form";
import { Empty, Expand, Loading, Page } from "@/components/rows";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useScrollToHash } from "@/hooks/use-scroll-to-hash";
import { agentState, connectsWith, offMeans } from "@/lib/agents";
import { api, studio, type Agent, type AgentList, type BuiltInPrompt, type Lesson, type LessonList as Lessons, type Mode, type ModeList, type NameList, type PromptSlotView, type PromptsView, type StudioSettings, type TellName } from "@/lib/api";
import { ago, when } from "@/lib/format";
import { LESSON_LIMITS, isNames, nameScope, SCOPES, scopeLine, toolOf } from "@/lib/lessons";
import { useLoad } from "@/lib/live";
import { toolLabel } from "@/lib/modes";
import { agentToolsLink, toolsCount } from "@/lib/agent-tools";
import { accessWords, forwardedLine, FORWARDING_UNKNOWN, nameAnswersWords, nameFindText, nameOnWords, waitingNamesText } from "@/lib/names";
import type { RulesView } from "@/lib/rules";
import type { TableFilter } from "@/lib/table";
import { JOB_PARTS, jobField, agentsOf } from "@/lib/plain-forms";
import { AGENTS_PAGE, EXTERNAL_PAGE, lastAnswered, limitMarks, modelOf, namesOf, rulesFor, runsRecommended, tabOf, teamAgents, teamTitle, type AgentGroup, type AgentModel } from "@/lib/team";
import { useHas } from "@/lib/server";
import { cn } from "@/lib/utils";
import { LessonList } from "@/pages/memory";
import { NameForm, NameRow } from "@/pages/names";
import { ActionsOff, useTools } from "@/pages/operate";
import { jobSlot, nameSlot, SlotCard } from "@/pages/prompts";

/** What the whole page read once, for every agent. */
interface Shared {
  agents: AgentList;
  modes?: ModeList;
  names?: NameList;
  rules?: RulesView;
  turns?: Array<{ name: string; mode: string; state: string; ended?: string }>;
  prompts?: PromptsView;
  built?: BuiltInPrompt[];
  lessons?: Lessons;
  settings?: StudioSettings;
  /** The Studio service did not answer: no model can be shown or chosen. */
  studioProblem?: string;
  /** This server has the Model use page (the Studio service's jobs or the runner's turns). */
  usage: boolean;
  /** This server keeps the runner's turns. */
  turnsPage: boolean;
  /** This server plays stories, so a rehearsal can be on. */
  stories: boolean;
  labels: ReadonlyMap<string, string | undefined>;
  reload: () => void;
  setModes: (m: ModeList) => void;
  setSettings: (s: StudioSettings) => void;
  /** Unsaved model of each agent, as Settings holds each job's (#586). */
  drafts: Record<string, ModelChoice>;
  setDrafts: (next: (d: Record<string, ModelChoice>) => Record<string, ModelChoice>) => void;
  /** The page's form of every agent's model, and what the Writer did in it. */
  form?: ReturnType<typeof agentsOf>["form"];
  writer?: PageFormWriter;
  /** A name's form is open: the page lends that, and not the agents' models. */
  nameForm: (open: boolean) => void;
}

const LINK = "underline underline-offset-4 hover:text-foreground";

/** A section of an agent: a heading, what is beside it, and its parts. */
const Group = ({ title, aside, className, children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={cn("flex flex-col gap-4 rounded-lg border p-4", className)}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 className="text-sm font-semibold">{title}</h3>
      {aside ? <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">{aside}</div> : null}
    </div>
    {children}
  </section>
);

/** A model as a line: its name, its provider, its effort. */
const modelLine = (m: { provider: string; model: string; effort: string }, shared: Shared) => `${m.model || "no model"} (${shared.settings?.providers.find((p) => p.id === m.provider)?.label ?? m.provider}), effort ${EFFORT_LABEL[m.effort] ?? m.effort}`;

/** The agent's own model and effort, or the job's it follows, with the recommended one and a try. */
function ModelPart({ role, title, model, shared }: { role: string; title: string; model: AgentModel; shared: Shared }) {
  const providers = shared.settings?.providers ?? [];
  const saved: ModelChoice = { provider: model.provider as never, model: model.model, effort: model.effort as never };
  const draft = shared.drafts[role] ?? saved;
  const f = useModelFieldsOf(draft, (next) => shared.setDrafts((d) => ({ ...d, [role]: next })));
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [tried, setTried] = useState<{ ok: boolean; seconds: number; text: string }>();
  const changed = !model.own || f.provider !== model.provider || f.model !== model.model || f.effort !== model.effort;
  // a proposal the person used fills the fields: the editor opens so they can read them and save
  useEffect(() => {
    if (shared.drafts[role]) setOpen(true);
  }, [role, shared.drafts]);
  const act = async (work: () => Promise<StudioSettings>, done: string) => {
    setBusy(true);
    try {
      shared.setSettings(await work());
      shared.setDrafts(({ [role]: _, ...rest }) => rest);
      setTried(undefined);
      setOpen(false);
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const r = model.recommended;
  return (
    <>
      <p className="text-sm">
        <span className="font-medium">{modelLine(model, shared)}</span>
        {model.own ? null : (
          <span className="text-muted-foreground">
            {" · follows the job "}
            <Link className={LINK} to="/settings#job-answer">
              Answering a player in game
            </Link>
          </span>
        )}
      </p>
      {model.priced === false ? <p className="text-sm text-amber-700 dark:text-amber-400">This model has no known price: a limit in cents cannot be held on it.</p> : null}
      {model.problem ? <p className="text-sm text-destructive">{model.problem}</p> : null}
      {model.warning ? <p className="text-sm text-destructive">{model.warning}</p> : null}
      {r && !runsRecommended(model) ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Recommended: {modelLine(r, shared)}</span>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => studio.saveAgentModel(role, { provider: r.provider as never, model: r.model, effort: r.effort as never }), `${title} runs on ${r.model} from its next turn.`)}>
            Use it
          </Button>
        </div>
      ) : null}
      {shared.form && shared.writer ? <PageFormLines form={shared.form} writer={shared.writer} only={[role]} /> : null}
      {open ? (
        <div className="flex flex-col gap-3 rounded-md border p-3">
          <ModelFields id={`agent-${role}`} label={`${title}'s`} f={f} providers={providers} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy || !f.model.trim() || !changed} onClick={() => void act(() => studio.saveAgentModel(role, { provider: f.provider, model: f.model.trim(), effort: f.effort }), `${title} runs on ${f.model.trim()} from its next turn.`)}>
              Save
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                shared.setDrafts(({ [role]: _, ...rest }) => rest);
                setOpen(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={busy || !providers.length} onClick={() => setOpen(true)}>
            {model.own ? "Change" : "Give it its own"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setTried(undefined);
              try {
                setTried(await studio.tryAgentModel(role));
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Working…" : "Try it"}
          </Button>
          {model.own ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => studio.clearAgentModel(role), `${title} follows "Answering a player in game" again.`)}>
              Follow the job&apos;s model
            </Button>
          ) : null}
        </div>
      )}
      {tried ? (
        <p className={tried.ok ? "text-sm" : "text-sm text-destructive"}>
          {tried.ok ? `It answered in ${tried.seconds} s: ` : `It did not answer (${tried.seconds} s): `}
          {tried.text}
        </p>
      ) : null}
    </>
  );
}

/** A job of the Studio service's that belongs to this agent, read only: its model is chosen on Settings. */
function JobLine({ job, shared }: { job: string; shared: Shared }) {
  const j = shared.settings?.jobs.find((x) => x.job === job);
  if (!j) return null;
  return (
    <div className="contents">
      <dt>
        <Link className={cn(LINK, "text-muted-foreground")} to={`/settings#job-${job}`}>
          {j.label}
        </Link>
      </dt>
      <dd className="font-medium">{modelLine(j, shared)}</dd>
    </div>
  );
}

/** A prompt, in versions, for one slot. */
function PromptOf({ slot, shared }: { slot: ReturnType<typeof nameSlot>; shared: Shared }) {
  const [saved, setSaved] = useState<PromptSlotView>();
  const views = shared.prompts;
  if (!views) return null;
  const view = saved ?? [...views.slots, ...views.names].find((s) => s.slot === slot.slot) ?? { slot: slot.slot, versions: [] };
  return (
    <SlotCard
      key={`${slot.slot}-${view.live?.version ?? 0}-${view.versions.length}`}
      builtIn={slot}
      view={view}
      actions={views.actions}
      onSaved={(v) => {
        setSaved(v);
        shared.reload();
      }}
    />
  );
}

/** How many lessons of a scope, or of a name with its tools, are active. */
const activeLessons = (all: Lessons | undefined, scope: string): number => {
  const name = /^name:(.+)$/.exec(scope)?.[1];
  return (all?.lessons ?? []).filter((l) => l.state === "active" && (name ? isNames(l.scope, name) : l.scope === scope)).length;
};

/** The lessons of one scope or one name with its tools, and a line to write one. `tools`: a name's tools, for a lesson about one. */
function LessonsOf({ scope, label, tools, shared }: { scope: string; label: string; tools?: string[]; shared: Shared }) {
  const [text, setText] = useState("");
  const [tool, setTool] = useState("");
  const [busy, setBusy] = useState(false);
  const all = shared.lessons;
  if (!all) return null;
  const forName = scope.startsWith("name:");
  const key = scope.slice("name:".length);
  const mine: Lesson[] = all.lessons.filter((l) => (forName ? isNames(l.scope, key) : l.scope === scope));
  const add = async () => {
    setBusy(true);
    try {
      await api.addLesson({ text: text.trim(), scope: forName && tool ? nameScope(key, tool) : scope });
      toast.success("Kept: the next run of its scope gets it");
      setText("");
      shared.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">{scopeLine(scope, mine.filter((l) => l.state === "active").length, label)}</p>
      <LessonList lessons={mine} actions={all.actions} onChanged={shared.reload} toolOfLesson={forName ? (l) => toolOf(l.scope, key) : undefined} />
      {all.actions ? (
        <div className="flex flex-wrap items-center gap-2">
          {forName && tools?.length ? (
            <Select value={tool || "whole"} onValueChange={(v) => setTool(v === "whole" ? "" : v)}>
              <SelectTrigger className="w-48" aria-label="Its whole work, or one tool">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="whole">All of its work</SelectItem>
                {tools.map((t) => (
                  <SelectItem key={t} value={t}>
                    {`Its use of ${t}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <Input className="min-w-0 flex-1" aria-label={`A lesson: ${label}`} placeholder="Players here are new: say where the shuttleport is." maxLength={LESSON_LIMITS.text} value={text} onChange={(e) => setText(e.target.value)} />
          <Button size="sm" disabled={busy || !text.trim()} onClick={() => void add()}>
            Keep it
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The switch that turns an agent on or off, in its header. On is at once; off is confirmed, with what it does that the
 * switch cannot show. The same call for every key the agent comes with: this application refuses it while it is off.
 */
function OnOff({ agent, title, shared }: { agent: Agent; title: string; shared: Shared }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const on = agentState(agent) === "on";
  const configured = shared.agents.fixed.find((f) => f.role === agent.defined);
  const id = `switch-${agent.id}`;
  const run = async (next: boolean) => {
    setBusy(true);
    try {
      await api.switchAgent(agent.id, next);
      toast.success(`${title} is ${next ? "on" : "off"}.`);
      shared.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
    setAsking(false);
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <Switch id={id} checked={on} disabled={busy || !shared.agents.actions} onCheckedChange={(next) => (next ? void run(true) : setAsking(true))} />
        <Label htmlFor={id} className="w-7 text-sm font-medium">
          <span className="sr-only">{title}: </span>
          {on ? "On" : "Off"}
        </Label>
      </div>
      {on || !agent.off ? null : (
        <p className="text-xs text-muted-foreground">
          Since {when(agent.off)}
          {agent.offBy ? `, by ${agent.offBy}` : ""}
        </p>
      )}
      <AlertDialog open={asking} onOpenChange={(open) => (open ? undefined : setAsking(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Switch {title} off?</AlertDialogTitle>
            <AlertDialogDescription>{offMeans(agent, configured?.variable)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(e) => {
                // the dialog closes when the call has answered, not before
                e.preventDefault();
                void run(false);
              }}
            >
              Switch off
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * Whether the agent shows its keys: only when a program can connect as the agent, or when something is wrong. An agent that
 * runs here with no key left to take away, or the Writer with the Studio service's key, has nothing to set up.
 */
function keysToShow(agent: Agent, mode: Mode | undefined, fixed: ReadonlyArray<{ role: string; variable: string }>): boolean {
  if (mode?.tokenAs || agent.revoked || agent.runs !== "here") return true;
  const configured = fixed.some((f) => f.role === agent.defined);
  if (agent.defined === "author") return !configured;
  return agent.keyed || configured;
}

/** How a program could still connect as the agent: the key of the configuration, or a key made before every agent ran here. */
function Keys({ agent, mode, shared }: { agent: Agent; mode?: Mode; shared: Shared }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const takeAway = async () => {
    setBusy(true);
    try {
      await api.disconnectAgent(agent.id);
      toast.success("The key made before is taken away.");
      shared.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
    setAsking(false);
  };
  return (
    <Part title="Keys">
      <p className="text-sm">{connectsWith(agent, shared.agents.fixed)}</p>
      {mode?.tokenAs ? (
        <p className="text-sm text-destructive" role="alert">
          Its key is set under the old name <span className="font-mono text-xs">{mode.tokenAs}</span>. It works for this release; rename it to <span className="font-mono text-xs">{mode.tokenVariable}</span>.
        </p>
      ) : null}
      {agent.keyed && !agent.refused && shared.agents.actions ? (
        <div>
          <Button size="sm" variant="outline" onClick={() => setAsking(true)}>
            Take the key away
          </Button>
          <AlertDialog open={asking} onOpenChange={(open) => (open ? undefined : setAsking(false))}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Take the key away?</AlertDialogTitle>
                <AlertDialogDescription>A program that connects with the key made here is refused from now on.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={busy}
                  onClick={(e) => {
                    e.preventDefault();
                    void takeAway();
                  }}
                >
                  Take the key away
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ) : null}
    </Part>
  );
}

const NAME_FILTERS: TableFilter<TellName>[] = [
  { id: "on", label: "Switched", value: (n) => (n.on ? "on" : "off"), word: (v) => nameOnWords(v === "on") },
  { id: "who", label: "Who may use it", value: (n) => n.access, word: (a) => accessWords(a).label },
  { id: "answers", label: "Answers", value: (n) => (n.answers ? "yes" : "waiting"), word: (v) => nameAnswersWords(v === "yes") },
];

const NAME_SORTS: ListSort<TellName>[] = [
  { id: "name", label: "Name, A to Z", reverse: "Name, Z to A", value: (n) => n.name.toLowerCase() },
  { id: "saved", label: "Saved last", reverse: "Saved first", value: (n) => n.updated, first: "desc" },
];

/** The names of one agent as the shared list inside its tab (#489): cards, a text filter, selects, a sort, pages. */
function NameCards({ names, list, agent, answer, empty, onChanged, onOpenChange }: { names: TellName[]; list: NameList; agent?: string; answer?: AgentModel; empty: ReactNode; onChanged: () => void; onOpenChange?: (open: boolean) => void }) {
  const { hash } = useLocation();
  const linked = /^#name-(.+)$/i.exec(hash.startsWith("#") ? hash : `#${hash}`)?.[1];
  const show = linked ? names.find((n) => n.name.toLowerCase() === linked.toLowerCase()) : undefined;
  return (
    <DataList
      inner
      rows={names}
      rowKey={(n) => n.name.toLowerCase()}
      filters={NAME_FILTERS}
      sorts={NAME_SORTS}
      sort={{ by: "name", dir: "asc" }}
      text={nameFindText}
      find="A name, e.g. holocron"
      empty={empty}
      {...(show ? { show: show.name.toLowerCase() } : {})}
    >
      {(page) => (
        <ul className="flex flex-col divide-y rounded-lg border">
          {page.map((n) => (
            <NameRow key={n.name} name={n} list={list} {...(agent ? { agent } : {})} {...(answer ? { answer } : {})} onChanged={onChanged} {...(onOpenChange ? { onOpenChange } : {})} />
          ))}
        </ul>
      )}
    </DataList>
  );
}

/** The agent's names in game, each with who may use it and its limits, and the form that adds one. */
function Names({ role, title, mode, model, shared }: { role: string; title: string; mode?: Mode; model?: AgentModel; shared: Shared }) {
  const [adding, setAdding] = useState(false);
  const list = shared.names;
  const listed = list?.modes.find((m) => m.name === role);
  if (!list || !listed) return <p className="text-sm text-muted-foreground">This application does not read this game&apos;s tells, so no name in game reaches an agent.</p>;
  const names = namesOf(list.names, role);
  return (
    <>
      <NameCards
        names={names}
        list={list}
        agent={role}
        {...(model ? { answer: model } : {})}
        empty={
          <>
            No name yet: players cannot reach {title}.{mode?.everyTool ? " An agent that holds every tool can never be given a name everyone may use." : ""}
          </>
        }
        onChanged={shared.reload}
        onOpenChange={shared.nameForm}
      />
      {list.actions ? (
        adding ? (
          <div className="rounded-md border p-3">
            <NameForm
              key={role}
              list={list}
              agent={role}
              {...(model ? { answer: model } : {})}
              onOpenChange={shared.nameForm}
              onSaved={() => {
                setAdding(false);
                shared.reload();
              }}
              onCancel={() => setAdding(false)}
            />
          </div>
        ) : (
          <div>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              Add a name
            </Button>
          </div>
        )
      ) : null}
    </>
  );
}

/** One agent: its header with the switch, and its sections. */
function AgentTab({ agent, shared }: { agent: Agent; shared: Shared }) {
  const role = agent.defined as string;
  const title = teamTitle(role, agent.name);
  const mode = shared.modes?.modes.find((m) => m.name === role);
  const listed = shared.names?.modes.find((m) => m.name === role);
  // answered in game: what the names say of the agent; on a service that reads no tells, every agent but the Writer
  const inside = listed ? listed.inside === true : role !== "author";
  const names = namesOf(shared.names?.names ?? [], role);
  const answer = shared.settings?.jobs.find((j) => j.job === "answer");
  const model = inside ? modelOf(role, shared.settings?.agents, answer) : undefined;
  const ruled = rulesFor(role, shared.rules).filter((r) => r.id !== "rehearsals" || shared.stories);
  const last = lastAnswered(shared.turns ?? [], shared.names?.names ?? [], shared.names?.words ?? {}, role);
  const only = new Map((mode?.only ?? []).map((o) => [o.tool, o]));
  // the tools a person switched off for this agent on the Rules page, as the service holds them now (#427)
  const off = new Set(mode?.toolsOff ?? []);
  // Core3's Game Master does nothing but requests: under "nobody may ask for themselves" no player gets an answer (#510)
  const nobodyAsks = role === "staff" && shared.rules?.switches.find((s) => s.id === "forSelf")?.value === "nobody";
  const told = names.filter((n) => n.on && n.answers).map((n) => `/tell ${n.name.toLowerCase()}`);
  const chatNames = shared.names?.chatNames?.length ? shared.names.chatNames : shared.names?.chatName ? [shared.names.chatName] : [];
  const answered = names.filter((n) => n.answers);
  const jobs = role === "author" ? (shared.built ?? []).filter((b) => ["chat", "story", "arc"].includes(b.job)) : [];
  const scopes = role === "author" && shared.lessons ? SCOPES.filter(([s]) => ["all", "job:chat", "job:story", "job:arc"].includes(s)) : [];
  const everyName = SCOPES.find(([s]) => s === "names")?.[1] ?? "Every name in game";
  const written = inside ? (shared.prompts || shared.lessons ? answered.length > 0 : false) || Boolean(shared.lessons) : jobs.length > 0 || scopes.length > 0;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {title}
            {nobodyAsks ? (
              <Badge variant="destructive" asChild>
                <Link to="/rules">Nobody may ask it for anything under this server&apos;s ruleset</Link>
              </Badge>
            ) : null}
          </h2>
          <p className="max-w-3xl text-sm">{agent.about ?? mode?.summary}</p>
          {inside ? (
            <p className="text-sm">{told.length ? <>Players reach it in game by {told.join(" or ")}.</> : <span className="text-muted-foreground">No name in game answers for it: players cannot reach it.</span>}</p>
          ) : agent.reached ? (
            <p className="text-sm">Not in the game: it {agent.reached}. A tell to its name is answered with that.</p>
          ) : null}
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {inside && shared.turnsPage ? <span title={last}>{last ? `Last answered a player ${ago(last)}` : "No answer among the latest turns"}</span> : null}
            {agent.lastUsed ? <span title={agent.lastUsed}>Last call with a key of its own {ago(agent.lastUsed)}</span> : null}
            <Link className={LINK} to={`/activity?agent=${agent.id}`}>
              Activity
            </Link>
            {agent.waiting ? (
              <Link className={cn(LINK, "text-amber-700 dark:text-amber-400")} to="/approvals">
                {agent.waiting === 1 ? "1 approval waiting" : `${agent.waiting} approvals waiting`}
              </Link>
            ) : null}
          </p>
        </div>
        <OnOff agent={agent} title={title} shared={shared} />
      </header>
      {inside ? (
        <Group title="Names in game" aside={chatNames.length ? <span>chatNames says the game hands over: {chatNames.join(", ")}</span> : undefined}>
          {names.length ? (
            <p className="text-sm" data-forwarded>
              Which of its names the game hands over: {forwardedLine(names.map((n) => n.name), chatNames, shared.names?.heard)} <span className="text-muted-foreground">{FORWARDING_UNKNOWN}</span>
            </p>
          ) : null}
          <Names role={role} title={title} mode={mode} {...(model ? { model } : {})} shared={shared} />
        </Group>
      ) : names.length && shared.names ? (
        <Group title="Names kept from before">
          <NameCards names={names} list={shared.names as NameList} empty="No name kept from before." onChanged={shared.reload} onOpenChange={shared.nameForm} />
        </Group>
      ) : null}
      <div className="grid items-start gap-4 @min-[49rem]/main:grid-cols-2">
        <Group title="What it may do">
          {mode ? (
            <Part title="Acts on">
              <p className="text-sm">{mode.actsText}</p>
            </Part>
          ) : null}
          {mode ? <Policy mode={mode} title={title} actions={shared.modes?.actions ?? false} onSaved={shared.setModes} {...(role === "author" ? { note: "Every draft waits for you on the Server lore page, whatever is chosen here." } : {})} /> : null}
          {mode ? <Autonomy mode={mode} title={title} actions={shared.modes?.actions ?? false} onSaved={shared.setModes} /> : null}
          {mode ? (
            <Part
              title="Tools"
              {...(shared.rules?.ruleset === "custom" && !mode.everyTool
                ? {
                    aside: (
                      <Link className={LINK} to={agentToolsLink(mode.name)}>
                        Rules
                      </Link>
                    ),
                  }
                : {})}
            >
              <Expand summary={toolsCount(mode.tools.length, off.size)}>
                <ul className="flex flex-col gap-1 text-sm">
                  {mode.tools.map((t) => (
                    <li key={t} className={off.has(t) ? "text-muted-foreground" : undefined}>
                      <Link className={cn("underline-offset-4 hover:underline", off.has(t) && "line-through")} to={`/tools/${t}`}>
                        {toolLabel(t, shared.labels)}
                      </Link>
                      {off.has(t) ? " · switched off" : null}
                      {only.has(t) ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · only {only.get(t)?.arg}: {only.get(t)?.values.join(", ")}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Expand>
            </Part>
          ) : null}
          {keysToShow(agent, mode, shared.agents.fixed) ? <Keys agent={agent} mode={mode} shared={shared} /> : null}
        </Group>
        <Group title="Limits">
          {mode ? <Marks items={limitMarks(mode.limits)} /> : null}
          {ruled.length ? (
            <Part
              title="This server's ruleset"
              aside={
                <Link className={LINK} to="/rules">
                  Rules
                </Link>
              }
            >
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {ruled.map((r) => (
                  <div key={r.id} className="contents" title={r.means}>
                    <dt className="text-muted-foreground">{r.title}</dt>
                    <dd className="font-medium">{r.label}</dd>
                  </div>
                ))}
              </dl>
            </Part>
          ) : null}
        </Group>
      </div>
      <div className="grid items-start gap-4 @min-[49rem]/main:grid-cols-2">
        {inside || role === "author" ? (
          <Group
            title={role === "author" ? "Models" : "Model"}
            aside={
              inside ? (
                <>
                  {shared.turnsPage ? (
                    <Link className={LINK} to="/turns">
                      Turns
                    </Link>
                  ) : null}
                  {shared.usage ? (
                    <Link className={LINK} to="/usage">
                      Model use
                    </Link>
                  ) : null}
                </>
              ) : undefined
            }
          >
            {model ? <ModelPart key={`${model.provider}-${model.model}-${model.effort}-${model.own}`} role={role} title={title} model={model} shared={shared} /> : null}
            {inside && !model ? <p className="text-sm text-muted-foreground">{shared.studioProblem ? `The Studio service is not answering: ${shared.studioProblem}` : "This stack has no job that answers players: nothing in game is answered here."}</p> : null}
            {role === "gamemaster" && shared.settings?.jobs.some((j) => j.job === "voice") ? (
              <Part title="Characters' voices">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <JobLine job="voice" shared={shared} />
                </dl>
              </Part>
            ) : null}
            {role === "author" ? (
              shared.settings?.jobs.some((j) => ["chat", "story", "arc"].includes(j.job)) ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <JobLine job="chat" shared={shared} />
                  <JobLine job="story" shared={shared} />
                  <JobLine job="arc" shared={shared} />
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">{shared.studioProblem ? `The Studio service is not answering: ${shared.studioProblem}` : "This stack has no job that writes."}</p>
              )
            ) : null}
          </Group>
        ) : null}
        {written ? (
          <Group title="Prompts and lessons">
            {answered.length ? (
              <DataList
                inner
                rows={answered}
                rowKey={(n) => n.name.toLowerCase()}
                sorts={NAME_SORTS}
                sort={{ by: "name", dir: "asc" }}
                text={nameFindText}
                find="A name, e.g. holocron"
                empty="No name answered here yet."
              >
                {(page) =>
                  page.map((n) => {
                    const prompt = shared.prompts?.names.find((p) => p.name.toLowerCase() === n.name.toLowerCase());
                    if (!prompt && !shared.lessons) return null;
                    return (
                      <Part key={n.name} title={n.name}>
                        {prompt ? (
                          <Expand summary={`Prompt: ${prompt.live ? `version ${prompt.live.version}, live` : "built in"}`}>
                            <PromptOf slot={{ ...nameSlot(prompt), id: `prompt-${n.name.toLowerCase()}`, label: `The prompt of ${n.name}` }} shared={shared} />
                          </Expand>
                        ) : null}
                        {shared.lessons ? (
                          <Expand summary={`Lessons: ${activeLessons(shared.lessons, nameScope(n.name))} active`}>
                            <LessonsOf scope={nameScope(n.name)} label={n.name} tools={listed?.tools ?? []} shared={shared} />
                          </Expand>
                        ) : null}
                      </Part>
                    );
                  })
                }
              </DataList>
            ) : null}
            {inside && shared.lessons ? (
              <Part title={everyName}>
                <Expand summary={`Lessons: ${activeLessons(shared.lessons, "names")} active`}>
                  <LessonsOf scope="names" label={everyName} shared={shared} />
                </Expand>
              </Part>
            ) : null}
            {jobs.length ? (
              <Part title="Prompts">
                <DataList
                  inner
                  rows={jobs}
                  rowKey={(b) => b.slot}
                  sorts={[{ id: "label", label: "Name, A to Z", reverse: "Name, Z to A", value: (b) => b.label.toLowerCase() }]}
                  sort={{ by: "label", dir: "asc" }}
                  text={(b) => `${b.label} ${b.job} ${b.slot}`}
                  find="A job, e.g. story"
                  empty="No prompt of a job."
                >
                  {(page) =>
                    page.map((b) => (
                      <Expand key={b.slot} summary={b.label}>
                        <PromptOf slot={jobSlot(b)} shared={shared} />
                      </Expand>
                    ))
                  }
                </DataList>
              </Part>
            ) : null}
            {scopes.length ? (
              <Part title="Lessons">
                <DataList
                  inner
                  rows={scopes.map(([s, label]) => ({ s, label }))}
                  rowKey={(x) => x.s}
                  sorts={[{ id: "label", label: "Name, A to Z", reverse: "Name, Z to A", value: (x) => x.label.toLowerCase() }]}
                  sort={{ by: "label", dir: "asc" }}
                  text={(x) => `${x.label} ${x.s}`}
                  find="A scope, e.g. story"
                  empty="No lesson scope."
                >
                  {(page) =>
                    page.map(({ s, label }) => (
                      <Expand key={s} summary={`${label}: ${activeLessons(shared.lessons, s)} active`}>
                        <LessonsOf scope={s} label={label} shared={shared} />
                      </Expand>
                    ))
                  }
                </DataList>
              </Part>
            ) : null}
          </Group>
        ) : null}
      </div>
    </div>
  );
}

/** The words of each Agents page (#510). */
const PAGES: Readonly<Record<AgentGroup, { title: string; label: string; none: string }>> = {
  "in-game": { title: "In-game agents", label: "In-game agents", none: "This server's agents are made when this application starts. If none is listed, it could not write to its database: see its log." },
  external: { title: "External agents", label: "External agents", none: "No external agent works in this application on this server. Coding agents and test runners connect with a key: Connect a coding agent." },
};

export function AgentsPage({ group = "in-game" }: { group?: AgentGroup }) {
  const there = useHas();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const agents = useLoad(() => api.agents(), []);
  const modes = useLoad(() => api.modes().catch(() => undefined), []);
  const names = useLoad(() => api.names().catch(() => undefined), []);
  const rules = useLoad(() => api.ruleset().catch(() => undefined), []);
  const turns = useLoad(() => (there("turns") ? api.turns().catch(() => undefined) : Promise.resolve(undefined)), [there("turns")]);
  const prompts = useLoad(() => (there("studio") ? api.prompts().catch(() => undefined) : Promise.resolve(undefined)), [there("studio")]);
  const lessons = useLoad(() => (there("studio") ? api.lessons().catch(() => undefined) : Promise.resolve(undefined)), [there("studio")]);
  const built = useLoad(() => (there("studio") ? studio.prompts().catch(() => undefined) : Promise.resolve(undefined)), [there("studio")]);
  const tools = useTools();
  const [settings, setSettings] = useState<StudioSettings>();
  const [studioProblem, setStudioProblem] = useState<string>();
  useEffect(() => {
    studio.settings().then(setSettings, (e: unknown) => setStudioProblem(e instanceof Error ? e.message : String(e)));
  }, []);
  // What is chosen for each agent's model and not saved yet: what a person picked, or a proposal of the Writer's they used.
  const [drafts, setDrafts] = useState<Record<string, ModelChoice>>({});
  const [nameForms, setNameForms] = useState(0);
  const nameForm = (open: boolean) => setNameForms((n) => Math.max(0, n + (open ? 1 : -1)));
  const models = settings?.agents ?? [];
  const savedOf = (a: AgentModel): ModelChoice => ({ provider: a.provider as ModelChoice["provider"], model: a.model, effort: a.effort as ModelChoice["effort"] });
  const draftOf = (a: AgentModel): ModelChoice => drafts[a.role] ?? savedOf(a);
  // The page's form of every in-game agent's model (#586): one proposal per agent. While a name's form is open the
  // page lends that instead (a page lends the Writer one form at a time). External agents have no model of their own.
  const { form, saved } = agentsOf(settings);
  const values = Object.fromEntries(models.flatMap((a) => JOB_PARTS.map((part) => [jobField(a.role, part), draftOf(a)[part]])));
  const writer = usePageForm(form, values, () => undefined, {
    saved,
    fresh: async () => {
      const read = await studio.settings();
      setSettings(read);
      return agentsOf(read);
    },
    use: (taken) => {
      for (const a of models) {
        const mine = JOB_PARTS.filter((part) => taken[jobField(a.role, part)] !== undefined);
        if (mine.length) setDrafts((d) => ({ ...d, [a.role]: { ...draftOf(a), ...Object.fromEntries(mine.map((part) => [part, taken[jobField(a.role, part)]])) } as ModelChoice }));
      }
    },
    on: group === "in-game" && models.length > 0 && nameForms === 0,
  });
  // what a save answered is shown at once, until the next load replaces it
  const [savedModes, setSavedModes] = useState<ModeList>();
  useEffect(() => setSavedModes(undefined), [modes.data]);
  // a name's row is drawn once its agent's tab is the open one, which needs the names
  useScrollToHash(Boolean(agents.data && names.data !== undefined));
  const words = PAGES[group];
  const reload = () => {
    agents.reload();
    names.reload();
    prompts.reload();
    lessons.reload();
    built.reload();
  };
  return (
    <Page
      title={words.title}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link to={group === "external" ? AGENTS_PAGE : EXTERNAL_PAGE}>{group === "external" ? PAGES["in-game"].label : PAGES.external.label}</Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/rules">Rules</Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link to="/connect">Connect a coding agent</Link>
          </Button>
        </div>
      }
    >
      <Loading of={agents}>
        {(list: AgentList) => {
          const team = teamAgents(list.agents, group);
          const shared: Shared = {
            agents: list,
            ...(savedModes ?? modes.data ? { modes: savedModes ?? modes.data } : {}),
            ...(names.data ? { names: names.data } : {}),
            ...(rules.data ? { rules: rules.data } : {}),
            ...(turns.data ? { turns: turns.data.turns } : {}),
            ...(prompts.data ? { prompts: prompts.data } : {}),
            ...(built.data ? { built: built.data } : {}),
            ...(lessons.data ? { lessons: lessons.data } : {}),
            ...(settings ? { settings } : {}),
            ...(studioProblem ? { studioProblem } : {}),
            usage: there("usage"),
            turnsPage: there("turns"),
            stories: there("stories"),
            labels: new Map((tools?.tools ?? []).map((t) => [t.name, t.label])),
            reload,
            setModes: setSavedModes,
            setSettings,
            drafts,
            setDrafts,
            ...(group === "in-game" && models.length ? { form, writer } : {}),
            nameForm,
          };
          const waiting = names.data ? waitingNamesText(names.data.names) : undefined;
          const roles = team.map((a) => a.defined as string);
          const tab = tabOf(hash, roles, names.data?.names ?? []);
          if (!tab) return <Empty>{words.none}</Empty>;
          return (
            <>
              {list.actions ? null : <ActionsOff />}
              {group === "external" ? (
                <p className="max-w-3xl text-sm text-muted-foreground">
                  External agents are never told in game: a player&apos;s tell to one of their names is answered with where each is reached. Coding agents and test runners are external too, and connect with a key:{" "}
                  <Link className={LINK} to="/connect">
                    Connect a coding agent
                  </Link>
                  .
                </p>
              ) : null}
              {waiting ? (
                <p className="rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm" role="alert">
                  {waiting}
                </p>
              ) : null}
              {/* the open tab is the address's: a link to /agents#support opens it, and choosing a tab changes the address */}
              <Tabs value={tab} onValueChange={(role) => void navigate({ hash: role }, { replace: true })} className="gap-5">
                <TabsList variant="line" aria-label={words.title} className="h-auto w-full flex-wrap justify-start gap-x-2 gap-y-1 border-b pb-1 group-data-horizontal/tabs:h-auto">
                  {team.map((a) => {
                    const on = agentState(a) === "on";
                    return (
                      <TabsTrigger key={a.id} value={a.defined as string} className="h-9 flex-none gap-2 px-3 text-base">
                        <span className={cn("size-2.5 shrink-0 rounded-full", on ? "bg-emerald-500" : "border border-muted-foreground bg-transparent")} aria-hidden />
                        {teamTitle(a.defined as string, a.name)}
                        {on ? <span className="sr-only">, on</span> : <span className="text-xs font-normal text-muted-foreground">off</span>}
                      </TabsTrigger>
                    );
                  })}
                </TabsList>
                {team.map((a) => (
                  <TabsContent key={a.id} value={a.defined as string}>
                    <AgentTab agent={a} shared={shared} />
                  </TabsContent>
                ))}
              </Tabs>
            </>
          );
        }}
      </Loading>
    </Page>
  );
}
