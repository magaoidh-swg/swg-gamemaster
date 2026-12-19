---
name: swg-source-bridge
description: Adding or changing a verb of the GM bridge on SWG Source end to end - the script in the game's repository, BRIDGE_METHODS and the caller in the service, the made-up game, the protocol document, and the new game image and restart it needs. Use when a tool needs something from the game that no existing verb gives.
---

# A verb of the GM bridge

A verb is the smallest piece of the game's side: one console method that reuses a call the game
already makes. It lives in another repository
([magaoidh-swg/swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc), `script/gm/`), so
it is two pull requests, and it reaches players only with a new game image and a restart. Read
skill `swg-source-engine` first.

## Before you add one

- **Can an existing verb do it?** The table in
  [the protocol](../../../docs/design/gm-bridge-protocol.md#3-methods). An `action` of an
  existing verb is a smaller change than a new verb.
- **Can it be read without the game?** What is stored is read with SQL, what is data with `find`
  and `read`.
- **Can it be done with no change to the game?** A method body that only reads can be compiled
  in the game's script folder and run through `eval`. The planets' maps
  (`packages/core/places.ts`) and the place check (`packages/core/placecheck.ts`) work this way
  and needed no image.
- **Is the native real?** Read its C++
  ([a native can be a stub](../../../docs/knowledge/natives-that-are-stubs.md)).

## The rules (protocol, section 5)

1. Reuse the library call the game's own GM command or QA tool makes. No new game logic.
2. Validate every argument with a lookup that is safe on bad input before the first native call
   ([why](../../../docs/knowledge/bad-input-stops-the-process.md)).
3. Never pass a caller's path to a loader.
4. A player verb runs on the player's own game server and ends in exactly one `result` event.
5. Add a read alongside every change.
6. Keep the diff small: the scripts live in a fork.

What bridge 10's trials taught (2026-12-19):

- **Check what the client displays.** An effect present in the client archive can still produce nothing visible in the game. A successful bridge reply counts recipients, not rendered effects.

- **`OK <id> accepted` is not done.** Many verbs accept at once and report the outcome later as a
  `result` event; "it opened" or "it placed" is said only after that result says so, and a result
  that never comes counts as not done. Why: the game can still refuse (no lease, a clean running).
- **The game process that holds the character decides.** The lease is checked there and a window
  opens there; the service asks every listed process to hold the lease before a window, and
  treats the game's own refusal as final. Why: a forwarded request reaches a process that may hold
  no lease, and a window opened without one never answers.
- **A window answers only before its end and under the lease it was opened under**, and the
  service gives each opening its own id (`rc-<chronicle>-<n>`, `qs-…-<n>`). Why: a late or stale
  click must not count for a newer opening.
- **A refusal is one sentence in the protocol's form**, naming what was wrong and what happens
  next (`ERROR <id> <field>: <why>`, `ok:false` with `detail`).
- **In the fork: only the bridge's own files**, the smallest diff, no new edit to a stock script,
  and new state in script variables or a JVM system property, not new persistent objvars. Why: a
  handback must find nothing new to clean. Work on the fork's `magaoidh`; `master` mirrors upstream.
- **After a handback clean the character has no observer until its next login**: a player verb for
  them (`ask action=close` too) writes no result, and no `logout` event is written either. Send
  nothing that waits for one; the game's `CustomerService` log channel is the record of that logout.
  Why: the third trial's closes after a clean all timed out with a false warning, and a client's
  logout script waited 180 s for an event that never came (#596).
  Only a clean that ended `cleaned` closed the windows: read the event with `parseHandbackClean`, never
  `ev.type === "handback"` alone (a `stopped` or `failed` one leaves them up, and its observer answers a close).
- **Never guess who closed a window.** A confirmed close the service did not send is "closed in the
  game; the service does not know by whom" (`closedAsk`, `SentCloses` in `windows.ts`). Why: a
  console close was recorded as a later lease end and a later clean (#596).
- **A window's lease end is not 30 s sharp**: the game's look is a `messageTo` every 30 s, and
  up to about 40 s after the lease ended was seen. Wait 45 s before calling a window still open.
- **A wire change needs both sides, deployed in one pass** (service and game image, nobody
  online). Why: when `hello` lacks a mark the service requires, it refuses every bridge call but
  `hello`, `ping`, `whois`, status and the lease's renewal (0.59.0).

And from the engine: the method's name must not occur in `game any runScript gm.gm_bridge`
([console limits](../../../docs/knowledge/console-call-limits.md)); a console handler has no self
([what that rules out](../../../docs/knowledge/console-handler-has-no-self.md)); a script you
attach runs before the game's own and must answer `SCRIPT_CONTINUE`
([order](../../../docs/knowledge/script-attached-last-runs-first.md)); keep the file's line
endings.

## The places, in order

| # | Where | What |
|---|---|---|
| 1 | The issue in this repository | Why, what, done when; that it needs a game image; what survives a restart |
| 2 | `docs/design/gm-bridge-protocol.md` | The verb's row in the methods table, its parameters with their bounds, its reply or event. Write this first: it is the contract both sides are built to. Mark it "not in the game yet" until the game's side has merged |
| 3 | The game's repository, `script/gm/gm_bridge.java` | `public String <verb>(String q) throws InterruptedException { return handle("<verb>", q); }`, and a `case` in `handle`: answer there for a verb with no player, or fall through to `dispatch` for a player verb |
| 4 | `script/gm/gm_bridge_player.java` | For a player verb: the work, in the handler of `gmBridgeDo`, ending in one result event with `detail` (3,000 characters at most) and `objects` |
| 5 | `script/library/gm_bridge_lib.java` | Use its helpers for the query (`str`, `num` with bounds) and for events (`writeResult`). A new script the verb attaches goes in `script/gm/gm_<name>.java` |
| 6 | Compile it | Skill `swg-source-engine`, "Compile a script to check it" |
| 3a | The same file, `VERSION` | Raise the bridge's version by one with every change, in the same commit. `hello` reports it, and the verbs are read from the class, so nothing else is listed there |
| 7 | `drivers/swg-source/bridge.ts`, `BRIDGE_METHODS`, and `drivers/swg-source/hello.ts`, `BRIDGE_SINCE` | Add the verb's name (`bridgeLine` takes only these), and the bridge version that brings it (`hello.test.ts` fails on a verb with no row). The protocol's version table (section 6) gets the same row. A bridge that adds no verb but changes what a verb does or answers gets a row in `BRIDGE_ANSWERS_SINCE` instead (that raises `BRIDGE_NEWEST`, which `--bridge-check` asks for); a new `hello` field is read in `parseHello` and shown through `bridgeView` on the Now page (bridge 7's `detached=`; bridge 8's `builder=` and `builderCredits=`, also on the Settings page). A field that may be missing (an older bridge) is left out of `bridgeView`, never sent as false, so a page can say "not known" |
| 8 | `drivers/swg-source/gm.ts` (and `server.ts` for how the line is sent) | The caller. A player verb waits for its result event; a verb about a place is sent to the planet's process (the pid from `game enumerate`), not to `any` |
| 9 | A game that does not have the verb yet | Never find out by calling it: [a missing verb answers nothing](../../../docs/knowledge/a-missing-verb-answers-nothing.md). Call `verbs.need("<verb>")` (`drivers/swg-source/verbs.ts`) before the first call of every path that uses it: it refuses with the sentence that names both bridge versions. Where the work should go on without the verb (a world change is still placed when its place cannot be listed on the map), ask `verbs.has` and say in the result what was left out and why |
| 10 | The made-up game, `boot()` in `drivers/swg-source/story.test.ts` (or `gm.test.ts`) | The verb's replies, as the protocol says them; a test for the silent case (skill `gm-checks`) |
| 11 | The tool that uses it | Skill `gm-add-a-tool` |
| 12 | Documents | `docs/design/game-master.md` (the flow, and what survives a restart), [AGENTS.md](../../../AGENTS.md) section 7 and `docs/proposals/game-systems.md` (the system is now used), the changelog: "Needs the GM bridge at swgsource-dsrc `<commit>` or later" |

## Getting it into a game

- The game's side merges in its own repository, with its own pull request that links the issue
  here. Its commit message says what the verb does and what it relies on.
- The game's scripts are compiled into the game image. A verb exists in a game only after that
  image was built from the new commit and the game was started from it.
- **The game is restarted only with nobody online** (check first: it is cheap). That is the
  owner's to do, or to ask for. Never restart a game to try your verb.
- Until then the service's side must be safe to merge and run against the old game (row 9), and
  the README's status says "the game's side is not in the game yet".
- Then try it in game with a test character (skill `gm-in-game-test`): good input, bad input, a
  player who is offline, a planet that has not started. Write into the pull request what you saw.
- Remove "not in the game yet" from the protocol, and add what you learned to
  [docs/knowledge/](../../../docs/knowledge/README.md).
- **A release** for other servers: a new file of the bridge, or a new edit to one of the game's
  own files, goes into [bridge/manifest.json](../../../bridge/manifest.json) in the same change
  (`scripts/bridge-release.mjs` refuses a commit of the fork that changed a file it does not name).
  The fork's commit is tagged `gm-bridge-<VERSION>`, and the release is cut from the tag
  ([bridge/README.md](../../../bridge/README.md), "Cut a release"). A tag and a GitHub release of a
  fork are the owner's to make, or to ask for. The src tag is a commit of its own (bridge/README.md,
  "The src tag"): the script refuses the src fork's branch tip.
- **Installing over an older bridge is refused** by the release's `install.sh`, which changes
  nothing: take the old bridge out first (its uninstall steps), then install.
- `bun /app/swg-source-mcp.mjs --bridge-check` (in the service's container, or `bun
  dist/swg-source-mcp.mjs --bridge-check` with the service's settings) asks the running game `hello`
  and says whether its bridge is all the service uses: exit code 0, 1 or 2.
