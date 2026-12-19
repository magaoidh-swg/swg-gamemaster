import { api, type Overview } from "@/lib/api";
import { useLoad } from "@/lib/live";
import { BUILDER_TONE, builderWords } from "@/lib/login";
import { builderFitsRules } from "@/lib/rules";

/** Home and Settings use the same game report and ruleset to describe the character builder. */
export function BuilderLine({ bridge }: { bridge: Overview["bridge"] }) {
  const rules = useLoad(() => api.ruleset().catch(() => undefined), []);
  const builder = builderWords(bridge, builderFitsRules(rules.data));
  if (!builder) return null;
  return (
    <div className={BUILDER_TONE[builder.level]} role={builder.level === "credits" || builder.level === "on" ? "alert" : undefined}>
      {builder.text}.
    </div>
  );
}
