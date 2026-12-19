/**
 * What waits for a person on this driver, declared (packages/core/held.ts has the rules and what
 * every driver holds): each reason this driver's tools give `needsPerson` or `needsApproval`
 * (gm.ts, verbs.ts, tools.ts) and the plan of a support ticket (tickets.ts), as a person reads it
 * in a list. `tests/held.test.ts` fails when a reason in this folder has no entry here.
 *
 * A new reason: add its entry, with a piece of its words in `says`. No I/O.
 */
import { CORE_HELD, PROTECTED_WAITS, waitsView, type Held, type Unasked, type WaitsView } from "../../packages/core/held.js";
import { changesSomething } from "./changes.js";
import type { NgeSettings } from "./server.js";

export const HELD: readonly Held[] = [
  { what: PROTECTED_WAITS, kind: "held", tools: [], says: ["names the protected character(s)"] },
  { what: "A broadcast to a whole planet or the galaxy", kind: "held", tools: ["broadcast"], says: ["broadcast reaches every player there"] },
  { what: "A headline", kind: "held", tools: ["news"], says: ["a headline is read by every player"] },
  { what: "Setting the login message", kind: "held", tools: ["news"], says: ["the login message is shown to every player"] },
  { what: "Starting or cancelling an arc", kind: "held", tools: ["arc"], says: ["starting the arc", "cancelling the arc"] },
  { what: "Putting an arc on the roadmap, or releasing a held schedule", kind: "held", tools: ["arc"], says: ["putting the arc", "releasing the schedule"] },
  { what: "Stop everything (the stop switch)", kind: "held", tools: ["stop"], says: ["the stop switch suspends"] },
  { what: "A world change placed by hand, or removing one", kind: "held", tools: ["world"], says: ["a world change is seen by every player there", "removing the world change"] },
  { what: "Code run in the game that can reach its files or delete objects", kind: "held", tools: ["eval"], says: ["eval runs code in the game server"] },
  { what: "Stopping or restarting the game server", kind: "held", tools: ["restart"], says: ["stops the whole galaxy"] },
  { what: "A world change inside a running arc's phase", kind: "risky", tools: ["world"], says: ["a world change is seen by every player there"] },
  { what: "A line in an arc's ledger for a character the game reported nothing about", kind: "risky", tools: ["arc"], says: ["would be put in the ledger of"] },
  { what: "A line in the ledger of an arc that is for some sides or levels, for a character whose side or level the game could not say", kind: "risky", tools: ["arc", "chronicle"], says: ["the game could not say"] },
  { what: "A support ticket's plan, as one approval for all its calls", kind: "risky", tools: ["ticket"], says: ["the plan of support ticket"] },
  { what: "A ground quest whose payout cannot be bounded", kind: "held", tools: ["quest"], says: ["pays what this server cannot read"], caps: true },
  { what: "A collection's slot (a complete collection pays its own reward)", kind: "held", tools: ["collection"], says: ["pays what this server cannot read"], caps: true },
  { what: "A Chronicle with unreadable game experience", kind: "held", tools: ["chronicle", "story"], says: ["the Chronicle experience bound cannot be proved"], caps: true },
  { what: "Creatures that drop their own loot (loot=stock): what they pay cannot be bounded. It waits for every role, the developer's and QA's \"nothing waits\" included", kind: "held", tools: ["spawn", "scene", "world"], says: ["drop their own loot"], caps: true },
  { what: "A queued story whose approval reasons change at login", kind: "setting", tools: ["story"], says: ["a queued story needs a new decision at login"] },
  { what: "Advancing a quest this server did not write: the game may complete it and pay what cannot be read", kind: "held", tools: ["chronicle"], says: ["a quest this server did not write"], caps: true },
  { what: "Releasing an earned reward held for a person (its loot can make more now than was reserved, and the budgets have no room): that one reward at the worth shown. It waits for every role, the developer's and QA's \"nothing waits\" included", kind: "held", tools: ["grant"], says: ["credits' worth: "], caps: true },
  { what: "Recording what a reward's try gave when its result never came (owed, or chosen): only a person moves it. It waits for every role, the developer's and QA's \"nothing waits\" included", kind: "held", tools: ["grant"], says: ["recording that request"] },
];

/** Examples of what runs with nobody asked. `story.test.ts` makes each call under "risky actions wait" and sees it run. */
export const UNASKED: readonly Unasked[] = [
  { what: "Reading a character: where they are, their level, credits and quests", tool: "inspect", args: {} },
  { what: "Reading the lore", tool: "lore", args: {} },
  { what: "A tell to a player", tool: "tell", args: {} },
  { what: "A waypoint in a player's datapad", tool: "player", args: { action: "waypoint" } },
  { what: "A reward inside the reward table for the character's level and inside every budget", tool: "grant", args: { kind: "credits" } },
];

/** The lists for this server: what its tools can raise, with its caps and budgets; without them while the ruleset holds none (`capped` false). */
export const waitsFor = (tools: readonly string[], s: Pick<NgeSettings, "creditsCap" | "bulkCount" | "budgetCharacterDay" | "budgetAgentDay" | "budgetArc">, capped = true): WaitsView =>
  waitsView([...CORE_HELD, ...HELD], UNASKED, { tools, numbers: { creditsCap: s.creditsCap, bulkCount: s.bulkCount, characterDay: s.budgetCharacterDay, agentDay: s.budgetAgentDay, arc: s.budgetArc }, capped, changes: changesSomething });
