// "Describe what you want": the Writer fills in the form a person has open (#433). The box is where a form meets
// the Writer's one conversation (#481, components/writer-provider.tsx): while the form is open it lends that
// conversation its tools, which run here in the page on the form's own state, and what is typed into the box is
// said in that conversation, as if typed into the panel. The Writer's answer, its thinking and its tool calls are
// read there; the box keeps what belongs to the form: a line for each thing the Writer did, with its Undo.
// It saves nothing and approves nothing: the person reads the form, edits it and saves it. What a tool does to a
// value is lib/form-tools.ts; what the form remembers of it is lib/form-state.ts; how the turn spans two requests
// is in the gm-studio skill.
// A form can also ask through the box for one thing with tools and a model job of its own (`Writer.ask`): a
// suggestion for one field is asked that way (lib/suggest.ts), in the same conversation.
import { useEffect, useRef, useState } from "react";
import { useAuiState } from "@assistant-ui/react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { canUndo, type Step } from "@/lib/form-state";
import type { FormTool } from "@/lib/form-tools";
import { useWriter, type FormShown, type OwnTurn, type Writing } from "@/lib/writer";
import { lastWords } from "@/lib/writer-said";

/** The Writer as the form can ask it, where the box is there. */
export interface Writer {
  /** Asks in the Writer's conversation. `own`: with these tools and this job; without it, as the box itself asks. */
  ask: (text: string, own?: OwnTurn) => void;
}

export interface DescribeBoxProps {
  /** The kind of entry the form holds: a kind of lore entry, or `news` for a headline. */
  kind: string;
  /** The entry's id, when the form changes one that is saved. */
  entry?: string;
  /** The form's fields, as they are when a request is sent. */
  fields: () => FormShown["fields"];
  /** The model job the turn runs as (Settings): a story's and an arc's have their own. */
  job: "chat" | "story" | "arc";
  /** The form tools the Writer holds on this form. */
  tools: readonly FormTool[];
  /** Runs one on the form: answers what the Writer reads. Rejects with what the Writer reads when it is refused. */
  run: (tool: string, args: unknown) => Promise<string>;
  /** What the Writer did in the newest request, oldest first: a line each. */
  steps: readonly Step[];
  /** A new request begins. */
  onAsk: () => void;
  /** Takes one of the Writer's changes back. */
  onUndo: (id: number) => void;
  /** Takes back everything of the newest request. */
  onUndoAll: () => void;
  /** An example of what to type, as the field's placeholder. */
  placeholder: string;
  /** What the person does with the form after: "save it yourself", "publish it yourself". */
  after: string;
  /** The Writer can be asked from the form (the box is there and the Studio service answers), or no longer. */
  onWriter?: (writer: Writer | undefined) => void;
  /** The Writer started or stopped working. */
  onBusy?: (busy: boolean) => void;
}

/** The box, on a server that has the Studio service and where it answers. Otherwise nothing, and the form works without it. */
export function DescribeBox(props: DescribeBoxProps) {
  const { has, info } = useWriter();
  return has && info?.ready ? <Box {...props} /> : null;
}

function Box(props: DescribeBoxProps) {
  const { kind, entry, job, steps, placeholder, after, onUndo, onUndoAll, onBusy } = props;
  const { attach, ask, stop, reveal, running, problem, open, setOpen } = useWriter();
  // Read when a request is sent, so that typing in the form changes nothing of the conversation.
  const now = useRef(props);
  now.current = props;
  // The form lends the conversation its tools for as long as it is open.
  const lent = useRef<ReturnType<Writing["attach"]> | undefined>(undefined);
  useEffect(() => {
    const it = attach(
      () => ({
        job: now.current.job,
        tools: now.current.tools,
        form: () => ({ kind: now.current.kind, entry: now.current.entry, fields: now.current.fields() }),
        run: (tool, args) => now.current.run(tool, args),
        onAsk: () => now.current.onAsk(),
      }),
      { kind: now.current.kind, entry: now.current.entry, job: now.current.job },
    );
    lent.current = it;
    return () => {
      lent.current = undefined;
      it.detach();
    };
  }, [attach]);
  useEffect(() => lent.current?.at({ kind, entry, job }), [kind, entry, job]);
  // the form may ask too, while the box is there
  useEffect(() => {
    const report = now.current.onWriter;
    report?.({ ask });
    return () => report?.(undefined);
  }, [ask]);
  useEffect(() => onBusy?.(running), [running, onBusy]);

  const [text, setText] = useState("");
  // something was asked from this form since it was opened: what the Writer said last is about it
  const [asked, setAsked] = useState(false);
  // the Writer's last words of the newest ask: what it set, and what it could not (lib/writer-said.ts)
  const said = useAuiState((s) => {
    const last = s.thread.messages.at(-1);
    return last?.role === "assistant" ? lastWords(last.content) : "";
  });
  function send() {
    const wanted = text.trim();
    if (!wanted || running) return;
    setAsked(true);
    setText("");
    ask(wanted);
    // beside the form where there is room for both; where the panel would cover the form, the lines below say what it did
    reveal();
  }
  const undoable = steps.filter(canUndo);
  return (
    <section aria-label="Describe what you want" className="flex flex-col gap-2 rounded-lg border border-dashed p-3">
      <Label htmlFor="describe">Describe what you want</Label>
      <Textarea id="describe" rows={2} maxLength={2000} placeholder={placeholder} value={text} disabled={running} onChange={(e) => setText(e.target.value)} />
      <p className="text-xs text-muted-foreground">The Writer fills in the form below. It saves nothing: read what it wrote, change it, then {after}.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={send} disabled={running || !text.trim()}>
          {running ? "The Writer is working…" : "Fill in the form"}
        </Button>
        {running ? (
          <Button type="button" variant="ghost" size="sm" onClick={stop}>
            Stop
          </Button>
        ) : null}
        {undoable.length > 1 && !running ? (
          <Button type="button" variant="outline" size="sm" onClick={onUndoAll}>
            Undo all
          </Button>
        ) : null}
        {(asked || steps.length) && said && !running && !open ? (
          <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setOpen(true)}>
            Read what the Writer said
          </Button>
        ) : null}
      </div>
      <div aria-live="polite" className="flex flex-col gap-1 text-xs">
        {steps.length ? (
          <ul aria-label="What the Writer did" className="flex flex-col gap-1">
            {steps.map((step) => (
              <li key={step.id} className="flex flex-wrap items-center gap-2">
                <span className={step.refused ? "text-destructive" : step.undone ? "text-muted-foreground line-through" : "text-muted-foreground"}>{step.line}</span>
                {step.undone ? <span className="text-muted-foreground">Taken back.</span> : null}
                {step.stale && !step.undone ? <span className="text-muted-foreground">Its row has moved since: change it by hand.</span> : null}
                {canUndo(step) && !running ? (
                  <Button type="button" variant="outline" size="xs" aria-label={`Undo: ${step.line}`} onClick={() => onUndo(step.id)}>
                    Undo
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {problem ? (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        ) : null}
      </div>
    </section>
  );
}
