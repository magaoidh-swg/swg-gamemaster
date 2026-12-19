// The review job on the Feedback page (#144, slice 7): ask for a review, switch the weekly one, and
// decide each draft it made. Nothing a draft says is live until you approve it here; an issue's text
// is filed by you, from your own browser, on GitHub's new-issue page.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Policy } from "@/components/agent-parts";
import { Code, Empty, Expand, Loading, Section } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, studio, type ModeList, type PromptSlotView, type Proposal, type ProposalList, type ReviewRun } from "@/lib/api";
import { LESSON_LIMITS, scopeLine, scopeWords } from "@/lib/lessons";
import { LessonList } from "@/pages/memory";
import { jobSlot, SlotCard } from "@/pages/prompts";
import { ago, when } from "@/lib/format";
import { useLoad } from "@/lib/live";

const KIND_WORDS: Record<Proposal["kind"], string> = { lesson: "Lesson", prompt: "Prompt version", issue: "Issue text" };
const RUN_WORDS: Record<ReviewRun["state"], string> = {
  queued: "waiting for the Studio service",
  running: "running",
  done: "done",
  failed: "failed",
  timed_out: "out of time",
  interrupted: "interrupted by a restart",
};

const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : String(e));

/** The review job's prompt in versions (#329: it was on the Prompts page). */
function ReviewPrompt() {
  const built = useLoad(() => studio.prompts().catch(() => undefined), []);
  const stored = useLoad(() => api.prompts().catch(() => undefined), []);
  const [saved, setSaved] = useState<PromptSlotView>();
  const job = built.data?.find((b) => (b.job as string) === "review");
  if (!job || !stored.data) return null;
  const view = saved ?? stored.data.slots.find((s) => s.slot === job.slot) ?? { slot: job.slot, versions: [] };
  return (
    <Expand summary={`Its prompt: ${view.live ? `version ${view.live.version}, live` : "the built-in one"}`}>
      <SlotCard
        key={`${job.slot}-${view.live?.version ?? 0}-${view.versions.length}`}
        builtIn={jobSlot(job)}
        view={view}
        actions={stored.data.actions}
        onSaved={(v) => {
          setSaved(v);
          stored.reload();
        }}
      />
    </Expand>
  );
}

/** The review job's lessons, and a line to write one (#329: they were on the Memory page). */
function ReviewLessons() {
  const list = useLoad(() => api.lessons().catch(() => undefined), []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  if (!list.data) return null;
  const mine = list.data.lessons.filter((l) => l.scope === "job:review");
  const add = async () => {
    setBusy(true);
    try {
      await api.addLesson({ text: text.trim(), scope: "job:review" });
      toast.success("Kept: the next review gets it");
      setText("");
      list.reload();
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  return (
    <Expand summary={`Its lessons: ${mine.filter((l) => l.state === "active").length} active`}>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{scopeLine("job:review", mine.filter((l) => l.state === "active").length, "Reviewing feedback")}</p>
        <LessonList lessons={mine} actions={list.data.actions} onChanged={() => list.reload()} />
        {list.data.actions ? (
          <div className="flex flex-wrap items-center gap-2">
            <Input className="min-w-0 flex-1" aria-label="A lesson for Review feedback" placeholder="Propose a lesson only when three pieces of feedback agree." maxLength={LESSON_LIMITS.text} value={text} onChange={(e) => setText(e.target.value)} />
            <Button size="sm" disabled={busy || !text.trim()} onClick={() => void add()}>
              Keep it
            </Button>
          </div>
        ) : null}
      </div>
    </Expand>
  );
}

/** What of the review job's calls waits for a person: its approval policy, which was on the Modes page (#328). */
function ReviewerPolicy() {
  const modes = useLoad(() => api.modes().catch(() => undefined), []);
  const [saved, setSaved] = useState<ModeList>();
  useEffect(() => setSaved(undefined), [modes.data]);
  const list = saved ?? modes.data;
  const mode = list?.modes.find((m) => m.name === "reviewer");
  if (!list || !mode) return null;
  return (
    <Expand summary="What waits for your approval when it runs">
      <Policy mode={mode} title="Review feedback" actions={list.actions} onSaved={setSaved} />
    </Expand>
  );
}

export function ReviewPart({ onDecided }: { onDecided: () => void }) {
  const data = useLoad(() => api.proposals(), []);
  return (
    <Loading of={data}>
      {(d: ProposalList) => (d.review ? <Review data={d} reload={() => (data.reload(), onDecided())} /> : null)}
    </Loading>
  );
}

function Review({ data, reload }: { data: ProposalList; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [weeklyOn, setWeeklyOn] = useState(data.weekly);
  const drafts = data.proposals.filter((p) => p.state === "draft");
  const decided = data.proposals.filter((p) => p.state !== "draft");
  const running = data.runs.find((r) => r.state === "queued" || r.state === "running");
  const start = async () => {
    setBusy(true);
    try {
      const r = await api.startReview();
      toast.success(`Review ${r.n} asked for: the Studio service reads the open feedback and drafts what it asks for. Each draft waits for you here.`);
      reload();
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  const weekly = async (on: boolean) => {
    setWeeklyOn(on);
    try {
      await api.setWeeklyReview(on);
      toast.success(on ? "A review runs once a week while feedback is open." : "No weekly review: a review runs when you ask for one.");
      reload();
    } catch (e) {
      setWeeklyOn(!on);
      fail(e);
    }
  };
  const reviewer = data.reviewer;
  const [reviewerOn, setReviewerOn] = useState(reviewer?.off === undefined);
  const switchReviewer = async (on: boolean) => {
    if (!reviewer) return;
    setReviewerOn(on);
    try {
      await api.switchAgent(reviewer.id, on);
      toast.success(on ? "Review feedback is switched on." : "Review feedback is switched off: no review runs, asked for or weekly, until you switch it on.");
      reload();
    } catch (e) {
      setReviewerOn(!on);
      fail(e);
    }
  };
  return (
    <>
      <Section title="Review feedback">
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-muted-foreground">
            Review feedback reads the open feedback and drafts what would answer it: a lesson, a new version of a prompt, or the text of an issue for the product. It changes nothing in the game, and nothing it drafts is used until you approve it below.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" disabled={busy || !data.actions || running !== undefined || !reviewerOn} onClick={() => void start()}>
              Review feedback
            </Button>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={weeklyOn} disabled={!data.actions} onChange={(e) => void weekly(e.target.checked)} />
              Review every week
            </label>
            {reviewer ? (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={reviewerOn} disabled={!reviewer.switchable} onChange={(e) => void switchReviewer(e.target.checked)} />
                Switched on
              </label>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            Its model is the job &quot;Reviewing feedback&quot; on{" "}
            <Link className="underline underline-offset-4" to="/settings">
              Settings
            </Link>
; its prompt and its lessons are below.
            {reviewer?.off ? ` Switched off ${ago(reviewer.off)}: no review runs until it is switched on.` : ""}
          </p>
          <ReviewerPolicy />
          <ReviewPrompt />
          <ReviewLessons />
          {data.runs.length ? (
            <ul className="flex flex-col gap-1">
              {data.runs.slice(0, 5).map((r) => (
                <li key={r.n}>
                  <span className="font-medium">Review {r.n}</span>, asked by {r.by} {ago(r.created)}: {RUN_WORDS[r.state]}
                  {r.summary ? <span className="text-muted-foreground">. {r.summary}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </Section>
      <Section title={`Drafts to decide${drafts.length ? ` (${drafts.length})` : ""}`}>
        {drafts.length ? (
          <div className="flex flex-col gap-3">
            {drafts.map((p) => (
              <Draft key={p.n} p={p} actions={data.actions} reload={reload} />
            ))}
          </div>
        ) : (
          <Empty>No draft waits for you.</Empty>
        )}
      </Section>
      {decided.length ? (
        <Section title="Decided drafts">
          <div className="flex flex-col gap-3">
            {decided.slice(0, 20).map((p) => (
              <Draft key={p.n} p={p} actions={data.actions} reload={reload} />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

function Draft({ p, actions, reload }: { p: Proposal; actions: boolean; reload: () => void }) {
  const [why, setWhy] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (what: "approve" | "dismiss" | "filed", body: { base?: string; why?: string; url?: string }, done: string) => {
    setBusy(true);
    try {
      await api.proposalAction(p.n, what, body);
      toast.success(done);
      reload();
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };
  const approve = async () => {
    // a job's version written from the built-in text needs that text's hash, which the Studio service has
    let base: string | undefined;
    if (p.kind === "prompt" && !p.base && p.scope.startsWith("job:")) {
      base = (await studio.prompts().catch(() => [])).find((b) => b.slot === p.scope)?.hash;
    }
    const done = p.kind === "lesson" ? "Approved: the lesson is given from the next run of its scope." : p.kind === "prompt" ? "Approved: a new version of the prompt, on its agent's tab of the Agents page (the review job's beside Review feedback). Make it live there after reading the difference." : "Approved: open it on GitHub and file it from your browser.";
    await act("approve", base ? { base } : {}, done);
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>{KIND_WORDS[p.kind]}</Badge>
        <span className="font-medium">{p.kind === "issue" ? p.title : scopeWords(p.scope)}</span>
        {p.state !== "draft" ? <Badge variant="outline">{p.state}</Badge> : null}
        <span className="text-muted-foreground" title={p.created}>
          by {p.by}
          {p.run ? ` in review ${p.run}` : ""}, {when(p.created)} · no. {p.n} · rests on feedback {p.feedback.join(", ")}
        </span>
      </div>
      <p className="text-muted-foreground">Why: {p.why}</p>
      {p.kind === "lesson" ? <p className="whitespace-pre-wrap">{p.text}</p> : (
        <Expand summary={p.kind === "prompt" ? `The new text (${p.text.length} characters), written from ${p.base ? `version ${p.base}` : "the built-in one"}` : "The issue's text, with every character's name replaced"}>
          <Code>{p.text}</Code>
        </Expand>
      )}
      {p.against ? (
        <div className="flex flex-col gap-1 rounded-md border border-amber-500/50 bg-amber-500/10 p-2" role="note">
          <span className="font-medium">Read it with the built-in rules of {p.against.of}: it may go against them.</span>
          {p.against.touches.map((rule) => (
            <span key={`t-${rule}`}>It speaks of what this rule says: “{rule}”</span>
          ))}
          {p.against.drops.map((rule) => (
            <span key={`d-${rule}`}>This version no longer holds the rule: “{rule}”</span>
          ))}
          <span className="text-muted-foreground">What this application holds (what the agent may do, what waits for a person, the budgets) stays in force whatever it says.</span>
        </div>
      ) : null}
      {p.decidedBy ? (
        <p className="text-muted-foreground">
          {p.state} by {p.decidedBy}
          {p.decidedAt ? `, ${when(p.decidedAt)}` : ""}
          {p.decidedWhy ? `: ${p.decidedWhy}` : ""}
          {p.result ? ` (${p.result})` : ""}
        </p>
      ) : null}
      {p.state === "draft" && actions ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy} onClick={() => void approve()}>
            Approve
          </Button>
          <Input className="w-full md:w-72" aria-label={`Why proposal ${p.n} is dismissed`} placeholder="Why not (needed to dismiss)" maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} />
          <Button size="sm" variant="outline" disabled={busy || !why.trim()} onClick={() => void act("dismiss", { why: why.trim() }, "Dismissed: the next review knows why.")}>
            Dismiss
          </Button>
        </div>
      ) : null}
      {p.kind === "issue" && p.state === "approved" && p.open ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" asChild>
            <a href={p.open} target="_blank" rel="noopener noreferrer">
              Open on GitHub
            </a>
          </Button>
          {actions && !p.result?.startsWith("https://") ? (
            <>
              <Input className="w-full md:w-96" aria-label={`The address of the issue filed from proposal ${p.n}`} placeholder="Filed? Paste the issue's address" value={url} onChange={(e) => setUrl(e.target.value)} />
              <Button size="sm" variant="outline" disabled={busy || !url.trim()} onClick={() => void act("filed", { url: url.trim() }, "Kept: the draft says where it was filed.")}>
                Keep the address
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
