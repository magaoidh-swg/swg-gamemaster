// What a page tells the Writer (#481, step 2). Every route of the application that draws a page declares itself here,
// by the pattern of its address (`/characters/:name`), as App.tsx routes it: packages/web/page-context.test.ts reads
// the routes out of App.tsx and fails on one that has no line here.
//
// Two halves, kept apart because only one can be trusted:
// - What a page IS (its name, its group, what it is for, what one of its entries is called) comes from nav.ts and this
//   registry. `bun run gen` writes it for the Studio service (apps/studio/src/studio/pages.json), and a request names only
//   the route: the Studio service puts the page's description into the Writer's instructions from its own copy.
// - What a page SHOWS now (a list's counts, its chosen selects, its sort, what is typed in its filter, the entry its
//   address names, the form it holds) can come from a link someone else made. It is sent as data, bounded and with
//   nothing secret, and the Studio service gives it to the model beside the person's message as untrusted: never as
//   instructions (studio/page.py).
// Nothing secret is told: a part named like a secret is dropped, anything shaped like a key is hidden, a select's
// value is told only when it is one of that select's own choices, and on a page that can show a key or a password
// (`secrets`) a list tells its counts and nothing else.
// No React and no import but nav.ts, so it is tested as it is.
import { NAV, type NavItem } from "./nav";

/** What a page may tell of what it shows now. The entry its address names is told apart from these. */
export type ShownPart = "list" | "form";

/** What a route declares of itself. */
export interface PageDeclaration {
  /** The page of the menu it belongs to, when it is not one itself: an entry's page belongs to its list's. */
  of?: string;
  /** A page that is not in the menu: its name, its group and what it is for. */
  own?: { label: string; group: string; about: string };
  /** What it tells of what it shows: its lists (counts, chosen selects, sort, what is typed), the form it holds. */
  shows: readonly ShownPart[];
  /** What one entry is called, when the route's `:param` names one (`/stories/:id`) or it is a new one's page. */
  entry?: string;
  /** The route is the page of a new entry (`/lore/new`). */
  fresh?: true;
  /** The page tools its forms may offer the Writer. Every page also offers MOVES, and a page with a list FILTER. */
  tools?: readonly string[];
  /**
   * The forms of the page that are not a lore entry's or a headline's (#481, step 5), by the kind a form names: what
   * it is for, in words. The Studio service tells the Writer these words, never what a browser says a form is.
   */
  forms?: Readonly<Record<string, string>>;
  /** The page holds a lore entry's form (of any kind of lore) or a headline's: the Studio service takes no other form from it. */
  holds?: "lore" | "news";
  /** The page can show a key or a password: its lists tell their counts and nothing else. */
  secrets?: true;
}

/** The form tools of a lore entry's form (lib/form-tools.ts, lib/arc-tools.ts, lib/story-tools.ts, lib/suggest.ts). */
const LORE_TOOLS = ["set_fields", "add_phase", "change_phase", "remove_phase", "add_world_change", "change_world_change", "remove_world_change", "set_rewards", "set_arc_plan", "set_story", "suggest_field"] as const;

/** The page tools that take the person to another page (lib/page-tools.ts): offered on every page except the Writers' room. */
export const MOVES = ["open_page", "open_entry"] as const;
/** The page tool that sets a list's text filter (lib/page-tools.ts): offered on every page that tells a list. */
export const FILTER = "set_filter";
/** The page tool of a plain form (lib/page-form.ts): fills its fields, and shows a value that loosens the server as a proposal. */
export const FILL = "fill_form";

/** Every route of App.tsx that draws a page, by its pattern. A redirect is not a page. */
export const PAGES: Readonly<Record<string, PageDeclaration>> = {
  "/": { shows: ["list"] },
  "/setup": { own: { label: "Setup", group: "Setup", about: "The first-run setup: five steps from a new installation to an agent that answers a player in game, each with what is true on this server now." }, shows: [], secrets: true },
  "/approvals": { shows: ["list"] },
  "/tickets": { shows: ["list"] },
  "/tickets/:id": { of: "/tickets", shows: ["list", "form"], entry: "ticket", tools: [FILL], forms: { ticket: "The answer to this ticket: propose a note, or how it is closed (closed as, and a summary of what was wrong, checked and done). Use fills the draft. The person presses Add the note or Close the ticket to submit it" } },
  "/arcs": { shows: ["list"] },
  "/arcs/:id": { of: "/arcs", shows: ["list"], entry: "arc" },
  "/stories": { shows: ["list"] },
  "/stories/:id": { of: "/stories", shows: ["list"], entry: "story" },
  "/world": { shows: ["list"] },
  "/news": { shows: ["list", "form"], tools: ["set_fields"], holds: "news" },
  "/resources": { shows: ["list"] },
  "/characters": { shows: ["list"] },
  "/characters/:name": { of: "/characters", shows: ["list"], entry: "character" },
  "/author": { shows: [] },
  "/author/:conversation": { of: "/author", shows: [] },
  "/lore": { shows: ["list"] },
  "/lore/new": { of: "/lore", shows: ["form"], entry: "lore entry", fresh: true, tools: LORE_TOOLS, holds: "lore" },
  "/lore/:id": { of: "/lore", shows: ["list", "form"], entry: "lore entry", tools: LORE_TOOLS, holds: "lore" },
  "/roadmap": { shows: ["list"] },
  // one arc's dates, open beside the roadmap and not in a dialog, so the Writer's panel stays usable (#481 review)
  "/roadmap/:id": { of: "/roadmap", shows: ["list", "form"], entry: "arc", tools: [FILL], forms: { arc_dates: "The dates of one arc on the roadmap: not before, start by and end by. Give the dates that should change together in one call. Use fills those date fields together. The person presses Save the dates and uses the existing scheduling and approval controls" } },
  "/agents": { shows: ["list", "form"], tools: [FILL], forms: { name: "A name a player tells an agent by (/tell <name>): the name, who may use it, whether it is on, its greeting and its limits. You write the greeting into the form; every other value you give is shown to the person as a proposal beside the saved one (but a narrower \"who may use it\", or switching the name off), and nothing is saved by you: the person presses Save", agents: "The Agents page's form of each in-game agent's own model (<role>_provider, <role>_model, <role>_effort). A model or an effort changes what the server pays, so what you give for one agent is ONE proposal shown to the person beside the saved values, used whole or not at all, and checked again when they use it. The agent's provider, proposed or the one it has, must be a hosted provider whose key is set and that is reached at its standard endpoint, never a model on the person's own machine; a new provider comes with its model. Nothing is saved by you: the person presses Use, then the agent's Save. While a name's form is open this form is not lent: fill the name instead" } },
  "/agents/external": { shows: ["list"] },
  "/rules": { shows: ["list", "form"], tools: [FILL], forms: {
    rules: "The server's Rules: what the Game master may do because a player asked, by switch. A switch you would turn on loosens the server: it is shown to the person as a proposal, and nothing changes until they press Use, which asks for the password again where the page asks for it",
    agent_tools: "The open agent's tools under Custom. Propose switching one tool back on by its id in the tool field. The person presses Use and confirms with the password where the page asks for it",
  } },
  "/activity": { shows: ["list"] },
  "/tells": { shows: ["list", "form"], tools: [FILL], forms: { name: "A name a player tells an agent by (/tell <name>): the name, who may use it, whether it is on, its greeting and its limits. You write the greeting into the form; every other value you give is shown to the person as a proposal beside the saved one (but a narrower \"who may use it\", or switching the name off), and nothing is saved by you: the person presses Save" } },
  "/turns": { shows: ["list"] },
  "/changes": { shows: ["list"] },
  "/given": { shows: ["list"] },
  "/feedback": { shows: ["list"] },
  "/usage": { shows: ["list"] },
  "/events": { shows: ["list"] },
  "/audit": { shows: ["list"], secrets: true },
  "/settings": { shows: ["list", "form"], secrets: true, tools: [FILL], forms: { settings: "The Settings page's form. How the arcs on the roadmap are run on this server (on a server with arcs): whether arcs start and end by their schedules (saved as it is switched, so you only propose it), and how many arcs the schedule runs at once (proposed, unless fewer than are saved). And the model of each job (<job>_provider, <job>_model, <job>_effort): a model or an effort changes what the server pays, so what you give for one job is ONE proposal shown to the person beside the saved values, used whole or not at all, and checked again when they use it. The job's provider, proposed or the one it has, must be a hosted provider whose key is set and that is reached at its standard endpoint, never a model on the person's own machine; a new provider comes with its model. Nothing is saved by you: the person presses Use, then the job's Save" } },
  "/connect": { shows: ["list"], secrets: true },
  "/words": { shows: ["list"] },
  "/tools": { own: { label: "Tools", group: "Setup", about: "Everything an agent can do on this server, and who may use each tool. A tool can be run here: it is checked and recorded exactly as an agent's call." }, shows: ["list"] },
  "/tools/:name": { of: "/tools", shows: ["list"], entry: "tool" },
};

/** What a list reports of itself (components/data-table.tsx), for the page to tell. */
export interface ListReport {
  /** Which list: its name in the address, or "list". */
  name: string;
  view: { from: number; to: number; matched: number; total: number; page: number; pages: number };
  /** Each chosen select, in words: only a value that is one of that select's own choices. */
  filters: readonly { label: string; word: string }[];
  sort?: string;
  /** What is typed into its text filter. */
  typed: string;
}

/** What the Writer is told of the page a request comes from. The Studio service's `PageState` (apps/studio/src/studio/page.py). */
export interface PageShown {
  /** The route: the pattern of the page's address. What the page is, the Studio service knows from it. */
  route: string;
  /** The entry the address names, by itself: hidden when it is not the shape of one or is shaped like a key. */
  entry?: string;
  shows: { part: ShownPart; name: string; value: string }[];
  /** The page tools it offers on this request. */
  tools: string[];
}

// The bounds of what is told, in characters (code points): the page cuts, and the Studio service refuses more (page.py holds the
// same numbers).
export const ENTRY_MAX = 80;
export const FACTS_MAX = 20;
export const FACT_NAME_MAX = 40;
export const FACT_VALUE_MAX = 400;
export const TOOLS_MAX = 40;
export const TOOL_NAME = /^[a-z_]{2,40}$/;

/** A part named so holds a secret, and is never told. */
export const SECRET_NAME = /pass(word|phrase)?|secret|token|credential|cookie|api[\s_-]?key|\bkeys?\b/i;
/**
 * Shaped like a key: one of this application's own (`swgm_`, `swgr_`, `swgt_`), a provider's (`sk-`, `xai-`), or a run of
 * 20 characters and more with no space that mixes capitals, small letters and digits. Hidden wherever it is.
 */
export const KEY_SHAPED = /\b(?:swg[mrt]_|sk-|xai-)[A-Za-z0-9_\-+/=.]+|(?=[A-Za-z0-9_\-+/=.]*[A-Z])(?=[A-Za-z0-9_\-+/=.]*[a-z])(?=[A-Za-z0-9_\-+/=.]*\d)[A-Za-z0-9_\-+/=.]{20,}/g;
export const HIDDEN = "(hidden)";
/** An entry's id or name as an address holds one: letters and digits, then those, spaces and . _ ' : - */
export const ENTRY_SHAPE = new RegExp(`^[\\p{L}\\p{N}][\\p{L}\\p{N} _.':-]{0,${ENTRY_MAX - 1}}$`, "u");

/** A text with anything shaped like a key hidden. */
export const unkeyed = (text: string): string => text.replace(KEY_SHAPED, HIDDEN);

/** A text with no half of a character: a lone surrogate becomes U+FFFD, as a well-formed string has it. */
export const whole = (text: string): string => text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD");

/** A text cut to `most` characters, at a character's edge: an emoji is never split in two. */
export function cut(text: string, most: number): string {
  const points = Array.from(whole(text));
  return points.length > most ? `${points.slice(0, most - 1).join("")}…` : points.join("");
}

/** Every page and tab of the menu. */
export const menuPages = (): NavItem[] => NAV.flatMap((group) => group.items.flatMap((item) => [item, ...(item.tabs ?? [])]));

/** The route an address opens and what its `:param` holds, or undefined for an address that is no page. */
export function routeAt(pathname: string): { route: string; param?: string } | undefined {
  const parts = pathname.split("/").slice(1);
  let found: { route: string; param?: string; fixed: number } | undefined;
  for (const route of Object.keys(PAGES)) {
    const want = route.split("/").slice(1);
    if (route === "/" ? pathname !== "/" : want.length !== parts.length) continue;
    let param: string | undefined;
    let fixed = 0;
    const fits = want.every((w, i) => {
      const got = parts[i] ?? "";
      if (w.startsWith(":")) {
        param = got;
        return got !== "";
      }
      fixed += 1;
      return w === got;
    });
    if (fits && (!found || fixed > found.fixed)) found = { route, ...(param !== undefined ? { param } : {}), fixed };
  }
  return found ? { route: found.route, ...(found.param !== undefined ? { param: found.param } : {}) } : undefined;
}

/** The page tools a route may offer: its forms', MOVES everywhere except the Writers' room, and FILTER where it tells a list. */
export function toolsOf(route: string): string[] {
  const page = PAGES[route];
  if (!page) return [];
  const moves = route === "/author" || route.startsWith("/author/") ? [] : MOVES;
  const filter = page.shows.includes("list") ? [FILTER] : [];
  return [...new Set([...(page.tools ?? []), ...moves, ...filter])].sort();
}

/** What the service tells the Writer a route is: from the menu, or the route's own words. Generated for the Studio service. */
export interface PageInfo {
  name: string;
  group: string;
  about: string;
  entry?: string;
  fresh?: true;
  /** The page tools it may offer (toolsOf): the Studio service takes no other from a request that names this route. */
  tools: string[];
  /** Its plain forms, by kind: what each is for (PageDeclaration.forms). */
  forms?: Record<string, string>;
  /** It holds a lore entry's form or a headline's (PageDeclaration.holds). The Studio service takes no form of another kind from it. */
  holds?: "lore" | "news";
}

/** Every page by its route, as the Studio service knows it (`bun run gen` writes apps/studio/src/studio/pages.json). */
export function registry(): Record<string, PageInfo> {
  const menu = new Map<string, { item: NavItem; group: string }>();
  for (const group of NAV) for (const item of group.items.flatMap((i) => [i, ...(i.tabs ?? [])])) menu.set(item.to, { item, group: group.group });
  const words = (route: string): PageDeclaration["own"] => {
    const page = PAGES[route];
    const at = menu.get(route);
    if (page?.own) return page.own;
    if (at) return { label: at.item.label, group: at.group, about: at.item.about };
    return page?.of ? words(page.of) : undefined;
  };
  return Object.fromEntries(
    Object.entries(PAGES).map(([route, page]) => {
      const own = words(route);
      if (!own) throw new Error(`${route}: not in the menu, and declares no words of its own`);
      return [route, { name: own.label, group: own.group, about: own.about, ...(page.entry ? { entry: page.entry } : {}), ...(page.fresh ? { fresh: true as const } : {}), tools: toolsOf(route), ...(page.forms ? { forms: { ...page.forms } } : {}), ...(page.holds ? { holds: page.holds } : {}) }];
    }),
  );
}

/** The entry an address's `:param` names, decoded; undefined when it does not decode. */
export function entryParam(param: string): string | undefined {
  try {
    return decodeURIComponent(param);
  } catch {
    return undefined;
  }
}

/** The entry an address names, as it is told: decoded, and hidden unless it is the shape of an entry and no key. */
export function entryOf(param: string): string {
  let named = param;
  try {
    named = decodeURIComponent(param);
  } catch {
    return HIDDEN;
  }
  return ENTRY_SHAPE.test(named) ? cut(unkeyed(named), ENTRY_MAX) : HIDDEN;
}

/** A list as words. On a page that can show a secret: its counts and nothing else. */
export function listWords(list: ListReport, secrets: boolean): string {
  const { view } = list;
  const range = view.total === 0 ? "no rows at all" : view.matched === 0 ? `nothing matches (${view.total} in all)` : `rows ${view.from}–${view.to} of ${view.matched}${view.matched < view.total ? ` (${view.total} in all)` : ""}, page ${view.page} of ${view.pages}`;
  if (secrets) return range;
  const chosen = list.filters.length ? `; filtered by ${list.filters.map((f) => `${f.label} = ${f.word}`).join(", ")}` : "";
  const sorted = list.sort ? `; sorted by ${list.sort}` : "";
  const typed = list.typed.trim() ? `; typed in its filter: "${list.typed.trim()}"` : "";
  return `${range}${chosen}${sorted}${typed}`;
}

/** The form a page holds, in words. Its fields go with the request as `form`, as before. */
export function formWords(form: { kind: string; entry?: string }, plain?: string): string {
  const what = plain ? `${form.kind.replace(/_/g, " ")}${form.entry ? ` (${form.entry})` : ""}` : form.kind === "news" ? "a headline of the news" : form.entry ? `the lore entry ${form.entry}, of kind ${form.kind}` : `a new lore entry of kind ${form.kind}`;
  return `a form is open: ${what}`;
}

/** What a page tells of what it shows: declared parts only, nothing secret, each bounded. */
export function told(lists: readonly ListReport[], declared: PageDeclaration, form?: { kind: string; entry?: string }): PageShown["shows"] {
  const shows: PageShown["shows"] = [];
  if (form && declared.shows.includes("form")) shows.push({ part: "form", name: "form", value: cut(unkeyed(formWords(form, declared.forms?.[form.kind])), FACT_VALUE_MAX) });
  if (declared.shows.includes("list")) {
    for (const list of lists) {
      if (SECRET_NAME.test(list.name)) continue;
      shows.push({ part: "list", name: cut(list.name, FACT_NAME_MAX), value: cut(unkeyed(listWords(list, Boolean(declared.secrets))), FACT_VALUE_MAX) });
    }
  }
  return shows.slice(0, FACTS_MAX);
}

/**
 * What a request tells the Writer of the page it comes from: undefined for an address that is no page.
 * `lists`: what the page's lists report now. `offered`: the page tools offered now (the open form's, and the moves).
 */
export function pageOf(pathname: string, lists: readonly ListReport[], form?: { kind: string; entry?: string }, offered: readonly string[] = []): PageShown | undefined {
  const at = routeAt(pathname);
  const declared = at ? PAGES[at.route] : undefined;
  if (!at || !declared) return undefined;
  const entry = declared.entry && at.param !== undefined ? entryOf(at.param) : undefined;
  const may = toolsOf(at.route);
  const tools = [...new Set(offered)].filter((name) => TOOL_NAME.test(name) && may.includes(name)).slice(0, TOOLS_MAX);
  return { route: at.route, ...(entry !== undefined ? { entry } : {}), shows: told(lists, declared, form), tools };
}
