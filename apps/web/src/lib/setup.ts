// The first-run setup's steps, without React (#329): what is true on this server for each, and which
// are done. Tested as it is (packages/web/setup.test.ts). The service decides when the setup is
// offered (packages/core/setup.ts); this says what each step shows.

export type StepId = "game" | "rules" | "key" | "names" | "tell";

export interface SetupFacts {
  /** What the service could say about the game: the bridge's own words, or why it could not ask. Undefined: not read yet. */
  game?: { ok: boolean; text: string };
  /** Where the ruleset came from: unset until a person or the configuration chose one. */
  rulesetFrom?: string;
  ruleset?: string;
  /** The Studio service's providers: whether one has a key or an address it needs; undefined when the Studio service does not answer. */
  providers?: ReadonlyArray<{ id: string; label: string; has_key: boolean; needs_key: boolean; needs_url: boolean; base_url: string | null }>;
  /** The names of the server, with the agent each is bound to. */
  names: ReadonlyArray<{ name: string; mode: string; on: boolean; answers: boolean }>;
  /** The names the game forwards to this service. */
  chatNames: readonly string[];
  /** The newest turns: one that ended done means an agent answered a tell. */
  turns: ReadonlyArray<{ name: string; state: string }>;
}

export interface Step {
  id: StepId;
  title: string;
  done: boolean;
  /** What is true now, in one sentence. */
  now: string;
}

/** A provider that can be used: its key, or its address for one that needs only that. */
const usable = (p: NonNullable<SetupFacts["providers"]>[number]) => (p.needs_key ? p.has_key : !p.needs_url || Boolean(p.base_url));

export function setupSteps(f: SetupFacts): Step[] {
  const forwarded = new Set(f.chatNames.map((name) => name.toLowerCase()));
  const answered = f.names.filter((n) => n.on && n.answers && forwarded.has(n.name.toLowerCase()));
  const keyed = f.providers?.filter(usable) ?? [];
  const told = f.turns.find((t) => t.state === "done");
  return [
    {
      id: "game",
      title: "Connect the game",
      done: f.game?.ok === true,
      now: f.game ? f.game.text : "Asking the game…",
    },
    {
      id: "rules",
      title: "Choose a ruleset",
      done: f.rulesetFrom !== undefined && f.rulesetFrom !== "unset",
      now: f.rulesetFrom === undefined ? "This server has no ruleset to choose." : f.rulesetFrom === "unset" ? "No ruleset is chosen yet: until one is, this server is held to Official, the strictest. Keep Official, or choose another." : `This server's ruleset is ${f.ruleset ?? "chosen"}.`,
    },
    {
      id: "key",
      title: "Add a model's key",
      done: keyed.length > 0,
      now: f.providers === undefined ? "The Studio service is not answering: no model can be set up until it does." : keyed.length ? `A model can be reached through ${keyed.map((p) => p.label).join(" and ")}.` : "No provider has a key yet: no agent can answer a player.",
    },
    {
      id: "names",
      title: "Name the agents in game",
      done: answered.length > 0,
      now: answered.length ? `Players can write to ${answered.map((n) => n.name).join(", ")}.` : "No agent has a name in game yet: a tell reaches nobody.",
    },
    {
      id: "tell",
      title: "A first tell",
      done: told !== undefined,
      now: told ? `${told.name} answered a tell.` : answered.length ? `In game, a test character writes /tell ${answered[0]?.name} hello: the answer shows here.` : "Once an agent has a name, a tell to it is answered here.",
    },
  ];
}

/** What the overview (/api/overview) says of the game: as much of it as step 1 reads. */
export interface GameOverview {
  driver?: string;
  tools?: number;
  /** The driver's own check of the game: who is online, or "unavailable: <why>". Unset when no game is set. */
  online?: string;
  /** What the game's GM bridge said it is; null from a driver with a bridge that did not answer, unset from one with none. */
  bridge?: object | null;
  error?: string;
}

const UNAVAILABLE = "unavailable: ";
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * Step 1 from the overview (#364): done only when the game answered, its GM bridge (the overview's bridge) or, for a
 * driver with no bridge, the driver's own check (online). Otherwise why it cannot be reached. `bridgeText`: the bridge's
 * own words, for one that answered.
 */
export function gameStep(o: GameOverview, bridgeText?: string): { ok: boolean; text: string } {
  if (o.error) return { ok: false, text: sentence(`This application cannot reach the game: ${o.error}`) };
  if (o.bridge) return { ok: true, text: sentence(`The game answers. ${bridgeText ?? "Its GM bridge said what it is"}`) };
  if (o.online?.startsWith(UNAVAILABLE)) return { ok: false, text: sentence(`This application cannot reach the game: ${o.online.slice(UNAVAILABLE.length)}`) };
  if (o.online === undefined) return { ok: false, text: "This application has no game to ask: the game's container is not set in its configuration." };
  // what online says is not repeated: on some drivers it lists characters with their accounts and addresses
  if (o.bridge === null) return { ok: false, text: "The game's server runs, but its GM bridge does not answer: install the bridge, or check that it is compiled and loaded." };
  return { ok: true, text: "The game answers: this application reads who is online." };
}

/** The step to open first: the first that is not done; none when all are. */
export const nextStep = (steps: readonly Step[]): StepId | undefined => steps.find((s) => !s.done)?.id;

/**
 * The names the setup offers each agent (decision 13.1, #510): players reach the Game Master by /tell gm and Support by
 * /tell support. staff is Core3's Game Master.
 */
export const SUGGESTED_NAMES: Readonly<Record<string, string>> = { support: "support", gamemaster: "gm", staff: "gm" };
