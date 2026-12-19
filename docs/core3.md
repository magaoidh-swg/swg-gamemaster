# The Core3 driver: settings, and what the game server must provide

The `core3` driver gives an agent game-master hands on a SWGEmu (Core3, Pre-CU) Star Wars
Galaxies server that runs in Docker. Run the service with `SWG_MCP_DRIVER=core3`
([mcp-server.md](mcp-server.md)); every tool is documented in [tools/core3.md](tools/core3.md).
Staff reach the agent in game through the fork's agent chat: this service reads it and its own
runner answers ([staff in game](#staff-in-game-tells-and-mail-answered-here)). Its MCP endpoint is
what that runner uses, and what a coding agent or another program may connect to for tools with a
Developer key.

The driver talks to the Docker Engine socket itself. It does not shell out to the `docker` CLI.

It is reusable by any Core3 operator. It has no account- or
character-specific behaviour: it never looks up, grants to or treats any
account or character differently, and every value that belongs to one
deployment (container names, paths inside the server image, the console
command, the Lua module) is a setting. Keys that name a deployment have no
default, and a tool that needs one refuses until it is set. The defaults that
remain are Core3 or upstream image conventions.

| Tool | What it does | Needs settings |
|------|--------------|--------------|
| `status` | Container state, image, restarts, whether the console has printed `READY`, and how many players are online. Read-only | nothing; reports what it can |
| `find` | Search the server's Lua scripts (templates, mobiles, skills, planets) for a string or regex. Read-only | `serverContainer` |
| `online` | Who is online, one player per line. Read-only | `serverContainer`, `onlineFile` |
| `logs` | The game server's container log since a time or span, optionally filtered. Read-only | `serverContainer` |
| `lua` | One named Lua function on the server console, and the log lines it produced | `serverContainer`, `consoleCommand` |
| `console` | One raw console line, and the log lines from the next 5 seconds | `serverContainer`, `consoleCommand` |
| `script` | The agent's own Lua modules: `list`, `cat`, `put`, `sync`, `rm` | `serverContainer`, `agentScriptsDir`; `put` and `sync` also `scriptsDir`; `put`, `sync` and `rm` also `consoleCommand` |
| `sql` | One query against the Core3 MariaDB database. Read-only unless `write`; a write waits for a person on the Approvals page, takes a backup first and is journalled | `databaseContainer`; a write also what `backup` needs |
| `read` | Read a server file with line numbers, or list a folder: `scripts/`, `doc/` (the Lua API reference), `conf/`, `docs/`. Secret files are refused. Read-only | `serverContainer` |
| `eval` | Run a Lua snippet on the live server and get its return values as JSON. Modes `read`, `change` (needs an undo snippet), `dangerous` and `destructive` (wait for a person, take a backup). Fork only | `serverContainer`, `consoleCommand`, `agentScriptsDir` |
| `undo` | Run the undo snippet of the newest journalled change, or of one by id | as `eval` |
| `journal` | The newest entries of the change journal. Read-only | `serverContainer`, `agentScriptsDir` |
| `override` | Lasting manager and config overrides on the agent volume (`managers/*.lua`, `config/config-gm.lua`): `list`, `cat`, `put`, `rm`. Checked before install; applied at the next restart | `serverContainer`, `agentScriptsDir` |
| `tell` | A system message to an online player, mail to an offline one. Fork only | as `eval` |
| `save` | Console `save`, waiting for the backup-finished line | `serverContainer`, `consoleCommand` |
| `backup` | Save, then tar the object databases and dump MariaDB into `<backupsDir>/<time>-<label>/` | `serverContainer`, `databaseContainer`, `consoleCommand`, `backupsDir` |
| `restart` | The game server container, with a guard on stopping it; stop and restart wait for a person | `serverContainer`; stopping a running server also `onlineFile` |
| `inspect` | Where a character is (planet, position, outdoors or inside), their level, credits, HAM. Typed: the service writes the Lua. Read-only | as `eval` |
| `player` | `warp` a character on the planet they are on, or `revive` them. Typed | as `eval` |
| `grant` | Credits, or items whose template the scripts define, held to the cap, the bulk count and the budgets and recorded on the Given page. Typed | as `eval` |
| `spawn` | Creatures the mobile scripts name on a ring around a character (`place`), kept under that character's tag (`list`), and removed (`clear`). Typed | as `eval` |
| `approval` | How the caller's parked calls stand. Read-only | the store |

A missing key is refused before any Docker call, with the key named:

```text
error: consoleCommand is not set (the command run in the server container to send one console line); set it in the server's configuration
```

## Settings

The JSON file named by `SWG_MCP_CONFIG`. No secrets. The Docker socket is ambient
authority; there is no password in the settings.

| Key | Default | |
|-----|---------|---|
| `serverContainer` | none | Docker container of the Core3 game server |
| `databaseContainer` | none | MariaDB container. `sql` and `backup` run `mariadb` / `mariadb-dump` inside it |
| `consoleCommand` | none | Command run in the server container to send one line to the Core3 console. A string is one executable; an array is an argv. The console line is appended as the last argument |
| `onlineFile` | none | The online-players JSON file, relative to `coreDir` unless absolute. Core3 writes `log/who.json` |
| `agentScriptsDir` | none | Directory inside the server container that `script` installs modules into |
| `backupsDir` | none | Directory inside the server container that `backup` writes into |
| `scriptsDir` | none | Directory the service reads the agent's modules from, a directory the service can read, such as a mounted volume |
| `defaultLuaModule` | none (optional) | Lua module a bare `lua` name is prefixed with. Unset: `lua` requires `Module:function` |
| `coreDir` | `/core3/bin` | Core3's run directory in the server container: `databases/`, `scripts/`, `log/` |
| `databaseName` | `swgemu` | Core3's MariaDB database |
| `dbPasswordEnv` | `MARIADB_ROOT_PASSWORD` | Variable in the database container holding the root password (the official `mariadb` image's) |
| `luaCheck` | `luac5.3` | Lua compiler in the server container, run with `-p` before a module is installed |
| `luaApiDir` | none (optional) | Directory of a generated Lua API reference in the server container (`globals.json`, `index.json`, `classes/`). Turns on the warnings of the [pre-install check](#pre-install-check) |
| `docsDir` | `/core3/docs` | The server's documentation in the server container, read by `read docs/...` |
| `evalDir` | `/tmp/gm-eval` | Scratch directory in the server container for `eval` snippets and results |
| `protectedCharacters` | none | Character first names `eval` may only read unless `allow_protected` is set (which waits for a person); a typed tool's change to one waits for a person |
| `approvalPolicy` | each mode's own (`risky`) | One policy for every mode, or one per mode (`{"default": "risky", "developer": "none"}`). A person's choice wins: on the Agents page for the Game master (id `staff`), on Connect a coding agent for the Developer key. Only the developer may be set to `none` |
| `approvalHours` | `24` | How long a parked call waits for a person, for every mode or per mode |
| `creditsCap` | `10000` | Credits one `grant` gives before it waits for a person |
| `bulkCount` | `5` | Objects one `grant` gives before it is a bulk grant that waits for a person |
| `budgetCharacterDay` | `100000` | Credits' worth one character is given in a UTC day before a gift waits for a person (an item counts 1,000) |
| `budgetAgentDay` | `300000` | Credits' worth one agent gives in a UTC day before a gift waits for a person |
| `tellIntake` | `off` | Whether this service reads the game's agent inbox and answers it: `off` or `on` (`record` and `answer-refusals`, its values from before, are read as `on`). On only when nothing else reads the same inbox: it is one queue |
| `agentChatName` | `GM` | The agent's name in game (`Core3.AgentChat.Name`), offered on the Agents page |
| `chatUrl` | none | The game's REST server, e.g. `https://game:44443`. Its key (`Core3.RESTServer.APIToken`) is `SWG_MCP_CHAT_TOKEN`, or the file `SWG_MCP_CHAT_TOKEN_FILE` |
| `chatCaFile` | none | A PEM file trusted for the REST server's certificate |
| `chatInsecure` | `false` | Do not check the REST server's certificate: a server on the same private network only |
| `luaInterpreter` | `lua5.3` | Lua in the server container; `override` runs `config/config-gm.lua` on an empty `Core3` table before installing it |
| `socketPath` | `/var/run/docker.sock` | Engine socket visible to the service |
| `requestTimeoutMs` | `120000` | One Docker API call. Tar (900 s), the dump (300 s) and stop/restart (330 s) have their own |
| `luaWaitMs` | `15000` | How long `lua` waits for a result line |
| `pollIntervalMs` | `500` | Pause between log polls |

A full example, with neutral names:

```json
{
  "serverContainer": "core3",
  "databaseContainer": "core3-db",
  "consoleCommand": "send-console",
  "onlineFile": "log/who.json",
  "agentScriptsDir": "/core3/bin/scripts/custom_scripts/agent",
  "backupsDir": "/backups",
  "scriptsDir": "/state/scripts",
  "defaultLuaModule": "GmAgent",
  "coreDir": "/core3/bin",
  "databaseName": "swgemu",
  "dbPasswordEnv": "MARIADB_ROOT_PASSWORD",
  "luaCheck": "luac5.3",
  "luaApiDir": "/core3/bin/doc/lua-api"
}
```

`consoleCommand` may also be an argv, such as `["sh", "/opt/core3/console.sh"]`.
`defaultLuaModule` and `luaApiDir` are optional; the last five keys are shown with
their defaults.

## What the server image must provide

The driver only runs commands inside your containers (`docker exec`) and reads
their logs. Your server image and compose file supply the rest:

- **A console command** (`consoleCommand`). An executable in the server
  container that takes one console line as its last argument and writes it to
  the running Core3 console (for example through a FIFO the entrypoint feeds to
  core3's stdin), then exits 0. Output is not read from it: the driver reads the
  container log afterwards, so the console's output must reach the container's
  stdout or stderr.
- **A `READY` line.** Core3 prints `READY` on its own line when the server is
  up; `status` and `restart` look for it in the container log.
- **The online file** (`onlineFile`). A JSON file the server rewrites
  periodically. Core3's `PlayerManager` writes `log/who.json`; make sure your
  build or a screenplay writes it regularly (every 15 s or so). The driver
  reads:

  ```json
  {
    "countPlayers": 1,
    "uptime_secs": 90,
    "clients": [
      {
        "firstName": "Han",
        "accountID": 7,
        "admin_level": 15,
        "zone": "tatooine",
        "worldPositionX": 1.5,
        "worldPositionY": -2,
        "ip": "10.0.0.8",
        "sessionSeconds": 42
      }
    ]
  }
  ```

  `clients` must be an array; a file without it counts as unreadable. Only
  `firstName` is needed for the restart guard; the other fields are printed as
  they are.
- **The agent scripts dir** (`agentScriptsDir`). A writable directory inside
  the server container, normally under `<coreDir>/scripts/` and a volume or
  bind mount so it survives a rebuild. `script` writes modules there and
  regenerates `init.lua`, which `includeFile`s every other module. The driver
  computes the `includeFile` path relative to `<coreDir>/scripts/screenplays`,
  as Core3 does; for `/core3/bin/scripts/custom_scripts/agent` that is
  `../custom_scripts/agent/<file>`. Your screenplays must include that
  `init.lua` once, for example from `custom_scripts/screenplays/screenplays.lua`:

  ```lua
  includeFile("../custom_scripts/agent/init.lua")
  ```

  `script` then runs the console `reloadscreenplays`; no restart.
- **The backups dir** (`backupsDir`). A writable directory inside the server
  container, mounted as a volume so backups outlive the container. The world
  is tarred from `<coreDir>/databases`, and the dump is piped in from the
  database container.
- **Shell tools in the server container:** `sh`, `cat`, `ls`, `mv`, `rm`,
  `mkdir`, GNU `tar` and `gzip`, `du`, `sort`, `head`, `xargs`, and `luac`
  (`luaCheck`, `luac5.3` by default) for the syntax check.
- **The database container** has `mariadb` and `mariadb-dump`, and the root
  password in `dbPasswordEnv`. The official `mariadb` image does.
- **A graceful stop.** `restart` stops with a 300 s grace. The server
  image should turn the stop signal into a world save and clean shutdown (for
  example the console `shutdown 0`). Optionally, a log line containing
  `waiting for TRE files` makes `restart` give up on `READY` after 90 s.

## Tools

### status, online

`status`:

```text
core3: running since 2026-12-11T00:00:00.123456789Z, 2 restarts
  image ghcr.example/core3:1
core3-db: running
  console: READY
  online: 1 player(s), uptime 2 min
```

An unset container is shown as `game server: not configured (set config
serverContainer)` or `database: not configured (set config databaseContainer)`,
and an unset `onlineFile` as `online: unknown (set config onlineFile)`.

`online` prints one line per player. An empty server is the single line
`nobody online`.

```text
Han  account=7 admin=15  tatooine x=1.5 y=-2  ip=10.0.0.8  session=42s
```

### find

Searches `<coreDir>/scripts` inside the server container with
`grep -rnI`, run as an argument list (no shell). `pattern` is a fixed string,
or a POSIX extended regex with `regex: true`. `path` narrows it to a file or
folder under `scripts/` (relative, no `..`). Returns at most `max` lines
(default 50), each `<file under scripts/>:<line>: <trimmed text>`, then how
many more there were. A pattern or path with a newline is refused.

```text
object/weapon/ranged/rifle/rifle_t21.lua:136: ObjectTemplates:addTemplate(object_weapon_ranged_rifle_rifle_t21, "object/weapon/ranged/rifle/rifle_t21.iff")
```

No match is `(no match for "<pattern>" under scripts/<path>)`.

### logs

`since` is a duration (`10m`, `1h30m`, `45s`), a Unix time, or an ISO time;
default `10m`. `tail` keeps the last N lines (default 200). `grep` is a
case-insensitive regular expression. An empty result is `(nothing)`.

The Engine API takes only a Unix time for `since`, so the driver turns a
duration into a time itself, as the `docker` CLI does.

### lua

`name` and optional `args` (strings). The console line is
`runLuaFunction <Module:function>:<arg>:<arg>...`.

- With `defaultLuaModule` set (say `GmAgent`), `ping` becomes
  `runLuaFunction GmAgent:ping`, and a name with a colon is used as-is.
- Without it, `name` must be `Module:function`; a bare name is refused before
  any Docker call.

```text
[GmAgent] pong
runLuaFunction GmAgent:ping result=ok
```

Limits:

- An argument that contains `:` is rejected. The console uses `:` as the separator.
- The command is one line. Newlines are rejected.
- The driver waits up to `luaWaitMs` (default 15 seconds), polling the container
  log every `pollIntervalMs` (default 500ms). It stops early when a line matches
  `runLuaFunction ... result=`, `Failed to runLuaFunction`,
  `Exception in runLuaFunction`, or `Usage: runLuaFunction`.
- It returns lines matching `[<defaultLuaModule>]` (when set), `runLuaFunction`,
  `Lua`, `lua`, `ERROR`, or `error`. If none match, it returns every log line
  since the call. If nothing arrived, it says so.
- Lines containing `Failed to runLuaFunction` or `Exception in runLuaFunction`
  mean the call failed.

### console

`command` is the console line (it may contain spaces); optional `args` are
appended with spaces. Returns every log line printed within 5 seconds. Try
`help`.

- One line: newlines are rejected, as in `lua`.
- An argument containing whitespace is rejected, because the console splits on
  spaces.
- `shutdown` is refused. Stopping the server goes through `restart`, which
  has the guard.

### script

The agent's own Lua lives in `scriptsDir` (read by the service) and is
installed into the server at `agentScriptsDir`.

- `list`: the `.lua` files installed on the server.
- `cat <name.lua>`: one installed file.
- `put <name.lua>`: install `scripts/<name.lua>`. The [pre-install
  check](#pre-install-check) runs first, then `<luaCheck> -p` inside the
  server; a refusal or a syntax error installs nothing. Then
  `init.lua` is regenerated to include every other module, and the console
  runs `reloadscreenplays`. No restart.
- `sync`: make the server match `scripts/`. Installs every module, removes any
  that `scripts/` no longer has, regenerates `init.lua`, reloads. Modules the
  check refuses or that fail the syntax check are skipped (the copy already on
  the server stays), reported, and listed as `NOT installed`; the others
  install.
- `rm <name.lua>`: remove one from the server and reload. It warns if
  `scripts/<name.lua>` still exists, since the next `sync` would reinstall it.

Names are letters, digits, `_` and `-`, ending `.lua`. `init.lua` is generated
and cannot be put or removed.

### Pre-install check

`put` and `sync` scan each module before anything is written to the server.
The scan drops comments and strings (including long strings `[[...]]`) and
then looks at calls. It is a token scan, not a Lua parser.

- **Destructive calls are refused.** A method call `:destroyObjectFromDatabase(`
  or `:destroyBuilding(`, and with `luaApiDir` set any class method the
  reference marks `destroys_database_rows` and any marked global whose name is a
  delete (`destroy…` or `delete…`), stops the install unless the module has a
  line of its own reading `-- precu: allow-destructive`. Other marked globals,
  such as `giveItem`, which only deletes the new item when a transfer fails, get
  a warning instead. The refusal names each call with its line:

  ```text
  error: Wipe.lua: destroys database rows (line 3 :destroyObjectFromDatabase()), NOT installed. If that is intended, add the line "-- precu: allow-destructive" to the script and put it again.
  ```

  The reference marks some functions that only destroy rows on a failure path
  (`giveItem` deletes the new item when the transfer fails), so modules that
  hand out items need the line too.
- **Warnings, with `luaApiDir` set.** The install goes ahead; the warnings come
  before the install line in the tool's output:

  ```text
  Ev.lua:3: warning: spawnMobile() takes 8 or 9 arguments; this call passes 2 arguments
  Ev.lua:4: warning: helperFromElsewhere() is not a server global; fine if another screenplay defines it
  installed Ev.lua (101 bytes, syntax OK)
  ```

  - *Not a server global:* a bare call `name(` to something the module does
    not define (`function name`, `local function name`, `local name`,
    `name = ...`, parameters and loop variables), that is not a Lua builtin,
    not a wrapper constructor (`CreatureObject`, `LuaCreatureObject`, one per
    class in `index.json`), and not in `globals.json`. Helpers that other
    screenplays define are the expected false positive.
  - *Argument count:* a call to a reference global whose number of top-level
    arguments is not one of its `signatures[].count`, unless the reference
    says `arguments_uncertain`. When the last argument is a call or `...`,
    Lua may pass more, so only a count below every signature is reported.

The reference is read from the server container with `docker exec cat`
(`globals.json`, `index.json`, and the `classes/*.json` that mark a method
destructive), cached in the service, and read again after 10 minutes.
If it cannot be read, the output says so and only the destructive-method scan
runs. Upstream Core3 does not generate a reference; the magaoidh-swg Core3
image has one at `/core3/bin/doc/lua-api`.

### sql

Read-only by default: one `SELECT`, `SHOW`, `DESCRIBE`, `EXPLAIN` or `WITH`
statement, with no second statement. Anything else is refused unless the call
sets `write: true`. Such a write waits for a person on the Approvals page; once approved, a full
`backup` runs first (refused if incomplete) and the query is journalled.

Runs `mariadb -u root -p"$<dbPasswordEnv>" --table <databaseName>` inside the
database container, with the query on stdin (a trailing `;` is added). The
password is the container's own environment variable; the driver never holds
it. Returns the table output, `(ok, no rows)`, or MariaDB's error followed by
`(mariadb exited N)`.

### Game master: read, eval, undo, journal, override, tell

The agent reads the game instead of being given a tool per action, and changes it
with Lua that comes back with real results.

- `read` runs `cat` or `ls` in the server container on a path under `scripts/`,
  `doc/` or `conf/` (in `coreDir`) or `docs/` (`docsDir`). `..`, absolute paths,
  `config-local.lua`, `rest/`, keys and `.env` are refused. At most 400 numbered
  lines a call.
- `eval` writes the snippet to `<evalDir>/<id>.lua` and sends
  `runLuaFunction GameMaster:eval:<id>:<options>` on the console. The fork's
  `GameMaster:eval` runs it in the GameMaster sandbox (budgets, checked
  wrappers, no `os`, `io` or `debug`, an instruction limit) and writes
  `<id>.json`: `{ok, mode, results, output}`. Pointers come back as object
  descriptions. Helpers in the snippet: `inspect`, `find`, `datatable`, `str`.
  - `read` refuses every state-changing method and global.
  - `change` needs an `undo` snippet.
  - `dangerous` (adds `os`, `io`) and `destructive` (database deletes) wait for
    a person on the Approvals page, and take a full backup first once approved.
  - `protectedCharacters` can only be read unless `allow_protected` is set, which
    waits for a person.
- Every non-read eval, undo, override, SQL write and tell is appended to
  `<agentScriptsDir>/journal/journal.jsonl`. `journal` reads it; `undo`
  runs the undo snippet of the newest change that has not been undone.
- `override` keeps lasting files on the agent volume:
  `managers/<file>.lua` (loaded by the fork after the stock manager config and the
  server profile) and `config/config-gm.lua` (appended to `config-local.lua` by the
  magaoidh-swg image). Each is syntax-checked with `luaCheck`; the config file is
  also run on an empty `Core3` table with `luaInterpreter`, since one bad line
  drops the whole of `config-local.lua`. They apply at the next restart.
- `tell` calls `GameMaster:_tell` through `eval`.
- A fork built before the module took the name `GameMaster` has it as `DungeonMaster`. When
  the console answers `Failed to runLuaFunction GameMaster:eval: not defined`, the driver calls
  the older name once and keeps it until the service restarts.

The server also reports events to the agent (logins, logouts, badges, deaths,
help tickets, city landings, and a turn every two hours) as AgentChat messages
from `Server`. That is the fork's `gm_events` screenplay and `CreateTicketMessageCallback`,
not this driver; what this service does with them is under
[the game's events, as turns](#the-games-events-as-turns).

### save

Console `save`, then waits up to 120 seconds for `backup finished` or
`master transaction commited`. Returns the last `ObjectManager` /
`ObjectBroker` lines, or says no completion line arrived.

### backup

Optional `label` (letters, digits, `_`, `-`, up to 40). Takes one backup into
`<backupsDir>/<ISO time>-<label>/`:

1. Console `save`, as `save`.
2. `world.tgz`: `tar czf` of `<coreDir>/databases`, leaving out `__db.*`
   (the Berkeley DB region files, rewritten constantly while core3 runs and
   rebuilt on start). Tar exit 1 ("file changed as we read it") is a warning
   as long as `gzip -t` reads the archive to the end; otherwise, or on any
   other exit, the part is `FAILED`.
3. `<databaseName>.sql`: `mariadb-dump --single-transaction <databaseName>`,
   run inside the database container. Always taken, whatever step 2 did.

Each part is reported on its own line. A backup with no failed part is
complete: older backups are pruned to the newest 10, and it satisfies
`restart`. An incomplete backup prunes nothing and does not count.

```text
backup /backups/2026-12-12T10-00-00-before-patch
  save: [ObjectManager] backup finished
  world.tgz: ok, with a warning (tar exit 1, files changed while read): tar: databases/x.db: file changed as we read it
  swgemu.sql: ok (183402 bytes)

1.2G	/backups/2026-12-12T10-00-00-before-patch
...
backup complete; newest 10 kept
```

### restart

`action` is `stop`, `start`, or `restart`. Stop is graceful, with a 300 second
grace (see [What the server image must provide](#what-the-server-image-must-provide)).
`start` and `restart` wait up to 10 minutes for the `READY` line, and give up
early if the server is still waiting for TRE files after 90 seconds.

`stop` and `restart` wait for a person on the Approvals page. Once approved, stopping or
restarting a **running** server is still refused unless:

- `onlineFile` is set, readable, and lists nobody online, and
- `backup` took a complete backup less than 15 minutes ago.

The backup record is held in memory by the service, so after the
service restarts a fresh `backup` is needed. `start`, and any action on a
server that is not running, has no guard.

## Guides

The driver serves guides (`skills/core3/<name>/SKILL.md`) through its `guide` tool and as MCP
resources. An agent reads one only when a request calls for it. They use only this driver's
tools, and each says which
server-side Lua it relies on: Core3 itself, the `GameMaster` module (in the
magaoidh-swg Core3 fork only), the fork's companions, or an optional operator
GM library. None names an account, character, server or deployment.

| Guide | Covers | Relies on |
|---|---|---|
| `find-a-template` | Finding object, weapon, armour, deed and creature templates with `find`, and checking a name before use | Core3 scripts |
| `grant-skills` | Skill box names, prerequisites, skill points, the Force-sensitive and Jedi trees; granting with `awardSkill` and checking with `hasSkill` | Core3 |
| `gear-a-character` | `giveItem` into an inventory, credits, exact weapon and armour stats, equipping, certifications | Core3; stat setters from the fork |
| `teleport-and-locations` | `switchZone` / `teleport`, coordinates, travel points and regions from the planet scripts, cells | Core3 |
| `spawn-an-encounter` | Spawning, moving, patrol, attack, speech, timed steps and cleanup | `GameMaster` when loaded; Core3 `spawnMobile` otherwise |
| `companions` | Calling, radial, voice orders, mounts, equipping and training companions; inspecting them | The fork's companion system only |
| `scripts-and-safety` | Writing, installing and calling the agent's own Lua module; backups, restarts, and not acting on players unasked | Core3 |
| `server-events` | The GCW city landing (Darth Vader or Leia Organa): cities, starting one, the schedule | Core3; `ServerProfile:cityLanding` in the fork |
| `game-master` | Reading the game with `read` and `eval` read mode; changing it with undo, overrides and the journal; tiers and confirmations; server events | The fork: `GameMaster:eval`, `gm_events` |

## Modes and approvals on a Core3 server

Two modes (`drivers/core3/roles.ts`), with the same machinery as every driver
(`packages/core/roles.ts`, `modes.ts`, `mode-approvals.ts`):

- **Developer**: the main token, `SWG_MCP_TOKEN`, and a Developer agent's key. Every tool, code
  and the database included. Its risky calls wait for a person on the Approvals page: a
  dangerous or destructive eval, `allow_protected`, a database write, an override, stop and
  restart, a gift over the cap or a budget. No tool takes an argument that says the owner agreed.
  Its policy is `risky`; the owner may set it to ask nobody (`none`) on Connect a coding agent.
- **Staff**: the server's team asking in game for themselves. Typed tools only (`inspect`,
  `player`, `grant`, `spawn` and the reads `status`, `find`, `read`, `journal`, `approval`,
  `guide`), whose Lua the service writes over the fork's game master module. It never holds
  `eval`, `lua`, `console`, `sql`, `script`, `override`, `backup` or `restart`. It changes only
  the character of the one who asked, in a turn of this application's runner (the turn's token
  names them); from anywhere else it changes nothing. Its policy is `risky` and it cannot ask
  nobody: the cap, the bulk count, the budgets and the protected characters wait for a person.
  It is the only mode the runner may answer a name with.

### Staff in game: tells and mail answered here

With `tellIntake` on, `chatUrl` and the chat key set, this service long-polls the game's agent
inbox. Each staff tell or mail to the agent's name is kept on the Tells page and routed by the
Agents page. A tell to a name bound to the staff mode becomes a turn of the
runner: the Studio service's runner (which signs in with `SWG_MCP_RUNNER_KEY`, or `SWG_MCP_TOKEN_AUTHOR` while none is set, as on every driver)
claims it, the model gets the staff mode's tools for the one who asked, and the answer goes
back through the reply endpoint. The Turns page shows each turn. The game's own events (from
`Server`) start turns only as the next section says.

### The game's events, as turns

The same inbox carries the game's own events (issue #264), one line each from `Server`, only while
this service polls (`drivers/core3/events.ts` reads them):

| The game's line | On the Agents page | A turn when |
|---|---|---|
| `event login: Ann logged in at …` | "A login, with something open" | Ann has something open with the name: an approval still waiting that one of its turns asked for her, or a help ticket she filed in the last three days. At most one in twelve hours |
| `event death: Ann was killed by …` | "A death" | always |
| `event badge: Ann earned badge …` | "A badge" | always |
| `event ticket: Ann filed a help ticket: …` | "A help ticket" | always; the turn reads the ticket's text |
| `event logout`, `event landing`, `event dm_turn` | not offered | never: nothing to do for one who left, and a landing and the game master's turn name no character, while the staff mode acts for one |

A name answered here starts turns from the kinds ticked on its form, and none by default. Each event
starts at most one turn, of kind `game`, quiet (its answer is a note on the Turns page), in the
lane of the character it names, of the first name in name order that ticked its kind and that
**takes a tell from that character**: its access, with the admin level the game's online file
(`onlineFile`) reports for them. A name for the game's admins starts nothing for a player who is not
one, because the staff mode gives what it is asked to the one it acts for. And only while the staff
agent is on, inside the name's turns a day started by events, its tokens and its cents. An event
older than ten minutes, or read again (the inbox's place is saved after each message, and a turn's
source is the message's time and number), starts nothing.

To switch it on, with nothing read twice (the inbox is one queue: nothing else may poll it):

1. Make sure nothing else polls the game's agent inbox.
2. Settings page: the job "Answering a player in game" has its model and key. The Studio service runs
   beside this service with the same `SWG_MCP_RUNNER_KEY` (its `STUDIO_RUNNER_KEY`) and `SWG_MCP_TOKEN_AUTHOR`.
   It is the only job this driver has: the Studio service asks this service (`GET /runner/jobs`), lists only
   that job on the Settings page with a sentence for the others, and connects no authoring agent
   (this driver has no author mode). Its log says so in one line at start.
3. This service: `tellIntake` `on`, `chatUrl`, `SWG_MCP_CHAT_TOKEN`; restart it.
4. Agents page, the Game master's tab (the mode `staff`, called the Sandbox until #510): the agent's name, access staff (the admin level the
   game's `MinAdminLevel` lets through, or higher). The Game master switched on, and Rules letting the
   team ask for themselves ("What a player may ask for themselves": everyone under Personal and Testing, or the team under Custom).
5. Turns page: a staff member's next tell shows a turn.

**A warp to another planet** is `player action=warp planet=<planet>` (the fork's `GameMaster:_move`
with `zone`, magaoidh-swg/swgemu-Core3#118). The tool asks the server first with a dry run, which
moves nobody: a planet the server has not loaded is refused (`zone_not_loaded`), and so is a server
whose module is older than the zone argument, whether it refuses the field (`bad_argument`) or
ignores it and answers for the planet the character is on: "this server cannot move between
planets", and nothing is sent after the dry run. A warp on the character's own planet is the call
it always was. Space zones are not offered ([note](knowledge/an-older-core3-module-ignores-a-new-field.md)).

## The web application on a Core3 server

The same web application, showing what this driver's tools and parts make possible: the Now page
(the server, who is online, the latest calls), **Agent activity** (every call an agent or the
operator made), **Approvals** (the parked calls, decided by a person), **Given** (every gift, and
the budgets), **Modes** (the developer and staff modes, their policies), **Agents** (one for each
mode, with its switch and keys), **Characters**, **Tools** (each tool explained, and run from the
page when the operator's actions are on), Settings and the Glossary. Server lore, the
Writers' room, arcs, stories and tickets are not shown: this driver has no tools for them. The tools
that run code on the game server or stop it (`eval`, `lua`, `console`, `script`, `override`,
`restart`) are not run from the page; they stay with an agent that holds the token, and its
risky calls wait on the Approvals page.

The activity log, the approvals, the modes' settings, the agents and the gifts are kept in the
service's store: `SWG_MCP_DATABASE_URL` (PostgreSQL), or
`stories.db` under `SWG_MCP_STATE_DIR`, or in memory when neither is set. The data API is
switched on as for every driver ([mcp-server.md](mcp-server.md)).

## How the socket calls map onto the docker CLI

| docker CLI | This driver |
|------------|-------------|
| `docker inspect` | `GET /v1.41/containers/<name>/json` |
| `docker logs --timestamps --since` | `GET /v1.41/containers/<name>/logs`, then a timestamp filter |
| `docker exec [-i] <container> <cmd>` | exec create, hijacked exec start (stdin written, then half-closed, for `-i`), exec inspect for the exit code |
| `docker start` / `stop -t 300` / `restart -t 300` | `POST /v1.41/containers/<name>/start`, `stop?t=300`, `restart?t=300`; 304 means already in that state |

Assumptions: the daemon accepts API v1.41; log and exec streams use the 8-byte
multiplexed framing; the daemon closes an exec's stdin when the client
half-closes the hijacked connection.
