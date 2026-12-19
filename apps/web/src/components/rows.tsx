import { XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type Column } from "@/components/data-table";
import type { Serve } from "@/lib/serve";
import { whoWord } from "@/lib/who";
import type { GameEvent, Story, ToolCall } from "@/lib/api";
import { ago, eventText, pretty, when } from "@/lib/format";
import type { Loaded } from "@/lib/live";
import { argLines, argSummary } from "@/lib/readable";
import type { TableFilter } from "@/lib/table";

/** The programs that are this application itself: its pages and the Studio service's runner. Their name says nothing to a person. */
const OWN_CLIENTS = ["web", "swg-gamemaster-studio"];

/** A call's arguments as lines to read (principle 10: no page shows JSON). */
function ArgList({ args }: { args: string }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
      {argLines(args).map((l, i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground" style={{ paddingLeft: `${l.depth}rem` }}>
            {l.label}
          </dt>
          <dd className="break-words">{l.value ?? ""}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Page({ title, hint, actions, children }: { title: ReactNode; hint?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** Shows a loading or error line until there is data. */
export function Loading<T>({ of, children }: { of: Loaded<T>; children: (data: T) => ReactNode }) {
  if (of.data !== undefined) return <>{children(of.data)}</>;
  if (of.error) return <p className="text-sm text-destructive">Could not load: {of.error}</p>;
  return <p className="text-sm text-muted-foreground">Loading…</p>;
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{children}</p>;

export const PlayerLink = ({ player }: { player?: string }) =>
  player ? (
    <Link className="text-primary underline-offset-4 hover:underline" to={`/characters/${encodeURIComponent(player)}`}>
      {player}
    </Link>
  ) : null;

/**
 * Who made a call (#330): the agent by its name when it came with an agent's key, else its role in the pages' words; a
 * person in this application is "a person here". The program's own name shows only for a program outside this application.
 */
export const Who = ({ of }: { of: { role: string; client?: string; agent?: string; agentName?: string } }) => {
  const word = whoWord(of.role);
  const outside = of.client && !OWN_CLIENTS.includes(of.client) ? of.client : undefined;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {of.agent ? (
        <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/activity?who=${of.agent}`} title="Everything it did">
          {of.agentName ?? of.agent}
        </Link>
      ) : null}
      {!of.agent || word.toLowerCase() !== (of.agentName ?? "").toLowerCase() ? <Badge variant="outline">{word}</Badge> : null}
      {outside ? (
        <span className="text-muted-foreground" title="The name the program gave itself">
          {outside}
        </span>
      ) : null}
    </span>
  );
};

export const StateBadge = ({ state }: { state: string }) => (
  <Badge variant={state === "failed" || state === "cancelled" ? "destructive" : state === "open" || state === "ok" || state === "active" || state === "approved" || state === "running" ? "default" : "secondary"}>{state}</Badge>
);

const Code = ({ children }: { children: string }) => <pre className="max-h-80 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-words">{children}</pre>;

export function Expand({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group">
      <summary className="cursor-pointer text-muted-foreground marker:text-muted-foreground">{summary}</summary>
      <div className="mt-2 flex flex-col gap-2">{children}</div>
    </details>
  );
}

/** open, or how a closed story ended. */
export const storyState = (s: Story) => (s.status === "open" ? "open" : (s.result ?? "closed"));

/**
 * What the tables below share: `list` is a page's own list (its controls always shown, its state in the address);
 * without it the table stands inside another record and shows controls only once it is longer than a page.
 */
interface ListProps {
  list?: boolean;
  /** Before each name in the address, for a second list on one page. */
  prefix?: string;
  /** The page's own controls, drawn first in the row of filters. */
  before?: ReactNode;
  note?: ReactNode;
}

const listProps = (p: ListProps) => ({ inner: !p.list, ...(p.prefix ? { prefix: p.prefix } : {}), ...(p.before ? { before: p.before } : {}), ...(p.note ? { note: p.note } : {}) });

/**
 * What a link from another page narrowed a list to (a character, a story, a scene): a button for each, which
 * removes it. `names` gives each parameter its word.
 */
export function Only({ names }: { names: Readonly<Record<string, string>> }) {
  const [params, setParams] = useSearchParams();
  return (
    <>
      {Object.entries(names).map(([name, word]) => {
        const value = params.get(name);
        return value ? (
          <Button
            key={name}
            size="sm"
            variant="outline"
            aria-label={`Only ${word} ${value}: show every ${word}`}
            onClick={() => {
              const next = new URLSearchParams(params);
              next.delete(name);
              next.delete("page");
              setParams(next);
            }}
          >
            Only {word} {value}
            <XIcon data-icon="inline-end" />
          </Button>
        ) : null;
      })}
    </>
  );
}

const STORY_COLUMNS: Column<Story>[] = [
  {
    id: "story",
    head: "Story",
    sort: (s) => s.title,
    cell: (s) => (
      <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/stories/${s.id}`}>
        {s.title}
      </Link>
    ),
  },
  {
    id: "state",
    head: "State",
    cell: (s) => (
      <span className="inline-flex gap-1">
        <StateBadge state={storyState(s)} />
        {s.archived ? <Badge variant="outline">archived</Badge> : null}
      </span>
    ),
  },
  { id: "for", head: "For", sort: (s) => s.player, cell: (s) => <PlayerLink player={s.player} /> },
  { id: "notes", head: "Notes", sort: (s) => s.notes, first: "desc", cell: (s) => s.notes ?? "" },
  { id: "opened", head: "Opened", sort: (s) => s.created, first: "desc", className: "text-muted-foreground tabular-nums", cell: (s) => when(s.created) },
  { id: "last", head: "Last activity", sort: (s) => s.lastNote ?? s.updated, first: "desc", className: "text-muted-foreground", cell: (s) => <span title={s.lastNote ?? s.updated}>{ago(s.lastNote ?? s.updated)}</span> },
];

export function StoriesTable({ stories, empty = "No stories.", ...list }: { stories: Story[]; empty?: string } & ListProps) {
  return (
    <DataTable
      rows={stories}
      rowKey={(s) => s.id}
      columns={STORY_COLUMNS}
      filters={[{ id: "is", label: "State", value: storyState }]}
      text={(s) => `${s.title} ${s.player ?? ""}`}
      find="Title or character, e.g. smuggler"
      empty={empty}
      {...listProps(list)}
    />
  );
}

/** How long a call took, as a person reads it: 8 ms, 0.7 s, 6.5 s. */
const took = (ms: number) => (ms < 100 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

const CALL_COLUMNS: Column<ToolCall>[] = [
  { id: "when", head: "When", sort: (c) => c.ts, first: "desc", className: "text-muted-foreground tabular-nums whitespace-nowrap", cell: (c) => <span title={c.ts}>{when(c.ts)}</span> },
  { id: "who", head: "Who", className: "whitespace-normal", cell: (c) => <Who of={c} /> },
  { id: "tool", head: "Tool", sort: (c) => c.tool, className: "font-mono text-xs", cell: (c) => c.tool },
  { id: "result", head: "Result", cell: (c) => <StateBadge state={c.isError ? "failed" : "ok"} /> },
  { id: "took", head: "Took", sort: (c) => c.ms, first: "desc", className: "tabular-nums whitespace-nowrap", cell: (c) => took(c.ms) },
  {
    id: "for",
    head: "For",
    sort: (c) => c.player,
    className: "whitespace-normal",
    cell: (c) => (
      <>
        <PlayerLink player={c.player} />
        {c.story ? (
          <>
            {c.player ? " · " : ""}
            <Link className="text-primary underline-offset-4 hover:underline" to={`/stories/${c.story}`}>
              {c.story}
            </Link>
          </>
        ) : null}
      </>
    ),
  },
  {
    id: "asked",
    head: "What was asked",
    headClassName: "w-2/5",
    className: "whitespace-normal",
    cell: (c) => (
      <Expand summary={<span className="text-xs break-words">{argSummary(c.args, 90)}</span>}>
        <ArgList args={c.args} />
        <Code>{c.result}</Code>
      </Expand>
    ),
  },
];

const CALL_FILTERS: TableFilter<ToolCall>[] = [
  { id: "by", label: "Who", value: (c) => (c.agent ? (c.agentName ?? c.agent) : whoWord(c.role)) },
  { id: "called", label: "Tool", value: (c) => c.tool },
  { id: "result", label: "Result", value: (c) => (c.isError ? "failed" : "ok") },
];

/** The calls' selects as the service takes them (#455): who by an agent's id or the role of a call no agent's key came with, the tool, how it ended. */
const CALL_SERVED_FILTERS: TableFilter<ToolCall>[] = [
  { id: "who", label: "Who", word: whoWord },
  { id: "tool", label: "Tool" },
  { id: "result", label: "Result" },
];

const CALL_FIND = "Tool or character, e.g. grant";

/** The calls: `calls` read whole inside another record, or `serve` for the activity log itself, which the service pages. */
export function CallsTable({ calls = [], serve, empty = "No tool calls yet.", ...list }: { calls?: ToolCall[]; serve?: Serve<ToolCall>; empty?: string } & ListProps) {
  if (serve) return <DataTable serve={serve} rowKey={(c) => c.n ?? `${c.ts}-${c.tool}`} columns={CALL_COLUMNS} filters={CALL_SERVED_FILTERS} text find={CALL_FIND} empty={empty} {...listProps({ ...list, list: true })} />;
  return (
    <DataTable<ToolCall & { i: number }>
      // two calls can carry the same moment: the row's place in what was read tells them apart
      rows={calls.map((c, i) => ({ ...c, i }))}
      rowKey={(c) => `${c.ts}-${c.i}`}
      columns={CALL_COLUMNS}
      filters={CALL_FILTERS}
      text={(c) => `${c.tool} ${c.player ?? ""} ${c.story ?? ""} ${c.agentName ?? ""} ${argSummary(c.args, 400)}`}
      find={CALL_FIND}
      empty={empty}
      {...listProps(list)}
    />
  );
}

const EVENT_COLUMNS: Column<GameEvent>[] = [
  { id: "when", head: "When", sort: (e) => e.ts, first: "desc", className: "text-muted-foreground tabular-nums whitespace-nowrap", cell: (e) => <span title={e.ts}>{when(e.ts)}</span> },
  { id: "type", head: "Type", sort: (e) => e.type, cell: (e) => <Badge variant="outline">{e.type}</Badge> },
  { id: "character", head: "Character", sort: (e) => e.player, cell: (e) => <PlayerLink player={e.player} /> },
  { id: "scene", head: "Scene", sort: (e) => e.scene, cell: (e) => e.scene ?? "" },
  {
    id: "what",
    head: "What",
    headClassName: "w-1/2",
    className: "whitespace-normal",
    cell: (e) => (
      <Expand summary={eventText(e.raw, Boolean(e.scene)).slice(0, 160)}>
        <Code>{pretty(e.raw)}</Code>
      </Expand>
    ),
  },
];

const EVENT_FIND = "Character or event, e.g. login";

/** The game's events: `events` read whole inside another record, or `serve` for the game log itself, which the service pages. */
export function EventsTable({ events = [], serve, empty = "No game events yet.", ...list }: { events?: GameEvent[]; serve?: Serve<GameEvent>; empty?: string } & ListProps) {
  if (serve) return <DataTable serve={serve} rowKey={(e) => e.n} columns={EVENT_COLUMNS} filters={[{ id: "type", label: "Type" }]} text find={EVENT_FIND} empty={empty} {...listProps({ ...list, list: true })} />;
  return (
    <DataTable
      rows={events}
      rowKey={(e) => e.n}
      columns={EVENT_COLUMNS}
      filters={[{ id: "kind", label: "Type", value: (e) => e.type }]}
      text={(e) => `${e.type} ${e.player ?? ""} ${e.scene ?? ""} ${eventText(e.raw, Boolean(e.scene))}`}
      find={EVENT_FIND}
      empty={empty}
      {...listProps(list)}
    />
  );
}

export { Code };
