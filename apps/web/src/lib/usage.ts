// The Model use page's words about prices, from the price list it is given: nothing here is
// written for one release of the list (issue #303).
import { effortWord } from "./composer-choice";

/**
 * The lines of "By model" as the page draws them (#505): a row for each model and effort that was used, with the
 * effort beside the model as the Studio service's composer writes it ("anthropic claude-sonnet-5-5 · High"). The provider's
 * own effort reads as "Default". A line from a Studio that names no effort keeps its label.
 */
export function byModelAndEffort<L extends { label: string }>(lines: ReadonlyArray<L & { provider?: string; model?: string; effort?: string }>): Array<Omit<L, "provider" | "model" | "effort">> {
  // no import of the page's types: this file is tested as it is, outside the web application's own paths
  return lines.map(({ provider: _provider, model: _model, effort, ...line }) => (effort ? { ...line, label: `${line.label} · ${effortWord(effort)}` } : line));
}

/** Providers that bill by the token. A model on your own machine costs nothing per token; an OpenAI-compatible server's price is not known. */
export const BILLED: Readonly<Record<string, string>> = { anthropic: "Anthropic", openai: "OpenAI", xai: "xAI" };

/** "A or B", "A, B or C". */
const either = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`);

/**
 * What the page says about a model with no price: which provider that bills has no price in the list at all,
 * when one has none, and that any model the list does not name shows its cost as unknown.
 */
export function unpricedText(prices: ReadonlyArray<{ provider: string }>): string {
  const priced = new Set(prices.map((p) => p.provider));
  const none = Object.entries(BILLED)
    .filter(([id]) => !priced.has(id))
    .map(([, name]) => name);
  const any = "A model with no price in the list shows its cost as unknown.";
  return none.length ? `No ${either(none)} price is in the list yet, so their models' cost shows as unknown. ${any}` : any;
}
