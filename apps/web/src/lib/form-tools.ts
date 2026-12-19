// The form tools: what the Writer may set in a form a person has open, and what happens to a value it sets
// (#433). A form tool runs here, in the page, on the form's own state: it saves nothing. Every one does the same
// four things:
//
//   1. builds the form that would result            (a function of this file: no React, the form given is not changed)
//   2. runs the form's own rules on what it set     (lib/lore-form.ts, lib/arc-form.ts: the ones a typed value goes through)
//   3. asks the service's check that saves nothing  (POST /api/content/check, through `applied`)
//   4. refused: the form is not touched and the answer lists what is wrong
//      taken:   the form is set and the answer is the form read back
//
// One difference from typing: a typed value that breaks a rule stays in the field with its reason beside it, a set
// value that breaks one is refused, because nobody typed it. And one thing the check cannot refuse a tool for: what
// was wrong with the form before the call (a new entry has no text yet). `applied` refuses a call for what it made
// wrong, and reports the rest.
//
// How the form remembers what a tool set, marks it and takes it back is lib/form-state.ts. The arguments of a tool
// are cut from the service's own description of an entry's fields (packages/core/content-form.ts, written here as
// content-form.generated.ts): no limit and no list of choices is written in this file.
// Tested in packages/web/form-tools.test.ts.
import { CONTENT_FORM } from "./content-form.generated";
import { dataOf, detailSet, detailsOf, repeatSet } from "./form-changes";
import { readBackLines, toLocal, type LoreDraft } from "./form-state";
import type { ContentKind } from "./kinds";
import { formProblems } from "./lore-form";
import { writeSchedule, type ScheduleForm } from "./schedule";
import { headlineSet } from "./theme-time";
import { LEVEL_MAX, LEVEL_MIN, levelsProblem, SIDES, takesScope, takesWho } from "./scope";

/** A tool as the page offers it to the Writer: the Studio service takes no name from a page that is not on its list (studio/forms.py). */
export interface FormTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/**
 * What a form tool built: the form that would result and what it set, by the names of its arguments; or why not.
 * `line`: what a person reads of the call, where the tool says it in its own words ("Added phase 2: The siege.").
 */
export type Built<D> = { ok: true; draft: D; set: string[]; line?: string } | { ok: false; problems: string[] };

/** What this server can list, when it could: a value outside a list is refused, and the Writer is given the list to choose from. */
export interface FormLists {
  /** The game's ground planets. */
  planets?: readonly string[];
  /** The game's war score regions (#499): a theme's war rule names one of them. */
  regions?: readonly string[];
}

/**
 * How many times the page posts a turn again after a form tool ran. assistant-ui stops at 2 unless told. An arc
 * is written row by row (its words, each phase, each world change, what a phase pays, how it can end), and a
 * refused call is made again: a turn that runs out of steps is left waiting until the Studio service ends it.
 */
export const FORM_STEPS = 40;

const S = CONTENT_FORM.schema;

type Shape = "text" | "number" | "texts" | "object";

interface Field {
  /** How a person reads it in a line: "the title". */
  words: string;
  /** Its label on the form. */
  label: string;
  schema: unknown;
  shape: Shape;
  /** The kinds of entry whose form has it. */
  on: (kind: ContentKind) => boolean;
  /** The ids of the form's fields whose problems are this argument's. */
  ids?: readonly string[] | ((id: string) => boolean);
}

const every = () => true;
const only =
  (...kinds: ContentKind[]) =>
  (kind: ContentKind) =>
    kinds.includes(kind);

/** Every field set_fields can set, in the order of the form. The ones after `ends` are details of the entry. */
const FIELDS: Record<string, Field> = {
  title: { words: "the title", label: "Title", schema: S.common.title, shape: "text", on: every, ids: ["title"] },
  summary: { words: "the summary", label: "Summary", schema: S.common.summary, shape: "text", on: every, ids: ["summary"] },
  text: { words: "the text", label: "Text", schema: S.common.text, shape: "text", on: every, ids: ["text"] },
  planets: { words: "where it applies", label: "Where it applies", schema: S.placing.planets, shape: "texts", on: takesScope },
  // who it is for (#496): the sides and the levels the service holds it to
  sides: { words: "the sides it is for", label: "Sides", schema: S.placing.sides, shape: "texts", on: takesWho },
  levels: { words: "the levels it is for", label: "Levels", schema: S.placing.levels, shape: "object", on: takesWho, ids: ["levels"] },
  starts: { words: "the start", label: "Starts", schema: S.placing.starts, shape: "text", on: only("event", "arc", "theme"), ids: ["starts"] },
  ends: { words: "the end", label: "Ends", schema: S.placing.ends, shape: "text", on: only("event", "arc", "theme"), ids: ["ends"] },
  // a server event's one word of when beside its dates (packages/core/when.ts): kept as data.schedule.repeat
  repeat: { words: "whether it comes back every year", label: "Every year", schema: { ...S.arc.schedule.properties.repeat, enum: ["yearly", ""] }, shape: "text", on: only("event"), ids: ["repeat"] },
  planet: { words: "the planet", label: "Planet", schema: S.other.planet, shape: "text", on: only("place"), ids: ["detail-planet"] },
  x: { words: "x", label: "X", schema: S.other.x, shape: "number", on: only("place"), ids: ["detail-x"] },
  z: { words: "z", label: "Z", schema: S.other.z, shape: "number", on: only("place"), ids: ["detail-z"] },
  mobile: { words: "what it appears as", label: "Appears as", schema: S.other.mobile, shape: "text", on: only("cast"), ids: ["detail-mobile"] },
  mood: { words: "its bearing", label: "Bearing", schema: S.other.mood, shape: "text", on: only("cast"), ids: ["detail-mood"] },
  knows: { words: "what it knows", label: "What it knows", schema: S.other.knows, shape: "texts", on: only("cast"), ids: ["detail-knows"] },
  holiday: { words: "the holiday", label: "Holiday", schema: S.other.holiday, shape: "text", on: only("event") },
  attendance: { words: "who is counted and paid", label: "Attendance", schema: S.other.attendance, shape: "object", on: only("event"), ids: (id) => id.startsWith("herald-") || id.startsWith("attendance-") },
  // a theme's time (#486): the words of the one schedule a theme takes, beside its dates; and the two lines of the news
  schedule: { words: "its time", label: "Its time", schema: S.theme.schedule, shape: "object", on: only("theme"), ids: ["repeat", "theme-maxdays", "theme-until-region", "theme-until-side", "theme-until-share"] },
  headlines: { words: "its headlines", label: "Headlines", schema: S.theme.headlines, shape: "object", on: only("theme"), ids: (id) => id.startsWith("headline-") },
};

/** The names set_fields takes on the form of this kind of entry, in the order of the form. */
export const fieldNames = (kind: ContentKind): string[] => Object.keys(FIELDS).filter((name) => FIELDS[name]?.on(kind));

/** A field's schema with this server's planets as its choices, where it names one and they are known. */
function withChoices(name: string, schema: unknown, lists: FormLists): unknown {
  if (!lists.planets?.length) return schema;
  if (name === "planet") return { ...(schema as object), enum: [...lists.planets] };
  if (name === "planets") return { ...(schema as object), items: { type: "string", enum: [...lists.planets] } };
  return schema;
}

/**
 * set_fields as the form of this kind of entry offers it: the fields every entry has, where it applies, its dates,
 * and the details of its kind.
 */
export function setFieldsTool(kind: ContentKind, lists: FormLists = {}): FormTool {
  const names = fieldNames(kind);
  return {
    name: "set_fields",
    description: `Sets fields of the form the person has open, for a lore entry of kind ${kind}: ${names.join(", ")}. Give only the fields to change; a field not given is left as it is. An empty text takes an optional field out, and planets [] is everywhere.${kind === "theme" ? " A theme's schedule and its headlines are each replaced whole: give every word of its time you want kept; {} is no time (always in force)." : ""} Saves nothing: the person reads the form, edits it and saves it. Answers with the form read back, or with what was refused and why; when a value is refused, none of the call's values is set.`,
    parameters: {
      type: "object",
      additionalProperties: false,
      minProperties: 1,
      properties: Object.fromEntries(names.map((name) => [name, withChoices(name, FIELDS[name]?.schema, lists)])),
    },
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === "string");

const SHAPE_WORDS: Record<Shape, string> = { text: "give it as text", number: "give it as a number", texts: "give it as a list of texts", object: "give it as an object with its fields" };
const fits = (shape: Shape, value: unknown): boolean => (shape === "text" ? typeof value === "string" : shape === "number" ? typeof value === "number" && Number.isFinite(value) : shape === "texts" ? isTexts(value) : isRecord(value));

/** A date and time the Writer gave, as the form's date field holds it; undefined when it is not one. */
function localDate(value: string): string | undefined {
  if (!value.trim()) return "";
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : toLocal(new Date(at).toISOString());
}

/** A list of short lines as the form keeps it: no empty row. */
const kept = (shape: Shape, value: unknown): unknown => (shape === "texts" ? (value as string[]).map((line) => line.trim()).filter(Boolean) : value);

/**
 * The form with the values the Writer asked for, or why none of them was set. The form given is not changed.
 * The rules are the form's own, for the fields set: what is wrong elsewhere in the form is the person's to finish.
 */
export function setFields(draft: LoreDraft, args: unknown, lists: FormLists = {}): Built<LoreDraft> {
  const names = fieldNames(draft.kind);
  if (!isRecord(args)) return { ok: false, problems: [`Give the fields to set: ${names.join(", ")}.`] };
  const asked = Object.entries(args);
  const problems: string[] = [];
  const next: LoreDraft = { ...draft };
  let details = detailsOf(draft.data);
  let detailed = false;
  const set: string[] = [];
  for (const [name, value] of asked) {
    const field = names.includes(name) ? FIELDS[name] : undefined;
    if (!field) problems.push(`${name}: not a field of this form. It has: ${names.join(", ")}.`);
    else if (!fits(field.shape, value)) problems.push(`${name}: ${SHAPE_WORDS[field.shape]}.`);
    else if (name === "title" || name === "summary" || name === "text") next[name] = value as string;
    else if (name === "starts" || name === "ends") {
      const local = localDate(value as string);
      if (local === undefined) problems.push(`${name}: a date and time such as 2026-12-19T18:00:00Z.`);
      else next[name] = local;
    } else if (name === "planets") {
      const planets = [...new Set((value as string[]).map((planet) => planet.trim().toLowerCase()).filter(Boolean))];
      const unknown = lists.planets?.length ? planets.filter((planet) => !lists.planets?.includes(planet)) : [];
      if (unknown.length) problems.push(`planets: this game has no planet ${unknown.join(", ")}. It has: ${lists.planets?.join(", ")}.`);
      else if (planets.length > CONTENT_FORM.more.planets) problems.push(`planets: up to ${CONTENT_FORM.more.planets} of them.`);
      else next.where = { ...next.where, on: planets.length > 0, planets };
    } else if (name === "sides") {
      const sides = [...new Set((value as string[]).map((side) => side.trim().toLowerCase()).filter(Boolean))];
      const unknown = sides.filter((side) => !(SIDES as readonly string[]).includes(side));
      if (unknown.length) problems.push(`sides: ${unknown.join(", ")} ${unknown.length === 1 ? "is not a side" : "are not sides"}. The sides: ${SIDES.join(", ")}; [] for every side.`);
      else next.where = { ...next.where, sides: SIDES.filter((side) => sides.includes(side)) };
    } else if (name === "levels") {
      const { min, max, ...more } = value as Record<string, unknown>;
      const level = (n: unknown) => n === undefined || (typeof n === "number" && Number.isInteger(n) && n >= LEVEL_MIN && n <= LEVEL_MAX);
      if (Object.keys(more).length || !level(min) || !level(max)) problems.push(`levels: {"min": 20, "max": 40}, each a whole number from ${LEVEL_MIN} to ${LEVEL_MAX}, either left out; {} for every level.`);
      else {
        const levels = { ...(min !== undefined ? { min: min as number } : {}), ...(max !== undefined ? { max: max as number } : {}) };
        const wrong = levelsProblem(levels);
        if (wrong) problems.push(`levels: ${wrong}`);
        else next.where = { ...next.where, levels };
      }
    } else if (name === "repeat") {
      if (value !== "yearly" && value !== "") problems.push('repeat: "yearly", or an empty text for an event that runs once.');
      else {
        details = repeatSet(details, value === "yearly");
        detailed = true;
      }
    } else if (name === "schedule") {
      // the whole of a theme's time, as the form keeps it: nothing empty, a fact of the game named a resource
      details = detailsOf(writeSchedule(dataOf(details), value as ScheduleForm));
      detailed = true;
    } else if (name === "headlines") {
      const given = value as Record<string, unknown>;
      const strangers = Object.keys(given).filter((key) => key !== "begins" && key !== "ends");
      if (strangers.length) problems.push(`headlines: begins and ends only, not ${strangers.join(", ")}.`);
      else if (Object.values(given).some((text) => text !== undefined && typeof text !== "string")) problems.push("headlines: each one a line of text.");
      else {
        // the two lines as given: one left out is taken out, as the schedule is replaced whole
        for (const key of ["begins", "ends"] as const) details = headlineSet(details, key, typeof given[key] === "string" ? (given[key] as string).trim() : "");
        detailed = true;
      }
    } else {
      if (name === "planet" && value !== "" && lists.planets?.length && !lists.planets.includes(value as string)) problems.push(`planet: this game has no planet ${String(value)}. It has: ${lists.planets.join(", ")}.`);
      details = detailSet(details, name, kept(field.shape, value));
      detailed = true;
    }
    if (field && !set.includes(name)) set.push(name);
  }
  if (!asked.length) problems.push(`Nothing to set: give at least one of ${names.join(", ")}.`);
  if (problems.length) return { ok: false, problems };
  if (detailed) next.data = Object.keys(details).length ? dataOf(details) : "";
  const owner = (id: string) =>
    set.find((name) => {
      const ids = FIELDS[name]?.ids;
      return typeof ids === "function" ? ids(id) : ids?.includes(id);
    });
  for (const problem of formProblems(next, { ...(lists.regions ? { regions: lists.regions } : {}) })) {
    const name = owner(problem.field);
    if (name) problems.push(`${name}: ${problem.problem}`);
  }
  return problems.length ? { ok: false, problems } : { ok: true, draft: next, set: names.filter((name) => set.includes(name)) };
}

// ---------------------------------------------------------------- the service's check, and what a call made wrong

/** What the service's check that saves nothing said of a form (POST /api/content/check, POST /api/news/check). */
export interface FormCheck {
  ok: boolean;
  problems: string[];
  unconfirmed?: Array<{ kind: string; name: string; why: string }>;
}

/**
 * An entry as the check is asked about it for a tool's call: a title, a summary or a text nobody wrote yet is given
 * a stand-in, so that the check goes on to what the call set. (It stops at the first thing wrong with an entry's
 * shape, and an empty title is the first.) The save checks the entry as it is.
 */
export function standIn<T extends { title: string; summary: string; text: string }>(entry: T): T {
  return { ...entry, title: entry.title.trim() ? entry.title : "-", summary: entry.summary.trim() ? entry.summary : "-", text: entry.text.trim() ? entry.text : "-" };
}

/** What the check found wrong with the form that would result and did not find wrong with the form as it is. */
export function newProblems(before: FormCheck | undefined, after: FormCheck): string[] {
  if (after.ok) return [];
  const had = before && !before.ok ? before.problems : [];
  return after.problems.filter((problem) => !had.includes(problem));
}

export type Applied<D> = { ok: true; draft: D; set: string[]; line?: string; check: FormCheck | undefined } | { ok: false; problems: string[] };

/**
 * One call of a form tool, from its arguments to the form it leaves: built, held to the form's rules, checked by
 * the service. `now` reads the form as it is at that moment: the check takes a while, and what a person typed
 * meanwhile is kept, because the form is built again on what is there when the check has answered.
 * A check that could not be asked refuses nothing: the save checks in full.
 */
export async function applied<D>(o: { now: () => D; build: (draft: D) => Built<D>; check: (draft: D) => Promise<FormCheck> }): Promise<Applied<D>> {
  const first = o.build(o.now());
  if (!first.ok) return first;
  const ask = (draft: D) =>
    Promise.resolve()
      .then(() => o.check(draft))
      .catch(() => undefined);
  const after = await ask(first.draft);
  if (after && !after.ok) {
    const fresh = newProblems(await ask(o.now()), after);
    if (fresh.length) return { ok: false, problems: fresh };
  }
  const last = o.build(o.now());
  return last.ok ? { ...last, check: after } : last;
}

// ---------------------------------------------------------------- what the Writer is answered, and what the person reads

/** "the title, the summary and the text" */
export function listWords(names: readonly string[]): string {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "nothing");
}

/** "the title and the summary": the fields of a call, as a person reads them. */
export const fieldWords = (set: readonly string[]): string => listWords(set.map((name) => FIELDS[name]?.words ?? name));

/** A tool's answer to the Writer when its call was taken: what it did, the form read back, and what the service's check said. */
export function doneAnswer(did: string, form: readonly string[], check: FormCheck | undefined): string {
  const lines = [`${did} Nothing was saved: the person saves.`, "THE FORM NOW", ...form];
  if (!check) lines.push("The service's check of the whole form could not be asked. The save checks it.");
  else if (check.ok) lines.push("The service's check of the whole form: it would take this form as it is.");
  else lines.push("The service's check of the whole form: a save now would be refused, for what the form lacked before this call. Set it if the person asked for it; otherwise it is theirs to fill in.", ...check.problems.map((problem) => `- ${problem}`));
  if (check?.unconfirmed?.length) lines.push("Names of the game the service could not confirm:", ...check.unconfirmed.map((u) => `- ${u.kind} ${u.name}: ${u.why}`));
  return lines.join("\n");
}

/** A tool's answer to the Writer when its values were set, by the names of its arguments. */
export const toolAnswer = (form: readonly string[], set: readonly string[], check: FormCheck | undefined): string => doneAnswer(`Set in the form: ${set.join(", ")}.`, form, check);

/** set_fields' answer when its values were set in a lore entry's form. */
export const setAnswer = (draft: LoreDraft, set: readonly string[], check: FormCheck | undefined): string => toolAnswer(readBackLines(draft), set, check);

/** The answer of a tool that says what it did in its own words (an arc's tools, lib/arc-tools.ts). */
export const didAnswer = (draft: LoreDraft, line: string, check: FormCheck | undefined): string => doneAnswer(line, readBackLines(draft), check);

/** A reason as a sentence: the service's own end where it has one, a full stop where it has none. */
const sentence = (reason: string): string => (/[.!?]$/.test(reason.trim()) ? reason.trim() : `${reason.trim()}.`);

/** The tool's answer to the Writer when its values were refused. */
export const refusedAnswer = (problems: readonly string[]): string => `Refused, nothing was set in the form. ${problems.map(sentence).join(" ")} Fix it and set it again.`;

/** What the person reads under the box when the Writer's values were set: "Set the title and the summary." */
export const setLine = (set: readonly string[]): string => `Set ${fieldWords(set)}.`;

/** "title: 3 over…" as a person reads it, by the fields' labels: "Title: 3 over…". */
export const labelledBy =
  (labels: Readonly<Record<string, string | undefined>>) =>
  (problem: string): string => {
    const [name, ...rest] = problem.split(": ");
    const label = name === undefined ? undefined : labels[name];
    return label && rest.length ? `${label}: ${rest.join(": ")}` : problem;
  };

const LABELS: Record<string, string> = Object.fromEntries(Object.entries(FIELDS).map(([name, field]) => [name, field.label]));

/** A field's label on the form, by the name set_fields takes for it. */
export const fieldLabel = (name: string): string => LABELS[name] ?? name;

/** What the person reads under the box when the Writer's values were refused: "Refused: Title: 3 over …". */
export const refusedLine = (problems: readonly string[], labels: Readonly<Record<string, string | undefined>> = LABELS): string => `Refused: ${problems.map(labelledBy(labels)).map(sentence).join(" ")}`;

/** What went wrong with a turn, as a sentence: the Studio service's own words where it gave them, never its JSON. */
export function problemWords(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const answered = /^Status (\d+): (.*)$/s.exec(message);
  if (!answered) return message;
  try {
    const body: unknown = JSON.parse(answered[2] ?? "");
    const detail = typeof body === "object" && body !== null ? (body as { detail?: unknown }).detail : undefined;
    if (typeof detail === "string" && detail) return detail[0]?.toUpperCase() + detail.slice(1);
  } catch {
    // not JSON: said below
  }
  return `The Studio service did not take the request (${answered[1]}). Try again; if it stays, look at the Writers' room.`;
}
