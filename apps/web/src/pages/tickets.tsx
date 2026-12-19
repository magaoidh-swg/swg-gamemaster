// Tickets: players' problems. A ticket is kept from the player's first message to their answer to
// "is it fixed?": their words, what the support agent found by reading, the plan (the exact tool
// calls), a person's approval, the calls made, the player's answer, and a closing summary. This
// page lists them by state; a ticket's own page shows the whole record, and lets a person approve
// or refuse its plan, add a note, and close it.
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { PlanCalls, Verified } from "@/components/plan";
import { DataTable, type Column } from "@/components/data-table";
import { CallsTable, Code, Empty, Loading, Page, PlayerLink, Section } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api, type ClosedAs, type Ticket, type TicketDetail, type TicketEntry, type TicketList } from "@/lib/api";
import { ago, when } from "@/lib/format";
import { useLoad } from "@/lib/live";
import type { TableFilter } from "@/lib/table";
import { byState, callStandings, CLOSED_AS, lastEntry, reportsOf, saidBy, stateLabel, type AttachedReport, type CallStanding } from "@/lib/tickets";
import { ActionsOff, useTools } from "@/pages/operate";
import { FeedbackBox } from "@/components/feedback";
import { PageFormLines, usePageForm } from "@/components/page-form";
import { ticketForm } from "@/lib/plain-forms";

const stateVariant = (t: Pick<Ticket, "state" | "closedAs">): "default" | "secondary" | "destructive" | "outline" =>
  t.state === "planned" ? "default" : t.state === "refused" ? "destructive" : t.state === "closed" ? "outline" : "secondary";

export const TicketState = ({ ticket }: { ticket: Pick<Ticket, "state" | "closedAs"> }) => <Badge variant={stateVariant(ticket)}>{stateLabel(ticket)}</Badge>;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

const TICKET_COLUMNS: Column<Ticket>[] = [
  {
    id: "no",
    head: "No.",
    sort: (t) => t.id,
    first: "desc",
    className: "tabular-nums",
    cell: (t) => (
      <Link className="text-primary underline-offset-4 hover:underline" to={`/tickets/${t.id}`}>
        Ticket {t.id}
      </Link>
    ),
  },
  { id: "player", head: "Player", sort: (t) => t.player, cell: (t) => <PlayerLink player={t.player} /> },
  { id: "words", head: "What they say is wrong", headClassName: "w-1/2", className: "whitespace-normal", cell: (t) => clip(t.words, 160) },
  {
    id: "state",
    head: "State",
    cell: (t) => (
      <>
        <TicketState ticket={t} />
        {t.state === "done" ? <span className="ml-2 text-xs text-muted-foreground">{t.asked ? "asked, no answer yet" : "not asked yet"}</span> : null}
      </>
    ),
  },
  { id: "opened", head: "Opened", sort: (t) => t.opened, first: "desc", className: "text-muted-foreground whitespace-nowrap", cell: (t) => <span title={t.opened}>{when(t.opened)}</span> },
  { id: "changed", head: "Last change", sort: (t) => t.updated, first: "desc", className: "text-muted-foreground whitespace-nowrap", cell: (t) => <span title={t.updated}>{ago(t.updated)}</span> },
];

export function TicketsPage() {
  const [params, setParams] = useSearchParams();
  const which = params.get("show") === "closed" || params.get("show") === "all" ? (params.get("show") as "closed" | "all") : "open";
  const list = useLoad(() => api.tickets(which), [which]);
  return (
    <Page title="Tickets" hint="Players' problems. Nothing is changed until you approve a ticket's plan.">
      <Loading of={list}>
        {(l: TicketList) => (
          <DataTable
            // what waits for a person first: the order the states are worked in
            rows={byState(l.tickets).flatMap((group) => group.tickets)}
            rowKey={(t) => t.id}
            columns={TICKET_COLUMNS}
            filters={[{ id: "state", label: "State", value: (t) => stateLabel(t) }]}
            text={(t) => `${t.id} ${t.player} ${t.words}`}
            find="Player or their words, e.g. lost"
            empty={
              which === "open"
                ? "No open tickets. When a player tells the support agent that something is wrong, the agent opens one and it shows here."
                : which === "closed"
                  ? "No closed tickets yet."
                  : "No tickets yet. When a player tells the support agent that something is wrong, the agent opens one and it shows here."
            }
            before={
              <Select
                value={which}
                onValueChange={(v) => {
                  const next = new URLSearchParams(params);
                  if (v === "open") next.delete("show");
                  else next.set("show", v);
                  next.delete("page");
                  next.delete("state");
                  setParams(next);
                }}
              >
                <SelectTrigger className="w-32" aria-label="Which tickets">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                  <SelectItem value="all">Open and closed</SelectItem>
                </SelectContent>
              </Select>
            }
          />
        )}
      </Loading>
    </Page>
  );
}

const STANDING: Record<CallStanding, "default" | "secondary" | "destructive" | "outline"> = {
  ran: "default",
  "failed, not made": "destructive",
  next: "secondary",
  "not made yet": "outline",
  "waits for approval": "secondary",
  "will not be made": "outline",
};

/** The plan's approval: decide it here, or read how it was decided. The same action as on the Approvals page. */
function PlanDecision({ d, onChanged }: { d: TicketDetail; onChanged: () => void }) {
  const [busy, setBusy] = useState<"approve" | "refuse">();
  const [why, setWhy] = useState("");
  const a = d.approval;
  const approved = lastEntry(d.entries, "approved", "refused", "expired", "plan");
  if (!a) {
    return approved?.kind === "approved" ? (
      <p className="text-sm">
        Approved without a person: {approved.text}. <span className="text-muted-foreground">({approved.who})</span>
      </p>
    ) : null;
  }
  const decide = async (what: "approve" | "refuse") => {
    setBusy(what);
    try {
      if (what === "approve") {
        await api.approve(a.id);
        toast.success(`The plan of ticket ${d.ticket.id} is approved. The agent makes its calls, one at a time.`);
      } else {
        await api.refuse(a.id, why.trim() || undefined);
        toast.success(`The plan of ticket ${d.ticket.id} is refused. Nothing of it will be done.`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(undefined);
    onChanged();
  };
  if (a.state === "waiting" && d.ticket.state === "planned") {
    return (
      <div className="flex flex-col gap-2 border-t pt-3">
        <p className="text-sm">
          <span className="font-medium">Approval {a.id} waits for you</span> until {when(a.expires)}. Nothing has been done. Approving runs nothing by itself: the agent then makes these calls, one at a time, exactly as shown.
        </p>
        {d.decide ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={busy !== undefined} onClick={() => decide("approve")}>
              {busy === "approve" ? "Approving…" : "Approve the plan"}
            </Button>
            <Button size="sm" variant="outline" disabled={busy !== undefined} onClick={() => decide("refuse")}>
              Refuse
            </Button>
            <Input className="w-full md:w-80" aria-label="Why it is refused" placeholder="Why it is refused (the agent reads this)" maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} />
          </div>
        ) : (
          <ActionsOff />
        )}
      </div>
    );
  }
  const said =
    a.state === "done"
      ? `Approved by ${a.decidedBy ?? "a person"}`
      : a.state === "refused"
        ? `Refused by ${a.decidedBy ?? "a person"}${a.result ? `: ${a.result}` : ""}`
        : a.state === "expired"
          ? "Nobody decided in time: it expired, and nothing was done"
          : `Approval ${a.id}: ${a.state}`;
  return (
    <p className="border-t pt-3 text-sm" title={a.decidedAt ?? a.updated}>
      {said} · {when(a.decidedAt ?? a.updated)} · approval {a.id}
    </p>
  );
}

/** What a person can do on a ticket: add a note, and close it. */
function TicketActions({ d, onChanged }: { d: TicketDetail; onChanged: () => void }) {
  const [note, setNote] = useState("");
  const [as, setAs] = useState<ClosedAs>("not_a_fault");
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  // Use fills the draft. The person still adds the note or closes the ticket with the page's own button.
  const form = ticketForm(String(d.ticket.id), d.ticket.state !== "closed");
  const writer = usePageForm(
    form,
    { note, closed_as: as, summary },
    (next) => {
      setNote(next.note ?? "");
      setAs((next.closed_as ?? as) as ClosedAs);
      setSummary(next.summary ?? "");
    },
    { saved: { note: "", closed_as: "not_a_fault", summary: "" }, on: d.actions },
  );
  if (!d.actions) return <ActionsOff />;
  // `sent` empties the field that was sent, and no other: a summary being written outlives a note
  const run = async (work: () => Promise<unknown>, done: string, sent: () => void) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      sent();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
    onChanged();
  };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Add a note</CardTitle>
          <CardDescription>For whoever reads the ticket next, the agent included. It changes nothing in the game.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Textarea aria-label="Note" rows={3} maxLength={2000} placeholder="What you know, or what the agent should do next" value={note} onChange={(e) => setNote(e.target.value)} />
          <PageFormLines form={form} writer={writer} only={["note"]} />
          <div>
            <Button size="sm" disabled={busy || !note.trim()} onClick={() => run(() => api.noteTicket(d.ticket.id, note.trim()), "Note added.", () => setNote(""))}>
              Add the note
            </Button>
          </div>
        </CardContent>
      </Card>
      {d.ticket.state === "closed" ? null : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Close the ticket</CardTitle>
            <CardDescription>
              Say how it ended and what happened, for someone who was not there. A ticket is closed as fixed only after the player was asked and said yes.{d.ticket.state === "planned" ? " Its waiting plan is withdrawn." : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <Select value={as} onValueChange={(v) => setAs(v as ClosedAs)}>
              <SelectTrigger className="w-full md:w-80" aria-label="How it ended">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CLOSED_AS.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}: {c.about.charAt(0).toLowerCase() + c.about.slice(1)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea aria-label="Summary" rows={3} maxLength={2000} placeholder="What was wrong, what was checked, what was done" value={summary} onChange={(e) => setSummary(e.target.value)} />
            <PageFormLines form={form} writer={writer} only={["closed_as", "summary"]} />
            <div>
              <Button size="sm" variant="outline" disabled={busy || !summary.trim()} onClick={() => run(() => api.closeTicket(d.ticket.id, as, summary.trim()), `Ticket ${d.ticket.id} is closed.`, () => setSummary(""))}>
                Close the ticket
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const KIND: Record<string, string> = { raised: "raised", verified: "verified", unverified: "not verified", plan: "plan", approved: "approved", refused: "refused", expired: "expired", call: "call", asked: "asked", confirmed: "answer", note: "note", closed: "closed", report: "report", reason: "their reason", reason_asked: "asked why" };

function entryText(e: TicketEntry): string {
  if (e.kind === "call") return `Call ${e.data.step ?? "?"} of ${e.data.of ?? "?"} ${e.data.ok === false ? "failed" : "ran"}: ${e.text}`;
  if (e.kind === "confirmed") return `The player says it is ${e.data.fixed ? "fixed" : "not fixed"}: "${e.text}"`;
  if (e.kind === "asked") return `The player was asked: "${e.text}"`;
  if (e.kind === "closed") return `Closed as ${(e.data.as ?? "?").replace(/_/g, " ")}: ${e.text}`;
  if (e.kind === "reason") return `The reporter says what happened: "${e.text}"`;
  return e.text;
}

/** A ticket's timeline (#489): every line of its record, in order, with a select for the kind and for who. */
const ENTRY_COLUMNS: Column<TicketEntry>[] = [
  { id: "when", head: "When", sort: (e) => e.n, className: "text-muted-foreground tabular-nums whitespace-nowrap", cell: (e) => <span title={e.ts}>{when(e.ts)}</span> },
  { id: "kind", head: "Kind", sort: (e) => KIND[e.kind] ?? e.kind, cell: (e) => <Badge variant={e.kind === "unverified" || e.kind === "refused" ? "destructive" : "secondary"}>{KIND[e.kind] ?? e.kind}</Badge> },
  { id: "who", head: "Who", sort: (e) => e.who, className: "text-muted-foreground", cell: (e) => e.who },
  { id: "what", head: "What", className: "max-w-2xl whitespace-pre-wrap break-words", cell: (e) => entryText(e) },
];

const ENTRY_FILTERS: TableFilter<TicketEntry>[] = [
  { id: "kind", label: "Kind", value: (e) => e.kind, word: (k) => KIND[k] ?? k },
  { id: "who", label: "Who", value: (e) => e.who },
];

/**
 * A player's /report: the chat lines the game attached, as the game wrote them, the reported player's marked. Nothing is
 * done to the reported player by an agent: a person decides (issue #210).
 */
function AttachedChat({ report }: { report: AttachedReport }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{report.text}</CardTitle>
        <CardDescription title={report.ts}>
          Written by the game · {when(report.ts)} · the reported player's lines are in bold. No agent acts on the reported player: a person decides.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {report.lines.length ? (
          <ol className="flex flex-col gap-1 font-mono text-xs">
            {report.lines.map((line, i) => (
              <li key={i} className={saidBy(line, report.reported) ? "font-semibold whitespace-pre-wrap break-words" : "whitespace-pre-wrap break-words text-muted-foreground"}>
                {line}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">The game attached no chat line.</p>
        )}
        {report.linesLeftOut ? <p className="mt-2 text-xs text-muted-foreground">{report.linesLeftOut} more line(s) did not fit and were left out by the game.</p> : null}
      </CardContent>
    </Card>
  );
}

export function TicketPage() {
  const { id = "" } = useParams();
  // keyed: while another ticket is fetched the one before is not drawn, and its form goes with it (#481 review)
  const detail = useLoad(() => api.ticket(Number(id)), [id], { keyed: true });
  const tools = useTools();
  const labels = new Map((tools?.tools ?? []).map((t) => [t.name, t.label]));
  return (
    <Loading of={detail}>
      {(d: TicketDetail) => {
        const t = d.ticket;
        const verified = d.entries.filter((e) => e.kind === "verified" || e.kind === "unverified");
        const plan = lastEntry(d.entries, "plan");
        const standings = callStandings(t, d.plan, d.entries);
        const made = d.entries.filter((e) => e.kind === "call");
        const asked = lastEntry(d.entries, "asked");
        const answer = lastEntry(d.entries, "confirmed");
        const closed = lastEntry(d.entries, "closed");
        const reports = reportsOf(d.entries);
        return (
          <Page
            title={
              <span className="inline-flex flex-wrap items-center gap-2">
                Ticket {t.id} <TicketState ticket={t} />
              </span>
            }
            hint={
              <>
                For <PlayerLink player={t.player} /> · opened {when(t.opened)} by {t.role}
                {t.client ? ` (${t.client})` : ""} · last change {ago(t.updated)} ·{" "}
                <Link className="underline-offset-4 hover:underline" to="/tickets">
                  all tickets
                </Link>
              </>
            }
          >
            <Section title="What the player says is wrong">
              <Card>
                <CardContent className="text-sm whitespace-pre-wrap">{t.words}</CardContent>
              </Card>
            </Section>
            {reports.length ? (
              <Section title={reports.length === 1 ? "The chat the game attached to the report" : `The chat the game attached to the ${reports.length} reports`}>
                <div className="flex flex-col gap-3">
                  {reports.map((r) => (
                    <AttachedChat key={r.ts + r.text} report={r} />
                  ))}
                </div>
              </Section>
            ) : null}
            <Section title="What was verified">
              <Card>
                <CardContent>
                  <Verified entries={verified} empty="Nothing yet. The agent reads the game first, then records here what it found, with the calls it read with." />
                </CardContent>
              </Card>
            </Section>
            <Section title="The plan">
              {plan ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base whitespace-pre-wrap">{plan.text}</CardTitle>
                    <CardDescription title={plan.ts}>
                      Written by {plan.who} · {when(plan.ts)} · {d.plan.length} call{d.plan.length === 1 ? "" : "s"}, made in this order and not otherwise
                      {t.verified === "unverified" ? " · what the player says could not be verified" : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    <PlanCalls calls={d.plan} labels={labels} standing={(i) => <Badge variant={STANDING[standings[i] ?? "not made yet"]}>{standings[i]}</Badge>} />
                    <PlanDecision d={d} onChanged={detail.reload} />
                  </CardContent>
                </Card>
              ) : (
                <Empty>No plan yet. When the agent proposes a fix, the exact calls show here and wait for your approval.</Empty>
              )}
            </Section>
            <Section title="What was done">
              {made.length ? (
                <Card>
                  <CardContent className="flex flex-col divide-y">
                    {made.map((e) => (
                      <div key={e.n} className="flex flex-col gap-1 py-2 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-nums text-muted-foreground" title={e.ts}>
                            {when(e.ts)}
                          </span>
                          <span>
                            Call {e.data.step} of {e.data.of}
                          </span>
                          <Badge variant={e.data.ok === false ? "destructive" : "default"}>{e.data.ok === false ? "failed" : "ran"}</Badge>
                          <span className="font-mono text-xs break-all">{e.text}</span>
                        </div>
                        {e.data.result ? <Code>{e.data.result}</Code> : null}
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : (
                <Empty>Nothing has been changed in the game for this ticket.</Empty>
              )}
            </Section>
            <Section title="The player's answer">
              <Card>
                <CardContent className="flex flex-col gap-2 text-sm">
                  {asked ? (
                    <p title={asked.ts}>
                      <span className="text-muted-foreground">Asked by tell, {when(asked.ts)}:</span> {asked.text}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">The player has not been asked whether it is fixed. The agent asks after the plan&apos;s last call.</p>
                  )}
                  {answer && (!asked || answer.n > asked.n) ? (
                    <p title={answer.ts}>
                      <Badge variant={answer.data.fixed ? "default" : "destructive"} className="mr-2">
                        {answer.data.fixed ? "fixed" : "not fixed"}
                      </Badge>
                      &ldquo;{answer.text}&rdquo; <span className="text-muted-foreground">· recorded by {answer.who}, {when(answer.ts)}</span>
                    </p>
                  ) : asked ? (
                    <p className="text-muted-foreground">No answer yet. It arrives as the player&apos;s next tell to the agent.</p>
                  ) : null}
                </CardContent>
              </Card>
            </Section>
            {closed ? (
              <Section title="Summary">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Closed as {(closed.data.as ?? "?").replace(/_/g, " ")}</CardTitle>
                    <CardDescription title={closed.ts}>
                      By {closed.who} · {when(closed.ts)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="text-sm whitespace-pre-wrap">{closed.text}</CardContent>
                </Card>
              </Section>
            ) : null}
            <Section title="What you can do">
              <TicketActions key={d.ticket.id} d={d} onChanged={detail.reload} />
            </Section>
            <Section title="Your feedback">
              <FeedbackBox kind="ticket" subject={String(t.id)} />
            </Section>
            <Section title="Timeline">
              <DataTable
                inner
                rows={d.entries}
                rowKey={(e) => e.n}
                columns={ENTRY_COLUMNS}
                filters={ENTRY_FILTERS}
                sort={{ by: "when", dir: "asc" }}
                text={(e) => `${KIND[e.kind] ?? e.kind} ${e.who} ${entryText(e)}`}
                find="What happened, e.g. plan"
                empty="Nothing is recorded for this ticket yet."
              />
            </Section>
            <Section title={`In the agent activity (${d.calls.length})`}>
              <p className="text-sm text-muted-foreground">Every tool call that belongs to this ticket: what the agent read, its calls to the ticket, and the calls of the plan.</p>
              <CallsTable calls={d.calls} empty="No tool call belongs to this ticket yet." />
            </Section>
          </Page>
        );
      }}
    </Loading>
  );
}
