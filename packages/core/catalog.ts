/**
 * The game's names as rows a form can pick from (issue #432): the kinds, what a row is, how a name
 * is made readable where the game has no player-facing one the service can read, and how what was
 * found is put in order. No I/O: the driver reads the game's tables (drivers/swg-source/lookup.ts)
 * and the data API serves the rows (GET /api/catalog).
 *
 *   a form's field → GET /api/catalog?kind=creature&q=tusk → rows { id, label, detail }
 *     → the person picks one → the id is saved, the label is what they read
 *   a saved id, or one an agent wants to set → GET /api/catalog?kind=creature&id=tusken_raider
 *     → known (with its row), unknown (with close names), or unchecked (nobody could ask)
 *
 * The check by id is the lookup the tools use before they send anything (names.ts), so the list a
 * person searches and the list a save is checked against are one.
 */
import { MOODS, XP_TYPES } from "./game-lists.generated.js";
import type { NameKind } from "./names.js";

/** One name of the game's: `id` is what is saved, `label` what a person reads, `detail` a short second line. */
export interface CatalogRow {
  id: string;
  label: string;
  detail?: string;
  /** What one pick is counted at against the budgets, in credits' worth, when the kind has a bound: a loot table's most per roll (#392). */
  worth?: number;
}

/**
 * Every kind the catalog route answers. `what` and `many` are the words a person reads; `checks` is
 * the kind the name check knows it by (none: the list is the game's fixed one, shipped here);
 * `fixed` marks a list short enough to be a plain select, asked for whole.
 */
export const LOOKUP_KINDS = {
  creature: { what: "creature", many: "creatures", checks: "creature" },
  item: { what: "item", many: "items", checks: "item" },
  buff: { what: "buff", many: "buffs", checks: "buff" },
  skill: { what: "skill", many: "skills", checks: "skill" },
  relic: { what: "relic", many: "relics", checks: "relic" },
  xp: { what: "experience type", many: "experience types", checks: "xp", fixed: true },
  template: { what: "object template", many: "object templates", checks: "template" },
  prop: { what: "object that can be placed", many: "objects that can be placed", checks: "template" },
  lair: { what: "lair type", many: "lair types", checks: "lair" },
  quest: { what: "quest", many: "quests", checks: "quest" },
  mood: { what: "bearing", many: "bearings", fixed: true },
  loot: { what: "loot table", many: "loot tables", checks: "loot" },
} as const satisfies Record<string, { what: string; many: string; checks?: NameKind; fixed?: true }>;
export type LookupKind = keyof typeof LOOKUP_KINDS;

export const isLookupKind = (v: unknown): v is LookupKind => typeof v === "string" && Object.hasOwn(LOOKUP_KINDS, v);

/** What the route takes: a kind's name, the text to look for, one name to ask about. Nothing else reaches a lookup. */
export const LOOKUP_KIND = /^[a-z_]{2,20}$/;
export const LOOKUP_QUERY = /^[A-Za-z0-9 _'./:-]{1,60}$/;
export const LOOKUP_ID = /^[A-Za-z0-9_./:-]{1,200}$/;
export const LOOKUP_LIMIT = 20;
export const LOOKUP_LIMIT_MAX = 200;
/** The most matches one search reads from the game before it puts them in order. */
export const LOOKUP_READ_MAX = 400;

/** String constants of the game's xp script that are not experience types, and the type no character can earn (scripts/game-lists.mjs holds the same). */
export const NOT_XP_TYPES = ["xp", "weaponType", "delta", "data", "unobtainable"] as const;

/** An object that may be placed in the world: the shape packages/core/world.ts takes (WORLD_TEMPLATE). */
export const PROP_FOLDERS = ["object/static", "object/tangible"] as const;

/** The game's name made readable, for a kind with no player-facing name the service can read: tusken_raider is "Tusken raider". */
export function readable(id: string): string {
  const base = (id.split("/").pop() ?? id).replace(/\.(iff|tab|tpf)$/, "");
  const words = base.replace(/[_:.-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id;
}

const cell = (cells: readonly string[], i: number): string => (cells[i] ?? "").trim();
const parts = (...p: Array<string | undefined | false>): string | undefined => p.filter(Boolean).join(" · ") || undefined;
const row = (id: string, label: string, detail?: string): CatalogRow => ({ id, label: label || readable(id), ...(detail ? { detail } : {}) });

/**
 * A row of a table of the game's as a catalog row, by kind. The columns are the game's own
 * (the first is 0): creatures.tab, master_item.tab, buff.tab, skills.tab, collection.tab.
 */
export const TABLE_ROWS: Partial<Record<LookupKind, { columns: readonly number[]; row: (cells: readonly string[]) => CatalogRow | undefined }>> = {
  // creatureName, BaseLevel, where (index 9), socialGroup (index 10)
  creature: {
    columns: [0],
    row: (c) => (cell(c, 0) ? row(cell(c, 0), "", parts(Number(cell(c, 1)) > 0 && `level ${cell(c, 1)}`, cell(c, 9), cell(c, 10) !== cell(c, 0) && cell(c, 10))) : undefined),
  },
  // name, template_name, type, …, required_level (4), …, string_name (13): the item's own name as players read it
  item: {
    columns: [0, 13],
    row: (c) => (cell(c, 0) ? row(cell(c, 0), cell(c, 13), parts(cell(c, 2), Number(cell(c, 4)) > 0 && `from level ${cell(c, 4)}`, cell(c, 13) && cell(c, 0))) : undefined),
  },
  // NAME, GROUP1, …, DURATION (6) in seconds, EFFECT1_PARAM (7)
  buff: {
    columns: [0],
    row: (c) => (cell(c, 0) ? row(cell(c, 0), "", parts(cell(c, 7).replace(/_/g, " "), duration(Number(cell(c, 6))))) : undefined),
  },
  skill: { columns: [0], row: (c) => (cell(c, 0) ? row(cell(c, 0), "") : undefined) },
  // bookName, pageName, collectionName, slotName (3): a relic is a slot whose name starts relic_
  relic: {
    columns: [3],
    row: (c) => (cell(c, 3).startsWith("relic_") ? row(cell(c, 3), readable(cell(c, 3).replace(/^relic_/, "")), cell(c, 2) ? readable(cell(c, 2)) : undefined) : undefined),
  },
};

function duration(seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  if (seconds < 120) return `${seconds} s`;
  return seconds < 7200 ? `${Math.round(seconds / 60)} min` : `${Math.round(seconds / 3600)} h`;
}

/** A file of the game's as a row: an object template (the path a tool takes, ending in .iff), a lair type, a quest. */
export function fileRow(kind: LookupKind, relative: string): CatalogRow | undefined {
  const path = relative.replace(/^\.?\//, "");
  if (kind === "template" || kind === "prop") {
    if (!path.endsWith(".tpf")) return undefined;
    const id = `${path.slice(0, -4)}.iff`;
    return row(id, "", id.slice(0, id.lastIndexOf("/")));
  }
  if (!path.endsWith(".tab")) return undefined;
  const id = path.slice(0, -4);
  return row(id, "", id.includes("/") ? id.slice(0, id.lastIndexOf("/")) : undefined);
}

/** What a mood is, for its second line: how the game's own tables use it. */
const MOOD_GROUPS: Record<(typeof MOODS)[number]["from"], string> = { stance: "a pose", actor: "a mood" };

/** The game's fixed lists, shipped with the service (game-lists.generated.ts): what a kind answers when the game cannot be read, and all a mood has. */
export function fixedRows(kind: LookupKind): CatalogRow[] | undefined {
  if (kind === "xp") return XP_TYPES.map((id) => row(id, ""));
  if (kind === "mood") return MOODS.map((m) => row(m.id, readable(m.id.replace(/^npc_/, "")), MOOD_GROUPS[m.from]));
  return undefined;
}

/** Text as it is compared: lower case, and a space is the game's underscore ("tusken raider" finds tusken_raider). */
export const squash = (text: string): string => text.trim().toLowerCase().replace(/[\s_]+/g, "_");

/** How well a row answers the text: lower is better. Undefined: it does not. */
function score(r: CatalogRow, q: string): number | undefined {
  if (!q) return 3;
  const id = squash(r.id);
  const base = id.split("/").pop() ?? id;
  const label = squash(r.label);
  if (id === q || base === q || base === `${q}.iff` || label === q) return 0;
  if (base.startsWith(q) || label.startsWith(q)) return 1;
  if (base.includes(`_${q}`) || label.includes(`_${q}`)) return 2;
  if (id.includes(q) || label.includes(q)) return 3;
  return squash(r.detail ?? "").includes(q) ? 4 : undefined;
}

/**
 * The rows that answer the text, the best first (the name itself, then names that start with it,
 * then names that hold it), each once, and whether there were more than `limit`.
 */
export function ranked(rows: readonly CatalogRow[], text: string, limit: number): { rows: CatalogRow[]; more: boolean } {
  const q = squash(text);
  const seen = new Set<string>();
  const scored: Array<{ r: CatalogRow; s: number; n: number }> = [];
  rows.forEach((r, n) => {
    if (seen.has(r.id)) return;
    const s = score(r, q);
    if (s === undefined) return;
    seen.add(r.id);
    scored.push({ r, s, n });
  });
  scored.sort((a, b) => a.s - b.s || (q ? a.r.id.length - b.r.id.length : 0) || a.n - b.n);
  return { rows: scored.slice(0, limit).map((x) => x.r), more: scored.length > limit };
}

/** The sentence for a kind whose list cannot be read now: the form then takes a typed name, marked as not checked. */
export const notAnswering = (kind: LookupKind, why?: string): string =>
  `The game is not answering, so its ${LOOKUP_KINDS[kind].many} cannot be listed now${why ? ` (${why})` : ""}. A name typed here is saved as it is and checked when the game is back.`;

/** What one name is, asked by id: the game has it (with its row), does not (with close names), or nobody could ask. */
export type CatalogVerdict =
  | { state: "known"; row: CatalogRow }
  | { state: "unknown"; close: string[] }
  | { state: "unchecked"; why: string };

/** What a search answers. `problem` is set when the game could not be read: `rows` is then empty, or the shipped list of a fixed kind. */
export interface CatalogFound {
  rows: CatalogRow[];
  more: boolean;
  problem?: string;
  /** The rows are the list shipped with the service, because the game's own could not be read. */
  shipped?: boolean;
}

/** A search as the lines an agent reads from the catalog tool: each name, then what is known of it. */
export function rowLines(kind: LookupKind, text: string, found: CatalogFound, use: string): string {
  if (found.problem) return `[${kind}] ${found.problem}`;
  if (!found.rows.length) return `(no ${LOOKUP_KINDS[kind].what} matches ${JSON.stringify(text)})`;
  return [
    `[${kind}] ${found.rows.length}${found.more ? " shown, more match (narrow the query or raise max)" : " match(es)"}; ${use}${found.shipped ? " (the game could not be read: this is the list shipped with the service)" : ""}`,
    ...found.rows.map((r) => `  ${r.id}${r.detail ? `  | ${r.detail}` : ""}`),
  ].join("\n");
}
