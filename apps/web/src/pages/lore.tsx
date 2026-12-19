// The lore: what people and the Writer have written about the world, and its state.
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { toast } from "sonner";
import { DataList } from "@/components/data-table";
import { Loading, Page, Section, StateBadge } from "@/components/rows";
import { PlaceCheck, PlacePicker } from "@/components/place-picker";
import { PlanetSelect, usePlanets, WhereItApplies } from "@/components/planet-picker";
import { forEveryone, levelsProblem, outsidePlanets, planetsBadge, takesWho, whereOptions, whoBadge, whoOptions } from "@/lib/scope";
import { Group } from "@/components/schema-form";
import { Part, PartsBar, PartsTelling } from "@/components/parts";
import { changedParts, firstWords, locatedWheres, NOTHING_TOLD, outlineParts, told as toldAfter, wordsWhere, type PartsTold } from "@/lib/parts";
import { PartsToldContext, revealParts, useParts } from "@/lib/parts-state";
import { CatalogSelect } from "@/components/catalog-select";
import type { CatalogKind } from "@/lib/catalog";
import { KindsTable } from "@/pages/words";
import { ARC_FACTS, KIND_GROUPS, KIND_PARTS, KINDS } from "@/lib/words";
import { ARC_PATTERN, isPattern, RETIRED_NOTE } from "@/lib/kinds";
import { CAST_KNOWS, formProblems, problemOf, repeatsYearly, stillNeeded, strayDetails, strayWords, used, whenLine, type FieldProblem } from "@/lib/lore-form";
import { DescribeBox, type Writer } from "@/components/describe-box";
import { SuggestButton, Suggested, SuggestingFields } from "@/components/suggest";
import { notSuggestedAnswer, suggestAsk, suggestedAnswer, suggestedFields, suggestField, suggestFieldTool, suggestionUsed, type Suggestion } from "@/lib/suggest";
import type { Suggesting } from "@/lib/suggesting";
import { WriterMark, WriterMarks } from "@/components/writer-mark";
import { useWriterSet } from "@/lib/writer-marks";
import { arcTool, arcTools } from "@/lib/arc-tools";
import { setStory, setStoryTool, STORY_FIELDS } from "@/lib/story-tools";
import { applied, didAnswer, refusedAnswer, refusedLine, setAnswer, setFields, setFieldsTool, setLine, standIn } from "@/lib/form-tools";
import { audienceSet, dataOf, detailSet, detailsOf, repeatSet } from "@/lib/form-changes";
import { EMPTY_DRAFT, entryOf, readBack, toLocal, type LoreDraft } from "@/lib/form-state";
import { createFormStore } from "@/lib/form-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HOLIDAY_OPTIONS, holidayRows, type HolidaysView } from "@/lib/holidays";
import { WhenItRuns } from "@/components/when-it-runs";
import { ThemeSwitch, ThemeTime } from "@/components/theme-time";
import { PatternEditor, PhasesEditor, useArcLists, useArcNeeded } from "@/pages/lore-arc";
import { api, CONTENT_KINDS, Refused, isRetired, STORED_KINDS, type Content, type ContentHistory, type ContentKind, type ContentState } from "@/lib/api";
import { ago, authorWord, kindLabel, when } from "@/lib/format";
import { isRecord, type FieldSpec } from "@/lib/schema";
import { useHas } from "@/lib/server";
import { useLoad } from "@/lib/live";
import { capsOf } from "@/lib/rules";
import { offersSetting, STARTING_SETTING } from "@/lib/setting";
import { ActionsOff, act, useTools } from "@/pages/operate";
import { endedLine, endedOf, planSteps, rehearsalLine, rehearsalsOn, type Rehearsal } from "@/lib/rehearsal";
import { ATTENDANCE_MINUTES, attendanceState, attendeeWords, resultWords, EVENT_TOKEN_OPTIONS, HERALD_REACH, newAttendance, tokensFor, type AttendanceFields, type AttendanceView } from "@/lib/attendance";

/** What a person can do with a piece of content in each state. */
const NEXT: Record<ContentState, Array<{ to: ContentState; label: string }>> = {
  draft: [{ to: "approved", label: "Approve" }, { to: "archived", label: "Archive" }],
  approved: [{ to: "active", label: "Switch on" }, { to: "draft", label: "Send back to draft" }, { to: "archived", label: "Archive" }],
  active: [{ to: "ended", label: "End" }],
  ended: [{ to: "archived", label: "Archive" }, { to: "active", label: "Switch on again" }],
  archived: [{ to: "draft", label: "Reopen as draft" }],
};

/** What the lore is for, in one line: the list page and the new-entry page say the same. */
const LORE_LINE = "What this server adds to the Star Wars universe, as lore entries. They power dynamic, AI-driven quests and events through the game's own systems.";

export function LorePage() {
  const [params, setParams] = useSearchParams();
  const state = params.get("state") ?? "all";
  const where = params.get("planet") ?? "all";
  const side = params.get("side") ?? "all";
  const { planets } = usePlanets();
  const query = new URLSearchParams({ ...(state === "all" ? {} : { state }), ...(where === "all" ? {} : { planet: where }), ...(side === "all" ? {} : { side }) }).toString();
  const content = useLoad(() => api.get<Content[]>(`content${query ? `?${query}` : ""}`), [query]);
  const choose = (key: "state" | "planet" | "side", value: string) => {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete(key);
    else next.set(key, value);
    next.delete("page");
    setParams(next);
  };
  return (
    <Page
      title="Server lore"
      hint={LORE_LINE}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select value={where} onValueChange={(v) => choose("planet", v)}>
            <SelectTrigger className="w-44" aria-label="Where it applies">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {whereOptions(planets ?? []).map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={side} onValueChange={(v) => choose("side", v)}>
            <SelectTrigger className="w-40" aria-label="Which sides">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {whoOptions().map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={state} onValueChange={(v) => choose("state", v)}>
            <SelectTrigger className="w-36" aria-label="State">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["all", "draft", "approved", "active", "ended", "archived"].map((s) => (
                <SelectItem key={s} value={s}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button asChild>
            <Link to="/lore/new">Write</Link>
          </Button>
        </div>
      }
    >
      <details className="rounded-lg border px-4 py-3 text-sm">
        <summary className="cursor-pointer font-medium">The seven kinds of entry: who each reaches, and the game system that carries it</summary>
        <div className="mt-3">
          <KindsTable />
        </div>
      </details>
      <Loading of={content}>
        {(rows) => (
          <>
            {state === "all" && where === "all" && side === "all" && offersSetting(rows.map((c) => c.kind)) ? <StartingSetting /> : null}
            {where === "all" && side === "all" ? <ConfigSetting /> : null}
            <DataList
              // by kind, in the order the kinds are explained: a page of the list is whole sections, or the part of one that fits
              rows={[...rows].sort((x, y) => STORED_KINDS.indexOf(x.kind) - STORED_KINDS.indexOf(y.kind))}
              rowKey={(c) => c.id}
              filters={[
                { id: "kind", label: "Kind", value: (c) => c.kind, word: (k) => kindLabel(k as ContentKind) },
                { id: "by", label: "Written by", value: (c) => authorWord(c.author) },
              ]}
              text={(c) => `${c.title} ${c.summary} ${c.id}`}
              find="Title or summary, e.g. cantina"
              empty="Nothing written yet. Write the first piece here, or ask the Writer in the Writers' room."
            >
              {(shown) =>
                STORED_KINDS.filter((k) => shown.some((c) => c.kind === k)).map((kind) => (
                  <Section key={kind} title={`${kindLabel(kind)}: ${isRetired(kind) ? "kept archived to be read, not told to agents." : KINDS[kind].what}`}>
                    <div className="grid gap-3 md:grid-cols-2">
                      {shown
                        .filter((c) => c.kind === kind)
                        .map((c) => (
                          <Link key={c.id} to={`/lore/${c.id}`} className="group">
                            <Card className="h-full transition-colors group-hover:border-primary">
                              <CardHeader>
                                <CardTitle className="flex items-center justify-between gap-2 text-base">
                                  <span>{c.title}</span>
                                  <StateBadge state={c.state} />
                                </CardTitle>
                                <CardDescription>{c.summary}</CardDescription>
                              </CardHeader>
                              <CardContent className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                {isPattern(c.kind, c.data) ? <Badge variant="secondary">{ARC_PATTERN.label}</Badge> : null}
                                {planetsBadge(c.planets) ? <Badge variant="secondary">{planetsBadge(c.planets)}</Badge> : null}
                                {whoBadge(c.scope) ? <Badge variant="secondary">{whoBadge(c.scope)}</Badge> : null}
                                <Badge variant="outline">written by {authorWord(c.author)}</Badge>
                                {c.starts ? <span>{when(c.starts)}{c.ends ? ` to ${when(c.ends)}` : ""}{(c.kind === "event" || c.kind === "theme") && repeatsYearly(c.data) ? ", every year" : ""}</span> : null}
                                {c.when ? <Badge variant="outline">{c.when}</Badge> : null}
                                {c.warnings?.length ? <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-400">dates overlap what is planned</Badge> : null}
                                <span>updated {ago(c.updated)}</span>
                              </CardContent>
                            </Card>
                          </Link>
                        ))}
                    </div>
                  </Section>
                ))
              }
            </DataList>
          </>
        )}
      </Loading>
    </Page>
  );
}

/**
 * The configuration's one line `setting` (#482, D1), shown as "from the configuration": agents are told it only while
 * the lore has no approved setting for everywhere. Nothing when the configuration has none.
 */
function ConfigSetting() {
  const setting = useLoad(() => api.get<{ text: string | null; told: boolean }>("lore/setting"), []);
  const text = setting.data?.text;
  if (!text) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span>Setting from the configuration</span>
          <Badge variant="outline">{setting.data?.told ? "told to agents now" : "not told: the lore has a setting for everywhere"}</Badge>
        </CardTitle>
        <CardDescription>
          {setting.data?.told
            ? "Agents are told this line while the lore has no approved setting for everywhere. Write one and approve it to take its place."
            : "An approved setting for everywhere has taken its place. It comes back if that setting is archived."}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm whitespace-pre-wrap">{text}</CardContent>
    </Card>
  );
}

/** Offered while the lore has no setting: one draft that says the era, for the owner to edit and approve. */
function StartingSetting() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try {
      const saved = await api.saveContent({ ...STARTING_SETTING });
      toast.success("A draft setting is saved: read it, change what is not true of your server, and approve it");
      void navigate(`/lore/${saved.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Start with a setting</CardTitle>
        <CardDescription>
          Saves a draft of the game&apos;s own era for you to edit and approve. Until a setting is approved, a character that answers by itself knows only its own facts.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button disabled={busy} onClick={() => void start()}>
          Save a draft setting
        </Button>
      </CardContent>
    </Card>
  );
}

/** The details a kind carries, as fields. It carries no other: the service refuses one (#494), and StrayDetails lists what an older entry holds. */
const DETAILS: Partial<Record<ContentKind, Array<{ key: string; label: string; help?: string; number?: boolean; placeholder: string; catalog?: CatalogKind; optional?: boolean }>>> = {
  cast: [
    { key: "mobile", label: "Appears as", help: "The creature it is when placed.", placeholder: "noble", catalog: "creature" },
    { key: "mood", label: "Bearing (optional)", help: "How it stands or sits.", placeholder: "npc_sitting_chair", catalog: "mood", optional: true },
  ],
  place: [
    { key: "planet", label: "Planet", placeholder: "tatooine" },
    { key: "x", label: "X", help: "East to west.", number: true, placeholder: "3900" },
    { key: "z", label: "Z", help: "North to south. In game, /loc shows both.", number: true, placeholder: "-4600" },
  ],
};

/** The details a kind carries as a list of short lines: one row each, no JSON. */
const LISTS: Partial<Record<ContentKind, Array<{ key: string; label: string; help: string; add: string; placeholder: string; max: number; length: number }>>> = {
  cast: [
    {
      key: "knows",
      label: "What it knows",
      help: "Short facts, one a row: all it knows of this server when it answers players by itself.",
      add: "Add a fact",
      placeholder: "The well went dry nine days ago.",
      max: CAST_KNOWS.rows,
      length: CAST_KNOWS.length,
    },
  ],
};

/** What is wrong with a field, under it: red when what is written is wrong, quiet while nothing is written yet. */
function Problem({ of }: { of?: FieldProblem }) {
  return of ? (
    <p role={of.empty ? undefined : "alert"} className={`text-xs ${of.empty ? "text-muted-foreground" : "text-destructive"}`}>
      {of.problem}
    </p>
  ) : null;
}

/** A list of short lines, a row each. An empty row is kept while it is being written and left out when the entry is saved. */
function Lines({ id, label, value, add, placeholder, max, length, onChange }: { id: string; label: string; value: string[]; add: string; placeholder: string; max: number; length: number; onChange: (value: string[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      {value.map((line, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input id={`${id}-${i}`} aria-label={`${label} ${i + 1}`} className="max-w-2xl" maxLength={length} placeholder={placeholder} value={line} onChange={(e) => onChange(value.map((old, n) => (n === i ? e.target.value : old)))} />
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(value.filter((_, n) => n !== i))}>
            Remove
          </Button>
        </div>
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={value.length >= max} onClick={() => onChange([...value, ""])}>
          {add}
        </Button>
      </div>
    </div>
  );
}

/** A lore entry's details: fields for what its kind is known to carry, and a name with a value for anything else. */
/** An event that is one of the game's shipped holidays (#154): started on its start and stopped on its end, when this game has the key. */
function HolidayPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const view = useLoad(() => api.get<HolidaysView>("holidays"), []);
  const row = view.data ? holidayRows(view.data).find((r) => r.key === value) : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-baseline gap-2">
        <Label>One of the game&apos;s holidays</Label>
        <WriterMark part="data.holiday" />
      </span>
      <Select value={value || "none"} onValueChange={(v) => onChange(v === "none" ? "" : v)}>
        <SelectTrigger className="w-72" aria-label="The game's holiday">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">none: the event is words only</SelectItem>
          {HOLIDAY_OPTIONS.map(([key, name]) => (
            <SelectItem key={key} value={key}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value ? (
        <p className="max-w-xl text-xs text-muted-foreground">
          {row?.started === "off" ? "This game was not started with this holiday's key, so it cannot run here: saving will say so." : "Starts on the event's start and stops on its end."}
        </p>
      ) : null}
    </div>
  );
}

/**
 * An event that counts attendance (#325): a herald placed at its place, the rule (minutes within reach, or a word said to
 * the herald), and the one token every account that comes gets when it ends.
 */
function AttendanceEditor({ value, holiday, problems, onChange }: { value: unknown; holiday?: string; problems: readonly FieldProblem[]; onChange: (value: AttendanceFields | undefined) => void }) {
  const on = isRecord(value);
  const a = (on ? value : newAttendance()) as AttendanceFields;
  const herald = isRecord(a.herald) ? a.herald : {};
  const reward = isRecord(a.reward) ? a.reward : newAttendance().reward;
  const set = (next: Partial<AttendanceFields>) => onChange({ ...a, ...next });
  const tokens = tokensFor(holiday);
  const token = EVENT_TOKEN_OPTIONS.find((t) => t.kind === reward.kind && t.name === reward.name);
  const caps = capsOf(useLoad(() => api.ruleset().catch(() => undefined), []).data);
  return (
    <div className="flex flex-col gap-3 rounded-md border p-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" aria-label="Count attendance" checked={on} onChange={(e) => onChange(e.target.checked ? newAttendance() : undefined)} />
        Count attendance, and give everyone who came the same token
        <WriterMark part="data.attendance" />
      </label>
      <p className="max-w-2xl text-xs text-muted-foreground">
        Whoever stays within {HERALD_REACH} m of the herald for the minutes below, or says its word, attended. Each account is paid once, at its next login after the event ends.
      </p>
      {on ? (
        <>
          <PlacePicker planet={typeof herald.planet === "string" ? herald.planet : undefined} onPick={(p) => set({ herald: { ...herald, planet: p.planet, x: p.x, z: p.z } })} />
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="herald-planet">The herald&apos;s planet</Label>
              <PlanetSelect id="herald-planet" label="The herald's planet" className="w-48" value={typeof herald.planet === "string" ? herald.planet : undefined} onChange={(planet) => set({ herald: { ...herald, planet } })} />
              <Problem of={problemOf(problems, "herald-planet")} />
            </div>
            {(["x", "z"] as const).map((k) => (
              <div key={k} className="flex flex-col gap-1.5">
                <Label htmlFor={`herald-${k}`}>{k}</Label>
                <Input id={`herald-${k}`} className="w-28" type="number" min={-8000} max={8000} step={1} placeholder={k === "x" ? "3520" : "-4800"} aria-invalid={problemOf(problems, `herald-${k}`)?.empty === false} value={typeof herald[k] === "number" ? herald[k] : ""} onChange={(e) => set({ herald: { ...herald, [k]: e.target.value === "" || Number.isNaN(Number(e.target.value)) ? undefined : Number(e.target.value) } })} />
                <Problem of={problemOf(problems, `herald-${k}`)} />
              </div>
            ))}
          </div>
          <PlaceCheck planet={herald.planet} x={herald.x} z={herald.z} onUse={(x, z) => set({ herald: { ...herald, x, z } })} />
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="herald-mobile">The herald&apos;s creature</Label>
              <CatalogSelect id="herald-mobile" kind="creature" label="The herald's creature" value={herald.mobile || undefined} onChange={(mobile) => set({ herald: { ...herald, mobile: mobile ?? "" } })} />
              <Problem of={problemOf(problems, "herald-mobile")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="herald-name">Its name over its head</Label>
              <Input id="herald-name" className="w-48" placeholder="Herald" value={herald.name ?? ""} onChange={(e) => set({ herald: { ...herald, name: e.target.value } })} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="attendance-minutes">Minutes within reach</Label>
              <Input id="attendance-minutes" className="w-28" type="number" min={1} max={240} placeholder="10" value={a.minutes ?? ATTENDANCE_MINUTES} onChange={(e) => set({ minutes: e.target.value === "" ? undefined : Number(e.target.value) })} />
              <Problem of={problemOf(problems, "attendance-minutes")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="attendance-word">Or its word (optional)</Label>
              <Input id="attendance-word" className="w-40" placeholder="present" value={a.word ?? ""} onChange={(e) => set({ word: e.target.value.trim() || undefined })} />
              <Problem of={problemOf(problems, "attendance-word")} />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>The token every attendee gets</Label>
              <Select value={`${reward.kind}:${reward.name}`} onValueChange={(v) => {
                const [kind, name] = v.split(":");
                set({ reward: { kind: kind ?? "badge", name: name ?? "", count: kind === "badge" ? 1 : (reward.count ?? 1) } });
              }}>
                <SelectTrigger className="w-[26rem]" aria-label="The token every attendee gets">
                  <SelectValue placeholder="Choose a token" />
                </SelectTrigger>
                <SelectContent>
                  {tokens.map((t) => (
                    <SelectItem key={t.name} value={`${t.kind}:${t.name}`}>
                      {t.label} (worth {t.worth.toLocaleString("en-US")} each)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {reward.kind === "static_item" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="attendance-count">How many each</Label>
                <Input id="attendance-count" className="w-24" type="number" min={1} max={50} placeholder="5" value={reward.count ?? 1} onChange={(e) => set({ reward: { ...reward, count: Number(e.target.value) || 1 } })} />
              </div>
            ) : null}
          </div>
          {/* a token's worth counts against a budget only while the server holds its budgets (#426, #456) */}
          {token && !caps.held ? null : (
            <p className="max-w-2xl text-xs text-muted-foreground">
              {token ? `${token.label} counts ${token.worth.toLocaleString("en-US")} credits' worth each against the budgets.` : "This token is not one this page offers: saving says whether the ruleset allows it."}
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

/** Who came to an event, by character (never by account), and what was paid; a person may close it before its end. */
function EventAttendance({ id }: { id: string }) {
  const loaded = useLoad(() => api.get<{ attendance: AttendanceView | null; canClose: boolean }>(`events/${id}/attendance`), [id]);
  const [busy, setBusy] = useState(false);
  const v = loaded.data?.attendance;
  if (!v) return null;
  const close = async () => {
    if (!window.confirm("Close the event now? Its herald leaves, and every account that attended is paid once. It cannot be opened again.")) return;
    setBusy(true);
    try {
      toast.success((await api.closeEvent(id)).text);
      loaded.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Attendance">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {attendanceState(v)} {v.state === "waiting" || v.state === "closed" ? <span className="font-normal">{resultWords(v.result)}</span> : null}
          </CardTitle>
          <CardDescription>
            Counted: {v.rule}. Every account that attended gets {v.reward}, once.{v.herald ? ` The herald: ${v.herald}.` : ""}
            {v.opened ? ` Opened ${when(v.opened)}.` : ""}
            {v.closed ? ` Closed ${when(v.closed)}.` : ""}
            {v.year !== undefined ? ` This is its ${v.year} run: it is counted and paid anew each year.` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {v.warning ? <p className="text-amber-700 dark:text-amber-400">{v.warning}.</p> : null}
          {v.state === "closing" && v.result ? <p className="text-muted-foreground">{v.result}</p> : null}
          {v.attendees.length ? (
            <div className="flex flex-col divide-y">
              {v.attendees.map((a) => (
                <div key={a.character} className="flex flex-wrap items-center gap-3 py-2">
                  <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/characters/${a.character}`}>
                    {a.character}
                  </Link>
                  <span className="text-muted-foreground tabular-nums">{a.minutes} min within reach</span>
                  {a.said ? <Badge variant="secondary">said the word</Badge> : null}
                  <Badge variant={a.paid ? "default" : a.attended ? "secondary" : "outline"}>{attendeeWords(a)}</Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">Nobody has come near the herald yet.</p>
          )}
          {v.payouts.length ? (
            <div className="flex flex-col gap-1">
              <p className="font-medium">Paid</p>
              {v.payouts.map((p) => (
                <p key={p.character}>
                  {p.character}: {p.result ?? "waiting for their next login"}
                </p>
              ))}
            </div>
          ) : null}
          {v.earlier?.length ? (
            <div className="flex flex-col gap-1">
              <p className="font-medium">Earlier years</p>
              {v.earlier.map((e) => (
                <p key={e.year} className="text-muted-foreground">
                  {e.year}: {resultWords(e.result)}
                </p>
              ))}
            </div>
          ) : null}
          {loaded.data?.canClose && (v.state === "open" || v.state === "closing") ? (
            <div>
              <Button variant="outline" disabled={busy} onClick={() => void close()}>
                Close it now and pay
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </Section>
  );
}

function DetailsEditor({ kind, data, problems, onChange }: { kind: ContentKind; data: string; problems: readonly FieldProblem[]; onChange: (data: string) => void }) {
  const held = detailsOf(data);
  const lists = LISTS[kind] ?? [];
  const fields = DETAILS[kind] ?? [];
  const write = (next: Record<string, unknown>) => onChange(dataOf(next));
  const set = (key: string, value: unknown) => write(detailSet(held, key, value));
  return (
    <div className="flex flex-col gap-4">
      {kind === "event" ? <HolidayPicker value={typeof held.holiday === "string" ? held.holiday : ""} onChange={(v) => set("holiday", v || undefined)} /> : null}
      {kind === "event" ? <AttendanceEditor value={held.attendance} holiday={typeof held.holiday === "string" ? held.holiday : undefined} problems={problems} onChange={(v) => set("attendance", v)} /> : null}
      {kind === "place" ? <PlacePicker planet={typeof held.planet === "string" ? held.planet : undefined} onPick={(p) => write({ ...held, planet: p.planet, x: p.x, z: p.z })} /> : null}
      {kind === "place" ? <PlaceCheck planet={held.planet} x={held.x} z={held.z} onUse={(x, z) => write({ ...held, x, z })} /> : null}
      {fields.length ? (
        <div className="flex flex-wrap gap-4">
          {fields.map((field) => (
            <div key={field.key} className="flex min-w-40 flex-col gap-1.5">
              <span className="flex items-baseline gap-2">
                <Label htmlFor={`detail-${field.key}`}>{field.label}</Label>
                <WriterMark part={`data.${field.key}`} />
                <SuggestButton field={field.key} label={field.label} />
              </span>
              {field.key === "planet" ? (
                <PlanetSelect id={`detail-${field.key}`} label={field.label} className="w-56" value={typeof held.planet === "string" ? held.planet : undefined} onChange={(planet) => set("planet", planet)} />
              ) : field.catalog ? (
                <CatalogSelect id={`detail-${field.key}`} kind={field.catalog} label={field.label} optional={field.optional} invalid={problemOf(problems, `detail-${field.key}`)?.empty === false} value={typeof held[field.key] === "string" ? (held[field.key] as string) : undefined} onChange={(v) => set(field.key, v)} />
              ) : field.number ? (
                <Input id={`detail-${field.key}`} className="w-32" type="number" min={-8000} max={8000} step={1} placeholder={field.placeholder} aria-invalid={problemOf(problems, `detail-${field.key}`)?.empty === false} value={typeof held[field.key] === "number" ? (held[field.key] as number) : ""} onChange={(e) => set(field.key, e.target.value === "" || Number.isNaN(Number(e.target.value)) ? undefined : Number(e.target.value))} />
              ) : (
                <Input id={`detail-${field.key}`} className="w-56" placeholder={field.placeholder} aria-invalid={problemOf(problems, `detail-${field.key}`)?.empty === false} value={typeof held[field.key] === "string" ? (held[field.key] as string) : ""} onChange={(e) => set(field.key, e.target.value.trim().toLowerCase())} />
              )}
              <Suggested field={field.key} label={field.label} />
              {problemOf(problems, `detail-${field.key}`) ? <Problem of={problemOf(problems, `detail-${field.key}`)} /> : field.help ? <p className="max-w-64 text-xs text-muted-foreground">{field.help}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
      {lists.map((list) => {
        const held_ = held[list.key];
        const lines = Array.isArray(held_) ? held_.filter((line): line is string => typeof line === "string") : [];
        return (
          <div key={list.key} className="flex flex-col gap-1.5">
            <span className="flex items-baseline gap-2">
              <Label>{list.label} (optional)</Label>
              <WriterMark part={`data.${list.key}`} />
            </span>
            <p className="max-w-2xl text-xs text-muted-foreground">{list.help}</p>
            <Lines id={`detail-${list.key}`} label={list.label} value={lines} add={list.add} placeholder={list.placeholder} max={list.max} length={list.length} onChange={(next) => write({ ...held, [list.key]: next })} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * The details an entry holds that its kind does not have (#494). The service refuses a save with one, so an entry
 * kept from before it did is shown with each of them, what it holds, and a button that takes it out. Nothing adds one.
 */
function StrayDetails({ kind, data, problem, onChange }: { kind: ContentKind; data: string; problem?: FieldProblem; onChange: (data: string) => void }) {
  const stray = strayDetails(kind, data);
  if (!stray.length) return null;
  const held = detailsOf(data);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-destructive/50 p-3">
      <Label>Fields this entry cannot keep</Label>
      <Problem of={problem} />
      <ul aria-label="Fields this entry cannot keep" className="flex flex-col gap-1.5">
        {stray.map((key) => (
          <li key={key} className="flex flex-wrap items-baseline gap-2 text-sm">
            <span className="font-medium">{key}</span>
            <span className="min-w-0 break-words text-muted-foreground">{strayWords(held[key])}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => onChange(dataOf(detailSet(held, key, undefined)))}>
              Take out {key}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What the driver's tool `draft` says a story's data holds (/api/tools): the story's form is drawn from it, and set_story is cut from it. */
function useStoryData(on: boolean): Record<string, FieldSpec> | undefined {
  const [data, setData] = useState<Record<string, FieldSpec>>();
  useEffect(() => {
    if (!on) return;
    let current = true;
    api.tools().then(
      (v) => current && setData(v.tools.find((t) => t.name === "draft")?.parameters.properties?.data?.properties),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [on]);
  return data;
}

const STORY_PARTS = STORY_FIELDS.map((name) => `data.${name}`);

/** A story's quests and their steps, as the fields the Writer fills in. Closed until asked for, or until the Writer wrote them: a person reads what it wrote. */
function StoryEditor({ id, data, all, problem, onChange }: { id?: string; data: string; all?: Record<string, FieldSpec>; problem?: FieldProblem; onChange: (data: string) => void }) {
  const studio = useHas()("studio");
  const written = useWriterSet(STORY_PARTS);
  // a refused save, a problem or a change of the Writer's that names a quest opens the steps, after the person's own choice: its parts open in them (#590)
  const told = useContext(PartsToldContext);
  const [chosen, setChosenAt] = useState<{ open: boolean; seq: number }>();
  const setChosen = (next: boolean) => setChosenAt({ open: next, seq: told.seq });
  const toldQuests = told.seq > (chosen?.seq ?? 0) && (!!told.all || told.wheres.some((ws) => ws.some((w) => w.startsWith("quest "))));
  const open = toldQuests || (chosen?.open ?? written);
  const spec: FieldSpec | undefined = all?.quests ? { type: "object", additionalProperties: false, required: ["quests"], properties: { quests: all.quests, ...(all.level ? { level: all.level } : {}), ...(all.by ? { by: all.by } : {}), ...(all.for ? { for: all.for } : {}) } } : undefined;
  return (
    <div className="flex flex-col gap-3">
      {studio ? <p className="text-sm text-muted-foreground">The Writer writes the quests and their steps here from what you describe in the box above.</p> : null}
      {spec ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setChosen(!open)}>
            {open ? "Close the steps" : id ? "Change the steps by hand" : "Write the steps by hand"}
          </Button>
          <WriterMark part={STORY_PARTS} />
        </div>
      ) : null}
      <Problem of={problem} />
      {open && spec ? <Group id="story" spec={spec} value={detailsOf(data)} onChange={(v) => onChange(JSON.stringify(isRecord(v) ? v : {}))} /> : null}
    </div>
  );
}

/**
 * A kind in its four parts, beside the form: what it is, who it reaches, the game system that carries it, what a player
 * sees. An arc pattern has a card of its own (#482, D4): it is stored as an arc.
 */
function KindCard({ kind, pattern = false }: { kind: ContentKind; pattern?: boolean }) {
  const words = pattern ? ARC_PATTERN : KINDS[kind];
  return (
    <Card className="@min-[49rem]/main:sticky @min-[49rem]/main:top-4 @min-[49rem]/main:order-last">
      <CardHeader>
        <CardTitle className="text-base first-letter:uppercase">{words.label}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <dl className="flex flex-col gap-3">
          {KIND_PARTS.map((part) => (
            <div key={part.key} className="flex flex-col gap-0.5">
              <dt className="text-xs font-medium text-muted-foreground">{part.label}</dt>
              <dd>{words[part.key]}</dd>
            </div>
          ))}
        </dl>
        {kind === "arc" && !pattern ? (
          <dl className="flex flex-col gap-3 border-t pt-4">
            {ARC_FACTS.map((fact) => (
              <div key={fact.label} className="flex flex-col gap-0.5">
                <dt className="text-xs font-medium text-muted-foreground">{fact.label}</dt>
                <dd>{fact.text}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** A line of "Still needed" that names a part of a list that folds: a phase, a quest, a step. */
const NAMES_A_PART = /\b(phase|quest|step|option|cast|beat) \d/i;

function Editor({ initial, id, own, onSaved }: { initial: LoreDraft; id?: string; own?: string[]; onSaved: (c: Content) => void }) {
  // The form is held in a store outside React (lib/form-store.ts): a form tool the Writer calls changes it from there.
  const [store] = useState(() => createFormStore(initial));
  const draft = useStore(store, (state) => state.draft);
  const steps = useStore(store, (state) => state.steps);
  const turn = useStore(store, (state) => state.turn);
  const marks = useStore(store, (state) => state.marks);
  const [saving, setSaving] = useState(false);
  // what the form tells its folding lists (#590): the parts a refusal names, or the Writer changed, open
  // A refusal's problems carry the path of their part when the service gives one; otherwise their words are read
  // against the form's data (lib/parts.ts, wordsWhere). The refused ones mark the folded lines.
  const [told, setTold] = useState<PartsTold>(NOTHING_TOLD);
  const formRoot = useRef<HTMLDivElement>(null);
  const tell = useCallback((wheres: ReadonlyArray<readonly string[]>, o: { refused?: boolean; all?: boolean } = {}) => setTold((last) => toldAfter(last, wheres, o)), []);
  const wheresOf = (texts: readonly string[]): string[][] => texts.map((t) => wordsWhere(t, detailsOf(store.getState().draft.data)));
  const set = store.getState().set;
  const dated = draft.kind === "event";
  const example = KINDS[draft.kind].example;
  // what is wrong as it stands, said on each field while the person types; the service still decides on save
  // what the Writer may choose from on this server, when the game listed it: its planets, and for an arc or a theme its war regions and resource classes
  const { planets } = usePlanets();
  const isArc = draft.kind === "arc";
  const { regions, classes } = useArcLists(isArc || draft.kind === "theme");
  const regionNames = useMemo(() => regions.map((r) => r.name), [regions]);
  const problems = formProblems(draft, { regions: regionNames });
  // one list under the save button: the form's own fields by their labels, then an arc's fields with the reason (lib/arc-form.ts)
  const arcNeeded = useArcNeeded(draft);
  // who it is for (#496): levels that cross, or sides and levels on an event that is for everyone, are refused on save
  const whoNeeded = takesWho(draft.kind) ? [...(levelsProblem(draft.where.levels) ? ["Which levels: the lowest is above the highest"] : []), ...(forEveryone(draft.kind, draft.data) && (draft.where.sides?.length || draft.where.levels?.min !== undefined || draft.where.levels?.max !== undefined) ? ["Who and where: this event is for everyone"] : [])] : [];
  const needed = [...stillNeeded(draft.kind === "arc" ? problems.filter((p) => p.field !== "ends") : problems), ...arcNeeded, ...whoNeeded];
  const wrong = (field: string) => problemOf(problems, field)?.empty === false;
  const lists = useMemo(() => ({ planets: planets?.map((p) => p.planet), regions: regionNames, regionLabels: Object.fromEntries(regions.map((r) => [r.name, r.label])), classes: classes.map((c) => c.name) }), [planets, regions, regionNames, classes]);
  // an arc's form has the tools for its rows beside set_fields (lib/arc-tools.ts)
  // and a story's form has set_story, cut from what the driver says a story's data holds
  const storyData = useStoryData(draft.kind === "story");
  const tools = useMemo(() => {
    const story = draft.kind === "story" ? setStoryTool(storyData, lists) : undefined;
    return [setFieldsTool(draft.kind, lists), ...(isArc ? arcTools(lists) : []), ...(story ? [story] : [])];
  }, [draft.kind, isArc, lists, storyData]);
  // a suggestion for one field (lib/suggest.ts): asked through the box, shown beside the field, in the form only after Use
  const suggestions = useStore(store, (state) => state.suggestions);
  const [writer, setWriter] = useState<Writer>();
  const [writerBusy, setWriterBusy] = useState(false);
  const [asking, setAsking] = useState<string>();
  // the field the Writer was last asked a suggestion for: suggest_field is held to it
  const askedFor = useRef("");
  const onBusy = useCallback((busy: boolean) => {
    setWriterBusy(busy);
    if (!busy) setAsking(undefined);
  }, []);
  const suggesting = useMemo<Suggesting>(
    () => ({
      fields: writer ? suggestedFields(draft.kind) : [],
      ask: (field) => {
        const tool = suggestFieldTool(draft.kind, field, lists);
        // one at a time: the Studio service has not said it is at work until the conversation is made
        if (!writer || !tool || asking) return;
        askedFor.current = field;
        setAsking(field);
        writer.ask(suggestAsk(field), { job: "suggest", field, tools: [tool] });
      },
      busy: writerBusy || asking !== undefined,
      asking,
      suggestions,
      use: (field) => {
        const suggestion = store.getState().suggestions[field];
        if (!suggestion) return;
        const built = suggestionUsed(store.getState().draft, suggestion, lists);
        if (built.ok) store.getState().take(built.draft, field);
        else toast.error(built.problems.join(" "));
      },
      dismiss: (field) => store.getState().dismiss(field),
    }),
    [writer, draft.kind, lists, writerBusy, asking, suggestions, store],
  );
  /** The Writer suggests a value for the field the person asked about: held to the form's rules and the check, shown, not set. */
  async function writerSuggests(args: unknown): Promise<string> {
    const field = askedFor.current;
    let suggestion: Suggestion | undefined;
    const done = await applied({
      now: () => store.getState().draft,
      build: (form) => {
        const built = suggestField(form, args, field, lists);
        suggestion = built.ok ? built.suggestion : undefined;
        return built;
      },
      check: (form) => api.checkContent(standIn(entryOf(form, id))),
    });
    if (!done.ok || !suggestion) {
      const problems = done.ok ? ["no value was given"] : done.problems;
      store.getState().refuse(refusedLine(problems));
      throw new Error(notSuggestedAnswer(problems));
    }
    store.getState().suggest(suggestion);
    return suggestedAnswer(field);
  }
  /** The Writer calls a form tool: the form's rules, then the service's check that saves nothing (lib/form-tools.ts). */
  async function writerRuns(tool: string, args: unknown): Promise<string> {
    if (tool === "suggest_field") return writerSuggests(args);
    const before = store.getState().draft.data;
    const done = await applied({
      now: () => store.getState().draft,
      build: (form) => (tool === "set_fields" ? setFields(form, args, lists) : tool === "set_story" ? setStory(form, args, storyData, lists) : arcTool(tool, form, args, lists)),
      check: (form) => api.checkContent(standIn(entryOf(form, id))),
    });
    if (!done.ok) {
      store.getState().refuse(refusedLine(done.problems));
      tell(wheresOf(done.problems), { refused: true });
      throw new Error(refusedAnswer(done.problems));
    }
    tell(changedParts(detailsOf(before), detailsOf(done.draft.data)).map((w) => [w]));
    // a tool of an arc's rows and set_story say what they did in their own words; set_fields names the fields it set
    store.getState().write(done.draft, done.line ?? setLine(done.set));
    return done.line ? didAnswer(done.draft, done.line, done.check) : setAnswer(done.draft, done.set, done.check);
  }
  async function save() {
    setSaving(true);
    // what the last save was refused for is marked until the next one
    if (told.refused) tell([]);
    try {
      const saved = await api.saveContent(entryOf(draft, id));
      store.getState().saved();
      toast.success(id ? "Saved as a new version" : "Draft created");
      onSaved(saved);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      toast.error(why);
      // each problem's parts: the paths the service sent, or the words of the sentence
      const wheres = e instanceof Refused && e.located.length ? locatedWheres(e.located) : wheresOf([why]);
      tell(wheres, { refused: true });
      revealParts(wheres.flat(), formRoot.current);
    } finally {
      setSaving(false);
    }
  }
  return (
    <PartsTelling told={told}>
    <WriterMarks marks={marks}>
    <SuggestingFields value={suggesting}>
    <div ref={formRoot} className="grid items-start gap-4 @min-[49rem]/main:grid-cols-[minmax(0,1fr)_20rem]">
      <KindCard kind={draft.kind} pattern={isPattern(draft.kind, draft.data)} />
      <Card>
        <CardContent className="flex flex-col gap-4">
          <DescribeBox
            kind={draft.kind}
            entry={id}
            fields={() => readBack(store.getState().draft)}
            job={draft.kind === "story" ? "story" : draft.kind === "arc" ? "arc" : "chat"}
            tools={tools}
            run={writerRuns}
            steps={steps.filter((step) => step.turn === turn)}
            onAsk={() => store.getState().ask()}
            onUndo={(step) => store.getState().undo(step)}
            onUndoAll={() => store.getState().undoTurn()}
            placeholder={id ? "What should change. For example: shorten the summary, and say the Hutts already know." : "What the entry is about, in a sentence or two. For example: a spice shortage on Tatooine, smugglers profit, the Hutts are nervous."}
            after="save it yourself"
            onWriter={setWriter}
            onBusy={onBusy}
          />
          {id ? null : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="kind">Kind</Label>
              <Select value={draft.kind} onValueChange={(v) => set("kind", v as ContentKind)}>
                <SelectTrigger id="kind" className="w-64">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KIND_GROUPS.map((group) => (
                    <SelectGroup key={group.title}>
                      <SelectLabel>{group.title}</SelectLabel>
                      {group.kinds.map((k) => (
                        <SelectItem key={k} value={k}>
                          {kindLabel(k)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="flex items-baseline gap-2">
                <Label htmlFor="title">Title</Label>
                <WriterMark part="title" />
                <SuggestButton field="title" label="Title" />
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{used(draft.title, "title")}</span>
            </div>
            <Input id="title" placeholder={example.title} aria-invalid={wrong("title")} value={draft.title} onChange={(e) => set("title", e.target.value)} />
            <Suggested field="title" label="Title" />
            <Problem of={problemOf(problems, "title")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="flex items-baseline gap-2">
                <Label htmlFor="summary">Summary</Label>
                <WriterMark part="summary" />
                <SuggestButton field="summary" label="Summary" />
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{used(draft.summary, "summary")}</span>
            </div>
            <Input id="summary" placeholder={example.summary} aria-invalid={wrong("summary")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} />
            <Suggested field="summary" label="Summary" />
            {problemOf(problems, "summary") ? <Problem of={problemOf(problems, "summary")} /> : <p className="text-xs text-muted-foreground">What an agent sees when it skims the lore.</p>}
          </div>
          <WhereItApplies kind={draft.kind} data={draft.data} value={draft.where} own={own} onChange={(where) => set("where", where)} />
          {draft.kind === "arc" && draft.where.on && outsidePlanets(draft.data, draft.where.planets).length ? (
            <div role="alert" className="text-xs text-destructive">
              Outside the planets ticked, so it would be refused on save: {outsidePlanets(draft.data, draft.where.planets).join("; ")}. Move it, or tick its planet.
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="flex items-baseline gap-2">
                <Label htmlFor="text">Text</Label>
                <WriterMark part="text" />
                <SuggestButton field="text" label="Text" />
              </span>
              <span className="text-xs text-muted-foreground tabular-nums">{used(draft.text, "text")}</span>
            </div>
            <Textarea id="text" rows={12} placeholder={example.text} aria-invalid={wrong("text")} value={draft.text} onChange={(e) => set("text", e.target.value)} />
            <Suggested field="text" label="Text" />
            {problemOf(problems, "text") ? <Problem of={problemOf(problems, "text")} /> : <p className="text-xs text-muted-foreground">Written for a game master who was not in the room.</p>}
          </div>
          {dated ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="flex items-baseline gap-2">
                  <Label htmlFor="starts">Starts</Label>
                  <WriterMark part="starts" />
                </span>
                <Input id="starts" type="datetime-local" value={draft.starts} onChange={(e) => set("starts", e.target.value)} />
                <Problem of={problemOf(problems, "starts")} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="flex items-baseline gap-2">
                  <Label htmlFor="ends">Ends</Label>
                  <WriterMark part="ends" />
                </span>
                <Input id="ends" type="datetime-local" aria-invalid={wrong("ends")} value={draft.ends} onChange={(e) => set("ends", e.target.value)} />
                <Problem of={problemOf(problems, "ends")} />
              </div>
              {/* the one word of when an event takes beside its dates (packages/core/when.ts): kept as data.schedule.repeat */}
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <span className="flex items-baseline gap-2">
                  <label className="flex items-center gap-2 text-sm font-medium" htmlFor="repeat">
                    <input
                      id="repeat"
                      type="checkbox"
                      aria-invalid={wrong("repeat")}
                      checked={repeatsYearly(draft.data)}
                      onChange={(e) => {
                        const next = repeatSet(detailsOf(draft.data), e.target.checked);
                        set("data", Object.keys(next).length ? dataOf(next) : "");
                      }}
                    />
                    Every year
                  </label>
                  <WriterMark part="data.schedule" />
                </span>
                {problemOf(problems, "repeat") ? <Problem of={problemOf(problems, "repeat")} /> : <p className="max-w-2xl text-xs text-muted-foreground">{whenLine(draft) ?? "Ticked: the time from starts to ends comes back each year by itself, with its holiday and its attendance."}</p>}
              </div>
            </div>
          ) : null}
          {draft.kind === "arc" ? (
            <>
              {typeof detailsOf(draft.data).audience === "string" && detailsOf(draft.data).audience ? (
                <div role="note" aria-label="A line of who it is for" className="flex flex-col gap-1.5 rounded-md border border-dashed p-3">
                  <span className="flex items-baseline gap-2 text-sm font-medium">
                    A line of who it is for, kept from before
                    <WriterMark part="data.audience" />
                  </span>
                  <p className="text-sm">&ldquo;{detailsOf(draft.data).audience as string}&rdquo;</p>
                  <p className="text-xs text-muted-foreground">Agents are told this line as written, and nothing holds it. Replace this line with who and where: tick the sides and pick the levels above, then take the line out.</p>
                  <div>
                    <Button type="button" variant="outline" size="sm" onClick={() => set("data", dataOf(audienceSet(detailsOf(draft.data), "")))}>
                      Take the line out
                    </Button>
                  </div>
                </div>
              ) : null}
              <PatternEditor data={draft.data} title={draft.title} summary={draft.summary} onChange={(data) => set("data", data)} />
              <PhasesEditor data={draft.data} onChange={(data) => set("data", data)} />
              {isRecord(detailsOf(draft.data).pattern) ? null : <WhenItRuns id={id} data={draft.data} starts={draft.starts} ends={draft.ends} onData={(data) => set("data", data)} onStarts={(v) => set("starts", v)} onEnds={(v) => set("ends", v)} />}
            </>
          ) : draft.kind === "theme" ? (
            <ThemeTime data={draft.data} starts={draft.starts} ends={draft.ends} problems={problems} onData={(data) => set("data", data)} onStarts={(v) => set("starts", v)} onEnds={(v) => set("ends", v)} />
          ) : draft.kind === "story" ? (
            <StoryEditor id={id} data={draft.data} all={storyData} problem={problemOf(problems, "story")} onChange={(data) => set("data", data)} />
          ) : (
            <DetailsEditor kind={draft.kind} data={draft.data} problems={problems} onChange={(data) => set("data", data)} />
          )}
          <StrayDetails kind={draft.kind} data={draft.data} problem={problemOf(problems, "details-stray")} onChange={(data) => set("data", data)} />
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={save} disabled={saving || needed.length > 0}>
              {id ? "Save a new version" : "Create draft"}
            </Button>
            {needed.length ? (
              <ul aria-label="Still needed" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <li>Still needed:</li>
                {needed.map((label) => (
                  <li key={label}>
                    {NAMES_A_PART.test(label) ? (
                      // a line that names a part opens it and goes there (#590)
                      <Badge asChild variant="outline" className="h-auto cursor-pointer text-left whitespace-normal hover:bg-muted">
                        <button
                          type="button"
                          title="Open it and go there"
                          onClick={() => {
                            const wheres = wordsWhere(label, detailsOf(draft.data));
                            tell([wheres]);
                            revealParts(wheres, formRoot.current);
                          }}
                        >
                          {label}
                        </button>
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="h-auto text-left whitespace-normal">
                        {label}
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
    </SuggestingFields>
    </WriterMarks>
    </PartsTelling>
  );
}

export function LoreNewPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = params.get("kind");
  const kind = (CONTENT_KINDS as readonly string[]).includes(asked ?? "") ? (asked as ContentKind) : "theme";
  const saved = (c: Content) => void navigate(`/lore/${c.id}`);
  return (
    <Page title="New lore entry" hint={LORE_LINE}>
      <Editor initial={{ ...EMPTY_DRAFT, kind }} onSaved={saved} />
    </Page>
  );
}

/** Start an approved story for a character: its quests go into their journal and the server runs it from there. */
function StartStory({ id }: { id: string }) {
  const tools = useTools();
  const navigate = useNavigate();
  const [player, setPlayer] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  if (!tools) return null;
  if (!tools.actions) return <ActionsOff />;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Start it for a character</CardTitle>
        <CardDescription>The first quest goes into their journal. A character who is offline gets it at their next login.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Input aria-label="Character to start the story for" className="w-56" placeholder="kira" value={player} onChange={(e) => setPlayer(e.target.value)} />
          <Button
            disabled={busy || !player.trim()}
            onClick={async () => {
              setBusy(true);
              const r = await act("story", { action: "start", plan: id, player: player.trim() });
              setBusy(false);
              if (!r || r.isError) return;
              setSaid(r.text);
              const story = /as story (\S+):/.exec(r.text)?.[1];
              if (story) await navigate(`/stories/${story}`);
            }}
          >
            Start
          </Button>
        </div>
        {said ? <p className="text-sm text-muted-foreground">{said}</p> : null}
      </CardContent>
    </Card>
  );
}

/** Rehearse a story in game for a test or team character (#334): one step alone, or the whole story, nothing paid or kept. */
function RehearseStory({ content }: { content: Content }) {
  const tools = useTools();
  const rules = useLoad(() => api.ruleset().catch(() => undefined), []);
  const running = useLoad(() => api.get<{ rehearsals: Rehearsal[]; ended?: Rehearsal[] }>("rehearsals").catch(() => ({ rehearsals: [] as Rehearsal[], ended: [] as Rehearsal[] })), []);
  const steps = planSteps(content.data);
  const [player, setPlayer] = useState("");
  const [pick, setPick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string>();
  if (!tools) return null;
  const allowed = rehearsalsOn(rules.data);
  const mine = (running.data?.rehearsals ?? []).filter((r) => r.content === content.id);
  const past = endedOf(running.data?.ended, content.id);
  const run = async (args: Record<string, unknown>) => {
    setBusy(true);
    const r = await act("story", args);
    setBusy(false);
    if (r && !r.isError) setSaid(r.text);
    running.reload();
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Rehearse it in game</CardTitle>
        <CardDescription>
          Play it for one test or team character: nothing is paid or kept. Nothing is placed while another player is within 32 m.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {!allowed.on ? (
          <p className="text-muted-foreground">{allowed.why}</p>
        ) : !tools.actions ? (
          <ActionsOff />
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input aria-label="Character to rehearse it with" className="w-56" placeholder="kira" value={player} onChange={(e) => setPlayer(e.target.value)} />
              <select aria-label="The step to try" className="h-9 rounded-md border bg-background px-2 text-sm" value={pick} onChange={(e) => setPick(Number(e.target.value))}>
                {steps.map((st, i) => (
                  <option key={`${st.quest}-${st.step}`} value={i}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy || !player.trim() || !steps[pick]} onClick={() => void run({ action: "rehearse", plan: content.id, player: player.trim(), quest: steps[pick]?.quest, step: steps[pick]?.step })}>
                Try this step in game
              </Button>
              <Button size="sm" variant="outline" disabled={busy || !player.trim()} onClick={() => void run({ action: "rehearse", plan: content.id, player: player.trim() })}>
                Rehearse from the start
              </Button>
            </div>
          </div>
        )}
        {mine.map((r) => (
          <div key={r.id} className="flex flex-col gap-2 rounded-md border p-3">
            <p>{rehearsalLine(r, (iso) => when(iso))}</p>
            {tools.actions ? (
              <div className="flex flex-wrap gap-2">
                {allowed.on ? (
                  <>
                    <Button size="sm" variant="outline" disabled={busy} title="The step once more where the character stands now, from the draft as it is saved now" onClick={() => void run({ action: "rehearsal", player: r.player, move: "again" })}>
                      Again, where they stand
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void run({ action: "rehearsal", player: r.player, move: "next" })}>
                      Next step
                    </Button>
                    {r.mode === "step" ? (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run({ action: "rehearsal", player: r.player, move: "back" })}>
                        Step before
                      </Button>
                    ) : null}
                  </>
                ) : null}
                <Button size="sm" variant="destructive" disabled={busy} onClick={() => void run({ action: "rehearsal", player: r.player, move: "end" })}>
                  End rehearsal
                </Button>
              </div>
            ) : null}
            {r.log.length ? (
              <ul className="list-disc pl-5 text-xs text-muted-foreground">
                {r.log.slice(-5).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ))}
        {said ? <p className="text-muted-foreground">{said}</p> : null}
        {past.length ? (
          <div className="flex flex-col gap-2">
            <p className="font-medium">Ended rehearsals of this draft</p>
            {past.map((r) => (
              <details key={r.id} className="rounded-md border p-3" open={r === past[0]}>
                <summary className="cursor-pointer">{endedLine(r, (iso) => when(iso))}</summary>
                {r.log.length ? (
                  <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">
                    {r.log.slice(-8).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                ) : null}
              </details>
            ))}
          </div>
        ) : null}
        <p className="text-xs text-muted-foreground">In game, the character steers it by a tell to a Game Master name: again, next, back or end.</p>
      </CardContent>
    </Card>
  );
}

/** A story's outline, its quests and their steps folding to one line each (#590); the text whole when it cannot be cut. */
function StoryOutline({ outline }: { outline: string }) {
  const cut = useMemo(() => outlineParts(outline), [outline]);
  const quests = useParts(cut?.quests.length ?? 0, "quest");
  if (!cut) {
    return (
      <Card>
        <CardContent className="text-sm leading-relaxed whitespace-pre-wrap">{outline}</CardContent>
      </Card>
    );
  }
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 text-sm">
        {cut.head.length ? <p className="text-muted-foreground">{cut.head.join(" ")}</p> : null}
        <PartsBar parts={quests} label="Quests" />
        {cut.quests.map((q, i) => (
          <Part key={quests.key(i)} parts={quests} i={i} name="Quest" line={{ title: q.title, facts: [`${q.steps.length} ${q.steps.length === 1 ? "step" : "steps"}: ${q.steps.map((st) => st.kind).join(" → ")}`, ...q.pays] }}>
            <OutlineSteps quest={q} />
          </Part>
        ))}
      </CardContent>
    </Card>
  );
}

/** The steps of one quest of a story's outline, each folding to its first line. */
function OutlineSteps({ quest }: { quest: NonNullable<ReturnType<typeof outlineParts>>["quests"][number] }) {
  const steps = useParts(quest.steps.length, "step");
  return (
    <div className="flex flex-col gap-2">
      {quest.text.length ? <p className="leading-relaxed whitespace-pre-wrap">{quest.text.join("\n")}</p> : null}
      <PartsBar parts={steps} label="Steps" />
      {quest.steps.map((st, i) => {
        // "The well: Travel at The well (tatooine 10, 20)." The title before the first colon, what happens after it
        const colon = st.line.indexOf(": ");
        const title = colon > 0 ? st.line.slice(0, colon) : st.line;
        const first = colon > 0 ? st.line.slice(colon + 2) : "";
        return (
          <Part key={steps.key(i)} parts={steps} i={i} name="Step" line={{ title, kind: st.kind, facts: first ? [firstWords(first, 160)] : [] }}>
            <div className="leading-relaxed whitespace-pre-wrap">{[first, ...st.more].filter(Boolean).join("\n")}</div>
          </Part>
        );
      })}
      {quest.pays.length ? <p className="text-muted-foreground">{quest.pays.join(" ")}</p> : null}
    </div>
  );
}

export function LoreItemPage() {
  const { id = "" } = useParams();
  // keyed: another entry's form is never drawn from the one before (#481 review)
  const detail = useLoad(() => api.get<{ content: Content; history: ContentHistory[]; outline?: string }>(`content/${id}`), [id], { keyed: true });
  async function move(to: ContentState) {
    try {
      await api.setContentState(id, to);
      toast.success(`Now ${to}`);
      detail.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  return (
    <Loading of={detail}>
      {({ content: c, history, outline }) => (
        <Page
          title={
            <span className="inline-flex items-center gap-2">
              {c.title} <StateBadge state={c.state} />
            </span>
          }
          hint={
            <>
              {kindLabel(c.kind)}{planetsBadge(c.planets) ? ` · ${planetsBadge(c.planets)}` : ""}{whoBadge(c.scope) ? ` · ${whoBadge(c.scope)}` : ""} · version {c.version} · written by {authorWord(c.author)} · updated {ago(c.updated)}
            </>
          }
          actions={
            <div className="flex flex-wrap gap-2">
              {c.kind === "arc" && c.state !== "draft" ? (
                <Button asChild>
                  <Link to={`/arcs/${c.id}`}>The arc's run</Link>
                </Button>
              ) : null}
              {/* An arc is switched on by starting it on its own page; a theme by its own switch (#486), which is not a state. */}
              {c.kind === "theme" && c.theme && (c.state === "approved" || c.state === "active") ? <ThemeSwitch id={c.id} title={c.title} on={c.theme.on} onChanged={() => detail.reload()} /> : null}
              {/* An entry of a retired kind stays archived (#482): the service refuses any other state for it. */}
              {NEXT[c.state]
                .filter((n) => !(c.kind === "arc" && n.to === "active") && !(c.kind === "theme" && c.state === "approved" && n.to === "active") && !(isRetired(c.kind) && n.to !== "archived"))
                .map((n, i) => (
                  <Button key={n.to} variant={i === 0 && c.kind !== "arc" ? "default" : "outline"} onClick={() => move(n.to)}>
                    {n.label}
                  </Button>
                ))}
            </div>
          }
        >
          <p className="text-sm text-muted-foreground">
            {c.state === "draft" ? "A draft: in-game agents do not see it." : c.kind === "theme" && (c.state === "approved" || c.state === "active") ? "In the lore: in-game agents are told it while it is in force (approved, switched on, and its time has come)." : c.state === "approved" || c.state === "active" ? "In the lore: in-game agents read it." : "Kept, but not shown to in-game agents."}
            {c.when ? ` Now: ${c.when}.` : ""}
            {c.kind === "theme" && c.theme && (c.state === "approved" || c.state === "active") ? ` Its time: ${c.theme.time}.${c.theme.state !== "in_force" && c.theme.why && !c.when?.includes(c.theme.why) ? ` Why it is not told now: ${c.theme.why}.` : ""}${c.theme.switchedBy && c.theme.on ? ` Switched on by ${c.theme.switchedBy}${c.theme.switchedAt ? `, ${when(c.theme.switchedAt)}` : ""}.` : ""}` : ""}
            {c.kind === "theme" && c.state === "ended" ? " A theme is ended by this application when its time cannot come again (its end has passed and it does not come back every year, or the arc it went with is over). To tell it again: give it a new time, save, and Switch on again." : ""}
            {c.kind === "event" && c.state === "ended" ? " A server event is ended by this application when its end has passed and it does not come back every year (its History says who ended it). To run it again: give it new dates, save, and Switch on again." : ""}
          </p>
          {c.warnings?.length ? (
            <Section title="Its dates overlap what is planned">
              <Card className="border-amber-500">
                <CardContent className="flex flex-col gap-2 text-sm">
                  <ul className="flex list-disc flex-col gap-1 pl-5 text-amber-700 dark:text-amber-400">
                    {c.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <p className="text-muted-foreground">A warning, not a refusal: approve it as it is if both should run, or change its dates below (When it runs). The Roadmap page shows it beside the others.</p>
                </CardContent>
              </Card>
            </Section>
          ) : null}
          {c.kind === "story" && (c.state === "approved" || c.state === "active") ? <StartStory id={c.id} /> : null}
          {c.kind === "story" && c.state !== "archived" ? <RehearseStory content={c} /> : null}
          {c.kind === "event" ? <EventAttendance id={c.id} /> : null}
          {c.kind === "story" && outline ? (
            <Section title="What happens, step by step">
              <StoryOutline outline={outline} />
            </Section>
          ) : null}
          {isRetired(c.kind) ? (
            <Section title="Its words">
              <Card>
                <CardHeader>
                  <CardDescription>{RETIRED_NOTE}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 text-sm">
                  <p className="font-medium">{c.summary}</p>
                  <p className="leading-relaxed whitespace-pre-wrap">{c.text}</p>
                </CardContent>
              </Card>
            </Section>
          ) : (
          <Editor key={`${c.id}:${c.version}`} id={c.id} own={c.planets} initial={{ kind: c.kind, title: c.title, summary: c.summary, text: c.text, data: c.data === "{}" ? "" : JSON.stringify(JSON.parse(c.data), null, 2), starts: toLocal(c.starts), ends: toLocal(c.ends), where: { on: Boolean(c.scope?.planets.length), planets: c.scope?.planets ?? [], ...(c.scope?.sides ? { sides: c.scope.sides } : {}), ...(c.scope?.levels ? { levels: c.scope.levels } : {}) } }} onSaved={() => detail.reload()} />
          )}
          <Section title="History">
            <Card>
              <CardContent className="flex flex-col divide-y text-sm">
                {history.map((h, i) => (
                  <div key={`${h.ts}-${i}`} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="text-muted-foreground tabular-nums">{when(h.ts)}</span>
                    <Badge variant="secondary">{h.what}</Badge>
                    <span className="text-muted-foreground">by {h.who}</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </Section>
        </Page>
      )}
    </Loading>
  );
}
