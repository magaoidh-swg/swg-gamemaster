// The Writers' room chat's choice of model, without React: which providers it offers, what a new conversation
// starts with, and what is kept when the provider changes. No imports, so it is tested as it is
// (packages/web/chat-choice.test.ts). The Studio service checks the same again (studio.models.picked).

export type Thinking = "default" | "on" | "off";

/** What the chat sends with each turn, and the Studio service keeps with the conversation. */
export interface ChatChoice {
  job: "chat" | "story" | "arc";
  provider: string;
  model: string;
  effort: string;
  thinking: Thinking;
}

/** What the chat needs to know of a provider (the Settings page's ProviderSetting). */
export interface ProviderLike {
  id: string;
  label: string;
  needs_key: boolean;
  needs_url: boolean;
  has_key: boolean;
  base_url: string | null;
  default_url: string | null;
  efforts: string[];
  thinking: boolean;
}

/** A job's model as the Settings page has it: what a new conversation starts with. */
export interface JobLike {
  job: string;
  provider: string;
  model: string;
  effort: string;
}

/** What the person is making. It chooses the starting model and is how the model's use is counted. */
export const MAKING: Array<{ job: ChatChoice["job"]; label: string; hint: string }> = [
  { job: "chat", label: "Anything", hint: "Questions, themes, events, characters, places." },
  { job: "story", label: "A story", hint: "Tell it from start to end, in one message. It comes back complete and playable." },
  { job: "arc", label: "An arc", hint: "A story for the whole server, in phases over days or weeks." },
];

export const EFFORT_WORDS: Record<string, string> = { default: "Default effort", low: "Low effort", medium: "Medium effort", high: "High effort", xhigh: "Extra high effort", max: "Maximum effort" };

export const THINKING_WORDS: Record<Thinking, string> = { default: "Thinking: model's default", on: "Thinking on", off: "Thinking off" };

/** A provider is offered in the chat when it is set up: its key, or its address, is known. Keys are never typed in the chat. */
export const usable = (p: ProviderLike) => (!p.needs_key || p.has_key) && (!p.needs_url || Boolean(p.base_url ?? p.default_url));

/** The choice made to fit a provider: an effort or a thinking switch it does not take goes back to the default. */
export function fit(choice: ChatChoice, providers: ProviderLike[]): ChatChoice {
  const p = providers.find((x) => x.id === choice.provider);
  return {
    ...choice,
    effort: p && p.efforts.includes(choice.effort) ? choice.effort : "default",
    thinking: p?.thinking ? choice.thinking : "default",
  };
}

/** The job's model from Settings, as a choice. */
export function defaultFor(job: ChatChoice["job"], jobs: JobLike[], providers: ProviderLike[]): ChatChoice | undefined {
  const saved = jobs.find((j) => j.job === job);
  return saved ? fit({ job, provider: saved.provider, model: saved.model, effort: saved.effort, thinking: "default" }, providers) : undefined;
}

/** What a conversation opens with: what was chosen in it, else the chat job's model from Settings. */
export function starting(stored: unknown, jobs: JobLike[], providers: ProviderLike[]): ChatChoice | undefined {
  if (stored && typeof stored === "object") {
    const s = stored as Partial<ChatChoice>;
    if (typeof s.provider === "string" && typeof s.model === "string" && s.model) {
      const job = MAKING.some((m) => m.job === s.job) ? (s.job as ChatChoice["job"]) : "chat";
      return fit({ job, provider: s.provider, model: s.model, effort: s.effort ?? "default", thinking: s.thinking ?? "default" }, providers);
    }
  }
  return defaultFor("chat", jobs, providers);
}

/** Another provider: its own model is chosen next, so the model is cleared, and the effort and thinking fit it. */
export const switchProvider = (choice: ChatChoice, provider: string, providers: ProviderLike[]): ChatChoice => fit({ ...choice, provider, model: "" }, providers);

/** Another job: the model follows the job's model from Settings, as a new conversation would start. */
export const switchJob = (choice: ChatChoice, job: ChatChoice["job"], jobs: JobLike[], providers: ProviderLike[]): ChatChoice => defaultFor(job, jobs, providers) ?? { ...choice, job };

/** Why a choice cannot be sent yet, or undefined when it can. */
export function missing(choice: ChatChoice | undefined, providers: ProviderLike[]): string | undefined {
  if (!choice) return "Choose a model.";
  const p = providers.find((x) => x.id === choice.provider);
  if (!p) return "Choose a provider.";
  if (!usable(p)) return `${p.label} is not set up: add its key or address on the Settings page.`;
  if (!choice.model.trim()) return "Choose a model.";
  return undefined;
}
