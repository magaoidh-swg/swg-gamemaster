// One conversation with the Writer above the pages (#481): a single runtime in place of one in each form's box and
// one in the Writers' room. The panel shows its thread beside every page and the Writers' room shows it at full width.
// A form a person has open lends it the form's tools, which run here in the page on the form's own state; the
// Writer saves nothing and approves nothing. Which conversation it talks in is kept by the browser, never by a
// server: the Studio service stores conversations as it did. The rules are lib/writer-panel.ts.
import { AssistantRuntimeProvider, type ThreadMessageLike } from "@assistant-ui/react";
import { useDataStreamRuntime } from "@assistant-ui/react-data-stream";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { studio, type Conversation, type StudioInfo, type StudioSettings } from "@/lib/api";
import { starting, switchJob, type ChatChoice } from "@/lib/chat-choice";
import { NOTHING_CHOSEN } from "@/lib/composer-choice";
import { FORM_STEPS, problemWords } from "@/lib/form-tools";
import { inOrder } from "@/lib/in-order";
import { PAGES, pageOf, routeAt, toolsOf, type ListReport } from "@/lib/page-context";
import { PAGE_TOOLS, entryAddress, filterAnswer, filterList, filtered, formOfAddress, pageAddress, staleCall, type Offer } from "@/lib/page-tools";
import type { FormTool } from "@/lib/form-tools";
import { PageToldContext, type Telling } from "@/lib/page-told";
import { useHas } from "@/lib/server";
import { toThread, type StoredMessage } from "@/lib/stored-thread";
import { WriterContext, type FormAt, type OwnTurn, type ProposalDecision, type WriterForm, type Writing } from "@/lib/writer";
import { KEPT_KEY, askLine, docked, formChoice, keptAs, keptFrom, lastAsk, panelOn, turnOf, writerId, writerOwner, type Kept } from "@/lib/writer-panel";
import { SeasonForm } from "@/pages/season-form";

/** What this browser kept of the panel. A browser that keeps nothing (a private window) starts closed, every time. */
function kept(): Kept {
  try {
    return keptFrom(window.localStorage.getItem(KEPT_KEY));
  } catch {
    return { open: false };
  }
}

function keep(now: Kept): void {
  try {
    window.localStorage.setItem(KEPT_KEY, keptAs(now));
  } catch {
    // nothing is kept: the panel still works for as long as the page is open
  }
}

const PROPOSAL_DECISIONS_KEY = "gm:writer-proposal-decisions";
type KeptDecision = ProposalDecision & { id: string; conversation: string };

function readProposalDecisions(): KeptDecision[] {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(PROPOSAL_DECISIONS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

const GONE = "That conversation no longer exists. Ask again to begin a new one.";

/** How long a page the Writer opened is given to draw what it shows (its lists answered, its form open). */
const SETTLE_MS = 4000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function WriterProvider({ children }: { children: ReactNode }) {
  const has = useHas()("studio");
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const atStudio = !panelOn(pathname);
  const [owner] = useState(() => writerOwner(() => window.sessionStorage));
  const [first] = useState(kept);
  const [open, setOpenState] = useState(first.open);
  const [focus, setFocus] = useState(false);
  const [conversation, setConversation] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<StudioInfo>();
  const [settings, setSettings] = useState<StudioSettings>();
  const [choice, setChoiceState] = useState<ChatChoice>();
  const [form, setForm] = useState<FormAt>();
  const [problem, setProblem] = useState("");
  const [turns, setTurns] = useState(0);
  const [seasonOpen, setSeasonOpen] = useState(false);

  // What a request reads when it is sent: none of it starts the thread again when it changes.
  const talking = useRef<string | undefined>(undefined);
  const proposalDecisions = useRef<KeptDecision[] | undefined>(undefined);
  proposalDecisions.current ??= readProposalDecisions();
  const recordProposalDecision = useCallback((conversation: string, decision: ProposalDecision) => {
    const decisions = [...(proposalDecisions.current ?? []), { ...decision, conversation, id: writerId() }].slice(-60);
    proposalDecisions.current = decisions;
    try {
      window.sessionStorage.setItem(PROPOSAL_DECISIONS_KEY, JSON.stringify(decisions));
    } catch {
      // The open tab can still report the decisions.
    }
  }, []);
  const chosen = useRef<ChatChoice | undefined>(undefined);
  chosen.current = choice;
  const known = useRef<StudioSettings | undefined>(undefined);
  known.current = settings;
  const opened = useRef(open);
  opened.current = open;
  const attached = useRef<(() => WriterForm) | undefined>(undefined);
  // A page may lend one form, then another (Agents: a name's form while it is open, the agents' models otherwise).
  // Detaching the one on top restores the one under it (#586).
  const lent = useRef<Array<{ get: () => WriterForm; at: FormAt }>>([]);
  const asks = useRef(askLine<OwnTurn>());
  // what the open page shows now, as its parts report it (lib/page-told.ts), and where it is: read at each request
  const facts = useRef(new Map<string, ListReport>());
  const telling = useMemo<Telling>(
    () => ({
      tell: (id, report) => {
        if (report) facts.current.set(id, report);
        else facts.current.delete(id);
      },
    }),
    [],
  );
  const where = useRef(pathname);
  where.current = pathname;
  const query = useRef(search);
  query.current = search;
  // the Writer opened another page: the form that goes with the old one does not stop the turn
  const moving = useRef(false);
  const line = useRef(inOrder());
  // the turn being answered holds a form's tools: it cannot go on once that form has gone
  const onForm = useRef(false);
  // counted up with each conversation opened or begun: a read that ends after a newer one is dropped
  const reads = useRef(0);
  // a new ask was seen and the form has not been told yet: said when its first request is sent
  const began = useRef(false);
  // what the open conversation keeps as its choice, for when the Settings are read after it
  const keeps = useRef<unknown>(undefined);
  // what the person was making before a form of something else said what is being made: it comes back with the form gone
  const before = useRef<ChatChoice | undefined>(undefined);

  const talk = useCallback((id: string | undefined) => {
    talking.current = id;
    setConversation(id);
    keep({ open: opened.current, ...(id ? { conversation: id } : {}) });
  }, []);

  /**
   * Whether the page that is open takes a form: a form is told and lent only where its page declares its tools, and,
   * on an entry's page, only when it is that entry's form (a ticket's page still drawing the ticket before it lends
   * nothing: #481 review).
   */
  const heldHere = (held: WriterForm): boolean => {
    const may = toolsOf(routeAt(where.current)?.route ?? "");
    return held.tools.every((tool) => may.includes(tool.name)) && formOfAddress(where.current, held.form().entry);
  };
  /** The tools a request offers: a suggestion's own; else the open form's and the page's own moves, as the page allows them. */
  const offeredNow = (own: OwnTurn | undefined, held: WriterForm | undefined): readonly FormTool[] => {
    if (own) return own.tools;
    const may = toolsOf(routeAt(where.current)?.route ?? "");
    const form = held && heldHere(held) ? held.tools : [];
    return [...form, ...Object.values(PAGE_TOOLS).filter((tool) => may.includes(tool.name) && !form.some((f) => f.name === tool.name))];
  };

  // The page and the form each page tool call was offered on (#481 review): the route, the address, and the form's kind
  // and entry, as the request that offered it was sent. A call is run only where it was offered; one that finds the
  // person on another page, or the form on another entry, is refused in a sentence and does nothing.
  const offer = useRef<Offer | undefined>(undefined);
  /** Why a call offered on `offer` cannot run here and now, in one sentence; undefined when it can. */
  const stale = (formTool: boolean): string | undefined => staleCall(offer.current, where.current, attached.current?.().form(), formTool);

  /** Waits until the page at `path` has drawn what it shows: its form lent where it has one, its lists answered. */
  const settle = useCallback(async (path: string) => {
    const route = routeAt(path)?.route;
    const declared = route ? PAGES[route] : undefined;
    const started = Date.now();
    await pause(50);
    while (Date.now() - started < SETTLE_MS) {
      const here = where.current === path;
      const formed = !declared?.shows.includes("form") || !declared.tools?.length || Boolean(attached.current);
      const listed = !declared?.shows.includes("list") || facts.current.size > 0;
      if (here && formed && listed) break;
      await pause(50);
    }
    // one more beat: what the page reports is told by effects after it draws
    await pause(100);
  }, []);

  /** Runs one of the page's own tools (lib/page-tools.ts): a move or a filter. A refusal is thrown, in one sentence. */
  const runPageTool = useCallback(
    async (name: string, args: unknown): Promise<string> => {
      if (name === "set_filter") {
        const lists = [...facts.current.values()];
        const asked = filterList(args, lists);
        if (!asked.ok) throw new Error(asked.refused);
        void navigate({ pathname: where.current, search: filtered(query.current, asked.list.name, asked.text) }, { replace: true });
        const started = Date.now();
        let now = asked.list;
        while (Date.now() - started < SETTLE_MS) {
          await pause(100);
          const found = [...facts.current.values()].find((l) => l.name === asked.list.name);
          if (found && found.typed === asked.text && JSON.stringify(found) !== JSON.stringify(asked.list)) {
            now = found;
            break;
          }
          if (found) now = found;
        }
        return filterAnswer(now, asked.text, Boolean(PAGES[routeAt(where.current)?.route ?? ""]?.secrets));
      }
      const move = name === "open_page" ? pageAddress(args) : name === "open_entry" ? entryAddress(args) : { ok: false as const, refused: `${name} is not a tool of this page.` };
      if (!move.ok) throw new Error(move.refused);
      const path = move.to.split("?")[0] ?? move.to;
      moving.current = true;
      try {
        void navigate(move.to);
        await settle(path);
      } finally {
        moving.current = false;
      }
      // what the page shows now, and its form, go with the next request: the Studio service tells them, as untrusted data
      return `Opened ${move.to}.`;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navigate, settle],
  );

  /** The ask the request about to be sent belongs to, with the form as it is now. A new ask tells the form so. */
  const turn = useRef<() => { own: OwnTurn | undefined; held: WriterForm | undefined }>(() => ({ own: undefined, held: undefined }));
  const body = useCallback(async () => {
    const { own, held } = turn.current();
    if (began.current) {
      began.current = false;
      setProblem("");
      held?.onAsk();
    }
    onForm.current = Boolean(held);
    if (!talking.current) talk((await studio.create("New conversation")).id);
    const lent = held && heldHere(held) ? held : undefined;
    const form = lent?.form();
    const shown = form && own ? { ...form, suggestion: own.field } : form;
    offer.current = { path: where.current, ...(lent && shown ? { form: { kind: shown.kind, ...(shown.entry !== undefined ? { entry: shown.entry } : {}) } } : {}) };
    const page = pageOf(where.current, [...facts.current.values()], shown, offeredNow(own, held).map((tool) => tool.name));
    const decisions = (proposalDecisions.current ?? [])
      .filter((item) => item.conversation === talking.current)
      .slice(-30)
      .map(({ conversation: _conversation, ...decision }) => decision);
    return { owner, ...turnOf({ conversation: talking.current ?? "", choice: chosen.current, form: lent && shown ? { job: lent.job, shown } : undefined, own, ...(page ? { page } : {}) }), proposal_decisions: decisions };
  }, [owner, talk]);
  const runtime = useDataStreamRuntime({
    api: atStudio ? "/studio/write" : "/studio/chat",
    protocol: "data-stream",
    credentials: "same-origin",
    body,
    // each form tool call ends a request and begins another (the page ran the tool): 2 by default
    maxSteps: FORM_STEPS,
    onError: (e) => {
      const gone = /^Status 404:/.test(e instanceof Error ? e.message : String(e));
      // the conversation was deleted elsewhere: the next ask begins a new one
      if (gone) talk(undefined);
      setProblem(gone ? GONE : problemWords(e));
    },
  });
  turn.current = () => {
    const at = asks.current.at(lastAsk(runtime.thread.getState().messages));
    // only noted here: the tools are asked for where nothing may be changed, the request's body is not
    if (at.fresh) began.current = true;
    return { own: at.own, held: attached.current?.() };
  };
  useEffect(
    () =>
      runtime.registerModelContextProvider({
        // read at each request: the tools are the open form's, and follow its kind and the lists this server gave
        getModelContext: () => {
          const { own, held } = turn.current();
          return {
            tools: Object.fromEntries(
              offeredNow(own, held).map((tool) => [
                tool.name,
                {
                  type: "frontend" as const,
                  description: tool.description,
                  parameters: tool.parameters,
                  // a refusal is thrown: the Writer reads it as the tool's error, and sets the value again
                  // one after another, so that each answer reads the form back with what the calls before it set (#501)
                  execute: (args: unknown) =>
                    line.current(() => {
                      const page = !own && tool.name in PAGE_TOOLS && !attached.current?.().tools.some((t) => t.name === tool.name);
                      // bound to the page and the entry that offered it: a stale call does nothing
                      const why = own ? undefined : stale(!page);
                      if (why) throw new Error(why);
                      if (page) return runPageTool(tool.name, args);
                      const now = attached.current?.();
                      if (!now || !heldHere(now)) throw new Error("The form is no longer open: nothing was set.");
                      if (!now.tools.some((t) => t.name === tool.name)) throw new Error(`${tool.name} is not a tool of the form open now: nothing was set.`);
                      return now.run(tool.name, args, talking.current);
                    }),
                },
              ]),
            ),
          };
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runtime, runPageTool],
  );

  const running = useSyncExternalStore(
    useCallback((changed: () => void) => runtime.thread.subscribe(changed), [runtime]),
    () => runtime.thread.getState().isRunning,
  );
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !running) setTurns((n) => n + 1);
    was.current = running;
  }, [running]);

  /** The thread holds these messages from here on, and none of them is an ask still to be answered. */
  const hold = useCallback(
    (messages: readonly ThreadMessageLike[]) => {
      if (runtime.thread.getState().isRunning) runtime.thread.cancelRun();
      runtime.thread.reset(messages);
      asks.current.read(lastAsk(messages.map((m) => ({ id: m.id ?? "", role: m.role }))));
      began.current = false;
      setProblem("");
    },
    [runtime],
  );

  const openConversation = useCallback(
    async (id: string): Promise<boolean> => {
      if (talking.current === id) return true;
      const read = ++reads.current;
      setLoading(true);
      try {
        const answered = await fetch(`/studio/conversations/${id}`, { credentials: "same-origin" });
        if (!answered.ok) return false;
        const stored = (await answered.json()) as { conversation: Conversation; messages: StoredMessage[] };
        if (read !== reads.current) return true;
        hold(toThread(stored.messages));
        talk(id);
        // what was chosen in it; on a page with a form, the form still says what is being made
        keeps.current = stored.conversation.choice;
        const from = known.current ? starting(stored.conversation.choice, known.current.jobs, known.current.providers) : undefined;
        const next = known.current ? formChoice(from, undefined, attached.current?.().job, known.current.jobs, known.current.providers) : { choice: from, before: undefined };
        before.current = next.before;
        chosen.current = next.choice;
        setChoiceState(next.choice);
        return true;
      } catch {
        return false;
      } finally {
        if (read === reads.current) setLoading(false);
      }
    },
    [hold, talk],
  );

  const begin = useCallback(() => {
    reads.current++;
    keeps.current = undefined;
    setLoading(false);
    hold([]);
    talk(undefined);
  }, [hold, talk]);

  const gone = useCallback(
    (id: string) => {
      if (talking.current === id) begin();
    },
    [begin],
  );

  // The Studio service's own word of itself and what can be chosen: asked when the server has it, and again whenever the
  // panel or the Writers' room is opened, so that a model saved on the Settings page is there without a reload.
  const shown = has && (open || atStudio);
  useEffect(() => {
    if (!has) return;
    let current = true;
    studio.info().then(
      (answered) => current && setInfo(answered),
      () => current && setInfo(undefined),
    );
    studio.settings().then(
      (answered) => current && setSettings(answered),
      () => current && setSettings(undefined),
    );
    return () => {
      current = false;
    };
  }, [has, shown]);

  // The conversation this browser talked in last is read once; one that is gone is forgotten without a word.
  useEffect(() => {
    // the Writers' room opens the one its address names, and it asked first
    if (!has || !first.conversation || talking.current || reads.current) return;
    const id = first.conversation;
    void openConversation(id).then((found) => {
      if (!found && !talking.current) keep({ open: opened.current });
    });
  }, [has, first, openConversation]);

  // Until something is chosen, the composer starts from the chat job's model on the Settings page; on a page with a
  // form the form says what is being made, and the model follows (lib/writer-panel.ts).
  const formJob = form?.job;
  useEffect(() => {
    if (!settings) return;
    const now = chosen.current ?? starting(keeps.current, settings.jobs, settings.providers);
    const next = formChoice(now, before.current, formJob, settings.jobs, settings.providers);
    before.current = next.before;
    chosen.current = next.choice;
    setChoiceState(next.choice);
  }, [settings, formJob]);

  const setOpen = useCallback((next: boolean) => {
    opened.current = next;
    setOpenState(next);
    setFocus(next);
    keep({ open: next, ...(talking.current ? { conversation: talking.current } : {}) });
  }, []);
  const reveal = useCallback(() => {
    if (!opened.current && docked(window.innerWidth)) {
      opened.current = true;
      setOpenState(true);
      keep({ open: true, ...(talking.current ? { conversation: talking.current } : {}) });
    }
  }, []);

  const attach = useCallback(
    (get: () => WriterForm, at: FormAt) => {
      lent.current = [...lent.current.filter((held) => held.get !== get), { get, at }];
      attached.current = get;
      setForm(at);
      return {
        at: (now: FormAt) => {
          const held = lent.current.find((one) => one.get === get);
          if (held) held.at = now;
          if (attached.current === get) setForm(now);
        },
        detach: () => {
          lent.current = lent.current.filter((held) => held.get !== get);
          if (attached.current !== get) return;
          const under = lent.current.at(-1);
          attached.current = under?.get;
          setForm(under?.at);
          // a turn that holds this form's tools has nothing left to set, unless the Writer itself opened another page
          // or another form of the page is still lent
          if (!under && onForm.current && !moving.current && runtime.thread.getState().isRunning) runtime.thread.cancelRun();
          if (!under) onForm.current = false;
        },
      };
    },
    [runtime],
  );

  const ask = useCallback(
    (text: string, own?: OwnTurn) => {
      asks.current.will(own);
      runtime.thread.append({ role: "user", content: [{ type: "text", text }] });
    },
    [runtime],
  );
  const stop = useCallback(() => {
    if (runtime.thread.getState().isRunning) runtime.thread.cancelRun();
  }, [runtime]);

  // Write a season (#191): the arc job is chosen for it, and the message is sent as the person's own.
  const sendSeason = (text: string) => {
    if (!settings) return;
    const arc = switchJob(choice ?? NOTHING_CHOSEN, "arc", settings.jobs, settings.providers);
    chosen.current = arc;
    setChoiceState(arc);
    ask(text);
  };

  const writing = useMemo<Writing>(
    () => ({
      has,
      info,
      open,
      setOpen,
      reveal,
      focus,
      conversation,
      loading,
      openConversation,
      begin,
      gone,
      choice,
      setChoice: setChoiceState,
      settings,
      form,
      attach,
      ask,
      recordProposalDecision,
      stop,
      running,
      problem,
      turns,
      season: () => setSeasonOpen(true),
    }),
    [has, info, open, setOpen, reveal, focus, conversation, loading, openConversation, begin, gone, choice, settings, form, attach, ask, recordProposalDecision, stop, running, problem, turns],
  );
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <PageToldContext.Provider value={telling}>
        <WriterContext.Provider value={writing}>{children}</WriterContext.Provider>
      </PageToldContext.Provider>
      <SeasonForm open={seasonOpen} onOpenChange={setSeasonOpen} onSend={sendSeason} />
    </AssistantRuntimeProvider>
  );
}
