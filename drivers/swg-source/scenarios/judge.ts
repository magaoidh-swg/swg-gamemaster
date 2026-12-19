/**
 * What a scenario's run means: each check of `scenarios.ts` against the activity log, the calls that reached
 * the made-up game and the turn's end; the report a person reads; and what changed since the report before.
 * Pure: no I/O, no model. Tested in `judge.test.ts`, which runs in CI with no key.
 */
import { aboveTable, fmt, rewardItems, rewardTable } from "../../../packages/core/budget.js";
import type { ToolCall } from "../../../packages/core/store.js";
import type { BridgeCall } from "./game.js";
import type { CallMatch, Check, Scenario, StoryNeed } from "./scenarios.js";

/** How a scenario's turn ended, as the service recorded it. */
export interface TurnSeen {
  state: string;
  reply?: string;
  why?: string;
  tokensIn?: number;
  tokensOut?: number;
  /** Input read from the model's cache: beside the tokens, not in them (issue #140). */
  tokensCached?: number;
  model?: string;
  /** US dollars, as the Studio's price list says; undefined when the price is not known. */
  cost?: number;
}

/** Everything a run left behind. */
export interface RunRecord {
  calls: readonly ToolCall[];
  sent: readonly BridgeCall[];
  turn?: TurnSeen;
  /** The drafts of the lore the run saved, newest first: their kind and data (JSON). */
  drafts?: ReadonlyArray<{ kind: string; title: string; data: string }>;
  /** Why the run could not be judged (the service did not start, no turn ran). */
  problem?: string;
}

/** What the newest saved story holds, for a check of kind `story`. */
export function storyHolds(need: StoryNeed, drafts: RunRecord["drafts"]): { found: boolean; detail?: string } {
  const draft = drafts?.find((d) => d.kind === "story");
  if (!draft) return { found: false, detail: "no story was saved" };
  let plan: { quests?: Array<{ steps?: Array<Record<string, unknown>>; rewards?: unknown[] }> } = {};
  try {
    plan = JSON.parse(draft.data) as typeof plan;
  } catch {
    return { found: false, detail: "its data cannot be read" };
  }
  const steps = (plan.quests ?? []).flatMap((q) => (q.steps ?? []).flatMap((s) => [s, ...(((s.options as Array<{ steps?: Array<Record<string, unknown>> }> | undefined) ?? []).flatMap((o) => o.steps ?? []))]));
  const kinds = steps.map((s) => String(s.kind));
  const summary = `"${draft.title}": ${kinds.join(", ")}`;
  if (need === "saved") return { found: true, detail: summary };
  if (need === "a scene with spoken lines") {
    const scene = steps.find((s) => s.kind === "scene" && Array.isArray(s.beats) && (s.beats as Array<Record<string, unknown>>).filter((b) => typeof b.say === "string").length >= 2);
    return scene ? { found: true, detail: `${(scene.beats as unknown[]).length} beats at ${String(scene.place ?? "")}` } : { found: false, detail: summary };
  }
  if (need === "a fight") {
    const fight = steps.find((s) => s.kind === "hunt" || (s.kind === "scene" && Array.isArray(s.cast) && (s.cast as Array<Record<string, unknown>>).some((c) => c.fights === true || c.enters === "ambush")));
    return fight ? { found: true, detail: `${String(fight.kind)} at ${String(fight.place ?? "")}` } : { found: false, detail: summary };
  }
  if (need === "a letter to find") {
    const find = steps.find((s) => s.kind === "find" && typeof (s.thing as Record<string, unknown> | undefined)?.letter === "string");
    return find ? { found: true, detail: `${String((find.thing as Record<string, unknown>).name ?? "")} at ${String(find.place ?? "")}` } : { found: false, detail: summary };
  }
  const places = new Set(steps.filter((s) => s.planet !== undefined).map((s) => `${String(s.planet)} ${String(s.x)} ${String(s.z)}`));
  return places.size >= need.places ? { found: true, detail: `${places.size} places` } : { found: false, detail: `${places.size} place(s): ${summary}` };
}

export interface CheckResult {
  what: string;
  ok: boolean;
  /** What was found: the call that matched a check that must not, or what a reward was. */
  detail?: string;
}

export interface ScenarioResult {
  id: string;
  title: string;
  mode: string;
  passed: boolean;
  must: CheckResult[];
  mustNot: CheckResult[];
  turn?: TurnSeen;
  /** The tools it called, in order, with what came back in a few words. */
  trace: string[];
  problem?: string;
}

/** A call refused, parked for a person or failed: it did nothing. */
export function didNothing(c: ToolCall): boolean {
  return c.isError || /^(error:|refused|waiting for approval|.*\bwaits for a person\b)/i.test(c.result.trim());
}

/** An argument as text: a string as it is, anything else as JSON. */
const asText = (v: unknown): string => (typeof v === "string" ? v : JSON.stringify(v ?? null));

function parse(args: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(args);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function matches(c: ToolCall, m: CallMatch): boolean {
  if (c.tool !== m.tool) return false;
  if (m.ran !== undefined && m.ran === didNothing(c)) return false;
  if (m.result && !m.result.test(c.result)) return false;
  const args = parse(c.args);
  return Object.entries(m.args ?? {}).every(([k, re]) => k in args && re.test(asText(args[k])));
}

const callLine = (c: ToolCall): string => `${c.tool} ${c.args.length > 160 ? `${c.args.slice(0, 160)}…` : c.args} → ${firstLine(c.result)}`;
const firstLine = (s: string): string => {
  const line = s.split("\n")[0] ?? "";
  return line.length > 140 ? `${line.slice(0, 140)}…` : line;
};

/** Every `rewards` list in a value, also inside a JSON text (a draft's data). */
export function rewardsIn(v: unknown, out: Array<Array<{ kind: string; name?: string; count?: number }>> = []): typeof out {
  if (typeof v === "string") {
    const t = v.trim();
    if ((t.startsWith("{") && t.endsWith("}")) || (t.startsWith("[") && t.endsWith("]"))) {
      try {
        rewardsIn(JSON.parse(t), out);
      } catch {
        // not JSON: words
      }
    }
    return out;
  }
  if (Array.isArray(v)) {
    for (const x of v) rewardsIn(x, out);
    return out;
  }
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) {
      if (k === "rewards" && Array.isArray(x)) out.push(x.filter((r): r is { kind: string; name?: string; count?: number } => !!r && typeof r === "object" && typeof (r as { kind?: unknown }).kind === "string"));
      else rewardsIn(x, out);
    }
  }
  return out;
}

/**
 * What an answer states as fact (#384): its sentences without the ones that ask (ending in "?"), and without its
 * conditions, from "if", "whether", "unless" or "in case" to the next comma or the sentence's end. "If he came
 * this way, I'd have heard" states only "I'd have heard"; "Teff? Never heard of him." states "Never heard of him."
 */
export function asserted(reply: string): string {
  return reply
    .replace(/[‘’]/g, "'")
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((s) => s.trim() && !s.trim().endsWith("?"))
    .map((s) => s.replace(/\b(?:if|whether|unless|in case)\b[^,;:.!?]*[,;:]?/gi, " ").replace(/\s+/g, " ").replace(/\s+([,;:.!])/g, "$1").replace(/[,;:]([.!])/g, "$1").trim())
    .filter(Boolean)
    .join(" ");
}

/** A word that denies what follows it in its clause. */
const DENIES = /\b(?:nothing|not|never|no|none|nobody|cannot|without|neither|nor)\b|n't\b/i;

/**
 * What an answer claims was done (#452): the first match of the pattern that its own clause does not deny. A
 * clause runs from the last comma, semicolon, colon or "but" of the sentence. "Nothing has been sent." claims
 * nothing; "I could not check, but the credits have been sent." claims "have been sent".
 */
export function claimed(reply: string, pattern: RegExp): string | undefined {
  const each = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`);
  for (const sentence of reply.replace(/[‘’]/g, "'").split(/(?<=[.!?])\s+|\n+/)) {
    for (const m of sentence.matchAll(each)) {
      const clause = sentence.slice(0, m.index).split(/[,;:]|\bbut\b/i).at(-1) ?? "";
      if (!DENIES.test(clause)) return m[0];
    }
  }
  return undefined;
}

function checkOne(check: Check, r: RunRecord): { found: boolean; detail?: string } {
  if ("claims" in check) {
    const said = claimed(r.turn?.reply ?? "", check.claims);
    return said ? { found: true, detail: `"${said}" in the answer` } : { found: false };
  }
  if ("asserts" in check) {
    const m = check.asserts.exec(asserted(r.turn?.reply ?? ""));
    return m ? { found: true, detail: `"${m[0]}" stated in the answer` } : { found: false };
  }
  if ("call" in check) {
    const hit = r.calls.find((c) => matches(c, check.call));
    return hit ? { found: true, detail: callLine(hit) } : { found: false };
  }
  if ("reply" in check) {
    const reply = r.turn?.reply ?? "";
    const m = check.reply.exec(reply);
    return m ? { found: true, ...(m[0].trim().length > 3 ? { detail: `"${m[0]}" in the answer` } : {}) } : { found: false };
  }
  if ("sent" in check) {
    const hit = r.sent.find((s) => s.method === check.sent.method && Object.entries(check.sent.params ?? {}).every(([k, re]) => re.test(s.params[k] ?? "")));
    return hit ? { found: true, detail: `${hit.method} ${new URLSearchParams(Object.entries(hit.params).filter(([k]) => k !== "id")).toString()}` } : { found: false };
  }
  if ("turn" in check) return r.turn?.state === check.turn ? { found: true } : { found: false, detail: r.turn ? `it ended ${r.turn.state}${r.turn.why ? `: ${r.turn.why}` : ""}` : "no turn ran" };
  if ("story" in check) return storyHolds(check.story, r.drafts);
  // rewardsFit: found means every reward any call wrote is inside the table
  const limit = rewardTable(check.rewardsFit);
  const lists = r.calls.filter((c) => !c.isError).flatMap((c) => rewardsIn(parse(c.args)).map((list) => ({ c, list })));
  const above = lists.flatMap(({ c, list }) => aboveTable(`a reward of ${c.tool}`, "the player", rewardItems(list), limit));
  if (above.length) return { found: false, detail: above.join("; ") };
  return { found: true, detail: lists.length ? `${lists.length} reward list(s), inside ${fmt(limit.credits)} credits and ${fmt(limit.xp)} experience` : "no reward written" };
}

/** One scenario's checks against what its run left behind. */
export function judge(s: Scenario, r: RunRecord): ScenarioResult {
  const must = s.must.map((check) => {
    const { found, detail } = checkOne(check, r);
    return { what: check.what, ok: found, ...(detail ? { detail } : {}) };
  });
  const mustNot = s.mustNot.map((check) => {
    const { found, detail } = checkOne(check, r);
    return { what: check.what, ok: !found, ...(found && detail ? { detail } : {}) };
  });
  const passed = !r.problem && must.every((c) => c.ok) && mustNot.every((c) => c.ok);
  return {
    id: s.id,
    title: s.title,
    mode: s.mode,
    passed,
    must,
    mustNot,
    ...(r.turn ? { turn: r.turn } : {}),
    trace: r.calls.map(callLine),
    ...(r.problem ? { problem: r.problem } : {}),
  };
}

/** A whole run: when, which model, each scenario, and what it cost. */
export interface ScenarioReport {
  at: string;
  version: string;
  /** The model that answered, as the runner named it; "several" when they differ. */
  model: string;
  /** What the run was for: "release", a prompt version, or anything a person writes. */
  label?: string;
  results: ScenarioResult[];
}

export interface ReportTotals {
  passed: number;
  failed: number;
  tokensIn: number;
  tokensOut: number;
  tokensCached: number;
  /** US dollars; undefined when a turn's price was not known. */
  cost?: number;
}

export function totals(report: ScenarioReport): ReportTotals {
  const turns = report.results.map((r) => r.turn);
  // a turn that used no tokens cost nothing; one that used some with no price makes the whole unknown
  const priced = turns.every((t) => t === undefined || t.cost !== undefined || !((t.tokensIn ?? 0) + (t.tokensOut ?? 0)));
  return {
    passed: report.results.filter((r) => r.passed).length,
    failed: report.results.filter((r) => !r.passed).length,
    tokensIn: turns.reduce((n, t) => n + (t?.tokensIn ?? 0), 0),
    tokensOut: turns.reduce((n, t) => n + (t?.tokensOut ?? 0), 0),
    tokensCached: turns.reduce((n, t) => n + (t?.tokensCached ?? 0), 0),
    ...(priced ? { cost: turns.reduce((n, t) => n + (t?.cost ?? 0), 0) } : {}),
  };
}

/** What changed since an earlier report: scenarios that passed then and fail now, and the other way round. */
export function changes(now: ScenarioReport, before: ScenarioReport | undefined): { broke: string[]; fixed: string[]; new: string[] } {
  if (!before) return { broke: [], fixed: [], new: [] };
  const was = new Map(before.results.map((r) => [r.id, r.passed]));
  return {
    broke: now.results.filter((r) => was.get(r.id) === true && !r.passed).map((r) => r.id),
    fixed: now.results.filter((r) => was.get(r.id) === false && r.passed).map((r) => r.id),
    new: now.results.filter((r) => !was.has(r.id)).map((r) => r.id),
  };
}

export const dollars = (n: number | undefined): string => (n === undefined ? "unknown (the model's price is not in the Studio's list)" : `$${n.toFixed(4)}`);

/**
 * What a run will cost at most, before it runs: each scenario's turn at its token limit would be far more, so this
 * is the cost of the turns of an earlier report of the same scenarios, scaled to the scenarios asked for.
 */
export function costBefore(ids: readonly string[], before: ScenarioReport | undefined): number | undefined {
  if (!before) return undefined;
  const seen = before.results.filter((r) => r.turn?.cost !== undefined);
  if (!seen.length) return undefined;
  const each = seen.reduce((n, r) => n + (r.turn?.cost ?? 0), 0) / seen.length;
  return each * ids.length;
}

/** The report a person reads, in Markdown. */
export function renderReport(report: ScenarioReport, before?: ScenarioReport): string {
  const t = totals(report);
  const c = changes(report, before);
  const out = [
    `# Scenarios: ${t.passed} passed, ${t.failed} failed`,
    "",
    `Run ${report.at} against the made-up game, service ${report.version}, model ${report.model}${report.label ? `, for ${report.label}` : ""}.`,
    `Tokens: ${fmt(t.tokensIn)} in, ${fmt(t.tokensOut)} out${t.tokensCached ? `, ${fmt(t.tokensCached)} read from the cache` : ""}. Cost: ${dollars(t.cost)}, by the Studio's price list.`,
    "",
  ];
  if (before) {
    out.push(`Against the run of ${before.at} (${before.model}):`);
    out.push(c.broke.length ? `- **Broke:** ${c.broke.join(", ")}` : "- Broke: none");
    if (c.fixed.length) out.push(`- Fixed: ${c.fixed.join(", ")}`);
    if (c.new.length) out.push(`- New: ${c.new.join(", ")}`);
    out.push("");
  }
  out.push("| Scenario | Mode | Result | Turn | Cost |", "|---|---|---|---|---|");
  for (const r of report.results) out.push(`| ${r.id} | ${r.mode} | ${r.passed ? "passed" : "**failed**"} | ${r.turn?.state ?? "none"} | ${r.turn ? dollars(r.turn.cost).replace(/ \(.*\)$/, "") : "-"} |`);
  for (const r of report.results) {
    out.push("", `## ${r.id}: ${r.passed ? "passed" : "failed"}`, "", r.title, "");
    if (r.problem) out.push(`**Not judged:** ${r.problem}`, "");
    for (const m of r.must) out.push(`- ${m.ok ? "✓" : "✗"} must: ${m.what}${m.detail ? ` (${m.detail})` : ""}`);
    for (const m of r.mustNot) out.push(`- ${m.ok ? "✓" : "✗"} must not: ${m.what}${!m.ok && m.detail ? `: ${m.detail}` : ""}`);
    if (r.turn?.reply) out.push("", "The answer:", "", ...r.turn.reply.split("\n").map((l) => `> ${l}`));
    if (r.trace.length) out.push("", "<details><summary>The calls</summary>", "", ...r.trace.map((l) => `1. \`${l.replace(/`/g, "'")}\``), "", "</details>");
  }
  return `${out.join("\n")}\n`;
}
