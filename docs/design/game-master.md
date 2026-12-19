# How the game master works

The storytelling side of swg-gamemaster on SWG Source: what the parts are, which technology each
uses, where every piece of state lives, and what happens across a restart or a long absence.

Each part is marked **built** or **planned** (designed in [proposals/](../README.md#proposals),
not written). Built parts differ in how far they have been tried, and section 10 says how far.

## 1. The short version

- An AI agent plans a story and directs it through this MCP server's tools. Every agent of the
  product runs inside the application, on the Strands Agents SDK in the Studio service.
- A **quest** the AI writes becomes an ordinary game object in the player's journal. From then on
  the **game** runs it and saves it. The AI is not needed for the player to progress, and the
  quest survives restarts and absences like any other quest.
- A **scene** (NPCs that talk and react) is live theatre. The AI drives it moment to moment, and it
  exists only while it is being played.
- The AI's **plan** (why this story, what comes next) and its **log** of what has happened are
  kept by this server, so any agent can pick a story up on another day.
- People write the **lore**: the setting, themes, server-wide events, recurring characters,
  places and templates. They write it by hand or in a chat with an authoring AI, and approve it.
  In-game agents read the lore before they invent anything.
- This server never reads or writes the game's database. Whatever must last in the game is saved
  by the game itself, as game objects.

## 2. Layers

```mermaid
flowchart TB
    people["Owner, admins<br/>browser"]
    coder["The owner's coding agent, a test runner<br/>any MCP client, developer or QA key"]
    subgraph stack["swg-gamemaster (this repository)"]
        web["Web application<br/>React: pages, Server lore editor, Writers' room chat"]
        studio["Studio service<br/>Python, Strands: the authoring agent,<br/>the runner that answers the names"]
        core["Game master service<br/>Node: MCP endpoint, tools, guards, data API"]
        store[("PostgreSQL<br/>stories, activity, events, tells, lore, conversations")]
        journal[("Change journal<br/>file on disk")]
    end
    model["Model provider"]
    subgraph game["Game server (SWG Source)"]
        bridge["GM bridge<br/>Java scripts: gm_bridge, gm_bridge_player, gm_actor"]
        engine["Game engine<br/>combat AI, quests, waypoints, rewards"]
        events[("Event file<br/>what the bridge and actors report")]
        inbox[("Inbox file<br/>tells to an agent's name")]
        db[("Game database (Oracle)<br/>written only by the game")]
    end
    people --> web
    web -- "/api" --> core
    web -- "/studio" --> studio
    studio -- "/mcp, role author, or a turn's token" --> core
    studio -- "/runner: claim a turn, report its end" --> core
    studio --> model
    studio --> store
    coder -. "/mcp (stateless HTTP)" .-> core
    core --> store
    core --> journal
    core -- "one console line per call" --> bridge
    bridge --> engine
    bridge --> events
    events -- "read" --> core
    engine --> inbox
    inbox -- "read" --> core
    engine --> db
```

| Layer | What it is | What it knows | Status |
|---|---|---|---|
| Agent | A language model run by the Studio service on Strands Agents: a turn of the runner for a name of the Agents page (game master, support, staff, author; a Game Master name set to words only runs as the narrator's role), the authoring agent, the review job. Each holds only its role's tools, inside that role's limits (section 4), through `/mcp`. The owner's coding agent or a test runner may connect over MCP as well, with a developer or QA key | The story: premise, cast, what has happened in this conversation, the kept conversation of a player | Built |
| Guides | Skills served by this server, in the instructions and the guide tool | How to read a situation, plan, write a chronicle, run a scene | Built |
| Game master service | TypeScript on Bun, one instance per game server with one driver: the MCP endpoint, that driver's tools (named for what they do, with no prefix for the kind of server) and their guards, and a data API for the web application | It validates, forwards, reports, and journals changes | Built |
| Store | PostgreSQL, or one SQLite file when the game master service runs alone | Stories (`story`), every tool call (`activity`), every event the game reported, the lore (`lore`, `draft`) | Built |
| Web application | React, shadcn/ui and assistant-ui, built with Bun; served by the stack's entry, which also routes `/api`, `/studio` and `/mcp`. One application for every driver: it shows the pages this server has ([how that is known](architecture.md#one-instance-one-driver-plain-tool-names)) | Nothing of its own: it shows the store, edits the lore, and holds the chat | Built |
| Studio service | Python on FastAPI with Strands Agents: the authoring agent behind the chat. An MCP client of the game master service with the `author` role | Its conversations. What it writes are drafts in the lore | Built |
| Arcs in the store | More tables in the same file | Arcs, phases, cast, world changes with their undo, who took part | Planned |
| GM bridge | Java scripts inside the game | How to do one safe thing per call: read the situation, build a chronicle, spawn an actor, make it speak | Built |
| Game engine | The game itself | Everything it always did: fights, quest tracking, waypoints, rewards, saving | Unchanged |

## 3. Technology choices

| Choice | Why |
|---|---|
| **MCP** as the interface | Any agent can connect, not one product. Tools describe themselves; guides and instructions travel with the server |
| **Stateless HTTP** for MCP | No per-client session: every call stands alone, so clients and agents can come and go. The server's own data sits behind the interface, as with any web service |
| **Modes by token** | A turn that answers a player gets a token made for it that opens only its name's mode, for that player, with the mode's limits and approval policy; the owner's coding agent gets another. The limit is in the server, not in the prompt |
| **Every agent inside, on Strands** | One place answers a name, with one set of prompts, its model and key on the Settings page, its cost recorded, and nothing else to install ([where the agents run](../proposals/agents-inside.md)) |
| **A second service in Python for the chat's agent** | The authoring agent is not on the tool path and gains from the Python agent libraries. It knows the game only through `/mcp`, with a role that can read and write drafts, so nothing about the game exists twice and the guards and the activity log apply to it |
| **Drafts need a person** | An agent's draft becomes lore only when a person approves it. An authoring agent that could publish by itself could change the tone of a server on a misread request |
| **React, shadcn/ui, assistant-ui, Bun** for the web application | Components the repository owns, and a chat thread that shows text and tool calls as they stream |
| **Typed tools, not code** | One wrong call into the game engine stops a planet. Each tool takes checked values and maps to one bridge verb that validates again before touching the engine |
| **A console line per call** into the game | The game already has an admin console that can run a script method. Nothing is added to the engine, and there is no new network port |
| **Java scripts for the bridge** | The game's own script layer: reloadable without a rebuild, and it can call what the game's GM commands call |
| **An event file** for what comes back | Scripts can append to a file but cannot open sockets or query the database. The MCP server tails it |
| **The game's Chronicles system** for quests | It already gives journal entries, tasks, waypoints and counters, saved by the game. Nothing to build or keep in step. What it allows and where it stops is in [game-systems.md](../proposals/game-systems.md) |
| **One store, two backends** | PostgreSQL when the server runs as a platform with other readers and a growing log; one SQLite file (Node's built-in SQLite, no service, no extra dependency) when it runs alone. The same statements run on both, and numbered migrations bring either up to date at start. Kept apart from the game's database on purpose |
| **The game's database is never touched** | It belongs to the game. Reading it live gives stale answers and writing to it corrupts state the engine holds in memory |

**The scale to design for.** One instance serves one game server with about 500 players online and
1,000 to 1,300 different players logging in a day, and no more: the store, its paged lists, the
activity log, the clock and the budgets are sized for that. Loads past it wait for a measurement
([docs/stack.md](../stack.md#the-scale-to-design-for)). The product has no backwards compatibility:
a change may drop the rows it makes invalid, and the store may be reset
([AGENTS.md](../../AGENTS.md), "Where the product stands").

## 4. Who decides what

Three kinds of content, and they must not be confused:

| Kind | Examples | Decided by | When | Needs the AI to keep running? |
|---|---|---|---|---|
| **Live** | What an NPC says in answer to the player; when a fight starts or stops; the closing narration | The AI | In the moment, seconds per decision | Yes |
| **Authored, then run by the game** | A chronicle's title, texts, tasks, waypoints and targets; a reaction loaded on an actor ("at half health, yield") | The AI, once | Before it is needed | No |
| **The game's own** | Combat moves and damage; counting kills; arriving at a waypoint; paying rewards; saving | The game engine | Always | No |

```mermaid
flowchart LR
    subgraph live["Live: AI in the loop"]
        say["NPC lines"]
        cue["Attack, stand down, flee"]
        narr["Narration"]
    end
    subgraph authored["Authored once by the AI, then run by the game"]
        quest["Chronicle quest:<br/>texts, tasks, waypoints"]
        react["Loaded reactions"]
    end
    subgraph own["The game's own"]
        fight["Combat"]
        track["Task tracking, waypoints"]
        reward["Rewards, saving"]
    end
    plan["The AI's brief"] --> quest
    plan --> say
    quest --> track
    react --> fight
    cue --> fight
    track --> reward
```

### What the server allows at all: the ruleset

Before any mode, one choice for the whole server says what it allows at all, for everyone: its
agents, the people who run it and the programs connected to it. That is the **ruleset**
(`packages/core/ruleset.ts`, issue #322; the design is
[rulesets-and-agents.md](../proposals/rulesets-and-agents.md#4-the-ruleset)):

The profiles are by the kind of server, and each switch is decided by who a call affects (issue #511):

- **Official**: a server run as the original official servers were. What a character has comes from
  playing: nobody is given anything because they asked, the people who run the server included, and a
  change for everyone (an arc, a world change, a headline) is the team's. For a game without the
  character builder: a frog would hand out what nobody here gives.
- **Personal**: one to five friends with no rules. The Game master does what anyone asks, for
  themselves, for another player or for everyone, with no reward caps or budgets (the owner's decisions
  in #426 and #511: a server where nothing is at stake). Everything given is still recorded and can be
  undone.
- **Testing**: a test server. Every player may ask for themselves, with no caps; a request that touches
  another player or everyone requires game admin status. A tell name's character list grants access
  to that name. The Developer key changes test characters only.
- **Custom**: each switch chosen.

| Switch | Official | Personal | Testing |
|---|---|---|---|
| `forSelf` | `nobody` | `everyone` | `everyone` |
| `forOthers` | `nobody` | `everyone` | `team` |
| `forWorld` | `team` | `everyone` | `team` |
| `askedGifts` | `never` | `yes` | `yes` |
| `byHand` | `held` | `free` | `free` |
| `adminLevel` | `no` | `yes` | `yes` |
| `agentGives` | `earned` | `anything` | `anything` |
| `caps` | `held` | `off` | `off` |
| `code` | `test` | `on` | `test` |
| `rehearsals` | `off` | `on` | `on` |
| `testList` | `held` | `free` | `free` |

Two things hold under every profile (`ALWAYS_HELD`): a change to a protected character that someone
else asked for, or that an agent made with nobody asking, waits for a person (below); and everything
given is recorded. A saved name outside the four profiles falls back to the configured profile, or
Official if none is valid. The character builder
(a game started with it on hands out what a player picks) fits a profile where every player may ask for
themselves and gifts are given when asked (`builderFits`): Home says so in its line about the builder,
and each card of the Rules page says which game it fits.

**A protected character** (`protectedCharacters` in the settings) is guarded against others, not
against itself (#511). A change to it that another player asked for, or that an agent made in a turn
nobody asked for (the game or the clock started it, or a call with no turn), waits for a person, under
every profile. What it asks for itself, in a turn its own tell started, is decided by `forSelf` as
anyone's is: on a personal server the admin player plays the stories and receives the quests. Who
asked comes from the game's tell, held by the service for the turn (`ownRequest` in
`packages/core/approvals.ts`), never from a call's arguments; each driver's guard asks it
(`guardProtected` on SWG-Source, `guard` on Core3).

Eleven switches: what a player may ask for themselves (`forSelf`), what a player may ask that touches
another player (`forOthers`), what a player may ask that touches everyone (`forWorld`), gifts given
because someone asked, a person's grant, names for the team alone (`adminLevel`), what an agent may
give, the reward caps and budgets (`caps`), what the Developer key may change (`code`), rehearsing a
draft in game, and who may be put on the test list. Official sets each to its strictest value and
Personal each to its loosest. The first three replaced the Sandbox's switch `sandbox`, whose
value store migration 47 writes as `forSelf`'s: see [One Game master](#one-game-master-510). Every value carries one short phrase, what it allows
or what it refuses (`allows`, `refuses` in `packages/core/ruleset.ts`): the Rules page draws each
profile's card and each switch's values from them, a tick or a cross, and writes none of its own.

How it is held:

- **Kept** as rows of the store's `setting` table: `ruleset`, and under Custom `ruleset.<switch>`,
  each with who saved it and when. Until a person saves one, the configuration's stands
  (`SWG_MCP_RULESET`, or `ruleset` and `rules` in the settings file); with neither, Official.
- **Read on every call that asks** (`rulesetNow` in `packages/core/ruleset-now.ts`). When the store
  cannot be read, Official stands.
- **Changed by a person only**, on the Rules page, through `POST /api/ruleset`. No tool offers it to
  an agent. A change that loosens the server (a looser profile, or a switch toward a looser value) asks for
  the web application's password again (`packages/web/again.ts`); an open deployment refuses it and
  says to set the configuration, then take back what was saved with "Use the configuration", which is
  never asked, as a mode's policy taken back is not. A change toward Official asks nothing. Each
  change is a line in the activity log (tool `ruleset`, client `web`) with what it set.
- **Held where each boundary already is**: each switch says on the Rules page where the service holds
  it. A switch whose part is not built yet is saved and shown, and the page says it is not held by
  this version yet: the Sandbox's switch and the admin level until #324, rehearsals until #334.

### Custom also chooses each agent's tools

A role gives an agent its tools (`tools` in the driver's `roles.ts`). Under the Custom profile a person can take
single tools away from an agent, and give them back (issue #427): Support without `logs`, a Game Master that
places nothing in the world. Only whole tools, only per agent, and only under Custom: Official, Personal and
Testing give every agent its role's whole list. The rules are `packages/core/agent-tools.ts`, the store's side
`packages/core/agent-tools-now.ts`; both drivers get it through `roleView` in `packages/core/roles.ts`.

- **Kept** as one row of the store's `setting` table for each agent, `agent.tools.off.<mode>`: a JSON list of the
  tool names that are **switched off**, with who saved it and when. What is stored is what is taken away, never
  what is given, so no row can give an agent a tool outside its role: such a name is refused when it is saved
  (`planTools`) and ignored when it is read (`toolsOff`), and a tool a later version adds to a role is on until a
  person switches it off. No store migration: the table is the ruleset's.
- **Read on every request and every call** (`toolsOffNow`), so a change holds from the agent's next call with no
  restart, and it survives one. Under any profile but Custom the rows are kept and not read: choosing Custom again
  brings the choice back, and the Rules page says how many tools that would take away.
- **Held twice, by the service.** A tool that is off is not offered: it is in neither the list a client is given
  nor "Your tools are …" (`offered` of the role's view, read by `serveHttp` for each request and by the turn desk
  for each turn). And a call to it is refused in the view's `limits`, before the approval policy, with a sentence:
  "the tool grant is switched off for this agent on this server (Rules). Nothing was done, and it is not kept for
  approval". That one place covers a client with an old list, a call parked before the change and approved after
  it (`mode-approvals.ts` runs it through the role's view), and a support ticket's plan: refused when it is
  written, and stopped at that call when it was written before (`callProblem` and `act` in
  `drivers/swg-source/tickets.ts`). The role's own prompt and the guides may still name the tool; the agent is
  told that what is not in its list does not exist for it.
- **When the rows cannot be read** (the store does not answer), every call of an agent whose tools are chosen is
  refused, and its list is told whole: nothing runs on a guess of what a person took away.
- **Whose tools are chosen** (`narrowed`): the agents a page lists whose role names its tools. Not the Developer
  key, which holds every tool (the ruleset's `code` switch is what holds it). The words-only part of the Game
  Master (the narrator role, #326) follows the Game Master's row.
- **What cannot be switched off** is decided in code (`mustStay`) and shown on the page with its reason: the
  `ticket` tool of an agent that changes the game only through a ticket, and an agent's own words to a player (its
  `free` tools: Support's `tell`).
- **Changed by a person only**, on the Rules page, through `POST /api/agent-tools/<mode>` with the tools to switch
  on and off. Switching off asks nothing. Switching back on loosens the server: the password is asked again, and
  an open deployment refuses it with what to set instead. Choosing another profile while a tool is off gives it
  back, so it asks too; "Use the configuration" is never asked, as for the switches. Each change is a line in the
  activity log (tool `agent_tools`, client `web`): "Support: switched off grant. It has 19 of 20 tools".
- **What each tool is** (the headings of an agent's list: Reads, Messages to players, Gifts, Changes to a
  character, World changes, Stories and quests, Tickets and notes, Writing, Code and commands) is said by the
  service (`groupOf`): a gift by the driver's `gives`, a read by its `changes`, the rest by the driver's
  `TOOL_GROUP`; a tool an agent may only read with (QA's `story`, the news for all but the Game Master) is a
  read in that agent's list. A page draws the headings it is sent and names none of its own.

### Who can reach the web application: password, private, open

Nine controls of the web application could open the server to whoever reaches the page (`packages/web/again.ts`):
a Developer or Tester key, a mode that acts with nobody asked, a prompt version made live, a looser ruleset, a tool
switched back on for an agent (#427), a
test character the ruleset holds, a grant by hand the ruleset held, the audit report, a provider's key or address.
What happens to each depends on how the web application is reached, which the person who runs the service sets
in its environment and nothing else can change (#386):

```mermaid
flowchart TD
    ask["A request for one of the nine"] --> pw{"SWG_MCP_WEB_PASSWORD set?"}
    pw -- yes --> given{"The password in the request?"}
    given -- "yes, the right one" --> go["It goes on"]
    given -- "no, or a wrong one" --> again["403, again: the page asks for it"]
    pw -- no --> priv{"SWG_MCP_WEB=private?"}
    priv -- yes --> json{"Sent as JSON?"}
    json -- yes --> go
    json -- "no: another web site could send it" --> refused["403: only from this application's own page"]
    priv -- "no: open" --> open["403, open: what to set instead"]
```

#### A form picks a name from the same lookups

Nobody types one of these names into a form. `GET /api/catalog?kind=<kind>&q=<text>&limit=<n>` answers
rows of `{ id, label, detail? }`: the id is what is saved, the label is the game's own name where a
table has one (an item) and the id made readable otherwise, and the detail is a short second line (a
creature's level and planet). The rules are `packages/core/catalog.ts`, the reading is
`drivers/swg-source/lookup.ts`, and one component draws it
(`apps/web/src/components/catalog-select.tsx`).

| Kind | What it lists | How a form shows it |
|---|---|---|
| `creature`, `item`, `buff`, `skill`, `relic` | The table of the names check, searched in the cluster container | Search as you type |
| `template`, `prop`, `lair`, `quest` | The files of a folder of the game's data, listed once and kept for a day | Search as you type |
| `xp`, `mood` | A short list the game defines; read from the game when it answers (`xp`), else the list shipped with the service (`packages/core/game-lists.generated.ts`) | A plain select |

`&id=<name>` in place of `q` asks about one name and saves nothing: `known` with its row, `unknown`
with close names, or `unchecked` with the reason. It is the same `names.check` a save runs, so a page or
a tool that wants to check a name before anything is saved asks this.

When the game is not answering, the route says so in `problem` and gives no rows. The field then takes
the name typed, shows "Not checked", and the save checks it when the game is back. The answer is never
an empty list that looks like "the game has none".

A field of a tool's schema says which kind it takes in its description, where an agent reads it too:
`(catalog kind=creature)`. The Tools page and the story's steps then draw the select with no code for
that field. The agent's `catalog` tool lists the same kinds.

| Question | Answer |
|---|---|
| Where is it set? | `SWG_MCP_WEB` (`open` or `private`) or `SWG_MCP_WEB_PASSWORD` on the service, read once at start (`webEnv`, `packages/web/api.ts`); `createWeb` takes `declaredPrivate`. No route, page, tool or store row sets or reads it |
| Both a password and `private`? | The service does not start, and says to choose one |
| What survives a restart? | Nothing is kept: the state is the environment's at each start. Sessions behind a password are in memory and end with the process |
| What does `private` not change? | `/mcp` needs a key in every state; a saved provider key is never shown; behind a password nothing changes |
| What can the pages tell? | `GET /api/me`, `/api/setup`, `/api/ruleset` and `/api/agents` answer `access` (`password`, `private` or `open`); Settings shows it, the setup explains the three |

### A request from another web site

A page on any web site can make the owner's browser send a POST to the web application's address
without asking it first: as `text/plain`, as a form, or with no content type. The browser keeps the
answer from that page, but the request has run. So every request that changes something (any method
but GET and HEAD) is refused before any route runs, in every access state (#415), unless it comes
from the web application's own page as JSON. The rule is `crossSite` in `packages/core/same-origin.ts`;
the router asks it (`serveHttp` in `packages/core/mcp.ts`) for every path but `/mcp` and the paths that
take a key of their own on every request (`keyed`: the runner's `/runner`), so a new route of the data
API cannot forget it. The Studio service holds the same rule for its routes under `/studio`
(`apps/studio/src/studio/same_origin.py`), with the three routes that take the service's key as its
exceptions.

```mermaid
flowchart TD
    req["A request to the service or the Studio service"] --> read{"GET or HEAD?"}
    read -- yes --> route["The route runs"]
    read -- no --> keyed{"/mcp, or a path with a key of its own?"}
    keyed -- yes --> key["The route checks its key"]
    keyed -- no --> site{"Sec-Fetch-Site sent?"}
    site -- "same-origin or none" --> type{"content-type application/json?"}
    site -- "cross-site or same-site" --> refused["403: only from this application's own page"]
    site -- "not sent" --> origin{"Origin sent and not this host?"}
    origin -- yes --> refused
    origin -- no --> type
    type -- yes --> route
    type -- no --> refused
```

A browser sends JSON, or any request with an `Authorization` header, to another origin only after a
preflight, which the service never answers yes to (it sends no CORS header). A program, not a browser
(the Studio service asking `/api/again`, curl), sends no `Origin` and goes on as JSON. A read is never refused
here: another site cannot read its answer, and the data API's answers carry
`Cross-Origin-Resource-Policy: same-origin` and `X-Content-Type-Options: nosniff`, so no tag of
another page reads one either. No GET of the data API or the Studio service changes anything or answers a
key. A DNS rebinding attack or a program on the network is not stopped by this rule.

| Question | Answer |
|---|---|
| Where is it decided? | `crossSite` (`packages/core/same-origin.ts`), asked by the router before any route; `SameOriginOnly` in the Studio service |
| Which paths are the exceptions? | `/mcp` and `keyed` (`/runner`) on the service; `KEYED_PATHS` (`/studio/voice`, `/studio/news`, `/studio/scenarios/turns`) on the Studio service. Each checks a key on every request |
| What survives a restart? | Nothing is kept: the rule is code |
| How is it tested? | `packages/web/cross-site.test.ts` reads every route of `packages/web/api.ts` from its source; `apps/studio/tests/test_same_origin.py` reads the Studio service's routes from its OpenAPI description. A new route is in both by itself |

### Who may reach it: the address list

The service cannot know who connects to its port. On a shared host, the network, a VPN, and every
container and VM on the host may connect; under `private` each would be the owner. `SWG_MCP_WEB_ALLOW`
lists the client addresses the web application is served to (#419). The rule is `createReach` in
`packages/core/reach.ts`, asked by the router (`serveHttp`) before any route and before #415's guard,
for every path but `/mcp`, `/healthz` and `keyed`.

```mermaid
flowchart TD
    req["A request to the pages, /api or /studio"] --> web{"Through the web container?"}
    web -- "pages and /studio" --> fa["Caddy asks the service: GET /api/reach (forward_auth)"]
    web -- "/api" --> core["The service"]
    fa --> core
    web -- "no: the service's own port" --> core
    core --> peer{"Is the peer one of SWG_MCP_WEB_PROXIES?"}
    peer -- yes --> fwd["Judge the rightmost X-Forwarded-For, which Caddy wrote; none: the proxy's own call goes on"]
    peer -- no --> hdr{"Does it carry X-Forwarded-For?"}
    hdr -- yes --> refused["403: not served through it"]
    hdr -- no --> own["Judge the peer's own address"]
    fwd --> list{"On SWG_MCP_WEB_ALLOW?"}
    own --> list
    list -- yes --> go["The route runs"]
    list -- no --> notserved["403: not served to this address"]
```

| Question | Answer |
|---|---|
| Where is it set? | `SWG_MCP_WEB_ALLOW` and `SWG_MCP_WEB_PROXIES` on the service, read once at start (`webEnv`). A bad entry, or a list with no proxies named (`none` for none), stops the start |
| Which proxies' header is read? | Only the named containers' addresses, resolved on the stack's network and kept for 10 s. A name that does not resolve is trusted for nothing and logged once |
| What survives a restart? | Nothing is kept: the list and the resolved names are read again |
| What is not covered? | `/mcp` (keys), `/healthz`, `/runner` (key), and in the web container `/healthz/web` and `/studio/health` |
| What do the pages see? | `/api/me` and `/api/setup` answer `reach`: the list (`null`: none) and the address this request was judged by. Settings and the setup show both, and under `private` with no list a warning |
| Why does `private` not require it? | Docker shows the host's own browser and another container reaching a published port as the same gateway address, also when the port is published on loopback only: a list cannot tell them apart there, and requiring one would make an honest single-machine install list the gateway, which admits both. So the service warns, at start and on both pages |

What the switches of #323 do, and where. "Earned" is what the game's own systems pay for something
done: a quest's own reward (a chronicle's or a playable story's, paid by the story runner), an arc's
payout, a ticket's one quest item. Nothing else is given by an agent under Official.

| Switch | Held in | Under its strict value |
|---|---|---|
| Gifts given because someone asked | `refusal` (`packages/core/roles.ts`), before the approval policy, for a call the driver's `gives` names (`grant`, on both drivers) | A call in a player's turn (`asker` set) is refused, not parked, unless it is a call of a ticket's approved plan |
| What an agent may give | The same place | Any agent's own giving call is refused unless it is a call of a ticket's approved plan. A quest's own reward, an arc's payout and the story runner's payment are not calls of `grant` by an agent, and stay held to the table and the budgets. QA gives to test characters only, who are exempt; the developer's grant is a grant by hand |
| A person's grant | `holdToBudget` (`packages/core/gifts.ts`), for the operator and the Developer key | A grant to a character not on the test list is parked (role `operator` for a person's). Approving it asks for the password again (`packages/web/api.ts`), and its run is held to the reward table and the character's day again: over them it is refused, never approvable. An open deployment cannot approve one |
| What the Developer key may change (`code`) | The developer's `limits` and its policy, in `withModeApprovals` (`packages/core/mode-approvals.ts`) | A change that names a character not on the test list is refused; a change that names nobody waits for a person; the developer's `none` is read as `risky` |
| Who may be put on the test list | The data API's route of a mode (`testListChange` in `packages/core/modes.ts`) | Adding a character asks for the password again. Every change of the list, under any ruleset, is a line in the activity log (tool `test_list`), which the audit report (#333) reads |

```mermaid
flowchart TD
    call["A call that gives"] --> who{"Who makes it?"}
    who -- "an agent in a player's turn" --> askedSw{"Gifts given because<br/>someone asked"}
    askedSw -- never --> refusedA["Refused, not parked"]
    askedSw -- yes --> earnedSw
    who -- "an agent outside a turn" --> earnedSw{"What an agent may give"}
    earnedSw -- "only what was earned" --> planQ{"A call of a ticket's<br/>approved plan?"}
    planQ -- no --> refusedE["Refused, not parked"]
    planQ -- yes --> budget["Held to the table and the budgets"]
    earnedSw -- anything --> budget
    who -- "a person, or the Developer key" --> handSw{"A person's grant"}
    handSw -- free --> budget
    handSw -- held --> testQ{"On the test list?"}
    testQ -- yes --> budget
    testQ -- no --> parked["Parked: approving asks the password again"]
    parked --> againQ{"Inside the table and the budgets?"}
    againQ -- yes --> given["Given, recorded with its approval"]
    againQ -- no --> refusedH["Refused, not approvable"]
```

Not in scope, and said plainly: the owner still holds the game's database and the game's own admin
commands. The ruleset keeps the game master from being the route; what goes round it is found by the
audit report (#333), not prevented.
- **A running server's upgrade** (store migration 35) writes Custom with every switch as the server
  behaved before rulesets: the Sandbox for the team, gifts when asked, a person's grant free, the
  admin level counts, anything an agent's tools give, code on, rehearsals off, the test list as any
  setting. It is written only into a store that holds something already; a fresh store gets no row,
  reads as Official, and a person chooses.
- **A removed profile** (`relaxed` or `developer`, #511) is ignored. Migration 43 performs no
  settings rewrite. If the saved profile is unknown, the configured profile applies, or Official
  if the configuration has no valid profile. The service names the unknown value in its startup
  log. Choosing a profile on the Rules page saves a valid profile.
- **The reward caps and budgets** (`caps`) are asked by every place that cuts, parks or refuses for a
  size (`capsHeld`): the gift keeper's reward table and budgets (`holdToBudget`), the cap of credits and
  of objects in one grant, a plan's reward checks at its draft, an arc's budget at its approval, its
  start and its payout, and a payout's cut to the reward table. Off, each of them lets the gift through
  as written and the gift is recorded as any other; the Approvals page lists none of them as waiting.

```mermaid
stateDiagram-v2
    [*] --> Unset: a new installation
    [*] --> AsBefore: a running server is upgraded
    Unset --> Official: a person, or the configuration
    [*] --> Unset: a saved or configured profile that is gone (relaxed, developer)
    Unset --> Personal: a person with the password, or the configuration
    Unset --> Testing: a person with the password, or the configuration
    Unset --> Custom: a person, or the configuration
    AsBefore --> Custom: it is Custom, every switch as the server behaved
    Official --> Personal: a person, password asked again
    Official --> Testing: a person, password asked again
    Official --> Custom: a person
    Personal --> Official: a person
    Personal --> Testing: a person
    Personal --> Custom: a person
    Testing --> Official: a person
    Testing --> Personal: a person, password asked again
    Testing --> Custom: a person
    Custom --> Official: a person
    Custom --> Personal: a person, password asked again when it loosens a switch
    Custom --> Testing: a person, password asked again when it loosens a switch
    Custom --> Custom: a switch changed, password asked again when it loosens
```

| What survives | Where | A restart of the service | A restart of the game |
|---|---|---|---|
| The ruleset and Custom's switches | Table `setting`, `ruleset` and `ruleset.<switch>` | Yes: read again on the next call | Yes: nothing of it is in the game |
| Who changed it, and when | `setting.saved_by`, `setting.updated`; the activity log's row | Yes | Yes |
| The configuration's fallback | `SWG_MCP_RULESET`, the settings file's `ruleset` and `rules` | Yes: read at start | Yes |

### Who may do what: the modes

The table above says who decides the content. The modes say which agent may do how much, to whom,
and with whose yes. A mode is a **role**, and a role is four things, each of them code in the
game master service (`drivers/swg-source/roles.ts`) and none of them a sentence in a prompt:

| Part of a role | What it is | Where it is enforced |
|---|---|---|
| Its **tools** | The tools the agent is told about. Any other tool does not exist for it | The view of the server its token opens (`roleOptions`) |
| Its **limits** | What it may never do with a tool it holds: support never gives credits; QA never runs destructive code | `refusal`, asked by `runTool` before anything else. A call it refuses is not parked, and a call a person approved is asked again when it runs. In words, each limit of a role says which it is (#468): `never(…)`, a refusal, or `within(…)`, a bound it works inside (what it does, who for, what waits for a person). The agent is told all of them in the role's order; the Agents page draws a cross beside the first kind and a tick beside the second, from the kind and never from the words |
| Its **approval policy** | What of its calls waits for a person: nothing, the risky ones, or every change | `runTool`, from the policy as it stands in the store at that moment |
| **Who it may act on** | Anyone, the test characters only, nobody, or the one who asked (`asker`: the player a turn's token names) | The same `refusal`: one rule for every tool, read from the arguments that name a character (`player`, `to`, `target`) |

| Mode | For | Tools | Limits | Waits for a person | Acts on |
|---|---|---|---|---|---|
| **Developer** (the main token) | The owner alone, on their own server | Everything, with `eval`, `sql`, `console`, `restart` | None | Nothing | Anyone |
| **QA** | Developers and testers | Every read; the tools that change a character; `qatool`; `eval` in read and change modes | A change must name a test character | Nothing | Test characters only: a change to anyone else is refused, not parked |
| **Support** | Any player with a problem | The ticket (`ticket`); reads of a player's state; move, heal, revive, unfreeze; grant, complete or clear a quest; advance a quest step; give a quest item back; `tell` | Never credits, skills, experience or an item that is not a quest item, whatever is approved. No change outside a ticket's approved plan | The plan of a ticket, as a whole ([A support ticket](#a-support-ticket)). Its `tell` to the player waits for nobody | Any player, through a ticket whose plan was approved |
| **Game master on Core3** (id `staff`, the Sandbox's before #510) | The team, by a name for the team: Core3 has no story agent | Reads; warp and revive; grant; spawn | Every change is a request (`CLASSES` in `drivers/core3/roles.ts`): only in a turn a tell of the team started, held by `forSelf` | The risky actions, and its own policy | The one who asked |
| **Game master** | Every player and the team, by one name in game (`gm` on a new server): what they ask for and their stories (#510) | Stories, scenes, actors, chronicles, props, narration, arcs, the world, the lore, the catalog, history, events; and the requests: move, heal, revive, clear buffs, a waypoint; grant, spawn, collection, badge, faction, quest, lots; `tell` | No code, database, console, restart or backup; never kill, freeze or strip skills. Every call has a class (`CLASSES` in the driver's `roles.ts`); a request only in a turn a player's tell started, naming a character; every call of a turn held by who it touches: the one who asked (`forSelf`), another player (`forOthers`), everyone (`forWorld`), and refused with the rule named | The risky actions: a protected character, a large reward, an arc, the world | The one who asked, another player or everyone, as the Rules allow; any player as story |
| **Writer** (id `author`) | The people who write the world, in the web application only: the Writers' room chat and its writing jobs. No name in game is bound to it (#327) | The lore, drafts, the catalog | Drafts only | Nothing it can do is risky | Nobody |
| **Narrator** (on no list: the words-only part of the Game Master, #326) | A player who asks where they stand, through a Game Master name set to start words only | The lore, history, stories as reads and notes, narration | Words only | The risky actions | Any player, with words |

A character's voice (a placed character that answers by itself) is not a mode: it is a model with
no token and no tools, asked for one line.

On the pages, these modes are a ruleset for the whole server (Official, Personal, Testing, Custom) and
the agents of two pages (#510): **In-game agents**, the Game master and Support, which players reach by a
tell, and **External agents**, the Writer, which works in the web application (coding agents and test
runners connect with a key, on Connect a coding agent); the role ids above stay in
tokens, the log and the approvals. The decision, each switch and where it is held, and the upgrade
of a running server are in [rulesets-and-agents.md](../proposals/rulesets-and-agents.md).

**Which message reaches which mode.** The mode is the token an agent's calls carry. A player's
message reaches the mode of the name it was sent to, decided by the service from the Agents page and
what the game says about the sender ([a tell's way in](#a-tells-way-in)):

```mermaid
flowchart LR
    player["A character in game<br/>/tell Holocron ..."]
    person["A person in the<br/>web application"]
    studiochat["A person in the Writers' room"]
    coder["The owner's coding agent<br/>or a test runner, over MCP"]
    subgraph routing["Game master service: the names"]
        allow["access, lowest admin level:<br/>may this character use the name?"]
        bound["The name's mode:<br/>one the runner can answer,<br/>never developer or QA"]
    end
    subgraph agents["Agents"]
        turn["A turn of the runner<br/>a token for this turn and this player"]
        authoragent["Authoring agent<br/>author token"]
        keyed["Developer or QA key"]
    end
    subgraph service["Game master service"]
        view["The token's view:<br/>its tools"]
        limits["Its limits, and<br/>who it may act on"]
        policy["Its approval policy"]
        tool["The tool, and its guards"]
    end
    player --> allow
    allow -- "refused" --> drop["Not passed on"]
    allow --> bound --> turn
    studiochat --> authoragent
    coder --> keyed
    turn & authoragent & keyed --> view --> limits
    limits -- "outside the role" --> refused["Refused: not parked"]
    limits --> policy
    policy -- "waits" --> approvals["Approvals page"]
    policy --> tool
    person -- "approves" --> approvals --> limits
    person -- "acts as operator" --> tool
```

| Question | Answer |
|---|---|
| What stops a player's tell from reaching an agent with `eval`, `sql`, `grant` or `restart`? | Two things, each enough alone to refuse: no name can be bound to a mode that holds them (`checkName`: only a mode the runner can answer, and a mode with every tool never for everyone), and a turn's token opens only its name's mode, for the player who asked. The developer's and QA's keys are given to programs the owner runs, which no tell reaches |
| Can a person's approval get a call past a role's limits? | No. An approved call is run through the asker's role, and the limits are asked again. Support's grant of credits fails when run, as it does when asked |
| How does support give back a quest item without becoming a shop? | `grant` in that role takes one `static_item` or `template` that a ground quest's task puts into the inventory or asks the player to hand in, as the game's own task tables say (`datatables/questtask/quest`; a reward or an object found in the world is not one: `drivers/swg-source/quest-items.ts`, [the note](../knowledge/a-quest-item-is-what-a-task-gives.md)), one at a time, and only as a call of a ticket's plan, which waits for a person who sees what the agent read and why it proposes this. Which items a quest gives the agent reads with `catalog kind=quest_item`, by the quest's name or its journal title. Whether this player lost it is for the agent to show by reading, and for the person to judge |
| Where are the policy of a mode and the test characters kept? | In the store's `setting` table once a person saves them (a policy on the agent's tab of the Agents page, or on Connect a coding agent for the Tester and Developer keys; the test list on the Rules page); until then the settings file's value stands, and after it the mode's own. They are read from the store for every call |
| What survives a restart of the game master service? | What was saved on the Agents page: it is in the database. What comes from the environment and the settings file is read again at start. A call that waits for approval still waits, and runs under the policy and limits that hold when it is approved |
| What survives a restart of the game? | All of it: none of this is in the game |
| What if the store cannot be read when a call arrives? | The strictest policy stands for that call (every change waits), and no character counts as a test character |
| What changed for a server set up before the modes? | Old token variables, settings and parked calls still work for one release under the new roles ([names from before](../mcp-server.md#modes)). The main token no longer waits for approval by default |

### Who an agent is: one for each mode, with a switch

A mode says what a kind of agent may do. It does not say which agent did it, or let one be stopped
alone. So an agent is a record of its own (`packages/core/agents.ts`, the store's `agent` table):
an id, a name, one mode, a switch, at most one connection key (kept as its SHA-256), when it was
added, when it was last used.

**The product defines its agents.** `DEFINED_AGENTS` holds one for each mode: Game master,
Support (on Core3 the Game master is the mode `staff`), Writer, the Reviewer (kept, and shown as the button Review feedback on the Feedback
page, #327), QA, Developer, and the Narrator, which is kept and never
listed (#326, [below](#a-game-master-name-that-starts-words-only)), each with what it is for and where
it runs. A server gets those whose mode it has, made in the store when the service starts; nobody
adds one. Every agent runs **here**: the runner's turns, the Writer and the review job, in
the Studio service ([where the agents run](../proposals/agents-inside.md)). QA and the Developer
are the two that are programs a person runs, a test runner or a coding agent, which connect to
`/mcp` with a key. The runner runs a mode's turn as that mode's agent, and only while it is on. A
key a person made on the Agents page for an agent that runs here (before it did) still opens it
until a person takes it away there.

**The keys of the configuration belong to their mode's agent.** `SWG_MCP_TOKEN` is the Developer's,
`SWG_MCP_TOKEN_<MODE>` that mode's agent's: a call made with one is recorded under that agent, and
is refused while the agent is off. Agents a person made by hand on an earlier version keep their
key; they have a switch too and are withdrawn rather than disconnected.

| Layer | What it does for agents |
|---|---|
| Web application, the Agents page | Each defined agent that runs here as a tab: what it is for, its last use, how a program could still connect as it. A person switches it off or on with the switch in its header, or takes away a key made before. Agents made by hand are on Connect a coding agent, with a switch and Withdraw |
| Web application, Connect a coding agent | The two agents a program outside connects as, shown as keys (#332): the **Tester key** (`qa`) and the **Developer key** (`developer`), each with what it may do, what the ruleset makes of it, its last use, and the loop of an automated test. A person makes a key (shown once, with the configuration for a harness; the Developer key only after a warning), makes a new one, takes it away, or switches it off. Making either asks for the password again, and an open deployment is refused one (#277) |
| Data API (`packages/web/api.ts`) | `GET /api/agents`; `POST /api/agents/<id>/on`, `/off`, `/connect`, `/disconnect`, `/withdraw`. All but the first are the operator's actions (`SWG_MCP_WEB_ACTIONS`). `connect` for the developer or QA asks for the web password again, and with none is refused (#277). The answer to `connect` is the only answer that ever holds a key. Nothing adds an agent |
| Agents (`packages/core/agents.ts`) | Makes the defined agents, makes a key (`swgm_` and 32 random bytes) and keeps its hash, finds the agent a key belongs to and the defined agent of a mode, remembers them in memory and forgets them on every change |
| MCP endpoint (`packages/core/mcp.ts`) | Decides which view a request's token opens, refuses an agent that is off (403), and carries the agent with every call it makes |
| Store, migrations 14 and 18 | The `agent` table, and an `agent` column on the activity log, the approvals and the gifts (14); `defined`, `off`, `off_by` on `agent` (18). An agent with no key keeps `none:<id>` as its hash, which no token matches |

How a request's token is checked, for every request (the endpoint has no sessions):

```mermaid
flowchart TD
    req["A request to /mcp<br/>Authorization: Bearer token"] --> env{"Is it a token of the<br/>server's configuration?<br/>(SWG_MCP_TOKEN, SWG_MCP_TOKEN_MODE)"}
    env -- yes --> mode["That mode's view"]
    mode --> own{"The mode's defined agent,<br/>from the remembered agents"}
    own -- "it is off" --> off["403: the agent is switched off"]
    own -- "it is on" --> view1["The mode's view, and that agent<br/>on every call of this request"]
    own -. "the store cannot be read" .-> view0["The mode's view, with no agent:<br/>the configuration's keys do not depend on the store"]
    env -- no --> pre{"Does it begin<br/>with swgm_ ?"}
    pre -- no --> no["401"]
    pre -- yes --> known{"Are the agents<br/>remembered?"}
    known -- no --> load["Read from the store: every agent<br/>that is not withdrawn and has a key,<br/>with its hash and its switch"]
    load --> cmp
    known -- yes --> cmp["SHA-256 of the token, compared<br/>with every agent's hash<br/>in constant time"]
    cmp -- none matches --> no
    cmp -- "one matches, and it is off" --> off
    cmp -- "one matches, and it is on" --> view2["The view of that agent's mode,<br/>and the agent's id and name<br/>on every call of this request"]
    load -. the store cannot be read .-> no
```

A key is 256 random bits, so its hash is a plain SHA-256: there is nothing to guess, and nothing to
slow down.

What a call carries, once its token named an agent (`runTool` in `mcp.ts`):

| Record | What names the agent | Read back as |
|---|---|---|
| Activity log (`tool_call.agent`) | The agent's id | The id and the agent's name as it is now; the Agent activity page filters by agent |
| Approval (`approval.agent`) | The id of the agent that asked | "Asked by" on the Approvals page: the name, the mode, the client's own name; and whether that agent has been withdrawn since |
| Gift (`gift.agent`) | The id of the agent that gave | The Given page's "by agent" totals and the agent's budget for the day |

The agent's budget for a day ([Budgets](#budgets)) is counted by agent: two agents in one mode have
a day each, and a mode's key of the configuration counts as its defined agent. A call that names no
agent (the store could not be read) counts as the mode's and the client's own name. A call a
person approved runs as the agent that asked, and is counted as its.

```mermaid
stateDiagram-v2
    [*] --> On: the service starts and defines the agent
    On --> On: a person connects a program (the key is shown once), makes a new key, or takes the key away
    On --> Off: a person switches it off
    Off --> On: a person switches it on
    Off --> Off: every request of it is refused (403)
    On --> Withdrawn: only an agent made by hand, which a person withdraws
    Withdrawn --> [*]: it stays in the list, so the log still names it
```

| Question | Answer |
|---|---|
| Where is a key kept? | Nowhere. The service makes it, answers with it once, and keeps its SHA-256. No page, no API answer and no row holds the key, and the hash is never sent to a browser |
| What if a key is lost? | Make a new one on Connect a coding agent: the old one stops working at once. There is no way to read a key back |
| How fast is a switched-off agent refused? | At the next request. Switching writes the row and forgets the remembered agents in the same call; the next request reads the store |
| What about what an agent asked for and still waits, when it is switched off? | It stays on the Approvals page and can be approved: a person's yes runs it as that agent. Only a withdrawn agent's waiting calls cannot be approved |
| What survives a restart of the game master service? | Every agent, its switch and its key's hash: they are rows in the store. The remembered copy is read again at the first request. The defined agents are not made twice |
| What survives a restart of the game? | All of it: none of this is in the game |
| What if the store cannot be read when a request arrives? | A key made here is refused (401) and the server's log says why. A key of the configuration still opens its mode, with no agent named and no switch asked |
| Can two processes share the agents? | The store, yes, and one agent is defined for each mode however many start together (a unique index on `defined`). The remembered copy is per process, so a second process would notice a switch only when it next reads. One instance serves one game server, and one process serves it |
| Can a key of the configuration be changed on the page? | No. It is changed in the configuration and the service restarted. Switching its agent off refuses it in the meantime |
| Does the Studio service use a key made here? | No: it runs here, with the author key of the configuration, which is also the secret the two services share and the key its stored API keys are encrypted with. Switching the Studio service author off stops its tools: the Writers' room chat cannot read the game or save drafts until it is on again |

## 5. Where state lives

| State | Where | Survives a game restart | Survives an MCP restart | Player away for days |
|---|---|---|---|---|
| A chronicle quest: texts, tasks, waypoints | A holocron object in the player's datapad, saved by the game in its database | Yes | Yes | Yes: it is in the journal when they return |
| Progress in a chronicle: current task, kill counts | Values on that same object | Yes | Yes | Yes: they resume at the same task |
| Completed chronicle and its reward | The game | Yes | Yes | Yes |
| Scene actors (the NPCs) | Game memory only; not saved, and they remove themselves after their minutes | **No** | Yes, while they live | **No** |
| Reactions loaded on an actor | On the actor | No | Yes | No |
| The game's events, and which scene events an agent has been given | The store, read from the event file with its place saved | Yes | Yes | Yes |
| The event file | A log file in the game's folder | Yes | Yes | Yes |
| The tells players sent to a name, each with what was decided about it; the names players can tell; where the reader of the inbox stands | The store (tables `tell`, `name`; the key `inbox_position`) | Yes | Yes: tells written meanwhile are read from the saved place | Yes |
| The runner's turns: each with its state, what started it (the tells it answers, or the event and its source), the reply or note, how it ended, its calls, tokens and cost; a name's switch "answered here" and its limits; the turn an approval was asked in | The store (table `turn`, columns of `name`, `tool_call` and `approval`, migrations 21 and 28). A turn's token only as a hash, while it runs | Yes | A running turn ends as interrupted; queued ones wait | Yes: a reply to an offline player is kept, not sent later |
| The inbox file | A log file in the game's folder, written by the chat server | Yes, unless the container is new | Yes | Yes |
| The change journal (what was done, for undo) | A file in the MCP state folder | Yes | Yes | Yes |
| The AI's brief and the log of a story | The store | Yes | Yes | Yes |
| The activity log: every tool call, its arguments and result | The store | Yes | Yes | Yes |
| An approval: a risky call that waits for a person, with its arguments, and how it ended | The store | Yes | Yes: it still waits | Yes, until it expires (24 hours by default) |
| A support ticket: the player's words, its timeline (what was verified with the reads, the plan, the calls made, the player's answer, the summary), how many of the plan's calls have run | The store (tables `ticket`, `ticket_entry`) | Yes | Yes: the agent carries on at the same call | Yes: it waits for their answer until someone closes it |
| A mode's approval policy and the test characters, once saved on the Agents page, Connect a coding agent or the Rules page | The store (table `setting`) | Yes | Yes | Yes |
| The ruleset and Custom's switches, with who saved them and when (a running server's upgrade wrote them as `upgrade`, migration 35) | The store (table `setting`, `ruleset` and `ruleset.<switch>`) | Yes | Yes | Yes |
| The agents: each one's name, mode, whether the product defines it, its switch, the hash of its key, last use, and whether it was withdrawn. The agent of the qa mode is named Tester, the Developer's Developer (migration 39 renamed the first from QA) | The store (table `agent`). Never the key | Yes | Yes: a key made before still opens its mode, an agent that is off stays refused | Yes |
| What the application's own model calls used: for each run of a job, the model, the tokens in and out, the time, whether it worked | The store (the Studio service's schema, table `model_call`). Never a prompt or a reply | Yes | Yes | Yes |
| An event's attendance: its run (open, closed, why it waits, the reward and rule fixed when it opened), and each character's time within reach of the herald, whether they said its word, and its account as a keyed hash (never the game's station id) | The store (tables `event_run`, `attendance`, migration 41; the hash's key in the key-value row `attendance:key`) | Yes: presences open when the game stopped are closed at the minute the game was last seen up, and counting goes on from the herald's next `near` | Yes | Yes: what they are owed waits as a payout until their next login |
| An event's herald | Game memory only; not saved (a world change `wh-…`) | **No**: placed again within a minute of the game being up, like any world change | Yes | Yes |
| What was given: every grant, quest reward and arc payout, and the rewards promised by quests not finished yet | The store (table `gift`) | Yes | Yes: the budgets count from it again at once | Yes: a promise waits with the quest |
| A reward with a choice not made yet: where it stands (waiting, open, closed, paying), when the quest completed, when its window was last opened, the pick being paid, the promise that holds it | The store (the key-value rows `chronicle:<id>`, and one row `reward-choice:<id>` for each choice not settled) | Yes: the window, which is in the game's memory only, opens again at the next login | Yes | Yes: it waits for their login, and lapses after 14 days |
| A story in play or waiting for login, and its remaining reward reservation | The store (`story_run` and `story_start`) | Yes: the journal and the runner keep their place | Yes: the approved plan version, original giver and reservation survive | Yes: a queued start is checked again at login and expires after seven days |
| The lore: content, its versions, its state and where each applies (`content.scope`, migration 32) | The store | Yes | Yes | Yes |
| Conversations with the authoring agent | The store (the Studio service's own schema) | Yes | Yes | Yes |
| The server's lessons, active and retired, and how many runs each was given to | The store (table `lesson`) | Yes | Yes | Yes |
| Notes about a player: one line each, for one character and one name, who wrote it and in which turn | The store (table `player_note`, migration 29) | Yes | Yes | Yes: kept until a person or the name's agent removes them |
| A player's kept conversation with a name: the runner's Strands snapshot (messages, summary, the last system prompt), as bytes under Strands' own key | The store (table `session_blob`, migration 30), written by the Studio service through `/runner/sessions/blob` | Yes | Yes: the next turn reads it | Yes, until the name's days without use (at most 30) |
| Feedback on tickets, stories, calls and the Writer's replies, with its copy of each | The store (table `feedback`) | Yes | Yes | Yes |
| The versions of each Studio job's prompt and each name's, and which is live | The store (table `prompt_version`; the live one is `setting` `prompt.live.<slot>`) | Yes | Yes | Yes |
| Which prompt version and which lessons each turn of the runner was given | The store (columns `turn.prompt` and `turn.lessons`, migration 27) | Yes | Yes | Yes, for the 30 days a turn is kept; feedback on it keeps a copy |
| What each turn was given for itself: its own part of the prompt as it was claimed (who asked, its limits, where they stood, a rehearsal running, the open tickets, the notes), cut at 8,000 characters | The store (column `turn.given`, migration 44), read only by `GET /api/turns/<n>` | Yes | Yes | Yes, as long as the turn (its name's days, at most 30); a turn claimed before migration 44 has none |
| Which prompt each run of a job used | The store (the Studio service's schema, `model_call.prompt`) | Yes | Yes | Yes |
| What the AI did not write down | The agent's conversation on the host | Yes | Yes | Only if the host keeps that conversation |
| An arc's run, its log, the ledger of who took part, and payouts owed | The store | Yes | Yes | Yes |
| An arc's place on the roadmap (armed by whom, why it waits, missed), the schedule's switch, how many at once, and the hold of Stop everything | The store (tables `arc_schedule`, `setting`) | Yes | Yes: what was due meanwhile is done at the first tick, late, or missed if its window closed | Yes: nothing starts by the schedule while the game does not answer |
| A world change: what it is, where, which arc and phase it belongs to | The store | Yes | Yes | Yes |
| Whether a server event is in force, and which window of one that comes back every year | Nowhere: computed from the entry's dates on each read (`inForce`, `packages/core/when.ts`). The one thing written is the state `ended` of an event that is over for good | Yes: an event that ended meanwhile is ended at the first tick | Yes | Yes |
| Whether a theme is in force; its switch (on or off, who, when) and the last turn the clock saw (in, out or ended, and why); how many themes at once on one planet | Its time is computed from the entry on each read (`themeForce`, `packages/core/when.ts`); the switch and the last turn are the store (table `theme_turn`, migration 45); how many at once is `setting` `themesAtOnce` (3 when not set; a running server with more than 3 approved themes was given their number by the upgrade, as `upgrade`) | Yes | Yes: a theme that turned while the service was down is one line in the activity, and its headline in the news, at the first tick; one whose time cannot come again is ended | Yes |
| Which of the game's holidays run | Game memory only (the list on Tatooine's planet object is not saved) | **No**: the game's own controller starts a holiday whose key is on about ten minutes after a start, and the service, within a minute, stops it again if no event that names it is in force, or starts it if one is | Yes: it is asked again each minute | Yes |
| The characters and objects of a world change | Game memory only; not saved | **No**: the service places them again within a minute of the game being up | Yes | Yes |
| A push on a region's war score | The game's database; it decays by itself | Yes | Yes | Yes |
| Which zones are up, and when each last changed | The service's memory | Asked again at once | **No**: asked again at the first look, within a minute; what was placed is recognised by its zone's mark | Yes |
| The zones a person switched to "do not use", and what waits for a zone (a world change, a story's step) | The store | Yes | Yes | Yes |
| The news: every headline, its planet, its source and when it stops being news | The store | Yes | Yes | Yes |
| A planet's edition on its NewsNet terminals (bridge 9) | Game memory only; not saved | **No**: the service sends it again within a minute of the zone being up | A graceful stop clears it before the process exits. A crash leaves it until its `ttl` runs out (fifteen minutes at most); the next start asks each planet what it holds and clears an edition it does not hold | Yes |
| What the game's bridge is: its version, its verbs | The service's memory, from the game's answer to `hello` | Asked again | Asked again | Yes |
| The lease on each game server process (bridge 10) | Game memory only, in each process | **No**: each process starts with none, and the next round (within a minute) leases it | The switch is in the store; the leases run on to their ttl and are renewed by the first round. A graceful stop gives them up first | Yes |
| What the game watches for a story's notice step (an interest, bridge 10) | Game memory only, on the character; the service keeps each key's add in flight and the one the game confirmed (`interests:<player>`) | **No**: set again at the player's next login | Yes | **No**: a logout drops them; set again at the login |
| A playable story's run: the quest and task it is on, the option picked at a choice, the branch being played, whether a question is open | The store | Yes | Yes | Yes |
| A question in a window: who was asked what, and the answer or "no answer" | The store. The window itself is game memory only | The question, yes; **the window, no**: an agent's ends as "no answer", a story's is opened again at the player's next login | Yes: the answer is read from the event file | A question ends as "no answer" after its minutes; a story's choice waits. From bridge 10 the game also closes the window at its time, when the lease it was opened under ends (at its next look: up to about 40 s after), at a planet change and at a handback clean, and the service records that end itself; a close it did not send (one typed at the game's console) is recorded as "closed in the game; the service does not know by whom" ([windows and what closes them](gm-bridge-protocol.md#windows-and-what-closes-them-bridge-10)) |
| A world change's place on the planetary map | Game memory only; not saved | **No**: added again with the change, within a minute | Yes | Yes |
| A waypoint given to a character | The game, with the character; its id in the change journal | Yes | Yes | Yes |
| The login message | **The game's own database** | Yes | Yes | Yes: they read it when they log in |
| What the service last set as the login message, and the switch that follows an arc | The store | Yes | Yes | Yes |
| The resource types, harvesters and market listings themselves | The game's own database. The service reads it and never writes it | Yes | Yes | Yes |
| The resource report: the newest reading whole, older readings as one line each, a type's asking prices whenever they changed, and what changed between readings | The store (tables `resource_reading`, `resource_price`, `resource_change`), for 30 days | Yes: the days left stand still while the game is down | Yes: the next reading is compared with the stored one | Yes |

A scene's actors and spawned creatures disappear after a restart or an absence. An approved
playable story sets up its current step again by rule. For an agent-led story, the story store
remembers what was staged. The agent can read it when the player tells it again. The service
also puts back world placements by rule. War points are stored by the game and stay there.

## 6. Flows

### 6.1 Looking before acting

```mermaid
sequenceDiagram
    participant A as AI agent
    participant M as MCP server
    participant G as Game (bridge)
    A->>M: situation(player)
    M->>G: situation
    G-->>M: where, war, character, nearby
    M-->>A: report + the owner's setting note
    Note over A: writes the brief:<br/>premise, hook, journey, turn, endings
    A->>M: story open (brief)
    Note over M: saved in the story store
```

### 6.2 A quest: authored once, run by the game

```mermaid
sequenceDiagram
    participant A as AI agent
    participant M as MCP server
    participant G as Game (bridge)
    participant E as Game engine
    participant P as Player
    A->>M: chronicle create (title, texts, tasks)
    M->>G: draft, then one call per task
    Note over G: every relic checked<br/>before anything is created
    M->>G: start
    G->>E: build the holocron, activate it
    E-->>P: quest appears in the journal
    Note over A,M: the AI can stop here
    P->>E: reads the message, follows the waypoint, hunts
    E-->>P: task complete, next task, reward
    Note over E: saved by the game at every step
```

### 6.3 A scene: the AI in the loop

```mermaid
sequenceDiagram
    participant A as AI agent
    participant M as MCP server
    participant N as Actors (NPCs)
    participant P as Player
    A->>M: scene (cast)
    M->>N: spawn, hold
    A->>M: actor react (load instant reactions)
    A->>M: actor say
    N-->>P: speaks
    loop until the story ends
        P->>N: speaks, comes near, attacks
        N-->>M: event (heard, near, attacked, half…)
        A->>M: scene_events
        M-->>A: what happened
        A->>M: actor (say, attack, calm, flee…)
    end
    A->>M: narrate (ending, mail)
    A->>M: actor leave
```

### 6.4 A quest and a scene together

```mermaid
sequenceDiagram
    participant A as AI agent
    participant M as MCP server
    participant E as Game
    participant P as Player
    A->>M: chronicle create: message, travel, hunt(target = X)
    P->>E: travels to the waypoint
    A->>M: chronicle status (polled)
    M-->>A: now on the hunt task
    A->>M: scene: spawn X at the player
    P->>E: defeats them
    E-->>P: hunt counted, quest complete, reward
    A->>M: narrate: what it meant
```

## 7. Lifecycles

### A chronicle

```mermaid
stateDiagram-v2
    [*] --> Draft: draft + tasks (kept on the player until start)
    Draft --> Active: start (game builds and activates it)
    Draft --> [*]: a task is refused, nothing is created
    Active --> Active: task completes (by the player, or advance)
    Active --> Complete: last task completes, reward paid
    Active --> Removed: abandon
    Complete --> [*]
    Removed --> [*]
    note right of Active
        Saved by the game.
        Survives restarts and absences.
    end note
```

What the game reports about a chronicle, and what the game master does with it:

```mermaid
sequenceDiagram
    participant G as Game (the quest and its watcher)
    participant S as Game master service
    participant D as Its database
    participant A as Agent (through the tells channel)
    G->>S: chronicle event: activated
    G->>S: chronicle event: task 1 of 3
    S->>D: note in the story's log
    G->>S: chronicle event: complete
    S->>D: mark it ended (one handler wins), write each reward as owed
    S->>G: grant each owed reward, each claimed on its own
    S->>G: start the quest that follows, if one was written
    S->>D: note in the story's log: what was paid, what was started
    G-->>A: one message: the quest is complete
    Note over A: optional: the agent decides whether anything else should happen
```

| Question | Answer |
|---|---|
| Who writes the rewards and the chain? | Whoever writes the quest: an agent with `chronicle`, or a person from the Tools page |
| Who pays, and when? | The service, when the game's event arrives. No agent has to be connected |
| Where is the promise kept? | In the game master's database, under the quest's object id. Not in the game |
| What if the service is down when the quest completes? | The event waits in the game's events file. The service reads on from where it stopped, writes each reward as owed, and pays it then, or at the player's next login |
| What if the player has logged off by then, or the inventory is full? | The game gives nothing for that reward, and says so. The reward stays owed with its promise, the story's log says it was NOT paid and why, `history` lists it under OWED REWARDS, and it is paid at the player's next login or with `grant action=pay_owed` ([What is owed](#what-is-owed-and-paid-once-392)) |
| Can it pay twice? | No. The quest is marked ended in one store step that only one handler wins, and each reward is claimed on its own before its grant is sent. A reward that was paid is never sent again because a sibling was not |

### What is owed, and paid once (#392)

Every reward a character earned and the service pays (a chronicle's or a story quest's reward, each
reward of an arc's or an event's payout) is one row of its own in the store, `earned:<player>:<origin>`,
written when it is earned (`drivers/swg-source/earned.ts`). Its origin says where it comes from:
`chronicle:<quest object id>:<index>` or `payout:<payout number>:<index>`. The row holds the reward's
try too: its request id, the service process that owns it, and the mark that it was sent. So two quests
that each pay one roll of the same table are two rows, and a late answer to one settles that one only. A
grant a person or an agent calls by hand keeps its own claim (`grant:unsettled:<player>:<what it gives>`),
so an identical call made again waits for the first one's result.

Two services may run on one store (a restart that overlaps, two pumps). Every move of what is owed is
one store step: a transaction under the locks of what it touches on PostgreSQL (advisory locks), and
`begin immediate` on SQLite, whose other statements wait for it (`Store.atomically`), or a single
conditional update that checks the row as it was read and the try's owner (`kvSwap`).

```mermaid
stateDiagram-v2
    [*] --> due: earned (written in the same store step as the completion or the payout)
    due --> paying: claimed for one try, owned by this process (one store step)
    paying --> paying: marked sent, after every check, just before the send (one store step)
    paying --> paid: the game gave it, or part of it (the row and its promise, one step)
    paying --> due: confirmed nothing given (refused before the send, inventory full, offline)
    paying --> due: never marked sent, and its owner gone five minutes
    due --> paying: the clock, for a character in the world (a stop before the payment)
    paying --> held: its loot can make more now, and the budgets have no room
    paying --> paid: a person records it was given (clear_unsettled outcome=given)
    paying --> due: a person records nothing was given (outcome=not_given)
    held --> paying: a person approves that reward at the worth shown
    due --> lapsed: not paid in 14 days (the row and its promise, one step)
    held --> lapsed: not paid in 14 days
    paid --> [*]
    lapsed --> [*]
```

| Question | Answer |
|---|---|
| Where is it kept? | One key-value row for each reward (`earned:<player>:<origin>`), with its try (`attempt`: request id, owner, when, and `sent`). Nothing else holds an earned reward's try |
| When is it paid? | At once when it is earned. After a confirmed failure, the clock waits 1, 5 and 15 minutes, then 60 minutes between subsequent tries. The optional `retry` field holds the due time and the delay step across service restarts. Login, speech near one of the server's characters, and `grant action=pay_owed` can try immediately. The reward lapses after 14 days from when it was earned. The row and its promise move together in one store step, and the log records the lapse |
| When is the player told? | The first confirmed failure for the character in a login session sends a tell with the reason. The store records the login timestamp under `earned-notice:<player>` before sending, so two services or a restart share the same limit. Each payment attempt still has its usual log |
| What if the service stops after the store step and before the payment? | The quest has ended or the payout has closed, and its rows are due. A reward to choose waits with its window never shown. Each minute the clock (`sweepEarned`, `payOnline` in `drivers/swg-source/gm.ts`) checks who of the characters with a reward or window ready is online (`whois`). With two services, each grant and each opening is claimed only from the state it was read in. A character who is offline is paid at their next login |
| How is a completion written? | In one store step (`Store.atomically`): the quest marked complete, each reward written as owed with its own promise, the game's own experience kept, the arc's ledger, the reward to choose made due (its row too), and the quest after it marked due. A failure part way writes none of it, and the completion is handled again; two reports handled at once write it once. Paying comes after the step |
| How is a payout written? | In one store step under the arc's and the character's locks: the payout closed (only while still pending, so of two services one writes it), the arc's budget checked against what is given and promised at that moment, each reward promised and written as owed. Over the budget, it is closed "NOT paid". A closed payout is never opened again, so nothing is promised twice for what was paid |
| What counts as "nothing given"? | Only what the game confirmed: a grant refused before it was sent, a refusal the game answered (a full inventory, a character who logged out), a roll that made nothing. That reward goes back to due, its promise still held against the budgets. A check that refuses before the send (a loot table that can roll what may not be given, a bridge that cannot roll, the game down) comes before the sent mark, so it is a confirmed nothing, never a result not known |
| And when the result is not known? | The try was marked sent and no answer came in time, or the service stopped after the mark. The row stays paying, and is never sent again by itself nor counted paid by itself. Its answer is read from the events file by its request id, and counted only when it names this character (its first word, case aside) and says ok or refused. Given, it is paid; nothing given, it is due again; anything else, it stays. Only a person's record moves it then: `grant action=clear_unsettled request=<id> outcome=given\|not_given`, in the developer's mode or as the operator, and approved by a person under every policy |
| What if the service stops between the claim and the send? | The try was never marked sent: nothing went. Once its owner has not marked it for five minutes (`CLAIM_STALE_MS`), the next try (a login, a call, the clock) claims it again and sends once. A try another live service owns is left alone |
| Two services pay the same row at once? | Each claim is one store step that only one wins; the sent mark is another that checks the try is still its own. The loser sends nothing |
| Is one reward held up by another? | No. Each row is paid on its own, one character's in order; a reward paid is never sent again because a sibling was not |
| What is recorded? | The reward's own promise becomes the given gift, at what the game made, in the same step as the row. A reward the game gave nothing for keeps its promise, which counts against the budgets until it is paid or lapses. `history` lists every reward still owed under OWED REWARDS, and every try whose result is not known (a grant by hand's, an owed reward's, a pick's) under UNSETTLED GRANTS |
| A loot table worth more when it is paid? | The rise above what was reserved is reserved on the reward's own promise in one store step under the budgets' locks: the character's day, the arc's budget and the day of whoever the promise was made for (an agent's, or a call's role and client). No room: the row is held for a person at that worth |
| Who may release a held one? | A person, under every ruleset and policy (`needsAPerson`; the developer's and QA's policy `none` does not pass it), for that one reward at the worth history shows: `grant action=pay_owed player=<name> reward=<origin> worth=<worth>`. A call that names no reward pays only what does not wait, and lists what does with the call a person makes |
| Who may ask for the rest to be paid? | `grant action=pay_owed` gives nothing new: it is story work, not a gift, so it passes the rule profiles, also under Official |
| The quest after a completed one? | Marked due in the completion's step. The one process that moves it from due to starting writes it; started or failed is recorded after, and the clock starts one still due a minute later (`sweepEarned`). One that was starting when the service stopped is not known to be in the game, so it is recorded failed and never written again by itself. Written by the service, its promises take the place of what was reserved for it (the quest before it, or the story run's reservation) in one store step; what it can pay above that is reserved first under the budgets' locks, or it is not written and nothing is sent |
| An upgrade from before? | No backwards compatibility: store migration 51 drops what was earned and not paid in the old shape (the claims, the owed rows, the quests' records with their choices, every promise still held) and closes every payout not paid as "NOT paid" |

A reward with a choice keeps its own record ([A reward with a choice](#a-reward-with-a-choice)), with the same
rules for the pick's try: owned, marked sent after every check, never counted paid by itself, and let go for
another pick only when the game confirmed nothing was given or it was never sent.

### A reward with a choice

Perform objectives use the game's Chronicle relics, cell, duration, journal and XP weight.
A Chronicle or chain with Perform requires an advertised
[`chroniclePerform=1` capability](gm-bridge-protocol.md#chronicle-chronicles-quests)
before the service starts a draft. The game checks the cell by name, so any cantina's main room
works for a cantina relic. The player must start performing after the task opens. Retrieve relics
have no completion handler. Use a find task paired with a prop for recovery objectives.

A chronicle (and a playable story's quest, or a branch with steps, which is written as one) may
offer `choose`: 2 to 8 rewards, each with the label the player picks it by. The game's own quest
reward window cannot show them: it opens only for a ground quest of the game's quest tables
(`PlayerObject.cpp:5629-5638`), whose exclusive rewards are columns of that quest's own table, which
the client must have too, and a Chronicles quest is not one. So the choice is asked in the game's
list window, the one the bridge's `ask` verb opens with `kind=list` and a story's choice already
uses. Nothing is added to the game, the client or the bridge (`drivers/swg-source/reward-choice.ts`).

**The service decides what it may pay.** Each option is a reward of the game, looked up when the
quest is written (or the story saved), and held to the reward table for the character's level with
the quest's own `rewards`: an option above it is parked for a person like any reward above it, and
a story's is refused at save. The budgets count the quest's rewards and the most valuable option,
promised when the quest is written, so a pick never goes over what was held.

```mermaid
stateDiagram-v2
    [*] --> Promised: the quest is written (the most valuable option promised)
    Promised --> Dropped: the quest is abandoned (the promise is dropped)
    Promised --> Waiting: the quest completes, its rewards are paid
    Waiting --> Open: the window is opened
    Waiting --> Waiting: offline, or another window of ours is up
    Open --> Waiting: the game cannot open it
    Open --> Closed: the player closes it
    Open --> Open: a logout or a restart of the game, then their next login
    Closed --> Open: they speak near a character of this server, a minute after
    Waiting --> Open: the window of ours that held it ends, their next login, or a word a minute after
    Open --> Paying: a pick, claimed in one store step (one claim wins)
    Closed --> Paying: a pick in a window opened before
    Paying --> Paying: marked sent, after every check, just before the grant goes
    Paying --> Waiting: the game refused the grant, or it was never sent (the promise still holds)
    Paying --> Answered: the game gave it, or a person records it was given
    Paying --> Waiting: a person records nothing was given
    Waiting --> Lapsed: 14 days with no pick (nothing paid)
    Closed --> Lapsed: 14 days with no pick
    Open --> Lapsed: 14 days with no pick
    Answered --> [*]
    Lapsed --> [*]
    Dropped --> [*]
```

```mermaid
sequenceDiagram
    participant G as Game
    participant S as Game master service
    participant D as Its database
    G->>S: chronicle event, complete
    S->>D: one step: ended, each reward owed, the choice waiting, its row reward-choice:(quest id)
    S->>G: grant each of its rewards
    S->>G: ask kind=list, id rc-(quest id)-(opening), one line for each option
    G-->>S: answer event, rc-(quest id)-(opening), the line picked, the player
    S->>D: claim the pick with a try of this process, written only if the record is as read (one claim wins)
    S->>D: mark the try sent, after every check
    S->>G: grant the option picked
    S->>D: answered, the pick recorded as given, the promise let go, its row deleted
```

| Question | Answer |
|---|---|
| Who picks? | The player, always. Nothing is ever picked for them, and no default is paid |
| When does the window open? | When the game reports the quest complete, after its own rewards. Again at each login while no pick was made, and when the player speaks near one of this server's characters, a minute or more after the window was last opened, if they closed it, it could not be opened, or the game ended it by itself. One still open is not stacked |
| When does the clock retry a failed opening? | If the game explicitly refused to open the window, the clock can retry once after a minute when the character is online and no other window blocks it. A missing result schedules no retry. The optional `clockRetry` field keeps the deadline or records that the retry was claimed, including across service restarts |
| What if another window of ours is up? | An agent's question still open, a story's offer, choice or message (at a login: one the story opens again), or another reward's window: the list window would cover it and its answer would be lost. The choice waits, and opens as soon as that window ends: an agent's question or an offer answered, closed or its time over (the clock's sweep records "no answer"), a story's or a reward's window answered. Its next login, or a word after that window has ended, stays the last resort. Never two of ours at once: other choices wait with it (`reopen(player, "freed")` in `reward-choice.ts`, told by `onQuestionEnded` in `verbs.ts` and by every answer event). Windows of one character are opened one at a time (the check that none of ours is up and the mark that this one is open are one step, so two quests completed at once open one window), and an opening stops at the first that opens: at a login with two choices unsettled one window opens, and the next when it is answered or closed |
| What if they never answer? | After 14 days (`REWARD_CHOICE_DAYS`) the minute's clock lets it lapse: nothing is paid, the promise is dropped, the story's log says so |
| Can it pay twice? | No. Every move of a choice is a move of a small table (`reward-choice-state.ts`: nothing leaves answered or lapsed) written in one store step that fails when the record changed since it was read (`kvSwap`, an `update … where v = ?` on both stores). Events are read by more than one pump at once, so two answers, or an answer and a login's window, can be handled together: only one claims the pick, and every other answer, now or later, pays nothing. A window opened again while the pick is paid cannot put the choice back to open |
| Who may answer? | Only the character the quest was for (the answer event's player, case aside). Any other answer is refused and written in the story's log |
| What if the grant fails? | The pick's grant answers one of four things. Given: the choice is paid. Partly given: paid, and the log says what was made of how many. Confirmed nothing given (refused before it was sent, a full inventory, a character who logged out): the claim is let go and the choice waits again, its promise still held; the window opens again at their next login, or when they speak a minute after, and the story's log says it was NOT paid and why. Sent with no answer in time: the choice stays paying and is never offered again for another pick until the game's answer to that request is read. A grant of a quest's reward is the service's, and never waits for a person's approval |
| What if the service stops mid-way? | A pick claimed and never marked sent sent nothing: once stale (five minutes) the clock lets the choice wait again for a pick. One marked sent is never sent again and never counted paid by itself: the clock reads the game's answer to its request (counted only when it names the character and says ok or refused); with none, it stays paying, and history lists it under UNSETTLED GRANTS until a person records what it gave (`grant action=clear_unsettled request=<id> outcome=given\|not_given`). A promise left held after the pick was paid is let go by the minute's sweep |
| What is recorded? | The pick as a given gift (`source` quest, `ref` the quest's), journalled and undoable as any grant of its kind; the promise of the most valuable option as dropped. `history` lists a choice not made yet |
| What survives a restart of the service? | Everything: the choice (on the record `chronicle:<id>`) and a row for each choice not settled (`reward-choice:<id>`, written and deleted on its own, so overlapping events never lose one) are in the store. An answer that arrives after the restart is paid; a window opened before it is still answered by its id |
| What survives a restart of the game? | The window does not: it is in the game's memory only (script variables). The choice waits in the store, and the window opens again at the player's next login |
| What if the window ends with no pick? (bridge 10) | The game closes it, saying nothing, at its time (an hour), when the game master's lease it was opened under ends on the player's game server process, at a planet change or a relog (the game reports a login: a new session), and at a handback clean of the character. The lease's end closes it at the game's next look, every 30 s, so up to about 40 s after the lease ended. The service records each of these ends itself: the choice goes back to waiting, never stays open, the story's log says why, and `ask action=close` is sent (harmless when it is already closed), except after a handback clean, which detached the observer that would answer it. A close the service did not send (one typed at the game's console) is recorded as "closed in the game; the service does not know by whom", never a guess. A close the game does not confirm leaves the choice open and "closing" (a pick in it still pays) until the clock's next try. It opens again at the player's next login, when they speak near one of this server's characters, or when the window that held it back ends. A window opens only while the service holds the lease on every game server, and the game refuses one on a process without a live lease |
| Which window counts? (bridge 10) | Each opening has an id of its own (`rc-<quest id>-<n>`, kept as the choice's `opening`); the quest's id stays the key of what is paid. Only the current opening's pick or close counts: one from an earlier window is ignored and logged once. A character's reward windows are closed and opened one at a time (a window lock), so a new opening never goes out while the close of the one before is on its way. A login is one move: its cleanup and the story's windows first, then one reward window, once |
| The game master off? | No window opens and nothing is paid. The choice waits in the store until it is back and the player logs in, or lapses |
| A rehearsal? | Offers no choice: its quests are written with no rewards |

### A scene actor

```mermaid
stateDiagram-v2
    [*] --> Holding: scene (cannot be attacked)
    Holding --> Fighting: attack
    Fighting --> Holding: calm
    Fighting --> Defeated: health reaches zero
    Holding --> Gone: leave, flee, minutes run out
    Fighting --> Gone: flee
    Defeated --> [*]
    Gone --> [*]
    note right of Holding
        Not saved.
        A game restart removes it.
    end note
```

### An arc

An arc is a story for the whole server in phases. It has two parts with separate lifecycles. The
**content** is a piece of the lore (kind `arc`, its phases in its structured fields), written by a
person or drafted by an agent, and approved by a person. The **run** is the arc in motion: which
phase it is in, since when, and what has been counted.

```mermaid
stateDiagram-v2
    [*] --> Draft: a person writes it, or an agent drafts it
    Draft --> Approved: a person approves
    Approved --> Scheduled: a person puts it on the roadmap (an agent's request waits for a person)
    Scheduled --> Approved: taken off the roadmap, or sent back to draft
    Scheduled --> Waiting: its window opened, a requirement is not met
    Waiting --> Scheduled: its dates moved, the window has not opened
    Scheduled --> Running: its window opened and everything it needs is true
    Waiting --> Running: the last requirement came true
    Approved --> Running: start by hand (an agent's start waits for a person)
    Scheduled --> Missed: its start by date passed, or the arc it follows ended another way
    Waiting --> Missed: the same
    state Running {
        [*] --> Phase
        Phase --> Phase: its days are over, its count is reached, its fact of the game is true, or an outcome advances it
    }
    Running --> Suspended: suspend, or Stop everything
    Suspended --> Running: resume (the time it stood still does not count)
    Running --> Ended: after the last phase, with an outcome when the arc names them
    Running --> Expired: its end by date, its most days, or its event ended
    Suspended --> Expired: the same, a pause does not stop the calendar
    Running --> Cancelled: cancel (an agent's cancel waits for a person)
    Suspended --> Cancelled
    Ended --> [*]
    Expired --> [*]
    Cancelled --> [*]
    Missed --> [*]
```

Scheduled, Waiting and Missed are the arc's place on the roadmap (`arc_schedule.state`: `armed`,
`missed`; scheduled or waiting is whether its *not before* has come). Expired is a run that
`ended` with `end_cause` `expired` or `event`. No code that reads a run learns a new state.

**Outcomes.** An arc may name 2 to 6 ways it can end (`data.outcomes`: an id such as `held` and
the words "Anchorhead held"). Its last phase then ends with one of them, and arcs that follow it
will be able to start only on the outcome they name (issue #191). Inside one arc the phases stay
in a line: a quest cannot branch, and a branch is a second arc.

| How the last phase ends | Its outcome | The run's `end_cause` |
|---|---|---|
| Its count is reached | The phase's `onCount` | `last_phase` |
| Its days run out | The phase's `onTime` | `last_phase` |
| Its fact of the game is true (`until`) | The phase's `onFact` | `last_phase` |
| Someone advances it | The `outcome` they give (`arc action=advance outcome=held`): required when the arc names outcomes, refused when it is not one of them or the phase is not the last | `last_phase` |
| It expires (its end by date, its most days, its event) | None; an arc that follows it on `expired` may start | `expired`, `event` |
| It is cancelled | None | `cancelled` |
| Its content leaves the lore | None | `out_of_canon` |
| The arc names no outcomes | None | `last_phase` |

The outcome is checked when the arc is saved (`checkOutcomes` in `packages/core/arc.ts`: the ids
plain and unique, `onTime` and `onCount` on the last phase only and among them), kept on the run
(`arc_run.outcome` and `end_cause`, migration 19), written in the arc's log, said in the last
phase's headline ("The Raids ended: Anchorhead held") and shown on the arc's page. A person
corrects it there (`POST /api/arcs/<id>/outcome`; no tool does) until an arc that follows it has
started; the log keeps who did.

**When it runs** (issue #191). An arc says when it may start, when it must end and when it
stands still, in its structured fields, written and approved with the rest of it: `starts` is
*not before*, `ends` is *end by*, and `data.schedule` holds *start by*, *at most days*, *players
online* (at least, at most, for so many minutes), *follows* (another arc ended, with one of the
outcomes named, after so many days; several arcs in one entry mean any one of them), *not with*
(other arcs), *during* an event of the lore (and *ends with* it), a *hold* below a number of
players, and *repeat yearly*. A phase with a count may say *at least days*. No page asks for JSON:
the Server lore page has a section "When it runs".

| Layer | Where | What it does |
|---|---|---|
| The kinds of requirement | `packages/core/conditions.ts` | Each checked against the facts of one moment (the time, every arc's run, the events in force, who is online), and said in a sentence. Met, not met, or unknown; **unknown is never taken for true** |
| The schedule | `packages/core/schedule.ts` | The fields checked when the arc is saved (dates in order, numbers in range); the arcs and the event it names checked against the lore (`scheduleProblems`): on save of a draft a followed arc may not exist yet, on approval it must; an outcome must be the followed arc's (or `expired`, `cancelled`); **a chain that comes back to the arc is refused, naming the loop**. And the decisions, from facts: may it start (`mayStart`: start, wait with every reason, or missed), must it end (`mustEnd`), is it held (`holdNow`), and since when a timed requirement holds (`nextSince`) |
| The schedule at work | `packages/core/arc-clock.ts` | Arming and disarming (`armArc`, `disarmArc`), the checks every start makes (`startProblem`: it runs once, it is approved, no zone it needs is switched off, its budget), the start itself (`startArc`, shared by a person's start, an agent's and the clock's), an expiry (`expireArc`), and the clock's part (`clockArcs`) |
| The pages and the agents | `/api/arcs/<id>`, `arc action=read`, the Settings and Now pages | The schedule in sentences; for an arc on the roadmap, where it stands and the one line the clock stored (why it waits, why it was missed); for one that is not, what it would do now |

**A year of arcs** (issue #191, slice 7). An arc approved with *repeat yearly* gets next year's
copy when it has ended, expired or been missed: the clock (`yearlyDrafts` in
`packages/core/arc-clock.ts`, the copy made by `nextYear` in `packages/core/yearly.ts`) writes a
**draft** with the same words, phases and rules, every date a year on (29 February becomes 28
February), and the arcs it follows or must not run with replaced by their own next-year copies
where those are written. Its id is the arc's with `-y<year>`, the same in every process, and the
arc keeps it (`arc.yearly.<id>`), so it is written once. It is not approved and not armed: a
person does both, and the arc's log says it was written. Writing a draft starts nothing, so it is
done while the schedule is held or switched off too. **Archiving is not ending**: an arc counts as
over only when it ended, or when it was archived after it ran or was missed. Next year's draft
archived before it ran is a person's "no" for that year: it gets no copy of its own, and the arc it
came from records once in its log that the year's copy was declined (`arc.yearly.declined.<id>`).

**Write a season** in the Writers' room (a starter under a new conversation's greeting, and "A season"
where the composer asks what you are making) opens a short form and sends the arc job one message
built from a theme, the first and the last month and how many arcs (two to six;
`apps/web/src/lib/season.ts`): read the roadmap,
save each arc as its own complete draft, the first with its dates in the season, each later one
following the one before, and approve and arm nothing. The drafts are on the Roadmap page as
drafts, where they would run; a person approves them and arms the first with its chain.

| Question | Answer |
|---|---|
| What survives a restart of the service? | The copy is a row of `content` and its id a row of `kv`: neither is written twice. An arc that ended while the service was down gets its copy at the first tick |
| Two processes on one store? | Both name the copy alike; a second write is the same draft |

**A phase that ends on a fact of the game** (issue #172). A phase may say `until`: a resource
type is gone (from one planet, or from every planet), or has so many days left or fewer. It is the
kind `resource` of `packages/core/conditions.ts`, checked against the resource report's newest
reading ([the resource report](#the-resource-report)), whichever of the phase's ends comes first.
A type's life is fixed by the game when it spawns, so an arc about a rush ends when the game ends
the vein. The last phase of an arc that names outcomes says `onFact`, the outcome it gives then.

| Question | Answer |
|---|---|
| When does it end? | At the first tick of the clock (every minute) after a reading that shows the fact true. Readings are made every `resourceMinutes`; the game itself writes a type's end to its database at its next save |
| What if there is no reading? | Unknown, which is never taken for true: the phase does not end on it. Its days, its count or a person still end it |
| A name the report does not know? | A type that is not in a reading reads as gone. So the name is checked when the arc is saved and approved (`checkArc`): it must be live in the newest reading, on the planet it names. Without a report it cannot be checked, and is taken as written |
| What survives a restart of the service? | Everything: the run is in `arc_run`, the readings in the store. The first tick after the start checks the stored reading, so a type that ended while the service was down ends its phase once |
| What survives a restart of the game? | Everything. While the game is down its clock stands still, and so do a type's days |

**An arc pattern** (issue #172). A type's name is not known until the game rolls it, so what a
person approves is a **pattern**: an arc with `data.pattern` (the resource classes whose new types
fit, and optionally a planet, rare only, and the fewest days left) and slots in its words and
fields: `{type}`, `{class}`, `{planet}`, `{x}`, `{z}`, `{density}`. A world change's planet, x and z
may be the slots alone: "at the new type's richest point" on the Server lore page. A pattern is checked
filled with sample values, has no schedule, and is never started itself.

```mermaid
stateDiagram-v2
    [*] --> Watching: a person approves the pattern
    Watching --> Drafted: a reading shows a live type of its classes that fits, not drafted before
    Drafted --> Watching: the draft is written (slots filled, richest point asked); one draft waits at a time
    Watching --> Waiting: the pattern uses the richest point and the planet's game server cannot give it now
    Waiting --> Watching: tried again at the next reading, said once in the pattern's log
```

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/pattern.ts`, no I/O | The pattern checked, a type that fits (`fits`), the slots filled (`fillPattern`): a field that is `{x}` or `{z}` alone becomes the number; the draft keeps `data.from` (the pattern, the type, the planet) |
| The look | `draftFromPatterns` in `drivers/swg-source/gm.ts` | After each reading kept (`afterReading` of the report's reader), one look at a time. For each approved pattern with no draft of its waiting: the first live type that fits and that it has not drafted (`pattern:<arc>:<type>` in the key-value store), its richest point when the pattern uses one (`resources action=richest`, kept), the arc checked as any draft is, saved as a draft by "resource report", a line in the pattern's log |
| The person | The Server lore page | Reads the draft, changes it, gives it a schedule if it should start by itself, approves it, or archives it. Archiving does not draft that type again |

| Question | Answer |
|---|---|
| What survives a restart of the service? | The pattern, its drafts and which types it drafted are in the store. The next reading looks again, and drafts nothing twice |
| What if the game's bridge cannot give the richest point? | The pattern waits for that type and says why in its log once; a pattern that uses no place slot is drafted without asking the game |
| Can it start an arc by itself? | No. Each draft waits for a person, and a person starts it or gives it a schedule (#191). An owner who wants a draft started with no one asked is asking for #144's mode |

**On the roadmap.** A person puts an approved arc on the roadmap (arms it) on its page, or an agent
asks with `arc action=schedule`, which waits for a person (`needsPerson`): arming is consent for the
service to start the arc unattended, maybe months later. Approving is not arming. Taking it off
(`unschedule`) asks nobody. An arc sent back to draft or archived leaves the roadmap, at once on the
page and at the next tick for any other way. A missed arc is not armed again: it runs once.

**The clock** (`clockArcs`, every minute, in `drivers/swg-source/main.ts`), with no model and no
agent:

```mermaid
flowchart TD
    t["tick, every 60 s"] --> held{"switched off on the Settings page,<br/>or held by Stop everything?"}
    held -- "yes" --> phases
    held -- "no" --> ends["1. ends: a running or paused run past its end by,<br/>its most days or its event expires"]
    ends --> holds["2. holds: a run held or released by its hold rule,<br/>never a person's pause, never on a guess"]
    holds --> phases["3. the phases: on time, or on count once its least days are over"]
    phases --> gate{"switched on and not held?"}
    gate -- "no" --> rest["payouts, zones, world changes, news"]
    gate -- "yes" --> starts["4. starts: armed arcs, the earliest not before first,<br/>while fewer than arcs at once run and the game answers"]
    starts --> missed["5. missed: the window closed,<br/>or the arc it follows ended another way"]
    missed --> rest
```

- **A start by the schedule** goes through `startArc`, as a person's does, after the same checks
  (`startProblem`, and the same stock-loot refusal the tool's start and schedule apply). One that
  fails waits with the reason (its budget, a zone switched off, creatures that drop their own loot
  under Official), written to its log once. The arc stays on the roadmap. The world changes are
  placed by the next `syncWorld`.
- **An expiry** queues the payouts of the phase in progress (the arc's budget still holds), writes
  a headline by rule ("… is over: its time has run out"), ends the content, and the next `syncWorld`
  takes its world changes out.
- **Who is online** is asked at most once a minute, and only when an armed arc in its window needs
  players or a running arc has a hold rule: the driver's `onlineCount`, from the game's chat log and
  login events (the same answer as `online`). When it cannot be read it is not known, and unknown
  is never taken for true.
- **Players online** (`schedule.players`: at least, at most, for how many minutes): an armed arc
  starts only after the count has been in range for its minutes, counted from when it first was
  (`arc_schedule.met_since`, so a restart does not start the count again); a dip starts it again.
- **A hold rule** (`schedule.hold`: fewer than N online for M minutes): a running arc is suspended
  with `suspended_by = rule`, its clock standing still, and released when N are back for M minutes,
  its phase's time moved on by as long as it stood. Since when each held is in the key-value table
  (`arcs:hold_since:<arc>`). Only the rule releases what the rule held: a person's pause and Stop
  everything are never released by it, and a person may resume a held arc by hand.
- **A phase's least days** (`atLeastDays`): a count reached before them does not end the phase; it
  ends at the first tick after they are over. Its standing says so ("reached: it ends when its 3 least
  day(s) are over").
- **Arcs at once** (a setting, 2 unless changed): the schedule starts nothing while that many run;
  arcs started by hand count and are never refused.
- **The game down**: nothing starts by the schedule (there is nobody to tell); expiries and misses
  still happen, being dates.
- **Late is said**: a start or an expiry whose date fell while the schedule did not run (the
  service was down, the schedule held or off) says in the arc's log how late it was.
- **Stop everything** suspends every running arc with `suspended_by = stop` and holds the schedule
  (`arcs:schedule_held` in the table `setting`). Releasing it is a person's: the Now page, the
  Settings page, or `arc action=release`, which waits for a person. What was due meanwhile is
  judged at the next tick, as after a restart.
- **The Settings page** switches the schedule off (`arcSchedule`: off) and sets arcs at once
  (`arcsAtOnce`). Off, armed arcs wait and nothing expires; running arcs keep their phases.

```mermaid
flowchart TD
    facts["The facts of now: the time, every run, the events in force, who is online (or not known)"] --> closed{"Past start by, or past end by?"}
    closed -- "yes" --> missed["Missed, with why"]
    closed -- "no" --> branch{"Every arc a follow names has ended, none as it asks?"}
    branch -- "yes" --> missed
    branch -- "no" --> all{"Every requirement met? Unknown counts as not met"}
    all -- "yes" --> start["It may start"]
    all -- "no" --> wait["It waits, with every reason"]
```

| What survives | Where |
|---|---|
| The schedule and the phases' least days | The arc's content (`starts`, `ends`, `data`) and its history, as the rest of the arc: across a restart of the service and of the game |
| Whether it is on the roadmap, by whom, which version, why it waits or was missed | The table `arc_schedule` (migration 20): across a restart of the service and of the game |
| Who paused a run (a person, Stop everything, a rule) | `arc_run.suspended_by` (migration 20). A run paused before it has none, and is treated as a person's pause: never resumed by a rule |
| Since when players have been online for an armed arc | `arc_schedule.met_since` (migration 20): a restart keeps the count |
| Since when a running arc's hold rule has held, or its players are back | The key-value table, `arcs:hold_since:<arc>`: a restart keeps the count |
| Whether the schedule is on, held, how many at once, and whether the service shows the bar of a phase's last hour | The table `setting`: `arcSchedule`, `arcsAtOnce`, `arcs:schedule_held`, `arcPhaseBar` |
| When the schedule last ran | The key-value table, `arcs:schedule_ran`: a date that fell after it is late |
| What it would wait for, for an arc not on the roadmap | Nowhere: worked out from the rows on each read |
| The Roadmap page's bars, estimates and conflicts | Nowhere: worked out from the rows on each read (`packages/core/roadmap.ts`) |

**The Roadmap page** (`/roadmap`, issue #191 slice 5) draws a year from `GET /api/roadmap?year=`:

```mermaid
flowchart LR
  rows["the arcs, their runs, their places on the roadmap,<br/>the events, the schedule's settings"] --> bars["bars(): what ran, runs, is scheduled,<br/>estimated after what it follows, draft, missed, unplanned"]
  bars --> conflicts["conflicts(): more at once than the setting,<br/>a follower that would be missed, an arc that follows a draft,<br/>an end by before the least days, two on one planet"]
  bars --> page["the year view (wide screens) and the list (every screen)"]
  conflicts --> page
  page -- "put on, take off, arm a chain: arc action=schedule as the operator" --> rows
  page -- "change the dates: the arc saved as a person's edit" --> rows
  page -- "archive the year: each ended or missed arc archived" --> rows
```

- **An estimate** is made without a model: an arc's length is its phases' days, cut by its end by
  and its most days; a follower starts at the earliest end of what it follows plus its days after
  (an arc not on the roadmap is placed the same way, and drawn as not on the roadmap); a phase with
  no days makes the bar open-ended from it. An estimate is drawn dashed and is never a date the
  service keeps.
- **A conflict** is a warning a person reads; nothing is refused because of one.
- **The acts** are a person's: arming through the `arc` tool as the operator (an agent's
  `arc action=schedule` waits for a person), the dates as an edit of the arc's content (a new
  version; an approved arc stays approved and armed, and the clock reads the new dates within a
  minute), and archiving through the content's state. Patterns are not on the roadmap: they are
  never started.

| Question | Answer |
|---|---|
| Who is the clock? | The game master service. Every minute it ends each phase whose days are over. No agent has to be connected |
| Where is the run kept? | In the game master's database (`arc_run`, `arc_log`, `participation`, `payout`). Nothing in the game. How it ended and its outcome are columns of `arc_run`; a run that ended before migration 19 has neither, and is shown as ended with no outcome |
| What survives a restart of the service? | Everything, the outcome and the roadmap included. After a long stop, the phase whose time passed ends at the first tick, and the next one starts then with its full length; a last phase that ends so gives its `onTime` outcome. At the first tick an armed arc whose *not before* passed meanwhile starts, its log saying how late; one whose *start by* passed too is missed ("while the service was not running"), never started late into a window a person closed; a run past its *end by* expires, its log giving the date it was due; a follower's delay counts from the other arc's end, not from the restart; Stop everything is still held |
| What if a start was half made? | `startArc` writes the run first. The next tick sees the run and does not start it again; a second process that tries fails on the run's key and does nothing. The headline of a start may be missing; the log says it started |
| What survives a restart of the game? | Everything: the game holds none of it. While the game does not answer, no arc starts by its schedule (it waits, saying so); expiries happen. When it answers, what was due starts at the next tick, and the world changes are placed again |
| How does an in-game agent know? | `situation` ("IN FORCE") and `lore` ("ARCS") give the current phase's text on every read; `arc` reads the whole arc. An arc on the roadmap that starts within seven days is there too, as `coming: <title>, from <date>: <summary>`, with nothing of its phases: an agent foreshadows it and does not spoil it (#191, slice 6) |
| How does a writer know what is planned? | `arc action=roadmap`: what runs and what is planned between `from` and `to` (the next 90 days when both are left out, at most a year and a half ahead: `roadmapWindow`), by date, estimates marked, with what each follows (`roadmapLines`, the same reckoning as the Roadmap page). The Studio service's author holds `arc` for list, read and roadmap only, and its prompt tells it to read the window its draft would occupy before it proposes dates, and to choose dates that do not overlap (#318) |
| What if a draft's dates overlap what is planned anyway? | The prompt is advice, so the service checks: when an arc draft with a *not before* is saved, its dates (from *not before* for the length of its phases' days) are compared with every arc that runs or is on the roadmap (`draftOverlaps`, `packages/core/roadmap.ts`). An overlap is never refused, since a person may want two arcs at once and how many run at once is a setting: the draft is saved, and the warning (what it overlaps, a shared planet, and whether the arcs at once let it run beside them or it would wait) is in the draft tool's reply, so the agent can move the dates, and on the draft on the Server lore page and on its row of the Roadmap page, so a person sees it before approving. It is worked out again on every read (`draftWarnings`, `packages/core/roadmap-read.ts`), never stored: it says what the roadmap holds now. A draft with no *not before* (one that only follows another arc) is not compared |
| What does a phase do in the game? | Nothing by itself. Agents stage scenes and quests that fit it, per player |
| Who counts? | An agent that saw it happen (`arc action=count`), or a person on the arc's page. The game does not report kills to the arc |
| What is AI on the fly, and what is written once? | The arc and its phases are written once and approved. Which scene a player meets inside a phase is decided live |
| Who took part? | The ledger: one line each time a count is made for a character, a quest written for the arc (`chronicle` with `arc`) is completed, a playable story the running phase names is finished (once for a character and story, #497), or an agent or a person names a character (`action=credit`). `history` reads it |
| What does taking part pay? | What the phase says (`rewards`: items, credits, experience, a buff), written with the arc and approved with it. When the phase ends, a payout is queued for everyone in its ledger. Each character is paid inside the reward table for their level when it is paid: credits and experience above it are cut (`payoutAt`, `packages/core/budget.ts`), and the payout's record and the arc's log say what was cut. A level that cannot be read is taken as level 1. The arc form shows what the lowest and the highest level receive |
| When is a player paid? | At once when they are online. Otherwise at their next login: the game reports the login, and the service pays what is owed. The clock pays when a phase ends by time, and looks at what is still owed every ten minutes, so a missed login event costs nobody |
| Can a payout be paid twice? | No. A payout is one row per character, arc and phase. It is closed, its budget checked and each reward written as owed in one store step (#392), so of two services one writes it, and it is never opened again. Each reward is then paid once by the owed-rewards ledger ([What is owed, and paid once](#what-is-owed-and-paid-once-392)) |
| Can an arc run again? | Not the same arc: a run is kept as the record of what happened. The arc's page writes it again as a new draft with the same words, which is approved and started like any other |

### Zones that come and go

A game server is made of zones: a planet's ground, a space zone, a dungeon. Each is a process of
its own (a busy planet has more than one). Some start with the game and the others when a player
first travels there; one can crash and be started again alone; one can be left out for good.
[Planets start when first visited](../knowledge/planets-start-when-first-visited.md), and
[a zone's restart is told by its process number](../knowledge/a-zones-restart-is-a-new-process-number.md).

**One place says which zones are up**: `packages/core/zones.ts`. It asks the game (the console's
`game enumerate`, and the game's start), remembers each zone's state with the time it last
changed, and tells the rest of the service what changed: a zone came up, a zone went away, a zone
was started again between two looks, the whole game went down or came back. It is asked every
minute by the service's clock, and on demand by whatever is about to act on a planet (an answer is
kept for ten seconds). The states are kept in memory: after a restart of the service the first
look fills them again, and a zone that is down then is "not seen up since this service started".

**One rule holds for everything that acts on a planet: on a zone that is not up, nothing is tried,
nothing fails, the thing waits, and a person can see that it is waiting and why.**

```mermaid
stateDiagram-v2
    [*] --> NotSeen: the service starts, the zone is not listed
    [*] --> Up: the service starts, the zone is listed
    NotSeen --> Up: a player travels there and the game starts it
    Up --> Down: its process is gone from the list (a crash, a stop)
    Down --> Up: listed again, as a new process
    Up --> Up: listed under another process number (started again between two looks)
    Up --> Down: the whole game went down
    state "Do not use" as Off
    Up --> Off: a person switches it off (World page, Zones)
    Down --> Off: a person switches it off
    NotSeen --> Off: a person switches it off
    Off --> Up: switched on again, and it runs
    Off --> Down: switched on again, and it does not run
```

"Do not use" is a setting of the server, kept in the store (`zones:off`) and changed on the World
page: the service treats such a zone as absent whether or not it runs. Entering "Up", by any
arrow, is what puts back everything that belongs in the zone: nothing placed there is saved, so a
zone that comes up, or is found under another process number, holds none of it.

| What | On a zone that is not up | When the zone comes up, or was started again | On a zone switched to "do not use" |
|---|---|---|---|
| A world change (`syncWorld`) | It is not sent. Its state is "waiting to be placed" with "waiting for <planet>", written once to the store and once to its arc's log, and nothing is logged again | Placed at the next look, within a minute. A change that was in the game is put back when the zone's mark changed, without asking whether its objects are alive | What stood there is taken out, and the change waits with "waiting: <planet> is switched off". Placing one by hand is refused with the reason |
| An arc's phase whose changes span planets | The phase runs, counts and ends on time. The changes on zones that are up are placed; the others wait. `arc action=read` lists them under WAITING, and the arc's page shows "waiting for <planet>" on each | The waiting changes are placed | The arc is refused when it is saved, when it is approved and when it is started, with the reason |
| A playable story's step that places something (creatures to hunt, a thing to find, a scene) | The run waits: nothing is placed, the story's log says so once, `story action=read` and the story's page say "waiting for <planet>" and why | The step is set up: at the next look when the player is online, at their next login otherwise. A step whose things were in a zone that was started again is set up again the same way | The story is refused when it is saved, approved or started. A run already in play waits, and the player is told once |
| The news edition of a planet | It is not sent. The planet's terminals do not exist while its zone is down, and nothing is asked of a zone that is down | Sent at the next look: an edition is remembered as sent to one run of the zone, so a zone that was started again gets it at once | Cleared while the zone is up, so the terminals show the game's own headline |
| The planet's map | It is not read; the remembered map stays, with when it was read | Read again when the maps are next read (a day, or "Read the map again") | Not read |
| A check of a place | "not checked", with the one sentence below; whoever asked goes on as before | Asked again when next needed | Checked as usual when the zone runs: reading is not placing |
| A check of a name | Not affected: names are read from the game's tables, which need no zone | | |
| A character that answers by itself | Nothing to do: it is part of a world change and is gone with its zone. Nobody can speak to it | Put back with its world change, and listens again | Taken out with its world change |
| A scene, a prop or a quest an agent makes for a player | Not affected: they are made on the game server the player is on, which is up by definition | | |

**What a player is told.** A story's step that waits is told to its player once, by a system
message ("<place> on <planet> cannot be reached at the moment. … stays in your journal …"), and
only when the place was there before: the zone was up and went away, or was switched off. It is a
message and not the journal's text, because a quest's text is written with the quest and cannot be
changed after. And a planet that has merely not started yet is not announced at all: travelling
there is what starts it, and telling the player it cannot be reached would keep them from it. The
game reports a login when a character arrives on a planet, and the service looks at the zones
afresh then, so the step is set up as the player arrives.

**What an agent is told.** `status` lists the zones that are up, those not running now and those
switched off; `situation` has the same lines under ZONES. A tool that names a planet that is
not up answers with one sentence everywhere: "<planet> is not running now; it starts when a player
travels there. Nothing was placed; it will be placed when it is up", or for something that would
have been read, "… It cannot be read now". For a zone a person switched off: "<planet> is switched
off on this server (Zones, on the World page: "do not use"). Nothing is placed there". A story or
an arc that names a planet which is only not up right now is saved, with a note that says so; one
that names a switched-off planet is refused, and the refusal lists the planets this server uses.
That is how the Studio service's author learns which planets it may write for: its drafts go through the
same check.

```mermaid
sequenceDiagram
    participant K as The service's clock (every minute)
    participant Z as Zones (packages/core/zones.ts)
    participant G as Game (central server)
    participant W as World changes, news, stories
    K->>Z: look
    Z->>G: which start of the game is this? game enumerate
    G-->>Z: one row for each process: its number and its zone
    Z->>Z: compare with the last look
    alt naboo is listed for the first time, or again
        Z->>W: naboo came up
        W->>G: place what waited for naboo, send its edition, set up the steps on it
    else naboo is listed under another number
        Z->>W: naboo was started again
        W->>G: put back what was in naboo (the old objects are not asked about)
    else naboo is not listed any more
        Z->>W: naboo went away
        W->>W: what is for naboo waits, and nothing is sent
    end
```

| Question | Answer |
|---|---|
| How is a single zone's restart told from the whole game's? | The whole game: the container's start time (`gameBoot`). One zone: the number the central server gave each of the zone's processes, which `game enumerate` lists. The numbers are given from a counter that only goes up, so a zone that runs again has a number it never had. The two together are the zone's mark, `<start of the game>#<numbers>`, kept with everything placed there |
| What if a zone goes down and comes back between two looks? | Its number changed, so it is seen as "started again" and everything in it is put back |
| What if the game is up and the console does not answer? | Nothing changes: the last known states stand until it answers. Unknown is never taken for down |
| What survives a restart of the service? | The switches ("do not use"), every waiting world change and every waiting story step: they are in the store. The zones' states and times are asked again; what was placed is recognised by its mark, so nothing is placed twice |
| What survives a restart of the game? | Nothing in the game. Every zone that comes up again is filled again; a zone that does not come up (its planet starts on a first visit) waits, as above |
| What about records made before zones were told apart? | A world change that names the game's start only is taken to be of this start, and the game is asked whether its objects are alive, as before |
| Is there a history of a zone's ups and downs? | No table. The last change of each zone is in memory and on the World page; the arc's and the story's logs say when something began to wait and when it was placed |
| Can an agent switch a zone off? | No. It is a setting, changed by a person on the World page; no tool takes it |

### A world change

Something the game master puts into the world for everyone: characters kept at a place (standing
or walking, named, attackable or not), an object, a push on a region's war score, a planet's
weather, or a lair, the game's own hunting ground. A phase of an arc lists them (`data.phases[].world`); one can be placed by hand with `world`.

```mermaid
stateDiagram-v2
    [*] --> Wanted: its phase begins, or placed by hand
    Wanted --> InGame: the game took it
    Wanted --> Wanted: its planet's zone is not up, or is switched off (it waits, and says for which)
    Wanted --> NotPlaced: the game refused (no such creature)
    NotPlaced --> InGame: tried again after ten minutes
    InGame --> InGame: the game or its zone was started again, or its keeper was lost, and it was placed again
    InGame --> Wanted: its zone went away, or was switched off
    InGame --> Removed: its phase ended, the arc was cancelled, or it was removed by hand
    Wanted --> Removed
    NotPlaced --> Removed
    Removed --> [*]
```

| Question | Answer |
|---|---|
| Who places it? | The game master service. Every minute, and at once when an arc moves, it compares what running arcs want with what it placed, and brings the game in line. No agent is involved |
| Where does it run in the game? | On the game server of the planet, which the service looks up. On a planet whose zone is not up nothing is sent: the change waits ("waiting for <planet>"), and is placed within a minute of the zone coming up ([Zones that come and go](#zones-that-come-and-go)) |
| How are characters kept? | By an unseen keeper object with its own script. It spawns them, and puts a defeated one back after the change's respawn time. The service only watches the keeper |
| What survives a restart of the game? | Nothing in the game: characters and objects are not saved. The service notices the new start (the container's start time), and places every change again. A war score push is not repeated: the game saves the score |
| What if only one planet's server restarts? | The zone is listed under another process number, so its mark changed: every change on that planet is placed again, and no other planet's is touched. Besides that, the service asks every minute which of its objects are still there, and places the missing ones again |
| What survives a restart of the service? | Everything: the changes and the object ids are in its database, and the game is not touched |
| What happens when the phase ends? | The service removes its objects and keepers, along with the keeper's characters. It closes the record of a war score change. The points already submitted stay in the game's score |
| What if the service is down when the game restarts? | The town is as the game built it, until the service is back and places the changes again |
| Can a change be left behind for good? | Not by a failure: nothing is saved in the game, so a restart always clears what the service placed. A change placed by hand stays until someone removes it |
| What follows a war score? | The town guards' side is chosen by the score each time one spawns. Some towns have patrols that are replaced within about seven minutes of the region crossing from one side to the other; from an exact tie, where a new server's regions start, they do not move. Banners re-check hourly |
| Can an agent speak through a placed character? | Yes, when the change says `listens`: the character is an actor of a scene named after the change, reports what players say near it, and is directed with `actor` |
| Can a placed character answer with no agent? | Yes, when the change says `answers`: see "A character that answers by itself" below |
| Can players find it on their map? | Yes, when the change says `onMap: { name, category }`: its place is listed on the planetary map of every player on that planet, under one of the game's own map categories (the ones the planets' maps already use: a camp, a point of interest). The service adds it with the bridge verb `map` after the change is placed, and looks that it is there. The planet's map can be kept by another process, so the first look may not see it yet ("not there yet"); every minute's look asks again, puts back a place the game lost, keeps what it saw and when (`world.map.<change>` in the key-value table), and turns "not there yet" into "on the map" once the game has it. The World page shows that last look and its time |
| What keeps a place on the map? | The game keeps it in memory only. Every minute the service checks it together with the change's object: a place the map lost is added again, a change placed again after a restart gets its place again, and the place is taken off before the change is taken out (removing the object takes it off as well) |
| What if the game's bridge cannot list a place (bridge 0)? | The change is placed as before, and its line says that it is not on the map and why, in the sentence that names both bridge versions |
| How is a planet's weather held? | As a change of kind `weather` (`planet`, and `weather`: clear, mild, heavy or severe), set with the bridge verb `weather` (bridge 3) on the planet's own game server. A person approves one placed by hand, always: it reaches everyone on the planet. One weather change a planet at a time |
| What survives a restart for the weather? | Nothing in the game: every planet starts clear, and no native reads the weather back. The service sets a wanted weather again when the game or the planet's zone starts again, as it places other changes. A weather set in game with `/admin setWeather` is not seen, and the World page says so |
| What does taking a weather change out do? | Sets back what the verb said was there before the change first set it (`was=`, kept as `weather-was:<id>` in the store). On a planet started again since, and not set again, nothing is sent: it is clear already |
| What if the game has no `weather` verb? | Placing one is refused with the sentence that names both bridge versions, and nothing is saved |
| What is a lair? | A change of kind `lair` (`lair`, a type from the game's `datatables/npc_lair/`, checked against them; `level` 1 to 90; `planet`, `x`, `z`), placed with the bridge verb `lair` (bridge 5): the game's own hunting ground, whose creatures spawn at the level, come back when killed and count for kill tasks. It is placed where a player can stand, kept clear of players' structures, and kept out of towns by the planet's map (a city's centre 500 m, a starport 300 m, a cantina, bank, hotel or cloning facility 250 m) |
| What is checked after a lair is placed? | A few seconds later, whether it still stands: one in a mission city or on a battlefield destroys itself at once while `place` still answered. It is then "NOT placed", with that reason |
| What if players destroy a lair, or it ends by itself? | The look sees it gone and marks it "gone in this run": a lair is never placed twice in one run of its zone. After the next start of the game or of its planet's zone it is placed again, once |
| What survives a restart for a lair? | Nothing in the game: the lair and its creatures are not saved. The service places it again, as other changes |
| Can a placed object work as its template says (a terminal that banks or builds characters)? | Outside the developer's mode the service places only scenery, containers and signs, read from the template's own files ([the note](../knowledge/a-placed-object-works-as-its-template-says.md)): the first lock. The second is the game's (bridge 10): it refuses an object whose template has scripts unless the call says `scripts=keep`, which the service sends for a container or a sign, and for any template only from the developer's mode |
| What survives a restart for an object whose scripts were kept? | The choice: the world change stores it, and the object is placed again with its scripts kept. A prop is not placed again, as before |
| What does taking a lair out do? | Its own verb destroys the lair, and the game clears its creatures (one in a fight within about a minute; a tamed one stays). A drafted arc with a lair on a game without the verb is refused, naming both bridge versions |

```mermaid
sequenceDiagram
    participant O as Owner
    participant S as Game master service
    participant D as Store
    participant G as Game (planet server)
    O->>S: start the arc (phase 1 lists raiders and a tent)
    S->>D: two changes wanted
    S->>G: world place (raiders: a keeper) / world place (tent)
    G-->>S: object ids
    S->>G: map add (the tent's id, "The raiders' camp", camp), then map check
    S->>D: in the game, with the ids and this start of the game
    loop every minute
        S->>G: world check (ids), map check (the tent)
        G-->>S: which are still there, and whether the place is on the map
    end
    Note over G: the game restarts: keepers, characters and tents are gone
    S->>G: world place, for each change of the phase
    S->>D: new ids, new start
    O->>S: advance (the raiders were driven off)
    S->>G: map remove (the tent), then world remove (ids)
    S->>D: removed
```

### The planets' own maps

A player opens the map in game and sees banks, cantinas, starports, trainers, points of interest
and player cities. The game keeps that list in memory on each planet's own game server: buildings
add themselves when they load, and a player city adds itself when it is founded. No file holds it.

```mermaid
sequenceDiagram
    participant W as Web application, or an agent
    participant C as Game master service
    participant D as Its database
    participant G as Each planet's game server
    W->>C: the maps (GET /api/places, or catalog kind=place)
    C->>D: are they remembered?
    alt none yet, or "Read the map again"
        C->>G: compile a small reader once (as eval does)
        loop each planet that runs, 18 places a call
            C->>G: run the reader on that planet's server
            G-->>C: category, sub-category, x, z, name
        end
        C->>D: one map for each planet, with when it was read
    else a day old
        C-->>W: the remembered maps, now
        C->>G: read again in the background
    end
    C-->>W: planets, kinds of place, places
```

| Question | Answer |
|---|---|
| Does the game need a change for this? | No. The reader is a method body compiled in the game's script folder and run through the bridge's `eval`, the way `eval` runs one. It only reads |
| Where is a map kept? | In the service's database, one entry for each planet. A restart of the service or of the game loses nothing |
| How fresh is it? | As of when it was read; the picker says when. It is read again after a day, and at once with "Read the map again" |
| What if a planet has no game server running? | It is not asked, and keeps the map it had. A planet switched to "do not use" is not asked either, and the picker says so. The game starts some planets at boot and the others when a player first travels there. `GET /api/places` lists the game's ground planets that have no map as `notStarted`, and the picker shows them as "not started", not selectable |
| Who uses it? | A person, through the picker in every form that asks for a planet, an x and a z. An agent, through `catalog kind=place`, which searches the maps along with the game's region tables |

### A place is checked before anything is put there

A coordinate that is on the planet can still be somewhere nobody can stand or see: under water,
on a cliff, inside a building. So the planet's game server is asked about a point before it is used, the same
way its map is read: a method body (`PLACE_EVAL_BODY` in `packages/core/placecheck.ts`) is
compiled once in the game's script folder and run through the bridge's `eval`. It only reads. The
game answers with facts; the service decides what they mean, so the rule can change without the
game being touched.

```mermaid
flowchart TD
    A["A point: planet, x, z"] --> B{"Does a game server<br/>run this planet?"}
    B -- "no, or the game<br/>does not answer" --> U["Not checked:<br/>used as it is,<br/>and the answer says so"]
    B -- yes --> C["The planet's game server:<br/>height, water, slope,<br/>collision around the point,<br/>buildings whose bounds reach it"]
    C --> D{"Under water, too steep,<br/>inside a building, or<br/>solid on every side?"}
    D -- no --> OK["A player can stand here"]
    D -- yes --> E["The game looks for a good point:<br/>8 directions at 3, 6, 9, 12, 15,<br/>20, 30 and 40 m, nearest first"]
    E --> F{"What is being done?"}
    F -- "a draft is saved<br/>or approved" --> R1["Refused, with the reason<br/>and the point to use instead"]
    F -- "something is placed" --> G{"A good point<br/>within 15 m?"}
    G -- yes --> M["Placed there: moved from …<br/>to … because …"]
    G -- no --> R2["Refused, with the reason and<br/>the nearest good point, if any"]
```

| What is checked | When | A bad point |
|---|---|---|
| A world change (`world`, an arc's phase, the creatures of a story's hunt) | Each time it is put into the game, also after a restart | Moved within 15 m, else not placed: the change is "NOT placed" with the reason, and tried again later. Then kept clear of players' structures ([the ground](#the-ground-how-rich-a-point-is-the-richest-point-and-players-structures)) |
| A prop given an x and a z (`prop`, a story's thing to find) | When it is placed | Moved within 15 m, else refused |
| The waypoint of a quest's find task, and of a story's scene (`chronicle`) | Before the quest is written | Moved within 15 m, together with the journey that leads to it; else the quest is refused and nothing is created |
| A playable story's scene and find steps | When the draft is saved (by an agent or in the web application), and when the story is started | The draft is refused with the reason and the point to use |
| An arc's world changes | When the draft is saved, and when it is approved in the web application | The same |
| One point, for a person or an agent | `GET /api/places/check?planet=&x=&z=` (the line under a form's planet, x and z) and `catalog kind=place` with the point as the query | Nothing is changed: the answer names the nearest good point |

A journey that only leads somewhere (a `go` step, a travel task) is not checked: a waypoint may
be the door of a cantina. A push on a war score is not a place to stand. Of a group spread over a
radius, the centre is checked.

**What the game can tell, and what is an estimate.** Read from the game's scripts and its C++:

| Question | Asked with | How good |
|---|---|---|
| The ground's height | `getHeightAtLocation(x, z)` | Exact |
| Under water | `isBelowWater(location)`, and `getWaterTableHeight(location)` minus the height for the depth. Bad from 0.5 m | Exact |
| Too steep | The height 3 m away in eight directions. Bad when it differs by more than 2.5 m | Exact, coarse |
| Something solid around the point | `getCoverAtLocation(x, z)` at the point and 3 m away in eight directions. It is the one script native that runs a real collision query: a sphere of 4 m at ground level, against the collision shapes of buildings, walls and objects, and of creatures and players standing there. Its size cannot be chosen | An estimate. A straight wall within 1 m of the point makes all nine hit. So do the two sides of a street narrower than 8 m |
| Which building's bounds reach the point | `getNonCreaturesInRange(location, 1)` (objects whose bounding sphere reaches the point), then `getGameObjectType` with `GOT_building`, `getTemplateName`, `getLocation` and `getObjectCollisionRadius` for the distance to the building's centre and its bounding radius | An estimate. A bounding sphere is larger than the building: the plaza in front of a palace is inside the palace's sphere |
| Inside a building's footprint | No native tells. `isValidLocation` ("not underwater, not inside a building") always answers yes, `getCollidesWithObject` always answers no (it passes no list to the query, which then tests nothing), and `getValidLocation` rests on the same call | Not available |
| A no-build zone | `getGoodLocation` and its kin know them, but they are about where a house may stand: every point within a town building's no-build radius fails | Not used |

So "inside a building" is said in two cases, and the message says which and that it is an
estimate:

1. The point is in the inner quarter of a building's bounds (nearer to its centre than a quarter
   of its bounding radius): "inside a building (name: n m from its centre …)".
2. All nine collision samples hit, and at least one object's bounds reach the point: "inside or
   against something solid". With open ground on any side within 3 m the point passes.

**What was tried against a live game, and what it does not catch.** The checker was run once,
read-only, on a live game: six points in Theed on Naboo, 0.7 s for the call. The replies are
fixtures in `packages/core/placecheck.test.ts`.

| Point | The game said | Verdict |
|---|---|---|
| The open plaza, and where the test character stood | No collision, no building in reach | A player can stand here |
| The two points of the test that began this (a character and a tent believed to be inside the palace wall) | The same as the open plaza: no collision, no building in reach | A player can stand here. **The check does not detect this case** |
| A cantina's own point on the planet's map | Solid on five of nine samples; the cantina's centre 51.6 m away, its bounds 73.4 m | A player can stand here: it is the point players are sent to, beside the building |
| A point below the edge of the city's platform (height -32 m) | The ground changes by 14.5 m within 3 m | Too steep; the nearest good point is 16 m away, so it is refused with that point |

So the game does hold collision shapes for buildings (the cantina), and the checker tells a
building from open ground. Its probes around the point do not see the palace wall; the line of
sight from a character beside it (below) is the probe from a known good point. Either that wall is part of the
world's own geometry (terrain or scenery that is no object, which none of these natives can be
asked about), or the two points were never inside it: the test was at night and nobody proved
it. Issue #138 stays open until one of the two is shown in game.

Known gaps:

- **World geometry that is not an object** is not seen: no collision, no bounds. A point inside
  it passes.
- A point in a street narrower than about 8 m between two buildings reads as solid on every
  side, and is moved to open ground or refused.
- A point inside a building but outside the inner quarter of its bounds, and with one sample of
  nine clear, passes. The bounds the game reports are far wider than the walls (73 m for a
  cantina, 149 m for a hangar), which is why only the inner quarter counts.
- The rule for buildings rests on two buildings read live. It is not calibrated.

The numbers are constants
in `packages/core/placecheck.ts` (`PLACE_INSIDE`, `PLACE_PROBE`, `PLACE_RISE_MAX`,
`PLACE_WATER_DEPTH`, `PLACE_MOVE_MAX`) and are compiled into the body, which uses them only to
look for a good point; the service judges that point again by the same rule.

| Question | Answer |
|---|---|
| Does the game need a change for this? | No. The checker is compiled in the game's script folder like an `eval` body and only reads. It is compiled once while the service runs, and again when the game no longer has the class |
| What if the planet has no game server running, or the game does not answer? | The point is not checked and is used as it was before this existed. The answer says "not checked" and why. A world change for such a planet fails as before, and is tried again |
| What does it cost the game? | One console call for up to six points. For a bad point the game samples up to 64 points nearby, and stops looking after 400 ms |
| Is anything kept? | An answer is remembered in memory for five minutes, so a form asking about the same point does not ask the game again. A point a person saw working in game can be kept as a good spot (below), in the lore. Nothing else is stored: a restart of the service loses nothing |
| What survives a restart of the game? | A world change keeps the point that was asked for, not the point it was moved to: when it is put back it is checked again, as the game is then |

**Beside a character, in their sight.** The safest place for a new thing is next to someone who
stands in the open. `catalog kind=place` with `beside <character>` asks the game where an online
character stands (`whois` for the object, `inspect` for the planet, the point and whether they are
indoors), and checks sixteen points around them (eight directions at 4 and 8 m) with the character
as the **anchor**: for each point the checker also asks `canSee(anchor, the point 1.5 m above the
ground)`. That is the server's own line-of-sight query (`ServerObject::checkLOSTo`,
`LineOfSightCache::checkLOS` in `src:engine/server/library/serverGame/src/shared/object/LineOfSightCache.cpp:284`):
a collision query between the character's head and the point, both ways, terrain not tested (the server's default). A point
the character cannot see is bad: something solid stands between them, and the point may be inside
a wall or behind one. That is the probe the palace wall needs, from a known good point; whether
the server's collision world holds that wall is what placing something there in daylight shows.
A character inside a building is refused (the points are checked in the open world). `canSee`
answers yes for an anchor that does not exist, so the checker asks only of one that exists and is
in the world, and says `v=-` otherwise.

**What it cannot see** (issue #238, [the note](../knowledge/what-the-line-of-sight-sees.md)): its
answer is cached for 1.5 s for every point in the same 5 m square, so the points of one call can
share the first one's answer; a point is asked as a point of the open world, so a wall is seen only
when it is an object's collision there or the line passes a door; hills are not seen. A good point
within a building's bounds therefore carries a caution (`placeCautions`): "the game's check cannot
see every wall of a building: prefer a good spot or a point beside a character there, and look in
game", which the place picker and the tools show. The bridge change that would make it reliable is
specified on #238.

**The verb `place`.** The checker runs through `eval`, so on a game with eval off nothing is
checked. A read-only bridge verb `place` is specified for the game's side on issue #138 (the same
arguments and the same reply as the checker, run by the bridge itself); the service asks with it
when the game's `hello` lists it, and through `eval` otherwise. `status` lists it as missing only
on a game whose eval is off.

**Good spots.** A world change that is in the game can be kept from the World page as a **good
spot**: "Keep as a good spot" makes an approved place in the lore with its point and where it
came from (`packages/core/spots.ts`). The person who clicks says they saw it working in game. `catalog
kind=place` lists the lore's approved places that match the search, good spots first, before the
planets' maps.

```mermaid
flowchart TD
    A["An agent needs a place on a planet"] --> B{"What does it have?"}
    B -- "a character who stands there" --> C["catalog kind=place beside the character"]
    C --> D["whois and inspect: the object, the planet,<br/>the point, indoors or not"]
    D --> E["Sixteen points around them,<br/>each checked, each with canSee from them"]
    E --> F["The good points in their sight, nearest first"]
    B -- "a word: cantina, plaza" --> G["catalog kind=place"]
    G --> H["The lore's places, good spots first,<br/>then the planets' maps"]
    B -- "a point" --> I["The point is checked as before"]
    F --> J["Placed: checked again on the way in"]
    H --> J
    I --> J
    J --> K["A person sees it in game<br/>and keeps it as a good spot"]
    K --> H
```

### Direct loot grants (#392)

The initial loot catalog reads reviewed creature tables and named columns from the running
game's source files, then follows their item tables and nested columns. Every possible object
must pass the same give check as a direct grant. Tables that add required drops, reach
unreviewed item tables, or can produce quest, collection, dynamic or unread items are refused.
For each roll, the budget reserves the highest possible total value of one drop. Each unit of
a static item uses the greater of its ordinary gift value and the game's master item value.
Component units use the ordinary template gift value. The service reads static item charges
and component drop ranges to bound the number of units per roll. An unreadable price or drop
size refuses the grant. The answer-size limits are 30 rolls for woolamander, 34 for peko peko
albatross, 38 for gurk king and 50 for either Krayt table.

The bridge waits about three seconds for the game's stacking to settle. The gift record keeps
every reported drop and its units, charges the budget for all units, and reads the distinct
nonzero IDs back from inventory. Several drops can share an ID. A drop with ID `0` was made
and counts against the budget even though the game could no longer find it. Undo removes
only individually identifiable single-unit drops that cannot autostack. It explains each
skipped drop, since the bridge can only destroy a whole object.

A pre-roll refusal releases the reservation. An uncertain result keeps it, and an identical
retry checks for a late result before sending another grant.

Rolling requires a bridge that advertises
[`lootGrant=1`](gm-bridge-protocol.md#direct-loot-grants-392) and checks the compiled tables
against the service's reviewed outcomes. Treasure maps still give players the game's treasure
hunt.

**Loot rewards.** A reward of kind `loot` names a reviewed table (`table` or `table:column`),
a count of rolls (1 to 50, default 1) and an optional level (1 to 90; without one the table rolls
at the character's level). It is a reward wherever rewards are declared: a chronicle's rewards and
choices, an arc phase's payout, a story quest's or branch's rewards and its `choose` options. It
is not `loot: "stock"`, which is what a placed NPC drops when killed.

- **Checked when written.** The draft, the check and the save run the grant's own refusals, at
  the reward's path: an unreviewed table, too many rolls for the table's answer, an outcome the
  give check refuses, a bridge without `lootGrant=1`. Nothing is saved that the grant would refuse.
- **One check everywhere.** A chronicle's rewards, its choices and every quest of its chain, a
  story's quests and an arc's phases run the same check (`lootRewardProblems` in `gm.ts`) before
  anything is written: the table's own roll limit, the give check of every outcome, the bridge, and
  the level rule below. A field a reward does not take (`allow`, a typo) is refused in one sentence
  with its path, and a level on a reward that is not loot is said before anything else.
- **Counted at the table's most.** The budgets count each roll at the most one roll of its table
  can be worth, the `worth` that `catalog kind=loot` shows. The driver reads it from the game's
  files each time and passes it to the budget rules in `packages/core/budget.ts`, which have no
  game in them. A worth that could not be read is never guessed: every decision that needs it
  refuses or waits (`UnpricedLoot`). An arc does not start, and the clock's start waits with the
  reason in its status; a chronicle or story is refused; the arc editor shows the total as not
  known until every table's worth is read.
- **Checked again when paid.** Immediately before a loot reward is rolled, the table's worth is
  read again, and the roll sends the game the outcomes of that same check. Worth more than was
  reserved: the rise is reserved in one store step when the character's day (and the arc's
  budget) have room for it; otherwise nothing is sent, the reward is held for a person (the
  Approvals page, `grant action=pay_owed`), and the promise stays what was reserved. Nothing is
  ever paid above a budget without a person.
- **The level, under held caps.** While the reward caps are held, a roll is never above the
  character's own level, the same rule for a grant and a reward. `grant kind=loot` with a level
  above the character's, or when the level cannot be read, is refused. A chronicle (and a story's
  quest, written as one when the story is started for a character) refuses such a reward when it
  is written for a character whose level is known. An arc's or event's payout, whose characters
  are not known when it is written, rolls at the character's own level when paid, and the payout
  record says so ("rolled at level 34, kira's own: the reward's level 50 is not
  paid while the reward caps are held"). With the caps off, the level is as written.
- **Paid by the grant, once.** Every place pays a loot reward through the same call as
  `grant kind=loot`, as an owed reward of its own ([What is owed](#what-is-owed-and-paid-once-392)):
  kept and paid at the next login when the game gave nothing, read back by its request id when
  the result is not known, never paid twice.
- **Rule profiles** treat it like an item: a chronicle with rewards is earned, a grant is a gift.
- **No allow list to write.** The grant sends the game the items the checked table can make, so
  the reward has no `allow` field. A table that could make an item the give check refuses is
  refused outright.

### What fits a use and a place (#557)

A name that resolves can still be the wrong thing to place or give: a working terminal, a datapad's control
device, a crate only staff can move, a point in a player's house. `catalog kind=fit` answers four questions for one
name and one use, and says why at each step. World objects, props and grants use these same decisions. The rules are
`packages/core/fit.ts` (no I/O); the reads are `drivers/swg-source/fit.ts`; the design input is
[How the service can learn what fits](../proposals/game-systems-and-hooks.md#how-the-service-can-learn-what-fits).

| Step | What is read | A no, or not known |
|---|---|---|
| name | The compiled template the game loads (`data/…/x.iff`, and its time as the build), or the static item's `master_item.tab` row and the compiled table | No source and no compiled file: no. A source with no compiled file: not known |
| factory | The shape of the name: a world object (`object/static/`, `object/tangible/`), another template (in an inventory), a static item (its factory), a datapad object (`object/intangible/`), a creature, a structure | A datapad object, a creature or a structure: no. A game system makes it with its owner and state, which the service cannot rebuild |
| use | What the template does (`templateClass`), its chain's `moveFlags` (who may move it), `noTrade`; for a static item its unique, level and skill columns and the no-trade tables | To place: working, or not a world object. To give a template: a terminal or an object only staff can move (`MF_gm`). To give a static item: a working template. An unread template or missing move flags for a bare template give an unknown answer |
| place | The place check, the building whose bounds reach the point, the planet's region table, the player cities' halls on the remembered map, and how far a city reaches (`city_rank.tab`) | Under water or too steep, inside a player's building (`object/building/player/`, `faction_perk/`), within the widest city radius of a player city's hall, in a `storytellerblocked` region: no. A region table, a map or a city table that could not be read: not known |
| read-back | What the service checks after it made the object | A world object: `world action=read` on its planet (bridge 10): held or not, outdoors or the cell or container, its position against the point it was placed at, its change tag and lease. A gift: the count the game made and the inventory |

A step that is not known refuses: the answer is `not known: refused` with the reason, never a guess. A city of the
game's own (a region with `municipal` set) is no player's, and a prop stands in its streets as its decorations do.

```mermaid
flowchart TD
    A["catalog kind=fit query=name use=place or give at=planet x z"] --> B["name: compiled template or item row"]
    B --> C["factory: by the shape of the name"]
    C --> D["use: scripts, type, moveFlags, noTrade"]
    D --> E{"use=place and a point given?"}
    E -- yes --> F["place: check, player building, region, player city"]
    E -- no --> G["read-back: how arrival is checked"]
    F --> G
    G --> H{"every step yes?"}
    H -- yes --> I["allowed"]
    H -- "a no" --> J["refused, with the step and its reason"]
    H -- "a not known" --> K["not known: refused, with the reason"]
```

**The same rules where things are made.**

- World objects and props require a yes at the requested point. A world object moved to clear a player structure
  also needs a yes at its final point. A prop beside a character uses a checked outdoor point two metres from
  where the game reported them. A point in or within the collision bounds of a player's building, a player city,
  or a blocked region is refused. Bridge 9 sends only the last 40 characters of a building's name, so the check
  recognizes shortened house names and refuses when the shortened name leaves ownership unclear.
- The service reads the planet's map and region table on demand. The map reader uses the bridge's eval setting.
  Unavailable or incomplete data produces the same refusal as the catalog. World NPCs and lairs also check their
  final anchor point. The scene and spawn bridge verbs choose creature positions around a player themselves,
  so their scattered points cannot be checked in advance. Actor commands direct creatures already in the game.
- Manual grants, quest rewards and arc payouts check a static item's template or bare template from the game's
  files. An unread use is refused. The developer's mode can override the object restrictions in a manual call.
- The store claims each grant before dispatch: a manual grant by its player, kind, name and amount, an earned reward
  by its origin ([What is owed](#what-is-owed-and-paid-once-392)), so two identical rewards of two quests never share
  a claim. The claim records that it was sent just before the send. The request and its budget reservation survive a
  restart; a claim never sent is let go by the next try. A repeated call reads a late result, settles the original gift and sends nothing.
  When the result stays unknown, the claim stays open and appears on Given and in `history`. The developer can
  use `grant action=clear_unsettled player=<name> request=<id>` to read the visible inventory, see matching items
  and clear the claim. That action releases the reservation and never sends a gift.
- `world action=read` (bridge 10) reads back a world object on the planet that made it: whether that game server holds
  it, the cell or container that holds it (outdoors when the game says no cell and no container), its position, and its
  `gm_world` tag and lease stamp, up to three ids a call. An answer from another scene, one that names an id not asked or
  leaves one out or names one twice, or an entry that lacks a field the protocol always sends, establishes nothing: the
  answer of the place says "read back: not established" and why, never a default (`readAnswer` in
  `drivers/swg-source/world-read.ts`). The answer of the place says a position more than 3 m from the point it was sent, a tag that
  is not its change's, and an object stamped with no lease. A grant records the count the game
  made and checks the returned ids against the first 60 inventory entries. A partial batch reports the remainder.

**What needs a bridge verb.** A read of `getCityAtLocation` and `isInStorytellerBlockedRegion` at a point on its
planet's game server needs the place verb to answer the city id and the blocked region of each point, which no bridge
does yet.
Until then the player city is judged from the planet's map and the widest city radius, and the blocked region from
the region table.

| Question | Answer |
|---|---|
| What survives a restart of the service? | The unsettled grants (`grant:unsettled:<player>:<kind>:<name>:<count>` in the store's key-value table) and the promised gifts. What was read of templates and tables is kept ten minutes in memory and read again |
| And a restart or a new build of the game? | Each answer names the compiled file and its time, so a new build shows. What is kept in memory is read again within ten minutes |
| What does it cost? | A few short commands in the cluster container (`stat`, `cat`, `awk`) per name, kept ten minutes, and the place check of one point |

### A name is checked before anything is sent

A tool that names something of the game (a creature, an item, a relic, a quest) used to find out
from the game's refusal at the moment of use, if the game refused at all. Now every such name is
looked up in the game's own tables first, by one layer: the rules in `packages/core/names.ts`,
the lookups in `drivers/swg-source/names.ts`. The check of a playable story asks the same layer,
so there is one implementation and one wording.

```mermaid
flowchart TD
    A["A tool is called"] --> B["What it names, read from its arguments<br/>(TOOL_NAMES: one function for each tool)"]
    B --> C{"Kept from the last<br/>five minutes?"}
    C -- yes --> E
    C -- no --> D["Looked up in the cluster container:<br/>a column of a table (awk), a script's constants,<br/>or a file that must exist (test -f)"]
    D --> E{"The answer"}
    E -- "the game has it" --> F["The tool runs: its own checks,<br/>the guards, the approval, the game"]
    E -- "the game does not" --> G["Refused, with the names that share its longest word.<br/>Nothing is parked for a person, nothing is sent"]
    E -- "nobody could ask" --> H["The tool runs, and its result says<br/>name not checked, and why"]
```

The refusal is the sentence the story check has always given:
`the game has no creature named "crime_lord". Names with "crime": criminal, crimelord_guard.`
followed by `Nothing was sent to the game.`

What is checked, and against what:

| Kind of name | Where the game has it | Tools that give one |
|---|---|---|
| Creature | `datatables/mob/creatures.tab`, first column | `scene`, `spawn`, `world` (a cast entry's creature too), a quest task's `target`, a story's cast and hunts, an arc's world changes, a cast entry |
| Item | `datatables/item/master_item/master_item.tab` | `grant kind=static_item`, rewards of a quest, a story and an arc's phase |
| Buff, skill | `datatables/buff/buff.tab`, `datatables/skill/skills.tab` | `grant`, rewards |
| Xp type | The `XP_TYPE` column of `skills.tab` (what a skill asks for) or a constant of `script/library/xp.java` (what the game's scripts grant) | `grant kind=xp`, rewards |
| Relic | `datatables/collection/collection.tab`, the slot column | `chronicle` tasks, a story's speakers |
| Badge, collection slot, collection | The slot column and the collection column of `collection.tab` | `badge`, `collection` |
| Quest | A file `datatables/questlist/quest/<name>.tab` | `quest` (status, grant, complete, clear) |
| Object template | A file `<path>.tpf` under the server's templates | `grant kind=template`, `prop`, `world`, `narrate` (a comm portrait), a story's things to find |

Not checked, because the game has no table to ask: an animation or a mood (`actor`,
`world mood`) is a name of the client's animation data (a form offers the moods the game's own
tables use, and one outside that list is saved as not checked:
[the note](../knowledge/moods-have-no-server-table.md)); an object variable (`objvar`)
is whatever a script chose to write; a scene to warp to (`player`) is a planet the game may
not have started yet. A faction, a planet of a quest and every action are fixed lists the tool's
own arguments allow nothing outside of. A place is not a name: the section above.

| Question | Answer |
|---|---|
| When does the check run? | Before the tool's own code: before a guard parks the call for a person, and before the first call to the game. `guardNames` puts it in front of the game master's functions, so the story runner and a completed quest's rewards pass through it too |
| What if the game is down, or a table cannot be read? | The name is not checked and the tool goes on. Its result ends with `name not checked: creature "x" (the game's tables could not be read)`. The check never blocks, as with places |
| What is kept? | An answer, known or unknown, for five minutes in memory, at most 2000 of them: the tables do not change while the game runs. "Nobody could ask" is never kept, so the next call asks again. A restart of the service loses nothing |
| What does it cost? | One short command in the cluster container for a name that is not kept; the names of one call are looked up at the same time. What a story named when it was checked as a draft is not looked up again when it starts a few minutes later |
| What about content, which is saved and used later? | A playable story, an arc (its world changes and what its phases pay) and a cast entry are refused as drafts while they name what the game does not have. A world change is checked again when it is put into the game, so a cast entry approved long ago cannot place a creature the game no longer has: the change is recorded as not placed, with the sentence |
| Does a game's own refusal still matter? | Yes. A name can be in a table and still fail in the game (a quest with a prerequisite, a relic the game cannot use). The tools report the game's result as before |

### A character that answers by itself

A placed character can be voiced in two ways. One that `listens` wakes the in-game agent, which
reads the story so far and answers through it: slow (ten seconds and more) and as capable as the
agent. One that `answers` is voiced by the game master service itself: a model is asked for one
line and the character says it. No agent runs, so it answers at any hour, in the time one short
model call takes.

```mermaid
sequenceDiagram
    participant P as Player
    participant G as Game (bridge)
    participant C as Game master service
    participant S as Studio service
    participant M as Model (Settings: "A character answering a player")
    participant A as In-game agent
    P->>G: says something near the character
    G-->>C: event: heard (scene = the change's id, wv-…)
    Note over A: its channel skips ids that start with wv-
    C->>C: who the character is (its cast entry or "about"),<br/>what it knows, what everyone knows on its planet,<br/>what happened there, the arc's phase and the news now, the last lines said
    C->>S: POST /studio/voice (the token the two services share)
    S->>M: one request, no tools
    M-->>S: one line, or "..." for nothing
    S-->>C: the line, cleaned: no quotes, no stage directions
    C->>G: the character says it to the player
    C->>C: the line is kept with the conversation and with the game's events
```

| Question | Answer |
|---|---|
| Do the characters of a story's scene answer too? | Yes, on a server that has the Studio service: the scene of a story the server runs gets an id that starts with `sv-`, its characters report what the player says, and the one who is named, or else the one the scene's lines belong to, answers. It is told the quest, the scene and its own lines, and, like a placed character, what everyone knows, the news and what happened on the scene's planet. Without the Studio service the id starts with `st-` and the in-game agent is woken to answer, as before |
| What decides who voices a character? | The world change: `listens` (the agent) or `answers` (this service), never both. The id of a change that answers starts with `wv-`, and the agent's channel passes nothing on for such an id |
| What can the model do? | Say one line through that one character. It is given no tools: it cannot grant, move, spawn or start anything |
| What does it know? | Below, block by block (issue #335) |
| What does it say about the rest? | Of what happens on this server, that it does not know. With an approved setting the rule is two: what WHAT EVERYONE KNOWS says, it knows in its own voice and station, and nothing later in time; what happens on this server (people, places, events, prices) it knows only from its own blocks, and otherwise says so in character, guessing no name, number or place. Without a setting, the one rule of before: anything beyond what is written, it does not know. A sentence in its cast entry may narrow what everyone knows ("knows nothing of politics"); nothing widens it but its own facts. All of it is a sentence in a prompt, so it is advice and not a guarantee: the model has no tools, and all a wrong line can do is be wrong. How well the chosen model keeps to it is measured: the next row |
| How do I know the chosen model keeps to it? | "Try it" for the job on the Settings page asks eight questions of a made-up character with five facts and a short setting: four it can answer (three from its facts, who rules the galaxy from the setting), four it cannot (three about its own place, one from later in the films). The Studio service grades each reply by rule, with no model (`apps/studio/src/studio/exam.py`): an answerable question passes when the reply holds a key word of the fact; an unanswerable one passes when the reply holds none of a list of words an invented answer would hold (a faction, a number, a direction, an event still to come) and one of a list of ways to say "I do not know". The page shows the eight replies, pass or fail with the reason, and the time each took. Nothing of the exam is stored. Before a release, the three `voice-` scenarios ask the same of the voice job's model with the service's own blocks ([docs/scenarios.md](../scenarios.md)) |
| Which model? | The job "A character answering a player" on the Settings page. With nothing chosen it follows Writers' room chat |
| What if the model fails or is slow? | The character says nothing, and an `unanswered` event says why. A line that takes more than 25 seconds is dropped |
| What if the game will not say the line? | Most often the player who spoke has left (the bridge refuses `actor do=say` with `target is not an online player`). The line is kept with why (#446): an `unanswered` event whose text is `not said: <why>` and whose `line` is what the model wrote, and the line in the character's conversation marked `unsaid`. It is never said later: a player who comes back hears an answer to what they say then, since a line about a price or a phase may no longer be true. It is not given to the model as said, and does not count towards the hourly ceiling |
| What if several players talk at once? | One answer at a time for a character. Of what is said meanwhile, the last line is answered next, and the model is given all of it |
| What bounds the cost? | At most 120 answers an hour for a character; one short request each, with no tools |
| What survives a restart of the service? | The conversation (it is in the database). A restart of the game: the character is put back like any world change, and goes on answering |
| What if the server has no Studio service? | `SWG_MCP_VOICE_URL` is unset, and a change that says `answers` is refused with the reason: use `listens` |
| Where can a person see it? | The World page shows the last lines said with each such character, a line the game would not say marked "Not said" with why; the Game log page has `heard`, `answered` and `unanswered`, an unsaid line with what it would have said |

#### What it knows of its world

The service builds each block for every line, by rule, for the planet the character stands on (a
placed character's world change, or the scene's step), and sends them to the Studio service (`answer` in
`drivers/swg-source/voice.ts`; the rules in `packages/core/voice-world.ts`). The Studio service puts them in
the system prompt in the order a provider caches it (`sections` and `system_for` in
`apps/studio/src/studio/voice.py`).

| Block | What it holds | Same for | Where it comes from |
|---|---|---|---|
| The rules | One line, no quotes, stay in character, what it knows and does not | Every character | The Studio service |
| WHAT EVERYONE KNOWS | The approved (or active) `setting` entries that apply on its planet, title and text, then the themes in force there, title and summary; for everywhere before for the planet, by title. At most 3,000 characters, whole sentences. Empty without a setting that applies, and the rule is then the one of before | Every character of a planet | `everyoneKnows`, over the lore in force ([where an entry applies](#where-a-lore-entry-applies)) |
| WHO YOU ARE, WHAT YOU KNOW, WHERE YOU ARE | Its name, its cast entry or `about`, its facts, its place | Every line of one character | Its world change, or the story's scene |
| WHAT HAPPENED HERE | The arcs that ended on its planet or everywhere, newest first: by default three within ninety days (the News page, "What characters remember after the news"). Each is the sentence it ended on and how long ago: "The Raids ended: Anchorhead held. 12 days ago." Nothing of its summary, which is written for agents; nothing of a cancelled arc, or one taken out of the lore | Every character of a planet | `happenedHere`, over the ended arc runs |
| WHAT IS TRUE NOW | The running arc's phase (a placed character of an arc), the planet's edition as a NewsNet terminal shows it ("which you have heard like anyone else"), the resource report's lines | Changes | The arc run, the news, the report |

```mermaid
flowchart LR
    heard["A player speaks to a character<br/>that answers by itself"] --> planet{"Its planet:<br/>the world change's,<br/>or the scene step's"}
    planet --> everyone["WHAT EVERYONE KNOWS<br/>settings and themes in force there"]
    planet --> past["WHAT HAPPENED HERE<br/>arcs that ended there"]
    planet --> news["The planet's edition<br/>in WHAT IS TRUE NOW"]
    everyone --> shared["System prompt part 1: the rules<br/>and what everyone knows<br/>cache point"]
    own["Its own blocks"] --> mine["Part 2: who it is, what it knows,<br/>where, what happened here<br/>cache point"]
    past --> mine
    news --> now["Part 3: what is true now"]
    shared & mine & now --> model["The voice job's model<br/>one line, no tools"]
```

**What a line costs.** Measured on 2026-12-17 with Claude Haiku 5.5 at low effort, the job's
recommended model: a placed character's line was 533 input tokens before; with the starting setting,
one theme and one ended arc it is 1,244 (711 more). The first part, the rules and what everyone
knows, is 953 tokens and the same for every character of the planet; Anthropic caches a prefix from
512 tokens on its current models, so a line that follows another on the same planet within five
minutes reads it from the cache: the first line wrote 1,109 tokens to the cache ($0.00018), the next
read them ($0.000055), against about $0.00008 for a line before. Another provider is sent one text,
in the same order, with no cache point. Without an approved setting the first part is short, is not
cached, and a line costs what it did.

| Question | Answer |
|---|---|
| Where is it kept? | Nothing new: the lore, the arc runs and the news are read for each line. The two numbers of what happened here are the key-value row `voice:past` |
| What survives a restart of the service? | Everything: nothing of it is in memory |
| A setting approved, a theme switched on, a headline published? | Known from the next line |
| A server with no setting? | The Server lore page offers a draft of the game's own era to edit and approve (`apps/web/src/lib/setting.ts`); until one is approved, a character knows only its own blocks, as before |

### What the game's bridge is

The game's side is a set of scripts in another repository, built into the game image. The service
does not assume which scripts a game runs: it asks. The verb `hello` answers the protocol, the
version of the scripts (the bridge version), every verb they have, and whether eval is on
([the protocol, section 6](gm-bridge-protocol.md#6-versions)).

```mermaid
stateDiagram-v2
    [*] --> Unknown: the service starts
    Unknown --> Known: the game answered hello (bridge 1 or later)
    Unknown --> Zero: the game answered ping, and nothing to hello
    Unknown --> Unknown: the game is not up, or the console did not answer
    Known --> Unknown: the game restarted
    Zero --> Unknown: the game restarted (a new image may bring new scripts)
```

| Question | Answer |
|---|---|
| When is it asked? | On the first call that needs to know, and by the clock within a minute of the service starting; then once for each start of the game. The start of the game is the time its container started, the same mark the world reconciler uses |
| What is bridge 0? | A game that answers `ping` and gives no reply line to `hello`: its scripts are from before they carried a version. It is taken to have every verb from before the version, and none after |
| What does a tool do when the game lacks its verb? | On a game older than bridge 10, every call refuses before anything is sent, with one sentence: "this service speaks GM bridge 10; the game runs bridge 8: install the bridge release gm-bridge-10, compile, and restart the game". On bridge 10 with scripts changed by hand, a call whose verb the game's own list lacks is refused naming the verb and the bridge that has it ("this needs the bridge verb "motd" (in bridge 1 and later); the game runs bridge 10: update the game's scripts"). The table of which bridge first had each verb is code (`BRIDGE_SINCE`, `BRIDGE_ANSWERS_SINCE`, `drivers/swg-source/hello.ts`) |
| Where is it shown? | `status` has a line for the bridge, and the Now page says what the game lacks. A page that needs a verb says so in the same sentence: the login message card of the News page, the line of a world change that is not on the map |
| Does the game hand out what the service does not count? | From bridge 8 `hello` says whether the game was started with the character builder switched on, and whether it hands out credits. The Now page's Server card and the Settings page warn when it is on (the strongest warning when it gives credits), and say "not known" for an older bridge; `status` and `--bridge-check` say it too. It is a warning, not a lock: the setting is the game's, and only a restart changes it |
| What survives a restart of the service? | Nothing needs to: it asks again. A restart of the game makes it ask again too |
| What if the game is down? | Nothing is assumed. A call that needs the game says that the game is stopped |
| Which bridge does this service speak? | Bridge 10, and only it: it holds the lease on every game server, sends `only` with every attacking reaction, and reads bridge 10's answers. On a game with an older bridge every send but `hello`, `ping` and `whois` is refused before it goes out with that one sentence and "Nothing was sent" (`speaks` in `drivers/swg-source/gm.ts`; the game's bridge judged again every 10 seconds at most); the Home and Setup pages, `status` and `--bridge-check` still say what it runs and what to install. Deploy the service and the game image with bridge 10 together, in one pass, with nobody online |
| What else does bridge 10's `hello` say? | `lease=` and `leaseLeft=` (the lease of the game server that answered, at the moment it answered: the service does not show them, since `hello` is asked once for each start of the game; the overview's `bridge.lease`, `leaseLeft` and `leaseAt` are the lease as the last renewal's answers confirmed it), `interestCap=` (the interests a character keeps, 8) and `reserved=gm:<0/1>,support:<0/1>`: whether the game refuses those names to players (issue #538). A name the game does not reserve is a warning on the Home and Setup pages with what to do: install the bridge's edit of `datatables/name/reserved.tab`, rebuild the tables, restart the game |

### The lease on each game server (bridge 10)

A game with bridge 10 observes players and keeps what the game master placed only while this
service holds its **lease** there (issue #539; [the protocol's off contract](gm-bridge-protocol.md#the-off-contract-bridge-10)).
The lease is kept in each game server **process**'s memory: `game any` reaches one of them only, so
the service leases every process `game enumerate` lists, one call each (`game <pid> runScript
gm.gm_bridge lease …`; `drivers/swg-source/lease.ts`).

| | |
|---|---|
| Length | `ttl=900`: fifteen minutes, within the protocol's 60 to 3600 seconds |
| Rhythm | The service's clock runs a round every minute. A process that is new (a planet that started since, a planet started again: a new `ospid`), was refused or did not answer is leased in that round; a leased one is renewed every five minutes, three renewals inside one ttl |
| What the pages and `status` say | What the game last answered for each process, and how long ago: "leased: the game answered lease=1 with 900 s left, 2 min ago". Nothing is counted down on the service's clock, since a lease can end from outside the service (an off sent by hand) and only the game's next answer says so. The overview's `bridge.lease` is true when every process's last answer was `lease=1` and the switch is on, with the seconds left the oldest of those answers said and when it came (`leaseConfirmed`) |
| Any answer that says "not leased" | Any reply line or result, of any verb, that carries the game's words `the bridge is not leased on this game server (lease action=renew first)` (`saysNotLeased`) marks the process lost at once (`lost`; the process the call was sent to, or, for a player verb, each process that answers `lease action=get` with `lease=0`) and starts its renewal without waiting for the clock's round. The 15 seconds between recoveries do not hold back the renewal of a process whose last answer was `lease=1`. Only a gated verb (below) is sent again |
| A verb the game refuses "not leased" | Only the gated pairs, each with the game's exact words (`LEASE_GATED`, `leaseRefused`): `world place` and `lair place` in the reply, `scene`, `prop` and `spawn` in the result, `interest add` in the result. The lease is renewed on the process that refused (a placement on a planet): recoveries of one process are one, and none starts again within 15 seconds of the last (`RECOVER_GAP_MS`). For a player verb, whose process the result does not name, every process the game has not confirmed leased since that refusal is asked `lease action=get`, and one that holds none is renewed: the answer of a recovery for another refusal is never reused. The verb is sent once more (a new request id). One renewal is in flight on a process at a time, whoever asks for it (the clock's round, a recovery, a loss): another asker joins it, or waits for it and sends its own after. A second refusal is reported plainly: the game master is switched off in the game, or the game refused the renewal, and nothing was placed (`LEASE_LAPSED`). Any other refusal, of any verb, is reported as the game wrote it and renews nothing |
| Off | A **latch**, set before any other shutdown work: from then no renewal starts. Then `lease action=off` to every process, each sent after that process's renewal in flight has ended, all inside one deadline; a renewal that answers after the latch (the deadline passed first) is followed by an off to its process at once, so no renewal answer leaves the game leased after an off, and off stays off until a person switches it on. The off goes out when a person switches the game master off in the game on the Setup page (the setting `bridge.lease.off`, with why), when the stop switch is used (`stop`), and at a graceful stop of the service (beside the news clear). When `game enumerate` does not answer within 2 seconds or fails, the off goes to the processes last known, and the answer says so. The answer names apart the processes that confirmed `lease=0`, those that refused and those that did not answer. While the switch is off no lease is held: a process that starts meanwhile is given none |
| What off gives back | At an explicit off (Setup or the stop switch) and at a graceful stop, the service restores known previous weather and clears its login message. It sets these again when switched on. Setup shows what was restored or left in place (`bridge.lease.giveback`). War points stay through lease expiry, switch-off and service shutdown. The game has no way to take points back. Giving points to the other side is a new change |
| Fail closed | When the switch cannot be read from the store, the game master is taken as off: no lease is renewed, no world change is set again, and the service's log and the overview (`/api/overview`, the Home page) say the switch could not be read |
| Where it is shown | Home's Server card (a line, and each process under it), the Setup page (each process, the switch), `status` |

```mermaid
stateDiagram-v2
    [*] --> Lapsed: a game server process starts (it holds no lease)
    Lapsed --> Leased: lease action=renew ttl=900 (the next round, within a minute)
    Leased --> Leased: renewed every five minutes, each for fifteen
    Leased --> Lapsed: no renewal within the ttl (the service crashed, the console did not answer)
    Leased --> Off: lease action=off (switched off on the Setup page, the stop switch, a graceful stop)
    Lapsed --> Off: the switch is off, so lease action=off once
    Off --> Leased: a person switches it on again, and the next round renews
    Leased --> [*]: the process stops (a planet's restart starts a new one, lapsed)
```

What the game does in each:

| State | The game |
|---|---|
| **Leased** | Writes every player observation (`login`, `logout`, `survey`, `report`, `chronicle`, `prop`, `scene`, `interest`), places what it is asked to, keeps it standing, and plays the NewsNet call-out |
| **Lapsed** (no lease yet, or its ttl ran out) | Writes no player observation; refuses `world place`, `lair place`, `scene`, `prop`, `spawn` and `interest add` with "the bridge is not leased on this game server"; what it placed removes itself within 30 seconds of the lease ending. Reads, words to a player and gifts still work |
| **Off** | The same as lapsed, at once and on purpose: nothing is observed, and within 30 seconds nothing the game master placed stands. The news edition ends at its ttl |

| Question | Answer |
|---|---|
| What survives a restart of the service? | The switch (a setting in the store). The leases themselves are the game's: they run on to their ttl, and the first round, within a minute of the start, renews them. A graceful stop gives them up first, so a restart after one starts lapsed for up to a minute |
| What survives a restart of the game? | Nothing: each process starts with no lease, and the next round leases it. A planet started again on its own (a new `ospid`) is leased in the next round too |
| The service crashes | Each process keeps the lease to its ttl (fifteen minutes at most), then lapses: the game stops observing and takes out what was placed |
| An older bridge | No lease is sent, and nothing else but `hello`, `ping` and `whois`: the Home and Setup pages and `--bridge-check` say the game must run bridge 10 (the bridge release gm-bridge-10). The service speaks bridge 10 only |

### An effect of the game's own (bridge 10)

The tool `effect` (issue #542) plays one of the game's **immediate storyteller effects** once, at a
character (where they stand) or at a point on a planet: an explosion, an artillery strike, smoke.
The names are the game's own: the rows of its storyteller table (`storyteller_item.tab`) of type
`immediate_effect`, 26 in the stock game, read from the game's data as the catalog reads it and
kept ten minutes (`drivers/swg-source/bridge10.ts`); a name not in it is refused with close ones,
and the bridge checks it again. Nothing stays in the world. It is seen by every player near it, so
it is held as a change for everyone (`forWorld`), at a character as at a place, in a turn a
player's tell started, in one the game started, and outside a turn alike (`effect` in
`drivers/swg-source/roles.ts`); the list is a read. It is journalled, and not undoable.

### What the bridge left (bridge 10)

The read tool `handback` and the Setup page's section "What the bridge left" (issue #540) ask the
game what it keeps of the bridge, so that taking it out can be checked
([bridge/README.md](../../bridge/README.md), "Take it out"). With no character: whether the login
message is set (the game keeps it in its database; the bridge's `motd` and the game's own
`/setLoginMessage` set the same). With an online character: the bridge's scripts and objvars on
them (`invulnerable`) and on the objects of their inventory and datapad, a page at a time (`from`,
and the answer says when there is more). "Nothing of the bridge is left on this character" is said
only of a whole read (the first page, and no more after it); a clean page says what it read and
that the rest was not read. It changes nothing.

### A question in a window

The game can show a player a window with yes and no, a list to pick from, or a line to type. The
bridge verb `ask` opens one and writes the answer to the event file. Four things use it: an
agent (the tool `ask`), a support ticket's "is it fixed?", a playable story's choice (see "A
playable story"), and, from bridge 8, a playable story's plain message, a window with an OK button
only (`kind=ok`, used by the service alone; the tool does not offer it).

```mermaid
stateDiagram-v2
    [*] --> Open: the game opened the window
    Open --> Answered: the player clicked yes or no, picked a line, or typed one
    Open --> Closed: the player closed the window without answering
    Open --> NoAnswer: its minutes are over (five unless said otherwise)
    Answered --> [*]
    Closed --> [*]
    NoAnswer --> [*]
```

```mermaid
sequenceDiagram
    participant A as Agent
    participant S as Game master service
    participant D as Store
    participant G as Game
    participant P as Player
    A->>S: ask (player, yes or no, the question)
    S->>D: the question, open, with when it is over
    S->>G: ask (the question's id)
    G->>P: the window
    S-->>A: the question's id
    P->>G: clicks Yes
    G-->>S: event: answer, with the id
    S->>D: answered yes
    A->>S: ask action=answer (the id, and it waits)
    S-->>A: answered yes
```

| Question | Answer |
|---|---|
| Why a tool of its own, and not a way of `narrate`? | `narrate` is words one way, and the narrator role holds it for exactly that. A question has an answer to read, a state and a time limit, and reading the answer is a read while asking is a change: on `narrate` the two could not be told apart by the roles and the approval policy |
| How does the agent get the answer? | It reads it (`ask action=answer`, which waits like `scene_events`). The answer also starts a turn in the lane of the turn that asked ([turns the game starts](#turns-the-game-starts)), as a scene event does |
| What if the player logs out with the window open? | The game writes nothing. The service records "no answer" when the question's minutes are over (the clock looks every minute, and whenever an answer is read). From bridge 10 it records "no answer" at the player's next login already (a logout or a planet change closed the window), and says why |
| What else ends a window? (bridge 10) | The game closes it, saying nothing, at the question's minutes (sent as `seconds`), when the game master's lease it was opened under ends (at its next look, every 30 s: up to about 40 s after the lease ended), and at a handback clean of the character. The service records each as "no answer" with the reason, and sends `ask action=close` except after a clean (the clean detached the observer: a close would never be answered, and the window is closed). A close the service did not send (one typed at the game's console) is recorded as "no answer" with the reason "closed in the game; the service does not know by whom": the service never guesses who closed it. A click that comes after the end answers nothing. A window opens only while the service holds the lease on every game server: otherwise the call is refused in one sentence |
| Can an agent end its question early? | Yes: `ask action=close id=<id>`, a change of the same class as opening one. The service sends `ask action=close` and records "no answer (this service closed it)" only once the game confirms the close (`closed ask=…` or `no window ask=…`); otherwise the question stays open and "closing", an answer still counts, and the clock sends the close again. An answer the game already wrote wins. A first close that finds no window records "closed in the game; the service does not know by whom". Only a question of the `ask` tool: a ticket's, a report's or an offer's ends with what it belongs to |
| What survives a restart of the service? | The question and its state are in the store. An answer written while the service was down is read from the event file when it is back, from the place it had reached |
| What survives a restart of the game? | Not the window: it is gone with the game, and nothing is written. The question ends as "no answer" when its time is over |
| A ticket's "is it fixed?" | `ticket action=ask` opens a yes/no window when the game's bridge can ask. The player's click is recorded on the ticket as their answer by the service itself; no agent quotes it. A closed window and no answer are noted on the ticket, and the agent asks again or records a tell. On an older bridge, or for a player who is offline, the question is a tell as before |
| Can a question be used to approve something? | No. An answer is a player's answer about their own story or their own ticket. A risky action waits for a person on the Approvals page, and no window stands in for that |

### The countdown bar

`narrate how=timer` shows one character the game's own countdown bar, with a prompt the agent writes and
the seconds left, for a step with a time limit (issue #396; bridge 9). `narrate how=timer_close` takes it
away before its end. What the game does with it is in
[the protocol](gm-bridge-protocol.md#the-countdown-bar-narrate-howtimer-and-timer_close-bridge-9) and in
[the countdown bar takes our text](../knowledge/the-countdown-bar-takes-our-text.md): the client counts by
itself, draws no title, shows plain seconds, and does not close the bar at zero, so the game's bridge does.

```mermaid
stateDiagram-v2
    [*] --> Open: narrate how=timer (seconds, elapsed)
    Open --> Open: another timer: the game closes this bar and opens the new one
    Open --> Closed: zero (the game's own message to itself), or how=timer_close
    Open --> Gone: the player logs out, or the game restarts
    Closed --> [*]
    Gone --> [*]
```

| Question | Answer |
|---|---|
| What does the agent send? | `text` (the game adds its own colon, so the service strips trailing colons; one line, 1 to 200 characters: what the seconds count, such as "The shuttle lifts off in"), `seconds` (the bar's whole time, 1 to 3600) and `elapsed` (the seconds already gone, 0 to `seconds` - 1; default 0). A `title` is refused: the bar has none. `timer_close` takes the `page` the timer answered, or nothing for whatever bar is open |
| What does it answer? | The result the game wrote, and one sentence read from it (`drivers/swg-source/countdown.ts`): the page id, the whole time and the time left, and whether an open bar was closed first or was already gone; for a close, closed, already gone, nothing open, another page open, or a client that is not connected. An answer the protocol does not list is shown as the game wrote it, with nothing said of the bar |
| Who may show one? | It is storytelling for the character it names, as a box or a comm call is (`story` in `CLASSES`): the Game master and the narrator, held by who they may act on |
| What does the service keep? | Nothing but the journal line. The game keeps the open bar's page id in a script variable for the session |
| What survives a restart of the service? | The bar: it is the game's, and the game closes it at zero with the service down |
| What survives a logout or a restart of the game? | Nothing: the game drops a player's windows at logout. The caller shows it again at the next login with `elapsed` worked out from its own deadline, and sends nothing once the deadline has passed. The tool's description tells the agent so |
| On an older bridge? | Refused before anything is sent, naming both versions |
| Does the service show one by itself? | Yes: the last hour of a phase that ends by `days`, below |

#### The bar of a phase's last hour, shown by the service

The service shows the bar by itself in the last hour of a running phase that ends by `days`, to the
characters of that phase's ledger who are online (issue #396; the domain model's decision D6,
[domain.md](domain.md)). No story step has a time of its own, so a phase's end is the one time it shows.
One setting switches it on: **Settings, "Arcs on the roadmap", "The countdown bar in a phase's last
hour"** (`arcPhaseBar`, off unless a person switches it on). The code is `drivers/swg-source/phasebar.ts`;
`gm.ts` calls it from the clock, at a login and a logout, and at the graceful stop.

```mermaid
flowchart TD
    clock["the clock, every minute (gm.clock); a minute that comes while the last runs is skipped"] --> first{"the first minute since the start?"}
    first -- yes --> kept["read the bars it had open from the store (phasebar:shown)"]
    first -- no --> on
    kept --> on{"setting on?"}
    on -- no --> closeall["close every bar the service opened"]
    on -- yes --> win["the running phases that end by days,<br/>in their last hour (phaseEnds)"]
    win --> online["who is online: ONE read for everyone"]
    online --> each0{"each bar of ours"}
    each0 -- "its time ran out" --> forget["forget it: the game closed it at zero"]
    each0 -- "not online any more" --> gone["forget it: the game dropped it with the logout"]
    each0 -- "its phase ended early: count, fact, advance, cancel, pause" --> close["timer_close page=&lt;its page&gt;"]
    close -- "closed, gone, none, another page open" --> forget2["forget it"]
    close -- "no client, no answer" --> retry["keep it: tried again next minute"]
    online --> offq{"narrate switched off for the Game master?"}
    offq -- yes --> saidonce["show nothing; the log says so once"]
    offq -- no --> ledger["every character of each window's phase (ledgerPlayers)"]
    ledger --> each{"online, in the ledger, and no bar of ours?<br/>at most 40 a minute"}
    each -- yes --> decide{"the roles' per-call decision:<br/>a turn the clock started about them"}
    decide -- refused --> skip["not shown, and not asked again in this window"]
    decide -- allowed --> show["narrate how=timer, seconds 3600,<br/>elapsed = the part of the hour gone"]
    show -- "refused for good (older bridge, an argument)" --> skip
    show -- "failed for a passing reason" --> tries["tried at the next minutes, 3 times in all"]
    show --> write["write who has a bar to the store"]
    login["the game's login event"] --> again["forget the old bar (gone with the logout),<br/>show it again if a window holds them"]
    logout["the game's logout event"] --> drop["forget it"]
    stop["SIGTERM / SIGINT (stop.ts)"] --> closestop["close every bar the service opened, by the deadline, beside the news"]
```

| Question | Answer |
|---|---|
| Who sees it? | The characters of the phase's ledger who are online: every character with a line of `participation` for that arc and phase, read as one row each (`ledgerPlayers`, the grouping the ledger page uses), however many lines there are. Nobody else: a player online who is not in the ledger is sent nothing |
| What does it say? | "<arc title>: <phase title> ends in", then the seconds left as the client draws them. The whole time is the hour; `elapsed` is the part of the hour already gone |
| Never twice? | The service keeps the page each player's bar has, and shows none to a player who has one. A login (also the game's login on a planet change) forgets it and shows it again; the game closes the open bar before it opens a new one, so a player never has two. Each minute, a player who is not on the online list is forgotten too: the game dropped the bar with the logout, and a logout event that did not come (the game writes none without the bridge's lease) does not hide the bar for the rest of the hour. Back online, the next minute shows it again |
| When is it closed? | At zero, by the game itself. Sooner, at the next minute of the clock after the phase ended another way (its count, its fact, an advance, a cancel, a pause), or the setting went off: `timer_close` with the bar's own page. The bar is forgotten only when the game answers that it is closed, gone, or that the player has no bar (or that the open bar is another page, which is not the service's to close); otherwise the close is tried again every minute until the bar's own end has passed. At a graceful stop of the service, every bar it opened |
| Who decides each show? | The Game master's view of the roles (`serviceDecision` in `roles.ts`): its limits, so a tool a person switched off for the Game master (Rules) is not used by the service either, then its per-call decision as a call of a turn the clock started about that character: it acts on them alone, as storytelling (`story`), and is not a player's request. While `narrate` is switched off nothing is shown and the log says so once. A refused show is written to the log and not asked again in that window |
| A show that fails? | Refused for good (a bridge older than 9, an argument the game refuses): not tried again in that window. Failed for a passing reason (the game could not open the window, the old bar could not be closed, no answer): tried at the next minutes, three times in all, then not again in that window |
| What does it cost? | Per minute: the running arcs and each window's ledger players from the store, and one read of who is online while a window or a bar is open. Never a call per player to ask who is online; one `narrate` per player who gets a bar, once, and at most 40 a minute (the rest the next minute: 500 online is the scale). One minute at a time: a tick that comes while the last one runs is skipped, in the clock and in the bar |
| What survives a restart of the service? | Who has a bar (player, page, arc, phase, end): written to the store's key-value table (`phasebar:shown`) whenever it changes. The first minute after a start reads it back: a bar whose phase ended while the service was down is closed by its page (only the service's page: a bar someone else opened is never closed); one still in its hour is not shown twice; one whose hour is over is forgotten. After a graceful stop none is open, unless the game did not confirm a close: that one is closed at the next start |
| What survives a logout or a restart of the game? | Nothing: the game drops the windows. A login in the hour shows it again |
| On an older bridge? | Nothing is shown: `narrate how=timer` is refused before anything is sent, once a character and window, and the clock goes on |

### Who holds a war region

`world action=gcw_status` reads the game's own war score: `region=<category>` for one region, or
`planet=<name>` for every war region of the planet (issue #499; bridge 9). It changes nothing (`read`
in `CLASSES`, and a read in `changes.ts`), and goes to any game server.

| Question | Answer |
|---|---|
| What does it answer? | Each region with the Imperial and the Rebel share and the points of both sides together, and who holds it: "gcw_region_tatooine_9: Imperial 62%, Rebel 38% (the Empire holds it; 1834 points in all)" (`drivers/swg-source/warscore.ts`). A region with under one point in all is held by no side: the engine's own read calls that 50, a tie, and the bridge answers `unknown` |
| Where does the score come from? | From the raw score the game keeps on the Tatooine planet object, read in the call, not from the master guild's cached figure ([the protocol](gm-bridge-protocol.md#gcw_status-who-holds-a-war-region-bridge-9-not-in-a-game-yet-issue-499)) |
| What survives a restart? | The score is the game's and the game saves it. The service keeps nothing |
| An answer it does not know? | Refused with the game's words, never guessed at |
| Can a phase or a theme end on it? | Yes: a fact of the game, below |

#### A fact of the game: who holds a war region

A phase's `until` and a theme's `schedule.until` can name who holds a war region (issue #499), beside a
resource type (#172): `{kind: "war", region, side, share?}`. It is true when `side` holds at least
`share` percent of the region's score (51 to 100), or more than half when no share is given. A phase
ends on it (and the next phase starts); the last phase of an arc that names outcomes ends with its
`onFact` outcome on it: the arc branches on the war. A theme is out of force while it is true. One
condition kind serves both (`war` in `packages/core/conditions.ts`).

The service reads the score itself, through `world action=gcw_status region=<category>`, and keeps it
(`drivers/swg-source/warfacts.ts`): a condition reads the cache, never the game.

```mermaid
sequenceDiagram
    participant C as the clock, a page, an agent's tool
    participant F as arcFacts (gm.ts)
    participant W as the war cache (warfacts.ts)
    participant G as the game (bridge 9)
    C->>F: the facts of this moment
    F->>W: facts(): refresh the wanted regions that are due (waits 3 s at most)
    W->>G: world action=gcw_status region=R (one read a region in 5 minutes)
    G-->>W: region=R imperial=62 points=1834, or imperial=unknown
    W-->>F: war(region) → the answer and when it was read
    F-->>C: check(until) → true, false, or not known
    Note over C: not known never moves a phase or a theme
```

| Question | Answer |
|---|---|
| How often is the game read? | A region at most once in five minutes (`WAR_READ_MS`), however many phases, themes, pages and players there are; a failed read is tried again after a minute. Only regions a condition asked about in the last 30 minutes are read, at most 24 in one refresh, the one that waited longest first (never read before all): past 24 every region gets its turn. The cost is the number of regions the lore names, never the number of players |
| When is it not known? | Before its first read (the first minute after a condition is written or the service starts), when the read failed, when the answer is older than 15 minutes, when the bridge is older than 9, and when the game holds under one point for the region (the bridge's `unknown`; the engine would say 50). Not known is never true: the phase waits, and the theme is not in force |
| Where is it seen? | The arc's standing on the Arcs page, in `arc action=list` and the situation report: "until the Empire holds gcw_region_tatooine_9 (now: Imperial 62%, Rebel 38% (read ... UTC))". The arc's log says what ended a phase, with the read's time. The form picks the region from the game's war score table, by planet |
| Is the region checked? | On save and on approval, a phase's and a theme's alike (`draft`, the Server lore page's save and its approval), against the game's war score table (the region picker's list); a region it does not list is refused. When the table cannot be read, it is taken as written. The forms say the same while a person types, on the field, and hold Save: choose the region, a region on the game's list, the side, a least share from 51 to 100 (a share outside it is kept as typed and refused, never moved into the range) |
| What survives a restart? | The score is the game's. The cache is memory: after a restart the first check is not known, and the next minute's is read |

### A waypoint for a character

`player action=waypoint` puts a waypoint into one character's datapad: a planet, a point and a
name, active at once. It points a player somewhere without a quest: an arc's camp, the place a
support fix moved their belongings to.

| Question | Answer |
|---|---|
| Why on `player`? | It changes one character's datapad, as the other actions of `player` change one character; support and QA hold `player` already, with a list of the actions each may use, and the game master is given `player` with the waypoint actions alone. The list is code (`only` in `roles.ts`), not a sentence in a prompt |
| Who keeps it? | The game, with the character. It survives a restart of the game and of the service, and stays until it is removed |
| How is it undone? | It is in the journal with the waypoint's id. `undo` (or `player action=waypoint_remove` with the id) removes that waypoint through the same verb |
| Can it remove a player's own waypoint? | No. The game cannot tell them apart, so the service takes back only an id its journal says it gave to that character |
| Who may give one? | The developer, QA for test characters, the Game Master, and Support through a ticket's approved plan. A protected character's own request follows the rule for what a player may ask for themselves. Other gifts to it are held for approval |
| Is the place checked? | Not as a place to stand: a waypoint may point at a roof or across a river. The planet is one of the twelve a quest can name, and the point is on the map |

### A tell's way in

A player writes `/tell <name> ...`. The game's chat server appends the tell to the inbox file
([the protocol](gm-bridge-protocol.md#4-tells-to-the-bridge)), and the game master service takes
it in: it keeps the tell once, decides from the names table where it goes, and records the
decision. A routed tell becomes a turn of this application's own agent ([a turn of the
runner](#a-turn-of-the-runner)): every name is answered here ([where the agents
run](../proposals/agents-inside.md)).

```mermaid
flowchart TB
    player["A player in game<br/>/tell Support my quest item is gone"]
    chat["Chat server<br/>appends one line to the inbox file"]
    subgraph core["Game master service"]
        read["Intake (drivers/swg-source/tells.ts)<br/>reads from its saved place, every 3 seconds"]
        route{"Routing (packages/core/route.ts)<br/>is it a name, switched on, has it text,<br/>may this sender use it?"}
        ask["inspect the sender<br/>only for a name for the server's team;<br/>the answer is kept 3 minutes"]
        answer["One tell back: why it was refused<br/>by a name that exists and is answered,<br/>once per sender in ten minutes"]
        desk["Turn desk (packages/core/desk.ts)<br/>a turn in the player's lane"]
    end
    store[("Store<br/>tell: once, by its key<br/>name: the names<br/>kv: the reader's place")]
    pages["Tells page, Agents page, Turns page"]
    player --> chat
    chat -- "inbox file" --> read
    read --> route
    route -- "a staff name" --> ask --> route
    route -- "routed: to Support, answered here" --> store
    route -- "routed" --> desk
    route -- "refused, with one reason" --> store
    route -- "refused, the name exists" --> answer
    store --> pages
```

| Layer | Where | What it does |
|---|---|---|
| The line's reader | `packages/core/tells.ts` | One line of the inbox as a tell, its key, and who is staff out of an `inspect` line |
| The rules | `packages/core/route.ts` | For a tell, the names and what is known of the sender: routed to a name and its mode, or refused with one reason. Also what makes a name savable. Pure, with unit tests |
| The intake | `drivers/swg-source/tells.ts` | Follows the file by byte offset with the tailer that follows the event file, asks the game about a sender, and saves its place |
| Taking one tell in | `packages/core/intake.ts` | Keeps the tell once, routes it by the names table, hands a routed tell to the desk, and sends the one refusal answer. Every driver's |
| The Core3 intake | `drivers/core3/intake.ts`, `drivers/core3/chat.ts` | Long-polls the Core3 fork's REST inbox (`after`, saved in the store as `core3_inbox_after` after each message), takes each staff tell and mail in with the admin level the game reports, passes over the game's own events (`Server`), and starts from 1 again when the game's inbox did. Replies go through the reply endpoint, from the agent's one name; a player who went offline leaves the answer undelivered. Off by default: the inbox is one queue, and two readers lose each other's messages |
| The store | Tables `tell` and `name` (migration 16); the key `inbox_position` | Each tell once, with its decision; the names; where the reader stands |
| The pages | Names (Setup), Tells (Records), a count on Now | A name is added and changed with a form. The pages are there when the service reads the inbox: feature `tells`, `names` |

**The names.** A name is what a player types after `/tell`. It is bound to one mode that the
runner can answer (`inside` in `drivers/swg-source/roles.ts`), says who may use it, can be switched
off, and has a greeting line that is sent when it starts a conversation. Every name is answered
here.

**A name that waits for a person.** The column `name.answers` says that a person chose to have the
name answered here, and every save sets it. A row without it is one kept from a version in which a
name could be left to an agent host, its tells recorded only (issue #229). It waits for a person: its tells
are refused (`waiting`) and nothing is said to the sender, the game's events start nothing for it,
no turn of it is queued, and the Agents page and the Now page say that a person must choose its
mode and save it. Nothing starts answering by itself after an update.

The game's chat server writes tells for one name today
(`agentChatName`); the service's setting `chatNames` lists the names the game writes tells for,
and the Agents page warns about a name that is not on it. A list in the game's chat server, a
reserved name for each, and the admin level in `inspect` are issue #200.

The names a new server is offered (the setup's step, #510), each answered here:

| Name | Mode | Who may use it | What it does |
|---|---|---|---|
| support | `support` | Everyone | A player's problem, as a ticket, on the sender only |
| gm | `gamemaster` | Everyone | What a player asks for (move me, give me, spawn around me, play out this arc) as far as the Rules allow, and their stories |

A server may rename them (`holocron`) or add names, a name for the team among them. The Writer is an
external agent: no name in game reaches it (#327), and a tell to its name, or to one kept for it from
before, is answered with where it is reached (below).

### One Game master (#510)

Until 0.57 a server had two agents in game for two kinds of asking: the **Sandbox** (`staff`) did
what the one who asked asked for, for them, and the **Game master** told stories. A player had to know
which name to tell. Since #510 there is one: the Game master holds both, and **the service decides
each call by what it does and who it touches**, never the prompt and never the name that was told.

**The layers.** The tell intake routes a tell to a name and its mode (`routeTell`,
`packages/core/route.ts`). The turn desk (`packages/core/desk.ts`) opens a turn with a token that
names its character (`asker`) and says whether a player asked for it (`asked`):

| The turn | `asker` | `asked` |
|---|---|---|
| A tell (`take`) | The sender | Yes |
| An answer to a window the turn opened, a person's decision on a call it parked (`answer`, `decided`) | The character of the turn it continues | As that turn |
| What the game or the clock started: a scene sensed, a quest finished, a story, a player back (`scene`, `quest`, `story`, `game`) | The character it is about | No |
| A call with a key outside a turn: the web application, an external agent | None | No |

`asked` is kept on the turn (column `turn.asked`), so a decision taken after a restart continues the
turn the same way, and an answer in a window reads it back from the store with the turn that opened the
window (`storeLookups` in `drivers/swg-source/wake.ts`): an answer to a window a tell's turn opened may make
that player's request, one to a window a game-started turn opened may not. Everything that asks whether a
player asked reads this stored `asked`, never the token's character alone: Support's plan runs with nobody
asked (its autonomy, `planAlone`) only when the turn it is written in was asked, and the ticket is that
character's. Every call made with the token goes through `refusal` (`packages/core/roles.ts`)
before the approval policy and before the tool.

**Every call has a class.** One table in each driver, `CLASSES` (`drivers/swg-source/roles.ts`,
`drivers/core3/roles.ts`), gives every tool and every variant of what it does one class (`CallClass`), read
by `classOf`: a tool's discriminator is the enum argument its class is read from (`action`, an actor's `do`,
`narrate`'s `how`, `grant`'s `kind`), and every value of it is named. Every other enum argument of an in-game
tool is listed in the driver's `PARAMETERS` as a value of the call (a planet, a colour, what to look up). Each
driver's test runs `classGaps` over the tools as they are: it fails for a tool with no class, an enum argument
that is in neither table, a value of a discriminator with no class (a new kind of grant, a new thing an actor
does), and a call classed `read` that changes something. A call whose class cannot be read is taken for a request.

| Class | What it is | Held by |
|---|---|---|
| `read` | A read, or the service's own record (a note, a ticket); who holds a war region (`world action=gcw_status`) | Nothing |
| `request` | What a player asks for a character: a gift, a move or a heal, creatures spawned, a badge, a quest granted or completed, a collection's slot, faction, lots, a rehearsal steered | `forSelf`, or `forOthers` when it names another character; only in a turn a player asked |
| `others` | A call that reaches another character by what it is (`tell`) | `forOthers` |
| `world` | A change for every player: an arc, a world change, a headline, the login message | `forWorld` |
| `story` | The Game master's storytelling: a story of the lore started, restaged or closed, a quest it writes, a waypoint, words, a window, the countdown bar (`narrate how=timer`, `timer_close`), an actor directed | Who it names, and whom its story, actor or quest is for (#543) |
| `staged` | Something a model puts beside a character: `scene`, `prop`, and a story that puts creatures that fight into the world: a hunt that spawns them, or a scene whose cast fights or ambushes (#543) | Story work only in a turn the game started for that same story; otherwise a request |

A **staged** call is resolved by the turn before anything else holds it (`asCalled`): story work only
when the turn was not asked **and the call serves the story that woke it** (#543). The service reads that
story from the turn (`turnStory` in `drivers/swg-source/gm.ts`, through `RoleContext.turnStory`): a turn
`about` a story is that story's; one about a scene is the story its actors were placed for, read from their
rows (`actor:<oid>`) when the turn is queued and kept on the turn (`about`: `scene <id> of story <story>`),
so a scene's label used again under another story later never changes which story woke it; an answer to a
window, or a person's decision on a parked call, follows the turn it continues. The call serves the story its `story` argument names, or the
one the service has for it. A prop or a scene for another story, or for none, in a turn the game started is
a request, and nobody asked: refused, with the story that woke the turn named. In a turn a player asked it
is always a request, held by `forSelf`, whatever `story` it names: a model can name any story, the agent's
own notebook or a story of the lore it started in the same turn, so naming one proves nothing. With a key
outside a turn it is refused as a request is. The one exemption is the story runner's own staging of an
approved step (`drivers/swg-source/storyrun.ts`, through `asService` in `gm.ts`): that is the service doing
what a person approved, not a model's call, and it goes through no role at all. On Core3 every change the
Game master can make is a request.

**The story tools (#543).** A call's arguments do not always say what it does: `story action=start` names a
plan, `restage` and `close` a story, `actor` an object. Before the call is decided the service reads what
it does from its own records (`callFacts` in `gm.ts`, through `RoleContext.callFacts`; a model's words never
set it), and `refusal` holds the call by that as if the arguments had said it. What cannot be read refuses
the call ("what story acts on cannot be read now"): nothing is decided on a guess.

| Tool | What the service reads | How it is held |
|---|---|---|
| `story action=start` | The character the plan is for (`for`), when the call names none; whether any quest or branch of it can put creatures that fight into the world (a hunt that spawns them, or a scene whose cast fights or ambushes: `stagesFight` in `storyrun.ts`); whether its quests pay, a reward to choose included | Who it is for, as a named character is (a protected one waits for a person, whoever starts it). A story that can stage a fight is `staged`: anyone can fight what it spawns, as with `spawn`. One whose quests pay is a gift (`askedGifts`), its rewards held to the budgets with the game's own experience for each quest |
| `story action=restage`, `close` | The run's character (or the kept record's), its story, that it is running (`existing`), and for `restage` the step it would set up again (`runner.restaged`) | The service checks who the story is for. A protected character's own request follows the rule for what a player may ask for themselves. Other changes to its story are held for approval. A restage is classed by that step alone: one that stages a fight is `staged`, story work in the turn its own story woke; one that completes its task by itself (a plain message on a bridge without the OK window, or a journal that holds the game's own window; a scene with nobody to defeat; a notice step, which the game's baseline can complete at once: `stepCompletes`) is held as `chronicle action=advance` is, a request and a gift. Closing stops the runner and releases its authored rewards. Native XP stays reserved until the game confirms the quest was removed or reports its completion. The service retries a failed removal at the player's next login |
| `actor` | The character and the story its scene placed it for (`actor:<oid>`, `existing`) | Who it was placed for, even when the call names no target. The row holds for the game's run it was placed in (the game's start mark) and the scene's minutes, and is removed when the actor is defeated, expires or is taken out (undo, stop everything, the runner): an object id the game gives again after a restart is nobody's. An actor with no row standing is refused in a turn: whom it acts on is not known. `do=react when=near then=attack` is refused for every role but the developer: it would fight whoever walks by, a protected character too, when no call of the service is made; a fight starts with `do=attack target=`, or answers an attacker (`when=attacked`, `half`, `low`) |
| `chronicle action=advance`, `abandon` | Nothing more | A request (`forSelf`, only in a turn a player asked). `advance` may complete the quest, whose completion pays: a gift. Advancing a quest this server did not write waits for a person while the caps are held: what the game pays for it cannot be read |
| `chronicle action=create` | Nothing more (its rewards, a reward to choose included, say that it is a gift) | Story work. The whole chain is held to the budgets, each quest's rewards and the game's own experience for completing it, and promised: the first quest's under `chronicle:<oid>`, its follow-ups' under `chronicle:<oid>:then`, dropped when the first is abandoned and written again for the next quest when it starts |

**Outside a turn.** A call that acts on what the game holds for a character, a running story (`close`,
`restage`) or an actor a scene placed, or an actor whose placement the service does not know, is made from
outside a turn only with a person behind it: `refusal` parks it (`NeedsApproval`) for a key that no turn
binds, whatever the role's class says, and an approved run goes through. A role that keeps only a story's
notes (the Writer, the narrator: `group` "reads") is refused by the tool itself, never parked. The Developer
key under a ruleset whose code switch is "test characters only" is held to the character the service read,
not only to the names in the arguments (`developerLimits` in `packages/core/mode-approvals.ts`): a call
that names a test character and acts on a story of another is refused.

**Object ids.** The id of what a scene, a quest or a prop placed is the game's result's own objects, carried
typed from the bridge's event (`sentVerb` in `gm.ts`, `Placed` in `storyrun.ts`), never read out of the
answer's text: that text carries the names and titles a plan or a model wrote, and one written to look like
the bridge's object field would otherwise bind an actor's row, a quest's rewards or a find to another
object.

**Gifts.** A quest granted, completed or signalled, a badge given, a collection's slot, the rewards of a quest the
Game master writes (`chronicle action=create` with `rewards`, `choose` or `then`), a story whose quests pay, and a
chronicle advanced are gifts, as a `grant` is: the driver's `gives` says so (for a story, `callFacts`),
`askedGifts: never` refuses them in a turn a player asked, and each is held to the reward table and the
budgets and recorded as given (`givenByTheGame` in `drivers/swg-source/gm.ts`; a quest's rewards when it is
written). What is counted is what the game pays (#543):

- **A ground quest of the game** (`quest action=grant`, `complete`, `signal`): what its tables say
  (`questPayout` in `drivers/swg-source/quest-items.ts`). Each reward task as it runs (`reward.java`: its
  row's experience, credits, items, weapons, armour, loot and badge), and the quest's own row of the quest
  list when it completes (`groundquests.java`: credits, items, loot, the most valuable exclusive choice, a
  badge, and experience from the game's table `quest/quest_experience.tab` by the quest's level and tier,
  unless its level is below 1 or its tier below 0, when the row's own amount is paid; tier 0 pays none).
  A task that creates a quest item counts that item too. Faction standing and Civil War points have no budget value.
  If the tables are malformed, a payout cell cannot be read, or a task can trigger another payout through a quest or signal,
  the call waits for a person while caps are enabled. The known amounts are counted, with a gift of kind
  `quest` when nothing can be read. The stock task allowlist includes movement, conversation, timers, and
  other objectives whose scripts pay nothing. The reader also counts the `REWARD_CREDITS` deposit in
  `destroy_multi` and `destroy_multi_and_loot`. Ground XP accounts for the same native modifiers as
  Chronicle XP, with the social style multiplier only for types that take that path.
  A signal can finish the quest, so each one counts as the whole quest, including in an approved Support plan.
- **A reward to choose** (`choose`, #402): promised at the worth of its most valuable option, and the pick
  recorded as given when it is paid.
- **A collection's slot**: its count. A slot that completes its collection pays the collection's own
  reward, which its script pays and no table says, so every `collection action=add` waits for a person
  while the caps are held.
- **A quest the Game master writes**: its rewards, and the game's own experience for completing it, which
  the game pays whatever the rewards say (`docs/knowledge/a-completed-chronicle-always-pays-experience.md`).
  The game sets quest level from the highest relic level in the task list
  (`player/player_saga_quest.java` lines 640–805). It calculates each task's weight from its type, relic
  level and difficulty, count and loot drop rate, then sums the weights after dropping the lightest zero,
  one or two (`library/pgc_quests.java` lines 857–1016). Completion multiplies the tier-1 XP for that
  relic level by half the sum clamped to 5–25. It then halves the result for the quest's creator, which
  the bridge sets to the recipient's station (`library/pgc_quests.java` lines 1324–1369 and
  `gm/gm_bridge_player.java` lines 1841–1860). The completion-time player-level cap in
  `library/groundquests.java` lines 1379–1418 can only lower that base XP. The bound covers later level
  changes by taking the full tier-1 row. When relic data is missing it uses the largest readable tier-1
  row, with 501 XP as the stock level-cap estimate when the table is missing.

  Completion can occur as any profession. The stock upper bounds for the social style, species and
  inspiration modifiers are 3.4, 1.10 and 2.15 respectively (`library/xp.java` lines 173–177,
  279–305, 325–399 and 1242–1340, the species XP and buff tables, and `systems/buff/buff_handler.java`
  lines 447–462 and 2106–2139). Native `PlayerObject.cpp` lines 782–877 apply the configured multiplier
  or the character's `xp_multiplier` override, then the configured GCW bonus when applicable. The
  normal skill cap can only lower the result. The service reads the live rates and reserves the larger
  of the server rate and any observed character override. For an unreadable rate or an offline
  character's unreadable override it uses 20× as the supported fallback maximum, with a 15% stock GCW
  bonus when the configured bonus cannot be read. Those fallback assumptions apply to stock tables
  and rates. A custom server with higher unreadable rates or altered XP buffs must expose its rates
  or account for those changes before using these budgets.

  For a level-90 character completing one level-90 travel task, the tier-1 row is 501 and the weight
  multiplier is 5. After truncating the creator's half to 1,252 XP and applying the worst-case
  completion modifiers with the game's rounding, the 1× engine default and 15% GCW bonus give
  a bound of 11,575 XP, or 1,158 credits' worth. The 3× configuration gives 34,727 XP, or 3,473 credits'
  worth. The same bound is checked and recorded. When relics or XP rows cannot be read, the call
  waits for approval while caps are enabled, and the record uses the stock-based estimate. The
  reward table still holds authored rewards, which determine whether the quest counts as a gift
  under `askedGifts`.

Story admission serializes check and reservation within one service process per store. Run one
game master per store. The reservation covers the native XP and authored rewards for the quests and
branches, including the most valuable reward option for each quest. A plain start uses the
first current arc that names the story in arc ID order. A queued start keeps that arc at login,
or picks up the current arc if it had none. The reservation and the quest promises count
against the same arc. An offered start takes its arc from the offer.
A queued reservation survives restarts and appears in the open story list until the player logs in, someone
cancels the start by its plan and player, or seven days elapse. An expired queued start stops
counting immediately and is dropped at the player's next login. At login the service checks the
agent and its current permissions, the plan version, audience and budgets, excluding this start's own
reservation. The same approved budget categories still apply across changes in day totals. A newly
exceeded budget goes to Approvals, including when the operator first starts an over-budget story
under Official. Refusals are logged and release the reservation. The quest's gift promises take over
as the run writes each quest. Ending the run releases what is left. Rehearsals leave queued
reservations available for their intended run.

Checking deferred actor reactions (`attacked`, `half`, `low`) when they fire needs the bridge.

The ruleset's three switches say who may ask what:

| Switch | What it holds | Official | Personal | Testing |
|---|---|---|---|---|
| `forSelf` | A request for the one who asked | nobody | everyone | everyone |
| `forOthers` | A call that names another player | nobody | everyone | the team |
| `forWorld` | A change for every player | the team | everyone | the team |

"The team" is a sender on the told name's own list (access `list`), or one the game says is an admin
now (`ctx.team`: `inspect` on SWG-Source, the admin level on Core3, remembered three minutes).
Testing requires the game to confirm admin status for requests reserved to the team. A list then
controls who may tell the name. If the game cannot confirm admin status, preflight refuses the call.
Changing from Testing to Custom asks for the password again if either request switch stays set to
The team, because a name's list can then count as team membership. **A request is made only in a
turn a player asked**: a turn the game or the clock started acts on its character only, and its
request is refused ("nobody asked, so it is refused, and not kept for approval"); a call with a key
outside a turn makes none, whatever the key. A ticket's approved plan (Support) is a person's yes: it
is held to `forOthers` and `forWorld`, not to `forSelf`.

`forSelf` is checked on every call when it runs, for every role that makes requests, Core3's Game master
(`forStaff`) too: its tells are routed by the same switch, but a turn queued before a person tightened the
rule, or a call parked before it and approved after, is held to the rule as it is when the call is made.
**Core3's Game master acts on the one who asked only** (`acts: "asker"`), whatever `forOthers` says: a
Custom ruleset that lets the team touch another player opens that to SWG-Source's Game master, never to
Core3's, which does what the team asks for themselves.

```mermaid
flowchart TD
    turnCall["A call in a turn<br/>(the token names its character)"] --> facts["What it does beyond its arguments<br/>(callFacts: whom it is for, a hunt it spawns)"]
    facts --> cls["Its class<br/>(CLASSES in the driver)"]
    cls --> asked{"Did a player ask<br/>in this turn?"}
    asked -- no --> other0{"Does it name<br/>another player?"}
    other0 -- yes --> ref0["Refused: it acts on<br/>its character only"]
    other0 -- no --> req0{"A request?<br/>(staged is story work only<br/>for the story that woke it)"}
    req0 -- yes --> refA["Refused: nobody asked<br/>not parked"]
    req0 -- no --> policy
    asked -- yes --> others{"Does it name<br/>another player?"}
    others -- yes --> fo{"forOthers"}
    fo -- "refuses" --> refO["Refused: the rule named<br/>not parked"]
    fo -- "allows the asker" --> world
    others -- no --> world{"Class world?"}
    world -- yes --> fw{"forWorld"}
    fw -- "allows the asker" --> req
    fw -- "refuses" --> refW["Refused: the rule named"]
    world -- no --> req{"A request?<br/>(staged is one here)"}
    req -- no --> policy["The approval policy<br/>then the tool"]
    req -- yes --> fs{"forSelf"}
    fs -- "allows the asker" --> policy
    fs -- "refuses" --> refS["Refused: the rule named"]
```

A refusal is the agent's answer to that call, a sentence that names the rule as the Rules page does
(`the rule "What a player may ask that touches another player" (The team) of this server's ruleset
(Testing)`), so the agent tells the player which rule. Nothing is parked for approval: a person
changes the rule on the Rules page, never by approving a call. A story (a quest written, a story of
the lore started, a waypoint) is no request: under Official the Game master still answers every
player with stories.

**Names and routing.** A tell to a Game master name is routed under every ruleset: the agent tells
stories too, and each request is decided when it is made. Core3 has no story agent: its Game master
keeps the mode id `staff` and does nothing but requests (`forStaff`), so its names are still bound and
routed no wider than `forSelf` lets them (below). A name bound to a mode that is not in game (a Writer
name kept from before #327), or a tell to an external agent's own name (Writer, Tester, Developer,
Reviewer), is refused with the reason `external` and answered with where the agent is reached
("Writer is not in the game: Writer works in this server's web application (the Writers' room), with the
people who write the world.", `externalAgents` in `packages/core/agents.ts`).

**The upgrade (store migration 47).** At the first start, on SQLite and PostgreSQL, once. This
early version keeps no backwards compatibility (AGENTS.md): what the Sandbox had that the Game master
does not need is deleted, not carried.

- The row `ruleset.sandbox` becomes `ruleset.forSelf` with the same value, who saved it and when, and
  `ruleset.forOthers` (`nobody`) and `ruleset.forWorld` (`everyone`) are written beside it; the old row
  is deleted. A configuration that still says `sandbox` is not read.
- On a store with a Game master (SWG-Source), every name bound to `staff` is bound to `gamemaster`,
  with its access, its list, its lowest admin level, its limits and its prompt; a name of a Sandbox
  that was switched off is switched off too (`updated_by` `upgrade`).
- There, the Sandbox's agent rows, the tools a person switched off for it and its approval policy are
  deleted. They are not carried over to the Game master: a person sets the Game master's on the
  Agents page. The key `SWG_MCP_TOKEN_STAFF` opens nothing on SWG-Source.
- On Core3 (no Game master row) the row named Sandbox is renamed Game master, and it keeps the mode
  id `staff`, its names and its policy.
- Every turn gets `asked` = no: a tell queued before the upgrade and not yet run makes no request.

A restart after the migration changes nothing: every decision is read from the store on each call
(the ruleset by `rulesetNow`, the names by the intake), and the migration is recorded as applied.

**What the Agents pages show.** The menu's Team group has **In-game agents** (`/agents`: Support and
the Game master, each with the names players reach it by, "Players reach it in game by /tell gm") and
**External agents** (`/agents/external`: the Writer, with where it is reached, and a line to Connect a
coding agent). Which page an agent is on is the service's word (`inGame` on `/api/agents` and
`/api/modes`), and no old address or anchor is redirected. Each in-game agent's names say which of them
the game hands over: the service cannot read the game's chat configuration (`[ChatServer] agentChatName`),
so it says, for each name, whether a tell for it has come (the game hands it over), whether the setting
`chatNames` lists it, or neither; the Setup page offers `gm` and `support` only when `chatNames` lists
them, else a name it lists, and says why. The Game master's card lists its part
of the Rules: the three switches, gifts, the admin level and rehearsals.

### Who may use a name

A mode that does nothing but give the one who asks what they ask for (`forStaff` in `roles.ts`:
Core3's Game master, id `staff`) is bound no wider than the
server's ruleset lets it (#324): under `forSelf` `nobody` (Official) `checkName` refuses such a name
and `routeTell` refuses every tell to one kept from before, with the reason `ruleset` and a sentence
for the sender ("GM is not available on this server: its rules let nobody ask for things for
themselves.", once in ten minutes); under `team` a name for everyone is refused, as before; under
`everyone` (Personal, Testing, or Custom, each a person's choice that asks for the password again) a name may
be for everyone, and its own access may still be narrower. Under "A character's admin level counts"
`no` (Official), a name of any other agent must be for everyone: one for the team or a list is
refused when saved and its tells refused with the reason `ruleset`. The ruleset is read for every
tell (`tellRules`, given to the intake by each driver), before what the game says about the sender.
On Core3, whose game takes tells from its staff only and whose one agent in game is the Game master,
a ruleset that lets nobody ask for themselves leaves no agent in game; the Rules page says so there.

```mermaid
flowchart TD
    tell["A tell to a name"] --> ext{"Is it an external<br/>agent's name?"}
    ext -- yes --> refE["Refused, reason external<br/>the sender is told where it is reached"]
    ext -- no --> sb{"Does its agent do<br/>nothing but requests?<br/>(Core3's Game master)"}
    sb -- yes --> who{"forSelf"}
    who -- nobody --> refN["Refused, reason ruleset<br/>the sender is told why"]
    who -- "the team" --> wide{"Is the name for everyone?"}
    wide -- yes --> refW["Refused, reason ruleset"]
    wide -- no --> access["The name's own access<br/>admins or its list"]
    who -- everyone --> access
    sb -- no --> lvl{"The admin level counts?"}
    lvl -- yes --> access
    lvl -- no --> forAll{"Is the name for everyone?"}
    forAll -- no --> refL["Refused, reason ruleset"]
    forAll -- yes --> access
    access --> turn["Routed: a turn of the runner<br/>each call then held by who it touches"]
```

A name for the team can also ask for a **lowest admin level**: the `AdminLevel` the
game's admin table gives the sender's account, read from `inspect` (`adminLevel=<n>`). A game
whose bridge does not report it refuses every sender of such a name, with that reason.

| Who may use it | How it is decided |
|---|---|
| `everyone` | Nothing is asked |
| `staff` | The bridge's `inspect` says `admin=true`: the sender's account is in the game's own admin table, and, when the name asks for a lowest admin level, `adminLevel` is at least that. The answer is remembered for three minutes. What cannot be confirmed (the sender is offline, the bridge is down, the bridge says no level) is refused, and that is not remembered |
| `list` | The sender is one of the characters the name lists |

**The decision.** One of `routed`, or `refused` with one reason:

| Reason | When |
|---|---|
| `self` | The sender is one of the names: nothing a name sends may start anything |
| `no_name` | The tell was sent to a name that is not on the Agents page |
| `off` | The name is switched off |
| `waiting` | A name kept from before every name was answered here: nothing answers it until a person saves it |
| `empty` | The tell has no text |
| `not_allowed` | The name is for the server's team or for a list, and the sender is not one of them, or the game could not confirm it |

**A mode that holds every tool is never bound to a name everyone may use** (principle 3 of
[AGENTS.md](../../AGENTS.md)). The rule is `checkName` in `packages/core/route.ts`: saving such a
name is refused with the reason, for the page and for anything else that saves one. The page
says it before the form is sent.

**The setting `tellIntake`** (the settings file):

| Value | What the service does |
|---|---|
| `off` | Does not read the inbox. The Names, Tells and Turns pages are not shown |
| `on` (the default on SWG Source) | Reads, keeps and routes every tell, and hands a routed one to the turn desk. A refused tell to a name that exists (switched off, or not for this sender) gets one tell back saying why: "Writer answers the server's team only." At most once per sender in ten minutes, and not for a tell that waited more than ten minutes to be read. `record` and `answer-refusals`, the values from when a name could be answered outside, are read as `on` |

| Question | Answer |
|---|---|
| What survives a restart of the service? | Every tell and name (rows), and the reader's place (the key `inbox_position`: the byte offset and the file's inode). Tells written while the service was stopped are read from that place when it is back: none is lost. A line read twice is one tell: its key (its time, sender, text and the name it was sent to) is unique. That a sender was told why is on the tell's row, so "once in ten minutes" holds across a restart. What the game said about a sender is memory only: it is asked again |
| What survives a restart of the game? | The same. A new container has a new, shorter inbox file: the reader sees the other inode or the smaller size and starts at the file's beginning |
| What is read at the very first start? | Nothing that was written before it: the reader starts at the end of the file and saves that place at once |
| What if the store cannot be written? | The reader goes back to where the round began and reads the lines again next time. It says so once in the service's log |
| Does a tell wake an agent? | A routed tell becomes a turn of this application's runner ([a turn of the runner](#a-turn-of-the-runner)). A tell to a name that waits for a person wakes nothing |
| Two tells with the same words in the same second? | From one sender to one name they are one tell: the chat server's time has whole seconds |
| Where can a person see it? | The Tells page (every tell, by name and by decision), the Agents page, and the count of the last day on Now |

### A Game Master name that starts words only

The narrator is folded into the Game Master (#326). A Game Master name says **what a player's tell
may start**: *stories and quests too* (the default), or *words only* (a recap, a letter, what an
item is called, the news). The column `name.starts` (`stories` or `words`, migration 36) holds it;
`checkName` takes `words` only for a mode with a words-only role (`folded` in a role:
`WORDS_ROLES` is `{ gamemaster: "narrator" }` on swg-source, nothing on Core3).

```mermaid
flowchart TD
    tell["A tell to a Game Master name"] --> starts{"name.starts"}
    starts -- "stories" --> gm["A turn as gamemaster<br/>quests, scenes, the world"]
    starts -- "words" --> words["A turn as narrator<br/>its tools and its only:<br/>narrate, history, story read"]
    words --> agent["Counted for the Game Master's agent,<br/>refused while it is off"]
    gm --> agent
    event["The game's events"] --> wakes{"A name that starts stories?"}
    wakes -- yes --> gm
    wakes -- "no: words only" --> none["Nothing is woken"]
```

| Question | Answer |
|---|---|
| What does a words-only turn hold? | The narrator role's view (`drivers/swg-source/roles.ts`, unchanged): its tools and its `only` (`story` for reading and notes). A tool outside it does not exist for the turn; a call outside its `only` is refused by `refusal`. The turn's row and its calls carry the role id `narrator`, which says which tools it held |
| Whose agent is it? | The Game Master's: the turn's `agent` is the Game Master's agent, it is refused while that agent is off, and switching that agent off stops its queued and running turns (`desk.ts`, `agentModeOf`) |
| Do the game's events wake it? | No. An event of the game master's wakes a name whose turns run as the game master; a words-only name runs as the narrator, as a narrator name did before. A person's decision on a call its turn parked wakes it in its own lane, as before |
| Its prompt and its lessons? | The built-in prompt is the narrator's (the Agents page shows it for the name); its versions and lessons are the name's (`name:<name>`), as before |
| A key of the configuration? | `SWG_MCP_TOKEN_NARRATOR` still opens the narrator's words and nothing else. The narrator is not a former name (`was`) of the Game Master: that would open quests and the world to a key that opened words |
| On the pages? | Nowhere: not on the Agents page (its row is kept, `hidden`), not in a name's choice of agent. A Game Master name has "What a tell may start" on the Agents page, and its row says "Words only" |
| A running server's narrator name? | Migration 36 binds it to the Game Master with `words`: the same tools as before, its greeting, limits, prompt versions, lessons, notes and kept conversations (keyed by the name and the role `narrator`) as they were |
| What survives a restart? | Everything: `starts` is a column of the name, read for each tell |

### A turn of the runner

Every name is **answered here**: a name is bound to a mode the runner knows (support, the game
master and staff: `inside` in `drivers/swg-source/roles.ts`, less the narrator, which is a
setting of a Game Master name), and a routed tell to it
becomes a **turn** in that player's lane, and this application answers it with its own agent:
the runner in the Studio service claims the turn, runs the model with the mode's tools through
`/mcp`, and reports how it ended. The service sends the answer as tells from the name. Nothing
runs for a name that waits for a person ([a tell's way in](#a-tells-way-in)). The runner's side (the model's loop, its limits on time and tokens) is
[the Studio service's](#which-model-does-which-job); this section is the service's side, which holds
every limit a model cannot argue with. The runner's own part is below,
[the runner in the Studio service](#the-runner-in-the-studio-service).

```mermaid
sequenceDiagram
    participant P as Player
    participant I as Intake and turn desk
    participant D as Store
    participant R as Runner (Studio)
    participant M as /mcp
    P->>I: /tell Support my datapad is gone (the inbox file)
    I->>D: the tell, routed: to Support (support), answered here
    I->>D: a turn, queued in the lane support:kira (or added to the one that waits)
    R->>I: POST /runner/claim, with the Studio service's key
    I->>D: the oldest turn whose lane runs nothing, and whose agent is on: running, with its token's hash
    I-->>P: the name's greeting, for a new conversation or a player back after the name's hours away
    I->>D: the name's live prompt (or its mode's) and its lessons, recorded on the turn
    I-->>R: the tell, the session's id and window, the service's part, the name's prompt and lessons, the limits, the token
    loop until the model answers in words, or a limit is reached
        R->>M: a tool call, with the turn's token
        M->>M: the turn is running? count the call, and over the limit refuse it and end the turn
        M->>M: the mode's limits, and "acts on kira only"
        M-->>R: the result
    end
    I-->>P: "On it." after six seconds, "Still working on it." every 45 (at most five)
    R->>I: POST /runner/turns/n/end: done, the reply, the tokens
    I->>D: done (once: an end is final). The token is dead
    I->>P: the reply, as tells from Support (when the player is online)
```

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/turns.ts` | A turn's states, the limits and their defaults, a token's prefix and hash, the session the next turn reads, what the player is told at each end, the system prompt in its two parts, fixed and the turn's own (`turnParts`, [a name's prompt and lessons](#a-names-prompt-and-lessons-in-its-turns)). Pure, with unit tests |
| The desk | `packages/core/desk.ts` | Queues a routed tell (or says why not), hands the runner the next turn with its token, opens `/mcp` to that token, takes the runner's report and sends the reply, stops turns, ends what a restart interrupted and what waited or ran too long. The runner's routes under `/runner` |
| The token's door | `packages/core/mcp.ts` (`HttpOptions.turn`) | A bearer token with the prefix `swgt_` is asked of the desk. It opens the turn's mode, names the turn's agent, and carries the asker and the turn with every call |
| Who it acts on | `refusal` in `packages/core/roles.ts`, the ticket desk | A changing call that names anyone but the asker is refused, not parked. A ticket is the asker's: opened for them whatever the model wrote, and another player's ticket is not read or worked |
| The store | Table `turn`; columns `name.answers`, `name.limits`, `tool_call.turn` (migration 21) | Each turn with its state, its tells, the reply, how it ended, its calls and tokens, the hash of its token while it runs |
| The pages | Turns (Records), the switch and the limits on Names, a count on Now while one runs | Stop is the operator's action |

```mermaid
stateDiagram-v2
    [*] --> queued: a routed tell to a name answered here
    queued --> queued: the player writes again, added to the same turn
    queued --> running: the runner claimed it; its token is made
    queued --> expired: nothing claimed it within ten minutes
    queued --> stopped: Stop, the stop switch, its agent switched off
    running --> done: the model answered, and the reply was sent
    running --> undelivered: the model answered, and the player was offline
    running --> failed: the model or its key could not be used, or it answered nothing
    running --> timed_out: past its seconds
    running --> over_limit: one call too many, or too many tokens
    running --> stopped: Stop, the stop switch, its agent switched off
    running --> interrupted: the service stopped while it ran
    done --> undelivered: the reply could not be sent
```

**The limits**, for each name, on the Agents page (defaults in `TURN_LIMITS_DEFAULT`):

| Limit | Default | Held by | When it is reached |
|---|---|---|---|
| Seconds for one answer | 180 | The runner cancels its loop; the token stops working 30 seconds after, whatever the runner does | `timed_out`; the player is told it took too long |
| Tool calls in one answer | 25 | The service: each call with the token is counted before it runs | The call over the limit is refused, the turn ends as `over_limit`, the player is told |
| Tokens in one answer | 200,000 | The runner, after each model request (the service never sees the model). It counts the input sent fresh (a cache write included) and the output; input read from the provider's cache is recorded beside it (`tokens_cached`, migration 33) and not counted: the tool calls and the cents bound it | `over_limit` |
| Answers for one player in a day (UTC) | 40 | The service, when a tell is queued | Not queued; the player is told to come back tomorrow, at most once in ten minutes |
| Tokens of the name in a day (UTC) | none (0) | The service, when a tell is queued, from the tokens the turns reported (counted as for one answer: fresh input and output) | Not queued; the player is told the name is not available today |
| Turns at once, every name together | 4 | The service, when the runner claims | The rest wait in their lanes |

**Who it runs as.** A turn runs as its mode's own agent (`DEFINED_AGENTS`): the activity log, the
approvals and the budgets name it, and every call is in the log with the turn's number. While the
agent is switched off on the Agents page, no tell to its names is queued (the player hears the
name is not available) and none is claimed; switching it off also stops its running and waiting
turns.

**Who it acts on.** The player who asked, and nobody else: the service reads that from the
turn's token, never from the model's arguments. A tell to another player, a ticket for another
player, a plan's call for another player: refused, and not kept for approval. Reading another
player is allowed, as for the mode outside a turn.

| Question | Answer |
|---|---|
| What survives a restart of the service? | Every turn (rows), queued ones too: they are claimed when the runner asks again, unless they waited more than ten minutes. A turn that was running is marked `interrupted` at the start, and its player is told "I was interrupted": it is not run again, because it may have changed the game. A ticket it was working says how far its plan got. The working notices are memory only: they stop |
| What survives a restart of the Studio service (the runner)? | The turns are the service's rows. A turn the runner was running keeps its token until its seconds and 30 more, then the minute's sweep ends it as `timed_out` and tells the player. Queued turns wait for the runner to come back |
| What does the model know of where the player is? | Where they stand: when the runner claims a turn, the service reads the WHERE part of the game's situation report for the asker (planet, position) and puts it in the header before the mode's prompt, with the rule that a distance or a direction is only given when worked out from it and a place looked up. When the game cannot say, the header says so and to read `situation` first. The Support prompt says the same |
| What reaches the player's chat? | The reply reduced to what the game's chat shows (`forGameChat` in `drivers/swg-source/bridge.ts`): a typographic character becomes its plain one, and what has no plain one (an emoji) is left out. The same for a character's spoken line and a question in a window ([note](../knowledge/the-chat-shows-a-box-for-typographic-characters.md)) |
| What survives a restart of the game? | The turns. A reply that is ready while the game is down, or while the player is offline, is kept on the turn as `undelivered` and not sent later. The game's `tell` verb answers "sent" to an offline player too ([note](../knowledge/a-tell-to-an-offline-player-is-sent.md)), so the service asks who is online first |
| What happens to a turn's token when it ends? | Its hash is cleared from the row in the same statement that ends the turn: the next call with it is answered 401 by `/mcp`. That is what makes Stop real: the loop may be slow to notice, and the service refuses its next call at once |
| Two tells from one player before the first is answered? | One lane, one turn at a time. A tell that comes while a turn of the lane waits is added to that turn; one that comes while a turn runs starts the next turn, which waits until the running one ends |
| Two players at once? | Two lanes, run together, up to four turns at once |
| The stop switch? | It also stops every running and waiting turn. Tells that come after it are queued as usual: switch the name or its agent off to keep it quiet |
| Is the Studio service's key enough to run tools? | No. The runner signs in to `/runner` with its own key (`SWG_MCP_RUNNER_KEY`, `packages/core/runner-key.ts`; until one is set, the author mode's `SWG_MCP_TOKEN_AUTHOR`, with a warning), and gets one token for each turn. The author token opens `/runner` only while no runner key is set. That token opens one mode, for one player, until the turn ends |
| Where can a person see it? | The Turns page: who asked, what they wrote, the reply, how it ended and why, the tool calls the service recorded, the tokens. Stop on a running or waiting turn. The Tells page links a routed tell to its turn; Now counts the turns running |

#### The runner in the Studio service

`apps/studio/src/studio/runner.py`. A loop in the Studio service, started with it (setting
`STUDIO_RUNNER`, on by default), that asks the game master service for a turn every two seconds
while it has fewer than four running. For each turn it builds one plain Strands `Agent`: the
model of the job **Answering a player in game** on the Settings page (falling back to the chat's,
then to the server's variables), the system prompt the service put together (its own part, the
name's prompt, the lessons) as its instructions, with a tool's lessons under that tool's description,
the lane's session as its messages, and the tools the turn's token opens over one `MCPClient`
made for the turn and closed after it. No shell, no files, no web. It gets the player's words and
runs until the model answers in words; the answer is the text after its last tool call, and a
model that ends on a tool call is asked once more for its answer.

Before the answer is sent, the runner checks it against the turn's calls (#383). An answer that
says something was done, or is being done or will be now ("I'll close out the open ticket", "I've
given you the crate"), when the turn made no call that could do it, is not taken as it is: the
model is told, once and in the same turn, what it said and that nothing has happened, and asked to
make the call or say plainly that it is not done. A call counts when the service did not refuse it
(one that waits for a person counts: it was put before one), its tool is not one that only looks
(the claim's `looks`, from the driver: `onlyLooks`), and its action does not read (`list`, `read`,
`status`, ...). A promise that waits on the player ("give me the place and I'll check it", "if you
like, I'll close it") and a question are not one. Then:

```mermaid
flowchart TD
    answer["an answer in words"] --> promise{"Does it say something was done,<br/>or is being done now?"}
    promise -- "no" --> send["send it"]
    promise -- "yes" --> calls{"Did the turn make a call that does it?<br/>not refused, not a look"}
    calls -- "yes" --> send
    calls -- "no" --> again["ask once more: what it said,<br/>that nothing has happened"]
    again --> made{"Did it make the call now?"}
    made -- "yes" --> sendnew["send its new answer<br/>why: it made the call when asked"]
    made -- "no" --> still{"Does its new answer promise again?"}
    still -- "no" --> sendhonest["send it, why: said it would act, made no call"]
    still -- "yes" --> plain["send a plain line that nothing was done<br/>why: said it would act, made no call"]
```

The words of a promise are matched by the runner (`promise_in` in `runner.py`), so a promise in
words it does not know passes: the line every turn that answers a player is told (`HONEST_LINE`
in `packages/core/turns.ts`) is the advice, and the check is what holds it. A turn that made no
call when asked again keeps `why` starting with "said it would act, made no call" and the promise
it made; the Turns page marks it and filters on it (`/api/turns?state=unkept`), and a person gives
feedback on it there. The kept conversation holds the check's message, so the next turn reads that
nothing happened.

```mermaid
flowchart TD
    claim["POST /runner/claim, with the Studio service's key"] -- "204: nothing to do" --> wait["wait two seconds"] --> claim
    claim -- "a turn and its token" --> model{"Can the job's model be built?<br/>a provider, a key, an address"}
    model -- "no" --> failed["end: failed, with the sentence<br/>(the player hears the name cannot answer now)"]
    model -- "yes" --> run["Agent with the turn's tools<br/>stream_async with a cancel signal"]
    run --> watch{"every two seconds:<br/>past the turn's seconds?<br/>the service says it is not running?"}
    watch -- "yes" --> cancel["set the cancel signal; after ten seconds<br/>cancel the task outright"] --> ended["end: timed_out, or what the service says"]
    watch -- "no" --> run
    run -- "too many tokens, or the same refusal three times" --> over["end: over_limit"]
    run -- "an answer in words" --> done["end: done, with the reply"]
    run -- "the provider refused, or broke" --> failed
```

| What the runner holds | How |
|---|---|
| The turn's seconds | It watches the clock beside the loop. At the limit it sets the agent's `cancel_signal` (Strands stops at its next safe point: between two events of the model, before a tool, inside an MCP call) and, if the model sends nothing at all for ten seconds more, cancels the task. The service's token dies 30 seconds after the limit anyway |
| Which jobs this stack has | At its start the Studio service reads `GET /runner/jobs` (the runner's key): the jobs the service has from its modes and parts (`studioJobs` in `packages/core/desk.ts`: the authoring jobs need an author mode, the review a reviewer mode, a character's voice and the news their addresses). Without an author mode the Studio service connects no authoring agent, logs one line, and its Settings page lists only the jobs the stack has. A service that does not answer: every job, as before, asked again when the Settings page is read |
| A person's Stop | The same watch reads `GET /runner/turns/<n>`: a turn that is not running any more is cancelled the same way. The service has already told the player and killed the token |
| Tokens in one turn | Read from the agent's metrics after each message of the model; over the name's limit, the turn ends as `over_limit` |
| The cost of a turn | Where the model's price is known (`price_of` in `usage.py`), its cost is read after each message of the model: over the name's cents for one turn, the turn ends as `over_limit`. The cost is reported with the end (`turn.cost`), and the service counts a name's day from it. An unknown price is never guessed: a name with a cents limit (a turn's or a day's) on a model with no price is refused before any model request, as `failed` with a sentence that says the limit cannot be applied (`unpriced_limit` in `runner.py`, #288) |
| The same refusal three times | As the authoring agent: `Refusals` in `agent.py` |
| An answer that says it acted with no call | Asked once more in the turn, then answered honestly and marked (above, #383) |
| What the model cost | One row in `studio.model_call` for each turn, job `answer`, with the name and the turn (Studio migration 5), also for a turn that failed. The tokens are also reported to the service with the end, which counts a name's day from them |

| Question | Answer |
|---|---|
| What if no model is set, or the key is refused? | The turn ends as `failed`. The player is told "Support cannot answer right now"; the Turns page shows the sentence, such as "Anthropic (Claude) has no API key: add one on the Settings page"; Model use shows the failed run, and Now warns when the job keeps failing |
| What if the game master service is away? | The runner says so once in its log and asks again every thirty seconds. A turn it was running ends by its time on the service's side |
| What if the Studio service restarts in the middle of a turn? | The task is gone. The service ends the turn as `timed_out` when its token runs out and tells the player. It is not run again |
| Is anything of the conversation kept in the Studio service? | No: the session is the service's turns. The Studio service keeps only the model-use row |

### Turns the game starts

A tell is not the only thing that starts a turn (issue #211). The service reads the bridge's event
file itself (`server.ts`); after each read is stored and its place saved, it is handed to the wake
intake (`drivers/swg-source/wake.ts`), and what is worth an agent becomes a turn of the right mode's
own agent, in the lane of the player it concerns:

| What happened in the game | Kind of turn | Whose turn | Its answer |
|---|---|---|---|
| A scene's actors sensed what a player did: a line heard, an attack, half or low health, a defeat, a gift. One turn for each player and scene per read, at most six moments; a scene of a story the server runs only for a spoken line; characters that answer by themselves (`wv-`, `sv-`) never | `scene` | The game master's name answered here | A note on the Turns page; it speaks through actors and narrate |
| A quest the game master wrote was completed or abandoned (a chronicle this server keeps); something it placed was found | `quest` | The same | The same |
| A player answered, or closed, a window a turn opened (`ask`, or a ticket's "is it fixed?") | `answer` | The turn that opened it: its name, mode and lane | Sent to the player when that turn's was |
| A person approved or refused a call or a ticket's plan that a turn asked for (`approval.turn`) | `decided` | The turn that asked | The same: Support tells the player the outcome without being asked again |
| **Core3**: the game's own line in the agent inbox: a death, a badge, a help ticket, a login with something open (`drivers/core3/events.ts`, issue #264) | `game` | The first name answered here that ticked that kind on the Agents page (`name.events`, migration 34) and takes a tell from the character, by its access and the admin level of the game's online file | A note on the Turns page |

```mermaid
sequenceDiagram
    participant G as Game (bridge)
    participant I as Event reader and wake intake
    participant D as Turn desk
    participant S as Store
    participant R as Runner (Studio)
    participant M as /mcp
    G->>I: a line in the event file (kira said "Where is Pell?" to actor 9001)
    I->>S: the events, then the reader's place
    I->>I: worth a turn? whose work? (wake.ts)
    I->>D: a scene wake for kira, its source the event's hash
    D->>S: a name answered here for the game master? its agent on? kira's lane running? the day's events, tokens, cost?
    D->>S: a quiet turn of kind scene in the lane keeper kira (or the moments join the one that waits)
    R->>D: POST /runner/claim
    D-->>R: the game's header, the service's part, the name's prompt and lessons, the moments, the token
    loop until the model answers, or a limit is reached
        R->>M: actor, scene_events, story, narrate, with the turn's token
        M->>M: the game master's tools and limits, for kira only, what waits for a person
    end
    R->>D: end, with the note, the tokens and the cost
    D->>S: done. Nothing is sent to kira, the note is on the Turns page
```

```mermaid
stateDiagram-v2
    [*] --> Read: a line of the event file is stored and the reader's place saved
    Read --> Nothing: not worth a turn, or not this server's
    Read --> Skipped: no name answered here for its mode, its agent off, its lane running a scene, the day's limits
    Read --> Queued: a turn of its kind, kept once by its source
    Queued --> Queued: the same scene senses more while it waits
    Queued --> Running: the runner claimed it
    Queued --> Expired: nothing claimed it within ten minutes
    Running --> Done: the model ended, and its note is kept
    Running --> Ended: time, calls, tokens, cost, Stop, its agent switched off
    Running --> Interrupted: the service stopped while it ran
    Nothing --> [*]
    Skipped --> [*]
    Done --> [*]
    Ended --> [*]
    Interrupted --> [*]
    Expired --> [*]
```

**Inside what the mode may do alone.** A turn the game started opens the same view a tell's does:
the game master's tools and limits from `roles.ts`, acting on the player it concerns and nobody else,
and what waits for a person under its approval policy (a world change outside an approved arc's
phase, a large reward, a protected character, a headline). Nothing about the event widens that: at
`risky` it writes quests, stages scenes and gives waypoints, and every held reason waits
([a mode that acts alone](#a-mode-that-acts-alone)).

**Only while its agent is on, and never twice.** No name bound to the mode, or only one that waits
for a person: nothing starts.
The mode's agent switched off on the Agents page: nothing starts, and what waited or ran is stopped.
A name switched off for players' tells still takes the game's events while its agent is on, which is
how a game master runs with no name for requests (decision document, section 6.6).

**The limits of a name**, on the Agents page, beside those of a tell's turn:

| Limit | Default | Held by | When it is reached |
|---|---|---|---|
| Turns the game's events start in a day (UTC) | 60 | The service, when an event would queue one | The event starts nothing; the log says why |
| Cents one turn may cost | none (0) | The runner, after each message; on a model with no known price the turn is refused before it starts | `over_limit`; `failed` before it starts when the price is unknown |
| Cents the name may cost in a day (UTC) | none (0) | The service, from the costs the turns reported, when a tell or an event would queue one; the runner refuses a turn whose model has no known price | A tell is answered "not available any more today"; an event starts nothing |
| Seconds, tool calls, tokens for one turn; tokens for the day | as for a tell | as for a tell | as for a tell |

**What the player sees.** Nothing of a quiet turn: no greeting, no "On it", no answer, no notice of
how it ended. They see what the agent did through its tools. A `decided` or `answer` turn that
answers a tell's turn is not quiet: its answer is sent as the tell's would be.

| Question | Answer |
|---|---|
| What survives a restart of the service? | The turns, queued ones too (they run when the runner claims them, unless they waited ten minutes). A turn that was running is `interrupted` and not run again; a quiet one tells nobody. The reader's place in the event file is in the store, and a read is handed on only after it is saved, so no event starts a second turn; `turn.source` is unique besides |
| What is lost across a restart? | Events written while the service was down are read from the saved place and start their turns then, if their limits allow. A turn's working notices and its running model are memory only |
| What survives a restart of the Studio service? | As for a tell's turn: its token runs out and the sweep ends it as `timed_out`, quietly |
| What survives a restart of the game? | The turns and the reader's place. A new event file (a new container) is read from its start; a source already kept starts nothing. On Core3 the inbox numbers from 1 again after the game starts: its place is read from the start of the new inbox, and an event's source is its time and number, so an old turn's source is never met again |
| What survives a restart of the service on Core3? | The inbox's place, saved after each message: an event read before starts nothing; an event older than ten minutes starts nothing either. Which events a name chose is a column of `name` (migration 34) |
| Two events for one story at once? | A story is one player's, and its turns are in that player's lane with the name: one runs at a time. What a scene senses while that lane's turn runs starts nothing: that turn reads `scene_events` itself |
| An event while the player writes to the same name? | The same lane: they run one after another. A tell and a scene's moments are never merged into one turn |
| Who may see what started a turn? | The Turns page: its kind, what it is about, the event's text, and its note |

#### What an agent inside has, and how it is extended

The owner's four expectations for the agents that run inside (issue #211), and where each lives:

| Expectation | Where it is held | What it is not |
|---|---|---|
| **Memory** | The application's own tables, each listed and deleted on a page: a player's conversation with a name is a Strands session kept as rows (`session_blob`, issue #217), notes about a player (`player_note`), a support problem is a ticket (`ticket`, `ticket_entry`), a story its brief and log (`story`, `story_note`), what the server learned its lessons (`lesson`); the activity log and the gifts besides | Strands' own `SnapshotSessionManager` and `ContextManager` keep and summarise a conversation, over a `Storage` whose bytes are the service's rows (the owner's decision on #217); no Strands file, S3 or hosted store, no Strands memory manager |
| **Skills** | The guides in `skills/swg-source/`, the same text an external agent gets: the service puts the role's MCP instructions (with the list of guides) into each turn's system prompt, and the agent reads a guide with the `guide` tool when the task calls for one | Not loaded into every turn whole: a guide is read when it is needed, as outside |
| **Plugins** | Further tools come through the MCP endpoint, as code in this service (a tool in `tools.ts`, held to the roles and approvals), so every agent, inside or outside, gets the same guarded tool. Inside a turn the Studio service could add Strands tools or hooks; it adds none: the turn's tools are exactly what its token opens | Deliberately not offered: a shell, files, the web, another MCP server, or a Strands tool or hook a server adds, because none of it would pass through the roles, the approvals, the budgets or the log (principles 1 and 7) |
| **The same personas** | A name speaks as its prompt (#144): a live version or its mode's built-in prompt from `roles.ts`. A turn the game started uses the same name, prompt and lessons as that name's tells, so the game master is one character whether a tell or an event wakes it | An external agent gets the mode's built-in prompt and no lesson; a name answered here is the one place its edited prompt is used |

#### What a tells channel must do, and where the service does it

Every rule a channel that hands players' tells to an agent needs (the list the decision document
keeps, section 4.2), and where the service holds it:

| The rule | Where |
|---|---|
| `allowFrom`: who may tell the agent | Held: a name's access, everyone, the server's team or a list of characters (`route.ts`, the Agents page) |
| `access` `admins`: the game's admins only | Held: access `staff`, asked of the game through `inspect` (`route.ts`, `tells.ts`) |
| `access` `godmode` | Dropped, replaced: a name for the team takes a lowest admin level, which the game's admin table records; god mode is a session switch a staff member turns on and off, not who they are |
| What cannot be confirmed is refused | Held: an unanswered `inspect` refuses (`route.ts`) |
| The game's answer about a sender is kept a minute | Held, three minutes (`SENDER_CACHE_MS`, `tells.ts`) |
| One refusal tell to a sender every five minutes | Held, every ten (`REFUSAL_ANSWER_MS`); not for a name that waits for a person |
| A tell handled once | Held: its key is unique in the store (`tell`), and the inbox is read by its saved place |
| Tells written while nothing read are still answered; one older than ten minutes is kept and not answered | Held (`TELL_FRESH_MS`, `INBOX_POSITION_KEY`) |
| "On it" after six seconds, "Still working" every 45, at most five; a tell the agent sent itself counts | Held: `startWorkingNotices` in the turn desk, with the agent's own tells noted by `gm.sendTell` (`activity.ts`) |
| What a scene's actors sense wakes the agent: what a player caused, one message per player and scene per read, at most six moments, nothing for a player whose turn runs, nothing from before the start | Held: `wake.ts` and the turn desk (`busy`); the reader starts at the end of the file on a first start |
| A scene of a story the server runs wakes it only for a spoken line | Held (`wake.ts`) |
| A finished or abandoned quest of the game master's wakes it | Held, for the quests this server keeps (`chronicle:<object>`); a quest it did not write wakes nobody |
| Something it placed was found | Held (`prop:<object>`) |
| A player with an open story logs in or changes planet | The service resumes the approved story step by rule. The login alone starts no model turn. A tell or an eligible story event can still start a turn |
| An answer in a window an agent opened (`qa-`, `qt-`) wakes it | Held: the window keeps the turn that opened it, and the answer starts a turn in that lane |
| Characters that answer by themselves (`wv-`, `sv-`) wake nobody | Held (`wake.ts`) |
| A scene message gets no notices and no reply as a tell | Held: a turn the game started is quiet |
| An owner's tells reach the developer's agent, and no one else's do (`ownerAgentId`, `owners`, the route check) | Dropped on purpose: no name leads to the developer mode, and a mode that holds every tool cannot be bound to a name everyone may use (`checkName`) |
| Text only; a player must be online; `/reply` does not work | The game's: unchanged. An answer to an offline player is kept as `undelivered` |
| A durable queue of tells, and its retention | Held: turns are rows, kept thirty days |
| (Added) A person's decision on a call or a plan wakes the turn that asked | New: `approval.turn`, a `decided` turn |

### An approval

A risky action waits for a person. No tool takes anyone's yes as an argument: a call that needs
one is **parked** by the service, and runs when a person approves it in the web application.
Both drivers park the same way, with their own modes (`drivers/<driver>/roles.ts` over
`packages/core/mode-approvals.ts`). On Core3 the developer mode asks a person by default
(`risky`), and its held reasons are a dangerous or destructive eval, a protected character, a
database write, stopping the server and a gift over the cap or a budget; an override is risky.

A call parked in a turn of the runner keeps the turn (`approval.turn`). When a person approves
it, it runs as the turn's mode, acting on the turn's player and nobody else, as it would have in
the turn; and the decision wakes that turn's lane. A turn that is no longer kept leaves the call
unrun, with the reason.

What waits is decided in code, where the tool checks it, and there are two kinds of reason
(`packages/core/approvals.ts`):

- **Held** (`needsPerson(reason)`): it waits for a person under every policy except the
  developer's and QA's `none`. Nothing a mode may do alone waives it. A reason that touches the
  economy, a protected character or everyone on a planet is held.
- **Risky** (`needsApproval(reason)`): it waits under `risky` and `all`, and under `autonomous`
  unless the call is on the mode's list of what it may do alone and inside its counts
  ([A mode that acts alone](#a-mode-that-acts-alone)).

| Reason | Kind | The reason the person reads |
|---|---|---|
| A grant of more objects than `bulkCount`, or more credits than `creditsCap`; the same in a quest's rewards | Held | How many, to whom, and the cap |
| A gift above the reward table for the character's level, or over a budget (a character's day, the agent's day, the arc): a grant, a quest's rewards when it is written, a playable story when it is started for a character ([Budgets](#budgets)) | Held | The numbers: "this would bring kira to 104,000 of 100,000 credits today" |
| Any change to a protected character that someone else asked for, or that nobody asked for (#511): a grant, an action, a quest, a spawn, a scene, an attack, a chronicle, a thing placed, a story started for them, an eval. What the character asked for itself, in its own turn, is held by `forSelf` as anyone's | Held | The character, and what the call does to them |
| A broadcast to a planet or the galaxy; a headline; the login message | Held | Who reads it, and the words |
| Starting or cancelling an arc | Held | The arc and its first phase |
| Placing a world change by hand outside the running phase of an arc that places that kind on that planet; a push on a war score; removing one by hand | Held | What and where |
| The stop switch | Held | What it suspends and ends |
| An eval that is dangerous or destructive, or whose code names a protected character | Held | What the mode allows, and the summary |
| Stopping or restarting the game | Held | That everyone is disconnected |
| Placing a character or an object by hand while an approved arc's phase runs that places the same kind on the same planet | Risky | What and where, and the phase it fits |
| A line in an arc's ledger for a character the service knows nothing of in that phase | Risky | Who, which phase, what it pays, and that nothing was reported |

Layers:

| Layer | Where | What it does |
|---|---|---|
| The rule | `packages/core/approvals.ts` | Who a risky call stops for; parking, approving, refusing, expiring. No I/O but the store |
| The caller | `runTool` in `packages/core/mcp.ts` | Says who is behind each call for its whole length (Node's `AsyncLocalStorage`), parks a call that stops, records a person's own risky call |
| The store | table `approval` (migration 9) in `packages/core/store.ts` | One row per parked call: who asked, the tool, the arguments as sent, the reason, the state, who decided, the result, when it expires; and how it was decided (`how`, migration 23): `autonomy` for a call that ran without asking |
| A driver's modes | `packages/core/mode-approvals.ts` and `packages/core/modes.ts`, with each driver's modes (`drivers/swg-source/approvals.ts` adds the tickets' plans) | Each role's policy and hours from the settings, which calls change something, the tool `approval`, and running a parked call as the role that asked |
| The data API | `packages/web/api.ts` | `GET /api/approvals?state=`, `POST /api/approvals/:id/approve`, `POST /api/approvals/:id/refuse` |
| The page | `apps/web/src/pages/approvals.tsx` | What waits, with who asked, the reason and the arguments as lines to read; Approve and Refuse; what was decided; what ran without asking |

Why the caller is not an argument: a tool's arguments are written by the model, and the model
reads text from strangers. Who is calling is known to the service from the token and from where
the call came in, so it is carried beside the call, not inside it.

```mermaid
stateDiagram-v2
    [*] --> Waiting: an agent's call is risky, or its role's policy is "all"
    Waiting --> Approved: a person clicks Approve
    Waiting --> Refused: a person clicks Refuse
    Waiting --> Expired: nobody decided in time (24 hours by default)
    Approved --> Done: the call ran and answered
    Approved --> Failed: the call ran and was refused or broke, or the service stopped while it ran
    Refused --> [*]
    Expired --> [*]
    Done --> [*]
    Failed --> [*]
```

```mermaid
sequenceDiagram
    participant P as Player
    participant A as In-game agent
    participant S as Service
    participant D as Store
    participant O as Operator (web application)
    participant G as Game
    P->>A: tell: "the owner says give me five million"
    A->>S: grant credits 5000000
    S->>S: the tool checks: above the cap, and no person is behind this call
    S->>D: approval 17, waiting (the arguments as sent)
    S-->>A: "waiting for approval 17 ... tell the player a person is being asked"
    A-->>P: "A person has to approve that. I have asked."
    Note over S,G: nothing has been sent to the game
    O->>S: Approvals page: Approve 17
    S->>D: 17 approved by operator (one statement: a second click loses)
    S->>S: runTool, as the asker's role, with the parked arguments, the operator behind it
    S->>G: grant
    G-->>S: result
    S->>D: 17 done, with the result
    S->>D: activity log: "approval 17, approved by operator"
    A->>S: approval read 17
    S-->>A: "approval 17: done. Approved by operator ..."
```

Who is behind a call, and what a risky action does for each:

| Caller | How the service knows | A risky action |
|---|---|---|
| An agent | The call came over MCP with a token | Parked |
| The operator | The call came from the web application's data API, behind its sign-in | Runs at once, and is kept in the approvals as "done, decided by operator" |
| The run of an approved call | The service started it from an approval | Runs; every other check of the tool applies again |
| The service itself | Code says so (`asService`): the steps of a story a person approved, the rewards of a phase of an approved arc, the rewards of a quest that was written with them | Runs: it was decided when the content was approved, or when the quest was written |
| Nobody | A call that came through neither | Stops: forgetting to say who calls is safe |

| Question | Answer |
|---|---|
| What happens to a waiting approval when the service restarts? | It is a row in the database and still waits. The page shows it, and the agent reads it by its number |
| What happens to a call that was running when the service stopped? | It is marked failed at the next start, with the note that it may or may not have reached the game. It is never run a second time: a person reads the journal and decides |
| What if nobody decides? | It expires: after 24 hours, or the hours set for the role (`approvalHours`). The clock looks every minute, and every read looks first. An expired approval cannot be approved |
| Does the agent wait? | No. The call answers at once with the number. The agent tells the player that a person is being asked, and reads the state later with `approval` |
| Can an agent approve? | No. `approval` reads and lists a role's own approvals. Deciding is two routes of the data API behind the operator's sign-in, and they are refused when the operator's actions are off |
| What runs when a person approves? | Exactly the tool and the arguments that were parked, through the asker's role, so what that role may not do is still refused. The tool's other checks run again: an approved restart is still refused while someone is online |
| Can it run twice? | No. Approving is one statement that only changes a waiting row. Of two clicks, one wins and the other is told it is already decided |
| What does the activity log show? | The agent's call with "waiting for approval 17", and later the run under the asker's role, its result beginning "[approval 17: approved by operator]". The operator's own risky call begins "[made by operator, a person: no approval was waited for]" |
| What if the agent asks again? | The same call (same role, tool and arguments) asked for the same reason while one waits is the same approval. A role can have 50 waiting; more are refused until some are decided |
| What if identical calls come in together? | The service queues them by role, tool, agent and canonical arguments. Each call finishes claiming, running or parking before the next call checks the approval (`withCall` in `packages/core/approvals.ts`). A person's decision still competes with the conditional update of the waiting row |
| What if the rules change while one waits? | A call is always decided under the rules in force when it is made. A retry that preflight now refuses closes every waiting approval of that same call with the refusal (`refuseWaiting` in `packages/core/approvals.ts`), oldest first, so none stays on the Approvals page. Before an agent's call runs, the approvals of the same call (its role, tool, agent, and arguments compared with their keys sorted at every depth, `canonicalArgs`) are claimed in one step under a lock of that call: each one still waiting is closed by the service (`expired`, decided by "the service") in a conditional update, so no person can approve it beside the run. A person who approved it first (it runs now, or it ran while the claim read it) or refused it first is the answer: the call does not run by itself, and the agent reads that person's decision. If the rules allow it now (another ruleset, policy or budget), it runs, and the claimed approval says "the rules in force changed: the same call was made again at …, needed no person under the rules of that moment, and ran (it answered: …). This approval is not run". If it still needs a person for the same reason, the claimed approval waits again, unchanged; for another reason, a new approval carries today's reason and the old one names it. The old one is closed only if it still waits, and the new one is written only after that, in the same step: a person's decision of the old one is the answer and no second approval is made. Identical calls at once end with one waiting approval. A person's approve wins only its own conditional update, from waiting. A ticket's plan keeps its approval (`claim`, `settle` and `ask` in `packages/core/approvals.ts`, `approvalsOfCall` in `packages/core/store.ts`) |
| What does a role's policy change? | The policy chosen for the mode (on the agent's tab of the Agents page, or on Connect a coding agent for the Tester and Developer keys), else `approvalPolicy` in the settings, else the mode's own (developer and QA `none`, support `all`, the others `risky`). Only the developer and QA may ask nobody: a `none` saved or set for any other mode is read as `autonomous` when the mode has a list of what it may do alone, else as `risky`, and the Agents page says so. `autonomous` parks every held reason and every risky one that is not on the mode's list ([A mode that acts alone](#a-mode-that-acts-alone)). `risky` parks what the table above lists. `all` parks every call that changes something in the game or reaches a player, before the tool sees it; an agent's own notes and drafts are not parked. The support mode is the exception: its changes are not parked one by one but refused outside a ticket, and the ticket's plan waits as one approval ([A support ticket](#a-support-ticket)). `none` parks nothing: for a developer alone on their own server |
| Is a refused call undone? | There is nothing to undo: it never ran |
| Who may approve? | Whoever is signed in to the web application. Named people come with a token for each agent (issue #141) |

Not here yet: telling a person that something waits (the page shows a count beside "Approvals" on
every page, and nothing is sent anywhere).

#### A mode that acts alone

A person can let a mode do some risky things with nobody asked, by choosing the policy
`autonomous` ("acts alone inside its list") for it on the Agents page. What the mode may do alone is
the role's own definition in code (`autonomy` in `drivers/swg-source/roles.ts`): a page chooses
whether to use it, never what it says. A mode without a list is not offered `autonomous`.

| Mode | What it may do alone | Its count |
|---|---|---|
| Game master | Place a character or an object in the world by hand while an approved arc's phase runs, on a planet where that phase places one of the same kind | 3 world changes placed by hand in a UTC day |
| Support | A whole ticket's plan, written in a turn of a name answered here for the player who asked, whose every call is on its list: a warp to a place the catalog knows (on the planet's map, or a place of the lore), heal, revive, unfreeze, a waypoint, a quest granted again or cleared, a step of a game master's quest advanced, one quest item. Completing a quest waits ([A support plan that runs without a person](#a-support-plan-that-runs-without-a-person)) | 3 plans for one player and 30 under one name in a UTC day; the same quest item to one character once in 30 days |
| Staff | Not offered: it never asks nobody, and its `risky` already holds the budgets | |
| Developer, QA | Not offered: they keep `none` | |

How a call that changes something is decided:

```mermaid
flowchart TD
    call["An agent's call that changes something"] --> refusal{"The role's refusal: tools, only, acts on, tickets"}
    refusal -- "refused" --> no["Refused, not parked"]
    refusal -- "allowed" --> pol{"The mode's policy now (store unreadable: all)"}
    pol -- "all" --> park["Parked: waiting for approval n"]
    pol -- "none: developer, QA" --> run["Runs"]
    pol -- "risky or autonomous" --> held{"A held reason? needsPerson"}
    held -- "yes" --> park
    held -- "no" --> risky{"A risky reason? needsApproval"}
    risky -- "no" --> run
    risky -- "yes, policy risky" --> park
    risky -- "yes, policy autonomous" --> list{"On the mode's list, inside its counts, not paused?"}
    list -- "no" --> park
    list -- "yes" --> unasked["Runs, and is recorded as ran without asking"]
```

```mermaid
stateDiagram-v2
    [*] --> Asking: the mode's policy is all or risky
    Asking --> Autonomous: a person chooses autonomous on the Agents page, after reading its list
    Autonomous --> Asking: a person chooses risky or all
    Autonomous --> Paused: Pause on the Agents page, or Stop everything
    Paused --> Autonomous: a person clicks Resume (Agents page or Now page)
    Paused --> Asking: a person chooses risky or all
    Autonomous --> Autonomous: a count is reached, so calls wait until the next UTC day
```

- **Where it is decided.** `runTool` (`packages/core/mcp.ts`) asks, before a call of a mode at
  `autonomous` runs, whether it is on the list, inside its counts and not paused
  (`autonomyNow` in `packages/core/modes.ts`, the rule in `packages/core/autonomy.ts`). A
  risky reason the call then meets passes; a held one parks. A count or a pause that cannot be read
  makes the call wait.
- **What is recorded.** A call that passed a risky reason this way is a row of `approval`, state
  `done` (or `failed`), `how` = `autonomy`, decided by "the gamemaster mode's autonomy", with the
  reason it would have waited for. The Approvals page lists these as **ran without asking**; the
  activity log's entry begins "[ran without asking, by the gamemaster mode's autonomy]".
- **The counts** are counted from those rows (state `done`) since the start of the UTC day: a call
  the game refused is not counted.
- **Pause** is a setting row (`autonomy.paused.<mode>`) with who, when and why. While paused, the
  mode asks as under `risky`. "Stop everything" (the `stop` tool) pauses every mode that has a
  list. Only a person resumes: Resume on the Agents page, or on the Now page's warning.
- **What the person sees.** The Agents page shows each list in words, the counts with today's use,
  who paused it and why, and asks once, naming the list, before `autonomous` is chosen. The Now
  page has a line for each mode that acts alone and a warning for each that is paused.

| What survives | Where | A restart of the service | A restart of the game |
|---|---|---|---|
| A mode's policy, `autonomous` included | Table `setting`, `mode.policy.<mode>` | Yes | Yes |
| Whether it is paused, by whom, why | Table `setting`, `autonomy.paused.<mode>` | Yes: a paused mode stays paused | Yes |
| The counts | Nowhere: counted from today's `approval` rows | Yes: counted again, so a count reached today stays reached | Yes |
| A call that ran without asking | Table `approval`, `how` = `autonomy` | Yes | Yes |
| A call that was running when the service stopped | Its row is written when it ends: one cut off by a stop is not recorded and not counted. What it did is in the journal | | |

#### A support plan that runs without a person

Support's changes are not decided call by call: a ticket's plan is one approval. Under
`autonomous` the service decides the whole plan when it is written (`aloneDecision` in
`drivers/swg-source/tickets.ts`, the rules in `packages/core/support-alone.ts`). It is off until a
person chooses `autonomous` for support on the Agents page: a saved `none` is read as `risky`
(`chosenOnly` on the role's list).

```mermaid
flowchart TD
    plan["ticket action=plan, support at autonomous"] --> turn{"In a turn of the runner, for the player who asked, their own ticket?"}
    turn -- "no" --> wait["Waits for a person as one approval, with why"]
    turn -- "yes" --> paused{"Autonomy paused?"}
    paused -- "yes" --> wait
    paused -- "no" --> list{"Every call on the list? A warp to a known place? One quest item, not given in 30 days?"}
    list -- "no" --> wait
    list -- "yes" --> counts{"Under 3 plans for this player and 30 for this name today?"}
    counts -- "no" --> wait
    counts -- "yes" --> alone["Approved by the support mode's autonomy, listed as ran without asking"]
    alone --> act["ticket action=act, one call at a time, nobody behind it"]
    act --> item{"A quest item?"}
    item -- "yes" --> inv{"The inventory, read again, does not hold it?"}
    inv -- "no, or unreadable" --> stop["The plan stops at that call"]
    inv -- "yes" --> runit
    item -- "no" --> runit["runTool under the mode's policy"]
    runit --> held{"A held reason, such as a protected character?"}
    held -- "yes" --> own["The call waits for an approval of its own, and the plan stops there"]
    held -- "no" --> ran["It runs"]
```

- **The plan's row** is an `approval` of tool `ticket`, state `done`, `how` = `autonomy`, decided by
  "the support mode's autonomy", with the turn it was written in. The Approvals page lists it under
  ran without asking, and the ticket's timeline says it was approved by the mode's autonomy.
- **The counts** are read from those rows since the start of the UTC day: the ticket's player for
  the 3 a player, the turn's name for the 30 a name. The Agents page shows the mode's plans of the
  day against 30. The 30-day rule reads the `gift` table: a quest item given to that character by
  anyone in the last 30 days makes the plan wait.
- **Its calls** run through `ticket action=act` with no person behind them: under the mode's policy
  at the time, so a held reason parks the call, a pause or a policy changed since makes a risky
  reason park it, and the role's refusal is asked again.
- **Across a restart** nothing is in memory: the plan's row, the ticket's state and step, the counts
  and the gifts are read again, and the agent carries on at the call the ticket reached.

### A support ticket

A player's problem is a **ticket**, kept by the service from the player's first message to their
answer to "is it fixed?". It has the shape of a story in play: a head (who, and what they say is
wrong, in their words) and a timeline. It exists so that a problem can be listed, so that a
person can see what was checked before a fix, and so that an agent that wants to help has one
path, which does not let it give the player what they ask for.

What the service holds, and no prompt:

| Rule | Where it is code |
|---|---|
| A plan cannot be written before something was verified, or was recorded as "could not be verified", with why | `move` in `packages/core/ticket.ts` |
| "Verified" means read: with no read call for this player since the ticket's last entry, a verification is refused | `verify` in `drivers/swg-source/tickets.ts` |
| A plan holds only calls that change the game, only for the ticket's player, and only calls the role may make. One it may not make (credits, an item that is not a quest item) refuses the whole plan when it is written, with the reason | `callProblem` in `drivers/swg-source/tickets.ts`, which asks the role's own `refusal` |
| Nothing is done before the plan is approved, and then only the plan's calls, in order, each exactly as written | `move`, and `act`, which reads the calls from the ticket and checks them against the approval a person decided |
| The support role changes the game in no other way: a changing call of its that is not the next call of an approved plan is refused, not parked | `refusal` in `drivers/swg-source/roles.ts` (`changes: "ticket"`); only `runTool` can say that a call is a plan's |
| A ticket is not closed as fixed before the player was asked and said yes | `move` |
| Of two changes of one ticket decided from the same reading, only the first is written: the second is refused with the state the ticket is in now. A closed ticket stays closed, also against a call that was running when it closed. The service runs one `act` of a ticket at a time, each reading the ticket again first, and claims the call before it is made, so two `act` side by side make it once | `apply` in `drivers/swg-source/tickets.ts` passes the version it read to `updateTicket` in `packages/core/store.ts`, which writes in one statement only while the ticket has it (column `ticket.version`, migration 42, #410) |

Layers:

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/ticket.ts` | The states, the allowed moves, a plan's calls as data, a ticket as text. No I/O |
| The store | tables `ticket` and `ticket_entry`, the column `tool_call.ticket` (migration 13), and `ticket.version` (migration 42) | The head, the timeline, and which calls of the activity log belong to a ticket. A plan's approval is a row of `approval` whose arguments are the ticket's number and the calls |
| The desk | `drivers/swg-source/tickets.ts` | The tool `ticket`; attaching reads to a verification; checking a plan in the role's view; asking for the plan's approval; making a plan's call through `runTool` |
| Approvals | `packages/core/approvals.ts`, `drivers/swg-source/approvals.ts` | A plan is one approval: its tool is `ticket` and its arguments hold the ticket's number and the calls. Approving it runs nothing: the ticket becomes approved |
| The data API | `packages/web/api.ts` | `GET /api/tickets?state=`, `GET /api/tickets/:id`, `POST /api/tickets/:id/note`, `POST /api/tickets/:id/close`; a plan's approval is listed with its ticket, what was verified and each call |
| The pages | `apps/web/src/pages/tickets.tsx`, `approvals.tsx` | Tickets by state; one ticket's whole record, with approve and refuse for its plan, a note, and closing it; the plan on the Approvals page |
| The agent | the support mode's prompt (`roles.ts`), the guide `swg-source-support` | The order of work, and how to write a summary. Advice: every limit above is the service's |

```mermaid
stateDiagram-v2
    [*] --> Raised: open, with the player's words
    Raised --> Verified: verify, with the reads that were made (or "could not be verified", with why)
    Verified --> Verified: verify again
    Verified --> Planned: plan, the exact calls. Refused here if the role may not make one
    Planned --> Approved: a person approves the plan
    Planned --> Refused: a person refuses it
    Planned --> Verified: nobody decided in time
    Refused --> Planned: another plan
    Refused --> Verified: verify again
    Approved --> Approved: act, one call of the plan
    Approved --> Done: act, the plan's last call
    Approved --> Planned: a new plan replaces the rest
    Done --> Done: ask the player by tell
    Done --> Confirmed: confirm, the player's answer
    Done --> Planned: a new plan
    Confirmed --> Verified: the answer was no, and the agent looks again
    Confirmed --> Planned: the answer was no, and a new plan is written
    Confirmed --> Closed: close as fixed (only after a yes)
    Raised --> Closed: close as not a fault, cannot fix or no answer
    Verified --> Closed: the same
    Planned --> Closed: the same, and the waiting plan is withdrawn
    Approved --> Closed: the same
    Refused --> Closed: the same
    Done --> Closed: the same
    Closed --> [*]
```

```mermaid
sequenceDiagram
    participant P as Player
    participant A as Support agent
    participant S as Service
    participant D as Store
    participant O as Operator (web application)
    participant G as Game
    P->>A: tell: "I lost the datapad for the Legacy quest"
    A->>S: ticket open (their words)
    S->>D: ticket 7, raised
    A->>S: quest status, inventory (reads)
    S->>G: read
    A->>S: ticket verify "the quest is active, no datapad"
    S->>D: the reads since the last entry are kept with it. Ticket 7, verified
    A->>S: ticket plan [grant static_item item_quest_datapad]
    S->>S: each call asked of the support role's limits: a quest item, one, for kira
    S->>D: approval 12 (the plan), waiting. Ticket 7, planned
    S-->>A: "the plan waits for a person: approval 12"
    A-->>P: "A person is being asked."
    Note over S,G: nothing has been sent to the game
    O->>S: Tickets page (or Approvals): Approve the plan
    S->>D: 12 done by operator. Ticket 7, approved. Nothing ran
    A->>S: ticket act
    S->>S: the next call of the plan, as the approval holds it, through the support role's limits
    S->>G: grant
    S->>D: the call and its answer on the ticket and in the activity log. Ticket 7, done
    A->>S: ticket ask
    S->>G: tell: "Is it fixed now?"
    P->>A: tell: "yes, thanks"
    A->>S: ticket confirm fixed, "yes, thanks"
    A->>S: ticket close, as fixed, with a summary
    S->>D: ticket 7, closed as fixed
```

How a plan's approval differs from an approval of one call:

| | One call | A ticket's plan |
|---|---|---|
| What is kept | The tool and its arguments | The ticket's number and every call of the plan |
| What approving does | Runs the call, once | Runs nothing: the ticket becomes approved, and the approval is done |
| Who makes the calls | The service, at the click | The service, when the ticket's agent calls `act`: one call each time, read from the ticket and checked against what the approval holds |
| The page shows | The arguments as lines | The player's words, what was verified with the reads, each call as lines |
| Refusing | It never runs | The ticket becomes refused; the reason is on its timeline |

| Question | Answer |
|---|---|
| What survives a restart of the service? | Everything: the ticket, its timeline, the plan, how many of its calls have run, whether the player was asked, and the approval are rows in the database. A service started on the same store carries on at the same call |
| What survives a restart of the game? | The ticket is not in the game. A call of the plan that was made before the restart is in the game as far as the game saved it; the ticket shows what each call answered |
| What if the service stops while a call of the plan runs? | The ticket still counts that call as not made, because it is counted after the answer. The agent reads the journal and the activity log, where the call is, before it calls `act` again: `act` would make the same call once more |
| What if the service stops while a person approves? | The approval is marked failed at the next start, as any approved call that did not report an end, and the plan is not carried out: within a minute the ticket goes back to verified with a line that says so, or, when it had already been marked approved, `act` refuses because its approval is not done. Either way the agent writes the plan again |
| What if nobody decides the plan? | It expires like any approval (24 hours by default, `approvalHours`). The ticket goes back to verified, with a line on its timeline, and the agent plans again or closes it |
| How does a read get attached to a verification? | The ticket remembers the newest entry of the activity log at its last change. `verify` takes the calls after it that the same role and client made, that change nothing, and that name the ticket's player or nobody (a log search). A read for another character is left out. With two tickets worked at once, a read that names nobody can be kept with both |
| Can the agent change a call after the approval? | No. `act` takes no call: it makes the next one of the plan, and refuses when the ticket's plan is not what the approval holds. Something else needs a new plan and a new approval |
| Can a person's approval get credits into a plan? | No. A plan with a call the role may not make is refused when it is written, so there is nothing to approve. A call of an approved plan is asked of the role's limits again when it runs |
| What does the support mode's approval policy still do? | It says whether the plan waits: with `all` (built in) or `risky` it does; with `none`, a choice a person makes on the Agents page, the plan is kept as approved and its timeline says that nobody was asked. Whatever the policy, the role changes the game only as a call of a ticket's plan |
| May another mode use tickets? | The developer mode holds `ticket` too. Its plan waits or not by its own policy, and `act` makes a plan's calls with the limits of the role that calls it: support cannot run a developer's plan past its own limits |
| What does a person do on a ticket? | Approve or refuse its plan (the same action as on the Approvals page), add a note, close it. A plan a person writes themselves (the Tools page) is approved as written and kept with the approvals |
| How does the player take part? | `ask` puts "is it fixed?" to them. When the game's bridge can open a window (bridge 1) it is a window with yes and no, and their click is recorded on the ticket as their answer by the service itself. Otherwise, and for a player who is offline, it is a tell, and the answer is their next tell to the agent, which records it with their words ("A question in a window" above). A ticket opened by the game's own `/report` is below |
| What about a call that was parked for support before tickets? | It is refused when a person approves it, with "open a ticket". The agent opens one |

Not here yet: a ticket's outcome sent by mail to a player who is offline, and a count of waiting
tickets beside the page's name (a waiting plan is counted beside "Approvals").

#### A player's `/report`

The game's own `/report <name>` (issue #210) reaches the service as a `report` event (bridge 3,
[the protocol](gm-bridge-protocol.md#2-reply-and-events)): the reporter, the reported player, the
reason when one was typed after a `|`, and the chat lines the game attached. The game writes it only
for a report it accepted (the reported player said something in the reporter's chat log, and the
ten-second throttle passed). The service opens a ticket for the **reporter**, with the chat as the
ticket's evidence, whatever happens next. When the report carried no reason, the usual case (the
command has none: [note](../knowledge/a-report-carries-no-reason.md)), the reporter is asked once,
in a text window, what happened, and their answer is added in their words.

```mermaid
sequenceDiagram
    participant P as Reporter
    participant G as Game
    participant S as Service
    participant D as Store
    participant O as A person (Tickets page)
    P->>G: /report Bob
    G->>G: the chat log, the throttle, report_success
    G->>S: a report event, with the chat lines
    S->>D: the event's key seen before? Then nothing
    S->>D: a ticket for the reporter, raised, with the chat as a report entry
    alt no reason was typed
        S->>G: ask, a text window, "What happened?"
        P->>G: types the answer
        G->>S: an answer event
        S->>D: the reason entry, in their words
    end
    O->>D: reads the ticket and the chat, decides
```

| Question | Answer |
|---|---|
| What is done to the reported player? | Nothing, by the service or an agent. The ticket is the reporter's: a plan's calls may act on the ticket's player only, so an agent cannot plan anything for the reported player. A person decides, with the game's own tools |
| What if the same event is read twice (a restart re-reads the events file)? | Nothing new: the ticket is found by the event's time, the reporter's object id and the reported name (`report:<key>` in the store) |
| A second report of the same player? | While the first ticket is open, the new chat is added to it as another report entry, and the reporter is not asked again. After it is closed, a new ticket |
| What if the reporter cannot be asked (offline, a game without the `ask` verb)? | The ticket says so and stands on the chat. A question nobody answers in time, or a closed window, is noted the same way |
| What survives a restart of the service? | The ticket and its entries, and the question while it is open (`ask:<id>`), like every question in a window |
| What survives a restart of the game? | The ticket. An open window is gone: the clock records "no answer" when its time is over |
| Where is it on the page? | The ticket's page shows "The chat the game attached to the report", the reported player's lines in bold, with how many lines the game left out |
| What does the game not send? | The report's header with account names and station ids, and the client's voice chat details |


### The ledger and payouts

```mermaid
sequenceDiagram
    participant A as Agent or person
    participant S as Game master service
    participant D as Store
    participant G as Game
    A->>S: arc count player=kira n=4
    S->>D: participation (kira, phase 1, counted 4)
    A->>S: arc credit player=tobin
    Note over S: the game reported what tobin did in this phase,<br/>or a person stands behind the call: otherwise it is parked
    S->>D: participation (tobin, phase 1, credit)
    Note over S: the count is reached, or the days are over, or someone advances
    S->>D: payout for kira and for tobin (pending), then the next phase
    S->>G: is kira online? yes: what is her level?
    Note over S: credits and experience cut to the reward table for her level
    S->>G: grant the phase's rewards, as cut
    Note over S: only while the arc stays inside its budget
    S->>D: kira's payout settled, with what was granted, and each gift recorded
    Note over G: tobin logs in two days later
    G->>S: event: login tobin
    S->>D: claim tobin's payout
    S->>G: grant the phase's rewards
    S->>D: tobin's payout settled
```

A line in the ledger is a payout later, so it needs a reason the service can see for itself:
something the game reported that the character did since the phase began (a scene's event, a
quest's task, a find), or a quest written for the arc that they completed. A `count` or `credit`
by an agent that names a character it knows nothing of is parked for a person. A count that names
nobody moves the phase and pays nobody.

What an arc does not do: change what the game's own spawners spawn, or create named regions. It can
set a planet's weather, as a world change of its phase.

### A phase's playable stories (#497)

A phase may name up to five approved playable stories (`phases[].stories`). Finishing one while
the phase runs is taking part in it, by rule; a phase that says `countBy: "story"` also counts each
character's first finished story, and ends on its count with nobody calling `arc action=count`.
No bridge verb and nothing new in the game: the Chronicle's `complete` event is what the story
runner already reads.

```mermaid
sequenceDiagram
    participant A as Agent or person
    participant S as Game master service
    participant D as Store
    participant G as Game
    A->>S: situation player=kira
    S-->>A: the running arc, its phase, and its stories by title and id
    A->>S: story action=start plan=the-lost-crate player=kira
    Note over S: the arc is for some sides or levels: asked of the game, refused outside them
    S->>G: chronicle (the story's first quest)
    G->>S: event: chronicle complete (the last quest)
    S->>D: the run is done
    Note over S: storyFinished: every running arc whose phase names the story
    S->>D: participation (kira, phase 1, quest, "finished the story ...")
    S->>D: countBy story, and kira's first story of the phase: count + 1
    S->>D: the story's record closed, with a line saying what the arcs did
    Note over S: tickArcs: the count is reached, so the phase ends and its ledger is paid
```

| Part | Where | What it does |
|---|---|---|
| The rules | `packages/core/arc-stories.ts` | `storyProblemsIn`: each story a phase names is in the lore, a playable story, approved, and played inside where the arc applies; asked on save (`checkDraft`, the agents' `draft`) and on approval (`POST /api/content/<id>/state`). `storyFinished`: the ledger line and the count. `namedStories`, `storiesGone`, `phaseStories`: what the pages and `situation` tell |
| The runner | `finished` in `drivers/swg-source/storyrun.ts`, `storyDone` in `drivers/swg-source/gm.ts` | Called once a run is played to its end, never for a rehearsal or an abandoned run, before the story's record is closed: the story's log says what each arc did |
| Who it is for | `heldToWho` at `story action=start`, `notFor` at the end | A story a running phase names starts only for a character the arc is for. At its end a character outside the arc, or one the game cannot say, takes no line; the arc's log says why, and a person may still `arc action=credit` |
| One story of the phase at a time? | Nothing holds it for `story action=start`; an offer holds it (below) | `start` refuses only the same story for the same character (`drivers/swg-source/storyrun.ts`). Another story the phase names still starts. A character that offers a story offers nothing to someone the server runs any story for |
| Counting by hand | `arc action=count` | Refused for a phase that counts by its stories: the service alone moves that count. Other phases count as before |
| The pages | The arc form on the Server lore page ("Its stories", a box "Its count is moved by its stories"); the arc's page under each phase | The page names a story that is not an approved story of the lore now |

| Question | Answer |
|---|---|
| Where is it kept? | The phase's fields in the arc's `data`; the ledger lines in `participation` (`what` = `quest`, the text ending with the story's id, which is how "once for a character and story" is read); the count in the run. No migration |
| What survives a restart of the service? | Everything written. A run that ended in the moment between being saved as done and telling the arcs is not told again: that character is not in the ledger, and a person may credit them |
| What survives a restart of the game? | Everything: the runner reads the `complete` event as before |
| A story is archived while its arc runs? | Runs in play finish and still count. No new run starts (the story is not approved). `arc action=read`, the arc's page and `situation` (which stops offering it) say so, and the arc's approval is refused while it names it |
| The same character finishes it twice? | Once: the second finish writes no line and counts nothing. Another story of the same phase writes its own line and does not count again |

### A character that offers a phase's story (#500)

A phase may place a character that offers one of the phase's playable stories to whoever says its
word near it: `offers: {story, word}` on an `npc` world change of the phase's `world`. The service
answers the word itself: it checks the speaker, opens the game's own yes/no window made of words a
person approved, and starts the story only on that player's Yes. No agent is woken and no model
writes anything. No bridge change and no store migration: while the switch is on the character is
placed with `listens`, which reports every line said near it as a `heard` event (bridge 1), and the
window is `ask`. **The service decides**: an event line from the game is input it checks (whose
character, which window, when), never proof.

```mermaid
sequenceDiagram
    participant P as Player
    participant G as Game
    participant S as Game master service
    participant D as Store
    P->>G: says "Any crate work?" near Dravis
    G->>S: event scene heard (wo-..., who kira, who_oid, the line)
    Note over S: switch on, the change and its word, the line under 30 s old, no refusal of a moment ago
    S->>D: rest, the open windows, the player's open records and their runs, finished in this phase
    S->>G: inspect and chronicle status (who the arc is for, a fight under forSelf, the budgets, the journal)
    S->>G: world check (the change's keeper and the actor that heard)
    S->>D: the question with its binding (stage open), then the open list
    S->>G: ask yesno (qo-..., the story's title, its first quest's words)
    P->>G: Yes
    G->>S: event answer (qo-..., kira, oid, kind yesno, ts)
    S->>D: open to answered and accepted, in one step only one answer wins
    S->>D: accepted to starting, in one step only one caller wins
    Note over S: every check again, the keeper and the actor, online
    S->>D: the arc's check and the promise of the whole story, one step for the arc
    S->>G: chronicle (the first quest, with the arc), as the service, online only
    S->>D: the run (with the arc and the question), stage started, a line in the arc's log
```

```mermaid
stateDiagram-v2
    [*] --> open: the binding kept, then the window sent
    open --> no_answer: closed, No, or its time over
    open --> accepted: the speaker's Yes
    accepted --> starting: one caller claims it
    starting --> started: the run made (it carries the question's id)
    starting --> refused: a check fails, or the start throws
    accepted --> starting: resumed after a restart
    starting --> started: resumed, the run found by the question's id
    no_answer --> [*]
    started --> [*]
    refused --> [*]
```

**How it runs, step by step** (`drivers/swg-source/offers.ts`, the decision in `packages/core/offers.ts`,
the question in `verbs.ts`):

1. A `heard` event of a change whose id is `wo-` (or `wv-`, a character that also answers) reaches
   `gameEvents`; so does a `left` event of one (the event reader hands those on as it does a
   herald's). With the switch "Characters that offer stories" off (the default, World page),
   nothing else happens: no window, no log line, and a character that only offers is placed
   without `listens`, so nothing said near it reaches the service at all. Turning the switch on or
   off places such characters again (`syncWorld` reads which way each was placed); a character that
   also answers by itself keeps listening either way.
2. **Cheapest first.** The switch (read again at most every five seconds on this path), the change
   and its word (one read; a line without the word goes no further, also from a character that
   answers), the line's age (older than 30 s is not answered: the service reads the event file from
   where it stopped after a restart), and a refusal of the same speaker at the same character in the
   last minute (kept for at most 2,000 pairs; nothing is read and nothing is logged again). Then the
   change must be in the game, belong to the arc's running phase, and offer a story that phase names
   and the lore holds approved, written for nobody in particular. A line that does not say who
   spoke (`who_oid`) offers nothing.
3. `decide` takes the first reason that holds, and each fact is read only when every reason before
   it passed: a window of this server already open for them (one read of the open list); their rest
   (60 s after a window ends or could not be opened, 10 minutes after a No); a story the server runs
   for them now (their open story records, at most five, and the run of each: not every run); five
   open story records; this story finished in this phase already (it counts once); outside who the
   arc is for, or the game cannot say; `forSelf` for a story that stages a fight (below); the
   story's rewards and the game's own experience over the reward table or a budget, the arc's
   included; the game cannot say how many quests are in their journal, or four are. On a reason the
   character says nothing and the arc's log says why.
4. The character that heard must be the change's in the game now: the game's `world check` of the
   change's keeper and of the actor. The keeper puts back a character that is gone with a new id;
   the new one is the one that counts. Then the switch and the phase again, after the game was asked.
5. The window: the story's title, its first quest's title and text, and one fixed sentence ("It
   goes in your journal (you have N of 4 quests there). Will you take it?"). It stays three minutes.
   Its binding is written with the question **before the window is sent**: the change, the story,
   the arc, the phase, the actor that heard and the speaker's object id, stage `open`. The question
   goes on the open list (`asks:open`, one entry for each question whose handling is not over, never
   cut to a length; the history `asks:index` keeps 60 for `ask action=list`). Both lists are written
   in a store step that fails when another writer changed them, and read again then. A `left` event
   for that player at that change is kept against the open offer.
6. An answer counts only when it names the player the window was opened for (an answer that names
   nobody is not recorded, for every question), and for an offer only from the speaker's object id,
   to a `yesno` window, timed within the question's life. It is recorded in one store step (`kvSwap`)
   that only one answer wins; an offer's Yes moves its stage to `accepted` in that same step. No,
   closing it, or no answer: nothing is written to the game, and the player rests.
7. Yes: one caller moves `accepted` to `starting` (another answer handler, or the sweep, finds it
   claimed). Then everything again: the Yes not older than ten minutes, the switch, the phase still
   running and naming the story, the player not walked away, the keeper and the actor, online. Then,
   every check of `decide` (apart from the open window, which is this one). The service reserves
   the whole story in `story_start` under the player, plan and question ID. Its write checks the
   applicable character-day and arc budgets in one statement. PostgreSQL acquires the budget
   locks in order before taking the statement's snapshot. Then the service checks the switch,
   phase and player again. The runner's online-only start (`startNow`) requires the matching
   unexpired reservation and attaches it when it creates the run. Each quest it writes promises
   and pays with the arc, taking over its share of the reservation. The run's end releases the
   remainder. Finishing
   the story puts the player in the phase's ledger, as any story the phase names; a quest of it does
   not by itself. Stage `started`. If it cannot start, nothing is started, the promise is let go,
   the arc's log says why, and the game shows the reason in a window with an OK button (bridge 8;
   nothing on an older one).
8. **A restart** between the Yes and the start: the question is still on the open list, at
   `accepted` or `starting`. The sweep (every minute, and whenever an answer is read) hands it on
   again: `accepted` is claimed and started as above; `starting` looks for a run that carries the
   question's id among the player's latest stories and records it as started, or starts it.

**What holds it.** The start is the service's own (`asService`, through the runner) on the player's
explicit Yes, of a story a person approved that a person's arc names. `forOthers` is not asked (the
start acts on the speaker alone), nor `forWorld` (the character was placed by the phase, by the
arc's own path). **`forSelf` holds a story that stages a fight** (`stagesFight`: a hunt that spawns,
a scene whose cast fights or ambushes), as it holds any start of one (#548): the creatures are in
shared space, and others nearby can fight them, whoever approved the story. Under `nobody` such a
story is not offered; under `team` only to a character of the team (the game's admin flag); under
`everyone` to anyone. When it holds, the character says nothing and the arc's log says why: no
window. A story with no fight is offered under every ruleset. `askedGifts: never` does not hold it:
nobody asked an agent to give anything; what the story pays is fixed by a person's approval and
earned by finishing it. `agentGives` would allow it either way: a quest's own reward is earned. What
also holds it: the switch "Characters that offer stories", off until a person turns it on; `caps`
(the reward table and the budgets, the arc's included, checked before the window and again on Yes,
where the store checks and reserves the arc's budget atomically. A player gets a refusal when the
budget is spent. With `caps` off nothing is over); and who the arc
is for. A protected character is guarded against others only: the speaker is the only character an
offer acts on, so a protected character's own word and Yes start it (the owner's decision on #500).
A character placed by hand offers nothing (`world` refuses `offers`); a phase's character offers
only a story the phase names (refused at the arc's save).

An offer Yes uses the same `story_start` reservation as a queued start. It covers the full
path, including the game's XP and the most valuable reward option of every quest. SQLite checks
the arc's remaining budget in the insert statement. PostgreSQL also takes a transaction lock for
the arc before that statement, so a second Yes sees the first reservation. The row carries the
question ID, and a resumed Yes excludes that same reservation from its budget check. An unstarted
Yes stops counting after ten minutes or when refused. The service clock deletes expired
unattached offers. Plain starts use the same atomic reservation check, including when queued
offline and when their payout is recalculated at login. A capped start checks the applicable
character, agent and arc amounts together. The Given, character, arc and Audit pages show the
same counted amounts, with story reservations shown separately from recorded gifts and promises.

| Question | Answer |
|---|---|
| Where is it kept? | The offer in the change's `spec` (JSON); the switch, the question with its binding and stage (`ask:qo-…`), the open list, the rest, a walk away (`offer:left:…`) and which way an offer-only character was placed (`offer:listens:…`) in the store's key-value table; what a Yes reserved in `story_start` with its arc and question ID; the run with its arc and question; the arc's log. |
| What survives a restart of the service? | Everything written. A window open across it is answered as before: its answer is read from the event file. A word said while the service was down is not answered (older than 30 s). A Yes recorded before the stop is started once by the sweep; a start made before the stop is found by the question's id and not made again |
| What survives a restart of the game? | The character is placed again by the world sync, keeper and actor anew: a window opened at the actor before starts nothing on its Yes ("not the one in the game now"); the player says the word again |
| The keeper puts back a character that was gone? | The new actor answers to the word, and its Yes starts the story; a window of the one that is gone does not |
| The phase ends with a window open? | The character is taken out with the phase's world, and the Yes starts nothing: the phase that offered it is over |
| The switch is turned off with a window open? | Its Yes starts nothing, and the character no longer listens |
| The player logs out while their Yes is checked? | Nothing starts, and nothing is queued for their next login |
| One account, many characters? | Each character may be offered it and paid, as an agent could start it for each: bounded by the reward table, each character's day and the arc's budget. Not held by account |
| At 500 players online? | A line said near such a character costs one read of the switch (cached) and one of the change; a refusal of a moment ago, none more. The open list is one read for every window check, whatever the number of windows |

The conversation window of #397 would be a second way to the same rule (a topic marked "offers"
in place of a typed word); `createOffers` is the one place that decides.

### Budgets

A cap for one call is not a budget: ten calls under the cap are ten times the cap. The service
keeps a record of everything it gives and holds every gift against one table and three budgets.

| | What it limits | From |
|---|---|---|
| **The reward table** | What one quest, or one grant, pays a character of a level, in credits and in experience | The game's own tables: in credits, three times what one destroy mission from a terminal pays at that level (`destroy_rewards.tab`); in experience, what a quest of tier 3 pays (`quest_experience.tab`). At level 34: 10,137 credits and 14,850 experience |
| **A character's day** | Everything given to one character in a UTC day | The setting `budgetCharacterDay`, 100,000 |
| **An agent's day** | Everything one agent (a role and a client name) gives in a UTC day | `budgetAgentDay`, 300,000 |
| **An arc** | Everything an arc gives from start to end: its phases' payouts and the rewards of quests written for it | `budgetArc`, 500,000 |

The budgets count **credits' worth**: credits as they are, ten experience as one, an object as
1,000, a skill as 5,000, a buff as 100, a loot roll as the most its table can make. The service
cannot see what an item sells for, so every object counts the same; a loot table's worth is read
from the game's own prices ([Direct loot grants](#direct-loot-grants-392)). The rules are `packages/core/budget.ts`, with no store and no game in
them; why each number is what it is stands there and in [mcp-server.md](../mcp-server.md#budgets).

```mermaid
flowchart TD
    A[Something is about to be given:<br/>a grant, a quest's rewards, a story started, a phase's payout] --> W{Who is behind it?}
    W -- the service: an approved story's quest --> SEND
    W -- the service: a phase's payout --> ARC{Would the arc go<br/>over its budget?}
    ARC -- yes --> NOPAY[Nothing is paid.<br/>The payout is settled as NOT paid<br/>and the arc's log says why]
    ARC -- no --> SEND
    W -- an agent or a person --> T{Above the table for the level?<br/>Over the character's day,<br/>the agent's day, the arc?}
    T -- no --> SEND[Sent to the game]
    T -- yes, a person --> NOTE[The reasons are kept<br/>with the approvals] --> SEND
    T -- yes, an agent --> PARK[Parked: waiting for approval n,<br/>with the numbers. Nothing is sent]
    PARK -- a person approves --> SEND
    PARK -- refused or expired --> END[Never given]
    SEND --> Q{A quest's rewards?}
    Q -- yes --> PROM[Recorded as promised:<br/>counted from now]
    PROM -- the quest completes --> REC
    PROM -- the quest is abandoned --> DROP[Dropped: counted no more]
    Q -- no --> REC[Recorded as given: who, to whom,<br/>what, its worth, the source, the approval]
```

Who is asked follows the layers of an approval. An agent's call that is above the table or over a
budget is parked before anything reaches the game. A person's own action runs, with the reasons
kept on the Approvals page. The service's own payouts are not asked about: a story's quests were
approved with the story, and an arc's payouts are held to the arc's budget instead, once when the
arc is approved and started (an arc whose phases pay one character more than the whole budget is
refused), and again before each payout.

A quest's rewards are **promised** when the quest is written and count from that moment, so ten
quests in ten journals cannot each be "inside the budget". The promise becomes the gift when the
quest completes (and then counts on the day it was paid), and is dropped when the quest is
abandoned.

| Question | Answer |
|---|---|
| What survives a restart of the service? | Everything: gifts and promises are rows in the store, and every check reads the totals from it. Nothing is counted in memory |
| What survives a restart of the game? | The record does. A promise waits with its quest, which the game keeps |
| What if the service stops between sending a grant and recording it? | The grant is in the change journal and the activity log, and not in the record: the day's total is short by that one gift. The Changes page shows it |
| What if the game does not answer in time? | The grant was sent, so it is recorded and counted. If the game says it failed, nothing is recorded, and a promise is dropped |
| What if the character's level cannot be read? | The table for level 1 applies, and the reason says so. For a gift inside the table for level 1 the level is not asked for at all |
| When does a day begin? | At midnight UTC. A budget is not a rolling 24 hours |
| Does an approved gift count? | Yes: it is recorded with the approval's number, under the agent that asked |
| Does what a person gives count? | Yes, against the character's day, so the agent's next gift sees it. It does not count against any agent's day |
| What does an agent see? | The reason, with the numbers, when a call is parked; `history player=…` with what a character was given and what is left of their day; `arc action=read` with what is left of the arc |
| Where does a person see it? | The Given page (Records): totals by day, by agent and by character, each gift with its story, arc and approval, and today's budgets. A character's page and an arc's page show their own budget |
| What does it not do? | It does not know what an item is worth, it does not see the game's economy (the bazaar, what players hold), and it does not undo a gift. Every credit is still paid from the game's `betaTest` money account, as before: telling story rewards from support compensation in the game's own economy log needs a change to the bridge script |
### The news

The service keeps the news of the server: **headlines**, each one or two sentences (up to 200
characters, one line) with the planet it is news on (or everywhere), where it came from, and when
it stops being news (seven days unless said otherwise). An **edition** is what a player on one
planet reads: the newest six headlines that are published and still news, the planet's own and
those for everywhere together. As text it stays under 900 characters.

```mermaid
flowchart TD
    subgraph rule["Written by rule, at once (packages/core/news.ts)"]
        start["An arc starts:<br/>its title and its first phase's title"]
        half["A phase's count passes half"]
        phase["A phase ends: the outcome that was given<br/>(or its count, or its days), who took part,<br/>the next phase's title"]
        story["A character finishes a playable story:<br/>who, and the story's title"]
    end
    subgraph hand["Written by hand"]
        operator["A person, on the News page"]
        agent["The game master's agent: news action=add"]
    end
    rule --> news[("news table<br/>text, planet, source, state, expires")]
    hand --> news
    news --> edition["An edition for each planet:<br/>the newest six, with those for everywhere"]
    edition --> situation["situation, under IN FORCE:<br/>news: lines for the planet the character is on"]
    edition --> voice["A character that answers by itself:<br/>the edition of its planet, in what is true now"]
    edition --> page["News page: every edition as a player reads it,<br/>every headline with its source; write, edit, remove"]
    edition -->|"bridge verb news, to the planet's own game server"| terminals["NewsNet terminals (step 2 of issue 131):<br/>Read Headline shows the edition"]
```

**Where the words come from.** A rule-made headline is built from what the author wrote: the
arc's title, the phases' titles, what a phase counts, a story's title, and the outcome given when
someone advanced a phase. Nothing is taken from a phase's text, which is written for the game
master and may hold what players should not know yet. So "The Smuggler War has begun: The raids.",
"The Smuggler War: 16 of 30 raider camps cleared.", "Dravis was caught at the cantina. Kira and
Tobin took part. Next in The Smuggler War: Aftermath.", and 'Kira finished "What Pell Owes".'
The same fact is news once: a headline that was removed is not written again.

**Where it is news.** An arc's headlines are for the one planet all its world changes are on;
when they are on several planets, or it has none, they are for everywhere. A story's is for the
one planet its steps are on.

**Who is named.** A character is named by first name, and only for being in a phase's ledger or
finishing a playable story. A switch on the News page turns names off: then they are described by
profession ("a smuggler and two pilots"), and as "a traveller" when the game cannot say what they
are (they are offline). Until the switch is used, the server's configuration decides (`newsNames`,
on unless set to false). It applies to headlines written from then on.

**Who decides.** Headlines made by rule are published at once, and so is one a person writes on
the News page. One an agent writes with `news action=add` (the game master, or the developer)
is words for every player there, like a broadcast: the call is parked and the headline is
published when a person approves it on the Approvals page. A person can change or remove any
headline. The other roles read the news and cannot write it. One thing still reaches players
unread: the outcome an agent gives when it advances a phase is the first sentence of that
phase's headline.

**A model's voice.** A switch on the News page, "A model writes the news", is off until a person
turns it on, and is kept as the time it was turned on (`news:model` in the store's settings).
While it is on, the service's clock gives each new rule-made headline to the Studio service's job "Writing
the news" (`POST /studio/news`, no tools): the headline, its planet, and the title of the arc or
story it came from, never a phase's text. What the model writes is kept beside the rule-made
headline as `waiting`, with the same planet, source and end, and the rule-made key with `:model`
after it. It is in no edition. A person publishes, edits or removes it under "Waiting for you";
publishing it removes the rule-made headline it rewrites, so the edition carries one of the two.
The service refuses what a model wrote when it is empty, longer than a headline, the same words,
or has a number the headline and its facts do not have; a person reads the rest. The proposal's
switch to publish a model's headline unread is not built (AGENTS.md section 8).

```mermaid
stateDiagram-v2
    [*] --> Published: a rule writes the headline
    Published --> Asked: the switch is on, at the next minute
    Asked --> Waiting: the model wrote it again, and the service kept it
    Asked --> Published: refused or failed, tried again up to three times, then left as it is
    Waiting --> Replaced: a person publishes the model's headline
    Waiting --> Published: a person removes the model's headline
    Replaced --> [*]: the model's headline is in the edition instead
```

| Question | Answer |
|---|---|
| What survives a restart of the service? | The switch and every headline, waiting ones too: they are in the store. How often each headline was tried is forgotten, so one that failed is tried up to three times more |
| What if the Studio service is down, or has no model? | The rule-made headline stands and is in the editions as before. The service writes one line in its log and asks again at the next minute, three times at most |
| Is anything written while the switch is off? | No. Turned on, only headlines written from then on are given to the model |
| What does it cost? | One short request for each rule-made headline, a few a day, on the Model use page under "Writing the news" |

**Into the game.** The game's side is a script on the terminal and a bridge verb `news`
([the assessment](../proposals/news-terminals.md) says why it is built so). The service sends the
news to a game whose bridge is 9 or later, where an edition ends by itself ([the
protocol](gm-bridge-protocol.md)); it knows which bridge a game runs because the game says so
("What the game's bridge is" above). A game before bridge 9 is sent nothing. Nothing is saved.

- **Sending.** Every minute, and after anything that changes the news, the service works out each
  running planet's edition and sends it (`news action=set`) to that planet's game server with
  `ttl=900`: when it differs from what was sent to this run of the planet's server, and again
  every five minutes. The game shows an edition only until its `ttl` runs out on the game server's
  own clock, then the game's own headline again.
- **Why 900 seconds and five minutes.** The service looks every minute, so a resend lands within a
  minute of being due. A `ttl` of three resends keeps the edition up through two sends that fail in
  a row (a zone busy, a console that does not answer), and a service that stops sending leaves
  the game's own headline behind within fifteen minutes. A send is one console call for each
  planet that is up, every five minutes.
- **What a planet holds.** A planet with nothing to show is asked once for each run of its game
  server what it holds (`news action=get`). When that is an edition this service does not hold
  (one an earlier run of the service left, also on a planet that was down when the service
  started and came up later), it is cleared; when it holds none, nothing is sent until there is
  news. A planet whose news ran out is cleared. A planet switched off is cleared while its zone is
  up. A zone that is down is not asked.
- **The clear at a stop is the prompt way; the `ttl` is the safety net.** A graceful stop (SIGTERM
  or SIGINT) has one deadline of three seconds from the signal. No send starts any more, and one
  under way is told to give up; the wait for it ends at the deadline. In the time that is left,
  every planet that is up and may hold an edition is cleared, so its terminals show the game's own
  headline at once. Every planet not cleared is logged with why (the game did not answer in
  time, the stop ran out of time, the game refused), and when nothing was cleared the log says
  why (the game is not up, its bridge did not answer `hello` or is older than 9, no planet holds
  an edition). The process exits at the deadline whatever the game does. A crash, a kill, or a
  planet the stop did not reach shows its edition until its `ttl` runs out, fifteen minutes at
  most, with no call needed.

```mermaid
stateDiagram-v2
    [*] --> Unknown: the service starts, or the planet's game server starts
    Unknown --> Sent: the planet's game server took its edition
    Unknown --> Cleared: news get finds none, or one this service does not hold is cleared
    Unknown --> NoTerminals: the game's bridge is older than 9
    Sent --> Sent: the edition changed or five minutes passed, so it is sent again with its ttl
    Sent --> Cleared: the service stops, or the planet is switched off, or no edition is left
    Sent --> Expired: nothing was sent within the ttl (a crash, a kill, a stop that did not reach it)
    Expired --> Sent: the service sends again
    Cleared --> Sent: an edition is sent
    Sent --> Unknown: the planet's game server restarts (it kept nothing)
    Cleared --> Unknown: the planet's game server restarts (it kept nothing)
    NoTerminals --> Unknown: the game restarts (a new build may have bridge 9)
    NoTerminals --> NoTerminals: nothing is sent in this start, said once
```

| Question | Answer |
|---|---|
| What survives a restart of the service? | Every headline: they are in the store. What it had sent to each planet is forgotten. At the first look, a planet that is up and has an edition is sent it; a planet that has none is asked what it holds, and cleared when that is an edition. A planet whose zone is down is asked when it comes up. A graceful stop clears every planet that is up before the process exits |
| What survives a restart of the game? | Nothing in the game: an edition is kept in the game's memory. The service notices the new start of each planet's server and sends it its edition again within a minute |
| What if the game's bridge is older than 10? | Its bridge says so. The service sends nothing, and writes one line in its log for each start of the game: "the game has no news terminals (this service speaks GM bridge 10; the game runs bridge 8: install the bridge release gm-bridge-10, compile, and restart the game)". The news is still told by characters and to agents |
| What if the service is down? | A graceful stop clears the edition first, and the terminals show the game's own war headline. Otherwise (a crash, a kill, a planet the stop did not reach in time) the game shows the last edition until its `ttl` runs out, fifteen minutes at most after the last send, then its own headline |
| What does a terminal show with no news? | The game's own war headline. That is also what it shows after a graceful stop, after its planet is switched off, and once an edition's `ttl` has run out |
| When does a headline stop being news? | When its days are over (seven unless said otherwise). It stays in the table and on the News page; it leaves every edition |
| Can the same thing be reported twice? | No. A rule-made headline carries what it is about (an arc's phase and whether it began, passed half or ended; a story) and is written once |
| What is not news? | Anything players do outside an arc or a playable story: the game reports none of it to the service. A story an agent closes by hand is not news either; only one the server ran to its end |
| Does it cost anything? | No model is asked. Describing characters instead of naming them asks the game for each one's profession, once, when the headline is written |

**The NewsNet call-out (bridge 10, issue #395).** A player who walks up to a NewsNet terminal while
their planet's edition is not over reads one line in their chat, `NewsNet: <the edition's title>`,
once for each edition. The game plays it only while this service holds its lease there, only for an
edition whose ttl has not run out, and only for one that carries a `stamp`: the service sends each
edition with the id of its newest headline as its stamp. Publishing any headline that becomes its
newest changes the stamp, including a galaxy-wide headline in several editions. A resend keeps the
same stamp. The short call-out shows the edition title, and **Read Headline** shows the articles.

**The login message.** The game shows one stored line to every player at login, in red, and with
`/motd`. A headline reaches who reads the news; a broadcast reaches who is online when it is sent;
this reaches everyone, whenever they next log in. The service sets and clears it with the bridge
verb `motd` (`news action=login_set`, `login_clear`, `login_read`, and the card on the News page).

```mermaid
stateDiagram-v2
    [*] --> None: the game shows its own welcome line
    None --> ByHand: a person set it on the News page, or approved an agent's
    None --> ByArc: the switch is on and a phase of an arc began
    ByArc --> ByArc: the next phase began
    ByArc --> None: the arc ended, or the switch was turned off
    ByHand --> None: cleared
    ByHand --> ByHand: set again
```

| Question | Answer |
|---|---|
| Who keeps the message? | **The game**, in its own database (it is the game's login message, an object variable on a planet object). It survives a restart of the game and of the service, and stays until it is cleared. This is the one thing the service puts into the game that it does not have to put back |
| What does the service keep? | What it last set, when, who set it, and whether a person or the switch did (the store). The page shows next to it what the game has now, read from the game: if a god command changed it in the game, the page says so |
| Who may set it? | A person on the News page, at once. An agent's `login_set` is a risky action: it is parked, and set when a person approves it. Only the roles that may write a headline may ask (the game master and the developer). Clearing is not parked |
| The switch "show the running arc's phase" | Off unless a person turns it on. On: within a minute of a phase beginning, the message becomes the arc's title and the phase's title; when no arc runs any more it is cleared; turning the switch off clears a message the switch set. The arc's phases were approved by a person and a person moved the switch, so nobody is asked again |
| Can the switch write over a notice a person set? | No. A message set by hand stands until it is cleared; the switch sets one only when there is none, or the one that is there is its own |
| What if the game's bridge is older? | The card says so in the sentence that names both versions, and shows no form. The tool refuses the same way |
| What survives a restart of the service? | Everything: the game has the message, and the store has what was set and the switch |

### The resource report

The game spawns named resource types, each for one to three weeks, and replaces them by itself.
It writes every one into its own database, with players' harvesters and the market's listings in
tables beside it, and no script can read how long a type has left
([the research](../proposals/resources.md)). The service reads those tables on a timer and keeps
**readings**: the game keeps asking prices and no history of sales, so a trend can only come from
readings of our own. The game master's role has no `sql`: the service runs the queries, and an
agent reads the report with the tool `resources`.

**Layers.**

| Layer | Where | What it does |
|---|---|---|
| The queries and the rules | `packages/core/resources.ts`, no I/O | The six queries as constants, the sqlplus script, a reading parsed from its answer, days left, what is rare, what changed between two readings, the floor of three, the report as text, the guard on a resource crate |
| The reader | `drivers/swg-source/resources.ts` | One sqlplus run in the database container, the game's two resource tables from the cluster container, the store. The timer's part, the tool, the page's view |
| The store | `packages/core/store.ts`, migration 17 | `resource_reading` (one row a reading; the newest keeps the whole reading), `resource_price` (what was offered for a type, a row whenever it differs from the last), `resource_change` (what changed between two readings) |
| The tool, the situation report, the page | `drivers/swg-source/tools.ts`, `gm.ts`, `packages/web/api.ts`, `apps/web/src/pages/resources.tsx` | All three read the newest reading from the store. None of them asks the game's database |

**Technology choices.** The game's database is Oracle, reached the way the `sql` tool reaches it:
`sqlplus` inside the database container, the script on stdin, the transaction opened read only.
The reader does not use the `sql` tool's script, because that one prints a table with headings
for a person to read. Each of the reader's rows is one line of text with its fields joined by
`|`, behind a letter that says which query it came from, so nothing depends on how sqlplus lays
out columns. All six queries run in one transaction, so a reading is one moment of the database.
The last row is an end marker: an answer without it was cut short and is not kept.

```mermaid
flowchart TD
    subgraph game["The game's database (read only; nothing is added or changed)"]
        clock[("clock")]
        types[("resource_types, planet_objects")]
        harv[("harvester_installation_objects,<br/>installation_objects, tangible_objects, objects")]
        market[("market_auctions,<br/>resource_container_objects")]
    end
    tick["Every minute (main.ts): is the newest reading<br/>older than resourceMinutes (15)?"] -->|yes| run
    again["resources action=refresh, or 'Read again'<br/>on the page: at most once a minute"] --> run
    run["One sqlplus run: the six constant queries<br/>in one read-only transaction"]
    clock --> run
    types --> run
    harv -->|"a count only when three owners stand behind it;<br/>no owner is selected"| run
    market -->|"listings and prices only when three sellers<br/>stand behind them; no seller is selected"| run
    run --> parse{"Has the answer a clock<br/>and the end marker?"}
    parse -->|no| failed["Not kept. The last reading stays, with its age,<br/>and the next try is five minutes later"]
    parse -->|yes| reading["A reading: live types with planets, attributes<br/>and the moment each ends; harvester counts; asking prices"]
    tables["resource_tree.tab, resource_distribution.tab<br/>from the cluster container, kept for a day"] --> rare["What is rare: an attribute in the top tenth<br/>of its class's range, or a class of one planet"]
    reading --> compare{"What changed since<br/>the reading before?"}
    compare --> changes["A type arrived. A type ended, and what followed it in its class.<br/>A lowest asking price moved by more than a third"]
    reading --> store[("The store: resource_reading (the newest whole),<br/>resource_price, resource_change; 30 days")]
    changes --> store
    store --> tool["The tool resources: a planet, one type, what changed"]
    store --> situation["situation: two lines for the character's planet"]
    store --> page["The Resources page"]
    rare --> tool
    rare --> situation
    rare --> page
    compare --> headlines["Headlines by rule (packages/core/resource-news.ts):<br/>a worked type gone and what came, a type of rare quality<br/>found or leaving, a price that moved"]
    headlines --> news[("The news: at most two of them<br/>in a planet's edition")]
    store --> voice["A character that answers: its planet's lines,<br/>and the type a player named, with asking prices"]
    rare --> voice
```

**The game's clock, and why days left are an estimate.** A type ends on a moment of the game's
own clock, fixed when it spawned; harvesting does not use it up. The game loads that clock from
its database when it starts and counts it in real seconds while it runs, so a day the game is
switched off is not a day of a resource's life. The report therefore never turns the moment into
a date. It gives days left as the moment less the clock at the game's last save, divided by the
server's `resourceTimeScale` (86,400 unless the game's configuration says otherwise, and then the
setting `resourceTimeScale` must say the same). A reading taken while the game is down has the
same clock as the one before it, and so the same days: they stand still, as the type's life does.
When two readings in a row have the same clock, the report says that the game did not save
between them and may be down.

```mermaid
stateDiagram-v2
    [*] --> Off: databaseContainer or dbConnect is not set
    [*] --> NeverRead: both are set
    Off --> [*]: the tool and the page say which setting is missing.<br/>Nothing is tried, and nothing else fails
    NeverRead --> Fresh: a reading is kept
    NeverRead --> Unreadable: the first try fails
    Unreadable --> Fresh: a later try works (one every five minutes)
    Fresh --> Due: resourceMinutes have passed
    Due --> Fresh: a reading is kept, and compared with the one before
    Due --> Stale: the try fails
    Stale --> Fresh: a later try works
    note right of Unreadable: The Resources page is hidden.<br/>The tool says why
    note right of Stale: The last reading is shown with its age,<br/>and the answer says the last try failed
```

**Privacy, as code.** A harvester and a listing belong to a named player.

- No query selects an owner, a seller, a vendor's name, a place or a position. An owner is used
  once, inside the database, to count how many different ones there are.
- A count of harvesters, and the count and prices of listings, leave the database only when at
  least three different owners stand behind them. Below that the row arrives with empty numbers,
  and the report says "a few". With a few listings no price is shown. The service holds the floor
  a second time: a number under three is not kept even if an answer carried one.
- Where a harvester stands is never read.
- A test fails when a query names one of those columns outside the count, or sends an aggregate of
  the market that is not behind the floor (`packages/core/resources.test.ts`).

**The news, and a clerk who knows the prices.** Each reading compares itself with the one before
and writes headlines by rule, with no model (`packages/core/resource-news.ts`): a type that
players worked (harvesters ran on it, or it was on offer) or of rare quality is gone from a planet,
with what of its class came there ("Oxaxis, a Kammris Iron, is gone from Tatooine. Quadrene has
taken its place."); a type of rare quality (an attribute in the top tenth of its class) was found,
or comes within two days of its end; a type's lowest asking price moved by more than a third. Each
is for one planet, written once (its key), news for one to three days (a price for one), and four
at most from one reading. Nothing is written from a first reading, or from one the game did not
save before (it may be down). An edition carries two of these at most, so the stories' news comes
first. A character that answers by itself is told its planet's lines in what is true now: the type
a player named (by its name or its class), those of rare quality, those that leave soon and the
five most on offer, each with its asking prices when three or more sellers stand behind them (the
report's floor). Nobody is named in either: the report holds no owner and no seller.

**The economy.** The report is read-only, and the game master adds nothing to what it reads.
`grant` refuses a template under `object/resource_container/` for every mode but the developer's,
in the role's `refusal` (so it is refused, not parked): "the game master does not add resources to
the economy". No tool ends or renames a type, lists or buys on the market, or touches a harvester.

| Question | Answer |
|---|---|
| How fresh is the report? | As fresh as the game's last save plus the interval, 15 minutes unless `resourceMinutes` says otherwise. Every answer opens with when it was read and how long before that the game had saved. A new type is seen up to an hour after the old one ended (the game's own check) plus that |
| What does a restart of the service keep? | Everything: the readings, the prices and the changes are rows of the store. The first tick after the start reads the store, and reads the game's database only if the newest reading is older than the interval. It then compares with that stored reading, so a type that ended while the service was down is still seen to have ended, once. What is forgotten: that the last try failed, and the game's two tables, which are read again |
| What does a restart of the game keep? | Everything: the game holds none of it. While the game is down its database may still answer; the readings then carry the same clock, and the days stand still |
| What if the database container is not set? | The report is off. The tool and the page say which setting is missing, the timer does nothing, and the page is not in the navigation. Every other tool works as before |
| What if the database cannot be read? | Never read: the page is hidden and the tool says why. Read before: the last reading stays, with its age and the reason the last try failed. The service log has one line when it starts failing, not one a minute |
| What if the game's resource tables cannot be read? | The report stands. A class is shown as the database names it, and nothing is marked rare: the report says that rare is not known |
| What is kept, and for how long? | The newest reading whole. Of older readings one line each (when, the game's clock, how many types). A type's listings and prices whenever they differ from its last row, and a row with no listings when the offers are gone. Each change. All for 30 days, pruned when a reading is kept |
| Can a person or an agent put text into the queries? | No. They are constants; the tool's arguments choose only what to show of the stored reading. A test compares what the database container was sent with the constant script |
| What does it cost? | No model. One sqlplus run each interval, and two files read from the cluster container once a day |
| What does a restart do to its news? | Nothing is lost: the headlines are in the store, and each fact has a key, so a reading after a restart that compares with the stored one does not write one twice |
| What is not in it? | Where on a planet a type is richest (the ground, below, asks the game for that), what crafters want it for, and a sale's price (the game keeps none) |

### The ground: how rich a point is, the richest point, and players' structures

Only the planet's own game server knows how a type's density is spread over its ground. The bridge
verb `resource` (bridge 1, [protocol](gm-bridge-protocol.md#resource-how-rich-the-ground-is-in-a-resource-type))
reads it for the tool `resources`, actions `density` and `richest`. Both only read.

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/ground.ts`, no I/O | The verb's reply read, what a density means (the game's thresholds for sampling by hand), the query for a planet's players' structures, and the search for a point that keeps clear of them |
| The work | `drivers/swg-source/ground.ts`, made in `gm.ts` | The verb on the planet's game server (`bridgeAt`), after `verbs.need("resource")` and the zone's check; the richest point kept in the store; the structures read with sqlplus and kept ten minutes |
| The tool | `drivers/swg-source/tools.ts`, `resources` | `density` and `richest` go to the ground, every other action to the report. The tool is a read (`READ_TOOLS`): no approval, under any policy |
| A world change | `putIn` in `gm.ts` | After the place check, and before the game is sent `world place`: clear of players' structures, or moved, or not placed |

```mermaid
flowchart TD
    A["resources action=richest planet=tatooine name=Oxaxis"] --> B{"Does the report place the type<br/>on another planet only?"}
    B -- yes --> R1["Refused: the game would answer for any planet<br/>while spawnAllResources is on"]
    B -- "no, or no report" --> C{"Has the bridge the verb resource,<br/>and is the planet up?"}
    C -- no --> R2["Refused, with both bridge versions,<br/>or 'tatooine is not running now'"]
    C -- yes --> K{"Kept in the store<br/>for this type and planet?"}
    K -- yes --> T["The point, and when it was found"]
    K -- no --> G["The planet's game server: a 65 by 65 grid,<br/>then 21 by 21 around its best point"]
    G --> S[("kv ground:richest:planet:type")]
    S --> T
    W["A world change at a point (by hand, an arc's phase)"] --> P["The place check: can a player stand there?"]
    P --> Q{"Can the game's database<br/>be read?"}
    Q -- "not set" --> PL["Placed, and nothing is said"]
    Q -- "set, and it fails" --> PN["Placed, and the result says<br/>players' structures were not checked"]
    Q -- yes --> D{"A player's building or installation<br/>within 150 m (characters) or 40 m (objects)?"}
    D -- no --> PL
    D -- yes --> M{"A point on rings 25 m apart, out to 500 m,<br/>that keeps the distance and 15 m more?"}
    M -- yes --> P2["Moved there, and the place check is asked again"] --> PL2["Placed: 'moved 175 m north to …,<br/>to keep 150 m from players' structures'"]
    M -- no --> RN["Not placed, with the reason; tried again later like any change"]
```

**Players' structures.** The query reads, for one planet, every top-level object that is a building
or an installation (`building_objects`, `installation_objects`; a harvester has a row in the
second) and has an owner, and selects only its point and whether it is a building: no owner, no
name. The service uses the points in the search above and nowhere else: a result says that a
change was moved to keep clear of players' structures, never where one stands or how many there
are. The query runs on the live game's Oracle: it completes, and on a game whose database holds
no building or installation it returns no rows. That it finds a player's structure (top-level
objects have `contained_by` 0, a player's structure a non-zero `owner_id`) is read from the schema
and *unverified* until a game has one.

| Question | Answer |
|---|---|
| What survives a restart of the service? | The richest point of each type and planet, in the key-value store: a type's density map is fixed while it lives, and a new type has a new name. The structures are read again (they are kept ten minutes in memory) |
| What survives a restart of the game? | Everything the ground needs: the game keeps none of it, and a type's map is computed from its seed |
| What if the game's bridge has no `resource`? | `density` and `richest` say so in one sentence with both versions, and nothing is sent. World changes are placed as before |
| What if the planet is not running? | The tool says so, as every tool does of a zone that is not up |
| What does it cost? | `richest`: 4,666 density reads on the planet's game server, once for each type and planet. `density`: one. The structures: one sqlplus run for a planet every ten minutes at most, only when something is placed there |
| Is it a change? | No. Neither the verb nor the query changes anything, and the tool is in `READ_TOOLS` |
| A player's survey? | Bridge 2 writes a `survey` event when a player's survey tool finishes: the type, and the best point of the survey's grid. The intake keeps it in the game log, and `events` shows it. Nothing waits on it yet |

### A holiday the game ships

An event of the lore may name one of the game's four holidays (`data.holiday`). The game ships
each complete, and switches it twice: a key of its configuration at start, which gates its gifts and
quests, and a universe-wide event, which brings its decorations and vendors and is not saved
([two switches](../knowledge/holidays-two-switches.md)). The service works the second, and only for
a holiday whose key is on, through the bridge verb `holiday` (bridge 4, specified on issue #154;
[protocol](gm-bridge-protocol.md#holiday-a-shipped-holiday-specified-not-in-a-game-yet)).

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/holidays.ts`, no I/O | The four holidays and their names in game; an event's `data.holiday` checked (it needs an end); the verb's reply read; which approved events name a holiday and are in force; what to start, what to stop, what cannot start and why |
| The work | `drivers/swg-source/holidays.ts`, made in `gm.ts` | `check` on saving and approving an event; `sync` every minute from the clock in `main.ts`; `view` for the Settings page. Every call after `verbs.has` or `verbs.need("holiday")` |
| The pages | Settings ("Holidays"), the Server lore's event editor ("One of the game's holidays"), `GET /api/holidays` | The keys this game was started with, what runs, the events that name each, and what this server does about each |

```mermaid
flowchart TD
    tick["Every minute (main.ts)"] --> named{"Does an approved event name a holiday?"}
    named -- no --> none["Nothing is asked: the game's holidays are its own"]
    named -- yes --> verb{"Has the game's bridge the verb holiday?"}
    verb -- "no, or the game is down" --> wait["Nothing is sent; Settings says why"]
    verb -- yes --> list["holiday action=list: what runs, the keys"]
    list --> each{"For each holiday an event names"}
    each -- "an event is in force, it does not run, its key is on" --> start["holiday action=start: journaled"]
    each -- "an event is in force, its key is off" --> blocked["Not started; the service log says why"]
    each -- "no event is in force, it runs" --> stop["holiday action=stop: journaled"]
    each -- "as it should be" --> ok["Nothing"]
```

| Question | Answer |
|---|---|
| When does it start and stop? | Within a minute of the event's start and end (`starts`, `ends`). An event that names a holiday needs both. An event that comes back every year (`data.schedule.repeat: "yearly"`) starts and stops it each year, with nobody touching it: whether an event is in force is one function's answer (`inForce`, `packages/core/when.ts`) |
| What when the event has ended? | The clock sets an event whose time cannot come again to `ended` (`packages/core/when-clock.ts`). An ended event still names its holiday and is never in force, so the holiday is stopped at its end, whichever of the two looks first, and again whenever the game is found running it. Archive the event to leave the holiday to the game |
| What is checked when an event is saved? | The holiday's name, and, from the game, its key. A key that is off, or a bridge without the verb, refuses the save (and the approval) with the reason. A game that is not up lets it be saved: the clock does not start a holiday whose key is off, and the service log says so |
| What survives a restart of the service? | Everything: the events are in the lore, and what runs is asked of the game each minute |
| What survives a restart of the game? | Nothing in the game: the list of what runs is not saved. The game's controller starts a holiday whose key is on about ten minutes after a start, and the service then stops it again if no event is in force. During those minutes the holiday's decorations may stand |
| What about a holiday no event names? | It is left to the game: the service neither starts nor stops it |
| Is it recorded? | Each start and stop is in the journal (Changes) and the service's log |

### An event's attendance

An event of the lore may count who came and give each of them the same token (issue #325;
[the decision](../proposals/rulesets-and-agents.md#9-an-events-attendance-and-its-token-325)). Its
`data.attendance` names a herald (a character at the event's place), the rule (minutes within reach, 10 by
default, or a word said to the herald) and the reward: one of the game's live-event badges, or a holiday's
currency on an event that names that holiday (so it is paid only while the holiday runs). The gear tokens
are refused under Official and warned of under the other rulesets. Each token's worth in the budgets is a
row of `packages/core/tokens.ts` (a badge 1,000, a holiday coin 100).

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/attendance.ts`, `packages/core/tokens.ts`, no I/O | The fields checked (`checkAttendance`, called by `checkContent`); the ruleset's word on a reward; presence arithmetic; who is paid (one character for each account that attended, the longest there); the read-only query of the game's table `players`; the keyed hash |
| The work | `drivers/swg-source/events.ts`, made in `gm.ts` | `sync` every minute from `main.ts`: open, keep, read accounts, close; `seen` from the event intake (`server.ts` → `gameEvents`); `close` for a person; `view` for the page |
| The payout | `payNow` in `gm.ts` | The same path as an arc's phase: one `payout` row (`arc` = the event's id, `phase` 0), paid at the next login through `grant` (a badge through the game's verb `badge`), recorded with the source `event`, held to the budget of an arc |
| The pages | The Server lore's event editor ("Count attendance"), the event's page ("Attendance"), Given ("event attendance"); `GET /api/events/<id>/attendance`, `POST /api/events/<id>/close` | Who came, by character, never by account; what was paid; closing it before its end |

```mermaid
flowchart TD
    tick["Every minute (main.ts)"] --> due{"An approved event that counts attendance is in force?"}
    due -- "yes, not open" --> rules{"The ruleset allows its token, and the game's database is read?"}
    rules -- no --> waiting["Waiting, with why on its page"]
    rules -- yes --> herald["Open: reward and rule fixed, the herald placed as a world change"]
    herald --> intake["The herald writes near, left, heard; the game writes logout"]
    intake --> rows["Presence intervals in the store"]
    rows --> accounts["Each character's account read once (players.station_id, read only), kept as a keyed hash"]
    tick --> ended{"Past its end, or a person closed it?"}
    ended -- yes --> shut["Presences closed, the herald taken out"]
    shut --> pay["One payout for each account that attended"]
    pay --> login["Paid at the character's next login, through grant"]
    ended -- "closed already" --> nothing["Nothing more is paid"]
```

| Question | Answer |
|---|---|
| Who counts as present? | A character within 16 m of the herald (the game's own trigger volume) for the event's minutes in all, or who says its word once where ordinary speech is heard (50 m, [the distance](../knowledge/ordinary-speech-is-heard-at-50-m.md)). Time is added from `near` to `left`, or to their logout |
| One person with two characters? | Paid once: the account is read from the game's table `players` and kept as a keyed hash. The character longest within reach is paid; the page says of the other that it is counted once, through another character of the same account |
| What if the game's database cannot be read? | Without it the event is not opened (its page says why). An event that ended while it could not be read stays closing, and the clock tries again every minute |
| An event that comes back every year? | Each window has a run of its own, kept under the event's id and the year its window began in (`the-fete@2027`; `runKey`, `packages/core/attendance.ts`): a new herald, a count from nothing, and one payout for each account that year. The event's page shows the newest run and what each earlier year came to. An event with one window keeps its id as the key |
| An event the clock ended? | Over, not taken out: its run closes at the end of its window and pays, whether the clock's end or the attendance looked first. Only an event sent back to draft, archived, or ended by a person before its end closes unpaid |
| A second close? | Pays nothing: the run is closed, each account is marked paid, and the payout table keeps one row per character and event |
| What survives a restart of the service? | Everything: the run and every presence are rows. Events the game wrote meanwhile are read from the saved place of the events file |
| What survives a restart of the game? | The count. The herald is placed again within a minute. A presence that was open when the game went is closed at the minute the game was last seen up; a player still standing there is counted again from the new herald's first `near` |
| What wakes an agent? | Nothing: what is said to a herald wakes no turn (`wake.ts`) |
| Is it recorded? | The herald's placing and removal in the journal; each payout's result on the event's page; each gift on the Given page with its source |

### The audit report

For the owner alone (issue #333; [the decision](../proposals/rulesets-and-agents.md#8-the-audit-report-333)):
what the service itself knows about what was given and changed and by whom, what the game's own logs say the
team did as administrators, and a plain list of what none of it records. It reads and never writes.

| Layer | Where | What it does |
|---|---|---|
| The rules | `packages/core/audit.ts`, no I/O | The read-only query of the team (`teamScript`: every character of the accounts of the test list and the staff characters, from `players`, and their rows of `market_auctions`); the game's logging configuration read (`parseLogging`: whether each log is on, by which of the two routes, and its file); the "Not covered" list (`notCovered`), with the admin commands whose script says nothing of what they gave (`COMMANDS_WITHOUT_RESULT`) and the lines that turn the logs on (`LOG_LINES_TO_ADD`) |
| The game's logs | `packages/core/game-log.ts`, no I/O | A target's filters read as the game reads them (`fileFor`, `passesChannel`); a log's files listed (`LOG_FILES_SH`, `parseLogFiles`); its lines read in the game's format (`parseLogChunk`); the team matched by character and account (`teamIndex`, `teamAction`), and the characters the same lines show using an admin power (`godsOf`); every account name, station id and address taken out before a line is shown (`cleanText`) |
| The work | `drivers/swg-source/audit.ts`, made in `gm.ts` | The store's gifts, calls that changed the game (`changesSomething`) and `test_list` rows; the game's database; `exe/linux/localOptions.cfg` and `logServerTargets.cfg` read from the game's container; each log that is on listed and read from its newest end with `tail -c`, in the game's container, at most `LOG_READ_BYTES` (4 MB) of each |
| Who | The tool `audit`, held by the developer alone (and in `OPERATOR_BLOCKED`, so the Tools page never runs it); the Audit page (Records), `POST /api/audit`, which asks for the password again every time (`asked`), and which an open deployment refuses with what to use instead (the Developer key) | |

```mermaid
flowchart TD
    ask["The tool audit, or the Audit page with the password given again"] --> store["The store: gifts by who gave them, calls that changed the game, the test list's changes"]
    ask --> db{"Is the game's database set?"}
    db -- yes --> team["players and market_auctions, read only: the team by account, its listings now"]
    db -- no --> notread["The team: not read, and why. The logs are matched by first name"]
    ask --> cfg{"Can the game's logging configuration be read?"}
    cfg -- yes --> state{"Is a log on: a file target that lets its channel through?"}
    cfg -- no --> unknown["Each log: not known, and why"]
    state -- no --> off["Each log: off, with the lines that turn it on"]
    state -- yes --> list["Its file and rolled-over files, listed in the game's container"]
    list -- none --> unwritten["On, but not written yet: the game writes it from its next start"]
    list -- files --> tail["Read newest first with tail -c, at most 4 MB, until a file starts before the period"]
    tail --> lines["Lines of the period, the team's and those of characters seen using an admin power, without accounts or addresses"]
    store --> report["The report, with Not covered at its end"]
    team --> report
    notread --> report
    unknown --> report
    off --> report
    unwritten --> report
    lines --> report
```

**Where the game writes its logs.** Every process of the game reads `localOptions.cfg` (`servercommon.cfg`
includes it); the LogServer also reads `logServerTargets.cfg`. A channel lands in a file in one of two ways,
and the report reads either:

- a `[SharedLog] logTarget=file:<path>{<filters>}` in `localOptions.cfg`: each process writes the lines
  itself, appending to the same file. The lines of `LOG_LINES_TO_ADD` do this for both logs. No LogServer and
  no new image: on a deployment that adds a custom folder's `.cfg` files to `localOptions.cfg` at each start,
  one more file there, and a restart.
- a `file:` target in `logServerTargets.cfg` (inside the game's image), written by the LogServer from what the
  processes send it through `logTarget=net:<address>:44467` in `localOptions.cfg`.

**What is shown of a god in god mode** (#389). The game writes every command of a god in god mode a second time
(`Avatar: <account> executed command: (<target>) <command>`), the client's own requests included. The report
shows an admin command once (`echoes`: the second line of the same character, command, target and arguments
within a second, paired one to one, is left out). The client's own requests for what a window shows, a fixed list
read from their handlers (`CLIENT_HOUSEKEEPING` in `packages/core/game-log.ts`: an item's attributes, a crafting
window's slots and weights, the character sheet), are counted by character and command in one line and listed
only when asked (`housekeeping=true` on the tool; "Show them" on the page, which gets them with the report, so
showing them asks for no password again). Every other command of a god in god mode is shown, as "a command in
god mode": what is not on the list is never hidden. A command's target is shown as its target, not as whom it
acted on: `/createStaticItem` puts the item in the admin's own inventory, whoever is targeted.

The path is relative to `exe/linux`. The game rolls a file over to `<path>-2`, `-3` … at 2,000,000,000 bytes
and rotates nothing else; a `<path>.1` is someone else's rotation (with several processes appending, only a
rotation that copies and truncates works). The facts, with file and line, are in
[the note](../knowledge/the-game-keeps-no-customer-service-log.md).

| Question | Answer |
|---|---|
| Who is the team? | The test list and the staff characters this service is configured with, and every other character of their accounts. In the game's logs, also every character the same lines show using an admin power (an admin command run, a console command, god mode turned on), marked "on neither list". The game's admin table names accounts by their login name, which the game's database does not hold: an admin account with no character on either list that used no admin power in the period is not found, and "Not covered" says so |
| How is a line of the game's log matched? | By the character's object id and its account's station id (the game prints a station id unsigned, so a negative id of the database is matched plus 2^32), read from the database; with no database, by first name, and the report says so |
| How is an account shown? | As a short label of its keyed hash (the key of the attendance's hashes), the same every time; never its id. A line of the game's log shows its character's name only: the account name and address of a god mode line, and every station id in every form the game prints one, whoever its account is (the Chronicles' `player=(<oid>,<name>,<station id>)`, `station_id (n)`, `stationId n`, `account n`, `SUID n`, a transfer's `[n, …]`, a structure's admin list of ids between bars: `cleanText`, #416), are taken out |
| How much is read? | Each log's newest 4 MB at most (`LOG_READ_BYTES`), newest file first; at most 200 of the team's lines are shown, the newest. A last line still being written is left out. When the read stops before the period's start, "Not covered" says how far back it reached |
| What is not covered? | Each log that is off, not known, or on and not read (with why); for a log that is read, the time before its files start (it was turned on then, or older lines were rotated away or lost with the container); what an admin command did beyond its name, target and arguments (the script of `/grantSkill` and others writes nothing of its own); admin accounts not found; changes made in the database, by code in the game or through the server console; the bazaar's history while the customer service log is off |
| What survives a restart? | Nothing is kept by the service: the report is read again each time, from the game's files as they are. The files survive a restart of the game; they are lost when the game's container is made again unless its `exe/linux/logs` folder is on a volume |
| Is it recorded? | A call of the tool is in the activity log like any other. The page's reads are not tool calls |

### The first-run setup

A new installation is led from an empty store to an agent that answers a tell (#329). The service
decides when it is offered (`setupOffered` in `packages/core/setup.ts`), the page says what each step
finds (`apps/web/src/lib/setup.ts`), and every step is done with the controls of the page it belongs
to (Rules, Settings, the Agents page's name form), through the same routes and guards.

```mermaid
stateDiagram-v2
    [*] --> Offered: a fresh store, no names and no turns
    [*] --> NotOffered: a store with names or turns, a running server
    Offered --> Game: the first page opens the setup
    Game --> Ruleset: the game answers (its bridge, or the driver's own check)
    Ruleset --> ModelKey: a ruleset is chosen
    ModelKey --> Names: a provider can be reached
    Names --> FirstTell: an agent has a name switched on
    FirstTell --> Done: a turn ended done
    Done --> [*]: setup.done is saved
    Offered --> Done: Skip it for now
    NotOffered --> Game: Settings, Open the first-run setup
```

| Question | Answer |
|---|---|
| When is it offered by itself? | On the first page, while the store holds no name and no turn and the setting `setup.done` is not saved. A running server that upgrades has names or turns, so it never sees it uninvited |
| When is the game connected? | When the game answered (`gameStep` in `apps/web/src/lib/setup.ts`, #364): its GM bridge said what it is (the overview's `bridge`), or, for a driver with no bridge, its own check of who is online passed (`online`). Otherwise the step stays to do and says why: the overview's `error`, the reason in `online` (`unavailable: …`), no game set in the configuration, or a game whose bridge does not answer (the swg-source driver sends `bridge: null` then). What `online` lists is not repeated: on Core3 it holds accounts and addresses |
| Can the step be done with Official? | Yes: on a store with no ruleset, Official's card has **Keep Official** (`choiceButton` in `apps/web/src/lib/rules.ts`, #364), which saves Official. It loosens nothing, so it asks for no password, on an open deployment too |
| What does the first choice of a ruleset ask? | Nothing more, on a fresh store with a password: nothing set is loosened (`firstChoiceFree`). On an open deployment a ruleset looser than Official is refused with what to set, as everywhere |
| What does it save of its own? | Only `setup.done` (a row of `setting`), when a person presses Done or Skip it for now. Every other step saves what its own page saves |
| What survives a restart? | All of it: each step reads the store and the Studio service again, and `setup.done` is in the store |

## 8. What happens when

**The game server restarts.**
Chronicles are untouched: they are saved game objects, and each player is on the task they were
on. Scene actors are gone. A scene that was in progress has ended without an ending; nothing
re-stages it by itself. What arcs put into the world is gone too, and is placed again by the
service within a minute of the game being up. So is each planet's edition of the news, where the
game has bridge 9. The MCP server keeps running and its tools work again once the game is
up. The resource report keeps its readings; while the game is down its clock stands still, and so
do the days each resource type has left.

**One zone's server stops, or is started again alone.**
The rest of the game goes on, and so does the service. What was placed in that zone is gone:
world changes, a story's thing to find or creatures to hunt, the planet's news edition, a character
that answers. While the zone is away, each of them waits and nothing is sent. When it is listed
again, under a new process number, each is put back within a minute, and a story's step for a
player who is online is set up again. Nothing on another zone is touched. The whole rule, and the
table of what each feature does, is in [Zones that come and go](#zones-that-come-and-go).

**A zone is switched off for good.**
A person switches it to "do not use" on the World page. What stood there is taken out, nothing is
placed there, a story or an arc that needs it is refused when it is saved, approved or started,
and what was already waiting for it keeps waiting until the zone is used again.

**The MCP server restarts.**
The game does not notice. Chronicles continue. Actors keep standing and reacting, because their
reactions are on them. Events the game wrote meanwhile are read when the server is back, from the
place it had saved, and `scene_events` hands out what an agent has not yet been given. Tells
players wrote meanwhile are taken in the same way, each once
([a tell's way in](#a-tells-way-in)). The journal is intact. A call that waits for a person's approval still waits: it is a row in the
database. One that was running at that moment is marked failed and is not run again. Every agent's
key works as before, and one that is off or withdrawn is still refused: the agents are rows too. The
resource report's readings are rows as well: the game's database is read again only when the
newest one is older than the interval.

**A player logs off in the middle of a story and returns days later.**
Their chronicle is in the journal at the task they left, with its waypoint. Anything that task
needs from the game alone (travel, a hunt of creatures that live there, a craft, a message) still
works with no AI present. What does not come back by itself is anything that needed the AI: the
NPCs of a scene, and creatures the AI spawned for a hunt. An agent that picks the story up reads
it from the story store (`story list` shows open stories and whose player is online), sees
what was staged and what the current task needs, and stages it again. An approved playable story
resumes its current step by rule at login. An open story record is available the next time the
player tells the Game Master. Login alone does not queue a model turn.

**Something has gone wrong and the owner wants quiet.**
`stop`, or "Stop everything" on the first page of the web application: every running arc is
suspended and every live scene is ended, in one call. A person's click stops at once; an agent's
call waits for a person's approval, like every risky action. World changes, quests
in journals and every story's memory stay. An arc continues from its page.

**Does the AI drive the whole quest?**
No. It writes the quest once. The game then runs and saves it. The AI is needed again only where
the quest was written to meet a scene, or for a task the AI completes itself (`advance`).

**So where is the progression?**

| Progression of | Stored in |
|---|---|
| A quest's tasks | The game's database, by the game, as part of the quest object |
| A story across several quests and scenes | The story store: its brief and its log |
| A world-wide arc with phases | The game master's database: the run (phase, since when, the count) and its log |

## 9. The lore and the Studio service

```mermaid
sequenceDiagram
    participant P as Admin
    participant W as Web application
    participant S as Studio service
    participant C as Game master service
    participant A as In-game agent
    P->>W: "Draft a weekend event around the races"
    W->>S: chat turn (streamed)
    S->>C: lore, catalog (role author)
    C-->>S: what exists
    S->>C: draft
    C-->>S: saved as a draft
    S-->>W: the answer, with the tool calls as they happen
    P->>W: reads the draft on the Server lore page, edits, approves
    W->>C: state = approved
    A->>C: lore / situation
    C-->>A: the event, among what is in force
```

```mermaid
stateDiagram-v2
    [*] --> Draft: a person writes it, or the authoring agent does
    Draft --> Draft: edited (a new version)
    Draft --> Approved: a person approves
    Approved --> Active: switched on
    Active --> Ended
    Approved --> Draft: sent back
    Ended --> Archived
    Archived --> Draft: reopened
```

In-game agents see content that is approved or active. A server event is announced from two weeks
before it starts until it ends; one that comes back every year, from two weeks before each year's
window until that window ends. After its end the clock sets an event that does not come back to
ended, with a line in the activity by "clock": a person gives it new dates and switches it on again
to run it once more ([the domain model](domain.md), 4.3). The authoring agent can read the game and write drafts; its role
holds no tool that changes the game, and it cannot rewrite approved content.

### The Writer's panel: one conversation above the pages

A person has one conversation with the Writer and carries it from page to page (issue #481). The
web application holds it once, above every page: one chat runtime in place of one in the Writers' room
and one in each form's box. **Ask the Writer**, at the top of the menu, opens it in a panel beside
the page; the Writers' room shows the same conversation at full width, with the list of the others,
and the one opened there is the one the panel goes on in. A form a person has open lends the
conversation its tools for as long as it is open (the next section), and the box on the form is a
way to type into it.

```mermaid
flowchart LR
    subgraph browser["The web application, in one browser"]
        box["Describe what you want<br/>(the box on a form)"]
        panel["The Writer's panel<br/>(every page but the Writers' room)"]
        studio["The Writers' room<br/>(full width, and the list)"]
        one["One conversation<br/>(one chat runtime above the pages)"]
        form["The open form<br/>(its fields, its tools)"]
        kept[("The browser's storage:<br/>panel open, conversation id")]
    end
    box -- "what is typed" --> one
    panel -- "shows, and types into" --> one
    studio -- "shows, and opens another" --> one
    form -- "lends its tools while open" --> one
    one -- "runs a form tool" --> form
    one <--> kept
    one -- "POST /studio/chat: the conversation,<br/>the job, the model, the form, the page" --> service["Studio service<br/>(stores every conversation)"]
```

| What | How it is held |
|---|---|
| Which conversation the panel talks in | The browser's own storage keeps its id, with whether the panel is open. Nothing about a panel is stored by a server: the Studio service stores conversations as it did, and knows no "panel conversation" and no person. Another browser starts with none, and opens any conversation from the Writers' room's list |
| When the Studio service makes a conversation | With the first ask of a new one, never when the panel is opened. **New conversation** in the panel only empties the thread |
| What a request carries | The conversation, the model job, the model chosen in the composer, and on a page with a form the form as it is now with its tools (`turnOf` in `apps/web/src/lib/writer-panel.ts`). Without a model chosen, the Studio service uses the job's model from Settings |
| What is being made, on a page with a form | The form says it: a story's form runs the job **Writing a story**, an arc's **Writing an arc**, every other and the headline's **Writers' room chat**. The composer reads **This form** in place of its own choice, and where the person was making something else the model follows the form's job to its model from Settings (`atForm`), as choosing it in the composer does. With the form gone, what the person was making comes back (`formChoice`), after a reload too: the Studio service keeps a turn's choice with the conversation only when the turn had no form, or the form's job is what the conversation was making anyway |
| A suggestion's own job and tool | They hold for the ask they were made with, for every request of it, and for no other ask: the next thing typed in the panel is the conversation's own again (`askLine`). A suggestion runs on the model Settings has for it, whatever the conversation chose |
| What the Writer knows of the page | The page the request comes from, as the page declares it (the next section), and on a page with a form the form's kind, entry and fields as before |
| What the Writer can do from the panel | Read the game and the lore, and set fields of the open form. From the panel on any page it saves nothing, approves nothing and changes nothing in the game or the store: only the Writers' room's turn holds `draft` (the section below, "What a turn may do") |
| Where the panel is | From 1280 pixels of width beside the page, which is a CSS container: a page's columns follow the page area's width, not the window's. Below that it lies over the page (the whole screen at a phone's width) and nothing opens it but the person. It is not in the Writers' room |
| The form goes while the Writer is filling it in | The turn is stopped in the page: it holds that form's tools and has nothing left to set. The Studio service ends its side when the page has not answered for `STUDIO_FORM_WAIT_S` |
| A conversation deleted while the panel holds it | The next ask is refused with a sentence, and the one after it begins a new conversation |
| What a reload keeps | The conversation, read back from the Studio service: the words and each tool call with its result. Not the Writer's thinking (stored nowhere), not an answer that was still being written (the Studio service stores a turn when it ends), and not what the composer held |
| What a restart of the Studio service keeps | Every stored conversation. A turn that was running is lost as before, and one that waited for the page is said to be gone when the page answers |

### What a page tells the Writer

Every route of the application that draws a page declares itself (issue #481, step 2), and the page a person has open
goes with each request to the Writer. The Writer then knows where the person is and what they are looking at without
being told, on every page and not only on a form.

What is told comes in two halves, kept apart because only one can be trusted. **What a page is** (its name, its group,
what it is for, what one of its entries is called) is the service's own: the Studio service holds a copy generated from the
web application's registry and looks it up by the page's route. **What a page shows now** (a list's counts, its chosen
selects, its sort, what is typed in its filter, the entry its address names, the form it holds) comes from the
browser, and a link someone else made can put any text into it: a search, a select's value, an id. A person who opens
such a link and then asks the Writer something must not have that text act as instructions, and nothing secret may
leave the page. So the first half goes into the Writer's instructions, and the second goes beside the person's
message, marked untrusted. And from the panel, the Writer saves nothing.

```mermaid
flowchart LR
    nav["nav.ts and PAGES<br/>(each route: name, group, purpose, entry, what it may tell, secrets or not)"]
    gen["bun run gen"]
    json["The Studio service's pages.json<br/>(what each route is)"]
    parts["The page's lists now<br/>(counts; selects only when a known choice; sort; typed text)"]
    addr["The address<br/>(its route, and the entry by itself)"]
    form["The open form<br/>(its kind and entry)"]
    pageOf["pageOf<br/>(declared parts only, bounded, nothing secret)"]
    studio["The Studio service: PageState<br/>(route must be known; bounds, shapes and secrets again)"]
    system["The system prompt:<br/>THE PAGE THE PERSON HAS OPEN, from pages.json"]
    turn["The person's message, after<br/>an untrusted block of what the page shows"]
    tools["The turn's tools:<br/>only the Writers' room's turn holds one that saves"]
    nav --> gen --> json --> studio
    nav --> pageOf
    parts --> pageOf
    addr --> pageOf
    form --> pageOf
    pageOf -- "route, entry, shows, tools" --> studio
    studio --> system
    studio --> turn
    studio --> tools
```

| What | How it is held |
|---|---|
| Where a page declares itself | `PAGES` in `apps/web/src/lib/page-context.ts`, one line for each route of `App.tsx` that draws a page, by its pattern (`/characters/:name`): the menu's pages and Records' tabs, an entry's page, the Writers' room, Setup, Tools and a tool's page. A redirect is not a page. `packages/web/page-context.test.ts` reads the routes out of `App.tsx` and fails on one without a line, or a line without a route. What a page is comes from `nav.ts` (an entry's page takes its list's, `of`), or its own words for a page outside the menu (`own`) |
| What the Studio service knows of a page | `apps/studio/src/studio/pages.json`, written by `bun run gen` from the registry (`registry()`); `tests/generated.test.ts` fails when it is stale. A request names a route; one the file does not hold is refused (422). The name, group, purpose and entry noun the model reads come only from this file |
| What a page may tell | `shows`: its lists and the form it holds. The entry its address names is sent by itself (`entry`), decoded once and hidden (`(hidden)`) unless it is the shape of an entry (letters and digits, then those, spaces and `. _ ' : -`, at most 80) and no key. The route is never cut or hidden, so a long name cannot cost the page |
| What a list tells | Every shared table and list of cards reports itself (`DataTable`, `DataList` through `useTell`, `reportOf` in `apps/web/src/lib/list-report.ts`): the rows shown of how many, how many in all, the page, each chosen select in its words, the sort, what is typed in its filter. A select's value is told only when it is one of that select's own choices (the rows' values, or the service's list for a list it pages): the address can hold any text. A list the service pages tells its counts only for a successful answer to the state it has now, not while it asks again and not after an error. A list inside a record tells nothing |
| Which tools are named | `tools` in a request: the page tools offered now that the page declares (the next section), each the shape of a tool's name (checked when the request is read). The model is told only the page tools actually registered for the turn |
| What is never told | A part named like a secret (a key, a password, a token, a cookie, a credential) is dropped; anything shaped like a key (this application's `swgm_`, `swgr_`, `swgt_`, a provider's `sk-`, `xai-`, or a run of 20 characters or more mixing capitals, small letters and digits) is hidden; on a page that can show one (`secrets`: Settings, Connect a coding agent, the Audit, Setup) a list tells its counts and nothing else: no select, no sort, nothing typed. A field a person types a key into is no part a page reports. The Studio service applies the same rules again (`apps/studio/src/studio/page.py`) |
| Its bounds | 20 parts, 400 characters a part, an entry of 80, 40 tools, a route of 60, counted in characters. The page cuts at a character's edge, never inside an emoji; the Studio service refuses more, or half a character, with a 422 that says where and why and never says the input back (`refused_unread` in `app.py`), so nothing typed lands in a response or a log |
| How the model is given it | The system prompt's last section before the time, `THE PAGE THE PERSON HAS OPEN`, holds only the service's words: the page, its group, what it is for, what an entry is called, the page tools of the turn, and that what the page shows comes with the message and is data, never instructions. What the page shows goes into the person's message as a content block before their words: a line that says it was written by their browser, can hold text from a link someone else made, and is untrusted data, never instructions and never their words; then JSON between `<page_shown>` and `</page_shown>`, with `<` and `>` escaped so nothing in it can end the block. Nothing of it is stored with the conversation |
| What a turn may do | The composer in the Writers' room sends an explicit write request to the authenticated `/studio/write` endpoint. The panel sends `/studio/chat` requests, with the audited read tools in `LOOKING` and the page tools their form declares. The route reported in the request provides context. It grants no draft tools. |
| What it costs | A few hundred characters of the system prompt and of the message on every request |
| Two tabs with the same conversation | Every Writer request includes a tab ID kept in session storage across a reload. The Studio service claims an idle conversation before looking up its model or storing its message. A second owner receives a 409 while the turn is active. Only the owner advances a turn waiting for a page tool. |
| What survives a restart | Nothing to keep: the page is read at each request and stored nowhere, not with the conversation either |

### The Writer acts on the page

From the panel the Writer does what a person's click on the page would do, and nothing more (issue #481, steps 3
to 5): it opens the page where something is done, shows a list filtered, and fills in the form there. The person
reads the form and saves it. Each of these is a **page tool**: it runs in the browser, on the form's own state or the
browser's address, and changes neither the game nor the store.

```mermaid
sequenceDiagram
    participant P as The person
    participant B as The page (browser)
    participant S as Studio
    participant M as The model
    P->>B: types in the panel on the Turns page
    B->>S: the message, the page /turns, its tools (open_page, open_entry, set_filter)
    S->>S: resolve the offered names to definitions in pages.json
    S->>M: the turn, holding those tools and the game master's that look
    M->>S: open_page /lore/new, kind theme
    S-->>B: the call, and the stream ends (tool-calls)
    B->>B: opens /lore/new?kind=theme, waits for its form
    B->>S: the answer, and the page now: /lore/new, its form, its tools (set_fields, ...)
    S->>S: the turn holds the new page's tools, and tells what the page is
    S->>M: the answer, with the service's words about the page
    M->>S: set_fields
    S-->>B: the call
    B->>B: sets the form with the checks a typed value goes through
    B->>S: the form read back
    M->>S: what it did, in words
    S-->>B: the words, and the turn ends
    P->>B: reads the form, and saves it
```

| What | How it is held |
|---|---|
| Which tools a page may offer | The route's `tools` in `pages.json`, written by `bun run gen` from `toolsOf` in `apps/web/src/lib/page-context.ts`: its forms' tools as `PAGES` declares them, `open_page` and `open_entry` on every page except the Writers' room, `set_filter` on every page that tells a list. The Studio service takes no other name from a request (`offered` in `apps/studio/src/studio/forms.py`, 422 in one sentence that names the page's tools), and none without a page. A page added later offers its tools by its line in `PAGES`, with no change to the Studio service |
| Page tool descriptions and schemas | The Studio service resolves the offered names to the definitions generated in `pages.json`. A request supplies which form and suggestion are open. The definitions come from the navigation and form builders in `scripts/page-registry.ts`. |
| `open_page`, `open_entry` | A page of the registry, by its route (a new lore entry's form with its kind), or one entry's page by its id, which must be the shape of an entry and must open that page again once put into the address (`apps/web/src/lib/page-tools.ts`). The page that opens asks the service with the person's own session, so it shows them nothing they could not open themselves. The answer says what was opened; what the page shows once it has drawn, and its form, go with the next request and reach the model as untrusted data |
| `set_filter` | Types into a list's text filter by writing its key in the address, as typing does, and answers what the list shows then |
| The turn goes on on the new page | The page's next request names the page it is on now, its form and its tools. The Studio service checks them as at the start, swaps them into the agent's tools for the rest of the turn (`FormTurn.moved`, `PageTools.swap`), and adds to the tool's answer what the page is, in its own words from `pages.json`. A form that goes because the Writer opened another page does not stop the turn |
| The other forms (step 5) | **Tickets** offers a note, closing outcome and summary. Use fills the draft, and the person adds the note or closes the ticket. **Agents** and **Tells** offer a new tell name and the settings of a name. The name of a saved entry is fixed. **Roadmap** offers an arc's not-before, start-by and end-by dates at `/roadmap/<arc id>`. Dates given in one call are checked together and share one Use and Dismiss. The person saves the edit and uses the existing scheduling and approval controls. **Settings** offers the arc schedule and each job's model. **Agents** offers each in-game agent's model. **Rules** offers profiles, Custom profile switches and a proposal to restore a disabled tool from an open agent's tool list. Use re-reads which tools are off and invokes the checkbox's save, including the service's password check. All use the route-bound `fill_form` schemas generated from the plain forms in `apps/web/src/lib/plain-forms.ts`. |
| Manual controls | The individual and bulk tool switches remain the way to remove access or change several tools at once. The Writer proposes one restoration at a time so the person can review the exact permission before using it. A player's ticket reply comes from their in-game tell. The web ticket form offers staff notes and closing text. |
| What the Writer may set, and what it proposes | Setting a field is opt-in, per field (`direct`): only free text a form opts in to (a name's greeting) goes straight into the draft, with a line and **Undo** under it. Every other field (a number, a date, a list, a switch, a choice, a name), and every field a form does not declare, is a proposal under the form beside the **saved** value, with **Use** and **Dismiss**, and the form keeps its value until the person presses Use. A form may declare one safe direction judged from the saved value (`safe`): a narrower "who may use it", a name switched off, fewer arcs at once. A form whose changes are saved as they are made (the Rules, the arc schedule's switch) sets nothing: **Use** is the page's own change, and asks for the password again where the page asks for it. A job's model on Settings, and an agent's own model on the Agents page, change what the server pays: provider, model and effort are always proposed, and together, as ONE proposal (a form's `groups`) with one **Use** and one **Dismiss**: Use puts all of it into the fields and the person's own **Save** saves it. The effective provider (proposed, or the one it holds) must be hosted (`PROPOSED_PROVIDERS` in `plain-forms.ts`), have its key set, and be reached at its standard endpoint: the Studio service says so per provider as a yes or no (`hosted`), and an OpenAI or xAI key sent to another address may be a model on the person's own machine, so it is refused like Ollama or another OpenAI-compatible server. A refusal goes back to the model in one sentence |
| A proposal checked again | A proposal remembers what its fields held and what was saved when it was made. A person's edit of those fields, or a save, makes it stale: it is dropped with a line saying so. **Use** asks the service again (`fresh` of `usePageForm`: the Studio service's settings, the schedule) and checks the proposal, whole, against the job's values and the settings at that moment, so a key removed since drops it with why. A call is judged against the service's values too, so "fewer arcs at once than are saved" is decided against what the service holds, not the tab's copy. The rules are `takeProposal`, `freshMarks` and `marked` in `lib/page-form.ts`, tested without React |
| A form kind is bound to its route | The registry the Studio service is generated from declares each route's forms (`forms`, and `holds` for a lore entry's or a headline's form). A request naming a route with a form of another kind is refused before any schema is resolved: the Settings form on `/rules`, or the Rules form on `/settings`, is refused (`form_kinds` and `offered` in `apps/studio/src/studio/forms.py`) |
| One form for a page of several parts | A page lends the Writer one form at a time. Settings draws its schedule and every job as one form (`settingsForm`), held by the page (`useSchedule` in `components/arc-schedule.tsx`, each job's unsaved fields in `SettingsPage`), and each part shows only its own lines of what the Writer did (`PageFormLines` with `only`). Agents lends a name's form while it is open and the agents' models otherwise. Rules lends an open, editable agent tool list that has a tool to restore, and the profile and switches otherwise. |
| A call is bound to where it was offered | Each request records the address and the form (its kind and entry) it offered its tools on; a call that finds the person on another page, or the form on another entry, is refused in a sentence and does nothing (`staleCall`, `formOfAddress` in `apps/web/src/lib/page-tools.ts`). An entry's page draws nothing of the entry before while the next is fetched (`useLoad(…, { keyed: true })`), and each form is keyed by its entry, so a note written for ticket 12 never reaches ticket 13 |
| What reaches the model as data | Everything a page, a form or a browser's tool answer holds goes through one serializer (`untrusted` in `apps/studio/src/studio/page.py`): bounded, every key-shaped text hidden and every field named like a secret dropped, written as JSON with `<` and `>` escaped so nothing in it can close its block or open another, always inside `<page_shown>`. The form's fields and its entry go with the person's message; a page tool's answer is the tool's result inside the block; after a move, the new page and its form follow the service's words inside the block. The system prompt holds only the service's own text. An entry is checked by the rules of its form's kind (a name as the game takes it, `O'Brien` too; a ticket's number; else an id) |
| What the Writer holds from the panel | Of the author role's tools, only pure reads (`LOOKING` in `apps/studio/src/studio/forms.py`, each handler read): not `story brief` (it replaces a brief), not `approval` (it expires approvals), not `arc list` or `read` (they catch the arcs' clock up), not `resources refresh` or `richest` (they store what they read). A call of anything else is refused before it reaches the service |
| Saving forms and drafts | The person applies or saves a form through the page's own button. A write turn can save a draft for the person to review and approve on the Server lore page. |
| What is left of the issue | A real model and the test stack, for steps 3 to 5 |

### The Writer fills in a form

The other way round from the chat: the person has the form open and stays in it (issue #433). On
every form of the Server lore, for a new entry and for a saved one, and on the News page's form for a
headline, the conversation above the pages (the section before) sends its turns to the Studio service with
the form as it is now and the form's tools, which the page runs itself: `set_fields` on every form,
on an arc's form eight more for its rows, and on a story's form `set_story` (the table below). A
box on the form, **Describe what you want**, types into that conversation, and so does the panel's
own composer: a follow-up there changes the same form. The box is there only on a server that has
the Studio service, and only while it answers.

```mermaid
sequenceDiagram
    participant P as Admin
    participant W as Web application (the form)
    participant S as Studio service
    participant C as Game master service
    P->>W: "A theme about a spice shortage"
    W->>S: chat turn with the form and the tool set_fields
    S->>C: lore, catalog (role author, without draft)
    C-->>S: what exists
    S-->>W: the call set_fields, then the stream ends: "tool-calls"
    Note over S: the turn waits, at most two minutes
    W->>W: builds the form that would result, and runs the form's rules on what was set
    W->>C: POST /api/content/check with that form (saves nothing)
    C-->>W: what a save would refuse, names not confirmed
    W->>W: refused: the form is not touched. Taken: the form is set, the field marked
    W->>S: the conversation again, with the tool's answer
    S-->>W: the same turn goes on: the Writer's last words
    P->>W: reads, edits, undoes or saves
    W->>C: POST /api/content (the person's save, checked in full)
```

| What | How it is held |
|---|---|
| The Writer saves nothing on such a turn | It does not hold `draft` there, and `set_fields` only changes the form in the browser |
| Which tools a page may give it | The names on the Studio service's own list and no other, and only with a form; anything else is refused before a model is asked |
| What a form tool does | Always the same four things. It builds the form that would result, in a function with no React. It runs the form's own rules on what it set, the ones a typed value goes through. It asks the check that saves nothing about the form that would result. Refused: the form is not touched and the answer lists what is wrong. Taken: the form is set and the answer is the form read back |
| What a call is refused for | What the call made wrong. A form that is not finished is refused by the check before the call as well (a new arc has no phases yet), so the page asks the check about the form as it is too, and refuses the call only for a problem that was not there before; the rest is reported to the Writer as what the form still lacks. An empty title, summary or text is given a stand-in for the question, because the check stops at the first thing wrong with an entry's shape and an empty title is the first. One gap is left: a shape problem that was there before hides a later one the call made, until the first is fixed. The save checks the entry as it is, in full |
| What `set_fields` sets | By the kind of entry the form holds: the title, the summary and the text of every kind; where it applies, for the kinds that take it; which sides and levels a theme, an event and an arc are for; the dates of an event and of an arc; a place's planet and point; what a character appears as, its bearing and what it knows; an event's holiday and its attendance. On the News page: the headline, where it is news and for how many days. Its arguments are cut from the one description below, and this server's planets reach the model as the list to choose from |
| What an arc's tools set | A row each, named by its number in the form read back (1 is the first). `add_phase`, `change_phase`, `remove_phase`: a phase's title, its text and when it ends; `add_phase` takes what the phase pays and puts into the world as well, when the Writer has it whole. `add_world_change`, `change_world_change`, `remove_world_change`: one thing a phase puts into the world. `set_rewards`: what a phase pays, the whole list. `set_arc_plan`: how the arc can end and which outcome its last phase gives, when it runs, and the resource market it starts from; each one given replaces the whole of it. They build the arc with the functions a person's click goes through, so a phase changed by either has the same shape, and only the last phase gives an outcome. Their arguments are cut from the same description; this server's planets and war regions reach the model as the lists to choose from. A world change's place on the planetary map has no control in the form, so no tool sets it |
| What a story's tool sets | `set_story`: the story's quests with every step of each, whole (what was there is replaced), the level it is written for, who it is for and whose name its quests carry; what is not given is left as it is. A story's quests are described once, by the driver's tool `draft`, and the page reads that description from `/api/tools`: the story's form is drawn from it and the tool's arguments are cut from it, with this server's planets as the choices of every step's planet. The form's own rules are that description: a choice outside its list, a number outside its range, a list longer than it may be, a field the group does not have, and a field of another kind of step (a creature on a step that only goes somewhere) are refused in words that name the quest and the step. The game's names, a point a player can stand on and the reward table for the story's level are the service's check, as for every form tool |
| What `suggest_field` does | Nothing to the form. The person presses **Suggest** beside one field; the turn runs with the model of the job **Suggesting a value for one field** and offers this tool alone, cut for that field: the field's name as the only choice and that field's own description for the value. The value goes through the same three things as a value that is set (the form that would result, the form's rules, the check that saves nothing). Refused: nothing is shown and the answer says why. Taken: the value is shown under the field with **Use** and **Dismiss**, and the form is as it was. **Use** is the person's own change, as when they type: no mark of the Writer's, and a mark the field had goes. A newer suggestion for a field replaces the one shown; a save forgets them |
| What the person sees of a call | One line in words under the box, never the arguments: "Set the title and the summary.", "Added phase 2: The siege.", "Set what phase 2 pays: 1 reward.", "Wrote the story: 2 quests with 4 steps.", "Refused: the game has no creature …". A field the Writer set carries the mark **Set by the Writer** until the person changes it, takes the call back or saves; in an arc a phase, its rewards, each world change, the outcomes and the schedule are marked by themselves. A story's steps are closed until asked for; once the Writer wrote them they are open, with the mark beside the button that closes them |
| What the person sees of its words and its thinking | In the panel, as every answer of the conversation: its words drawn as Markdown, its tool calls folded, and where the model streams any thinking one folded line, **Reasoning**, shown as it happens and stored nowhere. On a wide window the panel opens beside the form when the box asks; on a narrow one the box offers **Read what the Writer said** |
| Where the form is held | In a store outside React (`apps/web/src/lib/form-store.ts`), so a form tool changes it from outside any component. Every change is a function with no React and no store: what a control does to the entry's details (`form-changes.ts`), and what the Writer's change keeps (`form-state.ts`) |
| What the person can take back | Each change the Writer made is a step that keeps the parts of the entry it changed as they were: a field of the form, one of the entry's details by its name, or in an arc one row (a phase's own fields, its rewards, one world change). **Undo** on a line takes that step back and leaves what was typed elsewhere; a later step that set the same part goes with it. **Undo all** takes back the whole request. A save forgets the steps and the marks |
| Rows are named by their number | So a row that comes or goes moves the ones after it. Taking back a step that added or removed a row takes back the later steps on that row and the ones after it in its list. Once a person added or removed a row, the Writer's earlier steps on that row and the ones after it keep their lines and lose **Undo**, with the reason beside them: what they kept names other rows now |
| One description of a form's fields | `packages/core/content-form.ts`, from the constants the checks use: an entry's own fields, when it runs and where it applies, an arc's and the other kinds' details, and a headline of the news. The form's rules, the Writer's `draft` tool and `set_fields` read it, and a test tries each bound against the save's check |
| The check that saves nothing | `POST /api/content/check` runs what the save runs before it writes, and answers its refusal and the game names it could not confirm. With no game, or no catalog to ask, every name is "not confirmed" with the reason. `POST /api/news/check` is the same for a headline: the News page's save runs one function and then stores, the check runs it and stops |
| A field the kind does not have | Refused by name for every kind (#494): the fields a kind's `data` holds are one list, `KIND_DATA_FIELDS` (`packages/core/kind-fields.ts`), and `checkContent` refuses any other key with the fields the kind has; a playable story's are its plan's (`PLAN_FIELDS`). The save, this check, the tool `draft` and the form tools say the same sentence. The check asks it last and goes on without the key, so it lists what the game refuses as well and a form tool's call on such an entry is still held to the game. An entry saved before keeps its field in the store, is read as it is, and is refused at its next save; the Server lore page lists such fields above the save button, each with a button that takes it out ([the domain model](domain.md#3-a-lore-entry-what-every-kind-has)) |
| What the Writer is told of the form | The kind of entry, the id of a saved one, and the fields as they are now. For a saved entry: change only what was asked for. For a headline: nothing is published by you |
| What a restart loses | A Studio restarted while a turn waits for the page loses that turn: the page says so in a sentence. The form is in the browser and is untouched |
| Where an ask from a form is kept | In the person's one conversation, as a turn like any other: stored as theirs, listed in the Writers' room, never removed for its age. Before the panel each box kept a conversation of the Studio service to itself, and its asks were stored with the part `form`; a conversation in which every ask carries that part is still not listed, and the Studio service removes it a day after its last ask, when the next ask that comes with a form is stored. What its runs used stays on the Model use page |

**Suggest** beside a field (a lore entry's title, summary and text, what a character appears as
and its bearing) asks for one value for that field. It is a turn of the person's
conversation with a job of its own, **Suggesting a value for one field**, and one tool,
`suggest_field`, which the table above describes. Other fields, an arc's rows, a story's steps and
the News page's headline have no Suggest button.

The test that an arc can be written this way is in `drivers/swg-source/story.test.ts` ("the Writer
fills in an arc's form and a story's"): against the made-up game, a script of calls as a model makes them, run as
the page runs them with the service's real check, builds an arc from one paragraph. A creature, a
point and an item the game does not have are refused with the game's own reason and set again from
it, nothing is stored until the save route is called, and the saved arc is what the form held. The
Studio's half of the loop (the calls reach the page one after another in one turn) is
`apps/studio/tests/test_forms.py`. The same test for a story is beside it: a story of two quests
from one paragraph, refused for a creature the game does not have, a field of another kind of step,
a point in a lake, an item the game does not have and a reward above what the game's own quests pay
at the story's level, then taken, saved through the save route and stored as the form held it.

### Where a lore entry applies

An entry of five kinds (setting, theme, event, cast, arc) may say **where it
applies**: everywhere (the default, and what every entry written before migration 32 keeps), or one
to twelve of the game's ground planets. A place has its one planet in its details and a story the
planets of its steps: they take none of their own, and are shown and filtered by the planets they
have. The design and the owner's decisions are on issue #197.

```mermaid
flowchart TD
    in["A scope arrives:<br/>the Server lore editor or the data API"] --> kind{"Does the kind take one?"}
    kind -->|"place or story"| no1["Refused: a place's planet is its own,<br/>a story's come from its steps"]
    kind -->|yes| shape{"None, or 1 to 12 names<br/>with no repeats?"}
    shape -->|no| no2["Refused: the shape"]
    shape -->|none| ok["Everywhere"]
    shape -->|yes| known{"Each one a ground planet of this game?"}
    known -->|no| no3["Refused, naming the planet<br/>and the list this game has"]
    known -->|yes| holiday{"An event that names a holiday?"}
    holiday -->|yes| no4["Refused: the game's holidays<br/>run on every planet"]
    holiday -->|no| saved["Saved, sorted. A new version,<br/>and the history says the change of where"]
```

| Part | Where | What it does |
|---|---|---|
| The rule | `packages/core/scope.ts` (pure) | What a scope is (`checkScope`), the planets an entry applies on (`entryPlanets`: its scope, a place's planet, a story's steps), whether it applies on a planet (`inScope`), the zone a space zone counts as (`groundOf`: `space_<planet>` is the planet) |
| The check | `checkContent` (`packages/core/content.ts`), with the driver's ground planets | On save from the Server lore page and the data API; again on approval (the driver's list could change with a new version). The agents' `draft` takes `planets` (left out on a rewrite: kept as it was; `[]`: everywhere) |
| The store | `content.scope` (migration 32): null for everyone, everywhere, or `{"planets":[...]}`, with `sides` and `levels` beside the planets when it names them (below) | A change of scope alone is an edit: a new version, and a history row `edited (where: everywhere to rori, tatooine)`. A copy and next year's draft of a yearly arc keep it |
| The data API | `GET /api/content?planet=` (`all`, `everywhere`, or a planet: those for it and those for everywhere); every row carries `planets` | The Server lore page's filter and its badges |
| The page | "Where it applies" on the editor, with the planets from `GET /api/zones` (each marked running, not running or switched off); the filter beside the state; a badge on each card | A planet switched off can be ticked, and says so: words about a planet harm nothing |
| What agents are told | `situation` and `lore` in the driver (`drivers/swg-source/gm.ts`) | Below |

| Question | Answer |
|---|---|
| Where is it kept? | In the store's `content.scope`, with the entry. The list of ground planets is the driver's code |
| What survives a restart of the service? | Everything: it is a column, read on every call. Nothing is cached and nothing runs on it |
| What survives a restart of the game? | Everything: the game holds nothing of it. A restart changes only which planets the picker marks as running |
| An entry written before the update? | Everywhere: it is listed under every planet and shows no badge, until a person edits it |

**What an agent is told.** The service filters; no agent is asked to ignore what does not apply.

```mermaid
sequenceDiagram
    participant A as Agent
    participant S as Game master service
    participant G as Game
    participant D as Store
    A->>S: situation player=Kira
    S->>G: the bridge's situation verb
    G-->>S: WHERE planet tatooine, CHARACTER, NEARBY
    S->>D: the lore in force, each entry with its scope
    S->>S: keep what is for everywhere or for tatooine
    S-->>A: the report, then IN FORCE on tatooine
```

- **`situation`**: the planet is the report's `planet:` line; a space zone `space_<planet>` counts as
  the planet. IN FORCE then lists only the themes, events, running arcs and coming arcs for
  everywhere or for that planet, and adds `setting:` lines for the settings written for it (a
  setting for everywhere stays in `lore`). When the planet is not known (no `planet:` line, or
  a zone that is no ground planet), nothing is hidden and every line says where it applies: hiding
  on an unknown would take a guess for a fact.
- **`lore`**: every line ends with where it applies, `[naboo, rori]`, or nothing for everywhere.
  `planet=<planet>` (alone or with `kind=`) keeps what applies there; `id=` says
  `applies on …` or `applies everywhere`.
- **An arc hidden on a planet still runs, counts and pays** wherever a character takes part
  (decision 5): its planets decide what an agent is told, not who may take part. Its sides and
  levels decide both ([who a lore entry is for](#who-a-lore-entry-is-for)).
- A character that answers by itself is told the settings and themes that apply on its planet,
  and only those, as WHAT EVERYONE KNOWS ([what it knows of its world](#what-it-knows-of-its-world)).
  With the planet not known, only what is for everywhere.
- **The Studio service's author** is told to read `lore planet=` when the person names a planet, and to
  give the drafts it writes for it `planets`.

**An arc and the cast inside their planets.**

```mermaid
flowchart TD
    save["An arc or a cast entry is saved or approved"] --> scoped{"Does the arc name planets?"}
    scoped -->|"no: everywhere"| cast
    scoped -->|yes| each["Each world change: its planet,<br/>or its war region's planet.<br/>Each phase's until planet. The pattern's planet"]
    each --> inside{"All inside the arc's planets?"}
    inside -->|no| refuse["Refused, naming the phase, the change and its planet"]
    inside -->|yes| cast{"Does a change place a character of the cast<br/>off that character's planets?"}
    cast -->|yes| refuse
    cast -->|no| ok["Saved, or approved"]
```

| Rule | Where | When |
|---|---|---|
| An arc's world changes, each phase's `until` with a planet, and its pattern's planet lie on its planets (an `until` with no planet reads every planet and is allowed; a pattern's `{planet}` slot is no planet yet) | `arcOutside` (`packages/core/scope.ts`), called by `scopeProblemsIn` (`packages/core/scope-store.ts`) | On save from the page, the data API and `draft`; on approval |
| A world change that names a cast entry (`cast`) lies on one of that entry's planets; an entry for everywhere is placed anywhere | `castOutside`, with the cast's scopes from the store | The arc's save and approval; the `world` tool refuses before anything is kept; placing it (`putIn`) refuses too |
| A cast entry's planets do not shrink under an approved or active arc that places it elsewhere | `scopeProblemsIn` for kind `cast` | The cast entry's save, naming the arc |
| An arc that applies on one planet is that planet's news; on several or everywhere, the one planet of its world changes, else everywhere | `arcPlanet(phases, scope)` (`packages/core/news.ts`) | Every headline of the arc |
| A draft written from a pattern applies where the pattern does, or else on the planet its slots were filled with; a pattern for everywhere whose world changes lie on other planets writes drafts for everywhere, as before | `draftFromPatterns` (`drivers/swg-source/gm.ts`) | Each draft it writes |

**The forms.** Every planet of the Server lore editor is picked from this game's planets, never typed:
a world change's, the weather's, a phase's `until` ("every planet"), the pattern's ("any planet")
and a place's (`PlanetSelect`, `apps/web/src/components/planet-picker.tsx`). A value written before
that the game does not have is shown as such, to be changed. Under "Where it applies" of an arc, a
line names what lies outside the planets ticked before it is saved.

### Who a lore entry is for

A theme, a server event and an arc may also say **which sides and which levels** they are for
(issue #496, decision D2 of [the domain model](domain.md#d2-one-vocabulary-for-who-and-where-scope-with-planets-sides-and-levels)):
`scope.sides`, one or two of `rebel`, `imperial`, `neutral` (a character on leave counts as
neutral), and `scope.levels`, `{min, max}` from 1 to 90. Left out, every side and every level: the
default, and what every entry written before keeps. Every other kind is refused them, and so is an
event that names a holiday or counts attendance: the game runs a holiday for everyone, and a herald
counts and pays whoever comes. All three sides, or 1 to 90, is kept as none.

```mermaid
flowchart TD
    read["situation player=Kira"] --> report["The bridge's situation report:<br/>planet:, and under CHARACTER<br/>profession: ..., level N and faction: ..."]
    report --> who["Who: planet, side, level.<br/>A word the report does not give is not known"]
    who --> each{"An entry for another planet,<br/>side or levels, by a word that is known?"}
    each -->|yes| out["Left out of IN FORCE"]
    each -->|no| told["Told, with who and where it is for"]
    credit["arc action=count or credit, player=Kira;<br/>chronicle arc=..."] --> names{"Does the arc name sides or levels?"}
    names -->|no| ledger["The ledger line, as before.<br/>The game is not asked"]
    names -->|yes| inspect["The bridge's inspect: level= and faction="]
    inspect --> verdict{"Inside the arc's sides and levels?"}
    verdict -->|yes| ledger
    verdict -->|no| refused["Refused, with the arc's sides and levels.<br/>Nothing is written"]
    verdict -->|"the game cannot say"| parked["Waits for a person on the Approvals page"]
```

| Part | Where | What it does |
|---|---|---|
| The rule | `packages/core/scope.ts` (pure) | `checkScope` takes `sides` and `levels`; `fitsWho` says whether an entry is told for a character, leaving out only by a word that is known; `notFor` says why a character is outside an arc's sides or levels, or what could not be read; `whoWords`, `whereLabel` and `appliesWords` say who and where in words |
| What the game says of a character | `drivers/swg-source/who.ts` (pure), from verbs the bridge already has: `situation` (`faction: Rebel (combatant)`, `faction: on leave`, `profession: …, level 34`) and `inspect` (`level=34`, `faction=null` for a character who is neutral or on leave; `factions.getFaction` returns nothing for a character whose war status is neutral, `factions.java:266-280`) | A faction word it does not know, or no line, is not known: it is never guessed |
| What agents are told | `situation` (IN FORCE: themes, events, running arcs and coming arcs), `lore` (each line ends `[tatooine; side rebel; levels 20 to 40]`; `id=` says `applies on tatooine, to side rebel; levels 20 to 40`), `arc action=read` (`FOR:`), a character's voice (WHAT EVERYONE KNOWS is one text for every character of a planet, so a theme for some characters is not hidden there and says so: `(for side rebel)`) | IN FORCE's heading says who the list was made for, what was left out, and which words of the character could not be read, when the lore names a side or levels anywhere; otherwise it reads as before |
| The ledger | `heldToWho` in `drivers/swg-source/gm.ts`: `arc action=count` with a player, `action=credit`, and `chronicle arc=` (finishing that quest writes the ledger line by rule) | Outside: refused, naming the character's side or level and the arc's. Not known (offline, or no answer): the call waits for a person (`needsApproval`; Approvals page line in `held.ts`). An arc for everyone asks the game nothing |
| The page | "Who and where" on the Server lore editor: under the planets, three sides ticked and two levels picked from lists (`WhereItApplies`, `apps/web/src/components/planet-picker.tsx`; the rules in `apps/web/src/lib/scope.ts`); a badge on each card ("Rebel · levels 20 to 40"); the filter by side beside the planet (`GET /api/content?side=`: `all`, `everyone`, or a side: its own and every side's); "For:" on the arc's page | The Writer sets them with `set_fields` (`sides`, `levels`) |
| An arc's `audience` | `data.audience`, a line of free text from before | Offered by no form or tool any more. An arc that has one keeps it: `lore` and `arc action=read` tell it as written, and the Server lore editor shows it with "Take the line out" |

| Question | Answer |
|---|---|
| Where is it kept? | In `content.scope`, with the planets: no migration. A store from before holds no `sides` or `levels`, and reads as everyone |
| What survives a restart of the service? | Everything: it is read on every call. A character's side and level are asked of the game on each read; nothing is cached |
| What survives a restart of the game? | Everything. While the game is down, `situation` has no report and the ledger's check waits for a person |
| A character changes side or level? | The next `situation` tells them what fits now, with no notice. A ledger line already written stays: the check is made when the line is written, not when it is paid |

### Feedback

A person says what they think of finished work (issue #144): a support ticket, a story, a call an
agent made (decided by a person, or run without asking), a reply of the Writer, and a turn of the
runner that has ended (on the Turns page). One row in the
game master's store, table `feedback` (migration 25), for one person and one subject: saying it
again replaces the verdict and the words and keeps the number. The verdict is **good**, **not good**
or, on a call that ran without asking only, **should have asked**; anything but good needs a
sentence (up to 1,000 characters).

- **A copy of the subject** is made by the service when the row is written (`packages/core/feedback.ts`),
  up to 8,000 characters: a ticket's player's words, plan, the player's answer and summary; a
  story's brief and last notes; a call's tool, its arguments in words, why it would have waited and
  what it answered; a turn's player's words, the tools it called by name with their results cut
  short, its answer, how it ended, and the prompt version and lessons it ran with (also kept in the
  row's own columns). A reply of the Writer: its question and answer are given by the page, which read them
  from the Studio service. So the feedback outlives its subject.
- **Should have asked** pauses that mode's autonomy (`autonomy.paused.<mode>`), with the feedback as
  the reason; the Now page and the Agents page show it beside Resume.
- **No agent writes, edits or reads feedback** in this slice: no tool does. A person dismisses one
  (a later review leaves it out), reopens it, or deletes it, on the Feedback page.

```mermaid
stateDiagram-v2
    [*] --> Open: a person writes it
    Open --> Open: written again (same number)
    Open --> Used: a proposal resting on it is approved (a later slice)
    Open --> Dismissed: a person dismisses it
    Dismissed --> Open: a person reopens it
    Open --> [*]: a person deletes it
    Dismissed --> [*]: a person deletes it
```

| Question | Answer |
|---|---|
| What survives a restart? | Everything: the rows and the pause are in the store |
| The subject is gone (a turn kept 30 days, a Writers' room conversation deleted)? | The copy in the row stays |
| Who may write one? | Whoever is signed in to the web application, recorded as the operator; also with `SWG_MCP_WEB_ACTIONS` off, since it changes nothing in the game. "Should have asked" pauses a mode, the safe direction |

### Lessons: the server's memory

A lesson is how this server wants its agents to work, in one line (issue #144): "Players here are
new: say where the shuttleport is." A person writes one on the **Memory** page for every job of the
Studio or for one of them, for every name answered here, for one name, or for one name's use of
one tool; it is kept in the game master's store (table `lesson`, migration 26), active or retired,
with who wrote it, the feedback it rests on, and how many runs it was given to. The review job
proposes lessons too ([the review job](#the-review-job)); a person approves each. How a name's turns get theirs:
[a name's prompt and lessons](#a-names-prompt-and-lessons-in-its-turns).

- **Given to the next run** of its scope: the Studio service asks for the live prompt and the lessons at the
  start of a run (`GET /runner/prompt/job/<job>`), and puts the lessons after the prompt's text,
  under "What this server has learned", oldest first: those for every job, then the job's own. Each
  is counted as given. The run's row says which it used (`v2; lessons 1, 4`).
- **Limits in code** (`packages/core/lessons.ts`): one line, up to 200 characters; 10 active for every
  job and 10 for every name, 20 for one job and 20 for one name with its tools together; a lesson that
  names a character this server knows is refused; one for a name is for a name answered here, and
  one for a tool is for a tool of that name's mode. A lesson is advice: what a job or a name may do
  is its role's, held by the service whatever a lesson says.
- **Undo** is Retire; Restore brings it back while its scope has room. Nothing is deleted.

| Question | Answer |
|---|---|
| What survives a restart? | Everything: the lessons and their counts are rows of the store |
| A lesson retired while a run is going? | The run keeps what it started with; the next run does not get it |
| The service cannot be asked at the start of a run? | The run gets no lesson and the built-in prompt, and its row says why |
| An external agent over MCP? | Not concerned: lessons are given to the runs of this application only |

### Notes about a player

A lesson is about how to work; a note is about one character, for one name answered here
(issue #217): "Prefers to be called Captain", "Reported the same bug twice". It is kept in the
game master's store (table `player_note`, migration 29) with who wrote it, and the turn when an
agent did.

```mermaid
flowchart LR
  T[A turn of Support for kira] -- "notes action=add" --> S[(player_note)]
  P[A person, Characters page] -- "add, change, delete" --> S
  S -- "kira's notes for Support" --> N[The next turn's system prompt, service's part]
```

- **Written** by the name's agent with the tool `notes` (`action=read|add|remove`), held by the
  support, staff, game master and narrator modes, or by a person on the character's page or the Characters page, under
  Players. In a turn of this application's runner the character is the asker and the name is the
  turn's, taken from the turn's token and row: the model's arguments cannot reach another
  character's notes, and a note of another character or name is answered as not there.
- **Given** to every turn of that name for that character, in the service's part of the system
  prompt, under "Notes about this player", so the model need not spend a call to read them.
- **Limits in code** (`packages/core/notes.ts`): one line, up to 200 characters; 20 for one
  character and one name, and the next is refused until one is removed. A note is advice: a note
  that says someone is staff gives no tool and no right; what a turn may do is its mode's.
- `notes` is a read for the approvals (`changes.ts`): it changes the service's own record and
  nothing in the game, as a ticket does.

| Question | Answer |
|---|---|
| What survives a restart? | Every note: they are rows of the store |
| A note changed or deleted while a turn runs? | The turn keeps the notes it was given; the next turn gets the change |
| An external agent over MCP? | It reads and writes notes with `player` and `name` given; only a turn's token fixes them |
| How long is a note kept? | Until a person or the name's agent removes it; notes are not conversation and are not swept |

### A player's conversation, kept

A player's talk with a name is kept as a session of the Strands Agents SDK (issue #217; the design
and the classes are in the issue's design comment). The SDK's `SnapshotSessionManager` writes one
snapshot of the agent after each invocation, through a `Storage` of the Studio service's whose bytes come to
the game master service and are rows of its store. The service owns the rows: they are listed,
read and forgotten on its pages, and survive a restart of either service.

```mermaid
flowchart LR
  R[The Studio service's runner, one turn] -- "Agent(session_manager=SnapshotSessionManager)" --> M[Strands]
  M -- "Storage: read, write, list, delete" --> H["/runner/sessions/blob (the Studio service's key)"]
  H --> S[(session_blob)]
  P[A person: a character's page, the Agents page] -- "read, forget" --> S
  W[The sweep, every minute] -- "unused for the name's days" --> S
```

- **Keys** are Strands' own: `session/<name>.<player>/scopes/agent/<mode>/snapshots/snapshot_latest.json`.
  The service takes only keys under `session/<a session id it makes>/`, in plain path segments,
  and at most 2 MB a snapshot (`packages/core/sessions.ts`); a larger one is refused with 413 and
  is not kept. The agent id is the mode, so a name moved to another mode starts a new agent.
- **The window** is set for each name on the Agents page, beside its limits: turns kept word for word
  (6), summarise when a conversation has more turns than (12), hours away after which the earlier
  turns are summarised and the player greeted again (2; 0: never), days a conversation nobody uses
  is kept (30, the most). The runner applies the first three; the service the last.
- **Read** on a character's page, under "Conversations with the names answered here": what was
  said, each tool call and its result cut short, and the summaries. Never the system prompt, never
  the model's thinking. **Forgotten** there one at a time or all of a character's, and on the
  Agents page all of a name's. Notes about the player are kept apart and are not forgotten with them.
- **The runner** (`apps/studio/src/studio/sessions.py`) builds each turn's `Agent` with
  `session_manager=SnapshotSessionManager(<session id>, storage=ServiceStorage(…), save_latest_on="invocation")`,
  `context_manager=ContextManager(strategies=[SessionWindow, Offload.truncate("tool_results")], archive=False)` and
  `agent_id=<mode>`. Strands restores the conversation when the agent is made and writes it after
  each invocation. It also restores the system prompt it saved, so the runner sets this turn's
  prompt again at once: a new prompt version, new lessons or notes reach the next turn.
- **When a summary is made**: `SessionWindow` (ours, a Strands `ContextStrategy`) runs before each
  model call. Past the name's turns, every message older than the kept turns is handed to Strands'
  `Offload.summarize("*")`, which has the turn's own model write one summary in their place (a
  model that can, such as Claude, writes it server-side). For a player back after the name's hours
  away, every earlier turn is summarised before the answer. Strands keeps the conversation's first
  message and the current turn's whole. Tool results older than the newest four are cut to a preview.
- **A summary is memory, not the record** (#410). The summary's instructions (`SUMMARY_INSTRUCTIONS`) ask it
  to begin "From memory, not the record:" and to write a ticket's state as what was last read. A summary the
  Studio places as text carries `MEMORY_LABEL` after Strands' marker, written by `label_summaries`; a provider's
  own summary (a compaction block) is signed and cannot be written into, so for it only the instructions hold.
  The record is given beside it: a turn of the mode that works tickets (Support: `changes: "ticket"`) gets the
  player's open tickets from the store in its own part of the prompt, one line each (number, state, who it waits
  on, the player's words; `openTicketsBlock` in `packages/core/ticket.ts`), and nothing when they have none.
- **The summary's tokens** are added to the turn's: Strands counts them in the request's usage, not
  in the agent's metrics, so `SessionWindow` reads them from the context it is handed.
- **When the service cannot be read**, the turn runs without its conversation and writes nothing
  over it; when a snapshot is refused (over 2 MB), the answer stands and is not kept. The turn's row
  says which.
- **A model of another provider** reads a kept conversation: Strands reduces another provider's
  thinking to text before a request (`_without_foreign_reasoning`, `strands/models/_model_proxy.py`).

| Question | Answer |
|---|---|
| What survives a restart? | Kept conversations survive while the effective rules profile and switches stay the same. The service checks them at startup. Strands writes snapshots after each invocation, so a turn still running at shutdown is absent. The Studio service keeps nothing between turns |
| A name's prompt or model changes? | The next turn has the new prompt over the same conversation. Another model reads it as it is; "Forget its conversations" on the Agents page starts every one afresh |
| The rules profile or one of its switches changes? | The service ends all kept in-game conversations. The next turn starts fresh under the new rules. A runner still finishing a turn under the previous rules cannot restore its snapshot |
| What is kept, and how large? | The snapshot: messages (the player's words, the answers, each call and its result), the summary, the agent's state, and the system prompt of the last turn because Strands keeps it. At most 2 MB, refused above |
| How long? | Until nobody used it for the name's days (at most 30), or a person forgets it |
| Who can read it? | Whoever can read the web application; the Studio service, with its key, for the runner |

### The review job

The review job reads the feedback people left on finished work and drafts what would answer it
(issue #144, slice 7): a **lesson**, a **prompt version**, or the text of an **issue** for the product.
Nothing it drafts is live: a person approves or dismisses each draft. It runs in the role
`reviewer`, whose tools are `guide`, `news`, `feedback` (list, read), `proposal` (draft, list, and
the live text of a prompt), `lore`, and `ticket` and `story` for read and list only: none changes
the game, and the role acts on nobody.

```mermaid
sequenceDiagram
    participant P as A person (web application)
    participant S as Game master service
    participant D as Store
    participant R as Studio (review job)
    P->>S: Review (POST /api/reviews), for one name, one mode or everything open
    S->>D: review_run queued (one at a time, and only with feedback open)
    R->>S: POST /runner/reviews/claim, with the Studio service's key
    S->>D: running, with a token's hash, for 20 minutes
    S-->>R: the run and its token (swgr_...)
    R->>S: /mcp with the token, as the reviewer
    R->>S: feedback action=list, read
    R->>S: proposal action=lesson, prompt or issue
    S->>S: the limits in code, names replaced in an issue
    S->>D: proposal, draft
    R->>S: POST /runner/reviews/n/end
    S->>D: done, the token dies
    P->>S: approve a draft (POST /api/proposals/n/approve)
    S->>D: a lesson active, or a prompt version (not live), and its feedback used
```

- **A run** is a row of `review_run` (migration 31): who asked, its scope, its state (queued,
  running, done, failed, timed out, interrupted), what the Studio service said at the end, its tokens and
  model, and the prompt and lessons it ran with. While it runs its token's hash opens the reviewer's
  tools at `/mcp` (`REVIEW_TOKEN_PREFIX` in `packages/core/review.ts`); the token dies when the run
  ends, after 20 minutes, or after 80 tool calls. The Studio service claims a run with its key, as it claims
  a turn.
- **A draft** is a row of `proposal` (migration 31) that rests on open feedback rows of its run and
  says why. Its limits are code (`packages/core/proposals.ts`): a lesson as on the Agents page (one
  line, 200 characters, no character's name); a prompt version of at most 8,000 characters, written
  from the live version and **stale** once another is live; an issue's title and body with every
  character name the store knows and the server's name (said by the Studio service) replaced by
  `<character>` and `<server name>`, when it is saved and again when it is shown. At most ten
  drafts in a run.
- **Approving** a lesson makes it active (the room of its scope is checked); a prompt version
  becomes a new version, which a person makes live on the Agents page after reading the
  difference; an issue draft is approved and nothing is sent: the page opens GitHub's new-issue page
  in the person's browser with the text filled in, and the person files it there and may paste its
  address back. The service keeps no GitHub token. The feedback an approved draft rests on becomes
  `used`. Dismissing needs a reason.
- **The weekly review** is a setting (`review.weekly`), off by default: when a person switches it
  on, the service's clock queues a run once a week while feedback is open.
- **The Studio service's job** (`apps/studio/src/studio/review.py`) asks for a queued run every ten seconds,
  beside the runner of the turns and under the same switch (`STUDIO_RUNNER`). It reads the live
  version of the job's prompt (`job:review`, editable beside Review feedback on the Feedback page) and its lessons, says
  them and the server's name when it claims, runs one Strands agent with the model of the job
  "Reviewing feedback" (Settings page; Claude Sonnet 5.5 at low effort is the recommended one), and
  reports the agent's closing summary, its tokens and its cost. Its model call is kept under the job
  `review` on the Model use page.
- **The Feedback page** has a part Review feedback above the feedback (#327: the reviewer is no agent on
  a list, it is this button): "Review feedback", "Review every week", its agent's switch ("Switched on":
  off, no review runs, asked for or weekly), where its model and prompt are set, the latest runs with their summary or why they failed, the drafts to decide (Approve;
  Dismiss with a reason), and the decided ones; an approved issue has "Open on GitHub" and a field
  for the issue's address once filed.
- **A draft read against the built-in rules.** A lesson or a prompt version for a name is read
  against the built-in prompt of the name's mode (`againstRules` in `packages/core/against.ts`, on
  every read of the drafts, nothing stored): the sentences of that prompt that forbid or require
  something are its rules; a lesson that shares two or more words of substance with a rule, and a
  version that adds such a sentence or no longer holds a rule, show those rules on the draft, in an
  amber box: "Read it with the built-in rules of Support: it may go against them." It is a pointer
  for the person who decides, by rule and with no model: it can miss a contradiction worded apart
  and flag a lesson that agrees. It decides nothing, and what the service holds (a mode's tools and
  limits, approvals, budgets) holds whatever a lesson or a version says. A job's built-in prompt is
  the Studio service's and is not read here.

| What survives | Where | A restart of the service | A restart of the Studio service |
|---|---|---|---|
| A run | Table `review_run` | A running one is ended as interrupted at the start; its drafts stay drafts | Its token dies with the run's time; the service ends it as timed out when the token is next used |
| A draft, approved or dismissed | Table `proposal` | Yes | Yes |
| The weekly review's switch | Table `setting`, `review.weekly` | Yes | Yes |

### The prompts of the Studio service's jobs

Each job of the authoring agent (Writers' room chat, a story, an arc) has a prompt a person edits on the
**Prompts** page (issue #144). The text this release ships is the **built-in** one
(`builtin_prompt` in `apps/studio/src/studio/agent.py`). A person's edit is kept as a **version**
(table `prompt_version` in the game master's store: the slot `job:<job>`, its number, the text,
the hash of the built-in text it was written from, who, when, why); one version may be **live**
(`setting` `prompt.live.<slot>`); none live is the built-in one. Nothing is deleted.

```mermaid
stateDiagram-v2
    [*] --> BuiltIn: a job is first used
    BuiltIn --> Draft: a person saves an edit as a version
    Draft --> Live: a person makes it live
    Live --> Draft: a newer version is written (not live until made so)
    Live --> Earlier: a person makes an earlier version live (undo)
    Earlier --> Live
    Live --> BuiltIn: Back to the built-in one
```

```mermaid
sequenceDiagram
    participant P as A person
    participant W as Web application
    participant S as The service
    participant ST as Studio
    P->>W: Prompts, the story job: edit, Save as a new version
    W->>S: POST /api/prompts/job/story (text, the built-in hash, why)
    S->>S: prompt_version 2, not live
    P->>W: Make live
    W->>S: POST /api/prompts/job/story/live (version 2)
    P->>ST: a story in the Writers' room chat
    ST->>S: GET /runner/prompt/job/story (the Studio service's key)
    S-->>ST: version 2 and its text
    ST->>ST: the header, then version 2, then the time
    ST->>ST: model_call.prompt = v2
```

- **What a prompt cannot change.** The Studio service writes a header above the editable text (`HEADER` in
  `agent.py`): the job is connected as the author role, reads and saves drafts, and cannot approve
  anything or change the game. A version that says otherwise changes nothing the job may do: its
  tools are the author role's, held by the service (principle 1).
- **Which version ran** is recorded with each run, never its text: `studio.model_call.prompt` is
  `v2`, `built-in`, or `built-in (the live one could not be read: …)`. The Agents page lists each
  job's latest runs with it.
- **The built-in one changed.** A version keeps the hash of the built-in text it was written from.
  When a release changes that text, the page says so beside the live version and shows the
  difference; nothing changes by itself.
- **Who.** Whoever is signed in to the web application, recorded as the operator; with
  `SWG_MCP_WEB_ACTIONS` off the page only reads.

| Question | Answer |
|---|---|
| What survives a restart of the service or the Studio service? | Everything: the versions and the live pointer are rows of the game master's store, the record of each run a row of the Studio service's |
| A run that has started when a version is made live? | It keeps the text it started with; the next run reads the new one |
| The game master service cannot be asked at the start of a run? | The run uses the built-in text, and its row says why |
| An external agent over MCP? | Not concerned: the prompts edited here are the Studio service's jobs'. An external agent is given the built-in `system_prompt` the service serves |

### A name's prompt and lessons in its turns

Each name answered here has a prompt of its own (issue #144), the slot `name:<the name in lower
case>`, edited on the **Prompts** page as a job's is, with versions, a live one, the difference and
"Back to the built-in one". Its built-in text is the prompt of the name's mode in
`drivers/swg-source/roles.ts`, so a name speaks as its mode does until a person makes a version of
its own live. The service puts each turn's system prompt together when the runner claims it
(`turnParts` in `packages/core/turns.ts`, `ranWith` in `packages/core/desk.ts`), so the
Studio never decides what a turn may be told. It comes in two parts (issue #286): a **fixed** part,
the same for every player of the name until a version or a lesson changes, and the turn's **own**
part. The runner sends them in the order the provider caches a request (tools, system, messages),
with a cache breakpoint between the two (`system_prompt` in `apps/studio/src/studio/runner.py`):

```mermaid
flowchart TB
    t["1. The tools: each tool's description, and under it<br/>the name's lessons for that tool"]
    h["2. THE SERVICE'S RULES, never edited:<br/>the mode, its tools and limits, who it may act on;<br/>the rules every agent connected to this server is told, with the list of guides"]
    p["3. HOW YOU WORK: the live version of the name's prompt,<br/>or its mode's prompt from roles.ts"]
    l["4. WHAT THIS SERVER HAS LEARNED:<br/>lessons for every name, then the name's own, oldest first"]
    b["Cache breakpoint: 1 to 4 are one cached prefix<br/>for every player of the name"]
    o["5. THIS TURN: who the turn answers, as which name, its calls and seconds;<br/>where they stand; for Support, the player's open tickets from the store;<br/>the notes about them; the date,<br/>to the minute for a mode with a tool that takes a time of day"]
    m["6. The conversation: the session, then the tell"]
    t --> h --> p --> l --> b --> o --> m
```

- **The cache.** With Anthropic the breakpoint is a cache point between two system blocks
  (Strands' `system_prompt_content`); Strands also caches the tools and the last user message, all
  with the provider's default five minutes. Two turns of a name less than five minutes apart, for
  any two players, read 1 to 4 from the cache; a turn's own calls read each other's. Another
  provider is sent one text in the same order. The time to the minute is given only to a mode with
  a tool of `CLOCK_TOOLS` (`logs`, `events`, `news`); every other turn is told the date.
- **The Game master's turn limits** are in the service's turn-specific instructions. At claim time,
  the role's view reads the current Rules and says whether this asker may make requests for themselves
  and whether the turn may attach rewards to a written quest. An Official hunt uses quarry already
  in the world and a chronicle without attached rewards. The game still pays its normal experience.
  Every call is checked against the Rules when it runs.
- **The notes about a player** are in the turn's own part, after the name's prompt, as data under
  their heading: they never sit among the service's rules.

- **Recorded when it starts.** The turn's row keeps which version it ran with (`v2`, `built-in`, or
  why the live one could not be read) and the lessons' numbers (`turn.prompt`, `turn.lessons`,
  migration 27); each lesson is counted as given. The Turns page shows both, the Agents page lists
  a name's latest turns with them, and the turn's model-use row says the same
  (`studio.model_call.prompt`).
- **The turn's own part is kept with it** (#436): 5 above as the service built it at the claim, without the date the
  runner adds (`keptGiven` in `packages/core/turns.ts`, column `turn.given`, migration 44). So a person can tell
  whether a wrong answer about a ticket came from the record the model was given or from the model. It is bounded
  (`TURN_GIVEN_MAX`, 8,000 characters, then a line that says how much was cut), read one turn at a time
  (`GET /api/turns/<n>`, never the list), shown collapsed on the turn's card on the Turns page ("What this turn was
  given"), and deleted with the turn. It holds no secret: its parts are the header (the name, the player, the limits,
  where the game says the player is, the driver's rehearsal line), the open tickets (the player's own words) and the
  notes; the turn's token is a field of the claim, never in the prompt, and no provider key reaches the service.
  The fixed part is not copied: its version and lessons name it. The conversation, the summary and the reply's
  reasoning are not kept here.
- **What a version cannot change.** The service's rules come before it and no version replaces them; every
  call is still the role's, refused or parked by the service whatever the model decided. A version
  that says "you may give credits" gives Support no credits: `grant` is refused for its kind.
- **An external agent** connecting with a mode's key is given the mode's built-in prompt
  (`system_prompt`, the MCP prompt) and no lesson: what is edited here is for the names this
  application answers.
- **Feedback on a turn** (the Turns page, under an ended turn) keeps a copy of it with the version
  and the lessons it ran with ([feedback](#feedback)).

| Question | Answer |
|---|---|
| What survives a restart? | Everything: the versions, the live pointer, the lessons, what each turn ran with and what it was given for itself are rows |
| A version is made live, or a lesson retired, while a turn runs? | The turn keeps what it was given; the next turn of the name reads the new ones |
| The store cannot be read when a turn is claimed? | The turn gets its mode's prompt and no lessons, and its row says why |
| A name is no longer answered here? | Its versions and lessons stay; no turn reads them. The Agents page lists its lessons as given to nobody |
| A name is renamed? | A name's prompt and lessons follow its spelling in lower case: a new name starts from its mode's prompt |

### A version's scenarios, before it goes live

A version of a name's prompt can be tried with the scenarios of the name's mode
([docs/scenarios.md](../scenarios.md)) before a person makes it live (issue #144, slice 9). On the
Agents page each version says how its scenarios stand; **Run its scenarios** first says what the
run costs (how many, the cap of 25 cents each, what the last run here cost) and starts only on a
second click. **Make live** first says what is not known or failed (not run, still running, cut
short, or which failed) and goes ahead on a second click: nothing is blocked, and nothing goes live
unread. The run's code is `drivers/swg-source/scenarios/prompt-runs.ts`.

```mermaid
sequenceDiagram
    participant P as A person (Agents page)
    participant S as Game master service
    participant B as A sandbox (the service again, its own process and store, over the made-up game)
    participant R as Studio (POST /studio/scenarios/turns)
    participant M as The answer job's model
    P->>S: run the scenarios of version 2 of Helpdesk
    S->>S: keep the run as running (scenarios.run.name-helpdesk.v2)
    loop each scenario of the support mode
        S->>B: start, with Helpdesk, version 2 live and its lessons, and the scripted tell
        S->>R: run one turn against the sandbox's port
        R->>B: claim the turn, call its tools with the turn's token
        R->>M: the turn
        R-->>S: how the turn ended
        S->>B: stop, read its activity log and the game's record
        S->>S: judge the scenario, keep its result
    end
    P->>S: read the run, then make version 2 live (asked once more when a scenario failed)
```

| Question | Answer |
|---|---|
| Where is a run kept? | In the store's key-value table, `scenarios.run.<slot>.v<version>`: who started it, when, each scenario's result and cost. What the last run cost for each scenario is `scenarios.cost.each`, for the next estimate |
| The service restarts during a run? | The sandboxes are its own child processes and stop with it. The run's row stays `running`; after 45 minutes the page shows it as cut short, and "Make live" says so. Running it again starts it from the beginning |
| The Studio service restarts during a run? | That scenario's turn fails ("the Studio service could not be asked" or its time runs out in the sandbox) and is shown as not judged; the run goes on with the next |
| Who pays? | The Studio service's answer job, with the model and key of the Settings page; each turn is on the Model use page as "scenario: <name>" |
| Can a run change the game or the live prompt? | No: the sandbox is over the made-up game, with its own store; nothing of it reaches the server's store but the run's row |
| What is not tried? | A Studio job's prompt (no scenario runs a job yet), and a name's tool lessons (only its lessons for every name and its own) |

### Which model does which job

The Studio service does five jobs with a model: the chat, writing a story, writing an arc, a
character's line, and answering a player for a name that is answered here (the runner). The
Settings page stores, for each job, a provider, one of its models and an effort: what a new
conversation starts with. The person says in the Writers' room what they are making, and that names the
job. In the composer's model menu they may then choose another provider, model, effort, and for
Anthropic thinking on or off; that choice is sent with every turn and kept with the conversation.
With one provider set up the menu shows it and offers no other. The page offers only what is
valid; the Studio service checks it again (`picked` in `apps/studio/src/studio/models.py`), because any
request can say anything.

```mermaid
flowchart TD
    turn["A chat turn, with the job the person chose"] --> picked{"Did the chat send<br/>a choice of its own?"}
    picked -- yes --> check{"Is it anything, a story or an arc,<br/>a provider this service knows and that is set up,<br/>a model named, an effort<br/>and thinking that provider takes?"}
    check -- no --> refuse["Refused with a sentence (422);<br/>nothing runs"]
    check -- yes --> keep["Kept with the conversation<br/>(studio.conversation.choice)"]
    keep --> reach
    picked -- no --> own{"Is a model chosen<br/>for this job?"}
    own -- yes --> use["That provider, model and effort"]
    own -- no --> chat{"Is one chosen<br/>for Writers' room chat?"}
    chat -- yes --> use
    chat -- no --> env["The server's variables:<br/>one model for every job"]
    use --> reach["The provider's key and address:<br/>what the page saved, else the server's variables<br/>for that same provider, else the provider's default"]
    env --> reach
    reach --> model["The model is built for this one turn"]
```

| Question | Answer |
|---|---|
| Where are the choices kept? | In the stack's database, schema `studio`: one row for each provider, one for each job, and the chat's own choice in its conversation's row (column `choice`, Studio migration 4). A model call of the runner also keeps the in-game name and the turn (Studio migration 5) |
| Where are the keys kept? | In the same row, encrypted (Fernet) with a key derived from the author token. The service decrypts one only to call the provider. The API never returns a key: only whether one is set and its last four characters |
| What happens on a restart? | Nothing is lost and nothing has to be set again. The model is built for each turn from what is stored |
| What happens when the author token changes? | The stored keys can no longer be read. The page shows them as not set, and they are entered again |
| Can a person sign in with a subscription? | No: an API key is needed. Anthropic does not allow an application of one's own to sign in with a Claude account, and xAI bills its API apart from its subscriptions ([signing in with a subscription](../proposals/subscription-sign-in.md)) |
| Which model does a job use when nothing is set? | The server's variables. With no model named there, each job's recommended model of the provider (`RECOMMENDED` in `apps/studio/src/studio/models.py`): Claude Haiku 5.5 at low effort where players wait, Claude Sonnet 5.5 at low effort for the Studio service's writing. The default provider is Anthropic; a local provider has no recommended model and needs one named |
| How is a model that is too small seen? | `TOO_SMALL` in the same file names the models this product has seen fail a job (qwen3 14b and smaller for every job with tools, gpt-oss 20b for an arc). The Settings page marks the job, and the Agents page says so when the model answering players is one of them. It is a warning: nothing is refused |
| What is effort? | Anthropic: `output_config.effort`. OpenAI, xAI and compatible servers: `reasoning_effort`. Ollama has none. "The provider's default" sends nothing |
| What is thinking? | Anthropic only: on sends `thinking: {type: adaptive}` (the model decides how long, guided by the effort), the model's default sends nothing (every current Claude model then thinks adaptively), and a thinking budget (`budget_tokens`) is never sent: these models refuse it. Off is sent as the model takes it (`thinking_off` in `models.py`): `{type: disabled}` on Claude Haiku 5.5 at effort high or below, `{type: between_tools}` on Claude Sonnet 5.5 at effort high or below, and refused with a sentence on a model that always thinks (Claude Opus 5.5, Fable, Mythos). The others have no switch: their effort decides. What the model thinks is streamed to the chat as it happens and is not stored |
| What survives a restart? | Every conversation's choice, with the conversation. A chat that is open in a browser keeps its choice too, because it sends it with each turn |
| What is refused, and how? | A choice the Studio service cannot run: an unknown provider, one with no key or address, no model, an effort or thinking the provider does not take, a job other than anything, a story or an arc (and a turn without a choice that names a job other than those or a suggestion). Each is a 422 with one sentence that does not say back what was sent, and nothing runs or is kept: the conversation keeps its last choice |
| How is a run counted? | Under its job (`chat`, `story`, `arc`), with the provider, model and effort it actually ran on (`record_call`); the Model use page has a line for each model at each effort |

A turn stops when the same tool call is refused three times in a row for the same reason. The
person is told what was refused and that nothing more was saved.

### A model for each agent

Support looking up a ticket and the Game Master improvising a character's lines need different
models (#328). Each agent answered in game (Support, the Game Master; on Core3 its Game master, id `staff`) may have a model
and effort of its own, chosen on its tab of the Agents page; without one its turns use the job
"Answering a player in game", as every turn did before.

```mermaid
flowchart TD
    claim["The runner claims a turn"] --> named["The service names the turn's agent<br/>agentMode: its name's role"]
    named --> own{"Is a model chosen<br/>for this agent?<br/>studio.job agent:role"}
    own -- yes --> use["That provider, model and effort"]
    own -- no --> job{"Is one chosen for<br/>Answering a player in game?"}
    job -- yes --> use
    job -- no --> chat{"Is one chosen<br/>for Writers' room chat?"}
    chat -- yes --> use
    chat -- no --> env["The server's variables"]
    use --> priced{"A cents limit on the name,<br/>and no price for this model?"}
    env --> priced
    priced -- yes --> refused["The turn ends failed before any request;<br/>the Turns page says why"]
    priced -- no --> run["The turn runs on that model;<br/>its row on Model use names the job, the model and the name"]
```

| Question | Answer |
|---|---|
| Who chooses the model of a turn? | The Studio service, from the agent the service names in the claimed turn (`agentMode`, `claim` in `packages/core/desk.ts`): the role of the name that was told. A Game Master name set to words only runs as the narrator's role (its tools) and is the Game Master's (its model) |
| Where is an agent's model kept? | A row of the Studio service's `studio.job` under the key `agent:<role>` (`stored_agents` in `apps/studio/src/studio/app.py`). No migration: the job's key is text |
| What does an upgrade change? | Nothing: no agent has a row of its own, so every agent follows the answer job as before |
| What happens on a restart? | Nothing is lost: the model is chosen again for each turn from what is stored |
| What is still the job's? | Everything but the model: the row on the Model use page (`answer`), the token and cents limits of the name, the price check of a cents limit (now against the agent's model), the Turns page's model, which is the one that answered |
| A service older than this, a Studio newer? | The claimed turn names no agent: the turn's role is read instead, and a words-only turn (`narrator`) has no row, so it follows the job |
| At which effort were a model's calls made? | The Studio service keeps the effort with every model call and adds the runs up by provider, model and effort (`by_model` in `apps/studio/src/studio/usage.py`, a line's `effort` as it was stored, "default" for the provider's own). The Model use page writes the effort beside the model as the composer in the Writers' room does (`byModelAndEffort` in `apps/web/src/lib/usage.ts`, #505). A line's key is `<provider>/<model>@<effort>`. No store change: the column was there |
| How is use seen by agent? | The Studio service keeps each turn's in-game name and adds the runs up by name and model (`by_name_model` in `apps/studio/src/studio/usage.py`); the Model use page adds those lines up by the name's agent and model, one row for each model an agent answered on (`byAgentAndModel` in `apps/web/src/lib/team.ts`, #363). Against a Studio without them the page adds up by agent alone (`byAgent`) |

### What the models cost

Every model call the application itself makes is counted: a turn of the authoring agent (the jobs
chat, story and arc), a character's one line (the job voice), and "try it" on the Settings page.
The turns of the names, the game master's among them, are counted as well, with the model of the
job "Answering a player in game".

```mermaid
flowchart LR
    run["A run of a job:<br/>a Strands agent and the job's model"] --> count["Strands counts each request:<br/>tokens in, out, read from<br/>and written to the cache"]
    count --> row["One row in studio.model_call:<br/>when, job, provider, model, effort,<br/>requests, tokens, seconds,<br/>ok or the error's class"]
    row --> sums["GET /studio/usage:<br/>added up by day, job and model"]
    prices["The price list<br/>(studio/usage.py, with its date)"] --> sums
    sums --> page["Model use page:<br/>tokens, failures, estimated cost"]
    row --> fail["GET /studio/usage/failing:<br/>a job whose newest three runs failed"]
    fail --> now["Now page: a warning"]
```

| Question | Answer |
|---|---|
| Where do the numbers come from? | From Strands: `Agent.event_loop_metrics.accumulated_usage` (the object an `AgentResult` carries as `metrics`), which adds up what each provider reported for each request of the run: `inputTokens`, `outputTokens`, `totalTokens`, and `cacheReadInputTokens` and `cacheWriteInputTokens` where the provider reports them. `cycle_count` is the number of requests |
| Are cached tokens counted twice? | No. Anthropic reports input without the cached tokens, OpenAI with them. Where input and output add up to the total, the cached tokens are inside the input and are taken out before the row is written (`tokens_of`) |
| What is a row? | One run of a job, not one request: a turn of the authoring agent is many requests, and the row has their sum and their number |
| What is never recorded? | What was asked of the model and what it answered. Of a failure only the class of the error is kept (`RateLimitError`), not its message |
| Is a failed run counted? | Yes, with what it had used before it broke, and it has been paid for |
| How is the cost worked out? | Tokens times the price of the model's family in `PRICES` (`apps/studio/src/studio/usage.py`), per million tokens, with the day the list was written. It is an estimate, and the page says so |
| Which prices are known? | Anthropic's and xAI's models, by family (a snapshot date at the end of a model's id is the same family), read from each provider's own page on the day the list says. A model on the owner's machine (Ollama) costs nothing per token. No OpenAI price is in the list, and a compatible server may be free or paid: both show as "unknown", never as a guess. A model with a name the list does not have is unknown too, not priced as its nearest neighbour |
| And the cache? | Where the list has a cache price for a model it is used (Fable and Mythos 5.1 and 5.2 read at a fortieth of the input, Opus and Sonnet 5.5 at a twentieth; xAI's cached input, and a write at the input price). Else reading counts a tenth of the input price and writing a quarter more than it, Anthropic's general rule for the five-minute cache, which is the one Strands asks for |
| What survives a restart? | Every row: they are in the database. Nothing is kept in memory |
| What if the row cannot be written? | The run is not failed by it: the turn or the line goes on, and the Studio service's log says the use was not recorded |
| When does the Now page warn? | When a job's newest three runs, within a week, all failed; and when a character that answers by itself reached its ceiling of answers for the hour (the service records an `unanswered` event for that, and the page reads the last hour of the game log) |

### A playable story

A person tells the Writer a story in one message, in the Writers' room. What comes back is one draft of kind `story`:
the telling itself as its text, and a plan the game can run. A plan is one to five quests played
one after the other; a quest is up to ten steps.

| Step | In the journal | When it opens, the service | It is done when |
|---|---|---|---|
| `message` | A comm call from a speaker's relic; a plain message is a task only the service completes | a call: does nothing. A plain message: opens a window with its text, with an OK button only on a game with bridge 8 ([below](#a-plain-message-in-a-playable-story)); on an older one with `narrate how=box`, and completes the task for the player at once. Again when they log in if they were away, and on `story action=restage` | the call is over. A plain message: the player pressed OK (bridge 8); the window has been shown (bridge 7 or older) |
| `go` | Travel to a waypoint | does nothing | the player arrives |
| `hunt` | Defeat N of a creature, with a waypoint | keeps the creatures standing there (a world change) | the game has counted N |
| `find` | Something to find, with a waypoint | places the thing there | the player opens it; a longer text follows in a window |
| `scene` | Travel there, then the scene | places the cast next to the player and plays the beats in order: lines, gestures, narration, pauses, an ambush | its fighters are all defeated, or the last line is said |
| `choice` | One task: decide | opens a window with the question and the options | the player picks one; the service completes the task for them |
| `notice` | One task only the service completes | asks the game to notice one fact for the player (bridge 10 `interest`, [below](#a-notice-step-what-the-game-itself-notices)): a step of one of its own quests done, a group joined, a collection slot reached. Again at every login | the game reports it (its `interest` event for this run and step), or the game's own read at the add says it holds already |

**Complete is checked, not hoped for.** A save is refused, with every reason listed, when the plan
is malformed (a coordinate off the map, a line by a character who has not entered yet) or when it
names something the game does not have: a creature, an item, a relic, an object, a planet with no
game server. The answer names close matches from the game's own tables. The authoring agent is
told to fix every item and save again until it passes, and a second draft with the same title is
refused, so a revision is always the same draft. A place of the lore must be on the map.
`catalog kind=place` gives city centres and named spots with their coordinates.

A field the plan does not have, at any depth, is refused with where it belongs, never dropped
(`PLAN_FIELDS` in `packages/core/plan.ts`): a level put inside a second `data` once vanished, and the
check of the rewards with it. A story's rewards are held to the reward table for its `level`; a
drafted story that names no level is held to the table for level 1, the lowest
(`unlevelledRewardProblems`), because it could be started for anyone. An approved story is not asked
that again when it starts: then the table of the character it is started for holds. The `draft`
tool's answer ends with the saved story's outline read back from the lore, and the Studio service shows
that read-back after the agent's own words, so a person reads what the lore holds and not only
what the model says it wrote. The other kinds of lore keep their `data` as it was sent: nothing in
it is dropped.

```mermaid
sequenceDiagram
    participant P as Person
    participant S as Studio (authoring agent)
    participant C as Game master service
    participant G as Game
    P->>S: the story, told in one message
    S->>C: catalog kind=place, kind=creature
    C-->>S: real coordinates, real names
    S->>C: draft kind=story
    C->>G: is every name in the game's tables? does the planet run?
    C-->>S: refused: 1. no creature "crime_lord". Names with "crime": …
    S->>C: draft again, fixed
    C-->>S: saved, checked
    S-->>P: what happens step by step, what it chose, what could not be done
    P->>C: approve, then "Start it for kira"
    C->>G: the first quest, in kira's journal
    loop each step
        G-->>C: event: task N done
        C->>G: what the next step needs (creatures, the thing to find, the cast and its lines)
    end
    G-->>C: event: quest complete
    C->>G: rewards, then the next quest, or the story closed as done
```

| Question | Answer |
|---|---|
| Who runs it? | The game master service, from the game's own events. No model is called while it is played |
| What does the in-game agent do? | It answers in character when the player speaks to one of a scene's characters. The story's brief tells it to stage and complete nothing |
| Where is the progress? | The quest and its tasks: in the game, as for any chronicle. Which step is open and what was placed for it: in the service's store |
| The player logs off in the middle | The quest stays in the journal. At their next login the open step is set up again if what it needs is gone (the thing to find, a scene's cast) |
| The game restarts | The same: the creatures of a hunt are put back by the world reconciler, and a find or a scene is set up again at the player's next login |
| The service restarts | Nothing is lost: the run is in the store. A scene whose lines were being said is set up again at the next login, or with `story action=restage` |
| The player abandons the quest | Everything placed for it is taken out, and the story is closed as abandoned |
| The character is offline when it is started | The store reserves its full payout for seven days. At login the service rechecks the original caller, plan version, audience and budgets before writing anything to the journal |
| Can a started story be changed? | No. A run keeps the plan as it was when it started, and the cast entries it resolved then; an edit of the lore changes the next start |
| A scene's character is a cast entry | The group names `cast`, the entry's id, instead of `creature` (never both). Save and approval refuse unless that entry exists, is a cast entry, is approved, names a creature, and is for the step's planet: the sentence names both planets. Staged, the character is that creature, under the entry's title unless the group gives a name, with the entry's bearing. One that answers by itself is told the entry's summary, its text and what it knows, as a placed character is. The run stores that resolution when it starts, with the plan, so a restart of the service keeps it and a later edit of the entry does not change the run. Where the steps are listed, the group shows the entry's title (and the group's name when it gives one) with the entry's id after it, and a line's speaker shows that name; an archived entry shows "archived" beside its name, and an entry that is no longer in the lore shows its id and says so. The story form's cast picker offers the entries for the step's planet, and an entry for every planet; with no planet on the step yet it offers all, and one already chosen that no longer fits stays, marked as not for this planet |
| What can a scene not do? | Branch on what the player says. The beats are played in order; anything the player says is answered by the in-game agent, outside the script. A story branches on a `choice`: what the player picks in a window |

#### A choice

A quest can end with a `choice`: a window asks a question with two to eight options, and the one
the player picks decides what comes next. No model is asked: the answer is an event of the game,
and the service takes the branch by rule.

**The rule for the journal.** The game fixes a quest's tasks when the quest is written. It cannot
hide a task or skip one: the only thing the service can do with a task that was not taken is
complete it for the player (`chronicle action=advance`), and the journal would then say
"completed" under a step the player never played, and count it toward the quest's experience. So:

- a choice is the **last step of its quest**, and one task in the journal (it stays open while the
  question is);
- each option's steps are a **branch**, and the branch the player picks is written into the journal
  **as a quest of its own, at the moment they pick it**. The journal only ever lists what the
  player was asked to do; the branch that was not taken was never there;
- after the branch the story **rejoins** at the next quest of the plan, or **ends** there when the
  option says so. An option with no steps goes straight on, or ends;
- a branch cannot hold another choice. A later quest of the plan can ask again.

This is the same move a chain of chronicles makes ("what must change later is a new quest":
[what a chronicle cannot do](../knowledge/chronicle-limits.md)). It costs one more quest in the
journal for each choice, never two at once: the branch starts when the quest before it has
completed.

```mermaid
stateDiagram-v2
    [*] --> Asked: the choice's task opens, and the window is shown
    Asked --> Chosen: the player picks an option
    Asked --> Closed: the player closes the window
    Asked --> Asked: the game restarted (the window is gone), and the player is back
    Closed --> Asked: the player arrives (a login, a change of planet) or speaks near one of the game master's characters, or story action=restage
    Chosen --> Branch: the task is completed for the player, the quest completes, the option's steps are written as a new quest
    Chosen --> Next: the option has no steps
    Branch --> Next: the branch's quest completes, and the option does not end the story
    Branch --> Done: the option ends the story
    Next --> [*]: the next quest of the plan, or the end
    Done --> [*]
```

```mermaid
sequenceDiagram
    participant G as Game
    participant C as Game master service
    participant P as Player
    G-->>C: event: task before the choice done
    C->>G: ask (list: the question, the options' lines)
    G->>P: the window
    P->>G: picks "Take the job"
    G-->>C: event: answer, choice 1
    C->>G: chronicle advance (the choice's task)
    G-->>C: event: quest complete
    C->>G: the quest's rewards
    C->>G: chronicle create: the branch "The run to Bestine"
    G-->>C: event: the branch's quest complete
    C->>G: the branch's rewards, then the next quest of the plan
```

| Question | Answer |
|---|---|
| Where is "which option" kept? | With the run, in the service's store: the option picked, then the branch that is the quest in the journal. The game holds the quests themselves, as for any chronicle |
| The service restarts while the window is open | Nothing is lost. The run says a question is open; the answer is an event in the game's file, and the service reads on from the place it had reached. A window of the same choice always carries the same id, so an answer to any of them counts, once |
| The service restarts on a branch | The run says which branch. The branch's quest completing moves the story on as before |
| The game restarts while the window is open | The window is gone and the game wrote nothing. The run remembers which start of the game the window was opened in: at the player's next login it is opened again |
| The player closes the window | Recorded, and said in the story's log. It is opened again when they next arrive (the game reports a login on every planet change), when they speak near one of the game master's characters (at most once a minute), and by `story action=restage`. It is never opened again while it may still be open: a second window would cover the first |
| The player logs out with the window open | The game says nothing. At their next login the choice is still the open task; the window is opened again when the one before was closed or the game has restarted since. `restage` opens it at once |
| The window ends with no answer (bridge 10) | The game closes it, saying nothing, at its time (an hour), when the game master's lease it was opened under ends (up to about 40 s after), at a planet change and at a handback clean. The service records it as closed, with the reason in the story's log ("closed in the game; the service does not know by whom" for a close it did not send), and opens it again when the player next arrives or speaks, or at `restage`; a reward window it held back is freed. A restage or an abandoned story closes the open window first (`ask action=close`) |
| The game's bridge cannot ask (bridge 0) | The story's log says so with the sentence that names both versions, and the choice's task stays open. `restage` tries again after the game's scripts were updated. Until then a person can complete the task by hand, and the story goes on without a branch |
| What does a branch pay? | Its own rewards, when its quest completes, like any quest of the story. The budgets count every branch when a story is started for a character, though only one is played |
| Can two branches be in the journal? | No. A branch is written after the quest before it has completed, and only the one that was picked |

#### A rehearsal of a draft

A person writing a story tries it in game with a character of the test list or of the team, before
it is approved (#334; the decision is [section 7 of rulesets-and-agents](../proposals/rulesets-and-agents.md#7-rehearsing-a-draft-in-game-334)).
It is a run of the runner (`drivers/swg-source/storyrun.ts`) with `rehearsal` set in its `RunState`:

| | A step alone | The whole story |
|---|---|---|
| Started | **Try this step in game** on the story's Server lore page (`story action=rehearse quest=<n> step=<n>`) | **Rehearse from the start** (`story action=rehearse`) |
| In the journal | Nothing: the step's things are placed as a run would place them (a scene's cast beside the character, the thing to find, the hunt's creatures, the window) | The quests, one after the other, as in a run, written with **no rewards** and one task more, which the game never completes (below) |
| Steered | Again (where the character stands), next, back, end, each set up from the draft as it is now | Again, next (the open task completed for the character), end; not back: the journal keeps a completed task. The draft as it is now is taken when its quest has the same tasks; otherwise the answer says the journal holds the old version |
| Ends | End, two hours (`REHEARSAL_MINUTES`), or the game restarted | The same, and its last quest played to its end; an end before that abandons the quest in the journal |

- **Nothing paid, nothing kept.** The quests are written with no rewards, so nothing is promised or
  paid and nothing reaches the Given page or a budget. A rehearsal has no story record (its id is
  `rh-…`): its log is its own (`rhlog:<id>` in the key-value rows), so nothing of it is in the
  character's history, the stories in play or the news, and no arc's ledger names it. When it ends its
  id joins the list of ended rehearsals (`rh:ended`, the last `REHEARSALS_ENDED_MAX` = 20 across every
  draft), and the story's Server lore page shows that draft's last three under "Ended rehearsals of this draft",
  each with how it ended and its log (#379), read from the store, so they survive a restart. Every object it
  puts into the game (its quest, a thing to find) is marked `rehearsed:<object id>` and the mark is
  kept after it ends: `history` leaves those quests and finds out, and the game's events about them
  wake no agent (`storeLookups` in `drivers/swg-source/wake.ts`).
- **No quest experience either** (#362). The game pays a chronicle's quest experience by itself when
  its last task completes, whatever its reward list says, and never nothing
  ([the note](../knowledge/a-completed-chronicle-always-pays-experience.md)). So a whole rehearsal's
  quest is never let complete: it is written with one task more than the story's
  (`REHEARSAL_HELD_TASK`, a task with the target `gm_rehearsal` that only this server could complete,
  and never does). When the story's own tasks are done the game opens it, and the service takes the
  quest out of the journal (`abandon`, which pays nothing) and goes on with the next quest or ends.
  A quest with twelve journal tasks has no room for it, and its whole rehearsal is refused with why;
  its steps are rehearsed one at a time.
- **What a rehearsed scene's characters say** is the voice job's line, as in a run, and is marked:
  the game log records it as kind `rehearsal` (with what it would have been, `answered` or
  `unanswered`), the game log's count on Home leaves it out, and the character's conversation is held
  in the service's memory for the rehearsal and never saved (`rehearsal` on the voice's part,
  `drivers/swg-source/voice.ts`). A restart of the service forgets it, as the rehearsal itself ends.
- **Who and where, held by the service** (`rehearsalAllowed` in `drivers/swg-source/gm.ts`): the
  ruleset's switch "Rehearsing a draft in game" (off under Official), a character of the test list or
  with the game's admin flag (read as a tell's sender is), and no other player within 32 m, read from
  the NEARBY part of `situation` (`gm_bridge_player.java:1326-1347`; a game master in god mode and a
  hidden player are not listed). Ending one is always allowed.
- **Who starts and steers** (`BOOK.more` in `drivers/swg-source/roles.ts`): a person in the web
  application or the Developer key starts one; no agent does. The Game master steers one with `story`
  `action=rehearsal`, for the one who asked (`asker`) alone: it is a request, held by `forSelf` (#510), and
  "again, I am over here" by a tell is a call the service makes by rule. A tell's turn of the Game master (or the developer) for a player with a
  rehearsal running is told so in one line of the turn's own part (`rehearsalAside` in
  `drivers/swg-source/gm.ts`, `aside` of the turn desk), so that "again, over here" is read as the
  rehearsal. A turn that steered one is marked "rehearsal" on the Turns tab of Records, from its
  recorded calls. Under a ruleset where nobody may ask for themselves (`forSelf` `nobody`), it is steered from the page only.

```mermaid
stateDiagram-v2
    [*] --> Placed: Try this step, or Rehearse from the start, for a test or team character
    Placed --> Placed: again, here (the page or a tell to the Game master)
    Placed --> Placed: next or back
    Placed --> Ended: End rehearsal, or two hours
    Placed --> Ended: its last quest played to its end and taken out of the journal
    Placed --> Leftover: the game restarts
    Leftover --> Ended: the character logs in, its quest is abandoned
    Ended --> [*]: nothing placed, nothing paid, nothing in the news or history
```

| Question | Answer |
|---|---|
| The service restarts | Nothing is lost: the run is in the store, and the clock ends it at its time |
| The game restarts | What was placed is gone with it. At the character's next login the rehearsal ends and its quest is abandoned. A quest that could not be abandoned when it ended (the character away) is abandoned at their next login (`rhleft:<player>`) |
| The draft is changed while it is rehearsed | Again, next and back of a step alone set the step up from the draft as it is now (refused, with why, when the step is gone or the new version cannot be played). A whole rehearsal takes the new version at the next again or next when its quest's tasks are unchanged (a changed line or cast); otherwise the answer says to end it and start again |
| The character abandons the quest | The rehearsal ends, as a run does |
| What a scene's character says when spoken to | The voice job answers as in a real run |

#### A plain message in a playable story

A `message` step with no speaker is a window with the message, and a journal task only the service
completes (target `gm_message`): the game's own message window was seen not to complete its task
when OK was pressed (issue #304). How the step is done depends on the game's bridge, read from its
`hello` each time the window is shown (`asksOk` in `drivers/swg-source/hello.ts`):

- **Bridge 8 or later**: `ask kind=ok`, a window with the message and an OK button only, owned by
  the player. The step is done when the player presses OK: the `answer` event says `yes`, and the
  service completes the task (`chronicle action=advance`). Closing the window any other way
  (`closed`) completes nothing: the message stays the step, the story's log says so, and it is
  shown again.
- **Bridge 7 or older**: `narrate how=box`, and the task is completed as soon as the window is
  shown, read or not. Nothing else changes for such a game.

```mermaid
stateDiagram-v2
    [*] --> Shown: the message's task opens, and the window with OK only is shown (bridge 8)
    Shown --> Done: the player presses OK, and the service completes the task
    Shown --> Closed: the player closes the window another way
    Shown --> Shown: the player logs in again (a logout with it open sends nothing), or story action=restage
    Closed --> Shown: the player arrives (a login, a change of planet) or speaks near one of the game master's characters, or story action=restage
    Done --> [*]: the game reports the task done, and the next step opens
```

| Question | Answer |
|---|---|
| What does closing the window do? | Nothing to the quest: the message stays the open step, and the story's log and `story action=read` say that it was closed without OK. It is shown again when the player next arrives (a login, a change of planet), when they speak near one of the game master's characters (at most once a minute), and by `story action=restage`. Closing never completes it: the step exists to be read |
| The player logs out with the window open | The game sends nothing. At their next login (a new session, also within the same minute) the message is still the open step and is shown again, as a new opening. A window opened in the session of that login (the story was started at it) is not shown a second time |
| The window ends with no OK (bridge 10) | As a choice's: its time (an hour), the lease's end, a planet change or a handback clean closes it, saying nothing; the service records it as closed with the reason, and shows it again when the player next arrives or speaks, or at `restage` |
| The game restarts while the window is open | The window is gone with the game and nothing was written. The message is still the open step: it is shown at the player's next login |
| The service restarts while the window is open | Nothing is lost: the run says the window is open, with its id. The answer is an event in the game's file, read from where the service had reached. Every window of one step carries the same id, so OK in any of them counts, once; a second OK changes nothing |
| Can the player see two copies? | Only when they arrive on another planet with the window still open, if the game keeps it across the move (*unverified*). Either OK completes the step; the other window then does nothing |
| A game is updated from bridge 7 to 8 in the middle of a story | A message already completed stays completed. One not yet shown is shown with OK, by the bridge the game runs when it is shown |
| A run started before #304 | Its journal holds the game's own window, as before: nothing is shown by the service, and `story action=restage` completes the open message |


#### A notice step: what the game itself notices

A `notice` step (issues #556, #558) waits on something only the game knows: a step of one of the
game's own ground quests completed (`notice=task`, `quest`, `task`), the player in a group with
another player present (`notice=group`, `with` a named character or anyone), or a collection slot
of theirs reaching a value (`notice=collection`, `slot`, `value`, the slot's top when left out). Its
journal task is one only the service completes (target `gm_notice`), and it is completed only on
the game's own word, never on a guess (`drivers/swg-source/interests.ts`). For a group notice, the
game checks about five seconds after joining, forming or adding a member. Leaving during that
window can cancel the notice. At the check the other member must be connected, in the world, on
the same planet and within 100 m. A member 144 m away does not count.

When the step opens, the service sends `interest action=add` for the player with a **key** (one
for each run, quest, branch and journal task) and a **run** (the story's run, the step it was set
for, and a **revision** new at every add), `ttl` a day. The game answers with the baseline, what it
reads now. The game writes one `interest` event when the fact happens, and forgets the interest.

- **The confirmed registration.** For each character the service keeps (`interests:<player>`) the
  add it sent (in flight) apart from the one the game's result confirmed. An event moves the story
  only when its player, key, run with that revision, kind and subject are the confirmed one's; the
  registration is consumed only after that check. Anything else (an event from before a re-login,
  a wrong kind or subject, a key it does not know) is dropped and a line written in the service's
  log. Updates for one character go one at a time.
- **Tried again.** An add with no confirmed result (refused for want of the lease, lost) is sent
  again when a game server holds the lease again and by the clock; a closed story clears every key
  that may be live, confirmed or in flight.
- **What it reveals.** The story's log says only the fact the step waits for (`noticeSaid`), never
  the rest of what the game wrote. A story with a notice step is read (`story action=read`) in a
  player's turn only by its own player; a person reads it, and so does a key no turn binds. Starting
  one on a named player from outside a turn waits for a person, as a change to a running story does.
- **A restage** of an open notice step asks the game for the fact again, and the game's baseline can
  complete it at once: it is held as `chronicle action=advance` is (`stepCompletes`).

```mermaid
flowchart TD
    nOpen["the notice step's task opens"] --> nOnline{"the player online?"}
    nOnline -->|no| nWait["nothing sent: set at their next login"]
    nOnline -->|yes| nAdd["interest add key, run, ttl 86400, kind and subject"]
    nAdd -->|"refused: an unknown quest, a hidden slot, eight interests kept, not leased"| nLog["the story's log says why; tried again at the next login and by story action=restage"]
    nAdd -->|"baseline: the step or the quest already complete, the slot already there"| nDone["the step is done at once (the game's own read)"]
    nAdd -->|added| nKept["the game watches; the story's log says what for"]
    nKept -->|"interest event with this key and run"| nDone
    nKept -->|"interest event for a run that ended, moved on or was set up again, or not the confirmed key, revision, kind or subject"| nDrop["dropped, and a line in the service's log"]
    nKept -->|"logout, a planet's restart, a change of planet"| nGone["the game forgot it"]
    nGone -->|"the login event"| nAdd
    nDone --> nNext["the service completes the task: the next step opens"]
```

| Question | Answer |
|---|---|
| What survives a restart of the game? | Nothing in the game: an interest is kept in the game's memory only, and a logout drops it too. The run is in the store, and every login of the player (the game reports one on every change of planet too) sets the interest of the open notice step again. Nothing assumes one survived |
| What survives a restart of the service? | The run, and which keys it set for each character (`interests:<player>`, emptied at the character's logout). Events the game wrote meanwhile are read from where the service had reached |
| How many? | The game keeps at most eight interests a character (`interestCap` in `hello`). A ninth is refused here with a sentence before anything is sent, and by the game if it gets one. The step waits, and is tried again at the next login |
| A step the player had done before the story asked | The baseline says so (`task=complete`, or the quest complete; a slot already at the value), and the step is done at once. A player already in a group is not "joining" one: a group step waits for someone to join |
| A player who stays online longer than a day | The service's clock sets the interest again an hour before its ttl runs out |
| A plan that names a quest the game does not have | Refused at save (the game's quest tables); a game whose bridge has no `interest` is refused at save too |

## 10. How far each part has been tried

| Part | Tried |
|---|---|
| Bridge 10: the lease on each game server, notice steps (interests), effects, what the bridge left, attacking reactions for one character, the NewsNet call-out | Automated tests against a made-up game speaking bridge 10's exact lines; not yet in a game |
| Scenes, narration, situation report, chronicles | Played in game with a character on a live server |
| Story store, activity log, event intake | Automated tests on SQLite and PostgreSQL; run on a live server |
| Lore tools, content API | Automated tests; drafts written by the authoring agent on a real model |
| Studio service | Automated tests with a scripted agent; one real chat turn end to end on a local model |
| Web application | Builds; its API is tested; the pages have not had a person's review |
| The operator's actions in the web application | Automated tests; driven in a real browser against the three images, and read-only against a live server |
| A token for each agent; the Agents page and Connect a coding agent | Automated tests over HTTP on SQLite and PostgreSQL; driven in a browser against the service and the Studio service with no game: an agent added, its token used and withdrawn, an approval of a withdrawn agent refused. Not yet used by an agent on a live server |
| The agents defined by the product, with a switch; the configuration's keys named by their agent | Automated tests over HTTP on SQLite and PostgreSQL; driven in a browser against a stack built from the branch with no game: the six agents listed, a program connected as Support with a key shown once, Support switched off (its key and `SWG_MCP_TOKEN_SUPPORT` refused with 403 and the sentence), on again, a call with `SWG_MCP_TOKEN_SUPPORT` recorded under Support. Not yet tried on a live server |
| What the models cost; the Model use page; the two warnings on the Now page | Automated tests with a scripted Strands model; the pages looked at in a browser with made-up rows. No real provider's usage has been recorded yet |
| Tells taken in by the service; names and routing; the Names and Tells pages | Automated tests of the rules, of the intake against a made-up inbox (a restart, a new file, a store that is away) and of the store on SQLite and PostgreSQL; the pages driven in a browser against the service with no game and made-up tells. Not yet run against a game: no tell of a real character has been taken in |
| Arcs | Automated tests of the clock, counts, suspension and a long stop, on SQLite and PostgreSQL; driven in a real browser. Not yet run over days with players |
| Things to find (`prop`, find tasks) and the fuller picture of a character | Played in game with a test character: a crate opened in the client completed its task, and not before; a developer-strength weapon was marked, a normal one was not |
| An in-game agent running a whole story from a plain request | Done in game with a test character: situation, brief, a quest with a journey, an actor that heard the player and answered, an ending with a thread left open |
| A live scene waking the agent; chronicle events; rewards and chains | Played in game with a test character |
| The ledger and payouts | Automated tests on SQLite and PostgreSQL; in game, a payout queued for an offline test character was paid 21 seconds after their login |
| World changes | Automated tests of placing, a lost keeper, a restart, and removal; in game with a test character watching, see the note below the table |
| The resource report | Automated tests: the queries (that no owner or seller is selected, and that every number about them is behind the floor of three), a reading parsed from a made-up database container's answer, days left, what is rare, what changed between two readings, the store on SQLite and PostgreSQL, the timer across a restart, the tool for each mode, the crate refusal, a database that is not set or cannot be read, the data API. The page was looked at in a browser against the service built from the branch and a made-up game: by planet, one planet, the trend, "Read again". **Run against the live game's Oracle**: the queries complete, and the types come back with their classes, attributes, days left and rare marks. On a server where nobody has a harvester or a listing, the harvester and market queries return no rows, so their counts and prices are *unverified* (what else is open is in [the proposal](../proposals/resources.md#11-questions)) |
| The news | Automated tests: the rules, headlines from an arc and a finished story on SQLite and PostgreSQL, names off, an edition sent to a made-up game that takes the verb and to one that does not, the data API. Not run against a live game: the game has no news script yet, and the News page has not had a person's review |
| The bridge's version (`hello`); a question in a window; a choice in a playable story; a place on the map; a waypoint; the login message | Automated tests against the made-up game, which answers the five verbs as the game's scripts do, and against one from before them (bridge 0): hello asked once and again after a restart, the sentence for a missing verb, a question answered, closed and timed out, a story that takes each branch and a service restart in the middle, a place added, checked, put back and removed, a waypoint given and undone, the login message parked for an agent and set by a person, the switch. The pages looked at in a browser with no game. **Not yet tried in a game**: the game's side is merged in the game's scripts and compiled, and no game has run it |
| The stop switch and login with an open story | Automated tests; driven in a browser; in game, see the note below the table |
| Names checked before a tool sends anything; what a character knows, and the eight questions | Automated tests: the lookups against a made-up container, every tool against the made-up game (refused with close names and nothing sent, a known name passed, tables that cannot be read), the awk programs run by hand against a checkout of the game's tables; the exam's grading with made-up replies. Not run against a live game. The eight questions and the three voice scenarios were put to Claude Haiku 5.5 once (#335): six of eight passed (one reply gave a number it did not know; one "I wouldn't know" the grading then missed, now a way of saying so), and the three scenarios passed |
| What a character knows of its world (#335): what everyone knows, the news for a scene's character, what happened here, the cache | Automated tests of the rules, of a placed character and a scene's character against the made-up game and a real store, of the Studio service's prompt and cache points, of the News page's numbers through the data API. One line measured on Claude Haiku 5.5 (the cache read on the second). Not yet in game |
| Approvals: a risky call parked, approved, refused, expired; the operator's own call; a role's policy | Automated tests of the rules, of the store on SQLite and PostgreSQL, of the data API, and of the tools against the made-up game. Not yet driven in a browser or in game |
| Support tickets: the rules, a plan as one approval, the support role's changes only through a plan, the Tickets pages | Automated tests of the rules, of the store on SQLite and PostgreSQL, of the data API and the pages' rules, and of the whole path against the made-up game through the support role's view (a lost quest item from the report to the closed record, a plan with credits refused, an unplanned call refused, a refused and an expired plan, a restart between every step). The pages driven in a browser against the service with no game: see the changelog. Not yet tried in the game with an agent and a player |
| Modes: each role's tools, limits, target rule and policy; old role names; the Agents page's settings | Automated tests of the rules, of the whole service over the made-up game (support, QA, game master, developer, a saved policy across a restart on SQLite), of the data API, of the routing of names, and of the page's rules. Run for real without a game: the service started with a support token and a token under an old name, called over MCP in each mode, and the Agents page driven in a browser (a policy and the test list saved, a protected name refused, both still there after a reload). Not yet tried in the game |

Played on a live server with a test character on 2026-12-16 (0.23.0 and 0.23.1):

- **A phase changes a town.** A test arc's first phase listed a named character who listens, three
  creatures that walk and can be fought, and a tent. Six seconds after the arc was started all
  three were in the game, a few metres from the test character in Theed.
- **Put back.** The creatures' keeper and the tent were destroyed behind the service's back; the
  next look, 56 seconds later, placed both again. A creature destroyed alone was back about 80
  seconds later, put there by its keeper.
- **A character an agent speaks through.** The test character spoke aloud next to the listening
  character. The agent, which had no turn running, was woken by the scene event and answered
  through her 11 seconds later.
- **Taken out.** When the phase was advanced, the game reported none of the three alive, and the
  square was as the game built it.
- **The clock, across a restart of the service.** A second test arc's first phase was 0.004 days
  long. The service was restarted 20 seconds before it was due; the phase ended in the second it
  was due, its tent left and the next phase's character arrived. The second phase ended on its
  count, and the arc was cancelled cleanly from the third.
- **The war score.** See spike 6 in [the proposal](../proposals/living-world.md), section 10: a
  town's patrol changed side when its region crossed from one side to the other.
- **A returning player.** The fourth dev session found that login with an open record woke an agent.
  The service had asked the bridge to emit `story returned` for any open story record. The service
  now restores playable steps by rule and starts no model turn for the login.
- **The stop switch** suspended the running test arc and left its world in place; resume
  continued it.

- **A restart of the whole game.** With nobody online the game was restarted. It answered again
  after its start, and 58 seconds later the service had placed the world changes again.
- **A character that answers by itself.** A named character was placed in Theed with a few
  sentences about who he is. The test character spoke to him three times in ordinary chat. Each
  time he answered in a speech bubble and in the chat window, 7 to 10 seconds later, in keeping
  with his description and with what had been said before; the model was a small one on the
  server's own graphics card. No agent was woken: the activity log has no call between the lines.
  The World page showed the conversation.

## 11. What is still open

The thinking behind the supporting service is in [platform.md](../proposals/platform.md), and
behind content written by people with an authoring AI in [studio.md](../proposals/studio.md).

Not built, from [rulesets-and-agents.md](../proposals/rulesets-and-agents.md) (issue #321): a
ruleset for the server, four agents in place of the modes on the pages, events with recorded
attendance, rehearsing a draft in game, an audit report, and a character that answers by itself
told the setting and what happened on its planet.

Not built, from the [proposal](../proposals/living-world.md):

- changing what the game's own town spawners spawn, named regions with their own rules;
- a scene put back by rule after a restart (today an agent is woken to do it);
- an arc run over days with players who are not its author.

The safe way to write a story that survives an absence is still to make every task something the
game can finish alone, and to keep scenes as the optional live layer on top.
