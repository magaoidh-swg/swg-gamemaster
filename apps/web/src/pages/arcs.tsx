// Arcs: a story for the whole server in phases. The arc is written and approved in the lore;
// here it is started, watched, counted, advanced, suspended and cancelled. Every action is the
// arc tool, run as the operator.
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { DataList, DataTable, type Column, type ListSort } from "@/components/data-table";
import { Empty, Loading, Page, Section, StateBadge } from "@/components/rows";
import { Part, PartsBar } from "@/components/parts";
import { useParts } from "@/lib/parts-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, rewardText, type ArcReward, type ArcView, type LedgerLine, type LedgerPaid } from "@/lib/api";
import { regionWords, type WarRegion } from "@/lib/arc-form";
import { byRuleWords, endedWords, factWords, PLACE_WORDS, placeWords, untilWords } from "@/lib/arcs";
import { ago, when } from "@/lib/format";
import { useLoad } from "@/lib/live";
import { serveOf } from "@/lib/serve";
import { SERVED } from "@/lib/served";
import type { TableFilter } from "@/lib/table";
import { ActionsOff, act, useTools } from "@/pages/operate";
import { WorldBadge } from "@/pages/world";
import { BudgetCard, GiftsTable } from "@/pages/given";
import { arcBudgetHint } from "@/lib/payout";

const stateOf = (a: ArcView) =>
  a.run
    ? a.run.state === "suspended" && a.run.suspendedBy === "stop"
      ? "suspended (Stop everything)"
      : a.run.state === "ended" && (a.run.endCause === "expired" || a.run.endCause === "event")
        ? "expired"
        : a.run.state
    : a.pattern && a.arc.state === "approved"
      ? "pattern"
      : a.place
        ? (PLACE_WORDS[a.place] ?? a.place)
        : a.arc.state === "approved"
          ? "ready to start"
          : a.arc.state;

/** What an arc's card says under its summary: how it ended or stands, its pattern, or its phases. */
const arcLine = (a: ArcView) => (a.run ? (endedWords(a.run, a.outcomes) ?? a.standing) : a.pattern ? `A pattern: ${a.pattern}.` : `${a.phases.length === 1 ? "1 phase" : `${a.phases.length} phases`}: ${a.phases.map((p) => p.title).join(" → ")}`);

const ARC_FILTERS: TableFilter<ArcView>[] = [{ id: "state", label: "State", value: stateOf }];

const ARC_SORTS: ListSort<ArcView>[] = [
  { id: "changed", label: "Changed last", reverse: "Changed first", value: (a) => a.run?.ended ?? a.run?.phaseStarted ?? a.arc.updated, first: "desc" },
  { id: "title", label: "Title, A to Z", reverse: "Title, Z to A", value: (a) => a.arc.title.toLowerCase() },
  { id: "state", label: "State", value: stateOf },
];

export function ArcsPage() {
  const arcs = useLoad(() => api.get<ArcView[]>("arcs"), []);
  return (
    <Page
      title="Arcs"
      hint="An arc is what is true of the world for many players, in phases. It puts no quest in a journal: each phase places things for everyone, and agents write each character's part inside it."
      actions={
        <Button asChild>
          <Link to="/lore/new?kind=arc">Write an arc</Link>
        </Button>
      }
    >
      <Loading of={arcs}>
        {(rows) => (
          // every arc of the lore, read whole: they are written by people and the Writer, not by the game's traffic
          <DataList
            rows={rows}
            rowKey={(a) => a.arc.id}
            filters={ARC_FILTERS}
            sorts={ARC_SORTS}
            sort={{ by: "changed", dir: "desc" }}
            text={(a) => `${a.arc.title} ${a.arc.summary} ${a.arc.id} ${a.phases.map((p) => p.title).join(" ")}`}
            find="Title or what it is about, e.g. harvest"
            empty="No arcs yet. Write one, or ask the Writer in the Writers' room for one, then approve it on the Server lore page."
          >
            {(page) => (
              <div className="grid gap-3 md:grid-cols-2">
                {page.map((a) => (
                  <Link key={a.arc.id} to={`/arcs/${a.arc.id}`} className="rounded-lg border p-4 transition-colors hover:bg-muted/50">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{a.arc.title}</span>
                      <StateBadge state={stateOf(a)} />
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{a.arc.summary}</p>
                    <p className="mt-2 text-sm">{arcLine(a)}</p>
                    {!a.run && a.armed && (a.place === "waiting" || a.place === "missed") ? <p className="mt-1 text-sm text-muted-foreground">{a.place === "missed" ? "Missed" : "Waits"}: {a.armed.status}</p> : null}
                  </Link>
                ))}
              </div>
            )}
          </DataList>
        )}
      </Loading>
    </Page>
  );
}

/** A world change of a phase that has not begun, in a few words. The service's own line replaces it once it has. */
const worldLine = (w: NonNullable<ArcView["phases"][number]["world"]>[number], regions: readonly WarRegion[]) =>
  w.kind === "weather"
    ? `${w.weather ?? "?"} weather on ${w.planet}`
    : w.kind === "lair"
    ? `lair ${w.lair ?? "?"} at level ${w.level ?? "?"} on ${w.planet} at ${w.x} ${w.z}`
    : w.kind === "gcw"
    ? `${w.points} war points for the ${w.side === "imperial" ? "Empire" : "Rebellion"} in ${w.region ? regionWords(regions, w.region) : `the war region on ${w.planet} at ${w.x} ${w.z}`}`
    : `${w.kind === "object" ? w.template : `${(w.count ?? 1) > 1 ? `${w.count} x ` : ""}${w.mobile ?? `cast ${w.cast}`}`}${w.name ? ` "${w.name}"` : ""} on ${w.planet} at ${w.x} ${w.z}`;

/** "ends after 7 day(s), or at 30 raiders defeated", or "ends when it is advanced". */
const endsBy = (p: ArcView["phases"][number], regions: readonly WarRegion[] = []) => {
  const fact = untilWords(p.until, (name) => regionWords(regions, name));
  const by = [p.days ? `after ${p.days} day(s)` : undefined, p.count ? `at ${p.count} ${p.counts}${p.atLeastDays ? ` (not before ${p.atLeastDays} day(s))` : ""}` : undefined, fact ? `when ${fact}` : undefined].filter(Boolean);
  return `ends ${by.length ? by.join(", or ") : "when it is advanced"}`;
};

/**
 * The playable stories a phase names (#497): whoever finishes one while it runs is in its ledger. A story the lore
 * no longer holds as approved is said: runs of it in play still count, and no new one starts.
 */
function PhaseStories({ stories, countBy }: { stories: NonNullable<ArcView["stories"]>; countBy?: "story" }) {
  const gone = stories.filter((n) => n.gone);
  return (
    <div className="mt-1 text-sm">
      <p className="text-muted-foreground">
        Its stories{countBy === "story" ? " (each player's first finished story counts one)" : ""}: {stories.map((n) => (n.title ? `"${n.title}"` : n.story)).join(", ")}. Whoever finishes one while it runs is in its ledger.
      </p>
      {gone.map((n) => (
        <p key={n.story} role="alert" className="text-destructive">
          {n.title ? `"${n.title}" (${n.story})` : n.story} is {n.gone}: runs of it in play still count, and no new one can be started. Choose another story for this phase in the lore.
        </p>
      ))}
    </div>
  );
}

/** Where a row of the ledger stands with its payout, as a person reads it. */
const PAID_WORDS: Record<LedgerPaid, string> = {
  none: "no payout",
  owed: "paid at next login",
  paid: "paid",
  cut: "paid, cut to the reward table",
  over: "not paid: over the arc's budget",
  problem: "payout had a problem",
};

/**
 * Who took part (#489): a row for each character in each phase, with what they counted and their payout. The ledger
 * grows with what players do in the arc, so the service pages it (`/api/ledger`).
 */
function LedgerTable({ a, again }: { a: ArcView; again: number }) {
  const phaseWord = (v: string) => {
    const p = a.phases[Number(v) - 1];
    return p ? `${v}. ${p.title}` : `phase ${v}`;
  };
  const filters: TableFilter<LedgerLine>[] = [
    { id: "phase", label: "Phase", word: phaseWord },
    { id: "paid", label: "Payout", word: (v) => PAID_WORDS[v as LedgerPaid] ?? v },
  ];
  const columns: Column<LedgerLine>[] = [
    { id: "phase", head: "Phase", sort: (r) => r.phase, className: "whitespace-nowrap", cell: (r) => <span title={a.phases[r.phase]?.title}>{r.phase + 1}. {a.phases[r.phase]?.title ?? ""}</span> },
    {
      id: "character",
      head: "Character",
      sort: (r) => r.player,
      cell: (r) => (
        <Link className="font-medium" to={`/characters/${r.player}`}>
          {r.player}
        </Link>
      ),
    },
    { id: "counted", head: "What", sort: (r) => r.amount, first: "desc", className: "tabular-nums", cell: (r) => (r.amount ? `counted ${r.amount}` : <span className="text-muted-foreground">took part</span>) },
    { id: "notes", head: "Notes", className: "max-w-md text-sm whitespace-normal text-muted-foreground", cell: (r) => r.notes.join("; ") },
    {
      id: "paid",
      head: "Payout",
      cell: (r) =>
        r.paid === "none" ? (
          <span className="text-muted-foreground">none</span>
        ) : (
          <Badge variant={r.paid === "owed" ? "secondary" : "outline"} title={r.payout?.paid ? `${when(r.payout.paid)}: ${r.payout.result ?? ""}` : r.payout ? rewardsOf(r.payout.rewards) : undefined}>
            {PAID_WORDS[r.paid]}
          </Badge>
        ),
    },
    { id: "when", head: "Last", sort: (r) => r.n, first: "desc", className: "text-muted-foreground tabular-nums whitespace-nowrap", cell: (r) => <span title={r.ts}>{ago(r.ts)}</span> },
  ];
  return (
    <DataTable
      serve={{ ...serveOf<LedgerLine>(SERVED.ledger, `arc=${encodeURIComponent(a.arc.id)}`), again }}
      prefix="ledger."
      rowKey={(r) => r.n}
      columns={columns}
      filters={filters}
      text
      find="Character or note, e.g. kira"
      empty="Nobody has taken part yet. A character is listed (the arc's ledger, which its payouts are made from) when something is counted for them, a quest is written for them for the arc, or a person presses “Took part”."
    />
  );
}

type LogLine = NonNullable<ArcView["log"]>[number] & { i: number };

const LOG_COLUMNS: Column<LogLine>[] = [
  { id: "when", head: "When", sort: (l) => l.i, first: "desc", className: "text-muted-foreground tabular-nums whitespace-nowrap", cell: (l) => <span title={l.ts}>{when(l.ts)} <span className="text-xs">({ago(l.ts)})</span></span> },
  { id: "kind", head: "Kind", sort: (l) => l.kind, cell: (l) => <Badge variant="secondary">{l.kind}</Badge> },
  { id: "text", head: "What", className: "max-w-xl text-sm whitespace-pre-wrap", cell: (l) => l.text },
];

const LOG_FILTERS: TableFilter<LogLine>[] = [{ id: "kind", label: "Kind", value: (l) => l.kind }];

/** The most lines of an arc's log the arc's route gives (packages/web/api.ts). */
const LOG_MAX = 200;

const rewardsOf = (json: string): string => {
  try {
    return (JSON.parse(json) as ArcReward[]).map(rewardText).join(", ");
  } catch {
    return json;
  }
};

/** An arc's phases, each folding to one line (#590): a long arc opens on the phase that runs, or its first. */
function PhaseList({ a, live, regions }: { a: ArcView; live: boolean; regions: readonly WarRegion[] }) {
  const parts = useParts(a.phases.length, "phase", { active: live ? a.run?.phase : undefined });
  return (
    <div className="flex flex-col gap-2">
      <PartsBar parts={parts} label="Phases" />
      {a.phases.map((p, i) => {
        const now = live && a.run?.phase === i;
        const past = a.run !== undefined && (a.run.phase > i || a.run.state === "ended");
        return (
          <Part
            key={parts.key(i)}
            parts={parts}
            i={i}
            name="Phase"
            tone={now ? "now" : past ? "past" : undefined}
            line={{ title: p.title, facts: [...(now && p.count ? [`${a.run?.count ?? 0} of ${p.count} ${p.counts ?? ""}`.trim()] : []), endsBy(p, regions), ...(p.rewards?.length ? [`pays ${p.rewards.map(rewardText).join(", ")}`] : []), ...(p.stories?.length ? [`${p.stories.length} ${p.stories.length === 1 ? "story" : "stories"}`] : []), ...(p.world?.length ? [`${p.world.length} ${p.world.length === 1 ? "world change" : "world changes"}`] : [])] }}
            extra={now ? <Badge>{a.run?.state === "suspended" ? "suspended" : "now"}</Badge> : past ? <Badge variant="outline">over</Badge> : null}
          >
            <p className="text-sm text-muted-foreground">{endsBy(p, regions)}</p>
            <p className="mt-1 text-sm whitespace-pre-wrap">{p.text}</p>
            {p.rewards?.length ? <p className="mt-1 text-sm text-muted-foreground">Pays everyone who took part: {p.rewards.map(rewardText).join(", ")}</p> : null}
            {p.stories?.length ? <PhaseStories stories={(a.stories ?? []).filter((n) => n.phase === i)} countBy={p.countBy} /> : null}
            {p.world?.length ? (
              <div className="mt-2 text-sm">
                <p className="text-muted-foreground">While it runs, the world holds:</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {p.world.map((w, n) => {
                    const row = (a.world ?? []).filter((c) => c.phase === i && c.key.endsWith(`:${n}`)).at(-1);
                    return (
                      <li key={n} className="flex flex-wrap items-baseline gap-2">
                        {row ? <WorldBadge {...row} /> : <Badge variant="outline">when it begins</Badge>}
                        <span>{row?.text ?? worldLine(w, regions)}</span>
                        {row?.state === "failed" && row.result ? <span className="text-destructive">{row.result}</span> : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {now && p.count ? (
              <div className="mt-2">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.round(((a.run?.count ?? 0) / p.count) * 100))}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {a.run?.count ?? 0} of {p.count} {p.counts}
                </p>
              </div>
            ) : null}
          </Part>
        );
      })}
      {a.phases.length ? null : <Empty>This arc has no phases yet. Add them in the lore.</Empty>}
    </div>
  );
}

export function ArcPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [player, setPlayer] = useState("");
  const again = async () => {
    try {
      const copy = await api.copyContent(id);
      toast.success("A new draft with the same words");
      await navigate(`/lore/${copy.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const detail = useLoad(() => api.get<ArcView>(`arcs/${id}`), [id]);
  // the game's names for the war regions its phases name, asked for only when one does
  const named = detail.data?.phases.some((p) => p.world?.some((w) => w.region) || p.until?.kind === "war") ?? false;
  const regions = useLoad(() => (named ? api.warRegions().then((r) => r.regions, () => [] as WarRegion[]) : Promise.resolve([] as WarRegion[])), [named]);
  const tools = useTools();
  const [busy, setBusy] = useState(false);
  // counted up after an action, so the ledger, which the service pages, is asked again
  const [ledgerAgain, setLedgerAgain] = useState(0);
  const [text, setText] = useState("");
  const [n, setN] = useState("1");
  const [outcome, setOutcome] = useState("");
  const correct = async (to: string) => {
    setBusy(true);
    try {
      await api.correctOutcome(id, to);
      toast.success("The outcome is corrected, and the arc's log says by whom");
      detail.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  const run = async (args: Record<string, unknown>, done: string) => {
    setBusy(true);
    const r = await act("arc", { ...args, arc: id }, done);
    setBusy(false);
    if (r && !r.isError) {
      setText("");
      detail.reload();
      setLedgerAgain((n) => n + 1);
    }
  };
  return (
    <Loading of={detail}>
      {(a) => {
        const live = a.run?.state === "running" || a.run?.state === "suspended";
        const phase = a.run ? a.phases[a.run.phase] : undefined;
        return (
          <Page
            title={
              <span className="inline-flex flex-wrap items-center gap-2">
                {a.arc.title} <StateBadge state={stateOf(a)} />
              </span>
            }
            hint={
              <>
                <Link to="/arcs">All arcs</Link> · <Link to={`/lore/${a.arc.id}`}>its entry in the lore</Link>
                {a.run ? ` · started ${when(a.run.started)}` : ""}
              </>
            }
          >
            <p className="text-sm">{a.arc.summary}</p>
            {/* who it is for as the service holds it (#496); a line kept from before is told as written */}
            <p className="text-sm text-muted-foreground">For: {a.who ? `${a.who}${a.audience ? `. As written before: ${a.audience}` : ""}` : (a.audience ?? "everyone on the server")}</p>
            {a.run ? <p className="text-sm font-medium">{endedWords(a.run, a.outcomes) ?? a.standing}</p> : null}
            {a.outcomes.length ? (
              <p className="text-sm text-muted-foreground">
                How it can end: {a.outcomes.map((o) => o.label).join(", ")}. An arc that follows it can wait for one of them.
                {[byRuleWords(a.phases.at(-1), a.outcomes), factWords(a.phases.at(-1), a.outcomes)].filter(Boolean).length ? ` When nobody chooses, the rule does: ${[byRuleWords(a.phases.at(-1), a.outcomes), factWords(a.phases.at(-1), a.outcomes)].filter(Boolean).join("; ")}.` : ""}
              </p>
            ) : null}

            {a.schedule ? (
              <Section title="When it runs">
                <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                  {a.schedule.words.map((w) => (
                    <li key={w}>{w.charAt(0).toUpperCase() + w.slice(1)}.</li>
                  ))}
                </ul>
                {placeWords(a.place, a.armed) ? (
                  <p className="text-sm font-medium">{placeWords(a.place, a.armed)}</p>
                ) : a.schedule.would ? (
                  <p className="text-sm text-muted-foreground">
                    {a.schedule.would.what === "start"
                      ? "Everything it needs is true now: on the roadmap it would start within a minute."
                      : a.schedule.would.what === "missed"
                        ? `On the roadmap it would be missed: ${a.schedule.would.why}.`
                        : `On the roadmap it would ${a.schedule.would.open ? "wait" : "wait for its window"}: ${a.schedule.would.why.join("; ")}.`}{" "}
                    It is not on the roadmap: it starts only when a person starts it, or puts it on the roadmap below.
                  </p>
                ) : null}
              </Section>
            ) : placeWords(a.place, a.armed) ? (
              <Section title="When it runs">
                <p className="text-sm font-medium">{placeWords(a.place, a.armed)}</p>
              </Section>
            ) : null}

            <Section title="Phases">
              <PhaseList a={a} live={live} regions={regions.data ?? []} />
            </Section>

            <Section title="What you can do">
              {a.pattern ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">A pattern</CardTitle>
                    <CardDescription>
                      It is never started itself: {a.pattern}, with its slots filled in from the resource report, and each draft waits for you in the Server lore. Its log below says what it drafted, and what waits.
                    </CardDescription>
                  </CardHeader>
                </Card>
              ) : !tools ? null : !tools.actions ? (
                <ActionsOff />
              ) : !a.run && a.place === "missed" ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-muted-foreground">It was missed, and is kept as what happened: an arc runs once. To tell this story, start from a copy with new dates.</p>
                  <Button size="sm" variant="outline" onClick={again}>
                    Write it again as a new draft
                  </Button>
                </div>
              ) : !a.run ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Start the arc</CardTitle>
                    <CardDescription>
                      {a.arc.state === "approved" || a.arc.state === "active"
                        ? "It begins with phase 1, and every in-game agent is told. An arc runs once."
                        : `It is ${a.arc.state}: approve it in the lore first.`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-3">
                    <Button disabled={busy || !(a.arc.state === "approved" || a.arc.state === "active")} onClick={() => run({ action: "start" }, "The arc has started")}>
                      Start now
                    </Button>
                    {a.armed?.state === "armed" ? (
                      <Button variant="outline" disabled={busy} onClick={() => run({ action: "unschedule" }, "Taken off the roadmap: it no longer starts by itself")}>
                        Take off the roadmap
                      </Button>
                    ) : a.armed?.state !== "missed" ? (
                      <Button variant="outline" disabled={busy || a.arc.state !== "approved"} onClick={() => run({ action: "schedule" }, "On the roadmap: it starts by itself when its schedule allows")}>
                        Put on the roadmap
                      </Button>
                    ) : null}
                    <span className="text-xs text-muted-foreground">
                      {a.armed?.state === "armed"
                        ? "This application starts it by itself when its schedule allows, ends it at its end by date, and marks it missed if its window closes first."
                        : "On the roadmap, this application starts it by itself when its schedule allows (When it runs, above), without anyone at the page."}
                    </span>
                  </CardContent>
                </Card>
              ) : !live ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-sm text-muted-foreground">
                      The arc is {a.run.state}
                      {a.run.ended ? ` (${when(a.run.ended)})` : ""}. An arc runs once. To tell this story again, start from a copy.
                    </p>
                    <Button size="sm" variant="outline" onClick={again}>
                      Write it again as a new draft
                    </Button>
                  </div>
                  {a.outcomes.length && a.run.endCause === "last_phase" ? (
                    a.outcomeFixed ? (
                      <p className="text-sm text-muted-foreground">An arc that follows this one has started, so its outcome is a record now and cannot be corrected.</p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm">Correct the outcome:</span>
                        <Select value={outcome || a.run.outcome || ""} onValueChange={setOutcome}>
                          <SelectTrigger className="w-56" aria-label="The outcome it ended with">
                            <SelectValue placeholder="Choose an outcome" />
                          </SelectTrigger>
                          <SelectContent>
                            {a.outcomes.map((o) => (
                              <SelectItem key={o.id} value={o.id}>
                                {o.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button size="sm" variant="outline" disabled={busy || !outcome || outcome === a.run.outcome} onClick={() => void correct(outcome)}>
                          Correct it
                        </Button>
                        <span className="text-xs text-muted-foreground">Possible until an arc that follows it has started. The log keeps who changed it.</span>
                      </div>
                    )
                  ) : null}
                </div>
              ) : (
                <Card>
                  <CardContent className="flex flex-col gap-3">
                    <Input aria-label="Reason or note" placeholder="What happened, or why (needed to advance; optional otherwise)" value={text} onChange={(e) => setText(e.target.value)} />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" disabled={busy || !text.trim()} onClick={() => run({ action: "note", text: text.trim() }, "Noted")}>
                        Add to the log
                      </Button>
                      {a.run.state === "running" ? (
                        <>
                          {a.run.phase + 1 >= a.phases.length && a.outcomes.length ? (
                            <Select value={outcome} onValueChange={setOutcome}>
                              <SelectTrigger className="w-52" aria-label="The outcome it ends with">
                                <SelectValue placeholder="It ends with…" />
                              </SelectTrigger>
                              <SelectContent>
                                {a.outcomes.map((o) => (
                                  <SelectItem key={o.id} value={o.id}>
                                    {o.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : null}
                          <Button
                            size="sm"
                            disabled={busy || !text.trim() || (a.run.phase + 1 >= a.phases.length && a.outcomes.length > 0 && !outcome)}
                            onClick={() =>
                              run(
                                { action: "advance", text: text.trim(), ...(a.run && a.run.phase + 1 >= a.phases.length && outcome ? { outcome } : {}) },
                                a.run && a.run.phase + 1 >= a.phases.length ? "The arc has ended" : "The next phase has begun",
                              )
                            }
                          >
                            {a.run.phase + 1 >= a.phases.length ? "End the arc" : "Advance to the next phase"}
                          </Button>
                          {phase?.count ? (
                            <span className="inline-flex items-center gap-2">
                              <Input aria-label="How many to count" className="w-20" type="number" min={1} max={1000} value={n} onChange={(e) => setN(e.target.value)} />
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy || !(Number(n) >= 1)}
                                onClick={() => run({ action: "count", n: Math.floor(Number(n)), ...(player.trim() ? { player: player.trim() } : {}), ...(text.trim() ? { text: text.trim() } : {}) }, "Counted")}
                              >
                                Count {phase.counts}
                              </Button>
                            </span>
                          ) : null}
                          <span className="inline-flex items-center gap-2">
                            <Input aria-label="Character who took part" className="w-44" placeholder="Character (first name)" value={player} onChange={(e) => setPlayer(e.target.value)} />
                            <Button size="sm" variant="outline" disabled={busy || !player.trim()} onClick={() => run({ action: "credit", player: player.trim(), ...(text.trim() ? { text: text.trim() } : {}) }, `${player.trim()} is in the ledger`)}>
                              Took part
                            </Button>
                          </span>
                          <Button size="sm" variant="outline" disabled={busy} onClick={() => run({ action: "suspend", ...(text.trim() ? { text: text.trim() } : {}) }, "Suspended")}>
                            Suspend
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" disabled={busy} onClick={() => run({ action: "resume" }, "The arc runs again")}>
                          Resume
                        </Button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 border-t pt-3">
                      <Button size="sm" variant="destructive" disabled={busy} onClick={() => run({ action: "cancel", ...(text.trim() ? { text: text.trim() } : {}) }, "The arc was cancelled")}>
                        Cancel the arc
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </Section>

            <Section title="Budget">
              {a.budget ? (
                <BudgetCard
                  title="This arc's budget, from its start to its end"
                  of={a.budget}
                  hint={arcBudgetHint(a.budget.cost, a.budget.budget, a.budget.capped !== false)}
                />
              ) : null}
              {a.given?.length ? <GiftsTable gifts={a.given} /> : null}
            </Section>

            <Section title="Who took part">
              <LedgerTable a={a} again={ledgerAgain} />
            </Section>

            <Section title="Premise">
              <Card>
                <CardContent className="text-sm whitespace-pre-wrap">{a.arc.text}</CardContent>
              </Card>
            </Section>

            <Section title="Log">
              {/* the arc's log, newest first, inside the record: the route gives its newest 200 lines */}
              <DataTable
                inner
                rows={(a.log ?? []).map((l, i) => ({ ...l, i }))}
                rowKey={(l) => l.i}
                columns={LOG_COLUMNS}
                filters={LOG_FILTERS}
                sort={{ by: "when", dir: "desc" }}
                text={(l) => `${l.kind} ${l.text}`}
                find="What happened, e.g. advanced"
                empty="Nothing has happened yet."
                note={(a.log?.length ?? 0) >= LOG_MAX ? `The newest ${LOG_MAX}` : undefined}
              />
            </Section>
          </Page>
        );
      }}
    </Loading>
  );
}
