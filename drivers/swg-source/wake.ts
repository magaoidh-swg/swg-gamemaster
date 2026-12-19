/**
 * What of the game's events starts a turn of this application's own agents (issue #211). The
 * service reads the bridge's event file itself (server.ts); after each read it hands the new events
 * here, and each one worth waking an agent for becomes a `Wake`: a turn of the game master (a scene's
 * actors sensed something a player did, a quest it wrote ended, something it placed was found), or of the turn that opened a window the player answered.
 * The turn desk (turns.ts) decides whether it starts a turn: a name answered here for that mode, its
 * agent on, the name's limits for the day.
 *
 * The rules (docs/design/game-master.md, "What a tells channel must do"): only what a player caused, one turn for
 * each player and scene per read, at most six moments, nothing for a lane whose turn runs (it reads
 * the scene itself), nothing from before the service started reading, and characters that answer by
 * themselves wake nobody.
 *
 * `wakesOf` is pure but for the lookups it is handed (which quests, props and questions are ours).
 */
import { createHash } from "node:crypto";
import type { Store } from "../../packages/core/store.js";
import type { Wake } from "../../packages/core/turns.js";
import type { AgentEvent } from "./bridge.js";
import { REHEARSED } from "./storyrun.js";

/** The mode whose work a scene, a quest and a find are: the game master. An answer and a decision go back to the turn that asked. */
export const WAKES_MODE = "gamemaster";
/** The moments of a scene worth waking an agent for. Arrivals, departures and expiries are not. */
export const WAKING_KINDS = new Set(["heard", "attacked", "half", "low", "defeated", "gift"]);
/** A scene of a story the server runs plays by its own script: only a player speaking to one of its characters wakes the game master. */
const SERVER_RUN_SCENE = /^st-/;
/**
 * Characters that answer by themselves (a world change's wv-, a story scene's sv-), and a phase's character that offers a
 * story (wo-, #500): the service answers them, and nobody is woken.
 */
const ANSWERS_BY_ITSELF = /^(wv|wo|sv)-/;
/** An event's herald (wh-, issue #325): it counts who came, and what is said to it wakes nobody. */
const HERALD = /^wh-/;
/** A question an agent asked with ask (qa-), or a ticket's "is it fixed?" (qt-). A story's choice (qs-) and a story offered (qo-, #500) are the server's own. */
const AGENT_QUESTION = /^q[at]-[A-Za-z0-9_-]{1,37}$/;
export const SPOKEN_MAX = 300;
export const MOMENTS_MAX = 6;

/** What the intake needs to know of the service's records: which quests and props are the game master's, and who asked a question. */
export interface WakeLookups {
  /** A chronicle this server wrote (kept under chronicle:<object id>): its title and story. Undefined: not ours, or a rehearsal's (#357). */
  chronicle(oid: string): Promise<{ title: string; story?: string } | undefined>;
  /** Something a story placed (kept under prop:<object id>). Undefined: not ours, or a rehearsal's (#357). */
  prop(oid: string): Promise<{ name: string; story?: string } | undefined>;
  /** A question asked in a window, and the turn that asked it. Undefined: no such question, or not asked in a turn. */
  question(id: string): Promise<{ turn: number; purpose: string } | undefined>;
  /**
   * A turn, for the lane an answer goes back to, and whether a player asked for it (#510): an answer continues the turn
   * that opened the window, so it makes a request only when that turn could.
   */
  turn(n: number): Promise<{ name: string; mode: string; player: string; lane: string; quiet: boolean; asked: boolean } | undefined>;
  /**
   * The story an actor a scene of this server placed serves, as it stands now (#543). Read when a scene's moment is
   * queued and kept on the turn (`about`: `scene <id> of story <story>`), so that a scene's label used again under
   * another story later never changes which story woke it. Undefined: none, or not one of ours. Unset: no story is kept.
   */
  actor?(oid: string): Promise<string | undefined>;
}

const oneLine = (text: string | undefined, max: number) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const NOT_SHOWN = "What you write as your answer is not shown to the player.";

function moment(kind: string, who: string, actor: string, text: string | undefined): string {
  const a = `actor ${actor}`;
  switch (kind) {
    case "heard":
      return `${a} heard ${who} say: "${oneLine(text, SPOKEN_MAX)}"`;
    case "attacked":
      return `${who} attacked ${a}`;
    case "half":
      return `${a} is at half health, fighting ${who}`;
    case "low":
      return `${a} is nearly defeated, fighting ${who}`;
    case "defeated":
      return `${a} was defeated by ${who}`;
    default:
      return `${who} gave ${a} something${text ? `: ${oneLine(text, SPOKEN_MAX)}` : ""}`;
  }
}

/**
 * The wakes in one read of the event file, in the order the events came: the quests, finds
 * and answers one each, then one for each player and scene with what its actors sensed.
 */
export async function wakesOf(events: readonly AgentEvent[], look: WakeLookups): Promise<Wake[]> {
  const out: Wake[] = [];
  const scenes = new Map<string, { who: string; scene: string; first: string; moments: string[]; more: number; actors: Set<string> }>();
  for (const ev of events) {
    if (ev.type === "scene") {
      if (!ev.scene || !ev.actor || !ev.who || !ev.kind || !WAKING_KINDS.has(ev.kind)) continue;
      if (ANSWERS_BY_ITSELF.test(ev.scene) || HERALD.test(ev.scene)) continue;
      if (SERVER_RUN_SCENE.test(ev.scene) && ev.kind !== "heard") continue;
      const who = ev.who.trim().toLowerCase();
      if (!who) continue;
      const key = `${who}\u0000${ev.scene}`;
      const group = scenes.get(key) ?? { who, scene: ev.scene, first: ev.raw, moments: [], more: 0, actors: new Set<string>() };
      group.actors.add(ev.actor);
      if (group.moments.length < MOMENTS_MAX) group.moments.push(moment(ev.kind, who, ev.actor, ev.text));
      else group.more += 1;
      scenes.set(key, group);
      continue;
    }
    if (ev.type === "chronicle" && ev.oid && ev.player && (ev.kind === "complete" || ev.kind === "abandoned")) {
      const ours = await look.chronicle(ev.oid);
      if (!ours) continue;
      out.push({
        kind: "quest",
        mode: WAKES_MODE,
        player: ev.player.toLowerCase(),
        source: `quest:${ev.oid}:${ev.kind}`,
        ...(ours.story ? { about: `story ${ours.story}` } : {}),
        text:
          `(quest ${oneLine(ours.title, 60)}) This is not a tell. The game reports that ${ev.player} ${ev.kind === "complete" ? "completed" : "abandoned"} this quest of yours${ours.story ? ` (story ${ours.story})` : ""}. ` +
          `Its rewards and the quest that follows it, if it had any, are handled by the server. Read the story (story) and decide whether anything should happen now. ${NOT_SHOWN}`,
      });
      continue;
    }
    if (ev.type === "prop" && ev.kind === "found" && ev.oid && ev.player) {
      const ours = await look.prop(ev.oid);
      if (!ours) continue;
      out.push({
        kind: "quest",
        mode: WAKES_MODE,
        player: ev.player.toLowerCase(),
        source: `prop:${ev.oid}:found`,
        ...(ours.story ? { about: `story ${ours.story}` } : {}),
        text: `(quest found: ${oneLine(ours.name, 40)}) This is not a tell. The game reports that ${ev.player} found what you placed for them and was shown its text. Read the story (story) and decide whether anything should happen now. ${NOT_SHOWN}`,
      });
      continue;
    }
    if (ev.type === "answer" && ev.id && ev.player && AGENT_QUESTION.test(ev.id)) {
      const q = await look.question(ev.id);
      const asked = q ? await look.turn(q.turn) : undefined;
      if (!q || !asked) continue;
      const what = ev.id.startsWith("qt-") ? "a support ticket's question (its yes or no is already recorded on the ticket: ticket action=read)" : `your question (ask action=answer id=${ev.id})`;
      out.push({
        kind: "answer",
        mode: asked.mode,
        player: asked.player,
        source: `answer:${ev.id}`,
        about: `question ${ev.id}`,
        of: asked,
        text: `(answer ${ev.id}) This is not a tell. ${ev.player} ${ev.answer === "closed" ? "closed the window of" : "answered"} ${what}, which you asked in turn ${q.turn}. Read it and go on from there.${asked.quiet ? ` ${NOT_SHOWN}` : ""}`,
      });
    }
  }
  for (const g of scenes.values()) {
    // the story its actors were placed for, now: one story for all of them, or none (#543)
    const stories = new Set<string | undefined>();
    for (const actor of g.actors) stories.add(look.actor ? await look.actor(actor).catch(() => undefined) : undefined);
    const story = stories.size === 1 ? [...stories][0] : undefined;
    out.push({
      kind: "scene",
      mode: WAKES_MODE,
      player: g.who,
      source: `scene:${hash(g.first)}`,
      about: `scene ${g.scene}${story ? ` of story ${story}` : ""}`,
      merge: true,
      text:
        `(scene ${g.scene}) This is not a tell. While you were away your actors sensed: ${g.moments.join("; ")}${g.more ? `; and ${g.more} more (scene_events)` : ""}. ` +
        `Carry the scene on through actor and scene_events. ${NOT_SHOWN}`,
    });
  }
  return out;
}

/** The events of one read that the intake may wake an agent for: the rest is not looked at. */
export const mayWake = (ev: AgentEvent) => ev.type === "scene" || ev.type === "chronicle" || ev.type === "prop" || ev.type === "answer";

/** The lookups over the service's store: the records gm.ts and verbs.ts keep under chronicle:, prop: and ask:. */
export function storeLookups(store: () => Promise<Pick<Store, "kvGet" | "getTurn">>): WakeLookups {
  const kept = async (key: string): Promise<Record<string, unknown> | undefined> => {
    const text = await (await store()).kvGet(key);
    if (!text) return undefined;
    try {
      const v: unknown = JSON.parse(text);
      return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
    } catch {
      return undefined;
    }
  };
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const rehearsed = async (oid: string) => (await (await store()).kvGet(REHEARSED(oid))) !== undefined;
  return {
    async chronicle(oid) {
      // a rehearsal of a draft wakes nobody: its quest is not a story of the character's (#357)
      if (await rehearsed(oid)) return undefined;
      const r = await kept(`chronicle:${oid}`);
      const spec = r?.spec as Record<string, unknown> | undefined;
      return r ? { title: str(spec?.title) ?? "a quest", ...(str(r.story) ? { story: str(r.story) } : {}) } : undefined;
    },
    async prop(oid) {
      if (await rehearsed(oid)) return undefined;
      const r = await kept(`prop:${oid}`);
      return r ? { name: str(r.name) ?? "something", ...(str(r.story) ? { story: str(r.story) } : {}) } : undefined;
    },
    async question(id) {
      const r = await kept(`ask:${id}`);
      return r && typeof r.turn === "number" ? { turn: r.turn, purpose: str(r.purpose) ?? "agent" } : undefined;
    },
    async turn(n) {
      const t = await (await store()).getTurn(n);
      return t ? { name: t.name, mode: t.mode, player: t.player, lane: t.lane, quiet: t.quiet, asked: t.asked } : undefined;
    },
  };
}

/**
 * The intake: each read of the event file, after it is stored and its place saved, becomes the
 * turns it starts. Called once for each read, so an event is never woken for twice; and a turn's
 * `source` is unique besides. Never throws: an event that starts no turn is said in the log.
 */
export function createWakeIntake(o: { lookups: WakeLookups; wake: (w: Wake) => Promise<unknown>; log?: (message: string) => void }): (events: readonly AgentEvent[]) => Promise<number> {
  return async (events) => {
    let woken = 0;
    try {
      for (const w of await wakesOf(events.filter(mayWake), o.lookups)) {
        const r = (await o.wake(w).catch((e: unknown) => {
          o.log?.(`${w.kind} for ${w.player} started no turn: ${e instanceof Error ? e.message : String(e)}`);
          return undefined;
        })) as { added?: boolean } | undefined;
        if (r?.added) woken += 1;
      }
    } catch (e) {
      o.log?.(`events started no turn: ${e instanceof Error ? e.message : String(e)}`);
    }
    return woken;
  };
}
