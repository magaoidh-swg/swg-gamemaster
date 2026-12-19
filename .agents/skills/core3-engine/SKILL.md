---
name: core3-engine
description: How Core3 (SWGEmu Pre-CU) works as far as the core3 driver of swg-gamemaster needs - Lua as the tool, the console and runLuaFunction, the eval file hand-over, linting, overrides, what the driver has no store for - with pointers to the Core3 fork's own skills for depth. Use for any change under drivers/core3 and when asked whether a swg-source feature can exist on Core3.
---

# Core3, as far as the driver needs it

Core3 is an emulator of the game before the Combat Upgrade: a C++ engine, Lua scripts, MariaDB.
The driver in `drivers/core3` gives a game master the server's own Lua, with guards.

**How Core3 itself behaves is the shared plugin `core3`** of
[magaoidh-swg/swg-agent-skills](https://github.com/magaoidh-swg/swg-agent-skills), installed by
`bun run agents:setup` (AGENTS.md section 3, "Agent setup"):
[`core3-lua`](https://github.com/magaoidh-swg/swg-agent-skills/blob/main/plugins/core3/skills/core3-lua/SKILL.md)
for Lua and engine pitfalls,
[`core3-server`](https://github.com/magaoidh-swg/swg-agent-skills/blob/main/plugins/core3/skills/core3-server/SKILL.md)
for the build, the console (`runLuaFunction` and the rest) and the logs, and
[`core3-tuning`](https://github.com/magaoidh-swg/swg-agent-skills/blob/main/plugins/core3/skills/core3-tuning/SKILL.md)
for rates and switches. What is particular to our server (its hosts, its build and deploy) is in
the fork, [magaoidh-swg/swgemu-Core3](https://github.com/magaoidh-swg/swgemu-Core3), `AGENTS.md`
and `.agents/skills/` (`swg-build-test`). Read those before writing Lua; this skill keeps only
what the driver adds.

The installed, locked copies of the manual skills are `core3-lua`, `core3-server` and `core3-tuning`, in `.agents/skills/` (AGENTS.md section 3, "The shared SWG skills").

## Facts

- **Lua is the tool.** There is no typed tool for each job. The driver has one tool for each way
  in: `lua` (a named function), `eval` (a snippet, with its undo), `console`, `script` (the
  agent's own Lua modules), `override` (a lasting change to a manager's configuration), `sql`,
  `find`, `read`, `logs`, `status`, `online`, `tell`, `save`, `backup`, `restart`, `journal`,
  `undo`. The list is `drivers/core3/tools.ts`; the reference is generated into
  `docs/tools/core3.md`.
- **One path into the game: the console.**
  [How](../../../docs/knowledge/core3-console-and-lua.md). The driver runs the configured
  `consoleCommand` in the server's container with one line, usually
  `runLuaFunction <Module>:<function>:<args>`, and reads the server's log for the result line
  (`drivers/core3/server.ts`). Of Core3's REST server it uses the agent chat only (the inbox and the
  reply endpoint, `drivers/core3/chat.ts`); files under `rest/` are among the secrets `read` refuses.
- **A snippet is handed over as a file** and run by `GameMaster:eval`, a Lua module of the
  fork. A stock Core3 does not have it, and the driver says so when no result file appears
  (`drivers/core3/gm.ts`). A fork built before the module took that name has it as the global
  `DungeonMaster`: when the console answers `Failed to runLuaFunction GameMaster:eval: not
  defined`, the driver calls the older name once and keeps it for the rest of the process.
- **Every snippet is linted first** (`drivers/core3/lint.ts`, tests in `lint.test.ts` with
  `lint.fixture.ts`): unknown functions against the fork's Lua API reference when the server has
  one (`luaApiDir`), and calls that destroy something, which need the mode `destructive`. Then
  `luac -p` checks its syntax in the container (`luaCheck`).
- **Eval has four modes**: `read`, `change`, `dangerous`, `destructive` (`EVAL_MODES` in
  `gm.ts`). A change is journaled with its undo.
- **SQL is read-only by default**: one statement, `select`, `show`, `describe`, `explain` or
  `with` (`isReadOnlySql`).
- **`read` reaches four roots** in the container: `scripts/`, `doc/` (the Lua API reference),
  `conf/`, and `docs/` (the fork's documentation). Files that hold secrets are refused
  (`resolveReadPath`).
- **Two modes, with the machinery every driver shares** (`drivers/core3/roles.ts` over
  `packages/core/roles.ts`, `modes.ts`, `mode-approvals.ts`): the developer (every tool; its risky
  calls wait on the Approvals page, `needsApproval` and `needsPerson` as in any driver) and staff
  (typed tools only, for the one who asked, in a turn of the runner). No tool takes
  `confirmed_by_owner`. The store holds the activity log, the approvals, the modes' settings,
  the agents and the gifts; no lore, no stories
  ([core3.md](../../../docs/core3.md#modes-and-approvals-on-a-core3-server)).
- **A typed tool writes its own Lua** over the fork's game master module (`drivers/core3/staff.ts`,
  through `act` in `drivers/core3/gm.ts`): the model gives checked arguments, never code. A
  template or a creature is checked against the server's scripts first (`scriptExists`,
  `mobileExists`), a gift goes through the gift keeper (`packages/core/gifts.ts`), and a change
  names its character as `player`. A turn of the runner never holds `eval`, `lua`, `console` or
  `sql` (issue #240).
- **Nothing in the configuration has a default that names a deployment**: `consoleCommand`,
  `scriptsDir`, `agentScriptsDir`, `evalDir` and the others are settings
  ([mcp-server.md](../../../docs/mcp-server.md)); a tool that needs one refuses until it is set.
- **The in-game channel** is the fork's agent chat (a REST inbox and a reply endpoint). This
  service reads it itself when `tellIntake` is on (`drivers/core3/intake.ts`, `chat.ts`): a staff
  tell or mail to a name becomes a turn of the staff mode. Nothing else may read the same inbox:
  a poll drops what it acknowledged for every reader.
  **The Core3 guides** are in `skills/core3/`: they are served to in-game agents by `guide`, and
  `bun run gen` bakes them into `drivers/core3/guides.generated.ts`. The driver's settings and
  what the server image must provide are in [core3.md](../../../docs/core3.md).

## What Core3 does not have

Chronicles (player-made quests), collections, and a war score by region do not exist before the
NGE; Core3 has a score per planet, which Lua reads (`getControllingFaction`, `getImperialScore`,
`getRebelScore`) and cannot push. The server lore, the Writers' room, stories and arcs are the service's own and
need no Chronicles: what Core3 lacks is the game-facing end, a quest the game runs and the events
that count it ([gap-analysis-core3.md](../../../docs/proposals/gap-analysis-core3.md), sections 4
and 6). On Core3 an event is Lua (a screenplay). Say so in an issue that asks for parity, and ask
what the Pre-CU game has instead.

## Changing the driver

1. Tools and their documentation: `drivers/core3/tools.ts`, `drivers/core3/tool-docs.ts`, then
   `UPDATE_DOCS=1 bun run test drivers/core3/tool-docs.test.ts` (skill `gm-add-a-tool`,
   steps 1 to 3).
2. Tests use the fake Docker engine, as the other driver's do: `drivers/core3/server.test.ts`,
   `gm.test.ts`, `admin.test.ts`, with settings from `drivers/core3/test-config.ts`. The made-up
   Core3 server of `drivers/core3/fake-core3.ts` plays the eval hand-over and the game master
   module's answers for the typed tools (`drivers/core3/staff.test.ts`): extend its `answer` for a
   new module call, as the real module answers it. A refusal the module returns is a result of an
   eval that ran (`ok: true`, the refusal in `results`), as `GameMaster:eval` writes it; only a
   snippet that raised is `ok: false`. `game.zones` and `game.zoneMoves` play a server with or
   without the move to another planet.
   A new field of a module call is ignored by an older module, which then does the old thing and
   answers `ok`: ask with a dry run and read the field's own answer
   ([note](../../../docs/knowledge/an-older-core3-module-ignores-a-new-field.md)).
3. An example in a tool's documentation must name things that exist: two examples once used paths
   the tool does not search ([changelog](../../../docs/history/CHANGELOG.md), server 0.6.2).
4. Lua that the driver needs on the server side belongs to the fork, in its `custom_scripts`,
   with its own issue and pull request there, and its own build and deploy.
5. Trying it for real needs a Core3 server built from the fork: the fork's skill
   `swg-build-test`. The rules of skill `gm-in-game-test` hold there too.
