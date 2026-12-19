/**
 * Is a name one the game has? The rules of the check, with nothing that talks to the game: the
 * kinds of name, what a verdict is, the sentence a refusal is made of, and how long an answer is
 * kept. The driver looks the names up (drivers/swg-source/names.ts) and calls this before a tool
 * sends anything to the game, the way a place is checked (placecheck.ts).
 *
 * Three answers, as for a place: the game has it, the game does not have it (with close names to
 * choose from), or nobody could ask (the game is down, the table cannot be read). The last never
 * blocks: the tool goes on and its result says the name was not checked.
 */

/** Every kind of name a tool can give the game, with the word a person reads and where an agent looks one up. */
export const NAME_KINDS = {
  creature: { what: "creature", look: "catalog kind=creature" },
  item: { what: "item", look: "catalog kind=item" },
  buff: { what: "buff", look: "catalog kind=buff" },
  skill: { what: "skill", look: "catalog kind=skill" },
  relic: { what: "relic", look: "catalog kind=relic" },
  xp: { what: "xp type", look: "catalog kind=xp" },
  quest: { what: "quest", look: "catalog kind=quest" },
  collection: { what: "collection", look: "find under datatables/collection" },
  slot: { what: "collection slot", look: "find under datatables/collection" },
  badge: { what: "badge", look: "find under datatables/collection" },
  template: { what: "object template", look: "catalog kind=template" },
  lair: { what: "lair type", look: "catalog kind=lair" },
  loot: { what: "reviewed loot table", look: "catalog kind=loot" },
} as const;
export type NameKind = keyof typeof NAME_KINDS;

/** One name to check. `what` replaces the kind's own word in the sentence ("comm relic"). */
export interface NameRef {
  kind: NameKind;
  name: string;
  what?: string;
}

export type NameVerdict =
  | { state: "known" }
  /** The game does not have it. `word` is the part of the name that was looked for, `close` the names that have it. */
  | { state: "unknown"; word?: string; close: string[] }
  | { state: "unchecked"; why: string };

/** Answers are kept this long: the game's tables do not change while it runs. */
export const NAME_CACHE_MS = 5 * 60_000;
/** Close names offered for one that is unknown. */
export const NAME_CLOSE_MAX = 8;
/** What a name may be made of, whatever its kind: nothing else is ever handed to a lookup. */
export const NAME_SAFE = /^[A-Za-z0-9_./:-]{1,200}$/;

/** Words that every name of a kind carries: no use for finding a close one. */
const COMMON = new Set(["relic", "item", "object", "iff", "shared"]);

/** The longest word of a name: what close names are looked for by. A template is known by its file, not its folders. */
export function nameWord(kind: NameKind, name: string): string | undefined {
  const base = kind === "template" || kind === "quest" ? (name.split("/").pop() ?? name).replace(/\.iff$/, "") : name;
  return base
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !COMMON.has(w))
    .sort((a, b) => b.length - a.length)[0];
}

/** What is wrong with a name the game does not have, as the check of a story has always said it. */
export function unknownSentence(ref: NameRef, verdict: { word?: string; close: readonly string[] }): string {
  const { what, look } = NAME_KINDS[ref.kind];
  const head = `the game has no ${ref.what ?? what} named "${ref.name}".`;
  if (!verdict.word) return `${head} Look with ${look}.`;
  return verdict.close.length ? `${head} Names with "${verdict.word}": ${verdict.close.join(", ")}.` : `${head} Nothing in the game has "${verdict.word}" in its name: look with ${look}.`;
}

/** One line for the result of a tool that went on with names nobody could check. Empty when every name was checked. */
export function uncheckedNote(unchecked: ReadonlyArray<{ ref: NameRef; why: string }>): string {
  if (!unchecked.length) return "";
  const names = unchecked.map(({ ref }) => `${ref.what ?? NAME_KINDS[ref.kind].what} "${ref.name}"`);
  const whys = [...new Set(unchecked.map((u) => u.why))];
  return `${names.length === 1 ? "name" : "names"} not checked: ${names.join(", ")} (${whys.join("; ")})`;
}

/** The same name asked twice is one question. */
export function distinct(refs: readonly NameRef[]): NameRef[] {
  const seen = new Set<string>();
  return refs.filter((ref) => {
    const key = `${ref.kind}\n${ref.name}`;
    if (!ref.name || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export interface NameCache {
  get(kind: NameKind, name: string): NameVerdict | undefined;
  /** Keeps a verdict. "Nobody could ask" is never kept: the next call asks again. */
  set(kind: NameKind, name: string, verdict: NameVerdict): void;
  readonly size: number;
}

/** Verdicts kept for `ttlMs`, at most `max` of them: when it is full the oldest go. */
export function createNameCache(now: () => number, ttlMs = NAME_CACHE_MS, max = 2000): NameCache {
  const kept = new Map<string, { at: number; verdict: NameVerdict }>();
  return {
    get(kind, name) {
      const key = `${kind}\n${name}`;
      const hit = kept.get(key);
      if (!hit) return undefined;
      if (now() - hit.at > ttlMs) {
        kept.delete(key);
        return undefined;
      }
      return hit.verdict;
    },
    set(kind, name, verdict) {
      if (verdict.state === "unchecked") return;
      const key = `${kind}\n${name}`;
      kept.delete(key);
      kept.set(key, { at: now(), verdict });
      while (kept.size > max) {
        const oldest = kept.keys().next().value;
        if (oldest === undefined) break;
        kept.delete(oldest);
      }
    },
    get size() {
      return kept.size;
    },
  };
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const record = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** What a list of rewards names: an item, a buff, an xp type. Credits name nothing. Anything misshapen is left to the tool's own refusal. */
export function rewardRefs(value: unknown): NameRef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): NameRef[] => {
    const r = record(raw);
    const name = text(r?.name);
    if (!r || !name) return [];
    if (r.kind === "static_item") return [{ kind: "item", name }];
    if (r.kind === "buff") return [{ kind: "buff", name }];
    if (r.kind === "xp") return [{ kind: "xp", name }];
    if (r.kind === "badge") return [{ kind: "badge", name }];
    if (r.kind === "loot") return [{ kind: "loot", name }];
    return [];
  });
}

/** What a world change names: the creature of a character, the template of an object. A mood has no table to check it against. */
export function worldRefs(spec: unknown): NameRef[] {
  const r = record(spec);
  if (!r) return [];
  const refs: NameRef[] = [];
  if (text(r.mobile)) refs.push({ kind: "creature", name: text(r.mobile) });
  if (text(r.template)) refs.push({ kind: "template", name: text(r.template) });
  if (text(r.lair)) refs.push({ kind: "lair", name: text(r.lair) });
  return refs;
}

/** What an arc's phases name: the creatures and objects they put into the world, and what they pay. */
export function phaseRefs(phases: ReadonlyArray<{ world?: readonly unknown[]; rewards?: readonly unknown[] }>): NameRef[] {
  return distinct(phases.flatMap((phase) => [...(phase.world ?? []).flatMap(worldRefs), ...rewardRefs(phase.rewards)]));
}
