// The one description of a content entry's fields (content-form.ts), held to what the service refuses: every
// limit, choice, shape, size and needed field its schema states is tried against the save's own check
// (checkContent), at the bound and one past it. A field the schema gains needs a sample here, or the last test fails.
import { describe, expect, it } from "vitest";
import { checkContent, ContentProblem } from "./content.ts";
import { arcFields, commonFields, CONTENT_FORM, dataFields, formDefinition, newsFields, otherFields, placingFields, themeFields } from "./content-form.ts";
import { checkNewsDraft } from "./news.ts";
import { checkScope } from "./scope.ts";

type Json = Record<string, unknown>;
type Path = Array<string | number>;
const rec = (v: unknown): Json | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : undefined);

interface Entry {
  kind: string;
  title: string;
  summary: string;
  text: string;
  data: Json;
  starts?: string;
  ends?: string;
}

function taken(entry: Entry): true | string {
  try {
    checkContent({ ...entry }, "the-raids");
    return true;
  } catch (e) {
    if (e instanceof ContentProblem) return e.message;
    throw e;
  }
}

const words = { title: "The raids", summary: "Raiders press on Anchorhead.", text: "Tusken raiders come down from the Jundland Wastes." };
const TWO = [
  { id: "held", label: "Anchorhead held" },
  { id: "fell", label: "Anchorhead fell" },
];

/** An arc that holds every field of the schema but a pattern, and is saved. */
const arc = (): Entry => ({
  kind: "arc",
  ...words,
  starts: "2027-03-10T00:00:00.000Z",
  ends: "2027-04-30T00:00:00.000Z",
  data: {
    audience: "Rebel characters on Tatooine",
    outcomes: TWO,
    phases: [
      {
        title: "The raids",
        text: "Raiders gather north of Anchorhead.",
        days: 5,
        count: 30,
        counts: "raiders defeated by anyone",
        atLeastDays: 2,
        stories: ["the-lost-shipment", "the-long-road"],
        countBy: "story",
        rewards: [
          { kind: "credits", count: 500 },
          { kind: "static_item", name: "item_stimpack_a_02_01", count: 2 },
          { kind: "loot", name: "creature/krayt_dragon_high", count: 2, level: 40 },
        ],
        world: [
          { kind: "npc", mobile: "tusken_raider", name: "a sand raider", planet: "tatooine", x: 60, z: -5100, count: 6, radius: 25, wander: true, attackable: true, level: 20, respawn: 120, mood: "angry", yaw: 90, loot: "stock", onMap: { name: "The raiders' camp", category: "cantina" } },
          { kind: "npc", cast: "vess-tarkin-k3f9", planet: "tatooine", x: 40, z: -5300, listens: true },
          { kind: "npc", mobile: "commoner", planet: "tatooine", x: 41, z: -5301, answers: true, about: "A moisture farmer.", offers: { story: "the-lost-shipment", word: "Shipment" } },
          { kind: "object", template: "object/static/structure/general/camp_tent_s01.iff", planet: "tatooine", x: 62, z: -5102 },
          { kind: "lair", lair: "bantha_herd", level: 12, planet: "tatooine", x: 900, z: -4100, xp: "none" },
          { kind: "weather", planet: "tatooine", weather: "heavy" },
          { kind: "gcw", side: "rebel", points: 5000, region: "gcw_region_tatooine_9" },
        ],
      },
      { title: "The last stand", text: "They come for the town.", days: 3, count: 10, counts: "chiefs defeated", until: { kind: "resource", type: "Oxaxis", planet: "tatooine", days: 2 }, onTime: "fell", onCount: "held", onFact: "fell" },
    ],
    schedule: { startBy: "2027-03-12T00:00:00.000Z", maxDays: 30, players: { min: 2, max: 40, minutes: 10 }, follows: [{ arc: ["the-well"], outcomes: ["dry"], afterDays: 2 }], notWith: ["life-day"], during: "the-fair", endsWithEvent: true, hold: { playersBelow: 2, minutes: 15 }, repeat: "yearly" },
  },
});

/** An arc written from the resource market. */
const pattern = (): Entry => ({
  kind: "arc",
  title: "The {type} rush",
  summary: "A new {class} draws miners to {planet}.",
  text: "{type} was found.",
  data: { pattern: { classes: ["iron_kammris"], planet: "tatooine", rare: true, minDays: 5 }, phases: [{ title: "The {type} rush", text: "Miners race for {type}." }] },
});

const place = (): Entry => ({ kind: "place", title: "The well", summary: "A dry well.", text: "Nobody draws water here.", data: { planet: "tatooine", x: 40, z: -5300 } });
const event = (herald: Json): Entry => ({
  kind: "event",
  title: "The fair",
  summary: "A fair at Anchorhead.",
  text: "Traders gather.",
  starts: "2027-03-10T00:00:00.000Z",
  ends: "2027-03-12T00:00:00.000Z",
  data: { holiday: "halloween", attendance: { herald, minutes: 10, word: "present", reward: { kind: "static_item", name: "item_event_halloween_coin", count: 5 } } },
});

/** A theme with every word of its time and both its headlines (#486). */
const theme = (): Entry => ({
  kind: "theme",
  title: "The long winter",
  summary: "Snow on Naboo.",
  text: "The lakes freeze.",
  starts: "2026-12-20T00:00:00.000Z",
  ends: "2027-01-06T00:00:00.000Z",
  data: {
    schedule: { repeat: "yearly", during: "the-fair", with: "the-raids", follows: [{ arc: ["the-well"], outcomes: ["dry"], afterDays: 2 }], maxDays: 30, until: { kind: "resource", type: "Oxaxis", planet: "tatooine", days: 2 } },
    headlines: { begins: "Snow falls on Theed.", ends: "The thaw comes to Theed." },
  },
});

/** Where two fields answer for each other: a value at its own bound is refused for the other's sake. */
const TOGETHER = new Set(["phases.*.atLeastDays", "phases.*.world.*.count", "schedule.players.min", "schedule.players.max"]);

/** A loot reward's count is its rolls, held at its own limit (lootRolls) below the count's schema bound: tried at that limit instead. */
const rollsOf = (entry: Entry, path: Path): boolean => {
  if (path[path.length - 1] !== "count") return false;
  let at: unknown = entry.data;
  for (const key of path.slice(0, -1)) at = (at as Record<string | number, unknown>)[key];
  return (at as { kind?: unknown }).kind === "loot";
};

/** A copy of the entry with one value of its data set (or removed, for undefined). */
function withAt(entry: Entry, path: Path, value: unknown): Entry {
  const copy = structuredClone(entry);
  let at: unknown = copy.data;
  for (const key of path.slice(0, -1)) at = (at as Record<string | number, unknown>)[key];
  const last = path[path.length - 1] as string | number;
  if (value === undefined) delete (at as Record<string | number, unknown>)[last];
  else (at as Record<string | number, unknown>)[last] = value;
  return copy;
}

const generic = (path: Path) => path.map((p) => (typeof p === "number" ? "*" : p)).join(".");

/** Walks a schema beside a sample and tries each thing the schema states. Returns the schema paths it tried. */
function hold(schema: Json, sample: Entry, value: unknown, path: Path, tried: Set<string>): void {
  const where = generic(path);
  const refused = (v: unknown, what: string) => expect(taken(withAt(sample, path, v)), `${where}: ${what} must be refused`).not.toBe(true);
  const kept = (v: unknown, what: string) => {
    if (rollsOf(sample, path) && typeof v === "number" && v > CONTENT_FORM.limits.lootRolls) {
      expect(taken(withAt(sample, path, CONTENT_FORM.limits.lootRolls)), `${where}: ${CONTENT_FORM.limits.lootRolls} rolls must be taken`).toBe(true);
      refused(CONTENT_FORM.limits.lootRolls + 1, `${CONTENT_FORM.limits.lootRolls + 1} rolls`);
      return;
    }
    if (!TOGETHER.has(where)) expect(taken(withAt(sample, path, v)), `${where}: ${what} must be taken`).toBe(true);
  };
  if (schema.type === "object") {
    const held = rec(value);
    if (!held) return;
    const properties = rec(schema.properties) ?? {};
    for (const key of (schema.required as string[] | undefined) ?? []) {
      if (key in held) expect(taken(withAt(sample, [...path, key], undefined)), `${where}: without ${key} it must be refused`).not.toBe(true);
    }
    for (const [key, spec] of Object.entries(properties)) if (held[key] !== undefined) hold(spec as Json, sample, held[key], [...path, key], tried);
    return;
  }
  if (schema.type === "array") {
    if (!Array.isArray(value)) return;
    if (typeof schema.maxItems === "number") {
      tried.add(`${where} maxItems`);
      refused(Array.from({ length: schema.maxItems + 1 }, (_, i) => value[i % value.length]), `${schema.maxItems + 1} of them`);
    }
    if (typeof schema.minItems === "number") {
      tried.add(`${where} minItems`);
      // an empty list of outcomes is none, which an arc may have: one fewer than the least is what is refused
      if (schema.minItems > 1 || where !== "outcomes") refused(value.slice(0, schema.minItems - 1), `${schema.minItems - 1} of them`);
    }
    value.forEach((item, i) => hold(schema.items as Json, sample, item, [...path, i], tried));
    return;
  }
  if (schema.type === "integer" || schema.type === "number") {
    if (typeof schema.maximum === "number") {
      tried.add(`${where} maximum`);
      kept(schema.maximum, `${schema.maximum}`);
      refused(schema.maximum + 1, `${schema.maximum + 1}`);
    }
    if (typeof schema.minimum === "number") {
      tried.add(`${where} minimum`);
      kept(schema.minimum, `${schema.minimum}`);
      refused(schema.minimum - 1, `${schema.minimum - 1}`);
    }
    if (schema.exclusiveMinimum === 0) {
      tried.add(`${where} minimum`);
      refused(0, "0");
    }
    if (schema.type === "integer") refused(typeof schema.minimum === "number" ? schema.minimum + 0.5 : 1.5, "a half");
    return;
  }
  if (schema.type === "string") {
    if (Array.isArray(schema.enum)) {
      tried.add(`${where} enum`);
      for (const choice of schema.enum) if (choice === value) kept(choice, String(choice));
      refused("no_such_choice", "a choice it does not have");
    }
    if (typeof schema.maxLength === "number") {
      tried.add(`${where} maxLength`);
      kept("x".repeat(schema.maxLength), `${schema.maxLength} characters`);
      refused("x".repeat(schema.maxLength + 1), `${schema.maxLength + 1} characters`);
    }
    if (typeof schema.pattern === "string") {
      tried.add(`${where} pattern`);
      expect(new RegExp(schema.pattern).test(String(value)), `${where}: the sample is of its shape`).toBe(true);
      refused("Not A Name!", "a name of another shape");
    }
    if (schema.format === "date-time") {
      tried.add(`${where} format`);
      refused("soon", "no date");
    }
  }
}

/** Every bound a schema states, as the walker names them. */
function stated(schema: Json, where: string, out: Set<string>): Set<string> {
  for (const key of ["maxItems", "minItems", "maximum", "minimum", "maxLength", "pattern", "enum", "format"]) if (schema[key] !== undefined) out.add(`${where} ${key}`);
  if (schema.exclusiveMinimum !== undefined) out.add(`${where} minimum`);
  for (const [key, spec] of Object.entries(rec(schema.properties) ?? {})) stated(spec as Json, where ? `${where}.${key}` : key, out);
  if (rec(schema.items)) stated(schema.items as Json, `${where}.*`, out);
  return out;
}

describe("a content entry's fields, described once", () => {
  const tried = new Set<string>();
  const fields = dataFields();
  const walk = (sample: Entry) => {
    expect(taken(sample), "the sample is one the service saves").toBe(true);
    for (const [key, spec] of Object.entries(fields)) if (sample.data[key] !== undefined) hold(spec as Json, sample, sample.data[key], [key], tried);
  };

  it("an arc: every limit, choice, shape and needed field is what the save's check holds", () => {
    walk(arc());
  });

  it("an arc from the resource market: its pattern", () => {
    walk(pattern());
  });

  it("a place and an event", () => {
    walk(place());
    walk(event({ planet: "tatooine", x: 40, z: -5300, mobile: "commoner", name: "The herald", yaw: 90, mood: "happy" }));
    walk(event({ planet: "tatooine", x: 40, z: -5300, cast: "vess-tarkin-k3f9" }));
  });

  it("a theme: its time and its headlines", () => {
    walk(theme());
  });

  it("an arc's phase and a theme that end on who holds a war region (#499)", () => {
    const war = { kind: "war", region: "gcw_region_tatooine_9", side: "imperial", share: 60 };
    const arcOnWar = arc();
    const phases = arcOnWar.data.phases as Array<Record<string, unknown>>;
    (phases[1] as Record<string, unknown>).until = war;
    walk(arcOnWar);
    const themeOnWar = theme();
    (themeOnWar.data.schedule as Record<string, unknown>).until = war;
    walk(themeOnWar);
  });

  it("the entry's own fields: title, summary and text", () => {
    const common = commonFields() as Record<string, { maxLength: number }>;
    for (const key of ["title", "summary", "text"] as const) {
      expect(taken({ ...place(), [key]: "x".repeat(common[key]?.maxLength ?? 0) })).toBe(true);
      expect(taken({ ...place(), [key]: "x".repeat((common[key]?.maxLength ?? 0) + 1) })).not.toBe(true);
      expect(taken({ ...place(), [key]: "" })).not.toBe(true);
    }
  });

  it("where an entry applies: as many planets as the save takes, each a planet's name", () => {
    const planets = (placingFields() as { planets: { maxItems: number; items: { pattern: string } } }).planets;
    const named = (count: number) => Array.from({ length: count }, (_, i) => `planet_${String.fromCharCode(97 + i)}`);
    const ground = named(planets.maxItems + 1);
    const theme = (scope: unknown) => {
      try {
        checkScope("theme", scope, ground);
        return true;
      } catch (e) {
        return (e as Error).message;
      }
    };
    expect(theme({ planets: named(planets.maxItems) })).toBe(true);
    expect(theme({ planets: named(planets.maxItems + 1) })).toMatch(/at most/);
    expect(theme({ planets: ["Not A Planet"] })).not.toBe(true);
    expect(new RegExp(planets.items.pattern).test("Not A Planet")).toBe(false);
    expect(new RegExp(planets.items.pattern).test("planet_a")).toBe(true);
  });

  it("a headline of the news: its length, its days and its planet are what the News page's save holds", () => {
    const fields = newsFields() as { text: { maxLength: number }; days: { minimum: number; maximum: number }; planet: { pattern: string } };
    const takes = (body: Record<string, unknown>) => {
      try {
        checkNewsDraft(body);
        return true;
      } catch {
        return false;
      }
    };
    expect(takes({ text: "x".repeat(fields.text.maxLength) })).toBe(true);
    expect(takes({ text: "x".repeat(fields.text.maxLength + 1) })).toBe(false);
    expect(takes({ text: "" })).toBe(false);
    expect(takes({ text: "Fine.", days: fields.days.minimum })).toBe(true);
    expect(takes({ text: "Fine.", days: fields.days.maximum })).toBe(true);
    expect(takes({ text: "Fine.", days: fields.days.maximum + 1 })).toBe(false);
    expect(takes({ text: "Fine.", days: fields.days.minimum - 1 })).toBe(false);
    for (const planet of ["naboo", "yavin4", "kashyyyk_main", "Not A Planet", "x"]) expect([planet, takes({ text: "Fine.", planet })]).toEqual([planet, new RegExp(fields.planet.pattern).test(planet)]);
    expect(CONTENT_FORM.more.newsDaysDefault).toBe(checkNewsDraft({ text: "Fine." }).days);
  });

  it("no bound of the schema was left untried: a new field needs a sample above", () => {
    const all = stated({ properties: fields }, "", new Set());
    // an onMap of a herald is passed on to the world change's own check, which the arc's sample tries
    const untried = [...all].filter((b) => !tried.has(b));
    expect(untried).toEqual([]);
  });

  it("is what the pages and the tool draft are given: the same numbers and the same schema", () => {
    const made = formDefinition() as { limits: unknown; schema: Record<string, unknown> };
    expect(made.limits).toEqual(CONTENT_FORM.limits);
    expect(made.schema).toEqual({ common: commonFields(), placing: placingFields(), arc: arcFields(), other: otherFields(), theme: themeFields(), news: newsFields() });
    expect(Object.keys(dataFields())).toEqual([...new Set([...Object.keys(arcFields()), ...Object.keys(otherFields()), ...Object.keys(themeFields())])]);
  });
});
