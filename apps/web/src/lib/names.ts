// The Names and Tells pages' rules: who may use a name and what was decided about a tell, in plain
// words. No imports, so it is tested as it is (packages/web/names.test.ts).

/** Who may use a name: the list the service knows (packages/core/route.ts). */
export const ACCESS = ["everyone", "staff", "list"] as const;
export type Access = (typeof ACCESS)[number];

export const ACCESS_WORDS: Record<Access, { label: string; means: string }> = {
  everyone: { label: "Everyone", means: "Any player's tell is taken. Nothing is asked of the game." },
  staff: { label: "The server's team", means: "Only a character whose account is in the game's own admin table. The game is asked, and what it cannot confirm is refused." },
  list: { label: "The characters you name", means: "Only the characters on this name's list." },
};

export const accessWords = (access: string) => ACCESS_WORDS[(ACCESS as readonly string[]).includes(access) ? (access as Access) : "everyone"];

/**
 * Why a name is kept and answers nothing in game: it is bound to a mode no name in game is answered with any more.
 * The Writer works in the web application only (#327): the update switched such a name off and kept it. Undefined for
 * any other name.
 */
export function keptNote(name: { name: string; mode: string }, modes: ReadonlyArray<{ name: string; inside?: boolean }>): string | undefined {
  const mode = modes.find((m) => m.name === name.mode);
  if (!mode || mode.inside) return undefined;
  if (name.mode === "author")
    return `The Writer works in the web application only and is not reached from the game, so ${name.name} was switched off and kept: its notes, prompt versions and conversations can still be read. The team writes lore, stories, arcs and the roadmap in the Writers' room, and tries a draft story in game with "Rehearse it in game" on its page under Server lore. Give ${name.name} to another agent, or remove it.`;
  return `${name.name} belongs to an agent that answers nobody in game: it answers nothing. Give it to another agent, or remove it.`;
}

/**
 * Whether the game hands a tell for a name over to this service (#510). The game's chat server hands over only the names
 * its own chat configuration lists (on SWG Source `[ChatServer] agentChatName`), which this service cannot read. It knows
 * two things: the names its setting chatNames says the game lists, and the names a tell has come for. `seen`: a tell for
 * it came, so the game hands it over; `listed`: chatNames has it and no tell came yet; `unlisted`: chatNames does not
 * have it, and the game may never hand over a tell for it.
 */
export type Forwarded = "seen" | "listed" | "unlisted";

/** What the service cannot know, said once wherever names are given (#510). */
export const FORWARDING_UNKNOWN =
  "This service cannot read the game's chat configuration: the game hands over tells only for the names it lists there (on SWG Source [ChatServer] agentChatName). The service knows the names its setting chatNames says the game lists, and the names a tell has come for.";

const lowered = (names: readonly string[]) => names.map((n) => n.trim().toLowerCase());

export function forwardedOf(name: string, chatNames: readonly string[], heard: Readonly<Record<string, string>> = {}): Forwarded {
  const n = name.trim().toLowerCase();
  if (heard[n] !== undefined) return "seen";
  return lowered(chatNames).includes(n) ? "listed" : "unlisted";
}

export const FORWARDED_WORDS: Record<Forwarded, string> = {
  seen: "the game has handed over a tell for it",
  listed: "chatNames lists it, and no tell for it has come yet",
  unlisted: "not in chatNames: the game may not hand over a tell for it. List it in the game's chat configuration and in chatNames",
};

/** Each of these names with whether the game hands it over, in one line: "gm: the game has handed over a tell for it. …". */
export const forwardedLine = (names: readonly string[], chatNames: readonly string[], heard: Readonly<Record<string, string>> = {}): string =>
  names.map((n) => `${n}: ${FORWARDED_WORDS[forwardedOf(n, chatNames, heard)]}.`).join(" ");

/**
 * The name the first-run setup offers an agent (#510): the product's (gm, support) when chatNames lists it, else the
 * first name chatNames lists that no name has yet, with a note that says why. `taken`: the names the server has.
 */
export function offeredName(suggested: string, chatNames: readonly string[], taken: readonly string[]): { name: string; note?: string } {
  const has = (list: readonly string[], n: string) => lowered(list).includes(n.trim().toLowerCase());
  if (!suggested || has(chatNames, suggested)) return { name: suggested };
  const free = chatNames.find((n) => !has(taken, n));
  const add = `To use ${suggested}, list it in the game's chat configuration (on SWG Source [ChatServer] agentChatName) and in this service's chatNames.`;
  if (free) return { name: free, note: `${suggested} is not among the names chatNames says the game hands over (${chatNames.join(", ")}), so ${free} is offered. ${add}` };
  return { name: suggested, note: `${suggested} is not among the names chatNames says the game hands over${chatNames.length ? ` (${chatNames.join(", ")})` : ""}: a tell to it may never arrive. ${add}` };
}

/** What a tell to a Game Master name may start (#326). */
export const STARTS = ["stories", "words"] as const;
export type Starts = (typeof STARTS)[number];

export const STARTS_WORDS: Record<Starts, { label: string; means: string }> = {
  stories: { label: "Stories and quests too", means: "A tell may start everything the Game Master does: a quest in the player's journal, a scene, their part of an arc. The game's events wake this name too." },
  words: {
    label: "Words only",
    means: "A tell gets words and nothing else: a recap of the player's story, a letter, what an item is called, the news. The service gives such a turn only the tools of words, so it cannot start a quest or change the game, whatever it is asked. The game's events do not wake it.",
  },
};

export const startsWords = (starts: string) => STARTS_WORDS[starts === "words" ? "words" : "stories"];

/** Whether a name is switched on, as a list's select reads it. */
export const nameOnWords = (on: boolean): string => (on ? "switched on" : "switched off");

/** Whether a name answers, as a list's select reads it. */
export const nameAnswersWords = (answers: boolean): string => (answers ? "answers" : "waiting for a person");

/** What a names list's text filter looks in. */
export const nameFindText = (name: { name: string; greeting: string; access: string; characters: readonly string[]; level?: number }): string =>
  `${name.name} ${name.greeting} ${accessText(name)} ${accessWords(name.access).label}`;

/** Who may use this name, as one phrase: "everyone", "the server's team", "kira and tobin". */
export function accessText(name: { access: string; characters: readonly string[]; level?: number }): string {
  if (name.access === "staff") return name.level ? `the server's team, admin level ${name.level} and above` : "the server's team";
  if (name.access !== "list") return "everyone";
  const who = name.characters;
  if (!who.length) return "nobody (its list is empty)";
  return who.length === 1 ? (who[0] as string) : `${who.slice(0, -1).join(", ")} and ${who[who.length - 1]}`;
}

/**
 * Why the ruleset refuses every tell to this name, kept from before it was chosen (the service refuses them,
 * reason ruleset); undefined when it does not.
 */
export function rulesetNote(name: { access: string; mode: string }, mode: { title: string; forStaff?: boolean } | undefined, rules: { forSelf?: "nobody" | "team" | "everyone"; adminLevel?: "yes" | "no" } = {}): string | undefined {
  if (mode?.forStaff && rules.forSelf === "nobody") return `Refused under this server's ruleset: the ${mode.title} does nothing but requests, and the ruleset lets nobody ask for things for themselves. Every tell to this name is refused, and its sender told why.`;
  if (mode?.forStaff && rules.forSelf === "team" && name.access === "everyone") return `Refused under this server's ruleset: it lets the team alone ask the ${mode.title} for things for themselves, and this name is for everyone.`;
  if (!mode?.forStaff && rules.adminLevel === "no" && name.access !== "everyone") return "Refused under this server's ruleset: every name is for everyone, and this one is the team's alone.";
  return undefined;
}

/** Why a tell was refused, for a person. */
export const REASON_WORDS: Record<string, string> = {
  no_name: "No such name",
  off: "The name is switched off",
  not_allowed: "The sender may not use this name",
  waiting: "The name waits for a person to choose its mode and save it",
  self: "Sent by one of the names themselves",
  empty: "No text",
  ruleset: "This server's ruleset does not allow it",
  external: "Sent to an agent that is not in the game: the sender was told where it is reached",
};

/** Whether a routed tell went to a name this application answers (the service's note says so); not a tell recorded before every name was answered here. */
export const answeredHere = (tell: { decision: string; note?: string }): boolean => tell.decision === "routed" && (tell.note ?? "").endsWith("answered here");

/** What was decided about a tell, in a few words: "To Support, answered here", "Refused: no such name"; "Would go to Support (support)" for one recorded before every name was answered here. */
export function decisionText(tell: { decision: string; reason: string; name?: string; mode?: string; note?: string }): string {
  if (answeredHere(tell)) return `To ${tell.name ?? "a name"}, answered here`;
  if (tell.decision === "routed") return `Would go to ${tell.name ?? "a name"}${tell.mode ? ` (${tell.mode})` : ""}`;
  const why = REASON_WORDS[tell.reason] ?? tell.reason;
  return `Refused: ${why.charAt(0).toLowerCase()}${why.slice(1)}`;
}

/** What the service does with the inbox, from its setting `tellIntake`. */
export function intakeText(intake: string): string {
  if (intake === "off") return "This application does not read the game's tells.";
  return "This application reads the game's tells, answers each name with its agent, and records where each tell went. A player who is refused is told why, at most once in ten minutes.";
}

/** What a name kept from before every name was answered here (issue #229) is, and what a person does about it. */
export const waitingText = (name: { name: string }) =>
  `${name.name} was answered outside this application before an update. Nothing answers it now: its tells are recorded and refused without a word, and the game's events start nothing for it, until a person chooses its agent and saves it.`;

/** One sentence about every such name, for the top of the Agents page and the Now page; undefined when there is none. */
export function waitingNamesText(names: ReadonlyArray<{ name: string; answers: boolean }>): string | undefined {
  const waiting = names.filter((n) => !n.answers).map((n) => n.name);
  if (!waiting.length) return undefined;
  const which = waiting.length === 1 ? `The name ${waiting[0]} was` : `The names ${waiting.slice(0, -1).join(", ")} and ${waiting[waiting.length - 1]} were`;
  return `${which} answered outside this application before an update, and nothing answers ${waiting.length === 1 ? "it" : "them"} now. A person must choose an agent for each on the Agents page and save it: then this application answers it. Nothing starts answering by itself.`;
}

/** A limit kept in cents, as a person reads it: 25 → "$0.25", 300 → "$3.00". */
export const centsAsDollars = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** The limits of a name's turns, as the form asks for them. */
export const LIMIT_WORDS: ReadonlyArray<{ key: "seconds" | "calls" | "tokens" | "perDay" | "dayTokens" | "eventsPerDay" | "cost" | "dayCost" | "keepTurns" | "summariseAfter" | "idleHours" | "keepDays"; label: string; means: string; min: number; max: number }> = [
  { key: "seconds", label: "Seconds for one answer", means: "Longer, and the answer is stopped: the player is told it took too long.", min: 30, max: 900 },
  { key: "calls", label: "Tool calls in one answer", means: "The next call is refused, and the answer ends.", min: 1, max: 100 },
  { key: "tokens", label: "Tokens in one answer", means: "What the model is sent fresh and what it writes. What it reads again from the provider's cache (the prompt and the tools, with every request) is not counted here: it is shown beside each turn, and the tool calls and the cents hold it. Over it, the answer ends.", min: 10_000, max: 2_000_000 },
  { key: "perDay", label: "Answers for one player in a day", means: "After that the player is told to come back tomorrow, or to ask a person.", min: 1, max: 500 },
  { key: "dayTokens", label: "Tokens of this name in a day", means: "Counted as for one answer: sent fresh and written, not read from the cache. 0: no limit. Over it, the name is not available until midnight UTC.", min: 0, max: 100_000_000 },
  { key: "eventsPerDay", label: "Turns the game's events start in a day", means: "A line heard in a scene, a finished quest, a returning player, a decision. 0: events start none. After that, events start nothing until midnight UTC.", min: 0, max: 1000 },
  { key: "cost", label: "Cents one answer may cost", means: "0: no limit. An answer over it ends. A model with no known price cannot be held to it: then every answer is refused before it starts, and this page says so.", min: 0, max: 10_000 },
  { key: "dayCost", label: "Cents this name may cost in a day", means: "0: no limit. Over it the name is not available until midnight UTC, and events start nothing. A model with no known price cannot be held to it: then every answer is refused before it starts, and this page says so.", min: 0, max: 1_000_000 },
  { key: "keepTurns", label: "Turns of a conversation kept word for word", means: "A player's newest turns with this name, never summarised. Fewer than the next one.", min: 1, max: 30 },
  { key: "summariseAfter", label: "Summarise a conversation after", means: "When it holds more turns than this, everything older than the kept turns becomes one summary the model writes (one more model call).", min: 2, max: 100 },
  { key: "idleHours", label: "Hours away before a summary", means: "A player back after longer: every earlier turn is summarised before the answer, and the greeting is sent again. 0: never.", min: 0, max: 720 },
  { key: "keepDays", label: "Days a conversation is kept", means: "A conversation nobody used for longer is forgotten: deleted, as a person can on the character's page. At most 30.", min: 1, max: 30 },
];

/**
 * The limits of a name's turns as its row lists them (#468): a few short lines, each with a tick, and a cross where
 * the game's events start nothing. In place of one long sentence; the row's form shows each number when it is open.
 * `events`: the name's agent takes the game's events. `kinds`: the events a name may choose, where the server has any.
 */
export function nameLimitLines(
  name: { on: boolean; events?: string[]; limits: { seconds: number; calls: number; tokens?: number; perDay: number; dayTokens?: number; eventsPerDay?: number; cost?: number; dayCost?: number; keepTurns: number; summariseAfter: number; idleHours?: number; keepDays: number } },
  o: { events?: boolean; kinds?: ReadonlyArray<{ kind: string; label: string }> } = {},
): Array<{ text: string; key: string; mark: "yes" | "no" }> {
  const l = name.limits;
  // a number an older service did not send is read as 0, never a fault of the page
  const n = (x: number | undefined) => (x ?? 0).toLocaleString("en");
  const lines: Array<{ text: string; key: string; mark: "yes" | "no" }> = [];
  const answer = [`${n(l.seconds)} seconds`, `${n(l.calls)} tool calls`, ...(l.tokens ? [`${n(l.tokens)} tokens`] : []), ...(l.cost ? [centsAsDollars(l.cost)] : [])];
  lines.push({ key: "answer", mark: "yes", text: `One answer: at most ${answer.join(", ")}.` });
  lines.push({ key: "player", mark: "yes", text: `One player: ${n(l.perDay)} answers in a day.` });
  const day = [...(l.dayTokens ? [`${n(l.dayTokens)} tokens`] : []), ...(l.dayCost ? [centsAsDollars(l.dayCost)] : [])];
  if (day.length) lines.push({ key: "day", mark: "yes", text: `The name in a day: at most ${day.join(" and ")}.` });
  if (o.events) {
    const chosen = (name.events ?? []).map((e) => o.kinds?.find((k) => k.kind === e)?.label.toLowerCase() ?? e);
    if (!l.eventsPerDay) lines.push({ key: "events", mark: "no", text: "The game's events start no turn (0 in a day)." });
    else if (o.kinds?.length && !chosen.length) lines.push({ key: "events", mark: "no", text: "The game's events start no turn: none is chosen." });
    else
      lines.push({
        key: "events",
        mark: "yes",
        text: `The game's events${chosen.length ? ` (${chosen.join(", ")})` : ""}: at most ${n(l.eventsPerDay)} turns in a day, while its agent is on${name.on ? "" : "; switched off for players' tells, events still reach it"}.`,
      });
  }
  lines.push({
    key: "conversation",
    mark: "yes",
    text: `A conversation: its newest ${n(l.keepTurns)} turns word for word, the older ones summarised past ${n(l.summariseAfter)} turns${l.idleHours ? ` or after ${n(l.idleHours)} hours away` : ""}; forgotten after ${n(l.keepDays)} days unused.`,
  });
  return lines;
}

/**
 * Why a name's cents limits cannot be applied (#288): the model that answers players here has no price in
 * the Studio service's list, so the runner refuses every turn of the name before it starts. Undefined: they hold, or
 * there is no cents limit, or the model is not known.
 */
export function unpricedLimitText(limits: { cost?: number; dayCost?: number }, model: { provider: string; model: string; priced?: boolean } | undefined): string | undefined {
  if (!model || model.priced !== false || !((limits.cost ?? 0) > 0 || (limits.dayCost ?? 0) > 0)) return undefined;
  return `Its cents limits cannot be applied: the model that answers players here, ${model.provider} ${model.model}, has no price in this application's list, so every turn of this name is refused before it starts. Choose a model with a price for its agent, under Model on its tab of the Agents page, or set its cents to 0.`;
}

/** What started a turn, for a person: a tell, or an event of the game (issue #211). */
/**
 * A turn's tokens as the Turns page says them (issue #140): what its limit counts (sent fresh, and written), and what
 * it read from the provider's cache beside it. Empty when the runner reported none.
 */
export function turnTokensText(t: { tokensIn?: number; tokensOut?: number; tokensCached?: number }): string {
  if (t.tokensIn === undefined && t.tokensOut === undefined) return "";
  const n = (x: number | undefined) => (x ?? 0).toLocaleString("en");
  const cached = t.tokensCached ? `; ${n(t.tokensCached)} more read from the cache, not counted` : "";
  return `${n((t.tokensIn ?? 0) + (t.tokensOut ?? 0))} tokens counted (${n(t.tokensIn)} in, ${n(t.tokensOut)} out${cached})`;
}

export const TURN_KIND_WORDS: Record<string, { label: string; wrote: string }> = {
  tell: { label: "a tell", wrote: "They wrote" },
  scene: { label: "what a scene sensed", wrote: "What happened" },
  quest: { label: "a quest or a find", wrote: "What happened" },
  story: { label: "a returning player", wrote: "What happened" },
  answer: { label: "an answer in a window", wrote: "What happened" },
  decided: { label: "a person's decision", wrote: "What happened" },
  game: { label: "an event of the game", wrote: "What happened" },
};
export const turnKindWords = (kind: string) => TURN_KIND_WORDS[kind] ?? { label: kind, wrote: "What started it" };

/** What a turn's state means, for a person. */
export const TURN_STATE_WORDS: Record<string, { label: string; means: string }> = {
  queued: { label: "Waiting", means: "Waiting for the runner, or for the player's turn before it to end." },
  running: { label: "Running", means: "The model is working on it now. Stop ends it at once." },
  done: { label: "Answered", means: "The model answered, and the answer was sent to the player." },
  undelivered: { label: "Not delivered", means: "The model answered, but the answer could not be sent. It is kept here, and not sent later." },
  expired: { label: "Expired", means: "Nothing ran it within ten minutes: is the Studio service's runner up, and the mode's agent on?" },
  timed_out: { label: "Too long", means: "It ran out of time, and was stopped." },
  over_limit: { label: "Over a limit", means: "It made too many tool calls or used too many tokens, and was stopped." },
  failed: { label: "Failed", means: "The model or its key could not be used, or the model answered nothing." },
  stopped: { label: "Stopped", means: "A person, the stop switch, or switching its agent off stopped it." },
  interrupted: { label: "Interrupted", means: "The service stopped while it ran. It is not run again: it may have changed the game." },
};

/**
 * A turn whose answer said it did or would do something, and that made no call that does it (#383): the runner marks it
 * with this start of its why (`UNKEPT_WHY` in packages/core/turns.ts), and the page marks it and filters on it.
 */
export const UNKEPT = {
  filter: "unkept",
  why: "said it would act, made no call",
  label: "Said it would act, made no call",
  means: "Its answer said something was done, or was being done, and the turn made no call that does it. Asked once more, it made no call either: the player was sent what it said then, or, when it promised again, a plain line that nothing was done.",
} as const;

/** Did this turn's answer say it would act with no call behind it? */
export const unkeptTurn = (t: { why?: string | null }) => typeof t.why === "string" && t.why.startsWith(UNKEPT.why);

export const turnStateWords = (state: string) => TURN_STATE_WORDS[state] ?? { label: state, means: "" };

/** The name players type after /tell, as typed or proposed in the form. */
export function tellNameProblem(name: string): string | undefined {
  if (!name.trim()) return "Give the name players type after /tell.";
  if (!/^[A-Za-z][A-Za-z0-9'-]{1,39}$/.test(name.trim())) return "A name is one word of 2 to 40 letters, digits, ' or -, starting with a letter.";
  return undefined;
}

/**
 * What stops this form from being saved, as a sentence; undefined when nothing does. The service
 * checks again (packages/core/route.ts): this is so the person hears it before they press Save.
 */
export function nameProblem(
  form: { name: string; mode: string; access: string; characters: string; level?: string },
  modes: ReadonlyArray<{ name: string; title: string; everyTool: boolean; inside?: boolean; forStaff?: boolean }>,
  rules: { forSelf?: "nobody" | "team" | "everyone"; adminLevel?: "yes" | "no" } = {},
): string | undefined {
  const name = tellNameProblem(form.name);
  if (name) return name;
  const mode = modes.find((m) => m.name === form.mode);
  if (!mode) return "Choose the mode this name is bound to.";
  if (mode.everyTool && form.access === "everyone") return `The ${mode.title} mode holds every tool, and a player's words must never reach it: choose the server's team or a list of characters, or another mode.`;
  if (mode.forStaff && (rules.forSelf ?? "team") === "nobody") return `The ${mode.title} does nothing but requests, and this server's ruleset lets nobody ask for things for themselves (the Rules page): choose another agent, or change the ruleset first.`;
  if (mode.forStaff && (rules.forSelf ?? "team") === "team" && form.access === "everyone") return `The ${mode.title} gives the one who asks what they ask for, so any player could ask it for credits, and this server's ruleset lets the team alone ask for things for themselves: choose the server's team or a list of characters, or let everyone ask on the Rules page.`;
  if (!mode.forStaff && rules.adminLevel === "no" && form.access !== "everyone") return "Under this server's ruleset every name is for everyone: a name for the team would give the team a way players do not have.";
  if (form.access === "staff" && form.level !== undefined && form.level.trim() !== "" && !/^(?:\d|[1-9]\d|100)$/.test(form.level.trim())) return "The admin level is a whole number from 0 (any admin) to 100.";
  if (form.access === "list" && !form.characters.trim()) return "Name at least one character who may use it.";
  if (!mode.inside) return `This application cannot answer a name in the ${mode.title} mode: choose a mode it can answer.`;
  return undefined;
}
