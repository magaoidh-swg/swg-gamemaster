// A plain form lends the Writer its tool while it is open (#481, step 5): a ticket's answer, a name's form, an arc's
// dates, the Settings page's (the arc schedule and each job's model), an agent's own model on the Agents page, the Rules. The rules of the tool are lib/page-form.ts; this is where the form's values
// meet the Writer's one conversation (components/writer-provider.tsx), and where a person sees what it set (a line
// with Undo for each field of free text) and what it proposed (beside the saved value, with Use and Dismiss). Use fills
// the draft or delegates to the page's own save. A form is one entry's: its marks and proposals go with that entry, and a
// page that draws the form for another entry keys it by the entry, so nothing carries over (#481 review).
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FILL } from "@/lib/page-context";
import { dismissProposal, fieldWords, fill, fillAnswer, fillTool, freshMarks, groupOf, marked, NO_MARKS, refusal, shownFields, undoSet, takeProposal, type FormMarks, type PlainForm, type Proposal } from "@/lib/page-form";
import { useWriter } from "@/lib/writer";

export interface PageFormWriter {
  /** What the Writer set and nobody changed since, by field: the value it set and the one it replaced. */
  set: Readonly<Record<string, { value: string; was: string }>>;
  /** What the Writer proposed and nobody used or dismissed, by group (a job's model is one proposal). */
  proposals: Readonly<Record<string, Proposal>>;
  /** A proposal dropped since (stale, or refused when it was used), by group: the line saying why. */
  dropped: Readonly<Record<string, string>>;
  /** What is saved, by field: what a proposal is shown beside. */
  saved: Readonly<Record<string, string>>;
  taking: boolean;
  undo: (field: string) => void;
  take: (group: string) => void;
  dismiss: (group: string) => void;
}

/** The form as the service holds it now, asked again: the form as the page draws it from that, and what is saved. */
export interface FreshForm {
  form: PlainForm;
  saved: Record<string, string>;
}

export interface PageFormOptions {
  /** What the service holds now, by field: a proposal is judged against it and shown beside it, never the unsaved input. */
  saved: Readonly<Record<string, string>>;
  /** Apply the proposal as if the person had chosen it. A save returns false if it did not take effect. */
  use?: (values: Record<string, string>) => void | Promise<boolean>;
  /** The person may use the form now (a page that shows it read-only lends nothing). */
  on?: boolean;
  /**
   * Asks the service again before a call is judged and before a Use is taken (Settings: a key removed, a limit saved
   * in another tab): the call and the Use are judged against what it answers, never what the tab read before.
   */
  fresh?: () => Promise<FreshForm>;
}

/**
 * Lends the Writer the form while it is drawn. `values`: the form as it is now. `apply`: the form takes these values
 * (as when the person types them).
 */
export function usePageForm(form: PlainForm, values: Readonly<Record<string, string>>, apply: (next: Record<string, string>) => void, options: PageFormOptions): PageFormWriter {
  const { saved, on = true } = options;
  const { has, info, attach, recordProposalDecision } = useWriter();
  const { kind, entry } = form;
  // what the Writer did is held for the form's entry: another entry's form starts with nothing of the one before
  const here = `${kind}\u0000${entry ?? ""}`;
  const [did, setDid] = useState<{ at: string; marks: FormMarks }>({ at: here, marks: NO_MARKS });
  const [taking, setTaking] = useState(false);
  const pending = useRef(false);
  const marks = did.at === here ? did.marks : NO_MARKS;
  const change = (step: (old: FormMarks) => FormMarks) => setDid((d) => ({ at: here, marks: step(d.at === here ? d.marks : NO_MARKS) }));
  const now = useRef({ form, values, apply, saved, change, marks, use: options.use, fresh: options.fresh });
  now.current = { form, values, apply, saved, change, marks, use: options.use, fresh: options.fresh };
  const ready = on && has && Boolean(info?.ready);
  /** The form, and what is saved, as the call or the Use is judged against: asked again where the page asks. */
  const current = async (): Promise<{ form: PlainForm; values: Readonly<Record<string, string>>; saved: Readonly<Record<string, string>> }> => {
    const asked = now.current.fresh ? await now.current.fresh() : undefined;
    return { form: asked?.form ?? now.current.form, values: now.current.values, saved: asked?.saved ?? now.current.saved };
  };
  useEffect(() => {
    if (!ready) return;
    const lent = attach(
      () => ({
        job: "chat",
        tools: [fillTool(now.current.form)],
        form: () => ({ kind: now.current.form.kind, ...(now.current.form.entry ? { entry: now.current.form.entry } : {}), fields: shownFields(now.current.form, now.current.values) }),
        run: async (tool, args, conversation) => {
          if (tool !== FILL) throw new Error(`${tool} is not a tool of this form.`);
          let at: Awaited<ReturnType<typeof current>>;
          try {
            at = await current();
          } catch {
            throw new Error(refusal(["the page could not read what the server holds now"]));
          }
          const { form: f, values: v, saved: s } = at;
          if (f.kind !== kind || f.entry !== entry) throw new Error("The form open now is another entry's than the one this was asked for: nothing was set.");
          const filled = fill(f, v, s, args);
          const answer = fillAnswer(f, filled);
          if (!filled.ok) throw new Error(answer);
          if (filled.set.length) now.current.apply(filled.values);
          now.current.change((old) => marked(old, f, v, s, filled, conversation));
          return answer;
        },
        onAsk: () => undefined,
      }),
      { kind, ...(entry ? { entry } : {}), job: "chat" },
    );
    return () => lent.detach();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, attach, kind, entry]);

  // a field the person changed since is theirs again (its mark goes), and a proposal whose fields were edited or
  // saved since it was made is dropped, with a line saying so
  const valuesKey = JSON.stringify(values);
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    setDid((d) => {
      if (d.at !== here) return d;
      const next = freshMarks(d.marks, now.current.form, now.current.values, now.current.saved);
      return next === d.marks ? d : { at: here, marks: next };
    });
  }, [here, valuesKey, savedKey]);
  const shown = freshMarks(marks, form, values, saved);
  return {
    set: shown.set,
    proposals: shown.proposals,
    dropped: shown.dropped,
    saved,
    taking,
    undo: (field) => {
      const { marks: next, was } = undoSet(marks, field);
      if (was === undefined) return;
      apply({ ...values, [field]: was });
      change(() => next);
    },
    take: (group) => {
      const proposal = shown.proposals[group];
      if (!proposal || pending.current) return;
      pending.current = true;
      setTaking(true);
      void (async () => {
        let at: Awaited<ReturnType<typeof current>>;
        try {
          at = await current();
        } catch {
          toast.error("The page could not read what the server holds now. Try Use again.");
          return;
        }
        if (at.form.kind !== kind || at.form.entry !== entry || now.current.marks.proposals[group] !== proposal) return;
        const taken = takeProposal(now.current.marks, at.form, at.values, at.saved, group);
        if (!taken.use) {
          change((old) => takeProposal(old, at.form, at.values, at.saved, group).marks);
          return;
        }
        if (now.current.use) {
          if (await now.current.use(taken.use) === false) return;
        } else now.current.apply({ ...now.current.values, ...taken.use });
        change((old) => old.proposals[group] === proposal ? dismissProposal(old, group) : old);
        if (proposal.conversation) recordProposalDecision(proposal.conversation, { form: kind, entry, group, values: taken.use, decision: "used" });
      })().finally(() => {
        pending.current = false;
        setTaking(false);
      });
    },
    dismiss: (group) => {
      if (pending.current) return;
      const proposal = shown.proposals[group];
      if (proposal?.conversation) recordProposalDecision(proposal.conversation, { form: kind, entry, group, values: proposal.values, decision: "dismissed" });
      change((old) => dismissProposal(old, group));
    },
  };
}

/**
 * Under a plain form: what the Writer set, each with Undo, and what it proposed beside what is saved, one line for each
 * proposal (a job's provider, model and effort are one) with one Use and one Dismiss, and the line of a proposal dropped.
 * `only`: the groups this part of the page shows (Settings: the schedule's, each job's).
 */
export function PageFormLines({ form, writer, only }: { form: PlainForm; writer: PageFormWriter; only?: readonly string[] }) {
  const field = (name: string) => form.fields.find((f) => f.name === name);
  const words = (name: string, value: string) => fieldWords(field(name), value);
  const mine = (group: string) => !only || only.includes(group);
  const set = Object.entries(writer.set).filter(([name]) => mine(groupOf(form, name).name));
  const proposed = Object.entries(writer.proposals).filter(([group]) => mine(group));
  const dropped = Object.entries(writer.dropped).filter(([group]) => mine(group));
  if (!set.length && !proposed.length && !dropped.length) return null;
  return (
    <div aria-label="What the Writer did in this form" className="flex flex-col gap-1.5 rounded-md border border-dashed p-2 text-sm">
      {set.map(([name, s]) => (
        <div key={`set-${name}`} className="flex flex-wrap items-center gap-2">
          <span>
            Set by the Writer: <span className="font-medium">{field(name)?.label ?? name}</span> → {words(name, s.value)}
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={() => writer.undo(name)}>
            Undo
          </Button>
        </div>
      ))}
      {proposed.map(([group, p]) => {
        const g = groupOf(form, Object.keys(p.values)[0] ?? group);
        const alone = g.fields.length === 1;
        // in a group, a field is named without the group's own words ("Answering a player in game: model" is "model")
        const short = (name: string) => {
          const label = field(name)?.label ?? name;
          return !alone && label.startsWith(`${g.label}: `) ? label.slice(g.label.length + 2) : label;
        };
        return (
          <div key={`proposed-${group}`} className="flex flex-wrap items-center gap-2" aria-label={`The Writer's proposal for ${g.label}`}>
            <span className="min-w-0 wrap-anywhere">
              {alone ? "The Writer proposes: " : <>The Writer proposes for <span className="font-medium">{g.label}</span>: </>}
              {Object.entries(p.values).map(([name, value], i) => {
                const f = field(name);
                const action = f?.proposalText?.(value);
                return (
                  <span key={name}>
                    {i ? "; " : ""}
                    {action ? <span className="whitespace-pre-wrap">{action}</span> : (
                      <>
                        <span className="font-medium">{short(name)}</span>: saved {words(name, writer.saved[name] ?? "")} → <span className="whitespace-pre-wrap">{words(name, value)}</span>
                      </>
                    )}
                    {f?.type === "text" && f.max !== undefined ? <span className="text-muted-foreground"> ({value.length}/{f.max} characters)</span> : null}
                  </span>
                );
              })}
            </span>
            <Button type="button" size="sm" variant="secondary" disabled={writer.taking} onClick={() => writer.take(group)}>
              Use
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={writer.taking} onClick={() => writer.dismiss(group)}>
              Dismiss
            </Button>
          </div>
        );
      })}
      {dropped.map(([group, why]) => (
        <div key={`dropped-${group}`} className="flex flex-wrap items-center gap-2 text-muted-foreground">
          <span>{why}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => writer.dismiss(group)}>
            OK
          </Button>
        </div>
      ))}
    </div>
  );
}
