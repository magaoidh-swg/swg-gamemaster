/**
 * A player's conversation with a name, kept (issue #217). The runner's agent keeps its session with
 * the Strands Agents SDK's own `SnapshotSessionManager`, through a `Storage` of the Studio's whose
 * bytes come here (`/runner/sessions/blob`) and are rows of the game master's store (table
 * `session_blob`, migration 30). The SDK owns the key layout and the snapshot's format; this file
 * holds what the service decides: which keys it takes, how large a blob may be, which session is
 * whose, and how a stored session reads to a person.
 *
 * Strands' key layout, under its namespace `session`:
 *   session/<session id>/scopes/agent/<agent id>/snapshots/snapshot_latest.json
 * The session id is the lane (`support.kira`, the name and the player); the agent id is the mode.
 *
 * No I/O here.
 */
import { characterKey } from "./tells.js";

/** Largest snapshot the service keeps, in bytes. A larger one is refused, and the turn says so. */
export const SESSION_BLOB_MAX = 2 * 1024 * 1024;
/** A session's id: the name and the player, lower case, joined by a dot (a lane's colon is not a safe path segment). */
export const SESSION_RULES_KEY = "conversation.rulesRevision";
export const sessionIdOf = (name: string, player: string, revision = ""): string =>
  `${characterKey(name)}.${characterKey(player)}${revision ? `.${revision}` : ""}`;

const ID = /^([a-z][a-z0-9'-]{1,39})\.([a-z][a-z'-]{0,39})(?:\.([a-f0-9]{32}))?$/;
const SEGMENT = /^[A-Za-z0-9_.-]{1,80}$/;

/** The name and the player of a session id, or undefined when it is not one the service makes. */
export function sessionParts(id: string): { name: string; player: string; revision?: string } | undefined {
  const m = ID.exec(id);
  return m ? { name: m[1] as string, player: m[2] as string, ...(m[3] ? { revision: m[3] } : {}) } : undefined;
}

/**
 * A key the Studio's storage may write, read or delete: under `session/<a session id>/`, in plain
 * path segments. Returns the session id, or undefined for a key the service does not take.
 */
export function sessionOfKey(key: string): string | undefined {
  if (key.length > 400) return undefined;
  const parts = key.split("/");
  if (parts.length < 3 || parts[0] !== "session") return undefined;
  if (!parts.slice(2).every((p) => SEGMENT.test(p)) || parts.includes("..") || parts.includes(".")) return undefined;
  return sessionParts(parts[1] as string) ? parts[1] : undefined;
}

/** A listing's prefix the service answers: `session/<a session id>/` and anything below it. */
export function sessionOfPrefix(prefix: string): string | undefined {
  const m = /^session\/([^/]+)\//.exec(prefix);
  return m && sessionParts(m[1] as string) ? (m[1] as string) : undefined;
}

/** The agent (the mode) a key belongs to, as Strands lays it out; undefined for another key. */
export const agentOfKey = (key: string): string | undefined => /^session\/[^/]+\/scopes\/agent\/([^/]+)\//.exec(key)?.[1];

/** One line of a stored conversation, as a page shows it. Never the system prompt. */
export interface SessionLine {
  role: "user" | "assistant";
  /** said: the player's words or the name's; tool: a call; result: what it answered; summary: what Strands wrote for older turns. */
  kind: "said" | "tool" | "result" | "summary";
  text: string;
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
const SUMMARY = /^\[Summarized\b/;

/** What a block of a tool's result says, as text. */
function resultText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((c) => (c && typeof c === "object" ? ((c as { text?: unknown }).text ?? (c as { json?: unknown }).json) : undefined))
    .map((t) => (typeof t === "string" ? t : t === undefined ? "" : JSON.stringify(t)))
    .join("\n");
}

/**
 * A stored snapshot as lines a person reads: what was said, each tool call and its result (cut
 * short), and the summaries. Thinking and the system prompt are left out. Undefined when the bytes
 * are not a snapshot.
 */
export function readSession(data: string, max = 600): { lines: SessionLine[]; created?: string } | undefined {
  let snap: unknown;
  try {
    snap = JSON.parse(data);
  } catch {
    return undefined;
  }
  const messages = (snap as { data?: { messages?: unknown } })?.data?.messages;
  if (!Array.isArray(messages)) return undefined;
  const lines: SessionLine[] = [];
  for (const m of messages) {
    const role = (m as { role?: unknown })?.role === "assistant" ? "assistant" : "user";
    const content = (m as { content?: unknown })?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content as Array<Record<string, unknown>>) {
      if (typeof b?.text === "string" && b.text.trim()) lines.push({ role, kind: SUMMARY.test(b.text) ? "summary" : "said", text: clip(b.text.trim(), SUMMARY.test(b.text) ? 4000 : max) });
      // a summary a provider wrote server-side (Strands' `summary` block)
      const sum = b?.summary as { text?: unknown } | undefined;
      if (sum && typeof sum === "object" && typeof sum.text === "string") lines.push({ role, kind: "summary", text: clip(sum.text.trim(), 4000) });
      const use = b?.toolUse as { name?: unknown; input?: unknown } | undefined;
      if (use && typeof use === "object") lines.push({ role, kind: "tool", text: clip(`${String(use.name ?? "?")} ${JSON.stringify(use.input ?? {})}`, max) });
      const res = b?.toolResult as { content?: unknown; status?: unknown } | undefined;
      if (res && typeof res === "object") lines.push({ role, kind: "result", text: clip(`${res.status === "error" ? "(failed) " : ""}${resultText(res.content)}`, max) });
    }
  }
  const created = (snap as { created_at?: unknown }).created_at;
  return { lines, ...(typeof created === "string" ? { created } : {}) };
}

/** How many turns a session holds: the player's own messages that are not a tool's result nor a summary. */
export const turnsIn = (lines: readonly SessionLine[]): number => lines.filter((l) => l.role === "user" && l.kind === "said").length;
