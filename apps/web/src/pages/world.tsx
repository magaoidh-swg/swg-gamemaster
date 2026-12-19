// World: what the game master has put into the world for everyone. Characters kept at a place,
// objects, pushes on a region's war score. An arc's phase lists them; one can be placed by hand
// from the Tools page (world). Here they are watched, looked at again, and taken out. What you do
// here runs at once: you are the person an agent's same call would wait for (Approvals).
import { useState } from "react";
import { Link } from "react-router";
import { DataTable, type Column } from "@/components/data-table";
import { Loading, Page, Section } from "@/components/rows";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { api, type WorldChange } from "@/lib/api";
import { waitingCount, waitingText, waitsForZone, ZONE_STATES, zoneOrder, zoneSince, zoneTitle, type ZoneLine } from "@/lib/zones";
import { ago, when } from "@/lib/format";
import { unsaidNote } from "@/lib/voice-lines";
import { useLoad } from "@/lib/live";
import { ActionsOff, act, useTools } from "@/pages/operate";

const STATE: Record<WorldChange["state"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  applied: { label: "in the game", variant: "default" },
  wanted: { label: "waiting to be placed", variant: "secondary" },
  failed: { label: "not placed", variant: "destructive" },
  removed: { label: "taken out", variant: "outline" },
};

/** What the last look at a change's place on the planetary map saw. The time follows it. */
const mapLookText = (look: NonNullable<WorldChange["map"]>) =>
  look.on === true ? "On the planetary map: the game had it when the service last looked," : look.on === false ? "Not on the planetary map yet: the game did not have it when the service last looked," : "The planetary map could not be asked when the service last looked,";

/** One change's state, as a badge. */
function worldState({ state, kind, result }: Pick<WorldChange, "state" | "kind" | "result">): string {
  if (state === "removed" && kind === "gcw") return "phase ended";
  if (state === "wanted" && result && waitsForZone(result)) return result;
  return STATE[state].label;
}

export const WorldBadge = (change: Pick<WorldChange, "state" | "kind" | "result">) => (
  <Badge variant={STATE[change.state].variant}>{worldState(change)}</Badge>
);

/**
 * Zones: every zone the game has, whether it is up, since when, what waits for it, and the switch
 * "do not use". It is on this page because a zone is where the world's things are placed: what
 * waits is listed right under it.
 */
export function ZonesCard() {
  const zones = useLoad(() => api.zones(), []);
  const [busy, setBusy] = useState("");
  async function use(z: ZoneLine, on: boolean) {
    setBusy(z.zone);
    try {
      await api.setZoneUse(z.zone, on);
      toast.success(on ? `${zoneTitle(z.zone)} is used again: what waited for it is placed when it is up` : `${zoneTitle(z.zone)} is not used: nothing is placed there`);
      zones.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy("");
  }
  return (
    <Loading of={zones}>
      {(data) => (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Which zones are up</CardTitle>
            <CardDescription>
              A game server is made of zones: a planet&apos;s ground, a space zone, a dungeon. Some start with the game and the others when a player first travels there, and one can stop and start again on its own. On a zone that is not up nothing is tried
              and nothing fails: what is for it waits, and is placed within a minute of the zone coming up. Switch a zone to &quot;do not use&quot; and nothing is placed there at all.
              {data.problem ? ` ${data.problem}` : !data.game ? " The game is not up now." : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable
              rows={zoneOrder(data.zones)}
              rowKey={(z) => z.zone}
              columns={[
                {
                  id: "zone",
                  head: "Zone",
                  sort: (z) => zoneTitle(z.zone),
                  cell: (z) => (
                    <>
                      {zoneTitle(z.zone)} {z.ground ? null : <span className="text-xs text-muted-foreground">(no ground)</span>}
                    </>
                  ),
                },
                {
                  id: "state",
                  head: "State",
                  sort: (z) => ZONE_STATES[z.state].label,
                  cell: (z) => (
                    <Badge variant={ZONE_STATES[z.state].variant} title={ZONE_STATES[z.state].about}>
                      {ZONE_STATES[z.state].label}
                    </Badge>
                  ),
                },
                { id: "since", head: "Since", sort: (z) => (z.up ? z.since : z.wentDown), first: "desc", className: "text-muted-foreground", cell: (z) => <span title={z.up ? z.since : z.wentDown}>{zoneSince(z, ago)}</span> },
                {
                  id: "waiting",
                  head: "Waiting for it",
                  sort: (z) => waitingCount(z),
                  first: "desc",
                  className: "whitespace-normal",
                  cell: (z) =>
                    waitingCount(z) ? (
                      <span className="flex flex-wrap gap-x-2">
                        <span>{waitingText(z)}:</span>
                        {z.waiting.changes ? <a href="#in-the-world">in the list below</a> : null}
                        {z.waiting.arcs.map((arc) => (
                          <Link key={arc} to={`/arcs/${arc}`}>
                            arc {arc}
                          </Link>
                        ))}
                        {z.waiting.stories.map((story) => (
                          <Link key={story} to={`/stories/${story}`}>
                            story {story}
                          </Link>
                        ))}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">nothing</span>
                    ),
                },
                {
                  id: "use",
                  head: "",
                  cell: (z) => (
                    <Button size="sm" variant="outline" disabled={busy === z.zone} aria-pressed={!z.use} onClick={() => use(z, !z.use)}>
                      {z.use ? "Do not use" : "Use again"}
                    </Button>
                  ),
                },
              ]}
              filters={[
                { id: "state", label: "State", value: (z) => ZONE_STATES[z.state].label },
                { id: "used", label: "Used", value: (z) => (z.use ? "used" : "not used") },
              ]}
              text={(z) => `${zoneTitle(z.zone)} ${z.zone}`}
              find="Zone, e.g. Tatooine"
              empty="No zone is known yet."
              prefix="zones."
            />
          </CardContent>
        </Card>
      )}
    </Loading>
  );
}

/** What a change is, as the list's select says it. */
const KIND_WORDS: Record<string, string> = { npc: "characters", object: "an object", lair: "a lair", weather: "weather", gcw: "a push on the war score" };

/** The world's changes as a list. `prefix` keeps its filter, order and page apart from the page's other lists in the address. */
export function WorldTable({ rows, onRemove, onKeep, busy, prefix, empty, note }: { rows: WorldChange[]; onRemove?: (c: WorldChange) => void; onKeep?: (c: WorldChange) => void; busy?: boolean; prefix: string; empty: string; note?: string }) {
  const columns: Column<WorldChange>[] = [
    { id: "state", head: "State", sort: worldState, cell: (c) => <WorldBadge {...c} /> },
    {
      id: "what",
      head: "What and where",
      sort: (c) => c.text,
      className: "whitespace-normal",
      cell: (c) => (
        <>
          <div>{c.text}</div>
          {c.said?.length ? (
            <div className="mt-1 flex flex-col gap-0.5 border-l-2 pl-2 text-xs text-muted-foreground" aria-label="Said lately">
              {c.said.map((line, n) => (
                <div key={n}>
                  <span className="font-medium text-foreground">{line.who}:</span> <span className={line.unsaid ? "italic" : undefined}>{line.text}</span>
                  {line.unsaid ? <div className="text-amber-700 dark:text-amber-400">{unsaidNote(line.unsaid)}</div> : null}
                </div>
              ))}
            </div>
          ) : null}
          {c.result && (c.state !== "removed" || c.kind === "gcw") && c.result !== "placed" && !waitsForZone(c.result) ? <div className="text-xs text-muted-foreground">{c.result}</div> : null}
          {c.map ? (
            <div className="text-xs text-muted-foreground" title={c.map.at}>
              {mapLookText(c.map)} {when(c.map.at)} ({ago(c.map.at)})
            </div>
          ) : null}
          <div className="font-mono text-xs text-muted-foreground">{c.id}</div>
        </>
      ),
    },
    {
      id: "arc",
      head: "Belongs to",
      sort: (c) => c.arc,
      cell: (c) =>
        c.arc ? (
          <Link to={`/arcs/${c.arc}`}>
            {c.arc}, phase {(c.phase ?? 0) + 1}
          </Link>
        ) : (
          <span className="text-muted-foreground">placed by hand</span>
        ),
    },
    {
      id: "changed",
      head: "Last change",
      sort: (c) => c.updated,
      first: "desc",
      className: "text-muted-foreground tabular-nums",
      cell: (c) => (
        <span title={c.updated}>
          {when(c.updated)} <span className="text-xs">({ago(c.updated)})</span>
        </span>
      ),
    },
    ...(onRemove || onKeep
      ? [
          {
            id: "act",
            head: "",
            cell: (c: WorldChange) => (
              <div className="flex flex-wrap gap-2">
                {onKeep && c.state === "applied" && c.kind !== "gcw" && c.kind !== "weather" ? (
                  <Button size="sm" variant="outline" disabled={busy} title="You saw it where it should be in game: keep its point in the lore for agents to use" onClick={() => onKeep(c)}>
                    Keep as a good spot
                  </Button>
                ) : null}
                {onRemove && !c.arc && c.state !== "removed" && c.kind !== "gcw" ? (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => onRemove(c)}>
                    Take out
                  </Button>
                ) : null}
              </div>
            ),
          },
        ]
      : []),
  ];
  return (
    <DataTable
      rows={rows}
      rowKey={(c) => c.id}
      columns={columns}
      filters={[
        { id: "state", label: "State", value: (c) => STATE[c.state].label },
        { id: "kind", label: "What", value: (c) => KIND_WORDS[c.kind] ?? c.kind },
        { id: "of", label: "Belongs to", value: (c) => c.arc ?? "placed by hand" },
      ]}
      text={(c) => `${c.text} ${c.id} ${c.arc ?? ""} ${c.result ?? ""}`}
      find="What or where, e.g. Mos Eisley"
      sort={{ by: "changed", dir: "desc" }}
      empty={empty}
      prefix={prefix}
      {...(note ? { note } : {})}
    />
  );
}

/**
 * The switch "Characters that offer stories" (#500): a character an arc's phase places with a story and a word offers that
 * story to whoever says the word near it, in the game's own yes/no window. Off until a person turns it on.
 */
export function OffersCard() {
  const offers = useLoad(() => api.offers(), []);
  const [busy, setBusy] = useState(false);
  async function set(on: boolean) {
    setBusy(true);
    try {
      await api.setOffers(on);
      toast.success(on ? "Characters of a running phase offer its stories" : "No character offers a story");
      offers.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  }
  return (
    <Loading of={offers}>
      {(data) => (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Characters that offer stories</CardTitle>
            <CardDescription>
              A phase of an arc can place a character that offers one of the phase&apos;s playable stories to whoever says its word near it, such as &quot;Bounty&quot;. With this on, this application checks the player first: who the arc is for, the reward table and the budgets (the
              arc&apos;s too), a story they already play or finished in this phase, and room in their journal. Then the game&apos;s own yes/no window asks them, with the story&apos;s approved words, and only their Yes starts it. When a check fails the character says
              nothing, and the arc&apos;s log says why. A story that puts creatures others nearby can fight into the world is offered only to those the Rules let ask for themselves. While this is off, such a character does not listen at all.
              No agent is woken and no model writes anything. A character placed by hand offers nothing.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={data.on} disabled={busy} onChange={(e) => void set(e.target.checked)} />
              {data.on ? "On: characters of a running phase offer its stories" : "Off: no character offers a story"}
            </label>
          </CardContent>
        </Card>
      )}
    </Loading>
  );
}

/** The most changes taken out again that the service gives: the list says so when it is reached. */
const REMOVED_READ = 500;

export function WorldPage() {
  const now = useLoad(() => api.get<WorldChange[]>("world"), []);
  const past = useLoad(() => api.get<WorldChange[]>("world?removed=1"), []);
  const tools = useTools();
  const [busy, setBusy] = useState(false);
  const run = async (args: Record<string, unknown>, done: string) => {
    setBusy(true);
    const r = await act("world", args, done);
    setBusy(false);
    if (r && !r.isError) {
      now.reload();
      past.reload();
    }
  };
  /** A good spot: a person saw it working in game, and its point is kept in the lore. */
  const keep = async (c: WorldChange) => {
    setBusy(true);
    try {
      await api.keepSpot(c.id);
      toast.success("Kept as a good spot: it is a place in the lore, and agents are offered it first");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
    setBusy(false);
  };
  return (
    <Page
      title="World"
      hint="What the game master has put into the world for every player: characters kept at a place, objects, pushes on a region's war score, a planet's weather. The game keeps none of the characters, objects and weather over a restart; they are put back from here."
      actions={
        tools?.actions ? (
          <Button variant="outline" disabled={busy} onClick={() => run({ action: "sync" }, "Looked: the game holds what it should")}>
            Look now
          </Button>
        ) : null
      }
    >
      <Section title="Zones">
        <ZonesCard />
      </Section>
      <Section title="Stories offered">
        <OffersCard />
      </Section>
      <Section title="In the world now">
        <span id="in-the-world" />
        <Loading of={now}>
          {(rows) => (
            <WorldTable
              rows={rows}
              busy={busy}
              onRemove={tools?.actions ? (c) => run({ action: "remove", change: c.id }, "Taken out") : undefined}
              onKeep={keep}
              prefix="now."
              empty="Nothing is changed in the world. A phase of an arc can list changes, and a person can place one by hand on the Tools page (Change the world for everyone)."
            />
          )}
        </Loading>
        {tools && !tools.actions ? <ActionsOff /> : null}
      </Section>
      <Section title="How it works">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Placed, watched, put back, taken out</CardTitle>
            <CardDescription>
              Every minute the service asks the game which zones are up and whether each thing is still there. What a restart took is placed again, of the whole game or of one zone alone. What is for a zone that is not up waits. A patrol&apos;s defeated characters come back by themselves. When a phase ends, its placed objects and characters leave. War points stay in the game’s score.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">A planet&apos;s weather</CardTitle>
            <CardDescription>
              Clear, mild, heavy or severe, for everyone on the planet; players see it within about 30 seconds, and how each looks depends on the planet. The game does not keep the weather over a restart (every planet starts clear) and cannot be asked what it is, so this service sets it again after each start, and taking a weather change out sets back what the game said was there before it. A weather set in game with an admin command (/admin setWeather) is not seen here: this page shows only what this service set. One weather change a planet at a time.
            </CardDescription>
          </CardHeader>
        </Card>
      </Section>
      <Section title="Taken out again">
        <Loading of={past}>{(rows) => <WorldTable rows={rows} prefix="out." empty="Nothing was taken out." {...(rows.length >= REMOVED_READ ? { note: `The newest ${REMOVED_READ}` } : {})} />}</Loading>
      </Section>
    </Page>
  );
}
