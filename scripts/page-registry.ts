import { storyFormFields } from "../drivers/swg-source/tools";
import { OFFICIAL, RULESETS, RULESET_WORDS, SWITCHES } from "../packages/core/ruleset";
import { arcTools } from "../apps/web/src/lib/arc-tools";
import { setFieldsTool, type FormTool } from "../apps/web/src/lib/form-tools";
import { newsTool } from "../apps/web/src/lib/news-form";
import { registry as pages } from "../apps/web/src/lib/page-context";
import { fillTool } from "../apps/web/src/lib/page-form";
import { PAGE_TOOLS } from "../apps/web/src/lib/page-tools";
import { agentsDefinition, datesForm, nameForm, restoreToolForm, rulesForm, settingsDefinition, ticketForm } from "../apps/web/src/lib/plain-forms";
import { setStoryTool } from "../apps/web/src/lib/story-tools";
import { suggestedFields, suggestFieldTool } from "../apps/web/src/lib/suggest";
import { NEWS_PLANETS } from "../apps/web/src/lib/words";
import type { FieldSpec } from "../apps/web/src/lib/api";

const LORE_KINDS = ["setting", "theme", "event", "cast", "place", "story", "arc"] as const;
const specs = (tools: readonly FormTool[]) => Object.fromEntries(tools.map(({ name, ...spec }) => [name, spec]));

export function registry() {
  const story = setStoryTool(storyFormFields() as unknown as Record<string, FieldSpec>);
  if (!story) throw new Error("The draft tool does not describe a story");
  const rules = rulesForm({
    ruleset: "custom",
    rulesets: RULESETS.map((id) => ({ id, ...RULESET_WORDS[id] })),
    switches: SWITCHES.map((rule) => ({ id: rule.id, title: rule.title, held: true, value: OFFICIAL[rule.id], values: [...rule.values] })),
  });
  const forms = Object.fromEntries(LORE_KINDS.map((kind) => [
    kind, specs([setFieldsTool(kind), ...(kind === "story" ? [story] : []), ...(kind === "arc" ? arcTools() : [])]),
  ]));
  for (const form of [nameForm(), settingsDefinition(), agentsDefinition(), datesForm("arc"), ticketForm("1", true), rules, restoreToolForm("support", [])]) {
    forms[form.kind] = specs([fillTool(form)]);
  }
  forms.news = specs([newsTool(NEWS_PLANETS)]);
  const suggestions = Object.fromEntries(LORE_KINDS.map((kind) => [
    kind, Object.fromEntries(suggestedFields(kind).map((field) => {
      const tool = suggestFieldTool(kind, field);
      if (!tool) throw new Error("Missing suggestion definition for " + kind + "." + field);
      return [field, { description: tool.description, parameters: tool.parameters }];
    })),
  ]));
  return { pages: pages(), navigation: specs(Object.values(PAGE_TOOLS)), forms, suggestions };
}
