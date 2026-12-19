// The conversation with the Writer as it is drawn (#481): the chat's own thread with the composer's controls of
// #483, read from the one conversation above the pages (components/writer-provider.tsx). The panel shows it beside
// a page and the Writers' room at full width; it is the same thread in both, so a control added here must fit a
// narrow one. On a page with a form the form says what is being made, so that control reads as the form.
import { Link, useLocation } from "react-router";
import { ChoiceProblem, MakingSelect, ModelMenu } from "@/components/composer-choice";
import { Thread, type ThreadComponents } from "@/components/thread.aui";
import { Button } from "@/components/ui/button";
import { formWords } from "@/lib/writer-words";
import { useWriter } from "@/lib/writer";
import { panelOn } from "@/lib/writer-panel";

/** Beside the attach button: what the person is making. On a page with a form, the form. */
function Making() {
  const { choice, setChoice, settings, season, form } = useWriter();
  if (form) {
    const words = formWords(form);
    return (
      <span className="truncate rounded-md px-2 text-xs text-muted-foreground" title={words.about} aria-label={words.about}>
        {words.label}
      </span>
    );
  }
  return settings ? <MakingSelect choice={choice} onChange={setChoice} onSeason={season} jobs={settings.jobs} providers={settings.providers} /> : null;
}

/** Before the send button: the model of this conversation. */
function Model() {
  const { choice, setChoice, settings } = useWriter();
  return settings ? <ModelMenu choice={choice} onChange={setChoice} providers={settings.providers} /> : null;
}

/** Under the composer: what stops a send, and what went wrong with the newest ask. */
function Problem() {
  const { choice, settings, problem } = useWriter();
  return (
    <>
      {settings ? <ChoiceProblem choice={choice} providers={settings.providers} /> : null}
      {problem ? (
        <p role="alert" className="px-2.5 pt-1.5 text-xs text-destructive">
          {problem}
        </p>
      ) : null}
    </>
  );
}

/**
 * An empty conversation: what the Writer does from here, and under it what can be started from a form. Beside any
 * other page than the Writers' room the Writer saves nothing (#481): it reads and answers, and drafts in the Writers' room.
 */
function Welcome() {
  const { settings, season, form } = useWriter();
  const words = formWords(form);
  const beside = panelOn(useLocation().pathname);
  if (beside && !form) {
    return (
      <div className="aui-thread-welcome-root mb-6 flex flex-col items-start gap-3 px-2">
        <p className="aui-thread-welcome-message-inner fade-in slide-in-from-bottom-1 animate-in fill-mode-both text-2xl font-medium tracking-tight duration-200 motion-reduce:animate-none">How can I help you today?</p>
        <p className="text-sm text-muted-foreground">
          Here the Writer looks things up and answers about this page; it saves nothing. To have something written as a draft, ask on the{" "}
          <Link className="underline underline-offset-3 hover:text-foreground" to="/author">
            Writers' room
          </Link>
          .
        </p>
      </div>
    );
  }
  return (
    <div className="aui-thread-welcome-root mb-6 flex flex-col items-start gap-3 px-2">
      <p className="aui-thread-welcome-message-inner fade-in slide-in-from-bottom-1 animate-in fill-mode-both text-2xl font-medium tracking-tight duration-200 motion-reduce:animate-none">How can I help you today?</p>
      <p className="text-sm text-muted-foreground">
        {words.welcome}{" "}
        {form ? null : (
          <>
            Drafts wait for you on the{" "}
            <Link className="underline underline-offset-3 hover:text-foreground" to="/lore?state=draft">
              Server lore page
            </Link>
            .
          </>
        )}
      </p>
      {form ? null : (
        <Button variant="outline" size="sm" disabled={!settings} onClick={season}>
          Write a season
        </Button>
      )}
    </div>
  );
}

const THREAD: ThreadComponents = { Welcome, ComposerExtra: Making, ComposerEnd: Model, ComposerNote: Problem };

/** The thread of the one conversation. Whatever holds it has a height of its own. */
export function WriterThread({ autoFocus, focusOnRunStart }: { autoFocus?: boolean; focusOnRunStart?: boolean }) {
  return <Thread components={THREAD} autoFocus={autoFocus} focusOnRunStart={focusOnRunStart} />;
}
