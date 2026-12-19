// A plain form the Writer can fill (#481, step 5): a ticket's answer, a name's form, an arc's dates on the roadmap,
// the Settings page (the arc schedule and each job's model), an agent's own model on the Agents page, the Rules. The page says what its fields are; the one tool `fill_form` fills them in
// the page, with the checks a typed value goes through, and saves nothing: the person presses the page's own button,
// which goes to the service with their session and its checks, and asks for the password where the page asks today.
//
// What the Writer may put straight into a form is opt-in, per field (#481 review): free text a person reads before
// saving (a title, a description, a note, a greeting) is `direct`, set and marked with Undo. Every other field (a
// number, a date, a list, a switch, a choice, an identifier), and every field a form does not declare `direct`, is a
// proposal: shown beside the field with the SAVED value, with Use and Dismiss, and the form keeps its value until the
// person presses Use. A form may declare one `safe` direction for a field, judged from the saved value (a narrower
// "who may use it", a name switched off): a value that goes that way is set, any other is proposed. A form whose every
// change is saved at once (`proposeOnly`, the Rules page) sets nothing.
//
// No React: components/page-form.tsx holds the state and attaches the form to the Writer. Tested in
// packages/web/page-form.test.ts.
import { FILL } from "./page-context";
import type { FormTool } from "./form-tools";

/** One field of a plain form. Every value is held as text, as the page's own inputs hold it. */
export interface PlainField {
  name: string;
  label: string;
  type: "text" | "number" | "choice" | "switch" | "date";
  /** A choice's values, and what each is called. The Writer may propose only these. */
  choices?: readonly { value: string; label: string }[];
  /**
   * What a saved value is called when it is not one of those choices: a job or an agent saved on a
   * provider the Writer never proposes (Ollama). The proposal line and the form read back use it.
   */
  shown?: Readonly<Record<string, string>>;
  /** Extra context for the Writer when reading this field's current value. */
  readAs?: string;
  /** A proposal that describes an action in its own words. */
  proposalText?: (value: string) => string;
  /** A text's most characters; a number's highest value. */
  max?: number;
  /** A number's lowest value. */
  min?: number;
  /**
   * Free text a person reads before saving (a title, a description, a note, a greeting): the Writer sets it in the
   * form, marked with Undo. Only a text field can be; every field that is not is proposed.
   */
  direct?: true;
  /** The one direction this form declares safe, from the saved value: a value that goes that way is set, any other is proposed. */
  safe?: (value: string, saved: string) => boolean;
  /** The page's own check of a value with the rest of the form: a problem refuses it. */
  problem?: (value: string, form: Readonly<Record<string, string>>) => string | undefined;
}

/**
 * Fields that are proposed together, as one proposal with one Use and one Dismiss (a job's provider, model and effort):
 * a value of one of them means nothing without the others. A field in no group is a proposal of its own.
 */
export interface PlainGroup {
  name: string;
  /** What the proposal is said to be for: "Answering a player in game". */
  label: string;
  fields: readonly string[];
  /**
   * The page's check of a proposal of this group with the form as it would be once it is used (`used`), against what
   * the form holds now (`now`): it runs whenever a field of the group is proposed, at the call and again at Use.
   */
  problem?: (used: Readonly<Record<string, string>>, now: Readonly<Record<string, string>>, proposed: Readonly<Record<string, string>>) => string | undefined;
}

export interface PlainForm {
  /** The kind the page declares the form under (`forms` of lib/page-context.ts). */
  kind: string;
  /** Fields proposed together (a job's model). */
  groups?: readonly PlainGroup[];
  /** The entry it changes, when it is one entry's: an arc's id, a ticket's number, a name. */
  entry?: string;
  fields: readonly PlainField[];
  /** Every change of this form is proposed, including free text. */
  proposeOnly?: boolean;
}

/** What one call did: the values the form holds now, what was set, what is proposed; or why nothing was. */
export type Filled = { ok: true; values: Record<string, string>; set: string[]; proposed: Record<string, string> } | { ok: false; problems: string[] };

const SWITCH = ["on", "off"] as const;

/** Match textarea line endings and strip invisible controls from proposed values. */
const proposalValue = (value: string): string => value.replace(/\r\n?/g, "\n").replace(/[\p{Default_Ignorable_Code_Point}\x00-\x08\x0b-\x1f\x7f-\x9f]/gu, "");

/** The day a YYYY-MM-DD names, written back: another text for a day that does not exist (the 30th of February). */
function dayOf(value: string): string | undefined {
  const at = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(at) ? undefined : new Date(at).toISOString().slice(0, 10);
}

/** Whether the Writer may put a value straight into this field: free text a form declares direct, or the safe way. */
export function setsDirectly(form: PlainForm, field: PlainField, value: string, saved: string): boolean {
  if (form.proposeOnly) return false;
  if (field.direct && field.type === "text") return true;
  return Boolean(field.safe?.(value, saved));
}

/** The JSON Schema of one field's argument. */
function schemaOf(form: PlainForm, field: PlainField): Record<string, unknown> {
  const how = form.proposeOnly || !(field.direct && field.type === "text") ? ` (${field.safe && !form.proposeOnly ? "proposed, unless it goes the safe way" : "proposed to the person, not set"})` : "";
  const about = { description: `${field.label}${how}` };
  switch (field.type) {
    case "choice":
      return { type: "string", enum: (field.choices ?? []).map((c) => c.value), description: `${about.description}: ${(field.choices ?? []).map((c) => `${c.value} (${c.label})`).join(", ")}` };
    case "switch":
      return { type: "string", enum: SWITCH, ...about };
    case "number":
      return { type: "string", pattern: "^-?\\d+$|^$", description: `${about.description}: a whole number${field.min !== undefined ? ` from ${field.min}` : ""}${field.max !== undefined ? ` to ${field.max}` : ""}; empty for the default` };
    case "date":
      return { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$|^$", description: `${about.description}: a date as YYYY-MM-DD, or empty` };
    default:
      return { type: "string", ...(field.max ? { maxLength: field.max } : {}), ...about };
  }
}

/** The tool of a plain form: its arguments are the form's fields, as the page says them. */
export function fillTool(form: PlainForm): FormTool {
  return {
    name: FILL,
    description: form.proposeOnly
      ? "Proposes values for the form the person has open. Nothing changes until they press Use. Give only the fields to change."
      : "Fills the form the person has open, with the checks a typed value goes through. It saves nothing: the person reads the form and saves it. Only values the form allows to be set directly go into the draft. Proposed values are shown beside the saved values and the form keeps its value until the person presses Use. Give only the fields to change.",
    parameters: { type: "object", properties: Object.fromEntries(form.fields.map((f) => [f.name, schemaOf(form, f)])), additionalProperties: false },
  };
}

/** Why a value cannot go into a field, by the field's own shape; undefined when it can. */
function shapeProblem(field: PlainField, value: string): string | undefined {
  switch (field.type) {
    case "choice":
      return (field.choices ?? []).some((c) => c.value === value) ? undefined : `${field.label} is one of ${(field.choices ?? []).map((c) => c.value).join(", ")}`;
    case "switch":
      return (SWITCH as readonly string[]).includes(value) ? undefined : `${field.label} is on or off`;
    case "number": {
      if (value === "") return undefined;
      if (!/^-?\d+$/.test(value)) return `${field.label} is a whole number`;
      const n = Number(value);
      if (field.min !== undefined && n < field.min) return `${field.label} is at least ${field.min}`;
      if (field.max !== undefined && n > field.max) return `${field.label} is at most ${field.max}`;
      return undefined;
    }
    case "date":
      return value === "" || (/^\d{4}-\d{2}-\d{2}$/.test(value) && dayOf(value) === value) ? undefined : `${field.label} is a date as YYYY-MM-DD`;
    default:
      return field.max !== undefined && value.length > field.max ? `${field.label} is at most ${field.max} characters` : undefined;
  }
}

/**
 * One call of `fill_form` on the form as it is (`now`), judged against what is saved (`saved`): the values it would
 * hold, or every problem and nothing set. Only a value `setsDirectly` allows goes into the form; every other goes to
 * `proposed`, and the form keeps its value.
 */
export function fill(form: PlainForm, now: Readonly<Record<string, string>>, saved: Readonly<Record<string, string>>, args: unknown): Filled {
  const given = typeof args === "object" && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
  const problems: string[] = [];
  const next: Record<string, string> = { ...now };
  const set: string[] = [];
  const proposed: Record<string, string> = {};
  const byName = new Map(form.fields.map((f) => [f.name, f]));
  for (const [name, raw] of Object.entries(given)) {
    const field = byName.get(name);
    if (!field) {
      problems.push(`${name} is not a field of this form: its fields are ${form.fields.map((f) => f.name).join(", ")}`);
      continue;
    }
    const supplied = typeof raw === "boolean" ? (raw ? "on" : "off") : typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw : undefined;
    if (supplied === undefined) {
      problems.push(`${field.label} is text`);
      continue;
    }
    const direct = setsDirectly(form, field, supplied, saved[name] ?? "");
    const value = direct ? supplied : proposalValue(supplied);
    const wrong = shapeProblem(field, value);
    if (wrong) {
      problems.push(wrong);
      continue;
    }
    if (direct) {
      next[name] = value;
      set.push(name);
    } else proposed[name] = value;
  }
  // the page's own checks: of what is set, with the form as it would be; of the proposals, as if they were all used
  for (const name of set) {
    const wrong = byName.get(name)?.problem?.(next[name] ?? "", next);
    if (wrong) problems.push(wrong);
  }
  const used = { ...next, ...proposed };
  for (const [name, value] of Object.entries(proposed)) {
    const wrong = byName.get(name)?.problem?.(value, used);
    if (wrong) problems.push(wrong);
  }
  // and each proposal of fields proposed together, whole: what the group holds once it is used, whichever of its
  // fields were given (a job's provider is checked when only its model is proposed)
  for (const group of form.groups ?? []) {
    const mine = Object.fromEntries(Object.entries(proposed).filter(([name]) => group.fields.includes(name)));
    if (!Object.keys(mine).length) continue;
    const wrong = group.problem?.(used, next, mine);
    if (wrong) problems.push(wrong);
  }
  if (!Object.keys(given).length) problems.push("Nothing was given: name the fields to change");
  return problems.length ? { ok: false, problems: [...new Set(problems)] } : { ok: true, values: next, set, proposed };
}

/** What a field's value is called: a choice's label, or a saved value the Writer never proposes. */
export function fieldWords(field: PlainField | undefined, value: string): string {
  if (!value) return "(empty)";
  return field?.choices?.find((c) => c.value === value)?.label ?? field?.shown?.[value] ?? value;
}

/** A field's value as the Writer reads it. */
function valueWords(field: PlainField, value: string): string {
  if (!value) return "(empty)";
  const words = fieldWords(field, value);
  return words === value ? value : `${value} (${words})`;
}

/** The form read back: a line for each field. */
export function readBack(form: PlainForm, values: Readonly<Record<string, string>>): string[] {
  return form.fields.map((f) => `- ${f.name}: ${f.readAs ?? valueWords(f, values[f.name] ?? "")}`);
}

/** A problem as a clause of the one sentence a refusal is: no full stop of its own, and none between its parts. */
const clause = (problem: string): string => problem.trim().replace(/[.!?]+$/, "").replace(/[.!?]+\s+/g, "; ");

/** A refusal the Writer reads: one sentence, with every problem in it. */
export const refusal = (problems: readonly string[]): string => `Refused, nothing was set in the form: ${problems.map(clause).join("; ")}; fix it and set it again.`;

/** What the Writer reads of a call: what was set and proposed, and the form read back; or, in one sentence, why nothing was set. */
export function fillAnswer(form: PlainForm, filled: Filled): string {
  if (!filled.ok) return refusal(filled.problems);
  const proposed = Object.keys(filled.proposed);
  const parts = [
    proposed.length ? `Page proposal: ${JSON.stringify({ form: form.kind, entry: form.entry, values: filled.proposed })}` : "",
    filled.set.length ? `Set in the form: ${filled.set.join(", ")}.` : "",
    proposed.length ? `Shown to the person as a proposal beside the saved value, not set: ${proposed.join(", ")}. The form keeps its value until they press Use.` : "",
    "The form now:",
    ...readBack(form, filled.values),
  ];
  return parts.filter(Boolean).join("\n");
}

/** The fields of the form as the Studio service is told them (`form.fields`): each value as text. */
export const shownFields = (form: PlainForm, values: Readonly<Record<string, string>>): Record<string, string> => Object.fromEntries(form.fields.map((f) => [f.name, f.readAs ?? values[f.name] ?? ""]));

// What the Writer did in a form, as the page holds it (components/page-form.tsx keeps it in React state; the rules are
// here, so that they are tested as they are). A proposal is one group's (a job's provider, model and effort together),
// shown with one Use and one Dismiss. It remembers what its fields held and what was saved when it was made: a person's
// edit or a save of those fields since makes it stale, and it is dropped with a line saying so. Use checks it again,
// whole, against the form and what is saved at that moment, and takes every field of it or none.

/** One proposal: the values of one group's fields, and what those fields held and what was saved when it was made. */
export interface Proposal {
  /** The conversation that proposed these values, even if another one is now open. */
  conversation?: string;
  values: Record<string, string>;
  held: Record<string, string>;
  saved: Record<string, string>;
}

export interface FormMarks {
  /** What the Writer set and nobody changed since, by field: the value it set and the one it replaced. */
  set: Record<string, { value: string; was: string }>;
  /** What the Writer proposed and nobody used or dismissed, by group. */
  proposals: Record<string, Proposal>;
  /** A proposal dropped, by group: why, in a line the person reads. */
  dropped: Record<string, string>;
}

export const NO_MARKS: FormMarks = { set: {}, proposals: {}, dropped: {} };

/** The group a field is proposed in: its form's group, or the field alone. */
export function groupOf(form: PlainForm, field: string): PlainGroup {
  return form.groups?.find((g) => g.fields.includes(field)) ?? { name: field, label: form.fields.find((f) => f.name === field)?.label ?? field, fields: [field] };
}

const pick = (values: Readonly<Record<string, string>>, fields: readonly string[]): Record<string, string> => Object.fromEntries(fields.map((f) => [f, values[f] ?? ""]));
const same = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean => Object.keys(a).every((k) => a[k] === b[k]);

/**
 * A call of `fill_form` that went through: what it set is marked (with what it replaced), and what it proposed becomes
 * one proposal per group, in place of that group's earlier one. `before`: the form's values before the call.
 */
export function marked(marks: FormMarks, form: PlainForm, before: Readonly<Record<string, string>>, saved: Readonly<Record<string, string>>, filled: Filled, conversation?: string): FormMarks {
  if (!filled.ok) return marks;
  const set = { ...marks.set, ...Object.fromEntries(filled.set.map((name) => [name, { value: filled.values[name] ?? "", was: marks.set[name]?.was ?? before[name] ?? "" }])) };
  const proposals = { ...marks.proposals };
  const dropped = { ...marks.dropped };
  const groups = new Map<string, PlainGroup>();
  for (const name of Object.keys(filled.proposed)) {
    const g = groupOf(form, name);
    groups.set(g.name, g);
  }
  for (const g of groups.values()) {
    proposals[g.name] = { ...(conversation ? { conversation } : {}), values: Object.fromEntries(Object.entries(filled.proposed).filter(([n]) => g.fields.includes(n))), held: pick(filled.values, g.fields), saved: pick(saved, g.fields) };
    delete dropped[g.name];
  }
  return { set, proposals, dropped };
}

/** The line a person reads when a proposal is dropped because its fields were changed or saved since. */
export const staleWords = (label: string): string => `The Writer's proposal for ${label} was dropped: it was changed or saved since it was proposed.`;

/**
 * The marks as the form is now: a set value the person changed since loses its mark, and a proposal whose fields were
 * edited or saved since it was made is dropped with a line saying so. The same marks when nothing changed.
 */
export function freshMarks(marks: FormMarks, form: PlainForm, now: Readonly<Record<string, string>>, saved: Readonly<Record<string, string>>): FormMarks {
  const stale = Object.entries(marks.proposals).filter(([, p]) => {
    const fields = Object.keys(p.held);
    return !same(p.held, pick(now, fields)) || !same(p.saved, pick(saved, fields));
  });
  const unmarked = Object.keys(marks.set).filter((name) => now[name] !== marks.set[name]?.value);
  if (!stale.length && !unmarked.length) return marks;
  const proposals = { ...marks.proposals };
  const dropped = { ...marks.dropped };
  for (const [name, p] of stale) {
    delete proposals[name];
    dropped[name] = staleWords(groupOf(form, Object.keys(p.values)[0] ?? name).label);
  }
  const set = Object.fromEntries(Object.entries(marks.set).filter(([name]) => !unmarked.includes(name)));
  return { set, proposals, dropped };
}

/**
 * The person pressed Use on a group's proposal. It is checked again, whole, against the form and what is saved now,
 * with the form as the page draws it now (its providers, its keys): taken whole (`use`, every field of it), or dropped
 * with a line saying why. Nothing else changes.
 */
export function takeProposal(marks: FormMarks, form: PlainForm, now: Readonly<Record<string, string>>, saved: Readonly<Record<string, string>>, group: string): { marks: FormMarks; use?: Record<string, string> } {
  const p = marks.proposals[group];
  if (!p) return { marks };
  const { [group]: _, ...proposals } = marks.proposals;
  const label = groupOf(form, Object.keys(p.values)[0] ?? group).label;
  const fields = Object.keys(p.held);
  if (!same(p.held, pick(now, fields)) || !same(p.saved, pick(saved, fields))) return { marks: { ...marks, proposals, dropped: { ...marks.dropped, [group]: staleWords(label) } } };
  const again = fill(form, now, saved, p.values);
  if (!again.ok) return { marks: { ...marks, proposals, dropped: { ...marks.dropped, [group]: `The Writer's proposal for ${label} was dropped: ${again.problems.map(clause).join("; ")}.` } } };
  return { marks: { ...marks, proposals }, use: { ...p.values } };
}

/** The person pressed Dismiss on a group's proposal, or on the line of one dropped. */
export function dismissProposal(marks: FormMarks, group: string): FormMarks {
  const { [group]: _p, ...proposals } = marks.proposals;
  const { [group]: _d, ...dropped } = marks.dropped;
  return { ...marks, proposals, dropped };
}

/** The person pressed Undo on a value the Writer set: the value it replaced, to put back, and the mark gone. */
export function undoSet(marks: FormMarks, field: string): { marks: FormMarks; was?: string } {
  const s = marks.set[field];
  if (!s) return { marks };
  const { [field]: _, ...set } = marks.set;
  return { marks: { ...marks, set }, was: s.was };
}
