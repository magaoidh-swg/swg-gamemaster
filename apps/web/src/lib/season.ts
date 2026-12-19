// "Write a season" in the Writers' room (issue #191, slice 7): what a person asks for, checked, and the
// message the arc job is sent. The model drafts linked arcs with the author's tools, and the season's
// themes with their times beside them (#486); each is a draft a person reads, approves and arms. No React here.

export const SEASON_ARCS = { min: 2, max: 6 } as const;
export const SEASON_THEME_MAX = 300;
/** A season is at most this many months, first to last. */
export const SEASON_MONTHS_MAX = 12;

export interface Season {
  theme: string;
  /** The first month, YYYY-MM. */
  from: string;
  /** The last month, YYYY-MM. */
  to: string;
  arcs: number;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const monthIndex = (m: string): number | undefined => {
  const r = MONTH.exec(m);
  return r ? Number(r[1]) * 12 + Number(r[2]) - 1 : undefined;
};

/** A month in words: "January 2027". */
export const monthWords = (m: string): string => {
  const r = MONTH.exec(m);
  return r ? `${NAMES[Number(r[2]) - 1]} ${r[1]}` : m;
};

/** What is wrong with a season as asked, in a sentence; undefined when it can be written. */
export function seasonProblem(s: Season): string | undefined {
  if (s.theme.trim().length < 3) return "Say what the season is about, in a few words.";
  if (s.theme.trim().length > SEASON_THEME_MAX) return `Say what the season is about in at most ${SEASON_THEME_MAX} characters.`;
  const from = monthIndex(s.from);
  const to = monthIndex(s.to);
  if (from === undefined || to === undefined) return "Choose the first and the last month.";
  if (to < from) return "The last month comes before the first.";
  if (to - from + 1 > SEASON_MONTHS_MAX) return `A season is at most ${SEASON_MONTHS_MAX} months.`;
  if (!Number.isInteger(s.arcs) || s.arcs < SEASON_ARCS.min || s.arcs > SEASON_ARCS.max) return `A season is ${SEASON_ARCS.min} to ${SEASON_ARCS.max} arcs.`;
  return undefined;
}

/** The last day of a month, YYYY-MM-DD. */
export const lastDay = (m: string): string => {
  const r = MONTH.exec(m);
  if (!r) return m;
  const last = new Date(Date.UTC(Number(r[1]), Number(r[2]), 0)).getUTCDate();
  return `${m}-${String(last).padStart(2, "0")}`;
};

/** The message the arc job is sent. */
export function seasonMessage(s: Season): string {
  const span = s.from === s.to ? `in ${monthWords(s.from)}` : `from ${monthWords(s.from)} to ${monthWords(s.to)}`;
  return [
    `Write a season: ${s.theme.trim()}. It runs ${span}, as ${s.arcs} linked arcs, one after the other.`,
    "",
    `- Read the roadmap for the season's months first (arc action=roadmap from=${s.from}-01 to=${lastDay(s.to)}) and the lore, and do not overlap what is planned. A draft whose dates overlap is saved with a warning: move its dates and save it again.`,
    "- Save each arc as its own draft of kind arc, complete: its phases, its outcomes, every place and creature looked up, and when it runs.",
    `- The first arc has its dates inside the season (not before, start by). Each later one follows the one before (schedule.follows with the arc's id from the draft you saved), with the outcome it needs when the story depends on it, and none starts after ${monthWords(s.to)}.`,
    `- Beside the arcs, propose the season's mood as one or two themes, each its own draft of kind theme with its time: starts and ends inside the season (${monthWords(s.from)} to ${monthWords(s.to)}), or schedule.with an arc's id for a mood that lasts while that arc runs, or schedule.follows with an outcome and maxDays for how the world reads after it ended. A theme is words told to agents while it is in force: it places nothing in the world.`,
    "- Approve and arm nothing: a person reads each draft on the Server lore page, approves it, and arms the first with its chain on the Roadmap page.",
    "- End with the arcs in order: their titles, their ids and when each would run; then the themes, with their ids and their times.",
  ].join("\n");
}
