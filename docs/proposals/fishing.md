# What a dockhand can know about a catch

**Not built (#568).** A dockhand can already offer directions or ask what was biting. Save
“That's a big one” for a game that can report the fish it just made. A fish arriving in a bag
could be yesterday's catch coming back from a friend. Give no catch credit. The
[dev trial of 2026-12-19](#dev-trial-2026-12-19) did not prove that a catch can be told from a
trade, so the dockhand reaction is not built.

This is the source comparison and fallback in [the fishing issue](https://github.com/magaoidh-swg/swg-gamemaster/issues/559),
with the later check in [#568](https://github.com/magaoidh-swg/swg-gamemaster/issues/568).
The bridge player script handles neither the catch request nor the inventory gain. The trial
reached the game's “caught” state and landed no fish, so the cases below stay **unverified on a
test stack**. Paths use the
[study's notation and C++ revision](game-systems-and-hooks.md#how-to-check-the-findings).
The scripts and tables are from [SWG Source at 9bcdfaa9](https://github.com/magaoidh-swg/swgsource-dsrc/tree/9bcdfaa9eff321d2def62302c074a556b1bd8d4a/sku.0/sys.server/compiled/game).

## From the pole to the bag

The pole's menu queues a command or stops fishing (`S/fishing/pole.java:57–80`).
`S/library/minigame.java:71–79,144–228,308–310,329–358` attaches `fishing.player`,
marks the pole in use and keeps the cast location, pole, marker, action and status in
temporary script variables. Stopping clears them. Combat and swimming interrupt the game.
The window, ticks and reel messages run on the player (`S/fishing/player.java:15–60,89–257,275–306,414–425`).

```mermaid
sequenceDiagram
    participant P as Player script
    participant M as Fishing library
    participant B as Inventory
    P->>P: handleCaughtSomething(castLoc)
    alt Active cast, FS_CAUGHT
        P->>M: spawnFishingFish
        M->>B: Try to create the selected item
        opt Valid item
            M->>M: Try setFishData, then run elusive roll
        end
        M-->>P: Item ID or null
    else Active cast, FS_LOOT
        P->>M: spawnFishingLoot
        M-->>P: null in this build
    end
    P->>P: Notify for a valid ID and stop fishing
```

The request carries a location. The handler checks the active session, arguments and status
before it even tries creation (`S/fishing/player.java:439–481`). The distinction between
**junk selected as a fish** and **the separate loot branch** matters here.

| Case | What the game does | What a story can conclude |
|---|---|---|
| Fish | `S/library/minigame.java:13,1285–1379` uses the planet table on rolls 1–94. For example, `D/fishing/fish/naboo.tab:3` names `blowfish_naboo` and `D/fishing/fish/fish_template.tab:1–3,12` gives its template and length range. | Check the returned object against a known fish row and the completed metadata below. |
| Weeds | A missing selection or empty template string can create two units of greens and return null (`minigame.java:1303–1307,1322–1326,1550–1558`). | An inventory gain can accompany a failed catch. |
| Junk or loot | The other rolls use `D/fishing/loot/generic.tab:3`, including an aquarium part. Static items can be created before the fish data lookup. Separately, `spawnFishingLoot` always returns null here (`minigame.java:1312–1343,1559–1582`). | Reject both. A valid item ID or the stock catch message alone is insufficient. |
| Full inventory | Both routines check free volume before creation (`minigame.java:1297–1302,1570–1575`). | Silence could also mean creation failed or a callback was missed. |
| Trade or bag move | An existing fish can retain its original markings. | Even a matching catcher can get their own fish back. Ignore it. |
| Repeated delivery | The catch request and inventory event have no common cast ID. Contents can arrive separately. | Never count callbacks. Consume a verified interest at most once. |

`setFishData` can return false and its caller ignores the result. It writes persistent
object variables `fish.name`, `fish.catcher`, `fish.location`, `fish.stamp`, `fish.time`
(when available) and `fish.length`. It stores `fish_xp` in memory, which alone proves no XP
award. Resources and chum can go inside the fish (`minigame.java:14–20,1341–1343,1381–1505`).
The elusive roll can grant a badge, attach a script, update the player's stored count and
queue a leaderboard entry (`S/library/fishing.java:216–252`). Leave all of that to the game.

## What the service could hear and say

1. **With bridge 10 today**, check `hello` on the running game. The [protocol](../design/gm-bridge-protocol.md)
   describes bridge 9 at the service revision studied. In the game, `S/gm/gm_bridge.java:59–67` and
   `S/gm/gm_bridge_player.java:55,197–208,251–286,319–327,625–671` provide leased, expiring
   interests for a task, group or collection slot. An interest is a request to hear one
   confirmed fact for a character and story run. None confirms a catch. A group interest
   could cue a fishing party's welcome. Use `waypoint` for a checked shore location and
   `scene` with `actor do=say` for a dockhand who answers a greeting. A player's tale stays a tale.
2. **Without editing fishing**, a test observer could listen for `handleCaughtSomething`
   and `OnContainerChildGainItem(item, source, transferer)` on the player. The latter
   propagates up containers (`G/object/ServerObject.cpp:7363–7367`,
   `G/object/CreatureObject.cpp:13052–13074`). Save candidate IDs briefly in either order,
   then check ownership and markings one tick later. Always return `SCRIPT_CONTINUE`.
   The [newest script usually runs first](game-systems-and-hooks.md#dispatch-and-its-limits).
   Fishing can run before the login observer and clear status. Creation precedes the
   markings. Neither a longer time window nor polling the bag recovers the local return
   value. Reject this approach for credit, even if a demonstration looks convincing.
3. **For a precise cue**, add one guarded call in `S/fishing/player.java:466`, immediately
   after assignment to `myCatch` inside `FS_CAUGHT`, before line 467. Allow roughly
   three to five lines including error containment. Put the checks in a bridge helper.
   Require an active leased interest, a valid returned ID still held by the player, an
   allowed species and template, positive length, matching cast location and fresh time.
   Skip incomplete data. Never call either spawning routine or roll again. Extend
   `interest` with a negotiated fish kind and pass only the run, participant identity and
   size category needed for a private `narrate` line. Keep the catcher and coordinates
   local. A large catch could earn a tip about a quiet inlet.

## Boundaries and removal

At 500 players the existing eight slots each allow 4,000 entries. Reuse those slots.
Checking only at the return avoids processing every bag movement. Coalesce by run,
participant and interest generation before writing. Record consumption once in the service
before speaking, so replays after a restart stay silent. Reject expired runs, stale events
and full queues. Never block fishing on a model or service reply.

The line earns no arc entry, credits, item or XP. Stock rewards stay outside the service.
Any separate approved gift must use `grant` and the [budget rules](../design/game-master.md#budgets)
for level, character day, agent day and arc. Count credits at face value, each item at
1,000 and ten XP at one credit when applying budgets. Record grants even with caps off.

On shutdown clear interests while reachable. On lease expiry skip the call, discard pending
work and never reconstruct a catch from inventory. Logout clears local interests. To remove,
disable the story, revert the call before removing its helper and kind, rebuild and check
ordinary fishing. No client, engine or database change is needed.

## Work in order

1. **Prove one catch on a test stack.** Done when a trace compares both callbacks with
   the returned item for every row above, including a returned trade and duplicate messages.
   Compare with the observer off for unchanged rolls, bait, items, XP and elusive rewards.
   Drop uncertain cases. Keep the stock edit out if the story needs only a greeting.
2. **Let the dockhand respond once.** Done when one enrolled angler hears the approved
   private line once for a verified fish, all other cases stay silent, and replay, logout,
   loss of service and removal leave fishing unchanged. Compare tick time and event backlog
   with the feature off, idle and busy at 500 players before enabling it.

## Dev trial, 2026-12-19

The fishing issue asked for a check on the dev stack that a catch can be told from a trade,
then one dockhand reaction only if that held. The dev trial of 2026-12-19 set a test
character up at a shore with a pole and bait, attached an observer, and used the stock
fishing command and window.

**What was tried.** A real cast with the stock fishing window. The observer listened for
inventory gains. The game's own catch marks were read in the source: each caught fish is
stamped with the catcher's name, time and place.

**What was seen.** A catch reached the game's “caught” state in the stock fishing window.
No fish landed. The test client kept being dropped after a cross-planet move, a game fault
unrelated to fishing. The observer saw the stock creations of the pole and bait and nothing
else, so the comparison of both callbacks against a returned item, a returned trade and
duplicate messages was not made.

**What was not tried.** A landed fish. Whether the stamp is readable at the moment the
catch and inventory callbacks fire. A returned trade of the same fish. Duplicate deliveries.
The dockhand reaction.

**Conclusion.** Not built. It is unproven that a landed fish's stamp is readable at the
moment the callbacks fire, and the reaction is low value against the client time needed. If
this is ever picked up, one check would settle it: land one fish without the client drop,
and at the moment those callbacks fire read whether the catcher's name, time and place are
already on the item; then return that same fish by trade and confirm the callbacks cannot
tell the two arrivals apart.
