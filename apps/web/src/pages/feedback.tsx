// Feedback: what people said about finished work (tickets, stories, calls, the Studio service's replies),
// each with the copy of what it was about. Open feedback is what a review reads; a person dismisses
// what needs no more thought, reopens it, or deletes it.
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { DataList } from "@/components/data-table";
import { Code, Expand, Loading, Page } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, type Feedback } from "@/lib/api";
import { aboutWords, subjectLink, subjectWords, VERDICT_WORDS } from "@/lib/feedback";
import { ago, when } from "@/lib/format";
import { useLoad } from "@/lib/live";
import { useHas } from "@/lib/server";
import { roleWord } from "@/lib/team";
import type { Feature } from "@/lib/features";
import { ReviewPart } from "./review-part";

/** What feedback can be given on, on this server: a ticket, a story and the Studio service only where they exist. */
const feedbackOn = (there: (f: Feature) => boolean): string =>
  [there("tickets") ? "a ticket" : "", there("stories") ? "a story" : "", "a call an agent made", there("studio") ? "a reply of the Writer" : "", "an answer an agent gave in game"].filter(Boolean).join(", ");

const STATES = [
  ["open", "Open"],
  ["used", "Used"],
  ["dismissed", "Dismissed"],
  ["all", "All"],
] as const;

/** The most feedback the service gives: the list says so when it is reached. */
const FEEDBACK_READ = 500;

/** Who the feedback was about: the name that answered and its role, or the role alone. */
const agentOf = (f: Feedback): string | undefined => (f.mode ? (f.name ? `${f.name}, ${roleWord(f.mode)}` : roleWord(f.mode)) : undefined);

export function FeedbackPage() {
  const there = useHas();
  const [params, setParams] = useSearchParams();
  const state = params.get("state") ?? "open";
  const list = useLoad(() => api.feedback({ state, limit: String(FEEDBACK_READ) }), [state]);
  const act = async (f: Feedback, what: "dismiss" | "reopen" | "delete", done: string) => {
    try {
      await api.feedbackAction(f.n, what);
      toast.success(done);
      list.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const pick = (s: string) => {
    const next = new URLSearchParams(params);
    if (s === "open") next.delete("state");
    else next.set("state", s);
    next.delete("page");
    setParams(next);
  };
  return (
    <Page
      title="Feedback"
      hint={`What you and your team said about finished work: ${feedbackOn(there)}. Each keeps a copy of what it was about, so it outlives the record itself. Give feedback on the page of the thing itself${there("studio") ? "; Review feedback turns it into drafts for you to approve" : ""}.`}
    >
      <ReviewPart onDecided={() => list.reload()} />
      <Loading of={list}>
        {(all: Feedback[]) => (
          <DataList
            rows={all}
            rowKey={(f) => f.n}
            text={(f) => `${f.n} ${f.text} ${subjectWords(f.kind, f.subject)} ${f.by} ${agentOf(f) ?? ""}`}
            find="Words or who said it, e.g. reward"
            filters={[
              { id: "verdict", label: "Verdict", value: (f) => VERDICT_WORDS[f.verdict] ?? f.verdict },
              { id: "about", label: "About", value: (f) => aboutWords(f.kind) },
              { id: "agent", label: "Agent", value: agentOf },
            ]}
            sorts={[{ id: "when", label: "Newest first", reverse: "Oldest first", value: (f) => f.updated, first: "desc" }]}
            sort={{ by: "when", dir: "desc" }}
            empty={state === "open" ? "No open feedback. Say what you think of a ticket, a story, a call or a reply of the Writer on its own page." : "Nothing here."}
            note={all.length >= FEEDBACK_READ ? `The newest ${FEEDBACK_READ}` : undefined}
            before={
              <Select value={state} onValueChange={pick}>
                <SelectTrigger className="w-44" aria-label="State">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATES.map(([s, label]) => (
                    <SelectItem key={s} value={s}>
                      State: {label.toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
          >
            {(rows) => (
              <div className="flex flex-col gap-3">
                {rows.map((f) => {
                  const to = subjectLink(f.kind, f.subject);
                  return (
                    <div key={f.n} className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={f.verdict === "good" ? "secondary" : f.verdict === "should_have_asked" ? "destructive" : "default"}>{VERDICT_WORDS[f.verdict] ?? f.verdict}</Badge>
                        <span className="font-medium">
                          on{" "}
                          {to ? (
                            <Link className="underline-offset-4 hover:underline" to={to}>
                              {subjectWords(f.kind, f.subject)}
                            </Link>
                          ) : (
                            subjectWords(f.kind, f.subject)
                          )}
                        </span>
                        {f.mode ? <Badge variant="outline">{agentOf(f)}</Badge> : null}
                        {f.state !== "open" ? <Badge variant="outline">{f.state}</Badge> : null}
                        <span className="text-muted-foreground" title={f.updated}>
                          {f.by}, {when(f.updated)} ({ago(f.updated)}) · no. {f.n}
                        </span>
                      </div>
                      {f.text ? <p className="whitespace-pre-wrap">{f.text}</p> : null}
                      <Expand summary="What it was about, as it stood then">
                        <Code>{f.context}</Code>
                      </Expand>
                      <div className="flex flex-wrap gap-2">
                        {f.state === "dismissed" ? (
                          <Button size="sm" variant="outline" onClick={() => void act(f, "reopen", "Open again")}>
                            Reopen
                          </Button>
                        ) : f.state === "open" ? (
                          <Button size="sm" variant="outline" onClick={() => void act(f, "dismiss", "Dismissed: a review leaves it out")}>
                            Dismiss
                          </Button>
                        ) : null}
                        <Button size="sm" variant="ghost" onClick={() => void act(f, "delete", "Deleted")}>
                          Delete
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </DataList>
        )}
      </Loading>
    </Page>
  );
}
