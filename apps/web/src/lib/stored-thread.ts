// A conversation as the Studio service stores it, made into what the chat's thread shows when it is opened again: the
// person's words, and for each answer of the Writer its tool calls with their results, then its words. The Writer's
// thinking is never stored, so an answer read back has none. No imports: the thread's own type is held to this
// shape where it is given to the runtime (components/writer-provider.tsx).
// Tested in packages/web/stored-thread.test.ts.

/** One part of a stored answer: a tool call, or the result of one. */
export interface StoredPart {
  type: string;
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
  result?: string;
  isError?: boolean;
}

export interface StoredMessage {
  n: number;
  role: "user" | "assistant";
  text: string;
  parts: StoredPart[];
  created: string;
}

export interface ShownCall {
  type: "tool-call";
  toolCallId: string;
  toolName: string;
  args: never;
  argsText: string;
  result: string;
  isError: boolean;
}

export type ShownMessage = { role: "user"; id: string; content: string } | { role: "assistant"; id: string; content: Array<ShownCall | { type: "text"; text: string }> };

/** A stored conversation as the thread shows it: text, and each tool call with its result. */
export function toThread(messages: readonly StoredMessage[]): ShownMessage[] {
  return messages.map((m): ShownMessage => {
    if (m.role === "user") return { role: "user", id: String(m.n), content: m.text };
    const results = new Map(m.parts.filter((p) => p.type === "tool-result").map((p) => [p.id, p]));
    const calls = m.parts
      .filter((p) => p.type === "tool-call" && p.id && p.name)
      .map(
        (p): ShownCall => ({
          type: "tool-call",
          toolCallId: p.id as string,
          toolName: p.name as string,
          args: (p.args ?? {}) as never,
          argsText: JSON.stringify(p.args ?? {}),
          result: results.get(p.id)?.result ?? "",
          isError: results.get(p.id)?.isError ?? false,
        }),
      );
    return { role: "assistant", id: String(m.n), content: [...calls, { type: "text", text: m.text }] };
  });
}
