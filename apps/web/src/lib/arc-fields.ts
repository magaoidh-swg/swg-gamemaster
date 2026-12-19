// An arc's structured fields as the pages hold them: a phase, what it pays, what it puts into the world, how the
// arc can end. No React and no imports, so the form's change functions (form-changes.ts) and their tests can read
// them; lib/api.ts gives them on to the pages.

export const REWARD_KINDS = ["credits", "static_item", "xp", "buff", "loot"] as const;

/** What a phase pays everyone who took part in it. */
export interface ArcReward {
  kind: (typeof REWARD_KINDS)[number];
  name?: string;
  count?: number;
  /** loot (#392): the level its table is rolled at; left out, each character's level when it is paid. */
  level?: number;
}

export const WORLD_KINDS = ["npc", "object", "gcw", "weather", "lair"] as const;
/** The game's four weathers, by name (a world change of kind weather). */
export const WORLD_WEATHERS = ["clear", "mild", "heavy", "severe"] as const;

/** Something a phase puts into the world while it runs. Fields by kind: see world. */
export interface WorldSpec {
  kind: (typeof WORLD_KINDS)[number];
  planet?: string;
  /** lair: a lair type, a table of the game's datatables/npc_lair/; its creatures spawn at `level`. */
  lair?: string;
  /** weather: the planet's weather while the change stands. */
  weather?: (typeof WORLD_WEATHERS)[number];
  x?: number;
  z?: number;
  yaw?: number;
  name?: string;
  mobile?: string;
  cast?: string;
  count?: number;
  radius?: number;
  level?: number;
  attackable?: boolean;
  respawn?: number;
  wander?: boolean;
  listens?: boolean;
  /** Answers players by itself, with the model chosen under Settings. */
  answers?: boolean;
  about?: string;
  /** npc: offers one of the phase's stories to whoever says the word near it (#500). */
  offers?: { story: string; word: string };
  mood?: string;
  template?: string;
  region?: string;
  side?: "imperial" | "rebel";
  points?: number;
}

export interface ArcPhase {
  title: string;
  text: string;
  days?: number;
  count?: number;
  counts?: string;
  rewards?: ArcReward[];
  world?: WorldSpec[];
  /** The phase does not end on its count before this many days. */
  atLeastDays?: number;
  /** The last phase of an arc that names outcomes: the outcome it gives when its days run out, and when its count is reached. */
  onTime?: string;
  onCount?: string;
  /** The phase ends when a resource type is gone or has days left or fewer (#172), or when a side holds a war region (#499). */
  until?: { kind: "resource"; type: string; planet?: string; days?: number } | { kind: "war"; region: string; side: "imperial" | "rebel"; share?: number };
  /** The last phase of an arc that names outcomes: the outcome it gives when it ends on its until. */
  onFact?: string;
  /** The approved playable stories of the lore that belong to the phase, by id (#497). */
  stories?: string[];
  /** "story": each character's first finished story of the phase counts one, by rule. */
  countBy?: "story";
}

/** One way an arc can end. */
export interface ArcOutcome {
  id: string;
  label: string;
}
