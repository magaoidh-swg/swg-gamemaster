# Gap analysis: Core3 as an engine for the game master

What the Core3 engine (SWGEmu, Pre-CU) can do for a game master, what the product's design assumes of
an engine, where the two meet and where they do not, and what the Core3 driver should get next. It
is a proposal: nothing here is built, and the proposals in section 6 are for the owner to choose
from. Two sibling documents look at the NGE side (`gap-analysis-nge-world.md` and
`gap-analysis-nge-players.md`).

**Sources.** The product as it is on `main` ([README](../../README.md),
[the Core3 driver](../core3.md), [the design](../design/game-master.md), `drivers/core3`,
`packages/core`, `skills/core3`, issues #229 and #240). The engine as this project's public fork
has it: [magaoidh-swg/swgemu-Core3](https://github.com/magaoidh-swg/swgemu-Core3), branch
`magaoidh` at commit `00ffb11a4d`, the commit the deployment pins. A path written `src/...` or
`bin/...` is under `MMOCoreORB/` there, and a line number is at that commit. The engine pitfalls are
the shared plugin `core3` of
[swg-agent-skills](https://github.com/magaoidh-swg/swg-agent-skills) (skills `core3-lua`,
`core3-server`). What could not be confirmed in a file is marked *unverified*.

## 1. The short version

- **Core3 can carry most of the storytelling side, in Lua, with no C++.** What it lacks is not
  capability but the parts the NGE engine happens to ship: a quest builder with a journal
  (Chronicles), collections, regional war scores, news terminals. Their equivalents are
  screenplay-defined quests (observers, screenplay data on the player, waypoints, conversation
  screens built at run time), tagged spawns with AI templates, and the fork's companions.
- **What the design keeps in the service is engine-free and already shared**: the canon, stories,
  arcs and their clock, budgets and the ledger, approvals, tickets, notes, conversations, the
  runner. None of it needs Chronicles. The README's reason for leaving the canon and the Studio service off
  Core3 does not hold (section 11).
- **The cheapest large gap is the game's events.** The fork already sends logins, deaths, badges,
  help tickets, city landings and a periodic turn to the agent's inbox; the service's Core3 intake
  passes over all of them. So on Core3 nothing the game does starts a turn.
- **The engine's hard limits are few and real**: only staff can reach the agent's name in game
  (one name, one minimum admin level), anything spawned is gone at a restart, the console returns
  no output, a C++ exception passes through `pcall`, and the key the service holds for the agent
  chat also opens the REST server's administrator endpoints (object deletion, bans, console).
- **Core3 has advantages worth using**: Lua everywhere with a reload and no image rebuild,
  persistent screenplay state, events and observers inside the engine, branching dialogue
  (the NGE quest cannot branch), NPCs that hear players within 25 m, the client's own help ticket
  window, one process for every planet, and server-driven companions.

## 2. How the driver reaches Core3 today

```mermaid
flowchart LR
    subgraph service["Game master service, driver core3"]
        tools["Tools: status, find, read, logs, online,<br/>lua, console, eval, script, override, sql,<br/>inspect, player, grant, spawn"]
        intake["Intake: long poll of the agent inbox"]
        desk["Turn desk and runner, staff mode only"]
    end
    subgraph container["Game server container"]
        console["Console line, through the image's<br/>consoleCommand"]
        gm["GameMaster screenplay<br/>eval, spawn, move, give, say, ..."]
        engine["Core3 engine<br/>C++ with Lua screenplays"]
        log["Container log<br/>DM lines, runLuaFunction result"]
        evalfiles["Eval files<br/>id.lua in, id.json out"]
        who["log/who.json"]
        rest["REST server<br/>agent inbox and reply"]
        events["gm_events screenplay<br/>logins, deaths, badges, tickets"]
    end
    db[("MariaDB<br/>accounts, characters, bans")]
    odb[("ObjectDB<br/>every game object")]
    tools -- "docker exec" --> console
    console --> gm
    gm --> engine
    tools -- "write" --> evalfiles
    evalfiles --> gm
    gm --> log
    log -- "read" --> tools
    who -- "read" --> tools
    tools -- "mariadb in its container" --> db
    engine --> odb
    events -- "dmAgentEvent, from Server" --> rest
    rest -- "staff tells and mail, and Server events" --> intake
    intake -- "staff tells only" --> desk
    intake -. "Server events passed over" .-> dropped["Nothing"]
    desk -- "reply endpoint" --> rest
```

| Way in | What it gives | What it lacks |
|---|---|---|
| The console through `docker exec` (`consoleCommand`) | Any console command, `runLuaFunction Module:function:args` (`src/server/ServerCore.cpp`) | No answer: the driver reads the container log for the result line |
| The eval hand-over (`GameMaster:eval`) | A snippet with real return values as JSON, in a sandbox with an instruction budget | Fork only. A snippet runs on whichever worker thread takes it |
| The typed staff tools ([staff.ts](../../drivers/core3/staff.ts)) | Lua written by the service over the GameMaster module | No undo in the journal (section 9) |
| The REST server (`src/server/web/RESTServer.cpp`) | The agent inbox (`:157`) and reply (`:208`), used by the intake ([chat.ts](../../drivers/core3/chat.ts)) | The same key opens every other endpoint (section 9) |
| `sql` in the database container | MariaDB: accounts, characters, bans, sessions, mission tables | Almost nothing of the world: objects live in ObjectDB |

## 3. What Core3 can do, by area

What Lua can read and change, what only C++ can do, what is saved, and what a restart of the game
loses. Lua here means a screenplay: a stock one, the fork's `GameMaster`, or a module the
developer installs with `script`. The globals are registered in
`src/server/zone/managers/director/DirectorManager.cpp:435-583` and the GameMaster bindings in
`GameMasterBindings.cpp`; the object wrappers (`Luna<...>::Register`, `DirectorManager.cpp:907-956`)
are in `src/server/zone/objects/**/Lua*.cpp`.

### Summary

| Area | Lua reads | Lua changes | Only C++ | Saved | A restart loses |
|---|---|---|---|---|---|
| Characters and skills | Everything on the creature and player objects | Skills, experience, HAM, credits, faction, badges, posture, buffs (fork) | Training costs, skill trees | Yes, with the character | Nothing |
| Objects, inventory, loot | Containers, templates, item stats (fork setters) | Give, take, create loot, set stats | A new object template | Items given: yes | Unsaved spawns |
| Movement and zones | Position, zone, cell, region | Teleport, switch zone (fork's `move`) | Nothing needed | Position, with the character | Nothing |
| Spawning, AI, conversations | Any AI agent's state | Spawn, patrol, follow, attack, despawn, AI template, conversation | A new conversation template after load | No: spawns are not saved | Every spawn, tag and patrol |
| Screenplays, observers, events | Screenplay state and data | Observers, timers, server events | Nothing needed | Optionally: persistent events and observers | Shared memory, Lua tables, unsaved timers |
| Quests, themeparks, missions | Quest status, journal quest bits, task data | Status, journal quest bits, mission objects, waypoints | A quest in the client's tables | Yes, on the player | Spawned quest NPCs (screenplays respawn them) |
| Cities and structures | The city region at a point, building cells | Cell permissions, child spawns in a building | City government, structures' upkeep | Yes | Nothing |
| Resources and crafting | One spawn through a wrapper | Give a resource, reward a schematic | Listing or ending spawns | Yes (ObjectDB) | Nothing |
| Factions and the GCW | A planet's winning side and scores | A character's faction and standing | The planet's score | Yes | Nothing |
| Guilds and groups | Group size and members | Force a group join or leave (fork) | Guilds: no Lua at all | Yes | Nothing |
| Chat, mail, agent chat | Chat heard by an NPC within 25 m | System message, spatial chat, mail, galaxy broadcast, agent event | A tell from a name, the agent chat itself | Mail: yes | Pending agent events |
| Weather and time | Time | Fixed weather (fork) | Nothing needed | No | Fixed weather |
| Events and event perks | Perk counts | Event perks, stock event screenplays | No Storyteller: it does not exist | Perks: yes | Running stock events |
| REST and console | Objects as JSON, stats, config | Console lines, objects, config, kick, ban | Everything it does | Depends | Nothing |
| Persistence | Screenplay data and states | The same | The database layout | See section 3.13 | See section 3.13 |

### 3.1 Characters and skills

- **Reads.** `LuaCreatureObject` (HAM, level, skills `hasSkill`, skill mods, faction, credits,
  posture, state, group, position, `getScreenPlayState`) and `LuaPlayerObject` (badges, faction
  standing, experience, waypoints, journal quest bits, Force, played time, account id,
  `hasGodMode`, `isPrivileged`). `getPlayerByName` finds an online player.
- **Changes.** `awardSkill` (`DirectorManager.cpp:553`), `surrenderSkill`, `awardExperience`,
  `setHAM`/`setMaxHAM`/`setWounds`, `addCashCredits`/`addBankCredits` and their subtractions,
  `setFaction`, `setFactionStatus`, `increaseFactionStanding`, `awardBadge`, `addAbility`,
  `setPosture`. The fork adds `dmRevive`, `dmKill`, `dmApplyBuff`, `dmRemoveBuff`
  (`GameMasterBindings.cpp`).
- **Only C++.** Changing what a skill box needs or costs (the skill data), anything the client
  draws from its own tables.
- **Saved** with the character. **A restart loses** nothing; a buff from `dmApplyBuff` lasts its
  seconds (*unverified* whether it survives a restart).

### 3.2 Objects, inventory and loot

- **Reads.** Containers (`getContainerObject`, `getContainerObjectById`), templates
  (`getTemplateObjectPath`), crafter, condition, use count; the fork's stat getters on weapons,
  armour and pharmaceuticals; `dmReadDataTable` reads a client datatable.
- **Changes.** `giveItem` (`:511`) into an inventory, `createLoot` and `createLootSet` (`:533`)
  from the loot tables at a level, `createLootFromCollection`, `transferObject`, the fork's stat
  setters (gear with exact stats), `destroyObjectFromDatabase` (guarded by GameMaster).
- **Only C++.** A new object template the client does not know. Templates are Lua
  (`bin/scripts/object/`), but the client must have the shared template.
- **Saved.** An item given into an inventory is saved. **Pitfall:** with `Core3.UnloadContainers`
  on, a slot of an offline character's inventory or datapad can read as nil although it is counted
  (skill `core3-lua`): store an object id, do not scan.

### 3.3 Movement and zones

- **Reads.** Position, zone, cell (`getParentID`, `getBuildingParentID`), `getCityRegionAt`
  (`:554`), `getRegion`, terrain (`getTerrainHeight`, `getWorldFloor`), `isInNavMesh`.
- **Changes.** `teleport` on the planet, `switchZone` to another (the fork's `GameMaster:move`
  with `zone=`, #119 in the fork, in the pinned commit). `getSpawnPoint` and
  `getSpawnPointInArea` find a point a creature can stand on, as themeparks and missions do.
- **Zones.** Every planet in `ZonesEnabled` (`bin/conf/config.lua:95`) starts with the one server
  process and stops with it; `isZoneEnabled` answers. There is no planet that starts when first
  visited, and no zone that restarts alone.

### 3.4 Spawning, lairs, creatures, AI and conversations

- **Spawning.** `spawnMobile` (`:449`, implementation `:2794`) with a respawn timer, `spawnEventMobile`,
  `spawnSceneObject`, `spawnActiveArea` (a trigger region, `:500`), `spawnBuilding` (`:502`),
  `spawnTheaterObject` (`:575`), `spawnSecurityPatrol`. The GameMaster module tags what it makes
  (`dm:rec:<tag>` in shared memory and `dm_tag` on the object) so `list` and `sweep` find it.
- **AI.** `LuaAiAgent`: `setAITemplate`, `setFollowObject`, `addPatrolPoint`, `setMovementState`,
  `setDestination`, `setDefender`, `runAway`, `setNoAiAggro`, `setConvoTemplate`,
  `setHomeLocation`, `leash`, `doDespawn`, `executeBehavior`. The behaviour trees are Lua
  (`bin/scripts/ai/`), so a new behaviour needs no C++ (*unverified* for a behaviour that needs a
  new C++ node).
- **Conversations.** A conversation template is registered at load and cannot be registered twice
  (`DUPLICATE_CONVO`, skill `core3-lua`), but its handler builds each screen at run time:
  `LuaConversationScreen` has `cloneScreen`, `setCustomDialogText`, `removeAllOptions` and
  `addOption`, used by 141 stock screenplay files. So one generic template can say anything and
  offer any choices the service wrote.
- **Lairs.** The creature manager spawns lairs from the lair templates (`bin/scripts/mobile/lair/`);
  no director global places one (*unverified*: no `spawnLair` among the registered globals). A
  theater (`spawnTheaterObject`) is the Lua way to place a camp.
- **Only C++.** A new conversation template after load (use the generic one), a lair from Lua.
- **Saved:** no. `spawnMobile` and `spawnSceneObject` use persistence 0 (the GameMaster README,
  section "Rules for free-form scripts"). **A restart loses** every spawn, every tag, every patrol.

### 3.5 Screenplays, observers and persistent events

- **Screenplays.** `registerScreenPlay("Name", true)` starts one after load. `reloadscreenplays`
  re-runs every file on every worker thread's Lua state. Each worker thread has its own state
  (`DirectorManager.h:56`): a Lua table is not shared, and a reload empties it.
- **Observers.** `createObserver(eventType, screenplay, function, object, persistence)`
  (`:3413`) on any of about a hundred event types (`src/templates/params/ObserverEventType.h`):
  among them `SPATIALCHAT`, `ENTEREDAREA`, `EXITEDAREA`, `KILLEDCREATURE`, `QUESTKILL`,
  `OBJECTRADIALUSED`, `OBJECTDESTRUCTION`, `DEFENDERADDED`, `DAMAGERECEIVED`, `PLAYERKILLED`,
  `PLAYERCLONED`, `BADGEAWARDED`, `LOGGEDIN`, `LOGGEDOUT`, `ZONESWITCHED`, `ITEMLOOTED`,
  `SURVEY`, `SAMPLE`, `CRAFTINGASSEMBLY`, `PROTOTYPECREATED`, `STARTENTERTAIN`, `FACTIONCHANGED`,
  `CONVERSE`, `STARTCONVERSATION`, `SELECTCONVERSATION`. With persistence 1 the observer is saved
  in its own database, `observers`.
- **Timers.** `createEvent(ms, screenplay, function, object, args)` runs once; a sixth argument
  `true` saves it in the `events` database and runs it after a restart (`:1714`). `createServerEvent`
  (`:1849`) is a named, saved server-wide timer, with `hasServerEvent`,
  `rescheduleServerEvent`, `getServerEventTimeLeft`.
- **State.** `writeScreenPlayData(player, screenplay, key, value)` (`:986`) writes a string on the
  player's ghost, saved with it; `setScreenPlayState` is a saved bit field per screenplay on the
  creature. Shared memory (`writeSharedMemory` and its kin, `:487`) is process-wide and lost at a
  restart.
- **The trap.** Do not register an observer or a timer at file load: a reload runs the file again
  on every thread and does not cancel the old ones (the GameMaster README).

### 3.6 Quests, themeparks and missions

- **Quests the client knows.** `LuaPlayerObject` has `activateJournalQuest`,
  `completeJournalQuestTask` and their kin, and `setQuestStatus` / `getQuestStatus` (`:556`) keep a
  value per quest. The journal shows only quests in the client's own tables (*unverified* how many
  the Pre-CU client has; the stock uses are a few task chains such as `tasks/darndroid/`). A new
  journal quest cannot be added from the server.
- **Screenplay quests.** The themeparks (`bin/scripts/screenplays/themepark/themeParkLogic.lua`,
  2223 lines) are the engine's quest framework: a conversation gives a step, a waypoint marks it
  (`addWaypoint`, `:1605`), a region notices arrival (`ENTEREDAREA`, `:546`), a kill is counted
  (`KILLEDCREATURE`, `:808`), an escort or a target is spawned, and items, credits, faction and
  badges pay (`:1909-1994`). Progress is screenplay state on the player. The village
  (`screenplays/village/`) is a server-wide event in phases. `screenplays/quest_tasks/` holds
  reusable tasks (go to a location, go to a theater, encounter, escort, patrol, persistent event).
- **Missions.** The mission terminals are C++ with a Lua configuration; `LuaMissionObject` has
  setters (title, description, target, reward), used by space missions only in the stock scripts.
- **Saved.** Screenplay state and quest status, with the player.

### 3.7 Cities and structures

- **Reads.** `getCityRegionAt` (`:554`); `LuaCityRegion` has one method, `isClientRegion`.
  `LuaBuildingObject`: cells, owner, permissions.
- **Changes.** Cell permissions, `spawnChildCreature` in a building, `grantPermission`.
- **Only C++.** A city's mayor, rank, treasury, citizens, zoning; structure upkeep. The REST
  server can read objects as JSON (`GET /v1/object/<id>`).

### 3.8 Resources and crafting

- **Where they are.** Resource spawns are objects in ObjectDB, database `resourcespawns`
  (`src/server/zone/managers/resource/resourcespawner/ResourceSpawner.cpp:378`), not MariaDB.
- **Lua.** `givePlayerResource` (`:536`), `addRewardedSchematic`, the observers `SURVEY`,
  `SAMPLE`, `CRAFTINGASSEMBLY`, `PROTOTYPECREATED`. A `LuaResourceSpawn` wrapper is registered
  (`:941`), but no global lists the spawns (*unverified* beyond the registered list).
- **Only C++.** Listing what is in spawn, ending a spawn. `writeAllSpawnsToScript`
  (`ResourceSpawner.cpp:296`) writes every spawn to `scripts/managers/resource_manager_spawns.lua`:
  a file in the scripts folder, not a report.

### 3.9 Factions and the GCW

- **Reads.** `getControllingFaction(zone)`, `getImperialScore(zone)`, `getRebelScore(zone)`
  (`:4368` on): one score per planet, from the faction bases. `getRankName`, `getRankCost`.
- **Changes.** A character's faction, status and rank; `setCoaWinningFaction`. The city landing
  (`screenplays/gcw/city_control_landing.lua`) is a stock event.
- **Only C++.** Changing a planet's score.

### 3.10 Guilds and groups

- **Groups.** `isGrouped`, `getGroupMember`, `getGroupSize`; the fork's `forceGroupJoin` and
  `forceGroupLeave`.
- **Guilds.** No Lua binding at all. The REST server finds a guild (`GET /v1/find/guild/`).

### 3.11 Chat, mail and the fork's agent chat

- **Out.** `sendSystemMessage` to one player, `spatialChat` and `spatialMoodChat` from an NPC,
  `sendMail` (`:573`), `sendMailToOnlinePlayers`, `broadcastToGalaxy` (`:580`). The REST server
  sends mail, a message or a galaxy broadcast (`POST /v1/chat/(mail|message|galaxy)/`).
- **In.** An NPC with a `SPATIALCHAT` observer hears what any player says within 25 m
  (`src/server/chat/ChatManagerImplementation.cpp:1228`), with the text (`getChatMessage`). The
  stock bartenders listen this way and answer with rumours
  (`screenplays/cities/cantinas/bartenders.lua:148`).
- **The agent chat** (the fork's `docs/systems/agent-chat.md`): one name (`Core3.AgentChat.Name`);
  staff at or above `MinAdminLevel` reach it by tell or mail, everyone else gets "no person by
  that name". `dmAgentEvent` (`GameMasterBindings.cpp:445`) posts a line from `Server`, queued only
  while the agent has polled within `ConnectedSeconds`, at most 200 kept.
- **Only C++.** A tell from a name that is not a character (the module mails or uses a system
  message instead), a second agent name, a player's way to reach the agent.
- **The login message** is `conf/motd.txt`, read and written by `ZoneServerImplementation`
  (`:949`, `changeLoginMessage` `:970`); no Lua binding.

### 3.12 Weather, time, events and event perks

- **Weather.** The fork's `dmSetWeather(zone, 0..4 or auto)` holds a planet's weather; not saved.
- **Time.** `getTimestamp`, `getFormattedTime`.
- **Stock events.** `screenplays/events/`: Life Day, the Bestine election and museum, a race droid,
  the event promoter, `ServerEventAutomation.lua` (mail and SUI surveys sent at login inside a time
  window, configured by a Lua file, `bin/conf/example-ServerEventAutomationConfig.lua`).
- **Event perks.** `addEventPerk`, `getEventPerkCount` on the player (`eventPerkData.lua`).
- **Storyteller.** Not in Core3: no file names it. It is an NGE system.

### 3.13 The REST API, the console, and persistence

- **REST** (`RESTServer.cpp:80-208`): version, objects (`GET`, `DELETE`, and `PUT` of a property,
  `/v1/object/`), configuration (`GET`, `POST`, `PUT`), statistics, a console command
  (`POST /v1/admin/console/<cmd>`, `:113`, queued with no output), kick and ban an account
  (`APIProxyPlayerManager.cpp:255`), find a character or a guild, chat, and the agent inbox and
  reply. All behind one bearer key, `Core3.RESTServer.APIToken`.
- **Console** (`ServerCore.cpp`): `runLuaFunction`, `reloadscreenplays`, `save`, `shutdown`,
  `broadcast`, `chars`, `dumpcfg`, `lock`/`unlock`. Output goes to the process's standard output.

| Kept where | What | Survives a restart |
|---|---|---|
| ObjectDB (Berkeley DB files under `databases/`) | Every saved object: characters, items, structures, resource spawns, mail, saved events and observers, quest data | Yes |
| On the player (ObjectDB) | Screenplay data, screenplay states, quest status, waypoints | Yes |
| MariaDB | Accounts, characters (names), bans, sessions, galaxy, mission tables, static spawns | Yes |
| Shared memory | GameMaster's tags, budgets and undo records, any `writeData` | No |
| Lua tables | Anything a screenplay keeps in a table | No, and not even across threads |
| The world | Spawned creatures and objects, patrols, fixed weather | No |

## 4. What the design assumes of an engine, and Core3's answer

Each part of [the design](../design/game-master.md), with what it asks of the game. **There**: the
Core3 driver or engine has it. **Lua**: possible in the GameMaster screenplay, with the bindings
named. **C++**: needs a change to the fork, with its size. **No**: not possible in this engine.
**Service**: lives in the service and needs nothing new of the game.

| Part of the design | What it asks of the game | Core3 | How |
|---|---|---|---|
| Typed tools by mode | A safe call per action | There, for staff | `inspect`, `player`, `grant`, `spawn` over GameMaster. A game master mode needs more (section 6) |
| Approvals and held reasons | Nothing | Service, there | `needsApproval`, `needsPerson` in `staff.ts` and `gm.ts` |
| Budgets and the reward table | What the game pays by level | Service, partly | Budgets are there. A reward table by level needs Core3's numbers: mission pay (`bin/scripts/managers/mission/`), themepark rewards. A person sets them |
| The journal and undo | An inverse for each change | Lua, partly there | Eval changes carry an undo. Typed staff changes do not (section 9). GameMaster keeps an inverse for move, give and take in shared memory, lost at a restart |
| World changes put back after a restart | Know that the game restarted, place again, see what is alive | Lua | Spawn tagged with `GameMaster:_spawn`, check with `_list`. A restart is the container's start time or `uptime_secs` in `who.json`. One process: the whole world restarts together |
| Kinds of world change | Characters, objects, war score, weather, lair, map place | Lua, except three | Characters and objects: `_spawn`. Weather: `dmSetWeather`. A war score push: C++, small (a binding to `GCWManager`). A lair: *unverified*, C++ or a theater. A place on the planetary map: C++ (no binding) |
| The canon and its checks against the game | Names and places checked | Service, and Lua for the checks | Creatures and items are checked against the scripts (`mobileExists`, `scriptExists`); skills, badges and strings through `dmReadDataTable`. Places: `getSpawnPoint`, `getTerrainHeight`, `getWorldFloor`, `isInNavMesh`, `getCityRegionAt` |
| Arcs: phases, outcomes, schedules, requirements | Who is online, the game up, facts of the game | Service, mostly there | The clock is engine-free. Players online: `who.json`. The resource kind needs a resource reading (C++ to list spawns) |
| Stories and quests | A quest the game runs and saves | Lua, a framework to write | Chronicles have no Pre-CU equivalent. A screenplay quest runner (section 5) gives steps, waypoints, counts and saved progress |
| Scenes that hear and speak | Actors that report what players say and do | Lua | `SPATIALCHAT` on an actor (25 m), `DEFENDERADDED`, `DAMAGERECEIVED`, `OBJECTDESTRUCTION`; `spatialChat`, `doAnimation`, `setMoodString`. Out through `dmAgentEvent` |
| Characters that answer | A heard line in, a line said out | Lua for the game's part | The heard event as above, the line said by `GameMaster:say`; the model call is the Studio service's voice job, already built |
| A question in a window | A window with an answer that comes back | Lua | `LuaSuiManager` (`sendMessageBox`, `sendListBox`, `sendInputBox`), its callback posts the answer with `dmAgentEvent` |
| A waypoint | A waypoint in the datapad | Lua | `PlayerObject:addWaypoint`, `removeWaypoint` |
| News | A place players read it | Lua and C++ | No news terminals in Pre-CU (*unverified*). Equivalents: `broadcastToGalaxy`, mail to online players, the bartenders' rumours, `ServerEventAutomation` mail at login. The login message needs a binding (C++, small) |
| Tickets | A player's problem reaches the service | There in the engine | The client's own help ticket window works: `CreateTicketMessageCallback` posts it to the agent inbox as a `Server` event. The service drops it today |
| The runner, turns started by tells | Tells to a name | There, for staff only | Only staff reach the agent's name. Players need a config change (`MinAdminLevel` 0) or a second name (C++, medium) |
| The runner, turns started by events | The game reports what happened | There in the engine, dropped by the service | `gm_events` posts logins, logouts, badges, deaths, tickets, landings and a periodic turn |
| Names, notes, conversations | Nothing | Service | The tables serve any driver |
| Zones that come and go | Which zone is up | Trivial | One process for every planet. Up is "the game is up" |
| The bridge's version (`hello`) | The game says what it has | Lua, small | No `GameMaster:hello`. The driver guesses from "not defined" (`moduleUndefined` in [gm.ts](../../drivers/core3/gm.ts)) |
| The resource report | Types, planets, attributes, days left, harvesters, prices | C++, medium | Spawns and the bazaar are in ObjectDB; no Lua lists them and no SQL table holds them |

## 5. What Pre-CU has in place of what it lacks

| NGE system the design uses | Core3 equivalent | Who builds it |
|---|---|---|
| Chronicles: a quest in the journal, run and saved by the game | A screenplay quest runner in the GameMaster module: steps as data, observers that count, screenplay data on the player, waypoints, re-armed at login | The fork (Lua), driven by a typed tool |
| The GM bridge's verbs and event file | The GameMaster module's functions and `DM` lines; `dmAgentEvent` for events | The fork (Lua) |
| `gm_actor` scripts that hear and react | A `SPATIALCHAT` and combat observer on a tagged actor | The fork (Lua) |
| A quest that cannot branch | A conversation whose screens and options the service writes | The fork (one generic conversation template) |
| A keeper object that holds a world change's characters | `spawnMobile` with a respawn timer, or the service re-placing by rule | Service and Lua |
| Collections as progress | Screenplay data, or badges (`awardBadge`) for the shipped badges | Lua |
| Regional war score | The planet's score (read only from Lua) and the city landing | C++ to push it |
| NewsNet terminals | Galaxy broadcast, mail, bartender rumours, login mail | Lua |
| The client's ticket window (not possible on NGE) | The client's help ticket, already reaching the agent inbox | There |

A screenplay quest, as the GameMaster module would run it:

```mermaid
stateDiagram-v2
    [*] --> Written: the service sends the steps as data (typed tool)
    Written --> Active: stored in screenplay data on the player, first step armed
    Active --> Active: a step is met (arrived, killed, talked, found), its observer counts it, the next step is armed
    Active --> Waiting: the player logs out
    Waiting --> Active: login, the observers of the current step are armed again
    Active --> Complete: the last step is met, an event goes to the service
    Active --> Abandoned: the player or a person abandons it
    Complete --> [*]: the service pays the rewards through grant and the budgets
    Abandoned --> [*]
    note right of Active
        Progress is screenplay data on the player: saved.
        Spawned targets are not: armed again from the data.
    end note
```

How a step is armed, with the bindings to use:

| Step kind | Armed with | Met when |
|---|---|---|
| Go to a place | `spawnActiveArea` at the point, `ENTEREDAREA` observer; `addWaypoint` | The player enters |
| Kill so many of a creature | `KILLEDCREATURE` observer on the player; optionally targets spawned with `spawnMobile` | The count in screenplay data is reached |
| Talk to someone | A spawned NPC with the generic conversation template, or `SPATIALCHAT` | The screen the service named is reached |
| Find a thing | `spawnSceneObject` with a radial (`OBJECTRADIALUSED`) | The player uses it |
| Bring an item | A check of the inventory at the NPC (`getContainerObjectByTemplate`) | The item is there, taken with `GameMaster:take` |

## 6. Proposals: what the Core3 driver should get next

Ranked by value for its cost. Each is written as an issue the owner can file: why, what on the
screenplay side, what on the driver side, and when it is done. "Done" means seen on the deployed
Pre-CU server with a test character (AGENTS.md section 6), through the headless client and the
logs where there is no graphical client.

```mermaid
flowchart LR
    p1["P1 Events start turns"] --> p3["P3 A game master mode"]
    p2["P2 A key for the agent chat only"] --> p3
    p3 --> p4["P4 Scenes that hear"]
    p3 --> p5["P5 Canon and stories on Core3"]
    p4 --> p6["P6 Screenplay quests"]
    p5 --> p6
    p6 --> p7["P7 World changes and arcs"]
    p7 --> p8["P8 Help tickets as support tickets"]
    p9["P9 Small: warp to a planet, undo for typed tools, hello"]
```

### P1. The game's own events start turns on Core3

- **Why.** The fork already posts logins, logouts, badges, deaths, help tickets, city landings
  and a turn every two hours as `Server` messages to the agent inbox. The intake passes over them
  ([intake.ts](../../drivers/core3/intake.ts), `isEvent`), so no turn ever starts from the game, and
  once the plugin `swg-emu-precu` is removed (#229) nothing reads them at all.
- **Screenplay side.** `gm_events` posts lines meant for people. Give each a machine form:
  `event <kind> {json}` with the character's name, planet and position, so the service parses
  rather than guesses. Small, Lua only.
- **Driver side.** Parse the events in the intake and hand them to a wake intake as
  `drivers/swg-source/wake.ts` does (move the shared part to `packages/core` first, as #244 did for
  the desk). Kinds: `story` (a login of a player with an open story), `ticket`, and a quiet periodic
  turn. Hold them to the name's limits (turns a day, cents a day).
- **Done when** a test character with an open story logs in on the deployed server and the Turns
  page shows a turn started by the game's event, and a help ticket from the headless client shows
  as a turn.

### P2. A key that opens the agent chat and nothing else

- **Why.** `SWG_MCP_CHAT_TOKEN` is `Core3.RESTServer.APIToken`, which also opens `DELETE
  /v1/object/<id>` (a database delete, `APIProxyObjectManager.cpp:354`), kick and ban, the
  configuration and the console. A service that needs a mailbox holds the server's master key.
- **Screenplay side.** None. **C++ side** (small): a second token, `Core3.AgentChat.APIToken`,
  accepted only on `/v1/chat/agent/*`.
- **Driver side.** Nothing but the documentation: `chatUrl` takes the new key.
- **Done when** the deployed service reads the inbox with the agent key, and the same key is
  refused on `/v1/version` (seen in the REST log).

### P3. A game master mode on Core3, with typed tools only

- **Why.** The Core3 driver is a staff tool. A game master acts for any player through stories,
  with no grant to a character and no code (the swg-source role in `drivers/swg-source/roles.ts`).
- **Screenplay side.** GameMaster functions for what the tools need and do not have yet:
  `_waypoint` (add and remove), `_narrate` (system message, mail, area message), `_hello`
  (version and functions).
- **Driver side.** A `GAME_MASTER` role in [roles.ts](../../drivers/core3/roles.ts) with
  `situation` (inspect, what is near, the planet's controlling side, the city region),
  `actor` (spawn, say, move, follow, attack, calm, leave, all tagged per scene), `narrate`,
  `player action=waypoint`, `history` and `story`. No `grant`; a reward goes through a quest's
  payout (P6).
- **Who reaches it.** Players cannot tell the agent's name (section 3.11). Until the owner decides
  (section 10, question 1), the game master is woken by events and by actors that hear (P4).
- **Done when** a turn of the game master on the deployed server stages an actor next to a test
  character that speaks a line, and `actor action=leave` removes it.

### P4. Scenes that hear: actors report what players say and do

- **Why.** The design's live layer (scenes, characters that answer) rests on actors that report.
  Core3 has it in Lua: the bartenders hear players within 25 m.
- **Screenplay side.** When GameMaster spawns an actor with a scene id, it adds `SPATIALCHAT`,
  `DEFENDERADDED`, `DAMAGERECEIVED` (at half and low health) and `OBJECTDESTRUCTION` observers that
  post `event heard|attacked|half|defeated {scene, actor, player, text}` with `dmAgentEvent`.
  Observers are not saved (persistence 0): the actor dies with the process anyway.
- **Driver side.** The scene kinds of the wake intake; `scene_events`; the voice of a character
  that answers (`sv-`/`wv-` ids, the Studio service's voice job), as on NGE.
- **Done when** the test character says a line next to a placed character on the deployed server
  and the character answers in spatial chat within the voice job's time, with the line in the
  service's log.

### P5. The canon, stories, notes and the Studio service on a Core3 server

- **Why.** They live in the service's store and need nothing of the game but name and place checks.
  Leaving them off Core3 leaves the game master with nothing to read before it invents.
- **Screenplay side.** None beyond P3.
- **Driver side.** Offer `canon`, `story`, `history` and notes in the Core3 game master and author
  views; the canon's checks through the Core3 name lookups (mobile and object scripts,
  `dmReadDataTable` for skills and badges) and place checks through `getSpawnPoint` and
  `getTerrainHeight` in a read-only eval written by the service; turn the Canon, Studio and Stories
  pages on for Core3 by feature (AGENTS.md: a page asks for a feature, never a driver).
- **Done when** a person writes a cast entry for Core3 in the deployed web application, the Studio service
  drafts one, and a game master turn reads it.

### P6. Screenplay quests: the Pre-CU equivalent of a chronicle

- **Why.** A story that outlives the agent needs something the game runs and saves.
- **Screenplay side** (medium, Lua only): a quest runner in GameMaster as in section 5. Steps are
  data (a JSON string in screenplay data on the player, under one key per quest), observers count
  them, a wrap of `PlayerTriggers.playerLoggedIn` arms the current step again (guarded once per
  state, skill `core3-lua`), and each change posts an event. A datapad entry (a template with
  `gameObjectType` 2054 and a menu component, as the companions use) lists the player's quests in
  a SUI window, since the client's journal cannot show them.
- **Driver side.** `quest` (write, status, abandon) for the game master, with names and places
  checked, the rewards held as promises in `gift` and paid on the complete event, as chronicles are.
- **Done when** a test character on the deployed server is given a two-step quest (go there, kill
  two of a creature), the server restarts between the steps, the character finishes it, and the
  Given page shows the reward paid once.

### P7. World changes and arcs on Core3

- **Why.** Arcs and their clock are built and engine-free; what they need of the game is world
  changes placed and put back.
- **Screenplay side.** GameMaster `_spawn` with a respawn timer and a change id as the tag; a
  `_check(ids)` that answers which are alive. C++ (small) only for a war score push.
- **Driver side.** `syncWorld` over the Core3 functions, the restart told by the container's start
  time; the kinds that exist (characters, objects, weather); `arc` for the game master and the
  Arcs and Roadmap pages by feature.
- **Done when** a test arc's first phase places a character in a town on the deployed server, a
  restart of the game puts it back within a minute, and advancing the phase removes it.

### P8. The game's help tickets as support tickets

- **Why.** The client's help window already reaches the agent inbox. The service has tickets with
  a plan approved as a whole. On NGE the client's window is not possible; on Core3 it is free.
- **Driver side.** A `support` mode on Core3 with the reads and the fixes a plan may hold (warp,
  revive, quest status), and the ticket event of P1 opening a ticket.
- **Done when** a help ticket from the headless client on the deployed server opens a ticket on the
  Tickets page and the plan's approval runs its one fix.

### P9. Small things, each its own issue

- **A warp to another planet** in `player action=warp` (the fork's `move` takes `zone=` since its
  #119, in the pinned commit). Done when a staff turn moves the test character to another planet.
- **An undo for the typed tools**: the service writes the inverse Lua with each `act` (take the
  credits back, despawn the tags, move back), so `undo` reaches them. Done when `undo` after a staff
  grant takes the credits back on the deployed server.
- **`GameMaster:_hello`**: the module's version and functions, read once per start of the game, as
  `hello` on NGE; a tool that needs a missing function refuses naming both versions.

## 7. What should not be ported

| NGE feature | Why not on Core3 |
|---|---|
| Chronicles and the client's quest journal | The Pre-CU client shows only quests in its own tables, and nothing is added to the client (AGENTS.md principle 4). P6 is the equivalent |
| Collections | Not in the Pre-CU client. Screenplay data or the shipped badges do the job |
| NewsNet editions | No terminal to send them to (*unverified* for Pre-CU starports); broadcast, mail and rumours instead |
| The resource report as built | It reads Oracle tables; Core3 has none. Worth it only after a C++ listing exists, and resources matter less to a story than to an economy report |
| A place on the planetary map | No binding; a waypoint does the job for the one player who needs it |
| A regional war score push | Core3's score is per planet and comes from bases players fight over; a push from a story changes PvP for everyone. If wanted, a person's act only |
| `eval`, `lua`, `console`, `sql` in a turn | Decided on #240: never in a mode the runner answers |
| The bridge's console-line protocol and event file | The GameMaster module and `dmAgentEvent` already are the protocol: do not build a second one |
| The NGE holiday switches | Core3's holidays are screenplays with their own dates; a game master that starts them by Lua is a developer's act |
| Space | The Pre-CU server's space (Jump to Lightspeed) is out of scope for stories here |

## 8. Where Core3 can do more than the NGE engine

- **Branching dialogue.** A conversation handler builds its screens at run time
  (`cloneScreen`, `setCustomDialogText`, `addOption`). A player's choice can be a choice inside the
  game's own conversation window, with no new quest written per branch, which the NGE quest cannot
  do (`docs/knowledge/a-quest-cannot-branch.md` in this repository).
- **State the engine saves.** Screenplay data, saved timers and saved observers mean a quest's
  progress and its next step outlive a restart inside the game, with no service needed.
- **Lua with no rebuild.** A change to the GameMaster module is a reload (`reloadscreenplays`), not
  a new image. The fork's review still applies: Lua that the typed tools rely on belongs in the
  fork, not on the agent's volume.
- **AI in Lua.** AI templates and behaviour trees are Lua (`bin/scripts/ai/`), so an actor can get
  a behaviour of its own.
- **Server-driven companions.** The fork drives full player characters with no client
  (`docs/systems/companions.md` in the fork): professions, heals, buffs, performances. A game master
  that can give a player a companion's help, or a story whose ally is a companion, uses something no
  NGE server has. Using it for NPC actors needs C++ (a companion is an account's own character).
- **NPCs that already listen.** The bartenders' rumours are a ready news channel: a rumour the
  service writes is heard from a bartender, in character.
- **The client's help window**, and the agent's inbox that already receives it.
- **One process.** Every enabled planet is up whenever the game is: no planet waits for a first
  visit.
- **Login mail and surveys.** `ServerEventAutomation` sends mail and a SUI survey at login inside a
  time window, from a configuration file: a feedback question to players with no new code.

## 9. Risks particular to Core3, and what each means for an agent

| Risk | Where it comes from | What it means for an agent |
|---|---|---|
| A C++ exception passes through `pcall` | Skill `core3-lua`, seen in a login hook | A typed tool's Lua validates every argument before it calls a binding. An agent's eval is not made safe by `pcall`. Nothing the service writes runs in a login hook without a test on the local server |
| A nil or wrong-type wrapper stops the process | `CreatureObject(nil)` crashes; a wrong cast fails an assertion (the GameMaster README, skill `core3-lua`) | The module's checked wrappers are the only path a typed tool uses. A developer's eval that stops the server stops every planet at once (one process) |
| An endless loop blocks a worker thread | No instruction limit in the engine | Every call runs under GameMaster's instruction budget |
| Object ids are 64-bit; Lua prints them in exponent form | Skill `core3-lua` | Ids travel as strings (GameMaster does), never as Lua numbers in text |
| One Lua state per thread | `DirectorManager.h:56` | No state in Lua tables: shared memory (lost at restart) or screenplay data (saved) |
| One ObjectDB holds the whole world | Berkeley DB files under `databases/` | A database delete is a person's act with a backup first (as now). The REST key can delete too (P2) |
| Spawns are not saved | Persistence 0 | Every staged thing is the service's to put back; tags in shared memory are gone after a restart, so `spawn action=clear` after a restart finds nothing to clear (there is nothing left either) |
| Typed changes have no undo | `act` is journalled with no undo (`undoTarget` in [gm.ts](../../drivers/core3/gm.ts) takes evals only) | `undo` after a staff grant reverses an older eval, not the grant. Until P9, say so in the staff guide |
| The REST key is the server's master key | `RESTServer.cpp:97-157` | A leaked `SWG_MCP_CHAT_TOKEN` can delete objects, ban accounts and run console lines (P2) |
| The console answers nothing | Output goes to the process log | A result is a log line; a crowded log or a lost line is a call with no answer: the driver says it did not see one, never that it worked |
| Agent events are dropped while nobody polls | `ConnectedSeconds`, at most 200 kept | After the service was down, events from that time are gone; a payout must never wait on an event alone (the NGE ledger's ten-minute look applies) |
| AGPL-3.0 | The fork's `README.md:168-181`, `COPYING` | Everything that runs inside the server is part of the program players use over the network. The GameMaster and `gm_events` are in the public fork. Modules the developer installs with `script`, and overrides, run inside it too and are in no public repository (section 10, question 5). The service is a separate program talking over the console and REST, and stays MIT |

## 10. Questions for the owner

1. **May players reach a game master in game on Core3, not only staff?** Today one name serves
   staff. *Recommendation:* a small C++ change for a second agent name with its own minimum level
   (players), routed to the game master mode, rather than `MinAdminLevel` 0 on the one name, which
   would put staff and players on one name.
2. **Should Core3 get a game master mode at all, or stay a staff tool?** *Recommendation:* yes, in
   the order of section 6, starting with P1 and P2, which are useful without it.
3. **Where does the quest runner's Lua live?** *Recommendation:* in the fork's GameMaster module,
   reviewed and tested there (its `utils/game_master_tests`), with the service sending data, never
   code. Not as modules on the agent's volume.
4. **May the plugin `swg-emu-precu` be removed (#229) before P1?** It is the only reader that
   shows the game's events to an agent. *Recommendation:* not before P1, or accept that the events
   go unread meanwhile.
5. **AGPL and the agent's own Lua.** *Recommendation* (not legal advice): keep anything lasting that
   runs in the server in the public fork; treat `script` modules as a developer's scratch, removed
   after use; publish overrides that stay. Say so in [the driver's document](../core3.md).
6. **A reward table for Core3.** The budgets hold, but the table by level that NGE takes from the
   game's own tables has no Pre-CU source here. *Recommendation:* a person sets a small table on
   the Settings page, seeded from Core3's mission pay, and gifts above it wait.

## 11. What the existing documents say that is wrong or stale

| Where | What it says | What is true |
|---|---|---|
| [docs/core3.md](../core3.md), "Staff in game", and the comments on #240 | A trip to another planet waits for the fork: its `move` teleports within the planet (swgemu-Core3#118) | The fork's `move` takes `zone=` (its #119, commit `00ffb11a4d`), and that commit is the one the deployment pins. The typed tool (`player` in [staff.ts](../../drivers/core3/staff.ts)) is what is missing now |
| [docs/knowledge/core3-console-and-lua.md](../knowledge/core3-console-and-lua.md) and [the core3-engine skill](../../.agents/skills/core3-engine/SKILL.md) | "The driver does not use Core3's REST API" | Since #253 the intake and replies use the REST server's agent inbox and reply endpoint ([chat.ts](../../drivers/core3/chat.ts)) |
| [README.md](../../README.md), "What is supported", and the core3-engine skill | The Core3 driver covers no canon or studio because Chronicles, collections and regional war scores are missing | The canon, the Studio service, stories and arcs are the service's own and need no Chronicles. What is missing is the game-facing end (sections 4 and 6) |
| The same | Regional war scores do not exist on Core3 | True of regions; Core3 has a score per planet that Lua reads (`getControllingFaction`, `getImperialScore`, `getRebelScore`) and cannot push. Worth naming |
| [skills/core3/game-master](../../skills/core3/game-master/SKILL.md), "Server events" | The server sends you `Server` messages (login, death, ticket, dm turn) | True only for an agent host reading the inbox through the plugin. With `tellIntake` on, the service passes them over and no agent sees them (P1) |
| README, the Core3 row | "each change with its undo" | True of `eval`; the typed staff tools are journalled with no undo (section 9) |
| The fork's `MAGAOIDH.md` and `docs/systems/game-master.md` | Name this repository by its earlier name, and the eval's caller as a `swg-dm` plugin tool `swg_eval` | The repository is magaoidh-swg/swg-gamemaster, and the caller is the `eval` tool of the `core3` driver. To be corrected in the fork |

## 12. What was not confirmed

- Whether a buff from `dmApplyBuff` survives a restart.
- How many journal quests the Pre-CU client's tables hold.
- Whether Pre-CU starports have news terminals.
- Whether a lair can be placed from Lua by any path other than its creature manager.
- The methods of `LuaResourceSpawn` (registered, not read).
- Whether a new AI behaviour needs a C++ node.
- None of the proposals was tried on a server; the engine facts come from the files cited.
