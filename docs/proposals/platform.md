# The game master platform: web application, database, one address

**Status: proposal, mostly built.** Built: the store on PostgreSQL or a SQLite file, the activity
log, the event intake, the data API with optional operator sign-in, the web application in React,
and one stack with one address ([how to run it](../stack.md)). Not built: actions on the game from
the pages (abandon a quest, end a scene, undo), chronicles, scenes and situations as records of
their own, `/mcp/<world>` for a second game server, and the local network name.

## 1. What it is for

The game master makes decisions nobody watches. An agent plans a story, writes a quest, stages a
scene, and all that remains is a few lines in a journal file. The owner needs to see:

- what is happening now: who is online, which stories are open, which scenes are live;
- what happened: every story with its plan, its log, its quests and scenes, and how it ended;
- what the AI did and why it failed when it failed: every tool call, with arguments and result;
- what is stored, and to correct it.

And agents need one stable address to connect to.

## 2. Principle: an add-on, not a fork

The platform stays outside the game. The game server gets a small bridge and nothing else.

| In the game | Outside the game |
|---|---|
| Four script files: `gm_bridge`, `gm_bridge_player`, `gm_actor`, `gm_bridge_lib` | Everything in this document |
| One line that attaches `gm_bridge_player` to players at login | The database |
| Two settings in the server configuration (the agent's chat name; code evaluation on or off) | The web application |
| No new datatables, no client files, no engine change, no table in the game's database | The MCP endpoint, the agents, their plans and logs |

What the game master creates in the world is made of stock game objects (section 6), so the game
saves, shows and removes them by its own rules. Taking the add-on away leaves a normal server: the
quests already given stay in journals as ordinary chronicles, and actors expire by themselves.

## 3. Shape

```mermaid
flowchart TB
    people["Owner, developers<br/>browser"]
    agents["AI agents<br/>any MCP client"]
    subgraph platform["swg-gamemaster (one stack)"]
        proxy["Entry: swg-gamemaster.local<br/>(the host's reverse proxy)"]
        subgraph app["Application (one Node process)"]
            web["Web application<br/>/ (pages)"]
            api["Web API<br/>/api (JSON, live updates)"]
            mcp["MCP endpoint<br/>/mcp (per-role tokens)"]
            core["Core: tools, checks,<br/>store, activity log, event intake"]
        end
        db[("PostgreSQL")]
    end
    subgraph game["Game server (unchanged engine)"]
        bridge["GM bridge scripts"]
        evfile[("Event file")]
        gamedb[("Game database<br/>never touched")]
    end
    people --> proxy
    agents --> proxy
    proxy --> web
    proxy --> api
    proxy --> mcp
    web --> api
    api --> core
    mcp --> core
    core --> db
    core -- "console line per call" --> bridge
    evfile -- "tailed" --> core
    bridge --> evfile
```

| Address | Serves | Who |
|---|---|---|
| `http://swg-gamemaster.local/` | The web application | People |
| `http://swg-gamemaster.local/api/…` | JSON for the web application; a live stream of events | The web application |
| `http://swg-gamemaster.local/studio/…` | The Studio service: chat with the authoring agent, drafts ([studio.md](studio.md)) | The web application |
| `http://swg-gamemaster.local/mcp` | The MCP endpoint for the default game server | Agents |
| `http://swg-gamemaster.local/mcp/<world>` | The MCP endpoint for a named game server, when the platform looks after more than one | Agents |

One Node process serves the pages, the data API and the MCP endpoint, because they share one core: the web application must show exactly
what the tools did, and the simplest way to guarantee that is for both to go through the same code
and the same database.

## 4. Technology choices

| Choice | Why | Instead of |
|---|---|---|
| **PostgreSQL** as the store | Two kinds of client now read and write at once (agents through MCP, people through the web), the activity log grows without bound, and the pages need filtering by time, player, state and text. JSON columns hold tool arguments as they were sent | The SQLite file of today, which stays as the store when the server is run alone without the platform |
| **Its own database container** in the stack | The platform can be started, stopped, backed up and removed as one unit; nothing else on the host depends on it | A shared database server |
| **One Node process (TypeScript)** for web API and MCP | One code base, already tested; the tools, guards and store are reused as they are | A second service in another language that would re-implement the store |
| **A plain HTTP API with a live stream (server-sent events)** | The pages are lists, details and one live feed; nothing needs more | GraphQL, websockets |
| **React, shadcn/ui and assistant-ui, built with Bun**, for the web application | The owner's choice: clean components the repository owns, and a ChatGPT-like chat for writing content with the AI ([studio.md](studio.md)). Served as static files by the stack's entry | Pages baked into the game master service |
| **A second service in Python (FastAPI, an agent SDK)** for the chat's agent | The authoring agent is not on the tool path and gains from the Python agent SDKs. It uses this server's `/mcp` for everything it knows about the game | Building the chat agent into the Node process |
| **Migrations as numbered SQL files run at start** | The schema is small and must be readable | An ORM |
| **The host's existing reverse proxy** for the address | One rule maps the name to the container; TLS and other names can be added there | A proxy inside the stack |
| **Sign-in for the web application** by one operator password (a session cookie); **bearer tokens** for `/mcp` | The web shows player names and the AI's activity, and has buttons that change stored state. It is for a home network, but not open | No sign-in |

`swg-gamemaster.local` is a name on the local network. It needs the host to announce that name
(an mDNS alias) and the reverse proxy to route it; how that is done on a given host is deployment
detail, not part of this repository.

## 5. What is stored

Everything the game master knows that the game does not. Arrows read "has many".

```mermaid
erDiagram
    WORLD ||--o{ CHARACTER : tracks
    WORLD ||--o{ GAME_EVENT : receives
    WORLD ||--o{ TOOL_CALL : serves
    CHARACTER ||--o{ STORY : "is told"
    CHARACTER ||--o{ SITUATION : "was seen in"
    STORY ||--o{ STORY_NOTE : logs
    STORY ||--o{ CHRONICLE : gave
    STORY ||--o{ SCENE : staged
    SCENE ||--o{ ACTOR : cast
    SCENE ||--o{ GAME_EVENT : produced
    STORY ||--o{ TOOL_CALL : "was built by"
    AGENT_SESSION ||--o{ TOOL_CALL : made
```

| Record | Holds | Comes from |
|---|---|---|
| World | One game server: its name, engine, containers, the setting note | Configuration |
| Character | A character the game master has dealt with: name, object id, first and last seen, last situation | The first tool call that names them; login and logout events |
| Situation | A snapshot of `situation`: place, war, character, nearby | Each call |
| Story | Player, title, brief, state (open, closed, archived, failed), dates | `story` |
| Story note | One log line: a beat, a promise, an outcome | `story`, and the tools that log for it |
| Chronicle | A quest the game master wrote: its full definition (texts, tasks, waypoints, targets), the game object id, last known task, state (active, complete, abandoned, lost) | `chronicle`; refreshed from the game when asked and on login |
| Scene | A scene id, its player, when it started and ended, how | `scene`, scene events |
| Actor | One NPC of a scene: object id, creature, name, toughness, how it ended | `scene`, scene events |
| Game event | Every line of the bridge's event file: logins, logouts, results, what actors sensed | The event file, read with a saved position |
| Agent session | One agent connection: role, client name, first and last call | The MCP endpoint |
| Tool call | Every call: time, session, role, tool, arguments, result text, error or not, duration, the story it belonged to | The MCP endpoint |
| Change | What the journal holds today: a change to the game that can be undone | The tools that change the game |

Two things follow from storing the event file with a saved position: a restart of the platform
loses no events, and a login can be matched against open stories (section 8).

States a story can be in, and what moves it:

```mermaid
stateDiagram-v2
    [*] --> Open: story open
    Open --> Open: note, scene, chronicle
    Open --> Closed: story close (an outcome)
    Open --> Failed: the agent or the owner marks it (what went wrong)
    Open --> Stale: no activity for a set time
    Stale --> Open: picked up again
    Stale --> Archived: the owner archives it
    Closed --> Archived
    Failed --> Archived
    Archived --> [*]
```

## 6. Terminology: our words and the game's objects

Every term the platform uses maps to something the engine has. Where a term is only ours, the
table says so.

| Our term | In the game | Notes |
|---|---|---|
| Character | A player `CreatureObject` with its `PlayerObject` | Named by first name in tools; stored with its object id |
| Chronicle | A `PlayerQuestObject` (the "holocron"), inside a quest control device in the datapad | The game's Chronicles ("PGC") system; saved by the game |
| Task | One task of a `PlayerQuestObject`; each is its own phase | At most 12 |
| Relic | A slot of the collection book `saga_relic_book` | Fixes a task's kind and data |
| Waypoint | A `WaypointObject` in the datapad | Made by the game when a task becomes active |
| Actor | An AI `CreatureObject` (an NPC) with the script `gm.gm_actor` attached | Not saved |
| Scene | **Ours.** A name shared by actors, kept as a value on each | The game has no object for it |
| Reaction | **Ours.** Values on an actor that its script acts on | |
| Situation | **Ours.** A report assembled from regions, the war score, the character and range queries | |
| City | A municipal region (static city) or a player city (a city id) | Two different things in the engine; the report names both |
| War standing | The Galactic Civil War score percentile of a region, a planet or the galaxy | Guards in static cities follow the region's |
| Story | **Ours.** A record in the platform's database | The game knows nothing of it |
| Arc, phase | **Ours.** Planned | |
| World | One game server cluster ("galaxy") | |

## 7. The web application

| Page | Shows | Can do |
|---|---|---|
| **Now** | The world's status, who is online, open stories with their players' online state, live scenes, the last events and tool calls as they happen | |
| **Stories** | All stories, filtered by state (open, stale, closed, failed, archived), player and date | Open one |
| **Story** | The brief; a single timeline of notes, quests given, scenes staged, tool calls and game events; the quests' current tasks | Edit the brief, add a note, mark failed, close, archive |
| **Characters** | Characters the game master has dealt with: last seen, stories, last situation | Open one: its situations over time, its stories, the changes made to it |
| **Chronicles** | Every quest written: definition, player, state, current task | Refresh from the game; abandon (with confirmation) |
| **Scenes** | Live and past scenes with their actors and events | End a live scene |
| **Activity** | Every tool call: when, which agent and role, which tool, arguments, result, duration; errors marked | Filter by agent, tool, story, error; open one call in full |
| **Events** | The game's event stream as stored, live | Filter by type and character |
| **Changes** | The change journal: what was changed in the game, and what can be undone | Undo (with confirmation) |
| **Agents** | Sessions: role, client, calls made, last seen; which roles have a token | |
| **Developer** | The tool list as an agent sees it, per role; a form to call a read-only tool; the guides; the schema version | Call a read-only tool |

Anything on a page that changes the game (abandon, end a scene, undo) goes through the same tool
and the same guards as an agent's call, and is recorded as a tool call made by the operator.

What the AI was doing is the Activity page and each story's timeline. Tool calls are the complete
record of what an agent did; why it did it is in the story's brief and notes, which is another
reason the guides make agents write them.

## 8. How it works

**An agent's call.**

```mermaid
sequenceDiagram
    participant A as Agent
    participant M as /mcp
    participant C as Core
    participant D as PostgreSQL
    participant G as Game
    participant W as Web (live)
    A->>M: tool call (bearer token)
    M->>C: role from the token, is the tool in this role?
    C->>D: record the call (started)
    C->>G: bridge call
    G-->>C: reply, then a result event
    C->>D: record result, story link, any change
    C-->>W: live update
    C-->>A: result text
```

**Events from the game.** The core tails the bridge's event file and stores each line with its
position. On a `login`, it looks for open stories of that character and marks them "player is
back"; the Now page shows it, and an agent that asks `story list` sees it first. Waking an
agent by itself is the host's job (a scheduled check, or the tells channel plugin), and the
platform gives it what it needs: one call that answers "which open stories have their player
online and nothing staged".

**A restart of the platform.** The game does not notice. On start the core applies migrations,
reads the event file from the saved position, and serves again. Nothing is held in memory that is
not also in the database.

**A restart of the game.** Chronicles are untouched. Scenes that were live are marked ended by
restart, with their actors, when the core sees the game come back. Stories stay open.

**Running without the platform.** The MCP server keeps working alone, as today, with the SQLite
file and no web application. The store is one interface with two implementations; the tools do
not know which is behind it.

## 9. What changes for agents

Nothing in the tools. The MCP address moves to `/mcp` under the platform's name; tokens and roles
are as documented in [the server page](../mcp-server.md).

## 10. Order of building

1. **Store.** The store interface gets a PostgreSQL implementation with migrations. Stories move;
   the change journal moves; characters, situations, chronicles, scenes and actors become records.
   The SQLite implementation stays for running alone. **Built so far:** both backends, stories,
   the tool-call log, and import from the file. Still to move: the change journal; still to add:
   characters, situations, chronicles, scenes and actors as records.
2. **Activity log and event intake.** Every tool call is recorded; the event file is stored with a
   saved position; scene events are served from the database. **Built.**
3. **Web API and sign-in.** Read endpoints for every record, a live stream, the operator session.
   **Built** for the records that exist: stories, notes, tool calls, events, characters.
4. **Web application, read-only.** Now, Stories, Story, Characters, Activity, Events. **Built**, in
   React.
5. **Actions.** Edit a brief, mark failed, archive, refresh a chronicle, abandon, end a scene,
   undo. Chronicles, Scenes, Changes, Agents and Developer pages.
6. **One address.** (**Built** as a stack with an entry that routes `/`, `/api`, `/studio` and
   `/mcp`; the local network name and `/mcp/<world>` are not.)
    The stack with its database, the proxy rule, `/mcp/<world>` for more than one
   game server.

Each step leaves a working system.

## 11. Open questions

- **One platform for both game servers, or one each?** One, with `/mcp/<world>`, shares the pages
  and the database. One each is what runs today. This document assumes one.
- **How long to keep tool calls and events.** They are small; the proposal is to keep everything
  and add pruning when there is a reason.
- **Who may sign in.** One operator password is the proposal. Admins who write content but do not
  approve it ([studio.md](studio.md)) would need accounts.
