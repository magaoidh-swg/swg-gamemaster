// The Studio service: the conversation with the Writer at full width, and the list of the others. It is the one conversation a
// person carries from page to page (#481, components/writer-provider.tsx): the panel beside every other page shows
// the same thread, and the conversation opened here is the one the panel talks in after. What a person is making
// and the model, its effort and thinking are chosen in the composer, for each conversation (#483); Settings holds
// the keys and what a new one starts with.
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { WriterThread } from "@/components/writer-thread";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { studio, type Conversation } from "@/lib/api";
import { ago } from "@/lib/format";
import type { StoredMessage } from "@/lib/stored-thread";
import { cn } from "@/lib/utils";
import { useWriter } from "@/lib/writer";
import { FeedbackBox } from "@/components/feedback";

/** Feedback on the Writer's replies in this conversation, newest first: what was asked and answered is kept with it. */
function RepliesFeedback({ conversation, turns }: { conversation: string; turns: number }) {
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  useEffect(() => {
    let current = true;
    fetch(`/studio/conversations/${conversation}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("gone"))))
      .then((d: { messages: StoredMessage[] }) => current && setMessages(d.messages))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [conversation, turns]);
  const replies = messages
    .map((m, i) => ({ m, asked: [...messages.slice(0, i)].reverse().find((x) => x.role === "user")?.text ?? "" }))
    .filter((r) => r.m.role === "assistant")
    .reverse()
    .slice(0, 5);
  if (!replies.length) return null;
  return (
    <details className="border-t px-3 py-2 text-sm">
      <summary className="cursor-pointer text-muted-foreground">Say what you think of a reply ({replies.length === 1 ? "the last one" : `the last ${replies.length}`})</summary>
      <div className="mt-2 flex max-h-72 flex-col gap-3 overflow-auto">
        {replies.map(({ m, asked }) => (
          <div key={m.n} className="flex flex-col gap-1 rounded-md border p-2">
            <p className="line-clamp-2 text-muted-foreground">{m.text || "(no words)"}</p>
            <FeedbackBox kind="studio_turn" subject={`${conversation}:${m.n}`} asked={asked} answered={m.text} />
          </div>
        ))}
      </div>
    </details>
  );
}

export function StudioPage() {
  const { conversation } = useParams();
  const navigate = useNavigate();
  const writer = useWriter();
  const { info, turns, openConversation, gone } = writer;
  const [problem, setProblem] = useState<string>();
  const [list, setList] = useState<Conversation[]>([]);
  // the conversation of the address was read into the thread
  const [opened, setOpened] = useState<string>();

  // the list is read when the page opens and again when the Writer has ended an answer: a first ask names its conversation
  useEffect(() => {
    studio.conversations().then(setList, (e: unknown) => setProblem(e instanceof Error ? e.message : String(e)));
  }, [turns, conversation]);

  // The conversation the address names is the one the thread holds, here and in the panel after.
  useEffect(() => {
    if (!conversation) return;
    let current = true;
    void openConversation(conversation).then((found) => {
      if (!current) return;
      if (found) return setOpened(conversation);
      toast.error("That conversation no longer exists.");
      navigate("/author", { replace: true });
    });
    return () => {
      current = false;
    };
  }, [conversation, openConversation, navigate]);
  // Opened with no conversation named: the one the person is in, where there is one. And one that went while it was
  // open here (deleted from another window, found out by asking in it) leaves its address.
  const carried = writer.conversation;
  const reading = writer.loading;
  useEffect(() => {
    if (!conversation && carried) navigate(`/author/${carried}`, { replace: true });
    if (conversation && opened === conversation && !carried && !reading) navigate("/author", { replace: true });
  }, [conversation, carried, opened, reading, navigate]);

  async function start() {
    try {
      const made = await studio.create("New conversation");
      navigate(`/author/${made.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  async function remove(id: string) {
    await studio.remove(id).catch(() => undefined);
    gone(id);
    setList((now) => now.filter((c) => c.id !== id));
    if (id === conversation) navigate("/author");
  }

  const ready = conversation !== undefined && writer.conversation === conversation && !writer.loading;
  return (
    <div className="grid min-h-0 flex-1 md:grid-cols-[18rem_1fr]">
      <aside className="flex min-h-0 flex-col gap-3 border-b p-3 md:border-r md:border-b-0">
        <Button onClick={start}>New conversation</Button>
        <div className="text-xs text-muted-foreground">
          {info ? (
            <>
              <Badge variant={info.ready ? "secondary" : "destructive"}>{info.ready ? "the Writer is ready" : "the Writer is not ready"}</Badge>
              {info.problem ? <div className="mt-1 text-destructive">{info.problem}</div> : null}
            </>
          ) : problem ? (
            <span className="text-destructive">The Studio service is not answering: {problem}</span>
          ) : (
            "Connecting to the Studio service…"
          )}
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <ul className="flex flex-col gap-1">
            {list.map((c) => (
              <li key={c.id} className={cn("group flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted", c.id === conversation && "bg-muted")}>
                <Link className="min-w-0 flex-1" to={`/author/${c.id}`}>
                  <div className="truncate">{c.title}</div>
                  <div className="text-xs text-muted-foreground">{ago(c.updated)}</div>
                </Link>
                <button className="text-xs text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive" onClick={() => remove(c.id)} aria-label={`Delete ${c.title}`}>
                  delete
                </button>
              </li>
            ))}
          </ul>
        </ScrollArea>
        <p className="text-xs text-muted-foreground">
          The Writer reads the game and the lore and writes drafts. It cannot change the game or approve anything: drafts wait for you on the{" "}
          <Link className="underline" to="/lore?state=draft">
            Server lore page
          </Link>
          .
        </p>
      </aside>
      {/* An open conversation has a height of its own at every width: the thread keeps the newest turn at its top by
          reserving a screen of room under it, and in a section that grows with its content that room grew without end. */}
      <section className={cn("flex min-w-0 flex-col md:h-svh", conversation ? "h-svh" : "min-h-[70svh]")}>
        {conversation ? (
          ready ? (
            <>
              <div className="min-h-0 flex-1">
                <WriterThread />
              </div>
              <RepliesFeedback conversation={conversation} turns={turns} />
            </>
          ) : (
            <p className="p-6 text-sm text-muted-foreground">Loading…</p>
          )
        ) : (
          <div className="m-auto flex max-w-md flex-col items-center gap-3 p-6 text-center">
            <h1 className="text-xl font-semibold tracking-tight">Writers&apos; room: write with the Writer</h1>
            <p className="text-sm text-muted-foreground">
              Tell the Writer a story from start to end and it writes a complete, playable one: real places, real creatures, every line of every scene. Or ask it for a theme, a server event, an arc, a recurring character or a place. It checks the game for what exists, saves what it writes as a draft on the Server lore page, and you approve it there.
            </p>
            <Button onClick={start}>Start a conversation</Button>
          </div>
        )}
      </section>
    </div>
  );
}
