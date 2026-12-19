# Architecture

## Layers

```
 agent: the application's own (the Studio service's runner),     speaks MCP only
        or your coding agent (Claude Code, Codex)
        |
        v
 MCP server  (this repository, one instance per game server)
   shared core:  transport, token, tool and guide serving, documentation checks, stop guard
   one driver:   swg-source  |  core3
        |
        |  console, database client, server files, logs   (inside the server's containers)
        v
 game server
   SWG Source:  gm.gm_bridge (Java scripts)  ->  engine (C++)
   Core3:       Lua                          ->  engine (C++)
```

The MCP server never links against a game. It reaches the game the way an operator would: the
server console, a database session, the script and data files, the logs, all through the Docker
Engine socket.

MCP stays outside the game process for two reasons. A cluster runs one game server process per
planet and a console call lands on any of them, so no single process could host it. And an
endpoint inside the game would stop with the planet it is reporting on.

## The servers differ, so the drivers do

| | SWG Source (NGE, CU hybrid) | Core3 (Pre-CU) |
|---|---|---|
| Origin | The original server code | An emulator written from scratch |
| Scripting | Java, 1,953 native functions, embedded in each game server process | Lua |
| World storage | Oracle, the whole world | MariaDB for accounts and characters; an object database for the world |
| Processes | One game server per planet, plus central, connection, database, chat | One process |
| Game-master toolkit in the game | About 100 GM commands, about 300 console commands, QA tools | Admin commands and Lua |
| Content | Ground quests, collections, GCW, instances, space | Pre-CU professions and systems |

Nothing in the shared core assumes any row of this table.

## Shared core (`packages/`)

| Part | What it does |
|---|---|
| `core/mcp.ts` | Serves a driver's tools, resources and prompts over stdio or stateless Streamable HTTP with a bearer token; sends the driver's instructions on connect; marks `error:` results as errors |
| `core/tool.ts` | The tool, resource and prompt types every driver uses. A refusal is text starting `error: `, never a throw the client sees |
| `core/guides.ts` | Serves a driver's skills and system prompt as a guide tool, MCP resources and an MCP prompt |
| `core/tool-docs.ts` | A use case and examples per tool, appended to each description; the check that every example fits its schema; the generated reference page |
| `core/approvals.ts` | A risky action waits for a person: who a call stops for, and parking, approving, refusing and expiring it ([design](game-master.md#an-approval)) |
| `server-driver/` | The operations every driver offers: status, who is online, logs, find and read server files, SQL, save, backup, guarded restart |
| `docker-engine/` | The Docker Engine socket client (inspect, exec, logs, lifecycle), and a fake engine for tests |

The test for the core: one driver can be deleted without editing the other, and a tool can be
added to one driver without asking what the other engine would do.

## Drivers (`drivers/`)

A driver owns its whole game-master tool list, its tool descriptions and examples, its
instructions, and the meaning of its database tool. Two drivers give a tool the same name only
when it behaves the same.

### `swg-source`

Reaches the game four ways, in order of preference:

1. **Bridge verbs** ([protocol](gm-bridge-protocol.md)) for every change to a character and for
   reading a character's live state. Each verb reuses the call the game's own GM command or QA tool
   makes, and validates its arguments before the first call into the engine.
2. **Console commands the game already has**, a short read-only list.
3. **Read-only SQL** for what is stored and not live.
4. **Script and data source files on disk** for exploring: quest tables, item and creature
   catalogues, the script API. These are never opened inside the game process.

What the typed tools cover, against the game's own toolkit:

| Domain | Tools |
|---|---|
| A character's state | `inspect`, `inventory` |
| Items, credits, skills, experience, buffs | `grant`, `catalog`, `undo` |
| Health, movement, state | `player` (heal, revive, warp, clear buffs, revoke skills, kill, freeze, invulnerable) |
| Ground quests | `quest` |
| Faction and standing | `faction` |
| Badges and collections | `badge`, `collection` |
| Script variables on a character | `objvar` |
| Housing lots | `lots` |
| Creatures and NPCs | `spawn`, `undo` |
| Messages | `tell`, `broadcast` |
| Anything else, as a last resort | `eval` (the server must switch it on), `qatool` |
| Operations | `status`, `online`, `logs`, `console`, `sql`, `find`, `read`, `events`, `journal`, `backup`, `restart` |

Not covered: space quests, GCW rank, character names and veteran rewards.

A CU-hybrid server on the SWG Source engine uses this driver with its own configuration.

### `core3`

Lua against Core3's object model (`eval` for a snippet with its undo, `lua` for a
named function), its console, MariaDB, the agent's own Lua modules (`script`) and lasting
rule overrides (`override`). It has no typed tool per job: on Core3, Lua is the tool.

## One instance, one driver, plain tool names

An instance runs one driver and offers that driver's tools, so a tool's name carries nothing
about the kind of server: both drivers have a `status`, a `find` and an `eval`, and no instance
ever has two of them. Telling the tools of several servers apart is the host's work: it shows an
agent `<server name>__<tool>`.

The service's own parts are the same for every driver: the transport and the tokens, the activity
log in the store, and the data API (`packages/web/api.ts`). The web application is one
application. It asks `GET /api/tools` what this server has, and the answer is derived, not
written per driver (`packages/web/features.ts`):

| Feature | It is there when |
|---|---|
| `lore`, `arcs`, `world`, `news`, `stories`, `tickets`, `approvals`, `events` | The tool of that job exists (`lore`, `arc`, `world`, `news`, `story`, `ticket`, `approval`, `events`) |
| `studio` | `lore` and `draft` exist: the authoring agent reads the one and saves the other |
| `budgets` | `grant` exists: everything given is given by it |
| `characters` | `story` or `inspect` exists |
| `changes` | `undo` exists and the service can read the journal for the page |
| `modes`, `agents`, `map` | The service was given that part (roles, agents with tokens, the planets' maps) |

Each page of the navigation says which feature it needs (`apps/web/src/lib/nav.ts`); a page that
needs nothing (Now, Agent activity, Tools, Settings, Glossary) is on every server.

## Safety

- **Validation first.** A typed tool refuses a bad name or value before anything reaches the game.
  Many engine calls stop the whole process on bad input, which script code cannot catch; that is
  why typed tools exist and why running agent-written code is a last resort.
- **Journal on disk**, with what each change did and how to undo it.
- **Protected characters**, large grants, wide broadcasts, dangerous code, and stopping the server
  wait for a person. On `swg-source` the call is parked by the service and runs when a person
  approves it in the web application; no tool takes anyone's yes as an argument. The same holds
  for `core3` (issue #240).
- **Code that would stop a server is refused where it can be recognised**, for example a datatable
  call next to a file that is not a datatable.

## Guidance for agents

Three places, all of which travel with the server to any client:

1. **Server instructions**: the rules that span tools, sent when a client connects.
2. **Tool descriptions**: what each tool does, when to use it, worked examples.
3. **Tool results**: the next step, at the moment it matters ("player offline").

Skills cover what no single tool can say: the order of work across tools, how the game's data is
laid out, what to do when something breaks. A persona and an owner's preferences are a name's
prompt on the Agents page; `prompts/` holds a starting point for each kind of server.

## Tells

MCP is pull-only, so a tell from a player cannot wake an agent connected over it. The service reads
the game's tells itself and hands each to this application's runner, which answers it as a turn of
the name it was sent to ([a tell's way in](game-master.md#a-tells-way-in)). Who may use a name is
decided by the service, asking the game who the sender is. On Core3 the service long-polls the
game's agent inbox instead of following a file. No code here imports an agent host's SDK.

## Deployment

One container per game server, in that server's compose stack, from one image; the driver is
chosen with `SWG_MCP_DRIVER`. It needs the Docker socket, one HTTP port on a private network, a
bearer token, and a volume for the journal. Starting or updating it never needs a game restart.
