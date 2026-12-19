// The Writer as every page reaches it (#481): one conversation, held above the pages by
// components/writer-provider.tsx and shown in the panel (components/writer-panel.tsx) and in the Writers' room. A
// form lends it its tools while it is open (components/describe-box.tsx). The rules are lib/writer-panel.ts; this
// file is the context and its hook.
import { createContext, useContext } from "react";
import type { StudioInfo, StudioSettings } from "@/lib/api";
import type { ChatChoice } from "@/lib/chat-choice";
import type { FormTool } from "@/lib/form-tools";
import type { OwnJob } from "@/lib/writer-panel";

/** What the Studio service is told of the form a turn comes from. */
export interface FormShown {
  /** The kind of entry the form holds: a kind of lore entry, or `news` for a headline. */
  kind: string;
  /** The entry's id, when the form changes one that is saved. */
  entry?: string;
  /** The form's fields, as they are now. */
  fields: Record<string, string>;
}

/** An action the person took on a proposal. Use applies the values or starts the form's own save. */
export interface ProposalDecision {
  form: string;
  entry?: string;
  group: string;
  values: Record<string, string>;
  decision: "used" | "dismissed";
}

/** A request with a job and tools of its own, in place of the form's: a suggestion for one field. */
export interface OwnTurn extends OwnJob {
  field: string;
  tools: readonly FormTool[];
}

/** A form a person has open, as the Writer reaches it. Read at each request, so it is the form as it is then. */
export interface WriterForm {
  /** The model job a turn on this form runs as (Settings): a story's and an arc's have their own. */
  job: ChatChoice["job"];
  /** The form tools the Writer holds on this form. */
  tools: readonly FormTool[];
  /** The form as it is now. */
  form: () => FormShown;
  /** Runs a form tool on the form: answers what the Writer reads. Rejects with what the Writer reads when it is refused. */
  run: (tool: string, args: unknown, conversation?: string) => Promise<string>;
  /** A new ask begins: what the Writer does from here on is this ask's. */
  onAsk: () => void;
}

/** The open form as the panel says it: what it holds, and what a turn on it runs as. */
export interface FormAt {
  kind: string;
  entry?: string;
  job: ChatChoice["job"];
}

export interface Writing {
  /** This server has the Studio service: without it there is no Writer, no panel and no box on a form. */
  has: boolean;
  /** What the Studio service says of itself; undefined until it has answered, or when it does not. */
  info: StudioInfo | undefined;
  /** The panel is open. Kept in the browser. */
  open: boolean;
  /** Opens or closes the panel, as the person's own act. */
  setOpen: (open: boolean) => void;
  /** Opens the panel where it stands beside the page; where it would lie over the page, it stays as it is. */
  reveal: () => void;
  /** The panel was opened by the person just now: its composer takes the cursor. */
  focus: boolean;
  /** The conversation the thread holds; undefined before the first ask of a new one. */
  conversation: string | undefined;
  /** A conversation is being read. */
  loading: boolean;
  /** Reads a stored conversation into the thread. False when it no longer exists. */
  openConversation: (id: string) => Promise<boolean>;
  /** Begins a new conversation: the Studio service makes it with its first ask. */
  begin: () => void;
  /** A conversation was deleted: if the thread holds it, a new one begins. */
  gone: (id: string) => void;
  /** The model of the conversation and what the person is making, as the composer shows them. */
  choice: ChatChoice | undefined;
  setChoice: (choice: ChatChoice) => void;
  /** The Studio service's providers and each job's model; undefined when they could not be read: nothing can be chosen then. */
  settings: StudioSettings | undefined;
  /** The form on this page that the Writer can fill in. */
  form: FormAt | undefined;
  /** A form is open and lends its tools. Answers how to say what it holds has changed, and how to take it away. */
  attach: (form: () => WriterForm, at: FormAt) => { at: (at: FormAt) => void; detach: () => void };
  /** Asks in the conversation, as a person typing it would. `own`: with these tools and this job, for this ask only. */
  ask: (text: string, own?: OwnTurn) => void;
  /** Keep what the person did with a proposal for the conversation that made it. */
  recordProposalDecision: (conversation: string, decision: ProposalDecision) => void;
  /** Stops the Writer. */
  stop: () => void;
  /** The Writer is at work. */
  running: boolean;
  /** What went wrong with the newest ask, as a sentence; empty when nothing did. */
  problem: string;
  /** Counted up when the Writer has ended an answer: what lists conversations or replies reads again. */
  turns: number;
  /** Opens the form that writes a season. */
  season: () => void;
}

const NONE: Writing = {
  has: false,
  info: undefined,
  open: false,
  setOpen: () => undefined,
  reveal: () => undefined,
  focus: false,
  conversation: undefined,
  loading: false,
  openConversation: () => Promise.resolve(false),
  begin: () => undefined,
  gone: () => undefined,
  choice: undefined,
  setChoice: () => undefined,
  settings: undefined,
  form: undefined,
  attach: () => ({ at: () => undefined, detach: () => undefined }),
  ask: () => undefined,
  recordProposalDecision: () => undefined,
  stop: () => undefined,
  running: false,
  problem: "",
  turns: 0,
  season: () => undefined,
};

export const WriterContext = createContext<Writing>(NONE);

export const useWriter = (): Writing => useContext(WriterContext);
