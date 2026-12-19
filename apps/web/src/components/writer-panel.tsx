// The Writer's panel (#481): the one conversation with the Writer, beside whatever page a person is on. From 1280
// pixels it stands beside the page, which keeps its own width rules (the page area is a container: App.tsx); below
// that it lies over the page, as a drawer and at a phone's width as the whole screen. It is not in the Writers' room
// page, which shows the same conversation at full width with the list of the others. Its rules are
// lib/writer-panel.ts (`DOCKED_FROM` is the `xl` of the classes here).
import { MessageSquareTextIcon, SquarePenIcon, XIcon } from "lucide-react";
import { Link, useLocation } from "react-router";
import { WriterThread } from "@/components/writer-thread";
import { Button } from "@/components/ui/button";
import { useWriter } from "@/lib/writer";
import { docked, panelOn } from "@/lib/writer-panel";
import { cn } from "@/lib/utils";

const BUTTON = "writer-button";

/** In the menu, on every page of a server that has the Studio service: opens and closes the panel. */
export function WriterButton() {
  const { has, open, setOpen } = useWriter();
  const { pathname } = useLocation();
  if (!has || !panelOn(pathname)) return null;
  return (
    <Button id={BUTTON} type="button" variant={open ? "secondary" : "outline"} size="sm" className="justify-start" aria-expanded={open} aria-controls="writer-panel" onClick={() => setOpen(!open)}>
      <MessageSquareTextIcon aria-hidden />
      Ask the Writer
    </Button>
  );
}

export function WriterPanel() {
  const { has, open, setOpen, info, conversation, loading, begin, running, focus } = useWriter();
  const { pathname } = useLocation();
  if (!has || !open || !panelOn(pathname)) return null;
  // Closed by the person, the keyboard goes back to the button that opens it: the panel's own controls are gone.
  const close = () => {
    setOpen(false);
    document.getElementById(BUTTON)?.focus();
  };
  return (
    <aside
      id="writer-panel"
      aria-label="The Writer"
      // Over the page the panel is a drawer, and Escape closes it. Not beside the page, where it hides nothing; and
      // not an Escape something in it took first (a menu that closed, a turn the composer stopped: both prevent it).
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || docked(window.innerWidth)) return;
        e.preventDefault();
        close();
      }}
      className={cn(
        // over the page: the whole screen at a phone's width, a drawer from 640 pixels
        "fixed inset-0 z-40 flex flex-col bg-background sm:left-auto sm:w-[26rem] sm:border-l sm:shadow-xl",
        // beside the page, with a height of its own for the thread
        "xl:sticky xl:top-0 xl:z-auto xl:h-svh xl:w-[24rem] xl:shrink-0 xl:shadow-none 2xl:w-[28rem]",
      )}
    >
      <header className="flex items-center gap-1 border-b py-2 pr-2 pl-4">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">The Writer</h2>
        <Button type="button" variant="ghost" size="sm" disabled={running || loading || !conversation} onClick={begin}>
          <SquarePenIcon aria-hidden />
          New conversation
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Close the Writer's panel" onClick={close}>
          <XIcon aria-hidden />
        </Button>
      </header>
      {info && !info.ready ? (
        <p role="status" className="border-b px-4 py-2 text-xs text-destructive">
          The Writer is not ready{info.problem ? `: ${info.problem}` : "."}
        </p>
      ) : null}
      <div className="min-h-0 flex-1">{loading ? <p className="p-4 text-sm text-muted-foreground">Loading…</p> : <WriterThread autoFocus={focus} focusOnRunStart={false} />}</div>
      <footer className="border-t px-4 py-2 text-xs text-muted-foreground">
        <Link className="underline underline-offset-3 hover:text-foreground" to={conversation ? `/author/${conversation}` : "/author"}>
          {conversation ? "Open in the Writers' room" : "The Writers' room"}
        </Link>
        : this conversation at full width, and your others.
      </footer>
    </aside>
  );
}
