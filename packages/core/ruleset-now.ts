/**
 * The ruleset as the store holds it (issue #322): read for every call that asks, saved by a person on
 * the Rules page, recorded in the activity log. The rules themselves are ruleset.ts; this file is
 * the store's side of them, the same for every driver.
 */
import { sharedStore, type Store } from "./store.js";
import {
  ALWAYS_HELD,
  builderFits,
  changeLine,
  lineOf,
  linesOf,
  OFFICIAL,
  planRuleset,
  PRESETS,
  RULESET_WORDS,
  RULESETS,
  rulesetFrom,
  SWITCH_GROUPS,
  SWITCHES,
  SWITCH_IDS,
  type Preset,
  type RuleLine,
  type RulesetChange,
  type RulesetConfig,
  type RulesetNow,
  type RulesetPlan,
  type SwitchId,
} from "./ruleset.js";

/** What the ruleset reads of a driver's settings. */
export interface RulesetSettings {
  /** `SWG_MCP_RULESET`, or `ruleset` in the settings file. */
  ruleset?: RulesetConfig["ruleset"];
  /** `rules` in the settings file: Custom's switches. */
  rules?: RulesetConfig["rules"];
  databaseUrl?: string;
  storyFile?: string;
}

const storeOf = (settings: RulesetSettings): Promise<Store> => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings);

const SESSION_RULESET_KEY = "conversation.ruleset";

const configOf = (settings: RulesetSettings): RulesetConfig => ({ ...(settings.ruleset ? { ruleset: settings.ruleset } : {}), ...(settings.rules ? { rules: settings.rules } : {}) });

const sessionRuleset = (ruleset: RulesetNow["ruleset"], switches: RulesetNow["switches"]): string =>
  JSON.stringify([ruleset, ...SWITCH_IDS.map((id) => switches[id])]);

/** Reconcile kept conversations before the runner or tell intake starts. */
export async function reconcileSessionRuleset(store: Store, settings: RulesetSettings): Promise<void> {
  await store.saveRules((saved) => {
    const { ruleset, switches } = rulesetFrom(saved, configOf(settings));
    const value = sessionRuleset(ruleset, switches);
    const changed = saved[SESSION_RULESET_KEY]?.value !== value;
    return { writes: changed ? [[SESSION_RULESET_KEY, value]] : [], changed, result: undefined };
  }, "service", new Date().toISOString());
}

/** The ruleset as it stands now. When the store cannot be read, the strictest stands: Official. */
export async function rulesetNow(settings: RulesetSettings): Promise<RulesetNow> {
  try {
    return rulesetFrom(await (await storeOf(settings)).settings(), configOf(settings));
  } catch {
    return { ruleset: "official", switches: OFFICIAL, from: "unset" };
  }
}

/** The Rules page's view of the ruleset: each profile with what it allows and refuses, and every switch with its words, its value now, and what each profile sets. */
export interface WebRuleset {
  ruleset: RulesetNow["ruleset"];
  from: RulesetNow["from"];
  by?: string;
  at?: string;
  configured?: RulesetNow["ruleset"];
  /** What this server's driver says about the ruleset on it: on Core3, that the Game master is its only agent in game and does nothing but requests. */
  notes?: string[];
  /** Whether the game's character builder fits the ruleset as it stands (#511): Home warns about one that is on only where it does not. */
  builderFits: boolean;
  /**
   * The profiles. `means`: the kind of server it is for, in one line; `builder`: whether the character builder fits it.
   * `lines`: what it allows (a tick) and refuses (a cross), one for each switch, from the values it sets; Custom has
   * none. `holds`: on Personal, the loosest, what no profile lifts.
   */
  rulesets: Array<{ id: RulesetNow["ruleset"]; label: string; means: string; builder: string; lines: RuleLine[]; holds?: string[] }>;
  /** The headings the switches stand under, in the page's order. */
  groups: Array<{ id: string; title: string }>;
  switches: Array<{
    id: SwitchId;
    title: string;
    group: string;
    what: string;
    whenRefused: string;
    heldWhere: string;
    held: boolean;
    value: string;
    /** Strictest first. `allowed` and `line`: the value's tick or cross and its phrase. */
    values: Array<{ value: string; label: string; means: string; allowed: boolean; line: string }>;
    /** The value each profile but Custom sets. */
    sets: Record<Preset, string>;
  }>;
}

export function webRuleset(now: RulesetNow, notes: readonly string[] = []): WebRuleset {
  return {
    ...(notes.length ? { notes: [...notes] } : {}),
    ruleset: now.ruleset,
    from: now.from,
    ...(now.by ? { by: now.by } : {}),
    ...(now.at ? { at: now.at } : {}),
    ...(now.configured ? { configured: now.configured } : {}),
    builderFits: builderFits(now.switches),
    rulesets: RULESETS.map((id) => ({ id, ...RULESET_WORDS[id], lines: id === "custom" ? [] : linesOf(PRESETS[id]), ...(id === "personal" ? { holds: [...ALWAYS_HELD] } : {}) })),
    groups: SWITCH_GROUPS.map((g) => ({ ...g })),
    switches: SWITCHES.map((s) => ({
      id: s.id,
      title: s.title,
      group: s.group,
      what: s.what,
      whenRefused: s.whenRefused,
      heldWhere: s.heldWhere,
      held: s.held,
      value: now.switches[s.id],
      values: s.values.map((v) => {
        const line = lineOf(s.id, v.value);
        return { value: v.value, label: v.label, means: v.means, allowed: line.allowed, line: line.text };
      }),
      sets: { official: PRESETS.official[s.id], personal: PRESETS.personal[s.id], testing: PRESETS.testing[s.id] },
    })),
  };
}

/** The ruleset as the Rules page shows it. */
export const rulesetView = async (settings: RulesetSettings, notes: readonly string[] = []): Promise<WebRuleset> => webRuleset(await rulesetNow(settings), notes);

/** What a change would do, checked against the ruleset as it stands; throws RulesetProblem. */
export async function rulesetPlan(settings: RulesetSettings, change: RulesetChange): Promise<RulesetPlan> {
  return planRuleset(await rulesetNow(settings), change, configOf(settings));
}

/**
 * Save a person's change: the setting rows, with who and when, and one line in the activity log
 * (tool `ruleset`, client `web`). The password, when the change loosens the server, was asked
 * before this is called (packages/web/api.ts).
 */
export async function saveRuleset(settings: RulesetSettings, change: RulesetChange, by: string, now: string, notes: readonly string[] = []): Promise<{ view: WebRuleset; line: string }> {
  const s = await storeOf(settings);
  const line = await s.saveRules((saved) => {
    const before = rulesetFrom(saved, configOf(settings));
    const plan = planRuleset(before, change, configOf(settings));
    const value = sessionRuleset(plan.ruleset, plan.after);
    const changed = value !== sessionRuleset(before.ruleset, before.switches);
    return { writes: [...plan.writes, [SESSION_RULESET_KEY, value]], changed, result: changeLine(before, plan) };
  }, by, now);
  await s.recordCall({ ts: now, role: by, client: "web", tool: "ruleset", args: JSON.stringify(change), result: line, isError: false, ms: 0 });
  return { view: await rulesetView(settings, notes), line };
}
