// The game's names a form picks instead of typing (issue #432): the kinds the catalog route answers, the words each
// field shows, which kind a field of a tool's schema takes, and what is said about a saved name. No React and no
// imports, so that it can be tested by itself; packages/web/catalog.test.ts holds the kinds equal to the service's.

/** One name of the game's as the route answers it: `id` is saved, `label` is read, `detail` is a short second line. */
export interface CatalogRow {
  id: string;
  label: string;
  detail?: string;
  /** What one pick is counted at against the budgets, in credits' worth, when the kind has a bound: a loot table's most per roll (#392). */
  worth?: number;
}

/**
 * Every kind of name the route answers, with the words its field shows: what it is called, an example to search
 * for, an example of the game's own name for the rare case that it is typed, and that example as the field shows
 * it. `fixed` is a short list the game defines, offered whole as a plain select.
 */
export const CATALOG_KINDS = {
  creature: { what: "creature", search: "tusken", example: "tusken_raider", shown: "Tusken raider" },
  item: { what: "item", search: "stimpack", example: "item_stimpack_a_02_01", shown: "Stimpack - A" },
  buff: { what: "buff", search: "burst", example: "burstRun", shown: "Burst run" },
  skill: { what: "skill", search: "medic", example: "class_medic_phase1_novice", shown: "Class medic phase1 novice" },
  relic: { what: "relic", search: "comm", example: "relic_comm_boba_fett", shown: "Comm boba fett" },
  xp: { what: "experience type", search: "combat", example: "quest_combat", shown: "Quest combat", fixed: true },
  template: { what: "object template", search: "crate", example: "object/tangible/container/drum/large_plain_crate_s01.iff", shown: "Large plain crate s01" },
  prop: { what: "object", search: "tent", example: "object/static/structure/general/camp_tent_s01.iff", shown: "Camp tent s01" },
  lair: { what: "lair type", search: "bantha", example: "bantha_herd", shown: "Bantha herd" },
  quest: { what: "quest", search: "naboo", example: "legacy_naboo_borvos_vault", shown: "Legacy naboo borvos vault" },
  mood: { what: "bearing", search: "sitting", example: "npc_sitting_chair", shown: "Sitting chair", fixed: true },
  loot: { what: "loot table", search: "krayt", example: "creature/krayt_dragon_high", shown: "Krayt dragon high" },
} as const satisfies Record<string, { what: string; search: string; example: string; shown: string; fixed?: true }>;
export type CatalogKind = keyof typeof CATALOG_KINDS;

export const isCatalogKind = (v: unknown): v is CatalogKind => typeof v === "string" && Object.hasOwn(CATALOG_KINDS, v);
export const isFixed = (kind: CatalogKind): boolean => "fixed" in CATALOG_KINDS[kind];

/** The text a search may send: what the route takes (LOOKUP_QUERY in packages/core/catalog.ts). */
export const CATALOG_QUERY = /^[A-Za-z0-9 _'./:-]{1,60}$/;
/** A name as the game writes one: what may be typed when the list cannot be read. */
export const CATALOG_ID = /^[A-Za-z0-9_./:-]{1,200}$/;

const MENTION = /\bcatalog kind=([a-z_]+)/g;
const kindsIn = (text: string): CatalogKind[] => [...new Set([...text.matchAll(MENTION)].map((m) => m[1]).filter(isCatalogKind))];

/**
 * Which catalog kind a field of a tool's schema takes, read from its description, where an agent reads it too:
 * "A creature name (catalog kind=creature)." takes creatures. A field whose kind depends on the group's `kind` or
 * `action` says so by value, the way a field says which actions it belongs to: "static_item: the item (catalog
 * kind=item). xp: the xp type (catalog kind=xp)." takes items when the group holds static_item. `chosen` is what
 * the group's choosers hold now. Undefined: the field is not one of the game's names, and stays a text box.
 */
export function catalogKindOf(description: string | undefined, chosen: readonly string[] = []): CatalogKind | undefined {
  if (!description) return undefined;
  const all = kindsIn(description);
  if (!all.length) return undefined;
  // the parts that open with values and a colon: "static_item: … xp, buff: …"
  const parts = [...description.matchAll(/(?:^|[.;]\s+)([a-z0-9_ ,/]+?):\s/g)].map((m) => ({ at: (m.index ?? 0) + m[0].length, from: m.index ?? 0, values: (m[1] ?? "").split(/,\s*|\s+and\s+|\s+or\s+|\//).map((w) => w.trim()).filter(Boolean) }));
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part || !part.values.some((v) => chosen.includes(v))) continue;
    const found = kindsIn(description.slice(part.at, parts[i + 1]?.from ?? description.length));
    return found.length === 1 ? found[0] : undefined;
  }
  // no part is for what is chosen: the field takes a kind only when its description names one and no other
  return all.length === 1 && (parts.length <= 1 || !chosen.length) ? all[0] : undefined;
}

/** What the game said about one name: it has it, it does not, or nobody could ask. */
export type CatalogState = "known" | "unknown" | "unchecked";

/** The words beside a saved name the game does not have, or that nobody could check. Undefined: nothing to say. */
export function savedWords(kind: CatalogKind, state: CatalogState | undefined, close: readonly string[] = []): string | undefined {
  const what = CATALOG_KINDS[kind].what;
  if (state === "unknown") return `The game has no ${what} of this name.${close.length ? ` Close: ${close.slice(0, 4).join(", ")}.` : ""}`;
  if (state === "unchecked") return "Not checked: the game is not answering. It is checked when the entry is saved.";
  return undefined;
}

/** The game's own name made readable while its label is not known yet: tusken_raider is "Tusken raider". The same as `readable` in packages/core/catalog.ts. */
export function readableId(id: string): string {
  const base = (id.split("/").pop() ?? id).replace(/\.(iff|tab|tpf)$/, "");
  const words = base.replace(/[_:.-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : id;
}

/** What a typed name must be when the list cannot be read. Undefined: it is a name the game could have. */
export function typedProblem(kind: CatalogKind, value: string): string | undefined {
  if (!value) return undefined;
  return CATALOG_ID.test(value) ? undefined : `The game's own name for the ${CATALOG_KINDS[kind].what}, with no spaces, such as ${CATALOG_KINDS[kind].example}.`;
}
