// The arc editors of the lore form: what starts an arc from the resource market, its phases with what each pays and
// puts into the world, and how it can end. Every value with a fixed set of choices is picked, every number has its
// range, and each field says what is wrong with it while a person types: the rules are lib/arc-form.ts, which mirrors
// what the service refuses when the arc is saved.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { PlaceCheck, PlacePicker } from "@/components/place-picker";
import { PlanetSelect } from "@/components/planet-picker";
import { CatalogSelect } from "@/components/catalog-select";
import type { CatalogKind } from "@/lib/catalog";
import { WriterMark } from "@/components/writer-mark";
import { Part, PartsBar } from "@/components/parts";
import { inside, marksOf, phaseLine } from "@/lib/parts";
import { useParts } from "@/lib/parts-state";
import { WriterMarksContext } from "@/lib/writer-marks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ARC_LIMITS, ARC_REWARD_KINDS, ARC_SLOTS, ARC_WEATHERS, ARC_WORLD_KINDS, arcProblems, fillSlots, insertAt, missingList, previewSample, regionLabel, regionPlanet, regionsOf, type ArcProblem, type LiveType, type WarRegion } from "@/lib/arc-form";
import { atRichest, PATTERN_SLOTS, setRichest, untilFrom, warUntilFrom, type Pattern } from "@/lib/arcs";
import { WarUntilFields } from "@/components/war-until";
import { asShown, dataOf, detailsOf, EMPTY_PHASE, outcomeAdded, outcomeLabelled, outcomesChanged, outcomesOf, patternChanged, patternSet, phaseAdded, phaseChanged, phaseRemoved, phasesOf, rewardChanged, withPhases, worldChanged, worldPatched } from "@/lib/form-changes";
import { api, type ArcOutcome, type ArcPhase, type ArcReward, type Content, type WorldSpec } from "@/lib/api";
import { EVENT_TOKEN_OPTIONS } from "@/lib/attendance";
import { useLoad } from "@/lib/live";
import { budgetLine, creditsWorth, lootRowWords, payoutLevels, rewardRules, type TableRow as LevelRow } from "@/lib/payout";
import { capsOf, capsOffLine, type Caps } from "@/lib/rules";
import type { ResourcesView } from "@/lib/resources";
import { isRecord } from "@/lib/schema";
import { planetName } from "@/lib/scope";
import { useHas } from "@/lib/server";
import { cn } from "@/lib/utils";

const num = (n: number) => Math.round(n).toLocaleString("en-US");
const number = (value: string) => (value === "" || Number.isNaN(Number(value)) ? undefined : Number(value));

// ---------------------------------------------------------------- what this server can list

interface Lists {
  classes: Array<{ name: string; label: string; planets: string[] }>;
  classesProblem?: string;
  regions: WarRegion[];
  regionsProblem?: string;
  /** The live resource types of the newest reading; none when this server has no report. */
  live: LiveType[];
  /** The lore's cast members, to place as characters. */
  cast: Array<{ id: string; title: string }>;
  /** The lore's approved playable stories, which a phase may name (#497), with the planets they are played on. */
  stories: Array<{ id: string; title: string; planets: string[] }>;
}

const NO_LISTS: Lists = { classes: [], regions: [], live: [], cast: [], stories: [] };

// One read for every arc editor on a page.
let listsLoaded: Promise<Lists> | undefined;
const loadLists = () =>
  (listsLoaded ??= Promise.all([
    api.resourceClasses().catch((e: unknown) => ({ classes: [], problem: e instanceof Error ? e.message : String(e) })),
    api.warRegions().catch((e: unknown) => ({ regions: [], problem: e instanceof Error ? e.message : String(e) })),
    api.get<ResourcesView>("resources").catch(() => undefined),
    api.get<Content[]>("content?kind=cast").catch(() => [] as Content[]),
    api.get<Content[]>("content?kind=story").catch(() => [] as Content[]),
  ]).then(([classes, regions, report, cast, stories]) => {
    const seen = new Set<string>();
    const live = (report?.planets ?? []).flatMap((p) => p.types).filter((t) => !seen.has(t.name) && seen.add(t.name));
    return {
      classes: classes.classes,
      ...(classes.problem ? { classesProblem: classes.problem } : {}),
      regions: regions.regions,
      ...(regions.problem ? { regionsProblem: regions.problem } : {}),
      live: live.sort((a, b) => a.name.localeCompare(b.name)),
      cast: cast.filter((c) => c.state !== "archived").map((c) => ({ id: c.id, title: c.title })),
      stories: stories.filter((c) => c.state === "approved" || c.state === "active").map((c) => ({ id: c.id, title: c.title, planets: c.planets ?? [] })),
    };
  }));

/**
 * The game's lists the arc form picks from, read once for the page. `ready` is false until they have been asked for.
 * `on` false: not asked for (the lore form of another kind of entry has no use for them).
 */
export function useArcLists(on = true): Lists & { ready: boolean } {
  const [lists, setLists] = useState<Lists>();
  useEffect(() => {
    if (!on) return;
    let current = true;
    loadLists().then(
      (l) => current && setLists(l),
      () => {
        listsLoaded = undefined;
        if (current) setLists(NO_LISTS);
      },
    );
    return () => {
      current = false;
    };
  }, [on]);
  return { ...(lists ?? NO_LISTS), ready: lists !== undefined };
}

// ---------------------------------------------------------------- a field and what is wrong with it

interface FormState {
  problems: readonly ArcProblem[];
  touched: ReadonlySet<string>;
  touch: (path: string) => void;
}

const FormContext = createContext<FormState>({ problems: [], touched: new Set(), touch: () => {} });

/** The problems of an arc's structured fields, with which fields a person has been in. */
function useForm(data: string, more: { starts?: string; ends?: string } = {}): FormState {
  const lists = useArcLists();
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const problems = useMemo(
    // the three words are the lore form's own fields: only the arc's structured fields are judged here
    () => arcProblems({ title: "-", summary: "-", text: "-", data: asShown(data), starts: more.starts, ends: more.ends, lists: { classes: lists.classes.map((c) => c.name), regions: lists.regions.map((r) => r.name) } }),
    [data, more.starts, more.ends, lists.classes, lists.regions],
  );
  return { problems, touched, touch: (path) => setTouched((old) => (old.has(path) ? old : new Set(old).add(path))) };
}

/** What is wrong with the field at this path, once it should be said: a wrong value at once, an empty field after a person left it. */
function useWhy(path: string): string | undefined {
  const { problems, touched } = useContext(FormContext);
  const problem = problems.find((p) => p.path === path);
  return problem && (!problem.missing || touched.has(path)) ? problem.why : undefined;
}

/** A control with its reason under it. The control is given `invalid` to mark itself. */
function Field({ path, className, children }: { path: string; className?: string; children: (invalid: boolean) => ReactNode }) {
  const { touch } = useContext(FormContext);
  const why = useWhy(path);
  return (
    <div className={cn("flex flex-col gap-1", className)} onBlur={() => touch(path)}>
      {children(why !== undefined)}
      {why ? (
        <p role="alert" className="text-xs text-destructive">
          {why}
        </p>
      ) : null}
    </div>
  );
}

/** A number in its range: the browser keeps it inside, and the field says why when it is not. */
function Num({ path, label, value, onChange, min, max, step = 1, placeholder, className = "w-24", disabled }: { path: string; label: string; value: number | string | undefined; onChange: (value: number | undefined) => void; min: number; max: number; step?: number | "any"; placeholder: string; className?: string; disabled?: boolean }) {
  return (
    <Field path={path}>
      {(invalid) => <Input aria-label={label} aria-invalid={invalid} className={className} type="number" inputMode="decimal" min={min} max={max} step={step} placeholder={placeholder} disabled={disabled} value={value ?? ""} onChange={(e) => onChange(number(e.target.value))} />}
    </Field>
  );
}

const Words = ({ children }: { children: ReactNode }) => <span className="pt-1.5 text-muted-foreground">{children}</span>;
const Row = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn("flex flex-wrap items-start gap-2 text-sm", className)}>{children}</div>;

/** What is allowed and what is refused, as a list: a tick or a cross, then the words. */
function Rules({ rules }: { rules: Array<[ok: boolean, words: ReactNode]> }) {
  return (
    <ul className="flex flex-col gap-1 text-xs">
      {rules.map(([ok, words], i) => (
        <li key={i} className="flex items-start gap-1.5">
          {ok ? <CheckIcon aria-label="Allowed" className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" /> : <XIcon aria-label="Refused" className="mt-0.5 size-3.5 shrink-0 text-destructive" />}
          <span className="text-muted-foreground">{words}</span>
        </li>
      ))}
    </ul>
  );
}

function Tick({ label, checked, onChange, disabled, children }: { label: string; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 pt-1.5 text-sm">
      <Checkbox aria-label={label} checked={checked} disabled={disabled} onCheckedChange={(v) => onChange(v === true)} />
      {children}
    </label>
  );
}

// ---------------------------------------------------------------- a searchable select

interface Choice {
  value: string;
  label: string;
  /** A second line: where it is found, or what it is. */
  note?: string;
}

/** One or several values picked from a long list by searching it. Nothing is typed in as a value. */
function Combobox({ label, choices, value, onPick, placeholder, search, empty, className = "w-72", invalid, many }: { label: string; choices: readonly Choice[]; value: readonly string[]; onPick: (value: string) => void; placeholder: string; search: string; empty: string; className?: string; invalid?: boolean; many?: boolean }) {
  const [open, setOpen] = useState(false);
  // several: what is picked is listed beside it, and the button only adds
  const one = !many && value.length === 1 ? choices.find((c) => c.value === value[0]) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-label={label} aria-expanded={open} aria-invalid={invalid} className={cn("justify-between font-normal", className, !one && "text-muted-foreground")}>
          <span className="truncate">{one ? one.label : placeholder}</span>
          <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder={search} />
          <CommandList>
            <CommandEmpty>{empty}</CommandEmpty>
            <CommandGroup>
              {choices.map((c) => (
                <CommandItem
                  key={c.value}
                  value={`${c.label} ${c.note ?? ""} ${c.value}`}
                  data-checked={value.includes(c.value)}
                  onSelect={() => {
                    onPick(c.value);
                    if (!many) setOpen(false);
                  }}
                >
                  <span className="flex flex-col">
                    <span>{c.label}</span>
                    {c.note ? <span className="text-xs text-muted-foreground">{c.note}</span> : null}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------- slots, put in by a button

/** A text field of the form a slot can go into: any line or text, but not a search box. */
const takesSlots = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && (el.type === "text" || el.type === ""))) && !el.hasAttribute("cmdk-input") && !el.readOnly && !el.disabled;

/** What a person would call a field: its label, or the name it is read out by. */
function fieldName(el: HTMLInputElement | HTMLTextAreaElement): string {
  const label = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : undefined;
  return (label || el.getAttribute("aria-label") || "the text field").trim();
}

/**
 * The slot buttons. A slot goes into the text field the person was last in, where its cursor stands: the field is
 * changed as if it had been typed, so whichever part of the form owns the field keeps it.
 */
function SlotButtons() {
  const last = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const [name, setName] = useState<string>();
  useEffect(() => {
    const seen = (e: FocusEvent) => {
      if (!takesSlots(e.target as Element | null)) return;
      last.current = e.target as HTMLInputElement | HTMLTextAreaElement;
      setName(fieldName(last.current));
    };
    document.addEventListener("focusin", seen);
    return () => document.removeEventListener("focusin", seen);
  }, []);
  const insert = (slot: string) => {
    const el = last.current;
    if (!el || !el.isConnected) return setName(undefined);
    const next = insertAt(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, slot);
    // set it as typing would, so that the field's own change handler runs
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, next.value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(next.caret, next.caret));
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {ARC_SLOTS.map((slot) => (
          <Button key={slot} type="button" variant="outline" size="sm" className="font-mono" disabled={!name} title={PATTERN_SLOTS.find(([s]) => s === slot)?.[1]} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(slot)}>
            {slot}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{name ? `Goes into: ${name}, at the cursor.` : "Click into a text field, then a slot."}</p>
    </div>
  );
}

// ---------------------------------------------------------------- the resource market (an arc pattern)

/**
 * An arc started from the resource market (an arc pattern, #172): approved once and never run itself; each time the
 * resource report shows a new type that fits, this application writes a draft of it with the slots filled in.
 */
export function PatternEditor({ data, onChange, title = "", summary = "" }: { data: string; onChange: (data: string) => void; title?: string; summary?: string }) {
  const has = useHas();
  const lists = useArcLists();
  const form = useForm(data);
  const details = detailsOf(data);
  const pattern = isRecord(details.pattern) ? (details.pattern as unknown as Pattern) : undefined;
  // a server with no resource report has nothing that would ever fit: the section is shown only for an arc that has one
  if (!pattern && !has("resources")) return null;
  const write = (next: Pattern | undefined) => onChange(dataOf(patternSet(details, next)));
  const update = (patch: Partial<Pattern>) => write(patternChanged(pattern, patch));
  const classes = pattern?.classes ?? [];
  const labelOf = (name: string) => lists.classes.find((c) => c.name === name)?.label;
  const sample = previewSample(pattern ?? { classes: [] }, lists.live);
  const shown = { ...sample.values, planet: planetName(sample.values.planet) };
  return (
    <FormContext.Provider value={form}>
      <div className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
        <Tick label="Start this arc from the resource market" checked={pattern !== undefined} onChange={(on) => write(on ? { classes: [] } : undefined)}>
          <span className="font-medium">Start this arc from the resource market</span>
        </Tick>
        <WriterMark part="data.pattern" />
        <p className="text-xs text-muted-foreground">
          What in the economy starts this story, and what ends it? A find or a shortage of a resource can drive a story, as an oil embargo drives prices.
          <br />
          Example: a rare Kammris Iron appears on Tatooine, &quot;The Oxaxis rush on Tatooine&quot; is drafted, and its last phase ends when Oxaxis is gone.
        </p>
        {pattern ? (
          <>
            <div className="flex flex-col gap-1.5">
              <Label>Starts when a new resource type appears, of the class</Label>
              <Field path="data.pattern.classes">
                {(invalid) =>
                  lists.classes.length ? (
                    <Combobox
                      label="Resource classes"
                      many
                      invalid={invalid}
                      choices={lists.classes.map((c) => ({ value: c.name, label: c.label, note: c.planets.length ? c.planets.map(planetName).join(", ") : undefined }))}
                      value={classes}
                      placeholder="Add a class, e.g. Kammris Iron"
                      search="Search the game's classes, e.g. iron"
                      empty="The game has no such class."
                      onPick={(name) => update({ classes: classes.includes(name) ? classes.filter((c) => c !== name) : [...classes, name] })}
                    />
                  ) : (
                    <p className="text-xs text-muted-foreground">{lists.ready ? `No class can be added now: ${lists.classesProblem ?? "the game's resource classes could not be read"}.` : "Reading the game's resource classes."}</p>
                  )
                }
              </Field>
              {classes.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {classes.map((name) => (
                    <Badge key={name} variant="secondary" className="gap-1">
                      {labelOf(name) ?? name}
                      <button type="button" aria-label={`Remove ${labelOf(name) ?? name}`} className="rounded-sm opacity-70 hover:opacity-100" onClick={() => update({ classes: classes.filter((c) => c !== name) })}>
                        <XIcon className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>
            <Row>
              <Words>On</Words>
              <Field path="data.pattern.planet">{() => <PlanetSelect label="Planet of the new type" none="any planet" className="w-40" value={pattern.planet} onChange={(planet) => update({ planet })} />}</Field>
              <Tick label="Rare only" checked={pattern.rare === true} onChange={(rare) => update({ rare })}>
                rare only
              </Tick>
              <Words>with at least</Words>
              <Num path="data.pattern.minDays" label="Days left, at least" className="w-20" min={1} max={ARC_LIMITS.patternDays} placeholder={String(ARC_LIMITS.patternDaysDefault)} value={pattern.minDays} onChange={(minDays) => update({ minDays })} />
              <Words>
                days left (1 to {ARC_LIMITS.patternDays}; empty: {ARC_LIMITS.patternDaysDefault}).
              </Words>
            </Row>
            <div className="flex flex-col gap-1.5">
              <Label>Slots</Label>
              <SlotButtons />
            </div>
            <div className="flex flex-col gap-1 rounded-md bg-muted/50 p-2">
              <span className="text-xs text-muted-foreground">
                {sample.from === "fits"
                  ? `Preview with ${sample.values.type}, a live type that fits today:`
                  : sample.from === "live"
                    ? `Preview with ${sample.values.type}, a live type (none fits today):`
                    : "Preview with a made-up example (this server has no live resource type to show):"}
              </span>
              <span className="font-medium">{fillSlots(title, shown) || "The {type} rush on {planet}: write the title above"}</span>
              <span>{fillSlots(summary, shown) || "The summary, filled in the same way."}</span>
              <span className="text-xs text-muted-foreground">The richest point ({ARC_SLOTS.slice(3).join(", ")}) is found when the draft is written: the numbers here are examples.</span>
            </div>
            <Rules
              rules={[
                [true, "After you approve it: each time a new type fits, a draft arc appears on the Server lore page for you to approve."],
                [false, "Nothing runs by itself, and it has no schedule: give each draft one when you approve it."],
              ]}
            />
          </>
        ) : null}
      </div>
    </FormContext.Provider>
  );
}

// ---------------------------------------------------------------- a phase's rewards

const REWARD_WORDS: Record<ArcReward["kind"], string> = { credits: "Credits", xp: "Experience", static_item: "Item", buff: "Buff", loot: "Loot rolls" };
/** What a reward of each kind names, and the list of the game's it is picked from. */
const REWARD_NAMES: Record<Exclude<ArcReward["kind"], "credits">, { label: string; catalog: CatalogKind }> = {
  xp: { label: "experience type", catalog: "xp" },
  static_item: { label: "item", catalog: "item" },
  buff: { label: "buff", catalog: "buff" },
  loot: { label: "loot table", catalog: "loot" },
};

/**
 * What one roll of each loot table these rewards name is worth at most (#392), from the catalog's row of each: the bound the
 * service counts a loot reward at. A table not read (yet, or the game not answering) is left out.
 */
function useLootWorth(rewards: readonly ArcReward[]): Record<string, number> {
  const names = [...new Set(rewards.flatMap((r) => (r.kind === "loot" && r.name ? [r.name] : [])))].sort();
  const key = names.join(",");
  const [worth, setWorth] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    const missing = key ? key.split(",").filter((name) => worth[name] === undefined) : [];
    for (const name of missing) {
      api.catalogOne("loot", name).then(
        (one) => {
          const row = one.rows.find((r) => r.id === name);
          if (live && row?.worth !== undefined) setWorth((was) => ({ ...was, [name]: row.worth as number }));
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return worth;
}
const TOKENS: Readonly<Record<string, number>> = Object.fromEntries(EVENT_TOKEN_OPTIONS.filter((t) => t.kind === "static_item").map((t) => [t.name, t.worth]));

/** What the credits and experience written pay a character of each level: the whole picture, not two lines. */
function PayoutByLevel({ rewards, table, held }: { rewards: readonly ArcReward[]; table: readonly LevelRow[]; held: boolean }) {
  const picture = payoutLevels(rewards, table, held);
  if (!picture) return null;
  const caps = new Map(table.map((row) => [row.level, row]));
  const { asked } = picture;
  const paid = (got: number, want: number) => (want ? <span className={got < want ? "text-amber-700 dark:text-amber-400" : undefined}>{num(got)}</span> : <span className="text-muted-foreground">-</span>);
  return (
    <div className="flex flex-col gap-1.5">
      {held ? (
        <span className="text-xs text-muted-foreground">
          {picture.fullFrom === undefined ? "No level is paid all of it: the reward table allows less even at the highest level." : picture.fullFrom <= (picture.rows[0]?.level ?? 1) ? "Every level is paid all of it." : `Paid in full from level ${picture.fullFrom}. Below that, the amounts in amber are what the reward table allows.`}
        </span>
      ) : null}
      <Table className="w-auto text-xs">
        <TableHeader>
          <TableRow>
            <TableHead className="h-7">Level</TableHead>
            <TableHead className="h-7 text-right">Credits paid</TableHead>
            <TableHead className="h-7 text-right">Experience paid</TableHead>
            {held ? <TableHead className="h-7 text-right">Table: credits</TableHead> : null}
            {held ? <TableHead className="h-7 text-right">Table: experience</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {picture.rows.map((row) => (
            <TableRow key={row.level} className={row.full ? "bg-muted/50" : undefined}>
              <TableCell className="py-1 tabular-nums">
                {row.to === undefined ? row.level : `${row.level} to ${row.to}`}
                {row.full ? <span className="ml-2 text-muted-foreground">paid in full from here</span> : null}
              </TableCell>
              <TableCell className="py-1 text-right tabular-nums">{paid(row.credits, asked.credits)}</TableCell>
              <TableCell className="py-1 text-right tabular-nums">{paid(row.xp, asked.xp)}</TableCell>
              {held ? <TableCell className="py-1 text-right text-muted-foreground tabular-nums">{num(caps.get(row.level)?.credits ?? 0)}</TableCell> : null}
              {held ? <TableCell className="py-1 text-right text-muted-foreground tabular-nums">{num(caps.get(row.level)?.xp ?? 0)}</TableCell> : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RewardsEditor({ at, phase, rewards, table, held, onChange }: { at: string; phase: number; rewards: ArcReward[]; table: readonly LevelRow[]; held: boolean; onChange: (rewards: ArcReward[]) => void }) {
  const set = (r: number, patch: Partial<ArcReward>) => onChange(rewardChanged(rewards, r, patch));
  const worth = useLootWorth(rewards);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <span className="flex items-baseline gap-2">
        <Label>Rewards</Label>
        <WriterMark part={`${at}.rewards`} />
      </span>
      <p className="text-xs text-muted-foreground">
        Paid to everyone who took part, when the phase ends.
        {held ? (
          <>
            {" "}
            Credits and experience are capped for each character by their level, by the{" "}
            <Link className="underline underline-offset-4" to="/words">
              reward table
            </Link>
            , which is shown below for the amounts you enter.
          </>
        ) : null}
      </p>
      {rewards.map((r, n) => {
        const path = `${at}.rewards.${n}`;
        const label = (what: string) => `Phase ${phase + 1} reward ${n + 1} ${what}`;
        return (
          <Row key={n}>
            <Select value={r.kind} onValueChange={(v) => set(n, { kind: v as ArcReward["kind"] })}>
              <SelectTrigger className="w-36" aria-label={label("kind")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ARC_REWARD_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {REWARD_WORDS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {r.kind === "credits" ? null : (
              <Field path={`${path}.name`}>{(invalid) => <CatalogSelect kind={REWARD_NAMES[r.kind as "xp"].catalog} label={label(REWARD_NAMES[r.kind as "xp"].label)} invalid={invalid} className="w-56" value={r.name} onChange={(name) => set(n, { name })} />}</Field>
            )}
            {r.kind === "buff" ? null : r.kind === "loot" ? (
              // the rolls and their level read as one phrase, and wrap as one
              <span className="flex items-start gap-2">
                <Num path={`${path}.count`} label={label("rolls")} className="w-20" min={1} max={ARC_LIMITS.lootRolls} placeholder="1" value={r.count} onChange={(count) => set(n, { count })} />
                <Words>{r.count === 1 ? "roll at level" : "rolls at level"}</Words>
                <Num path={`${path}.level`} label={label("level")} className="w-28" min={1} max={ARC_LIMITS.lootLevel} placeholder="their level" value={r.level} onChange={(level) => set(n, { level })} />
              </span>
            ) : (
              <Num path={`${path}.count`} label={label("amount")} className="w-32" min={1} max={ARC_LIMITS.rewardCount} placeholder={r.kind === "static_item" ? "1" : r.kind === "xp" ? "2000" : "500"} value={r.count} onChange={(count) => set(n, { count })} />
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(rewards.filter((_, x) => x !== n))}>
              Remove
            </Button>
            {r.kind === "loot" ? (
              <p className="basis-full text-xs text-muted-foreground">
                {lootRowWords(r.name ? worth[r.name] : undefined, r.count)}
              </p>
            ) : null}
          </Row>
        );
      })}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={rewards.length >= ARC_LIMITS.rewards} onClick={() => onChange([...rewards, { kind: "credits" }])}>
          Add a reward
        </Button>
      </div>
      <PayoutByLevel rewards={rewards} table={table} held={held} />
    </div>
  );
}

/** Whether to write rewards at all, and what the arc's budget does: said once, for all the phases. */
function RewardRules({ phases, budget, caps }: { phases: readonly ArcPhase[]; budget: number | undefined; caps: Caps }) {
  const loot = useLootWorth(phases.flatMap((p) => p.rewards ?? []));
  // unknown until every loot table's worth is read (#392): one phase that cannot be priced makes the total unknown
  const each = phases.map((p) => creditsWorth(p.rewards ?? [], TOKENS, loot));
  const line = budgetLine(
    each.some((v) => v === undefined) ? undefined : each.reduce<number>((sum, v) => sum + (v ?? 0), 0),
    budget,
    caps.held,
  );
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <Label>Should a phase pay anything?</Label>
      {caps.held ? null : (
        <p className="text-xs text-amber-700 dark:text-amber-400" role="note">
          {capsOffLine(caps)}{" "}
          <Link className="underline underline-offset-4" to="/rules">
            Rules
          </Link>
        </p>
      )}
      <Rules rules={rewardRules(caps.held, budget)} />
      {line ? (
        <p className={cn("text-xs", line.over ? "text-destructive" : "text-muted-foreground")} role={line.over ? "alert" : undefined}>
          {line.text}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- what a phase puts into the world

const WORLD_WORDS: Record<WorldSpec["kind"], string> = { npc: "Characters", object: "An object", lair: "A lair", weather: "Weather", gcw: "War score" };
const NONE = "__none";

/** A push on the war score: the side, the points, and the region picked from the game's own for a planet, or found at a place. */
function WarScoreFields({ at, label, w, set }: { at: string; label: (what: string) => string; w: WorldSpec; set: (patch: Partial<WorldSpec>) => void }) {
  const { regions, regionsProblem, ready } = useArcLists();
  const byPlace = !w.region && (w.planet !== undefined || w.x !== undefined || w.z !== undefined || !regions.length);
  const [picked, setPicked] = useState<string>();
  const planet = regionPlanet(regions, w.region) ?? picked;
  const here = regionsOf(regions, planet);
  const known = !w.region || regions.some((r) => r.name === w.region);
  return (
    <>
      <Field path={`${at}.side`}>
        {() => (
          <Select value={w.side ?? "imperial"} onValueChange={(v) => set({ side: v as "imperial" | "rebel" })}>
            <SelectTrigger className="w-32" aria-label={label("side")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="imperial">Empire</SelectItem>
              <SelectItem value="rebel">Rebellion</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
      <Words>gains</Words>
      <Num path={`${at}.points`} label={label("points")} className="w-28" min={1} max={ARC_LIMITS.warPoints} step={100} placeholder="5000" value={w.points} onChange={(points) => set({ points })} />
      <Words>points (1 to {num(ARC_LIMITS.warPoints)}) in</Words>
      <Select value={byPlace ? "place" : "region"} onValueChange={(v) => set(v === "place" ? { region: undefined, planet: planet ?? w.planet } : { planet: undefined, x: undefined, z: undefined })}>
        <SelectTrigger className="w-52" aria-label={label("where")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="region" disabled={!regions.length}>
            a region of a planet
          </SelectItem>
          <SelectItem value="place">the region around a place</SelectItem>
        </SelectContent>
      </Select>
      {byPlace ? (
        <>
          <Field path={`${at}.planet`}>{() => <PlanetSelect label={label("planet")} className="w-36" value={w.planet} onChange={(p) => set({ planet: p })} />}</Field>
          <Num path={`${at}.x`} label={label("x")} min={-ARC_LIMITS.coordinate} max={ARC_LIMITS.coordinate} placeholder="-1300" value={w.x} onChange={(x) => set({ x })} />
          <Num path={`${at}.z`} label={label("z")} min={-ARC_LIMITS.coordinate} max={ARC_LIMITS.coordinate} placeholder="-3600" value={w.z} onChange={(z) => set({ z })} />
          <div className="basis-full">
            <PlacePicker label="Pick the place from the game's map" planet={w.planet} onPick={(place) => set({ planet: place.planet, x: place.x, z: place.z })} />
          </div>
          {ready && !regions.length ? <p className="basis-full text-xs text-muted-foreground">A region cannot be picked by name now: {regionsProblem ?? "the game's war score table could not be read"}.</p> : null}
        </>
      ) : (
        <>
          <PlanetSelect
            label={label("region planet")}
            className="w-36"
            value={planet}
            onChange={(p) => {
              setPicked(p);
              if (p !== planet) set({ region: undefined });
            }}
          />
          <Field path={`${at}.region`}>
            {(invalid) => (
              <Select value={w.region ?? NONE} disabled={!planet && known} onValueChange={(v) => set({ region: v === NONE ? undefined : v })}>
                <SelectTrigger className="w-72" aria-label={label("region")} aria-invalid={invalid}>
                  {/* the list's second line (the id the arc saves) is not repeated in the closed select */}
                  <SelectValue>{regionLabel(regions, w.region)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{planet ? "region" : "choose the planet first"}</SelectItem>
                  {w.region && !known ? <SelectItem value={w.region}>{w.region} (not a war region of this game)</SelectItem> : null}
                  {here.map((r) => (
                    <SelectItem key={r.name} value={r.name}>
                      {r.label ? (
                        <span className="flex flex-col items-start">
                          <span>{r.label}</span>
                          <span className="font-mono text-xs text-muted-foreground">{r.name}</span>
                        </span>
                      ) : (
                        r.name
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        </>
      )}
    </>
  );
}

function WorldRow({ at, label, w, pattern, stories, set, replace, remove }: { at: string; label: (what: string) => string; w: WorldSpec; pattern: boolean; stories: readonly string[]; set: (patch: Partial<WorldSpec>) => void; replace: (next: WorldSpec) => void; remove: () => void }) {
  const { cast, stories: lore } = useArcLists();
  /** The name shown over what is placed: words, not one of the game's names. */
  const shown = (placeholder: string) => (
    <Field path={`${at}.name`}>{(invalid) => <Input aria-label={label("name")} aria-invalid={invalid} className="w-44" placeholder={placeholder} value={w.name ?? ""} onChange={(e) => set({ name: e.target.value })} />}</Field>
  );
  /** One of the game's names, picked from its own list. */
  const picked = (key: "mobile" | "template" | "lair", kind: CatalogKind, className: string) => (
    <Field path={`${at}.${key}`}>{(invalid) => <CatalogSelect kind={kind} label={label(key)} invalid={invalid} className={className} value={w[key]} onChange={(v) => set({ [key]: v })} />}</Field>
  );
  const range = (key: "x" | "z" | "count" | "radius" | "yaw" | "level", placeholder: string, min: number, max: number) => <Num path={`${at}.${key}`} label={label(key)} min={min} max={max} placeholder={placeholder} value={w[key]} onChange={(v) => set({ [key]: v })} />;
  const tick = (key: "attackable" | "wander" | "listens" | "answers", words: string) => (
    <Field path={`${at}.${key}`}>
      {() => (
        <Tick label={label(key)} checked={w[key] === true} onChange={(on) => set({ [key]: on })}>
          {words}
        </Tick>
      )}
    </Field>
  );
  const richest = pattern && atRichest(w);
  const placed = w.kind === "npc" || w.kind === "object" || w.kind === "lair";
  const byCast = w.kind === "npc" && w.cast !== undefined;
  return (
    <div className="flex flex-col gap-2 rounded-md border p-2">
      <Row>
        <Select value={w.kind} onValueChange={(v) => set({ kind: v as WorldSpec["kind"] })}>
          <SelectTrigger className="w-36" aria-label={label("kind")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ARC_WORLD_KINDS.map((k) => (
              <SelectItem key={k} value={k}>
                {WORLD_WORDS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {w.kind === "gcw" ? (
          <WarScoreFields at={at} label={label} w={w} set={set} />
        ) : w.kind === "weather" ? (
          <>
            <Field path={`${at}.planet`}>{() => <PlanetSelect label={label("planet")} className="w-36" value={w.planet} onChange={(planet) => set({ planet })} />}</Field>
            <Field path={`${at}.weather`}>
              {() => (
                <Select value={w.weather ?? "heavy"} onValueChange={(v) => set({ weather: v as WorldSpec["weather"] })}>
                  <SelectTrigger className="w-32" aria-label={label("weather")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ARC_WEATHERS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {k}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </>
        ) : w.kind === "lair" ? (
          <>
            {picked("lair", "lair", "w-72")}
            <Words>at level</Words>
            {range("level", "12", 1, ARC_LIMITS.level)}
          </>
        ) : w.kind === "object" ? (
          <>
            {picked("template", "prop", "w-96")}
            {shown("A miner's tent")}
            <Words>facing</Words>
            {range("yaw", "90", ARC_LIMITS.yawMin, ARC_LIMITS.yawMax)}
          </>
        ) : (
          <>
            <Select value={byCast ? "cast" : "mobile"} onValueChange={(v) => replace(v === "cast" ? { ...w, mobile: undefined, cast: "" } : { ...w, cast: undefined })}>
              <SelectTrigger className="w-44" aria-label={label("who")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mobile">a creature of the game</SelectItem>
                <SelectItem value="cast" disabled={!cast.length}>
                  a cast member
                </SelectItem>
              </SelectContent>
            </Select>
            {byCast ? (
              <Field path={w.cast ? `${at}.cast` : `${at}.mobile`}>
                {(invalid) => (
                  <Select value={w.cast || NONE} onValueChange={(v) => replace({ ...w, mobile: undefined, cast: v === NONE ? "" : v })}>
                    <SelectTrigger className="w-56" aria-label={label("cast")} aria-invalid={invalid}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>cast member</SelectItem>
                      {w.cast && !cast.some((c) => c.id === w.cast) ? <SelectItem value={w.cast}>{w.cast} (not in the lore)</SelectItem> : null}
                      {cast.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            ) : (
              picked("mobile", "creature", "w-64")
            )}
            {shown("A sand raider")}
          </>
        )}
        <WriterMark part={at} />
        <Button type="button" variant="ghost" size="sm" className="ml-auto" onClick={remove}>
          Remove
        </Button>
      </Row>
      {w.kind === "npc" ? (
        <Row>
          {range("count", "6", 1, ARC_LIMITS.worldCount)}
          <Words>of them (1 to {ARC_LIMITS.worldCount}), within</Words>
          {range("radius", "25", 0, ARC_LIMITS.worldRadius)}
          <Words>m (0 to {ARC_LIMITS.worldRadius}), level</Words>
          {range("level", "20", 1, ARC_LIMITS.level)}
          {tick("wander", "walk around")}
          {tick("attackable", "can be fought")}
          {tick("listens", "an agent speaks through it")}
          {tick("answers", "answers players by itself")}
          {stories.length ? (
            <Tick label={label("offers a story")} checked={w.offers !== undefined} onChange={(on) => replace(on ? { ...w, offers: { story: stories[0] ?? "", word: "" } } : { ...w, offers: undefined })}>
              offers one of the phase&apos;s stories
            </Tick>
          ) : null}
          {w.offers ? (
            <div className="flex basis-full flex-wrap items-center gap-2">
              <Words>to whoever says</Words>
              <Field path={`${at}.offers.word`}>{(invalid) => <Input aria-label={label("offer word")} aria-invalid={invalid} className="w-36" placeholder="Bounty" value={w.offers?.word ?? ""} onChange={(e) => set({ offers: { story: w.offers?.story ?? "", word: e.target.value } })} />}</Field>
              <Words>near it: the story</Words>
              <Field path={`${at}.offers.story`}>
                {(invalid) => (
                  <Select value={w.offers?.story || NONE} onValueChange={(v) => set({ offers: { word: w.offers?.word ?? "", story: v === NONE ? "" : v } })}>
                    <SelectTrigger className="w-64" aria-label={label("offer story")} aria-invalid={invalid}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>a story of the phase</SelectItem>
                      {stories.map((id) => (
                        <SelectItem key={id} value={id}>
                          {lore.find((s) => s.id === id)?.title ?? id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
          ) : null}
          {w.answers ? (
            <Field path={`${at}.about`} className="basis-full">
              {(invalid) => <Textarea aria-label={label("about")} aria-invalid={invalid} rows={3} maxLength={ARC_LIMITS.worldAbout} placeholder={"A moisture farmer from Anchorhead.\nThe well went dry nine days ago.\nThe raiders took two vaporators."} value={w.about ?? ""} onChange={(e) => set({ about: e.target.value })} />}
            </Field>
          ) : null}
        </Row>
      ) : null}
      {placed ? (
        <>
          {pattern ? (
            <Tick label={label("at the richest point")} checked={richest} onChange={(on) => replace(setRichest(w, on))}>
              at the new type&apos;s richest point
            </Tick>
          ) : null}
          {richest ? null : (
            <>
              <Row>
                <Words>On</Words>
                <Field path={`${at}.planet`}>{() => <PlanetSelect label={label("planet")} className="w-36" value={w.planet} onChange={(planet) => set({ planet })} />}</Field>
                <Words>at x</Words>
                {range("x", "-1300", -ARC_LIMITS.coordinate, ARC_LIMITS.coordinate)}
                <Words>z</Words>
                {range("z", "-3600", -ARC_LIMITS.coordinate, ARC_LIMITS.coordinate)}
              </Row>
              <PlacePicker label="Pick the place from the game's map" planet={w.planet} onPick={(place) => set({ planet: place.planet, x: place.x, z: place.z })} />
              <PlaceCheck planet={w.planet} x={w.x} z={w.z} onUse={(x, z) => set({ x, z })} />
            </>
          )}
        </>
      ) : null}
    </div>
  );
}

function WorldEditor({ at, phase, world, pattern, stories, onChange }: { at: string; phase: number; world: WorldSpec[]; pattern: boolean; stories: readonly string[]; onChange: (world: WorldSpec[]) => void }) {
  const put = (n: number, next: WorldSpec) => onChange(worldChanged(world, n, next));
  return (
    <div className="flex flex-col gap-2 text-sm">
      <Label>World changes</Label>
      <p className="text-xs text-muted-foreground">Placed when the phase begins, taken out when it ends.</p>
      {world.map((w, n) => (
        <WorldRow
          key={n}
          at={`${at}.world.${n}`}
          label={(what) => `Phase ${phase + 1} world ${n + 1} ${what}`}
          w={w}
          pattern={pattern}
          stories={stories}
          set={(patch) => put(n, worldPatched(w, patch))}
          replace={(next) => put(n, next)}
          remove={() => onChange(world.filter((_, x) => x !== n))}
        />
      ))}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={world.length >= ARC_LIMITS.worldChanges} onClick={() => onChange([...world, { kind: "npc" }])}>
          Add a world change
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the phases

/**
 * A phase's fact of the game: it ends when a resource type is gone or has few days left, or when a side holds a war
 * region (#499). The type and the region are picked, never typed.
 */
function UntilFields({ at, phase, p, pattern, onChange }: { at: string; phase: number; p: ArcPhase; pattern: boolean; onChange: (until: ArcPhase["until"]) => void }) {
  const [kind, setKind] = useState<"resource" | "war">(p.until?.kind ?? "resource");
  const shown = p.until?.kind ?? kind;
  const pick = (
    <Select
      value={shown}
      onValueChange={(v) => {
        setKind(v as "resource" | "war");
        if (p.until && p.until.kind !== v) onChange(undefined);
      }}
    >
      <SelectTrigger className="w-56" aria-label={`Phase ${phase + 1} fact of the game`}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="resource">the resource type</SelectItem>
        <SelectItem value="war">who holds a war region</SelectItem>
      </SelectContent>
    </Select>
  );
  if (shown === "war") return <WarUntilRow at={at} phase={phase} p={p} pick={pick} onChange={onChange} />;
  return <ResourceUntilRow at={at} phase={phase} p={p} pattern={pattern} pick={pick} onChange={onChange} />;
}

/** A phase's war rule (#499): it ends when a side holds a war region, read by the service from the game's score every few minutes. */
function WarUntilRow({ at, phase, p, pick, onChange }: { at: string; phase: number; p: ArcPhase; pick: React.ReactNode; onChange: (until: ArcPhase["until"]) => void }) {
  const { regions } = useArcLists();
  const value: Partial<NonNullable<ReturnType<typeof warUntilFrom>>> = p.until?.kind === "war" ? p.until : {};
  // the side and the least share say what is wrong with them under the row too (a share outside 51 to 100 is kept as typed and refused)
  const side = useWhy(`${at}.until.side`);
  const share = useWhy(`${at}.until.share`);
  return (
    <Row>
      <Words>Or when</Words>
      {pick}
      <Words>says:</Words>
      <Field path={`${at}.until.region`}>
        {(invalid) => (
          <WarUntilFields
            label={(what) => `Phase ${phase + 1} war ${what}`}
            regions={regions}
            value={value}
            invalid={(what) => (what === "region" ? invalid : what === "side" ? side !== undefined : share !== undefined)}
            onChange={(patch) => onChange(warUntilFrom("region" in patch ? patch.region : value.region, patch.side ?? value.side, "share" in patch ? patch.share : value.share))}
          />
        )}
      </Field>
      {[side, share].map((why) =>
        why ? (
          <p key={why} role="alert" className="basis-full text-xs text-destructive">
            {why}
          </p>
        ) : null,
      )}
      <Words>(not known, never true: the phase waits)</Words>
    </Row>
  );
}

/** A phase's resource rule: it ends when a resource type is gone, or has few days left. The type is picked, never typed. */
function ResourceUntilRow({ at, phase, p, pattern, pick, onChange }: { at: string; phase: number; p: ArcPhase; pattern: boolean; pick: React.ReactNode; onChange: (until: ArcPhase["until"]) => void }) {
  const { live, ready } = useArcLists();
  const until = p.until?.kind === "resource" ? p.until : undefined;
  const how = until?.days !== undefined ? "days" : "gone";
  const type = until?.type ?? "";
  const set = (patch: { type?: string; how?: "gone" | "days"; days?: number; planet?: string }) => onChange(untilFrom(patch.type ?? type, patch.how ?? how, "days" in patch ? patch.days : until?.days, "planet" in patch ? (patch.planet ?? "") : (until?.planet ?? "")));
  const choices: Choice[] = [
    ...(pattern ? [{ value: "{type}", label: "the new type", note: "the type this arc is drafted for" }] : []),
    ...(type && type !== "{type}" && !live.some((t) => t.name === type) ? [{ value: type, label: type, note: "not a live type now" }] : []),
    ...live.map((t) => ({ value: t.name, label: t.name, note: `${t.label}, on ${t.planets.map(planetName).join(", ")}` })),
  ];
  return (
    <Row>
      <Words>Or when</Words>
      {pick}
      <Field path={`${at}.until.type`}>
        {(invalid) =>
          choices.length ? (
            <Combobox label={`Phase ${phase + 1} resource type`} invalid={invalid} className="w-56" choices={choices} value={type ? [type] : []} placeholder="choose, e.g. Oxaxis" search="Search the live types, e.g. Oxaxis" empty="No live type has that name." onPick={(v) => set({ type: v === type ? "" : v })} />
          ) : (
            <span className="pt-1.5 text-xs text-muted-foreground">{ready ? "(this server has no live resource types to choose from)" : "…"}</span>
          )
        }
      </Field>
      {until ? (
        <>
          <Select value={how} onValueChange={(v) => set({ how: v as "gone" | "days" })}>
            <SelectTrigger className="w-48" aria-label={`Phase ${phase + 1} resource rule`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="gone">is gone</SelectItem>
              <SelectItem value="days">has days left, at most</SelectItem>
            </SelectContent>
          </Select>
          {how === "days" ? <Num path={`${at}.until.days`} label={`Phase ${phase + 1} resource days left`} className="w-20" min={1} max={ARC_LIMITS.untilDays} placeholder="2" value={until.days} onChange={(days) => set({ days })} /> : null}
          <Words>{how === "days" ? `(1 to ${ARC_LIMITS.untilDays}) on` : "on"}</Words>
          {pattern && until.planet === "{planet}" ? null : (
            <Field path={`${at}.until.planet`}>{() => <PlanetSelect label={`Phase ${phase + 1} resource planet`} none="every planet" className="w-36" value={until?.planet} onChange={(planet) => set({ planet })} />}</Field>
          )}
          {pattern ? (
            <Tick label={`Phase ${phase + 1} resource on the new type's planet`} checked={until.planet === "{planet}"} onChange={(on) => onChange({ ...until, planet: on ? "{planet}" : undefined })}>
              the new type&apos;s planet
            </Tick>
          ) : null}
        </>
      ) : null}
    </Row>
  );
}

/**
 * The playable stories of a phase (#497): approved stories of the lore. A character who finishes one while the phase
 * runs is in its ledger; with "counted by its stories", each character's first finished story counts one.
 */
function StoriesEditor({ at, phase, p, onChange }: { at: string; phase: number; p: ArcPhase; onChange: (patch: Partial<ArcPhase>) => void }) {
  const lists = useArcLists();
  const stories = p.stories ?? [];
  const titleOf = (id: string) => lists.stories.find((s) => s.id === id)?.title;
  const set = (next: string[]) => onChange({ stories: next, ...(next.length ? {} : { countBy: undefined }) });
  return (
    <div className="flex flex-col gap-2 text-sm">
      <Label>Its stories</Label>
      <p className="text-xs text-muted-foreground">
        Optional: up to {ARC_LIMITS.phaseStories} approved playable stories. While the phase runs, agents are told them and start them for players; whoever finishes one is in the phase&apos;s ledger and paid when it ends.
      </p>
      <Field path={`${at}.stories`}>
        {(invalid) =>
          lists.stories.length ? (
            <Combobox
              label={`Phase ${phase + 1} stories`}
              many
              invalid={invalid}
              choices={lists.stories.map((s) => ({ value: s.id, label: s.title, note: s.planets.length ? s.planets.map(planetName).join(", ") : undefined }))}
              value={stories}
              placeholder="Add a story"
              search="Search the approved stories"
              empty="No approved story has that name."
              onPick={(id) => set(stories.includes(id) ? stories.filter((s) => s !== id) : [...stories, id])}
            />
          ) : (
            <p className="text-xs text-muted-foreground">{lists.ready ? "The lore has no approved playable story yet." : "Reading the lore's stories."}</p>
          )
        }
      </Field>
      {stories.length ? (
        <div className="flex flex-wrap gap-1.5">
          {stories.map((id) => (
            <Badge key={id} variant={titleOf(id) || !lists.ready ? "secondary" : "destructive"} className="gap-1">
              {titleOf(id) ?? (lists.ready ? `${id} (not an approved story)` : id)}
              <button type="button" aria-label={`Remove ${titleOf(id) ?? id}`} className="rounded-sm opacity-70 hover:opacity-100" onClick={() => set(stories.filter((s) => s !== id))}>
                <XIcon className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
      <Field path={`${at}.countBy`}>
        {() => (
          <Tick label={`Phase ${phase + 1} counted by its stories`} checked={p.countBy === "story"} disabled={!stories.length || p.count === undefined} onChange={(on) => onChange({ countBy: on ? "story" : undefined })}>
            Its count is moved by its stories: each player&apos;s first finished story of the phase counts one{p.count === undefined ? " (give it a count first)" : ""}
          </Tick>
        )}
      </Field>
    </div>
  );
}

/** The phases of an arc, in order. Each says what is true while it runs, what ends it, what it pays and what it puts into the world. */
export function PhasesEditor({ data, onChange }: { data: string; onChange: (data: string) => void }) {
  const { rest, phases } = phasesOf(data);
  const pattern = isRecord(rest.pattern);
  const form = useForm(data);
  // the reward table by level: each character of a phase is paid inside it (#268)
  const table = useLoad(() => api.get<{ levels: LevelRow[] }>("reward-table"), []);
  const given = useLoad(() => api.get<{ budgets?: { arc?: number } }>("given?days=1").catch(() => undefined), []);
  // are the reward caps and budgets held here? The service cuts nothing while its ruleset turns them off (#426)
  const rules = useLoad(() => api.ruleset().catch(() => undefined), []);
  const caps = capsOf(rules.data);
  const write = (next: ArcPhase[]) => onChange(dataOf(withPhases(rest, next)));
  const change = (i: number, patch: Partial<ArcPhase>) => write(phaseChanged(phases, i, patch));
  // the phases fold to one line each (#590); a phase the Writer set opens
  const writerMarks = useContext(WriterMarksContext);
  const marked = phases.map((_, i) => Object.keys(writerMarks).some((k) => k === `data.phases.${i}` || k.startsWith(`data.phases.${i}.`)));
  const parts = useParts(phases.length, "phase", { marked });
  return (
    <FormContext.Provider value={form}>
      <div className="flex flex-col gap-3">
        <div>
          <Label>Phases</Label>
          <p className="text-xs text-muted-foreground">One runs at a time, in this order. A phase with no ending rule ends when you or an agent advance it.</p>
        </div>
        <PartsBar parts={parts} label="Phases" />
        {phases.map((p, i) => {
          const at = `data.phases.${i}`;
          return (
            <Part
              key={parts.key(i)}
              parts={parts}
              i={i}
              name="Phase"
              line={phaseLine(p)}
              // what its fields show: a field still empty is marked once it was left, as the field itself says it (#590)
              marks={marksOf(inside(form.problems, at).filter((x) => !x.missing || form.touched.has(x.path)))}
              extra={<WriterMark part={at} />}
              actions={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove phase ${i + 1}`}
                  disabled={phases.length < 2}
                  onClick={() => {
                    parts.removed(i);
                    write(phaseRemoved(phases, i));
                  }}
                >
                  Remove
                </Button>
              }
            >
              <div className="flex flex-col gap-3">
              <Field path={`${at}.title`}>
                {(invalid) => <Input aria-label={`Phase ${i + 1} title`} aria-invalid={invalid} placeholder="The raids" maxLength={ARC_LIMITS.phaseTitle} value={p.title} onChange={(e) => change(i, { title: e.target.value })} />}
              </Field>
              <Field path={`${at}.text`}>
                {(invalid) => (
                  <Textarea
                    aria-label={`Phase ${i + 1} text`}
                    aria-invalid={invalid}
                    rows={3}
                    maxLength={ARC_LIMITS.phaseText}
                    placeholder="Tusken raiders gather north of Anchorhead and strike the moisture farms at night. Stage patrols on the road, and have the farmers ask travellers for help."
                    value={p.text}
                    onChange={(e) => change(i, { text: e.target.value })}
                  />
                )}
              </Field>
              <div className="flex flex-col gap-2">
                <Label>It ends</Label>
                <Row>
                  <Words>After</Words>
                  <Num path={`${at}.days`} label={`Phase ${i + 1} days`} className="w-20" min={0.1} max={ARC_LIMITS.phaseDays} step="any" placeholder="5" value={p.days} onChange={(days) => change(i, { days })} />
                  <Words>days (up to {ARC_LIMITS.phaseDays}).</Words>
                </Row>
                <Row>
                  <Words>Or when</Words>
                  <Num path={`${at}.count`} label={`Phase ${i + 1} count`} min={1} max={ARC_LIMITS.count} placeholder="30" value={p.count} onChange={(count) => change(i, { count, counts: p.counts ?? "" })} />
                  <Field path={`${at}.counts`}>
                    {(invalid) => <Input aria-label={`Phase ${i + 1} counts`} aria-invalid={invalid} className="w-64" placeholder="raiders defeated by anyone" maxLength={ARC_LIMITS.counts} disabled={p.count === undefined} value={p.counts ?? ""} onChange={(e) => change(i, { counts: e.target.value })} />}
                  </Field>
                  <Words>have been counted, but not before</Words>
                  <Num path={`${at}.atLeastDays`} label={`Phase ${i + 1} at least days`} className="w-20" min={0.1} max={ARC_LIMITS.phaseDays} step="any" placeholder="2" disabled={p.count === undefined} value={p.atLeastDays} onChange={(atLeastDays) => change(i, { atLeastDays })} />
                  <Words>days.</Words>
                </Row>
                <UntilFields at={at} phase={i} p={p} pattern={pattern} onChange={(until) => change(i, { until })} />
              </div>
              <StoriesEditor at={at} phase={i} p={p} onChange={(patch) => change(i, patch)} />
              <RewardsEditor at={at} phase={i} rewards={p.rewards ?? []} table={table.data?.levels ?? []} held={caps.held} onChange={(rewards) => change(i, { rewards })} />
              <WorldEditor at={at} phase={i} world={p.world ?? []} pattern={pattern} stories={p.stories ?? []} onChange={(world) => change(i, { world })} />
              </div>
            </Part>
          );
        })}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={phases.length >= ARC_LIMITS.phases}
            onClick={() => {
              parts.added();
              write(phaseAdded(phases, { ...EMPTY_PHASE }));
            }}
          >
            Add a phase
          </Button>
        </div>
        <RewardRules phases={phases} budget={given.data?.budgets?.arc} caps={caps} />
        <OutcomesEditor rest={rest} phases={phases} onChange={(nextRest, nextPhases) => onChange(dataOf(withPhases(nextRest, nextPhases)))} />
      </div>
    </FormContext.Provider>
  );
}

// ---------------------------------------------------------------- how it can end

/** The ways an arc can end, and which one its last phase gives on its count, on time and on its fact of the game. */
function OutcomesEditor({ rest, phases, onChange }: { rest: Record<string, unknown>; phases: ArcPhase[]; onChange: (rest: Record<string, unknown>, phases: ArcPhase[]) => void }) {
  const outcomes: ArcOutcome[] = outcomesOf(rest);
  const last = phases.length - 1;
  const lastPhase = phases[last];
  const listWhy = useWhy("data.outcomes");
  // what the last phase gives must stay one of them
  const write = (next: ArcOutcome[], patch?: Partial<ArcPhase>) => {
    const changed = outcomesChanged(rest, phases, next, patch);
    onChange(changed.rest, changed.phases);
  };
  const label = (i: number, text: string) => write(outcomeLabelled(outcomes, i, text));
  const pick = (key: "onTime" | "onCount" | "onFact", value: string) => write(outcomes, { [key]: value === "none" ? undefined : value });
  const rules = [
    ["onCount", lastPhase?.count !== undefined, "its count is reached", "The outcome on its count"],
    ["onTime", lastPhase?.days !== undefined, "its days run out", "The outcome when its days run out"],
    ["onFact", lastPhase?.until !== undefined, "its fact of the game is true", "The outcome on its fact of the game"],
  ] as const;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3 text-sm">
      <span className="flex items-baseline gap-2">
        <Label>How it can end</Label>
        <WriterMark part="data.outcomes" />
      </span>
      <p className="text-xs text-muted-foreground">
        Optional: {ARC_LIMITS.outcomesMin} to {ARC_LIMITS.outcomesMax} outcomes. An arc that follows this one can start only on the outcome it names.
      </p>
      {outcomes.map((o, i) => (
        <Row key={i}>
          <Field path={`data.outcomes.${i}.label`}>{(invalid) => <Input aria-label={`Outcome ${i + 1}`} aria-invalid={invalid} className="w-64" placeholder={i % 2 ? "Anchorhead fell" : "Anchorhead held"} maxLength={ARC_LIMITS.outcomeLabel} value={o.label} onChange={(e) => label(i, e.target.value)} />}</Field>
          <Button type="button" variant="ghost" size="sm" onClick={() => write(outcomes.filter((_, n) => n !== i))}>
            Remove
          </Button>
        </Row>
      ))}
      {listWhy ? (
        <p role="alert" className="text-xs text-destructive">
          {listWhy}
        </p>
      ) : null}
      <div>
        <Button type="button" variant="outline" size="sm" disabled={outcomes.length >= ARC_LIMITS.outcomesMax} onClick={() => write(outcomeAdded(outcomes))}>
          Add an outcome
        </Button>
      </div>
      {outcomes.length && lastPhase
        ? rules.map(([key, applies, words, aria]) =>
            applies ? (
              <Row key={key}>
                <Words>
                  When phase {last + 1} ends because {words}:
                </Words>
                <Field path={`data.phases.${last}.${key}`}>
                  {() => (
                    <Select value={lastPhase[key] ?? "none"} onValueChange={(v) => pick(key, v)}>
                      <SelectTrigger className="w-56" aria-label={aria}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">no outcome</SelectItem>
                        {outcomes
                          .filter((o) => o.id)
                          .map((o) => (
                            <SelectItem key={o.id} value={o.id}>
                              {o.label || o.id}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
              </Row>
            ) : null,
          )
        : null}
    </div>
  );
}

// ---------------------------------------------------------------- what keeps the save button off

/**
 * What an arc's own fields (phases, rewards, world changes, outcomes, the pattern, when it runs) still need before
 * the service would take it, a line each, for the lore form's one list by its save button. Title, summary and text
 * are the lore form's own fields and are said there (lib/lore-form.ts).
 */
export function useArcNeeded(draft: { kind: string; title: string; summary: string; text: string; data: string; starts?: string; ends?: string }): string[] {
  const lists = useArcLists();
  return useMemo(
    () => (draft.kind === "arc" ? missingList(arcProblems({ ...draft, data: asShown(draft.data), lists: { classes: lists.classes.map((c) => c.name), regions: lists.regions.map((r) => r.name) } }).filter((p) => !OWN_FIELDS.has(p.path))) : []),
    [draft.kind, draft.title, draft.summary, draft.text, draft.data, draft.starts, draft.ends, lists.classes, lists.regions],
  );
}

const OWN_FIELDS: ReadonlySet<string> = new Set(["title", "summary", "text"]);
