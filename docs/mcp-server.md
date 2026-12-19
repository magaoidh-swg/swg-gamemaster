# Running the MCP server

One instance serves one game server: it runs one driver and offers that driver's tools and no
others. A second game server gets a second instance. The image holds both drivers;
`SWG_MCP_DRIVER` picks one.

| Driver | For | Tool reference |
|---|---|---|
| `swg-source` | SWG Source servers (NGE, and a CU hybrid on the same engine) | [tools/swg-source.md](tools/swg-source.md) |
| `core3` | Core3 servers (SWGEmu, Pre-CU) | [tools/core3.md](tools/core3.md) |

## What it needs

- **The Docker socket** of the host that runs the game server's containers. The driver runs the
  server console, the script compiler and the database client inside them. That is host-level
  access: give the token only to agents you would give a shell on that host.
- **SWG Source only:** the GM bridge scripts on the game server
  ([protocol](design/gm-bridge-protocol.md)). Without them the read-only tools work and the
  game-master tools answer that the bridge is not deployed.
- **Core3 only:** the game-master Lua modules installed on the server (`script` installs them),
  and a console command the server image provides.

## Run: SWG Source

```bash
docker run -d --name swg-gamemaster \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v swg-gamemaster-state:/state \
  -e SWG_MCP_DRIVER=swg-source \
  -e SWG_MCP_TOKEN_FILE=/run/secrets/token -v /path/to/token:/run/secrets/token:ro \
  -e SWG_MCP_SERVER_CONTAINER=<cluster container> \
  -e SWG_MCP_DATABASE_CONTAINER=<oracle container> \
  -e SWG_MCP_DB_CONNECT='<user>/<password>@localhost/FREEPDB1' \
  -p 8080:8080 ghcr.io/magaoidh-swg/swg-gamemaster:latest
```

## Run: Core3

```bash
docker run -d --name swg-gamemaster \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /path/to/mcp.json:/config/mcp.json:ro \
  -v /path/to/agent-lua:/scripts \
  -e SWG_MCP_DRIVER=core3 \
  -e SWG_MCP_TOKEN_FILE=/run/secrets/token -v /path/to/token:/run/secrets/token:ro \
  -e SWG_MCP_SERVER_CONTAINER=<core3 container> \
  -e SWG_MCP_DATABASE_CONTAINER=<mariadb container> \
  -e SWG_MCP_CONFIG=/config/mcp.json \
  -p 8080:8080 ghcr.io/magaoidh-swg/swg-gamemaster:latest
```

Core3 has no defaults for the values that name a deployment; a tool that needs one refuses until
it is set. `mcp.json`:

```json
{
  "scriptsDir": "/scripts",
  "consoleCommand": ["core3-console"],
  "onlineFile": "log/who.json",
  "agentScriptsDir": "/core3/bin/scripts/custom_scripts/dm",
  "backupsDir": "/backups",
  "defaultLuaModule": "SwgAgent",
  "protectedCharacters": []
}
```

Use the paths and the console command of your own server image. Every setting, and what the
server image must provide: [core3.md](core3.md).

## Without a container

`bun install --frozen-lockfile && bun run build`, then `bun dist/<driver>-mcp.mjs` (HTTP) or
`bun dist/<driver>-mcp.mjs --stdio`. Bun 1.4.5 is what the image and the tests run on; the built file
also runs on Node 22.13 or newer (`node dist/<driver>-mcp.mjs`), which the tests no longer cover.

## Settings

| Variable | Default | |
|---|---|---|
| `SWG_MCP_DRIVER` | `swg-source` | `swg-source` or `core3` |
| `SWG_MCP_PORT`, `SWG_MCP_HOST` | `8080`, `0.0.0.0` | Where HTTP listens |
| `SWG_MCP_TOKEN` or `SWG_MCP_TOKEN_FILE` | none, required for HTTP | The developer's bearer token (every tool), at least 24 characters. The other modes each have their own: [Modes](#modes) |
| `SWG_MCP_SERVER_CONTAINER`, `SWG_MCP_DATABASE_CONTAINER` | none | The game server and database containers |
| `SWG_MCP_DB_CONNECT` | none | `swg-source`: the sqlplus connect string inside the database container |
| `SWG_MCP_STATE_DIR` | `/state` in the image | `swg-source`: where the journal is kept, so undo survives a restart. Mount a volume there |
| `SWG_MCP_CONFIG` | none | A JSON file with every other setting |

Settings in the JSON file:

| Driver | Keys |
|---|---|
| `swg-source` | `protectedCharacters`, `staffCharacters`, `testCharacters` (who the QA mode may change, until a list is saved on the Rules page), `agentChatName`, `chatNames` (every name the game's chat server writes tells for, a list or one comma-separated line; default `agentChatName` alone), `setting` (what is particular about this server's world, shown with every situation report), `storyFile` (the store as a SQLite file; `SWG_MCP_STATE_DIR` sets it to `stories.db` in that folder), `databaseUrl` (the store on PostgreSQL instead; `SWG_MCP_DATABASE_URL` sets it), `newsNames` (false: the news describes characters instead of naming them, until the News page's switch is used; default true), `creditsCap`, `bulkCount`, `budgetCharacterDay`, `budgetAgentDay`, `budgetArc` (see Budgets below), `resultWaitMs`, `readRoots`, `evalKeep`, `approvalPolicy`, `approvalHours` (see Approvals below), `resourceMinutes`, `resourceTimeScale` (see The resource report below), `swgMainDir`, `eventsFile`, `inboxFile` (where the game's chat server writes tells to the agent's name; default `exe/linux/logs/agent-inbox.jsonl`), `tellIntake` (what the service does with that file: `off` does not read it, `on` keeps every tell, routes it by the Agents page and answers it with this application's own agent ([a turn of the runner](design/game-master.md#a-turn-of-the-runner); the runner signs in to `/runner` with `SWG_MCP_RUNNER_KEY`, or `SWG_MCP_TOKEN_AUTHOR` while none is set), and tells a refused sender why, once in ten minutes; default `on`; `record` and `answer-refusals`, its values from before, are read as `on`; see [a tell's way in](design/game-master.md#a-tells-way-in)) (all of `resolveSettings` in `drivers/swg-source/tools.ts`) |
| `core3` | `scriptsDir`, `consoleCommand`, `onlineFile`, `agentScriptsDir`, `backupsDir`, `defaultLuaModule`, `protectedCharacters`, `coreDir`, `databaseName`, `luaApiDir`, `docsDir` (all of `resolveSettings` in `drivers/core3/tools.ts`) |

### The ruleset

What the server allows at all, for everyone, by the kind of server: Official, Personal, Testing or Custom
([design](design/game-master.md#what-the-server-allows-at-all-the-ruleset)). It is chosen on the
Rules page of the web application and kept in the store. Until a person saves one there, the
configuration's stands, for both drivers:

| Setting | Values | |
|---|---|---|
| `SWG_MCP_RULESET`, or `ruleset` in the settings file | `official`, `personal`, `testing`, `custom` | The environment variable wins over the settings file. A valid profile saved on the Rules page takes precedence. Personal sets each switch to its loosest value. Testing lets everyone ask for themselves and reserves requests affecting another player or everyone for the team. The startup log names unknown profiles. An unknown saved profile falls back to the configured profile, or Official if none is valid |
| `rules` in the settings file | An object with a value for each switch: `forSelf`, `forOthers`, `forWorld` (each `nobody`, `team`, `everyone`; `sandbox`, the name before #510, is not read), `askedGifts` (`never`, `yes`), `byHand` (`held`, `free`), `adminLevel` (`no`, `yes`), `agentGives` (`earned`, `anything`), `code` (`test`, `on`), `rehearsals` (`off`, `on`), `testList` (`held`, `free`) | Read under `custom` only. A switch left out, or a value the service does not know, is Official's |

A server upgraded from before rulesets has its ruleset saved in the store by the upgrade (Custom,
every switch as it behaved), and that wins over the configuration. On a web application with no
password, which never loosens the ruleset from a page, set the configuration and press "Use the
configuration" on the Rules page: it takes back what was saved there.

```json
{ "ruleset": "custom", "rules": { "forSelf": "team", "askedGifts": "never", "byHand": "free" } }
```

Under Custom a person can also switch single tools of an agent off, and on again, on the Rules page (issue #427;
[design](design/game-master.md#custom-also-chooses-each-agents-tools)). That choice has no setting in the file or
the environment: it is kept in the store (`agent.tools.off.<mode>` in the `setting` table), held under Custom only,
and kept while another profile is chosen. A tool that is off is not in the list an MCP client is given, and a call
to it answers `the tool <name> is switched off for this agent on this server (Rules)`. The Developer key holds
every tool and is not offered the choice.

### Approvals

On `swg-source` a risky action waits for a person ([how it works](design/game-master.md#an-approval)).
Two settings in the JSON file say what waits and for how long. Each is one value for every role,
or an object with a value per role and `default` for the rest. The roles are the [modes](#modes):
`developer` (the main token), `qa`, `support`, `gamemaster`, `author` and `narrator`.

| Key | Default | |
|---|---|---|
| `approvalPolicy` | Each mode's own: `developer` and `qa` `"none"`, `support` `"all"`, the others `"risky"` | `"risky"`: large and bulk grants, changes to protected characters, wide broadcasts, starting or cancelling an arc, world changes, the stop switch, dangerous evals, stopping the server. `"all"`: every call that changes something in the game or reaches a player. `"autonomous"`: the held reasons, and the risky ones that are not on the mode's list of what it may do alone (the game master only). `"none"`: nothing waits; for the developer and QA only, and read as `"autonomous"` for the game master and `"risky"` for the other modes. A value for one role wins over `default`, and `default` wins over a mode's own: a file that says `"risky"` for every role makes support `risky` too |
| `approvalHours` | `24` | How long a waiting approval can still be approved, in hours (0.1 to 744). After that it is expired and does not run |

```json
{
  "approvalPolicy": { "gamemaster": "all", "developer": "risky" },
  "approvalHours": { "default": 24, "support": 72 },
  "testCharacters": ["<a test character's first name>"],
  "protectedCharacters": ["<a character's first name>"]
}
```

### The resource report

On `swg-source` the service reads the game's own database on a timer and keeps what it read
([how it works](design/game-master.md#the-resource-report)): the resource types that are live,
harvesters as counts, and what resources are offered for. It needs `databaseContainer` and
`dbConnect`, the two settings the `sql` tool needs. Without them the report is off, the tool
`resources` says which is missing, and nothing else is affected. The account in `dbConnect` needs
`select` on the game's tables and nothing more: the reader opens its transaction read only.

| Key | Default | |
|---|---|---|
| `resourceMinutes` | `15` | Minutes between two readings, from 1 to 1440. Each reading is one `sqlplus` run in the database container |
| `resourceTimeScale` | `86400` | Seconds of the game's clock in one day of a resource type's life. Set it only when the game's own `resourceTimeScale` (section `GameServer` of its configuration) is not the default: the days left are divided by it |

The readings, asking prices and changes are kept for 30 days in the store (migration 17).

### Budgets

On `swg-source` everything the game master gives is recorded and counted
([how it works](design/game-master.md#budgets)). An agent's gift that is over one of these waits
for a person, with the numbers as the reason; a person's own action runs and is counted. Each is
a number above 0 in the JSON file.

| Key | Default | | Why this default |
|---|---|---|---|
| `creditsCap` | `10000` | The most credits one call gives (a grant, or one reward of a quest) before a person is asked | One destroy mission from a terminal pays a level 90 character 10,193. The default was one million: about a hundred of those, and six times the best-paid quest the game ships (169,946) |
| `bulkCount` | `5` | The most objects one call gives before a person is asked | A quest table of the game holds up to three reward items. It was 10 |
| `budgetCharacterDay` | `100000` | The most one character is given in a day (UTC), in credits' worth | Twice what the reward table allows one quest at level 90 (30,579 credits and 142,005 experience, together worth about 45,000) |
| `budgetAgentDay` | `300000` | The most one agent (a role and a client name) gives in a day | Three characters' full days |
| `budgetArc` | `500000` | The most one arc gives from start to end: its phases' payouts and the rewards of quests written for it | Five characters' full days. An arc whose phases pay one character more than this cannot be approved or started |

**Credits' worth** is what the budgets count: credits as they are, 10 experience as 1, an object
as 1,000, a skill as 5,000, a buff as 100, a roll of a loot reward as the most one roll of its
table can make (the `worth` that `catalog kind=loot` shows). The service cannot see what an item
sells for, so every object counts the same.

**The reward table** is not a setting. It is the game's own data, in `packages/core/budget.ts`:

| Level | Most credits for one quest | Most experience for one quest |
|---|---|---|
| 1 | 960 | 127 |
| 10 | 2,130 | 2,684 |
| 30 | 8,427 | 11,842 |
| 50 | 17,607 | 32,137 |
| 70 | 26,094 | 71,517 |
| 90 | 30,579 | 142,005 |

Credits: three times `intMaxReward` of the level in
`sys.server/…/datatables/missions/destroy/destroy_rewards.tab` ("a quest pays what up to three
missions of the character's level pay"). The game's quests themselves follow no rule: each names
its own amount, about one in three pays credits at all, and what they pay goes up and down with
level, so the mission table is the steadier base. Experience: the column `TIER_3_EXPERIENCE` of
`sys.shared/…/datatables/quest/quest_experience.tab`, the tier most of the game's quests use. A
character whose level cannot be read (offline) is held to the table for level 1.

```json
{
  "creditsCap": 10000,
  "bulkCount": 5,
  "budgetCharacterDay": 100000,
  "budgetAgentDay": 300000,
  "budgetArc": 500000
}
```

These are in the server's file until the Settings page holds them (issue #135).

A value that is not valid is left out and the default applies. The operator in the web
application is a person and is never parked. The file is read at start. A mode's policy can also
be chosen on the Agents page of the web application: that is saved in the store, wins over the
file, and holds from the next call on (`approvalHours` is in the file only). The Core3
driver reads `approvalPolicy` and `approvalHours` the same way, for its two modes
([core3.md](core3.md#modes-and-approvals-on-a-core3-server)).

Endpoints: `POST /mcp` (Streamable HTTP, stateless, `Authorization: Bearer <token>`) and
`GET /healthz` (no token; says only that the process is up).

## The store

Stories (`story`) and the activity log (`activity`: every tool call, with its arguments and
result) are kept in the server's store.

| Configuration | Store |
|---|---|
| `SWG_MCP_DATABASE_URL=postgres://user:password@host:5432/database` | PostgreSQL. The server creates and updates its own tables at start |
| `SWG_MCP_STATE_DIR=/state` (the image's default) | One SQLite file, `/state/stories.db` |
| Neither | Memory: lost when the server stops |

The server also reads the game's event file into the store every few seconds, with its place in
the file saved, so a restart of the server loses no event.

The store holds nothing of the game's and the game's database is never used for it. The resource
report is the service's own copy of what it read there: readings, asking prices and changes, kept
for 30 days. To move from
the file to PostgreSQL, start once with `--import-store /state/stories.db` and the database URL
set: it copies stories, notes and calls and exits.

## The data API and the web application

The web application ([apps/web](../apps/web)) is a separate image; it reads this server through a
data API under `/api` on the same port as `/mcp`. Both drivers serve it, and the web application
shows what this server has: `GET /api/tools` answers with the driver's name and a list of features
read from the tools and from the parts the service has (`packages/web/features.ts`), and a page
whose feature is not in the list is not shown. On `core3` that leaves the Now page, the activity
log, the Tools page, the settings and the words ([core3.md](core3.md#the-web-application-on-a-core3-server)).

| Setting | |
|---|---|
| `SWG_MCP_WEB=open` | The data API is on with no sign-in. For a server reachable only on a trusted network. The owner's controls that could open the server to a visitor are refused ([stack.md](stack.md#what-asks-for-the-password-again)) |
| `SWG_MCP_WEB=private` | The data API is on with no sign-in, **declared private**: only the owner can reach it, so the owner's controls work without a password, taken only as JSON from the page ([stack.md](stack.md#sign-in)). Never with `SWG_MCP_WEB_PASSWORD`: the service does not start with both. Not settable from a page |
| `SWG_MCP_WEB_PASSWORD` (or `_FILE`), at least 12 characters | The data API is on behind one operator password; the session is a cookie that lasts twelve hours |
| Neither | The data API is off |
| `SWG_MCP_WEB_ALLOW=192.168.1.0/24,100.64.0.0/10` | The client addresses (addresses and CIDR ranges, IPv4 or IPv6, by comma or space) the web application is served to, in any of the three states: its pages, `/api` and the Studio service's `/studio`. Any other address gets `403` before anything runs. `/mcp`, `/healthz` and `/runner` are not covered. A bad entry stops the service at start. Unset: every address that can connect, and under `private` the log, Settings and the setup warn ([stack.md](stack.md#who-may-reach-it-an-address-list)) |
| `SWG_MCP_WEB_PROXIES=web,studio` or `none` | Needed with `SWG_MCP_WEB_ALLOW`: this stack's own containers that pass a person's request on (the web container and the Studio service, by service name or address). The forwarded address (`X-Forwarded-For`, rightmost) is read from them and from nobody else; a request that carries one from any other peer is refused. `none`: people reach this service's port directly. With a list and neither, the service does not start |
| `SWG_MCP_VOICE_URL=http://studio:8090/studio/voice` | Where a character that answers by itself gets its line (the Studio service). Unset: no character can answer by itself. The token sent is the runner's (`SWG_MCP_RUNNER_KEY`, else the author mode's), or `SWG_MCP_VOICE_TOKEN` |
| `SWG_MCP_RUNNER_KEY` (or `_FILE`) | The runner's own key (#283), at least 24 characters: `/runner` (claim a turn and its token, a player's kept conversation, a turn's end, a review) takes it and refuses the author token, and it is the key sent to the Studio service's own routes (the Studio service's `STUDIO_RUNNER_KEY`). Unset: the author token does both, and the log warns |
| (the same address) | The Agents page's scenarios of a name's prompt version (issue #144) ask the Studio service at the address of `SWG_MCP_VOICE_URL` with `/scenarios/turns` for `/voice`, with the same token. Each scenario's sandbox is another process of this service listening on a free port of its own container: the Studio service reaches it at the host of its `STUDIO_CORE_URL`, so the two must share a network (the compose stack does); no port is published |
| `SWG_MCP_NEWS_URL=http://studio:8090/studio/news` | Where a model writes a rule-made headline again in a bulletin's voice (the Studio service's job "Writing the news"). Unset: the address of `SWG_MCP_VOICE_URL` with `/news` for `/voice`; with neither, the News page has no switch for it. The same token as the voice |
| `SWG_MCP_WEB_ACTIONS=on` or `off` | Whether the web application may run tools as the operator. Default: on behind a password or declared private, off when open. Nine controls also ask for the password again, are refused when open, and work when declared private: a Developer or QA key, a policy of "nobody is asked" or "acts alone", a prompt version made live, a looser ruleset, a tool switched back on for an agent, a test character the ruleset holds, a grant by hand the ruleset held, the audit report, a provider's key or address ([stack.md](stack.md#what-asks-for-the-password-again)) |

It answers what the store holds: an overview, stories, tool calls, events, characters, the lore,
the tools, the modes (`GET /api/modes`), the agents (`GET /api/agents`), and the change journal. It
writes the lore: a draft, an edit, a change of state.

With actions on, `POST /api/tools/<name>` runs a tool for a person in the web application. It is
the same call an agent makes: the tool's guards apply, and the activity log records it under the
role `operator`. `eval`, `qatool` and `restart` are refused
there. `POST /api/modes/<role>` saves a mode's approval policy (`{"policy": "none" | "risky" | "all"}`,
or `null` to go back to the file's or the mode's own) and, for `qa`, the test characters
(`{"testCharacters": ["<first name>"]}`, or `null` for the file's list); it is one of the
operator's actions too. So are the changes to an agent: `POST /api/agents/<id>/on` and `/off` switch it,
`/connect` makes it a new key and answers with it, once, `/disconnect` takes its key away, and
`/withdraw` withdraws an agent made by hand ([Agents](#agents-one-for-each-mode)). `/mcp` keeps its bearer tokens whatever these
are set to.

Running the web application, the Studio service and their database with this server:
[stack.md](stack.md).

## Modes

A mode is a role, and a role is four things this server enforces: its tools, its limits, what of
its calls waits for a person (its approval policy), and who it may act on. An agent connects with
one token, and the token carries its mode. It is told only about its tools; any other tool does
not exist for it, and a call outside its limits is refused before the tool runs, whatever its
prompt was talked into and whatever a person approves. `swg-source` driver.

| Mode | Token variable | Its tools | Its limits | Waits for a person | Acts on |
|---|---|---|---|---|---|
| `developer` | `SWG_MCP_TOKEN` (the main token) | Every tool | None | Nothing | Anyone |
| `qa` | `SWG_MCP_TOKEN_QA` | Every read (status, online, logs, console, sql, find, read, catalog, inspect, inventory, journal, events, lore, activity, history, situation, scene_events, story, arc and world as reads, guide, approval); grant, player, quest, faction, badge, collection, objvar, lots, spawn, tell, chronicle, qatool, eval | A change must name a test character. `eval` in the `read` and `change` modes only. `qatool` as a test character that is also in `staffCharacters`. It reads the server's configuration too | Nothing | The characters on the test list. A change to anyone else is refused, not parked |
| `support` | `SWG_MCP_TOKEN_SUPPORT` | ticket, inspect, inventory, situation, online, quest, chronicle, journal, logs, events, history, catalog, lore, news, player, grant, tell, guide, approval | `grant`: one quest item (a `static_item` or `template` the game's own quest tables name), never credits, skills, experience, buffs or a frog. `player`: `heal`, `revive`, `warp`, `unfreeze`. `chronicle`: `status`, `advance`. Refused outright, whatever is approved. A change is made only as a call of a ticket's approved plan (`ticket`): made any other way it is refused, not parked | The plan of a ticket, as one approval for all its calls. `tell` to answer the player waits for nobody | Any player, through a ticket whose plan was approved |
| `gamemaster` | `SWG_MCP_TOKEN_GAMEMASTER` | story, arc, world, chronicle, prop, narrate, scene, actor, ask, scene_events, resources, news (also writing a headline, which waits for a person), lore, catalog, find, read, history, events, journal, situation, inspect, online, inventory, notes, guide, approval; and the requests (#510): player, grant, spawn, collection, badge, faction, quest, lots, tell | No `sql`, `eval`, `console`, `restart`, `backup`, `objvar`, `qatool`; never kill, freeze or strip skills. Every call has a class (`CLASSES` in `drivers/swg-source/roles.ts`): a request only in a turn a player's tell started (its key outside a turn makes none), held by the Rules' `forSelf`, `forOthers`, `forWorld`; a gift held to the reward table and the budgets | The risky actions | The one who asked, another player or everyone, as the Rules allow. A protected character's own request follows `forSelf`. Other changes to it are held for approval |
| `author` | `SWG_MCP_TOKEN_AUTHOR` | lore, draft, story, situation, inspect, online, catalog, find, read, guide, approval | Drafts only. Does not start a story | The risky actions (it has none) | Nobody |
| `narrator` | `SWG_MCP_TOKEN_NARRATOR` | lore, catalog, history, events, story, narrate, situation, inspect, online, guide, approval | Words only: narration, a comm call, a mail. Does not start a story. On no page: the role a Game Master name set to start words only runs as (#326); its token opens these tools and nothing more | The risky actions | Any player, with words |

A token for a mode comes from one of two places: a key made on Connect a coding agent
(below; for the developer and QA only behind the web application's password, asked again), or the mode's variable (or `<variable>_FILE`) in the server's configuration, where each token must be its
own, at least 24 characters. The main token is always needed. An agent in a mode receives instructions that begin
with what the mode is, which tools it has and what its limits are, and the MCP prompt
`system_prompt` is a starting prompt written for it (`drivers/swg-source/roles.ts`). The modes
share the story store. Every mode reads the news (`news`); only the game master and the
developer write a headline. `qa` and `developer` read the server's runtime folder with its
configuration; the others read the game's data only (`dsrc/`, `serverdata/`).

**The developer's token asks nobody.** Before this release the main token's risky calls waited for
a person. They no longer do, because the developer mode is for the owner alone: text from a player
must never reach an agent that holds it, and no name in game can be bound to it: players reach the
modes this application answers, through the Agents page. Set `"approvalPolicy": { "developer": "risky" }`
(or choose "Risky actions wait" for the Developer key on Connect a coding agent) to have your own coding agent's
risky calls wait as well.

**Who it may act on** is one rule, checked for every call of a role before the tool runs
(`refusal` in `roles.ts`): a call that changes something and names a character (`player`, `to` or
`target`) is refused when the role acts on test characters only and the character is not one, or
when the role acts on nobody. A protected character can never be a test character.

**The test characters** (`testCharacters` in the JSON file, a list of first names) and **each
mode's approval policy** (`approvalPolicy`) are defaults. Both can be changed on the Agents page of
the web application; what is saved there is kept in the store (table `setting`), wins over the
file, holds from the agent's next call on and survives a restart.

**Names from before the modes.** `director` and `stage` are now `gamemaster`; `storyteller` and
`companion` are now `narrator`; the main token's role, logged as `gm`, is now `developer`. For one
release a token set under an old variable (`SWG_MCP_TOKEN_DIRECTOR`, `_STAGE`, `_STORYTELLER`,
`_COMPANION`) opens the new role, and the server says so in its log at start and on the Modes
page; `approvalPolicy` and `approvalHours` entries under an old name apply to the new role; calls
parked under an old name still run. Note that the new role holds more than the old one did: a
`stage` token now opens the game master's tools. Rename the variables; the old names stop working
in the release after this one. Rows already in the activity log keep the name they were written
with.

What a mode does not limit: `narrate` can message any online player, and `story` in any
mode that holds it can add a note to any story.

## Agents: one for each mode

The product defines one agent for each mode the server has (`DEFINED_AGENTS` in
`packages/core/agents.ts`): Game master (the mode `staff` on Core3), Support, Writer (the author mode), the Reviewer
(kept, not listed: the button Review feedback, #327), and the
Tester (`qa`) and the Developer, the two keys of the page Connect a coding agent; and the Narrator,
kept and not listed (#326). They are
made in the store's `agent` table when the service starts; nobody adds one. Each has a switch: an
agent that is off is refused (`403`, with a sentence) whatever key it comes with. A program outside
the application connects as one with a key made on Connect a coding agent (or with
`POST /api/agents/<id>/connect`); the key is shown once and the server keeps only its SHA-256.
`swg-source` driver, and a store that outlives the process.

| | |
|---|---|
| The key | `swgm_` and 43 characters (32 random bytes). It cannot be read back: if it is lost, make a new one, and the old one stops working. An agent has at most one key made here |
| What it opens | The agent's mode, exactly as that mode's variable would: its tools, its limits, its approval policy, who it may act on |
| What it adds | Every call is recorded with the agent: the activity log (`activity`, the Agent activity page), "who asked" of an approval, and what was given. The agent's budget for a day is counted by agent |
| Switching off | `POST /api/agents/<id>/off`, or the page. The next request of the agent gets `403` and the sentence "the agent … is switched off", with its key made here and with its mode's key of the configuration. `/on` lets it in again. No other agent is touched |
| Disconnecting | `POST /api/agents/<id>/disconnect`. The next request with that key gets `401`; the agent stays, and can be connected again |
| Withdrawing | Only an agent made by hand on an earlier version: `POST /api/agents/<id>/withdraw`. The next request with its key gets `401`. What it asked for and still waits cannot be approved any more, only refused |
| How a token is checked | The tokens of the configuration first. Any other token that begins with `swgm_` is hashed and compared, in constant time, with every agent that is not withdrawn and has a key. The agents are remembered in memory and read again after any change |
| When the store cannot be read | A key made here is refused. The tokens of the configuration still work, naming no agent |

`SWG_MCP_TOKEN` and `SWG_MCP_TOKEN_<ROLE>` are the keys of their mode's agent: a call with one is
recorded under that agent, and refused while it is off. The Agents page and Connect a coding agent name them by variable,
never by value, and cannot change them: that is done in the configuration.

## Connect a client

Any MCP client that speaks Streamable HTTP with a header:

```json
{ "url": "http://<host>:8080/mcp", "headers": { "Authorization": "Bearer <token>" } }
```

The token is a Tester or Developer key from the page Connect a coding agent, which also prints
this entry, a `claude mcp add` line and the header with the key filled in
([the guide](testing-with-a-coding-agent.md)). A token of the server's configuration works here too.


### How a tool is named

A tool's name says what it does: `status`, `grant`, `story`. It carries nothing about the kind
of server, because an instance offers one driver's tools only. A host that connects to more than
one MCP server tells their tools apart itself: Claude Code shows an agent
`mcp__<server name>__<tool>`, where the server's name is the one you gave it in its configuration.
Write a prompt for such a program with the names as it shows them. The turns of this application's
own agents get the tools by their plain names.

A call by a name with the prefix tools once had (`nge_status`, `precu_status`) is still answered,
as the tool of that name without it, and is recorded in the activity log under the name of today.
New prompts should not rely on it.
- **Claude Code**: `claude mcp add --transport http swg http://<host>:8080/mcp --header "Authorization: Bearer <token>"`.
- **A client that only launches local commands**: run `bun dist/<driver>-mcp.mjs --stdio` on a
  machine that can reach the Docker socket.

## What an agent gets

| | How it arrives | Where it is written |
|---|---|---|
| Rules that hold for every agent on this server | Server instructions, sent on connect; clients put them in the system prompt | `drivers/<driver>/instructions.ts` |
| What each tool does, when to use it, examples | The tool's description | `drivers/<driver>/tools.ts`, `tool-docs.ts`; printed in [tools/](tools/) |
| How-to guides for multi-step work | The guide tool (`guide`), MCP resources `swg://skills/<name>` | [`skills/`](../skills/README.md) |
| A starting system prompt | MCP prompt `system_prompt`, resource `swg://prompts/system` | [`prompts/`](../prompts/README.md) |

The skills are standard agent skill folders, so a host with skill support can also install them
as they are. An agent on a client with none still reaches them through the guide tool.

## Limits

- **MCP is pull-only.** A program connected over MCP is not woken by a player's `/tell`: the
  tells are answered by this application's own agents ([a tell's way in](design/game-master.md#a-tells-way-in)).
- **A character must be online** for the tools that act on it.
- **`eval` is off unless the SWG Source server sets `[GameServer] gmBridgeEval=true`.**
- **Every holder of the token is trusted alike.** Guards apply to the character being changed, not
  to who is calling.
