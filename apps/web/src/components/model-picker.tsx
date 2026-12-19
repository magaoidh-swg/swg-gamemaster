// A provider, one of its models and an effort, as the Settings page chooses them for a job and the
// Agents page for an agent (#328). The models are the provider's own list, asked of the Studio service.
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { studio, type Effort, type ProviderId, type ProviderSetting } from "@/lib/api";

export const EFFORT_LABEL: Record<string, string> = { default: "the provider's default", low: "low: fastest, cheapest", medium: "medium", high: "high", xhigh: "extra high", max: "maximum: slowest, dearest" };

export interface ModelFieldsState {
  provider: ProviderId;
  model: string;
  effort: Effort;
  setProvider: (p: ProviderId) => void;
  setModel: (m: string) => void;
  setEffort: (e: Effort) => void;
  /** The models the provider lists; empty when it could not be asked, and the model is typed. */
  models: string[];
  problem?: string;
}

/** The models a provider lists, asked again when the provider changes; empty when it could not be asked. */
export function useModelList(provider: ProviderId): { models: string[]; problem?: string } {
  const [models, setModels] = useState<string[]>([]);
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    let current = true;
    setProblem(undefined);
    studio.models(provider).then(
      (list) => {
        if (!current) return;
        setModels(list.models);
        setProblem(list.problem ?? undefined);
      },
      (e: unknown) => current && setProblem(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      current = false;
    };
  }, [provider]);
  return { models, ...(problem ? { problem } : {}) };
}

/** A provider, a model and an effort, as a job or an agent names them. */
export interface ModelChoice {
  provider: ProviderId;
  model: string;
  effort: Effort;
}

/**
 * The fields' state from a value held elsewhere (the Settings page's one form, #481): a person's change of the
 * provider starts its model and effort again, as on any other page.
 */
export function useModelFieldsOf(value: ModelChoice, onChange: (next: ModelChoice) => void): ModelFieldsState {
  const list = useModelList(value.provider);
  return {
    ...value,
    setProvider: (p) => onChange({ provider: p, model: "", effort: "default" }),
    setModel: (m) => onChange({ ...value, model: m }),
    setEffort: (e) => onChange({ ...value, effort: e }),
    ...list,
  };
}

/** The fields' state, starting from what is saved, with the provider's models read again when the provider changes. */
export function useModelFields(start: ModelChoice): ModelFieldsState {
  const [value, setValue] = useState(start);
  return useModelFieldsOf(value, setValue);
}

/** The three fields. `id`: unique on the page; `label`: what they choose a model for, for a screen reader. */
export function ModelFields({ id, label, f, providers }: { id: string; label: string; f: ModelFieldsState; providers: ProviderSetting[] }) {
  const efforts = providers.find((p) => p.id === f.provider)?.efforts ?? ["default"];
  // The page area, not the window: with the Writer's panel open the three fields stack (#586).
  return (
    <div className="grid min-w-0 gap-3 @min-[49rem]/main:grid-cols-3">
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label>Provider</Label>
        <Select value={f.provider} onValueChange={(v) => f.setProvider(v as ProviderId)}>
          <SelectTrigger className="w-full min-w-0" aria-label={`${label} provider`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {providers.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={`model-${id}`}>Model</Label>
        {f.models.length ? (
          <Select value={f.models.includes(f.model) ? f.model : ""} onValueChange={f.setModel}>
            <SelectTrigger id={`model-${id}`} className="w-full min-w-0" aria-label={`${label} model`}>
              <SelectValue placeholder={f.model || "Choose a model"} />
            </SelectTrigger>
            <SelectContent>
              {f.models.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Input id={`model-${id}`} className="min-w-0" aria-label={`${label} model`} placeholder="The model's id" value={f.model} onChange={(e) => f.setModel(e.target.value)} />
        )}
        {f.problem ? <span className="text-xs text-muted-foreground">Its models could not be listed: {f.problem}</span> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label>Effort</Label>
        <Select value={efforts.includes(f.effort) ? f.effort : "default"} onValueChange={(v) => f.setEffort(v as Effort)}>
          <SelectTrigger className="w-full min-w-0" aria-label={`${label} effort`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {efforts.map((e) => (
              <SelectItem key={e} value={e}>
                {EFFORT_LABEL[e] ?? e}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
