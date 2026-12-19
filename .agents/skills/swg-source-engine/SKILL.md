---
name: swg-source-engine
description: The SWG Source (NGE) game server as swg-gamemaster uses it - our forks of the engine's sources, which zones are up, what the bridge places and loses, how the GM bridge's verbs are written and answered, compiling a bridge script, and where an engine fact is looked up and written down - with the shared skill swg-source-server for how the engine itself works. Use when planning or refining an issue that touches the game, before reading or writing a bridge script, and when a claim about the game needs a file and line.
---

# The SWG Source engine, as this product uses it

The game is a C++ server that runs Java scripts and loads compiled tables. This product adds a
few scripts (the GM bridge) and reaches them with console lines.

**How the engine itself works is the shared skill `swg-source-server`**, in the plugin
`swg-source` of [magaoidh-swg/swg-agent-skills](https://github.com/magaoidh-swg/swg-agent-skills)
([the skill](https://github.com/magaoidh-swg/swg-agent-skills/blob/main/plugins/swg-source/skills/swg-source-server/SKILL.md)):
processes and zones, scripts and triggers and the order they run in, objvars and script
variables, datatables, string ids, natives that are stubs or stop the process, the console and
`runScript`, compiling one script, the planetary map, quests, named money accounts, the game
database. `bun run agents:setup` installs it (AGENTS.md section 3, "Agent setup"). Read it first;
this skill does not repeat it. What each fact means for this product is in
[docs/knowledge/](../../../docs/knowledge/README.md).

The installed, locked copy of the manual skill is `swg-source-server`, at `.agents/skills/swg-source-server/SKILL.md` (AGENTS.md section 3, "The shared SWG skills").

## Where our sources are

The shared skill cites the upstream SWG-Source repositories. The game this product runs is built
from our forks; read those when the bridge is involved, since only they have it:

| Repository | What to read there |
|---|---|
| [magaoidh-swg/swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) | Scripts, tables, templates, under `sku.0/sys.server/compiled/game/`. The GM bridge: `script/gm/` and `script/library/gm_bridge_lib.java` |
| [magaoidh-swg/swgsource-src](https://github.com/magaoidh-swg/swgsource-src) | The C++ server. Natives: `engine/server/library/serverScript/src/shared/ScriptMethods*.cpp` |
| [magaoidh-swg/swgsource-main](https://github.com/magaoidh-swg/swgsource-main) | `build.xml` (the build's targets) and `docker/` (the image) |

They are other repositories. Read them; change them only through their own issues and pull
requests, with the smallest diff: they are forks of an upstream project. Line numbers in our
forks can differ from upstream's by a few lines: search for the function.

## What is ours on top of the engine

- **Which zones are up** is kept in one place, `packages/core/zones.ts`, from `game enumerate`:
  [planets start when first visited](../../../docs/knowledge/planets-start-when-first-visited.md),
  [a zone's restart is told by its process number](../../../docs/knowledge/a-zones-restart-is-a-new-process-number.md).
- **What the bridge creates is not saved at all**:
  [nothing the bridge places is saved](../../../docs/knowledge/nothing-placed-is-saved.md). The
  service's store holds it and places it again.
- **Text for players** goes through a channel that takes free text; which channel each use takes:
  [we cannot add a string](../../../docs/knowledge/client-strings-cannot-be-added.md).
- **One console call** (`ServerConsole` sends one line to the central server and prints the
  reply) has the bridge's own limits on top of the engine's:
  [the limits of one call](../../../docs/knowledge/console-call-limits.md), and a game with older
  scripts is asked what it is (`hello`):
  [a verb the game does not have answers nothing](../../../docs/knowledge/a-missing-verb-answers-nothing.md).

## How a bridge verb is written and answered

The contract is [the bridge protocol](../../../docs/design/gm-bridge-protocol.md). In the game's
scripts:

| File | Holds |
|---|---|
| `script/gm/gm_bridge.java` | The console handlers. Each verb is a one-line public method that calls `handle(verb, query)`; `handle` parses the query, checks `id`, and either answers at once (`ping`, `whois`, `world`, `news`, `actor`) or hands the work to the player's script (`dispatch`) |
| `script/gm/gm_bridge_player.java` | Attached to every player at login (one line in `script/player/base/base_player.java`). Does the work of a player verb on the player's own game server and writes one `result` event |
| `script/library/gm_bridge_lib.java` | Parsing the query, bounded numbers, writing an event line to `logs/gm-bridge-events.jsonl` |
| `script/gm/gm_actor.java`, `gm_chronicle.java`, `gm_prop.java`, `gm_world.java`, `gm_news.java` | Scripts the bridge attaches to what it makes or watches |

The reply is one line, `OK <id> <text>` or `ERROR <id> <reason>`. For a player verb it is
`OK <id> accepted`, and the outcome is a JSON line with the same `id` in the events file, which
the service follows by byte offset (`drivers/swg-source/tail.ts`, `bridge.ts`).

## Compile a bridge script to check it

The shared skill says how to compile one script the way the build does. For the bridge:

```bash
G=sku.0/sys.server/compiled/game
javac -encoding utf8 -Xlint:-options -implicit:none \
  -classpath data/$G -sourcepath dsrc/$G -d /tmp/check dsrc/$G/script/gm/gm_bridge.java
```

Without a built game tree, compile every bridge script together with the stock scripts they touch
against the source tree (`javac -encoding UTF-8 -implicit:none -sourcepath dsrc/$G -d /tmp/out …`)
in a throwaway `eclipse-temurin:11-jdk` container, the game's Java 11; exit 0 is the check (the
dsrc pull requests of bridge 10 name the files).

A clean compile says the names and types are right, not that the verb works: that needs the game
(skill `gm-in-game-test`). The service compiles an `eval` body the same way
(`drivers/swg-source/eval.ts`).

## Looking something up

1. **Is there a system for it?** [AGENTS.md](../../../AGENTS.md) section 7, then
   [game-systems.md](../../../docs/proposals/game-systems.md).
2. **How does the game do it, and what does the native really do?** The shared skill's "Looking
   something up": the game's own script, the native's declaration, then its C++.
3. **Write down what you found** in `docs/knowledge/`, with the file and line, and mark what you
   did not confirm as *unverified*. A fact true of any server also goes to the shared skill by its
   own pull request ([docs/knowledge/README.md](../../../docs/knowledge/README.md)).

Adding a verb: skill `swg-source-bridge`.
