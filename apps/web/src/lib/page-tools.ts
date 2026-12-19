// The page tools that are not a form's (#481, step 4): the Writer takes a person where the answer is and shows it.
// `open_page` opens a page of the menu, `open_entry` one entry's page, `set_filter` types into a list's text filter.
// None of them changes anything: each is a step a person could take with a link, and the page that opens asks the
// service for what it shows with the person's own session, so it shows them nothing they could not open themselves.
// The tools of the page that opens come with the next request: the Studio service swaps them in for the rest of the turn
// (studio/forms.py), and tells the Writer what the page is from its own copy of the registry.
// No React: the provider (components/writer-provider.tsx) navigates and waits for the page. Tested in
// packages/web/page-tools.test.ts.
import type { FormTool } from "./form-tools";
import type { ContentKind } from "./kinds";
import { ENTRY_SHAPE, FILTER, PAGES, entryParam, listWords, routeAt, type ListReport } from "./page-context";

/** The kinds a new lore entry's page can be opened at (`/lore/new?kind=`). */
const NEW_KINDS: readonly ContentKind[] = ["setting", "theme", "event", "cast", "place", "story", "arc"];

/** The routes `open_page` opens: every page with no `:param`. */
export const OPENABLE = Object.keys(PAGES)
  .filter((route) => !route.includes(":"))
  .sort();
/** The routes `open_entry` opens: an entry's page by its `:param`. The Studio service's conversations are not entries. */
export const ENTRY_PAGES = Object.keys(PAGES)
  .filter((route) => route.includes("/:") && !route.startsWith("/author"))
  .sort();

/** What each route of OPENABLE and ENTRY_PAGES is, for the tool's description: its name and what one entry is called. */
const routeWords = (routes: readonly string[]) => routes.map((route) => `${route}${PAGES[route]?.entry ? ` (${PAGES[route]?.entry})` : ""}`).join(", ");

export const OPEN_PAGE: FormTool = {
  name: "open_page",
  description:
    "Opens a page of the web application for the person, as a link would: use it when what they want is done or shown on another page. It changes nothing. The answer says what the page shows; its tools (a form's) are yours from then on. On /lore/new give `kind` to open the form of a new entry of that kind.",
  parameters: {
    type: "object",
    properties: {
      page: { type: "string", enum: OPENABLE, description: "The page's address." },
      kind: { type: "string", enum: NEW_KINDS, description: "Only with /lore/new: the kind of the new entry." },
    },
    required: ["page"],
    additionalProperties: false,
  },
};

export const OPEN_ENTRY: FormTool = {
  name: "open_entry",
  description: `Opens one entry's page for the person, by its id or name as the service gave it to you (a story's id, a character's name): ${routeWords(ENTRY_PAGES)}. It changes nothing. Look the entry up first: never guess an id.`,
  parameters: {
    type: "object",
    properties: {
      page: { type: "string", enum: ENTRY_PAGES, description: "The kind of entry's page, as its address pattern." },
      entry: { type: "string", minLength: 1, maxLength: 80, description: "The entry's id or name." },
    },
    required: ["page", "entry"],
    additionalProperties: false,
  },
};

export const SET_FILTER: FormTool = {
  name: FILTER,
  description:
    "Types into the text filter of a list on the open page, as the person would, to show them the rows that match; an empty text clears it. It changes nothing. The answer says how many rows match.",
  parameters: {
    type: "object",
    properties: {
      text: { type: "string", maxLength: 120, description: "What to type. Empty: clear the filter." },
      list: { type: "string", maxLength: 40, description: "Which list, by its name in what the page shows; leave it out where the page has one." },
    },
    required: ["text"],
    additionalProperties: false,
  },
};

/** The tools of this file, by name. */
export const PAGE_TOOLS: Readonly<Record<string, FormTool>> = { [OPEN_PAGE.name]: OPEN_PAGE, [OPEN_ENTRY.name]: OPEN_ENTRY, [SET_FILTER.name]: SET_FILTER };

/** What a call asks the page to do, or why it is refused: a refusal is one sentence, and nothing happens. */
export type Move = { ok: true; to: string } | { ok: false; refused: string };

const text = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** The address `open_page` opens. Only a page of the registry, and a kind only where it is taken. */
export function pageAddress(args: unknown): Move {
  const a = (args ?? {}) as Record<string, unknown>;
  const page = text(a.page);
  if (!page || !OPENABLE.includes(page)) return { ok: false, refused: `There is no page ${JSON.stringify(page ?? "")} to open: choose one of ${OPENABLE.join(", ")}.` };
  const kind = text(a.kind);
  if (kind !== undefined && page !== "/lore/new") return { ok: false, refused: "A kind is given only with /lore/new." };
  if (kind !== undefined && !NEW_KINDS.includes(kind as ContentKind)) return { ok: false, refused: `${JSON.stringify(kind)} is not a kind of lore entry: ${NEW_KINDS.join(", ")}.` };
  return { ok: true, to: kind ? `${page}?kind=${kind}` : page };
}

/** The address `open_entry` opens: the entry's id, in the shape an entry has, put into its page's address. */
export function entryAddress(args: unknown): Move {
  const a = (args ?? {}) as Record<string, unknown>;
  const page = text(a.page);
  if (!page || !ENTRY_PAGES.includes(page)) return { ok: false, refused: `There is no entry page ${JSON.stringify(page ?? "")}: choose one of ${ENTRY_PAGES.join(", ")}.` };
  const entry = text(a.entry)?.trim() ?? "";
  if (!ENTRY_SHAPE.test(entry)) return { ok: false, refused: "That is not an entry's id or name: look the entry up and give its id as the service wrote it." };
  const to = page.replace(/:[a-z]+$/, encodeURIComponent(entry));
  // what was built must be that page again, and not another one ("new" is the Server lore form, not an entry)
  return routeAt(to)?.route === page ? { ok: true, to } : { ok: false, refused: `${JSON.stringify(entry)} is not an entry of ${page}.` };
}

/** The list a call of `set_filter` names, of those the page tells: by name, or the only one. */
export function filterList(args: unknown, lists: readonly ListReport[]): { ok: true; list: ListReport; text: string } | { ok: false; refused: string } {
  const a = (args ?? {}) as Record<string, unknown>;
  const typed = text(a.text);
  if (typed === undefined) return { ok: false, refused: "Give the text to type, or an empty text to clear the filter." };
  if (typed.length > 120) return { ok: false, refused: "That is longer than a filter takes (120 characters)." };
  const named = text(a.list);
  if (!lists.length) return { ok: false, refused: "This page shows no list to filter now." };
  const list = named ? lists.find((l) => l.name === named) : lists.length === 1 ? lists[0] : undefined;
  if (!list) return { ok: false, refused: named ? `This page has no list ${JSON.stringify(named)}: its lists are ${lists.map((l) => l.name).join(", ")}.` : `This page has ${lists.length} lists: name one of ${lists.map((l) => l.name).join(", ")}.` };
  return { ok: true, list, text: typed };
}

/** The address with a list's text filter set (its key is the list's prefix and `q`), back on its first page. */
export function filtered(search: string, list: string, typed: string): string {
  const params = new URLSearchParams(search);
  const prefix = list === "list" ? "" : `${list}.`;
  if (typed.trim()) params.set(`${prefix}q`, typed);
  else params.delete(`${prefix}q`);
  params.delete(`${prefix}page`);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** What the Writer is told when a list was filtered: what it shows now, or that it has no text filter. */
export function filterAnswer(list: ListReport | undefined, typed: string, secrets = false): string {
  if (!list) return "The list is gone from the page: nothing to read back.";
  const named = list.name === "list" ? "The list" : `The list ${list.name}`;
  if (list.typed !== typed && typed.trim()) return `${named} has no text filter on this page: nothing was typed. It shows ${listWords(list, secrets)}.`;
  return `${named} shows ${listWords(list, secrets)}.`;
}

/** Where a request offered its page tools (#481 review): the address, and the form open then (its kind and entry). */
export interface Offer {
  path: string;
  form?: { kind: string; entry?: string };
}

/**
 * Why a page tool call offered at `offer` cannot run now, in one sentence; undefined when it can. A call is run only on
 * the page that offered it, and a form's call only on the same entry's form: a note the Writer was asked to write on
 * ticket 12 is never set in ticket 13's form, whatever the person opened since.
 */
export function staleCall(offer: Offer | undefined, path: string, form: { kind: string; entry?: string } | undefined, formTool: boolean): string | undefined {
  if (!offer) return undefined;
  if (path !== offer.path) return `The page changed since this was asked (it was ${offer.path}, it is ${path} now): nothing was done. Ask again about the page open now.`;
  if (!formTool) return undefined;
  if (!offer.form || !form || form.kind !== offer.form.kind || form.entry !== offer.form.entry) return "The form open now is not the one this was asked about (another entry's, or none): nothing was set. Ask again about the form open now.";
  return undefined;
}

/**
 * Whether a form with this entry is the one the address names: on an entry's page (`/tickets/:id`), only that entry's
 * form is told and lent, so a page still drawing the entry before (while the next is fetched) lends nothing.
 */
export function formOfAddress(pathname: string, entry: string | undefined): boolean {
  const at = routeAt(pathname);
  if (!at || at.param === undefined || !PAGES[at.route]?.entry || entry === undefined) return true;
  return entry === entryParam(at.param);
}
