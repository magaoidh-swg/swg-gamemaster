/** The initial stock loot tables reviewed for direct grants. The bridge must also allow these
 * table/column pairs and verify the compiled outcomes against those checked by the service. */
import { creditValue } from "../../packages/core/budget.js";
import { ranked, readable, type CatalogFound, type CatalogRow, type CatalogVerdict } from "../../packages/core/catalog.js";
import type { LootOutcome } from "../../packages/core/gifts.js";
import { STATIC_ITEM_KEY } from "../../packages/core/fit.js";
import type { masterItemLoot } from "./fit.js";
import { encodeQuery, OBJECT_ID, QUERY_MAX_BYTES } from "./bridge.js";

export const LOOT_TABLES = [
  "creature/krayt_dragon_high",
  "creature/krayt_dragon_low",
  "creature/peko_peko_albatross_high",
  "creature/ris_armor_components:gurk_king",
  "creature/ris_armor_components:woolamander",
] as const;
export const LOOT_ROOT = "dsrc/sku.0/sys.server/compiled/game/datatables/loot";
export const LOOT_NAME = /^[a-z0-9_]+\/[a-z0-9_]+(?::[a-z0-9_]+)?$/;
const ITEM_TABLE = /^(?:cash_loot|consumables|crafting_loot|weapons)\/[a-z0-9_]+(?::[a-z0-9_]+)?$/;
const ITEM_TEMPLATE = /^object\/tangible\/component\/(?:[a-z0-9_]+\/)*[a-z0-9_]+\.iff$/;
const UNSAFE_ITEM = /(?:^|[\/_])(?:quest|collection|collectible|col|token|static_quest|treasure_map)(?:[\/_]|$)|^st_cn_|^dynamic_/;
const EMPTY = "resource";
export const LOOT_COUNT_MAX = 50;
const DETAIL_MAX = 3000;
const OID_CHARS = 19;
const MAX_UNITS = 99_999;
const UNITS_CHARS = 1 + String(MAX_UNITS).length; // colon and up to five digits
const LOOT_CAPS: Readonly<Record<string, number>> = {
  "creature/peko_peko_albatross_high": 34,
  "creature/ris_armor_components:gurk_king": 38,
  "creature/ris_armor_components:woolamander": 30,
};

export function lootCountMax(name: string, level: number, outcomes: readonly string[]): number {
  const header = "rolled loot " + name + " L" + level + " x";
  const longest = Math.max(...outcomes.map((outcome) => outcome.length));
  const fits = Math.floor((DETAIL_MAX - header.length - " of 50:".length - 2) / (OID_CHARS + 2 + longest + UNITS_CHARS));
  return Math.min(LOOT_CAPS[name] ?? LOOT_COUNT_MAX, fits);
}

function column(text: string, key: string): string[] | undefined {
  const [head, type, ...rows] = text.replace(/\r/g, "").split("\n");
  const headers = head?.split("\t") ?? [];
  const i = headers.indexOf(key);
  if (i < 0 || i !== headers.lastIndexOf(key) || type?.split("\t")[i] !== "s") return undefined;
  return rows.map((line) => line.split("\t")[i] ?? "").filter(Boolean);
}

export function lootItem(name: string): { kind: "static_item" | "template"; name: string } | undefined {
  if (UNSAFE_ITEM.test(name)) return undefined;
  if (STATIC_ITEM_KEY.test(name) && !name.startsWith("resource")) return { kind: "static_item", name };
  if (ITEM_TEMPLATE.test(name)) return { kind: "template", name };
  return undefined;
}

interface LootDeps {
  read: (relative: string, signal?: AbortSignal) => Promise<string | undefined>;
  staticItemLoot: (name: string, signal?: AbortSignal) => Promise<ReturnType<typeof masterItemLoot>>;
  refusal: (name: string, signal?: AbortSignal) => Promise<string | undefined>;
}

interface LootBound {
  outcomes: Record<string, LootOutcome>;
  worth: number;
}

type LootCheck = { bound: LootBound } | { why: string };

/** The game groups component rows by template. Only amount changes the number of units. */
function componentUnits(table: string, name: string): number | undefined {
  const [header, , ...rows] = table.replace(/\r/g, "").split("\n");
  if (header !== "template\tstringArg\tmin\tmax") return undefined;
  const start = rows.findIndex((row) => row.split("\t", 1)[0] === name);
  if (start < 0) return undefined;
  let units = 1;
  for (const row of rows.slice(start)) {
    const [template, key, min, max] = row.split("\t");
    if (template && template !== name) break;
    if (key?.trim() !== "amount") continue;
    if (!min?.trim() || !max?.trim() || !Number.isFinite(Number(min)) || !Number.isFinite(Number(max))) return undefined;
    const low = Math.trunc(Math.fround(Number(min)));
    const high = Math.trunc(Math.fround(Number(max)));
    units = low <= high ? Math.max(1, high) : 1;
  }
  return units <= MAX_UNITS ? units : undefined;
}

export function createLoot(d: LootDeps) {
  async function check(name: string, signal?: AbortSignal): Promise<LootCheck> {
    if (!(LOOT_TABLES as readonly string[]).includes(name)) return { why: "that table or column is outside the reviewed loot catalog" };
    const [table, field = "strItems"] = name.split(":");
    const types = await d.read(`${LOOT_ROOT}/loot_types/${table}.tab`, signal);
    if (types === undefined) return { why: "the game's loot table could not be read" };
    if (types.split(/\r?\n/, 1)[0]?.split("\t").includes("strRequiredItems")) {
      const required = column(types, "strRequiredItems");
      if (!required || required.length) return { why: "the table may give required items in addition to the roll" };
    }
    const refs = column(types, field);
    if (!refs?.length) return { why: `the game has no readable loot rows in column ${field}` };

    const files = new Map<string, Promise<string | undefined>>();
    async function outcomesOf(ref: string, parents: readonly string[] = []): Promise<string[]> {
      if (!ITEM_TABLE.test(ref) || parents.includes(ref) || parents.length >= 8) throw new Error(`unreviewed or recursive loot item table ${ref}`);
      const [path, field = "strItemType"] = ref.split(":");
      let file = files.get(path!);
      if (!file) {
        file = d.read(`${LOOT_ROOT}/loot_items/${path}.tab`, signal);
        files.set(path!, file);
      }
      const text = await file;
      const rows = text === undefined ? undefined : column(text, field);
      if (!rows?.length) throw new Error(`no readable loot item rows in ${ref}`);
      const results = new Set<string>();
      for (const row of new Set(rows)) {
        if (!row.startsWith("loot_items/")) results.add(row);
        else {
          const nested = row.slice("loot_items/".length);
          if (!nested.includes(":")) throw new Error(`nested loot item table ${nested} needs a column`);
          for (const result of await outcomesOf(nested, [...parents, ref])) results.add(result);
        }
      }
      return [...results];
    }

    const all = new Set<string>();
    try {
      for (const ref of new Set(refs)) for (const result of await outcomesOf(ref)) all.add(result);
    } catch (e) {
      return { why: e instanceof Error ? e.message : String(e) };
    }
    const names = [...all].sort();
    const outcomes: Record<string, LootOutcome> = {};
    let components: Promise<string | undefined> | undefined;
    let worth = 0;
    for (const name of names) {
      if (name === EMPTY) {
        outcomes[name] = { unitValue: 0, maxUnits: 0, stacks: false };
        continue;
      }
      const item = lootItem(name);
      if (!item) return { why: `the table can roll an unreviewed or unsupported item: ${name}` };
      const refusal = await d.refusal(name, signal);
      if (refusal) return { why: `the table can roll ${name}, which cannot be given: ${refusal}` };
      let gameValue = 0;
      let maxUnits: number | undefined;
      let stacks = false;
      if (item.kind === "static_item") {
        const data = await d.staticItemLoot(name, signal);
        if (!data) return { why: "the value or charges of " + name + " could not be read from master_item.tab" };
        ({ value: gameValue, maxUnits, stacks } = data);
      } else {
        components ??= d.read(LOOT_ROOT + "/component_data.tab", signal);
        const table = await components;
        maxUnits = table === undefined ? undefined : componentUnits(table, name);
      }
      if (maxUnits === undefined) return { why: "the drop size of " + name + " could not be read from component_data.tab" };
      const unitValue = Math.max(creditValue(item.kind, 1, item.name), gameValue);
      // Keep both the reservation and each settlement exact in JavaScript.
      if (!Number.isSafeInteger(unitValue * maxUnits * LOOT_COUNT_MAX)) return { why: "the value of " + name + " is too large for the gift ledger" };
      outcomes[name] = { unitValue, maxUnits, stacks };
      worth = Math.max(worth, unitValue * maxUnits);
    }
    // Reserve space for the player, request id, level, count and table name.
    if (encodeQuery({ allow: names.join(",") }).length + 300 > QUERY_MAX_BYTES) return { why: "the checked rows do not fit in one bridge request" };
    return { bound: { outcomes, worth } };
  }

  const row = (name: string, bound: LootBound): CatalogRow => ({
    id: name,
    label: readable(name),
    detail: `Up to ${bound.worth.toLocaleString("en-US")} credits' worth per roll`,
    worth: bound.worth,
  });

  return {
    check,
    async search(text: string, limit: number, signal?: AbortSignal): Promise<CatalogFound> {
      const matches = ranked(LOOT_TABLES.map((id) => ({ id, label: readable(id) })), text, LOOT_TABLES.length).rows;
      const rows: CatalogRow[] = [];
      let problem: string | undefined;
      for (const { id } of matches) {
        const checked = await check(id, signal);
        if ("bound" in checked) rows.push(row(id, checked.bound));
        else problem ??= `${id}: ${checked.why}`;
      }
      return { rows: rows.slice(0, limit), more: rows.length > limit, ...(!rows.length && problem ? { problem } : {}) };
    },
    async one(name: string, signal?: AbortSignal): Promise<CatalogVerdict> {
      if (!(LOOT_TABLES as readonly string[]).includes(name)) return { state: "unknown", close: [] };
      const checked = await check(name, signal);
      return "bound" in checked ? { state: "known", row: row(name, checked.bound) } : { state: "unchecked", why: checked.why };
    },
  };
}

interface RollClaim {
  level: number;
  outcomes: Readonly<Record<string, LootOutcome>>;
}

export interface LootDrop {
  id: string;
  outcome: string;
  units: number;
  stacks: boolean;
}

export function lootDelivery(
  name: string,
  count: number,
  roll: RollClaim,
  ok: boolean | undefined,
  detail: string | undefined,
  objects: readonly string[] | undefined,
): { drops: LootDrop[]; value: number } | undefined {
  if (!objects) return undefined;
  if (ok !== true) {
    return ok === false && !objects.length && detail?.startsWith("loot grant refused: ") ? { drops: [], value: 0 } : undefined;
  }
  const prefix = `rolled loot ${name} L${roll.level} x${objects.length} of ${count}:`;
  if (!detail?.startsWith(prefix) || objects.length > count) return undefined;
  const tail = detail.slice(prefix.length);
  const pairs = tail === "" ? [] : tail.startsWith(" ") ? tail.slice(1).split(" ") : [""];
  if (pairs.length !== objects.length) return undefined;
  const drops: LootDrop[] = [];
  let value = 0;
  for (const [i, pair] of pairs.entries()) {
    const match = /^([^=]+)=([^:=]+):([1-9][0-9]{0,4})$/.exec(pair);
    if (!match || match[0] !== pair) return undefined;
    const id = match[1]!;
    const outcome = match[2]!;
    const units = Number(match[3]);
    if ((id !== "0" && (!OBJECT_ID.test(id) || (id.length === 19 && id > "9223372036854775807"))) || id !== objects[i] || !Object.hasOwn(roll.outcomes, outcome)) return undefined;
    const { unitValue, maxUnits, stacks } = roll.outcomes[outcome]!;
    if (units > maxUnits) return undefined;
    drops.push({ id, outcome, units, stacks });
    value += unitValue * units;
  }
  return { drops, value };
}
