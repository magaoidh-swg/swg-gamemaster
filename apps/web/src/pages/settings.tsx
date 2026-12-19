// Settings: where the models come from, and which model does which job.
//
// A provider is reached with an API key, or for a local one with its address. A key is stored on
// the server, encrypted, and is never sent back here: the page shows only whether one is set and
// how it ends. Each job then names a provider, one of the models it lists, and an effort.
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table";
import { Empty, Page, Section } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, studio, type JobSetting, type Overview, type ProviderSetting, type StudioSettings, type VoiceExam } from "@/lib/api";
import { ScheduleSettings, switchedWords, useSchedule } from "@/components/arc-schedule";
import { PageFormLines, usePageForm } from "@/components/page-form";
import { JOB_PARTS, jobField, settingsOf } from "@/lib/plain-forms";
import { useHas } from "@/lib/server";
import { holidayRows, type HolidayRow, type HolidaysView } from "@/lib/holidays";
import { useLoad } from "@/lib/live";
import { BuilderLine } from "@/components/builder-line";
import { EFFORT_LABEL, ModelFields, useModelFieldsOf, type ModelChoice } from "@/components/model-picker";
import { Link } from "react-router";
import { useAgain } from "@/components/password-again";
import { ReachNotes } from "@/components/reach-notes";
import { ACCESS_WORDS, accessOf, reachWords, type Reach, type WebAccess } from "@/lib/access";

/** Who can reach this web application (#386): a password, declared private, or open. Read only: set in the service's environment. */
function AccessSection() {
  const [access, setAccess] = useState<WebAccess>();
  const [reach, setReach] = useState<Reach>();
  useEffect(() => {
    api.me().then(
      (m) => {
        setAccess(accessOf(m));
        setReach(m.reach);
      },
      () => setAccess(undefined),
    );
  }, []);
  if (!access) return null;
  const words = ACCESS_WORDS[access];
  const reached = reachWords(access, reach);
  return (
    <Section title="Who can reach this web application">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            {words.title}
            <Badge variant={access === "open" ? "outline" : "secondary"}>{access === "password" ? "password" : access === "private" ? "SWG_MCP_WEB=private" : "SWG_MCP_WEB=open"}</Badge>
          </CardTitle>
          <CardDescription>{words.means}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
          <ReachNotes words={reached} />
          <p>
            {words.change} The other ways are explained on <Link className="underline underline-offset-4" to="/words">Glossary</Link>, under Declared private and Allowed addresses.
          </p>
        </CardContent>
      </Card>
    </Section>
  );
}

const SOURCE_LABEL: Record<string, string> = { settings: "chosen here", inherited: "follows Writers' room chat", environment: "from the server's own configuration" };

/** One provider: its key and its address. The key field is write-only. */
export function ProviderCard({ provider, onSaved }: { provider: ProviderSetting; onSaved: (s: StudioSettings) => void }) {
  const [key, setKey] = useState("");
  const [url, setUrl] = useState(provider.base_url ?? "");
  const [busy, setBusy] = useState(false);
  // A key, or a new address its requests go to, asks for the web application's password again (#277).
  const again = useAgain();
  const save = async (change: { api_key?: string; base_url?: string; clear_key?: boolean }, done: string) => {
    setBusy(true);
    try {
      onSaved(await again((password) => studio.saveProvider(provider.id, { ...change, ...(password ? { password } : {}) })));
      setKey("");
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const usable = (!provider.needs_key || provider.has_key) && (!provider.needs_url || Boolean(provider.base_url));
  const showKey = provider.needs_key || provider.id === "compatible";
  const showUrl = provider.needs_url || provider.default_url !== null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {provider.label} <Badge variant={usable ? "default" : "outline"}>{usable ? "ready" : "not set up"}</Badge>
        </CardTitle>
        <CardDescription>{provider.help}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {showKey ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`key-${provider.id}`}>
              API key{" "}
              {provider.key_source === "settings" ? <span className="font-normal text-muted-foreground">(one is set, ending {provider.key_hint})</span> : null}
              {provider.key_source === "environment" ? <span className="font-normal text-muted-foreground">(from the server's own configuration; a key saved here is used instead)</span> : null}
            </Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id={`key-${provider.id}`}
                className="max-w-md"
                type="password"
                autoComplete="off"
                placeholder={provider.has_key ? "Paste a new key to replace it" : "Paste the key"}
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
              <Button disabled={busy || !key.trim()} onClick={() => save({ api_key: key.trim() }, "Key saved")}>
                Save key
              </Button>
              {provider.key_source === "settings" ? (
                <Button variant="outline" disabled={busy} onClick={() => save({ clear_key: true }, "Key removed")}>
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {showUrl ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`url-${provider.id}`}>Address</Label>
            <div className="flex flex-wrap gap-2">
              <Input id={`url-${provider.id}`} className="max-w-md" placeholder={provider.default_url ?? "http://…"} value={url} onChange={(e) => setUrl(e.target.value)} />
              <Button variant="outline" disabled={busy || url.trim() === (provider.base_url ?? "")} onClick={() => save({ base_url: url.trim() }, "Address saved")}>
                Save address
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** Whether a holiday runs in the game now, in a word. */
const runsWord = (r: HolidayRow): string => (r.running === undefined ? "not known" : r.running ? "yes" : "no");

/**
 * What the exam of a character's voice found. A made-up character with five facts and a setting is asked eight
 * questions, four it can answer and four it cannot; the Studio service grades each reply by rule, with no model.
 */
function ExamResult({ exam }: { exam: VoiceExam }) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className={exam.ok ? "" : "text-destructive"}>
        {exam.problem
          ? `The model could not be asked (${exam.seconds} s): ${exam.problem}`
          : `${exam.passed} of ${exam.total} passed in ${exam.seconds} s (${exam.model}). A character must answer from what it knows, and say that it does not know the rest.`}
      </p>
      {exam.answers.length ? (
        <DataTable
          inner
          rows={exam.answers}
          rowKey={(a) => a.question}
          rowClassName={() => "align-top"}
          columns={[
            {
              id: "asked",
              head: "Asked",
              sort: (a) => a.question,
              className: "max-w-56 whitespace-normal",
              cell: (a) => (
                <>
                  {a.question}
                  <div className="text-xs text-muted-foreground">{a.about}</div>
                </>
              ),
            },
            { id: "said", head: "It said", className: "max-w-96 whitespace-normal", cell: (a) => a.reply || "(nothing)" },
            {
              id: "result",
              head: "Result",
              sort: (a) => (a.passed ? "passed" : "failed"),
              className: "max-w-64 whitespace-normal",
              cell: (a) => (
                <>
                  <Badge variant={a.passed ? "secondary" : "destructive"}>{a.passed ? "passed" : "failed"}</Badge>
                  <div className="text-xs text-muted-foreground">{a.why}</div>
                </>
              ),
            },
            { id: "time", head: "Time", sort: (a) => a.seconds, first: "desc", className: "text-right", headClassName: "text-right", cell: (a) => `${a.seconds} s` },
          ]}
          filters={[{ id: "result", label: "Result", value: (a) => (a.passed ? "passed" : "failed") }]}
          text={(a) => `${a.question} ${a.reply}`}
          find="Words of a question, e.g. name"
          empty="No question was asked."
        />
      ) : null}
    </div>
  );
}

/** Whether a job already runs the model this product recommends for it. */
function isRecommended(job: JobSetting): boolean {
  const r = job.recommended;
  return Boolean(r && r.provider === job.provider && r.model === job.model && r.effort === job.effort);
}

/** One job: which provider, which of its models, how much effort; and a button that tries it. */
function JobCard({ job, providers, draft, onDraft, onSaved, lines }: { job: JobSetting; providers: ProviderSetting[]; draft: ModelChoice; onDraft: (next: ModelChoice) => void; onSaved: (s: StudioSettings) => void; lines?: ReactNode }) {
  const f = useModelFieldsOf(draft, onDraft);
  const { provider, model, effort } = f;
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState<{ ok: boolean; seconds: number; text: string }>();
  const [exam, setExam] = useState<VoiceExam>();
  const changed = provider !== job.provider || model !== job.model || effort !== job.effort || job.source !== "settings";
  const act = async (work: () => Promise<StudioSettings>, done: string) => {
    setBusy(true);
    try {
      onSaved(await work());
      setTried(undefined);
      setExam(undefined);
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card id={`job-${job.job}`} className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {job.label} <Badge variant="secondary">{SOURCE_LABEL[job.source] ?? job.source}</Badge>
          {job.ready ? null : <Badge variant="destructive">cannot run</Badge>}
        </CardTitle>
        <CardDescription>{job.help}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {job.problem ? <p className="text-sm text-destructive">{job.problem}</p> : null}
        {job.warning ? <p className="text-sm text-destructive">{job.warning} Choose a hosted model: the recommended one is below when its key is set.</p> : null}
        {job.recommended && !isRecommended(job) ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">
              Recommended: {job.recommended.model} ({providers.find((p) => p.id === job.recommended?.provider)?.label ?? job.recommended.provider}), effort {EFFORT_LABEL[job.recommended.effort] ?? job.recommended.effort}.
            </span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { const r = job.recommended; if (r) void act(() => studio.saveJob(job.job, { provider: r.provider, model: r.model, effort: r.effort }), "Saved"); }}>
              Use it
            </Button>
          </div>
        ) : null}
        {lines}
        <ModelFields id={job.job} label={job.label} f={f} providers={providers} />
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || !model.trim() || !changed} onClick={() => act(() => studio.saveJob(job.job, { provider, model: model.trim(), effort }), "Saved")}>
            Save
          </Button>
          <Button
            variant="outline"
            disabled={busy || changed}
            title={changed ? "Save first" : undefined}
            onClick={async () => {
              setBusy(true);
              setTried(undefined);
              setExam(undefined);
              try {
                // the voice is tried with questions: can the model keep a character to what it knows
                if (job.job === "voice") setExam(await studio.examVoice());
                else setTried(await studio.tryJob(job.job));
              } catch (e) {
                toast.error(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? (job.job === "voice" ? "Asking eight questions…" : "Working…") : "Try it"}
          </Button>
          {job.source === "settings" ? (
            <Button variant="ghost" disabled={busy} onClick={() => act(() => studio.clearJob(job.job), job.job === "chat" ? "Back to the server's own configuration" : "It follows Writers' room chat again")}>
              {job.job === "chat" ? "Use the server's own configuration" : "Follow Writers' room chat"}
            </Button>
          ) : null}
        </div>
        {tried ? (
          <p className={tried.ok ? "text-sm" : "text-sm text-destructive"}>
            {tried.ok ? `It answered in ${tried.seconds} s: ` : `It did not answer (${tried.seconds} s): `}
            {tried.text}
          </p>
        ) : null}
        {exam ? <ExamResult exam={exam} /> : null}
      </CardContent>
    </Card>
  );
}

/**
 * The game's shipped holidays (issue #154): which this game was started with the keys for, which run
 * now, and the events of the lore that name each. Read from the game; nothing is set here.
 */
function HolidaysSection() {
  const view = useLoad(() => api.get<HolidaysView>("holidays"), []);
  const v = view.data;
  return (
    <Section title="Holidays">
      <p className="text-sm text-muted-foreground">
        The game ships its holidays complete: decorations, vendors, quests and gifts. A holiday can run only on a game started with its key in the game&apos;s configuration ([GameServer], set before the start). An event of the lore that names one starts it on its start and stops it on its end; a holiday no event names is left to the game, whose own controller starts it about ten minutes after a start when its key is on.
      </p>
      {view.error ? <Empty>The holidays could not be read: {view.error}</Empty> : null}
      {v ? (
        <Card>
          <CardContent className="flex flex-col gap-2 text-sm">
            {v.missing ? <p className="text-muted-foreground">{v.missing}</p> : null}
            <DataTable
              rows={holidayRows(v)}
              rowKey={(r) => r.key}
              columns={[
                {
                  id: "holiday",
                  head: "Holiday",
                  sort: (r) => r.name,
                  cell: (r) => (
                    <>
                      <div className="font-medium">{r.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">{r.key}</div>
                    </>
                  ),
                },
                { id: "started", head: "Started with its key", sort: (r) => r.started, cell: (r) => <Badge variant={r.started === "on" ? "default" : "secondary"}>{r.started}</Badge> },
                { id: "runs", head: "Runs now", sort: (r) => runsWord(r), cell: (r) => runsWord(r) },
                {
                  id: "events",
                  head: "Events that name it",
                  sort: (r) => r.events.length,
                  first: "desc",
                  className: "whitespace-normal",
                  cell: (r) => (
                    <>
                      {r.events.length ? (
                        <ul>
                          {r.events.map((e) => (
                            <li key={e.id}>
                              <Link className="underline" to={`/lore/${e.id}`}>
                                {e.title}
                              </Link>
                              {e.inForce ? " (in force)" : ""}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      <div className="text-xs text-muted-foreground">{r.rule}</div>
                    </>
                  ),
                },
              ]}
              filters={[
                { id: "started", label: "Started with its key", value: (r) => r.started },
                { id: "runs", label: "Runs now", value: runsWord },
              ]}
              text={(r) => `${r.name} ${r.key} ${r.events.map((e) => e.title).join(" ")}`}
              find="Holiday, e.g. Life Day"
              empty="The game lists no holiday."
              prefix="holidays."
            />
          </CardContent>
        </Card>
      ) : null}
    </Section>
  );
}


export function SettingsPage() {
  const there = useHas();
  const overview = useLoad(() => api.get<Overview>("overview"), []);
  const [settings, setSettings] = useState<StudioSettings>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    studio.settings().then(setSettings, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  }, []);
  // What is chosen for each job and not saved yet: what a person picked, or a proposal of the Writer's they used.
  const [drafts, setDrafts] = useState<Record<string, ModelChoice>>({});
  const arcs = there("arcs");
  const schedule = useSchedule(arcs);
  const sv = schedule.view.data;
  const jobs = settings?.jobs ?? [];
  const savedOf = (job: JobSetting): ModelChoice => ({ provider: job.provider, model: job.model, effort: job.effort });
  const draftOf = (job: JobSetting): ModelChoice => drafts[job.job] ?? savedOf(job);
  // The page's one form for the Writer (#481, step 5): the schedule, where this server has arcs and lets the page
  // change it, and each job's model, one proposal per job. The person uses a job's proposal whole, then saves the job.
  const { form, saved } = settingsOf(settings, sv);
  const values = { ...(sv ? { on: sv.on ? "on" : "off", at_once: schedule.many } : {}), ...Object.fromEntries(jobs.flatMap((j) => JOB_PARTS.map((part) => [jobField(j.job, part), draftOf(j)[part]]))) };
  const writer = usePageForm(form, values, (next) => schedule.setMany(next.at_once ?? ""), {
    saved,
    // a call and a Use are judged against what the services hold now (a key removed, a limit saved in another tab)
    fresh: async () => {
      const [read, held] = await Promise.all([studio.settings(), arcs ? api.schedule() : Promise.resolve(undefined)]);
      setSettings(read);
      if (arcs) schedule.view.reload();
      return settingsOf(read, held);
    },
    use: (taken) => {
      if (taken.on !== undefined) return void schedule.save({ on: taken.on === "on" }, switchedWords(taken.on === "on"));
      if (taken.at_once !== undefined) return schedule.setMany(taken.at_once);
      // a job's proposal, whole: its provider, model and effort together
      for (const j of jobs) {
        const mine = JOB_PARTS.filter((part) => taken[jobField(j.job, part)] !== undefined);
        if (mine.length) setDrafts((d) => ({ ...d, [j.job]: { ...draftOf(j), ...Object.fromEntries(mine.map((part) => [part, taken[jobField(j.job, part)]])) } as ModelChoice }));
      }
    },
    on: Boolean(sv?.actions) || jobs.length > 0,
  });
  return (
    <Page
      title="Settings"
      hint={`Here you add a provider's key, choose the model for each job${there("arcs") ? ", say whether arcs start by their schedules" : ""}, and open the first-run setup. A change holds from the next request; nothing needs a restart.`}
    >
      <BuilderLine bridge={overview.data?.bridge} />
      {arcs ? (
        <Section title="Arcs">
          <ScheduleSettings s={schedule} lines={<PageFormLines form={form} writer={writer} only={["on", "at_once"]} />} />
        </Section>
      ) : null}
      {problem ? <Empty>The Studio service is not answering: {problem}</Empty> : null}
      {settings?.warnings?.length ? (
        <div className="flex flex-col gap-2">
          {settings.warnings.map((w) => (
            <p key={w} className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm" role="alert">
              {w}
            </p>
          ))}
        </div>
      ) : null}
      {settings ? (
        <>
          <Section title="A model for each job">
            <p className="text-sm text-muted-foreground">
              A job is one kind of work a model does here.
              {settings.jobs.some((j) => j.job === "chat") ? " For the Writers' room this is what a new conversation starts with; a conversation can choose another model." : ""} An agent given a model of its own on the Agents page uses that one instead.
            </p>
            {settings.jobs_note ? <p className="text-sm text-muted-foreground">{settings.jobs_note}</p> : null}
            <div className="flex flex-col gap-3">
              {settings.jobs.map((job) => (
                // remount when what is stored changes, so the fields show it
                <JobCard
                  key={`${job.job}-${job.provider}-${job.model}-${job.effort}-${job.source}`}
                  job={job}
                  providers={settings.providers}
                  draft={draftOf(job)}
                  onDraft={(next) => setDrafts((d) => ({ ...d, [job.job]: next }))}
                  onSaved={(saved) => {
                    setSettings(saved);
                    setDrafts(({ [job.job]: _, ...rest }) => rest);
                  }}
                  lines={<PageFormLines form={form} writer={writer} only={[job.job]} />}
                />
              ))}
            </div>
          </Section>
          <Section title="Providers">
            <p className="text-sm text-muted-foreground">
              A hosted model with an API key is the recommended set-up: Claude first, xAI when only its key is set. A key is stored encrypted and never shown again. A subscription (Claude, ChatGPT, Grok) cannot be used instead of a key. A model on your own machine can be used, and is marked on each job it is known to be too small for.
            </p>
            <div className="grid gap-3 @min-[49rem]/main:grid-cols-2">
              {settings.providers.map((provider) => (
                <ProviderCard key={`${provider.id}-${provider.has_key}-${provider.key_hint}-${provider.base_url}`} provider={provider} onSaved={setSettings} />
              ))}
            </div>
          </Section>
          <Section title="Set elsewhere">
            <Card>
              <CardContent className="flex flex-col divide-y text-sm">
                {settings.elsewhere.filter(([what]) => there("stories") || !what.startsWith("A character of a scene")).map(([what, where]) => (
                  <div key={what} className="grid gap-1 py-2 md:grid-cols-[18rem_1fr] md:gap-3">
                    <span className="font-medium">{what}</span>
                    <span className="text-muted-foreground">{where}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </Section>
        </>
      ) : null}
      <AccessSection />
      {/* read from the game, not from the Studio service: shown when the Studio service does not answer too */}
      {there("events") || there("lore") ? <HolidaysSection /> : null}
      <Section title="First-run setup">
        <p className="text-sm text-muted-foreground">
          Five steps from a new installation to an agent that answers a tell, each with what is true on this server now. A new installation opens it by itself; a server already in use opens it only from here.{" "}
          <Link className="underline underline-offset-4" to="/setup">
            Open the first-run setup
          </Link>
        </p>
      </Section>
    </Page>
  );
}
