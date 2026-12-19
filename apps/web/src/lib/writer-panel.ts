// The Writer's panel (#481): one conversation with the Writer that a person carries from page to page, in a panel
// beside the page and at full width in the Writers' room. One runtime above the pages holds it
// (components/writer-provider.tsx); a form a person has open lends it its tools, and the box on the form types into
// it (components/describe-box.tsx). This file is its rules, without React: what a browser keeps of the panel, where
// it is shown, what a request carries, and which ask a suggestion's own tools belong to.
// Nothing here is stored by a server: which conversation a panel talks in is the browser's own.
// Tested in packages/web/writer-panel.test.ts.
import { switchJob, type ChatChoice, type JobLike, type ProviderLike } from "./chat-choice";
import type { PageShown } from "./page-context";

/** Where a browser keeps what it remembers of the panel. */
export const KEPT_KEY = "gm.writer-panel";

const OWNER_KEY = "gm.writer-owner";

/** IDs for tab activity, including when the web application is served over HTTP. */
export const writerId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** Keep the active turn's owner through a reload of this tab. */
export function writerOwner(storage: () => Pick<Storage, "getItem" | "setItem">): string {
  try {
    const session = storage();
    const saved = session.getItem(OWNER_KEY);
    if (saved && /^[0-9a-f]{32}$/.test(saved)) return saved;
  } catch {
    // Storage can be blocked. The mounted provider can still own its turns.
  }
  const owner = writerId();
  try {
    storage().setItem(OWNER_KEY, owner);
  } catch {
    // This tab keeps its owner until the next reload.
  }
  return owner;
}

/** What a browser remembers of the panel: whether it is open, and the conversation it talks in. */
export interface Kept {
  open: boolean;
  conversation?: string;
}

/** A conversation's id as the Studio service makes one. It is put into an address, so nothing else is taken from storage. */
const CONVERSATION_ID = /^[0-9a-f]{32}$/;

/** What was kept, read from the browser's storage. Anything that cannot be read is a closed panel with no conversation. */
export function keptFrom(stored: string | null | undefined): Kept {
  let read: unknown;
  try {
    read = JSON.parse(stored ?? "");
  } catch {
    return { open: false };
  }
  if (typeof read !== "object" || read === null || Array.isArray(read)) return { open: false };
  const { open, conversation } = read as { open?: unknown; conversation?: unknown };
  return { open: open === true, ...(typeof conversation === "string" && CONVERSATION_ID.test(conversation) ? { conversation } : {}) };
}

export const keptAs = (kept: Kept): string => JSON.stringify(kept);

/** The panel is on every page but the Writers' room, which holds the same conversation at full width. */
export const panelOn = (pathname: string): boolean => pathname !== "/author" && !pathname.startsWith("/author/");

/**
 * From this width the panel stands beside the page (Tailwind's `xl`, the classes of components/writer-panel.tsx);
 * below it the panel lies over the page, so nothing opens it but the person.
 */
export const DOCKED_FROM = 1280;
export const docked = (width: number): boolean => width >= DOCKED_FROM;

/** The form a person has open, as far as a request reads it: the model job its turns run as, and the form as it is now. */
export interface FormOfTurn<Shown> {
  job: ChatChoice["job"];
  shown: Shown;
}

/** A request with a job of its own in place of the conversation's: a suggestion for one field. */
export interface OwnJob {
  job: "suggest";
}

export interface TurnBody<Shown> {
  conversation: string;
  job: ChatChoice["job"] | OwnJob["job"];
  /** The model chosen in the composer. Without it the Studio service uses the job's model from Settings. */
  choice?: ChatChoice;
  form?: Shown;
  /** The page the request comes from: its route, and what it shows now as data (lib/page-context.ts). */
  page?: PageShown;
}

/**
 * What a request to the Studio service carries beside its messages. On a page with a form the turn runs as the form's job
 * and names the form; a suggestion runs as its own job on the model Settings has for it, whatever the conversation
 * chose; a choice with no model yet is not sent.
 */
export function turnOf<Shown>({ conversation, choice, form, own, page }: { conversation: string; choice: ChatChoice | undefined; form?: FormOfTurn<Shown>; own?: OwnJob; page?: PageShown }): TurnBody<Shown> {
  const shown = { ...(form ? { form: form.shown } : {}), ...(page ? { page } : {}) };
  if (own) return { conversation, job: own.job, ...shown };
  const job = form?.job ?? choice?.job ?? "chat";
  const model = choice?.model.trim();
  return { conversation, job, ...(choice && model ? { choice: { ...choice, job, model } } : {}), ...shown };
}

/**
 * The composer's choice on a page with a form: the form says what is being made. Where the person was making
 * something else, the model follows the form's job to its model from Settings, as choosing it in the composer does.
 */
export function atForm(choice: ChatChoice | undefined, job: ChatChoice["job"], jobs: JobLike[], providers: ProviderLike[]): ChatChoice | undefined {
  if (choice?.job === job) return choice;
  const followed = switchJob(choice ?? { job, provider: "", model: "", effort: "default", thinking: "default" }, job, jobs, providers);
  return followed.model || choice ? followed : undefined;
}

/**
 * The composer's choice as a form comes and goes. A form of something else says what is being made while it is
 * open, and `before` keeps what the person was making, through one form after another; when the form has gone that
 * comes back. With no form of another job nothing is kept, so a model chosen on a form of the same job stays.
 */
export function formChoice(
  now: ChatChoice | undefined,
  before: ChatChoice | undefined,
  job: ChatChoice["job"] | undefined,
  jobs: JobLike[],
  providers: ProviderLike[],
): { choice: ChatChoice | undefined; before: ChatChoice | undefined } {
  if (!job) return { choice: before ?? now, before: undefined };
  const person = before ?? now;
  const choice = atForm(person?.job === job ? person : now, job, jobs, providers);
  return { choice, before: person && person.job !== job ? person : undefined };
}

/** The newest thing the person asked in a conversation: the id of its last message of theirs. */
export function lastAsk(messages: readonly { id: string; role: string }[]): string | undefined {
  for (let at = messages.length - 1; at >= 0; at--) if (messages[at]?.role === "user") return messages[at]?.id;
  return undefined;
}

/**
 * Which ask a request belongs to. One ask is many requests (each form tool the page runs ends one and begins the
 * next), and an ask made with tools and a job of its own (a suggestion) keeps them for all of its requests and for
 * no other ask: the next thing typed in the panel is the conversation's own again.
 */
export function askLine<Own>(): {
  /** The ask about to be sent is made with these, or as the conversation itself. */
  will: (own: Own | undefined) => void;
  /** A request begins, and this is the conversation's newest ask: whether it is a new one, and what it was made with. */
  at: (ask: string | undefined) => { fresh: boolean; own: Own | undefined };
  /** A conversation was opened or begun: its newest ask was made before, and nothing waits to be sent. */
  read: (ask: string | undefined) => void;
} {
  let seen: string | undefined;
  let next: Own | undefined;
  let now: Own | undefined;
  return {
    will: (own) => {
      next = own;
    },
    at: (ask) => {
      const fresh = ask !== seen;
      if (fresh) {
        seen = ask;
        now = next;
        next = undefined;
      }
      return { fresh, own: now };
    },
    read: (ask) => {
      seen = ask;
      now = undefined;
      next = undefined;
    },
  };
}
