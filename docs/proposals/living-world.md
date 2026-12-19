# Living world: AI-directed scenes, quests and story arcs

**Status: proposal, partly built.** Built: scenes and narration (section 5.1: `scene`,
`actor`, `scene_events`, `narrate`), the situation report (section 5.0:
`situation`), AI-written chronicles (section 5.2: `chronicle`) and the first part of the
store (section 4: `story`, the brief and log of a story); see the
[tool reference](../tools/swg-source.md) and [how it fits together](../design/game-master.md).
Roles (section 5.6) are built as scoped tokens; see [the server page](../mcp-server.md).
Arcs and phases (section 5.1), the ledger with its payouts (section 5.5) and towns that change
with an arc (section 5.3, as `world`) are built. Not built from section 5.3: changing the
game's own spawners, named regions and weather. It
records what the game already offers, what that makes possible, and a design to build on it. It
covers SWG Source (NGE) first; Core3 differences are in the last section.

Findings marked *verified* were read in the server's scripts or C++ code. Findings marked
*inferred* follow from that code but were not proven. The [spikes](#10-spikes-to-run-first) list
what has been proven in game and what has not.

## 1. What we want

An AI game master that does more than answer requests:

1. **Scenes.** It spawns an encounter, watches what the player does and says, and plays the NPCs:
   they speak, react, attack, flee. When it ends, the player gets a piece of story.
2. **AI-written quests** using the game's own Chronicles system, so they appear in the player's
   journal like any player-made chronicle.
3. **Towns that change.** A town's population, guards, banners and props shift with events.
4. **Slow-burn arcs.** A story that unfolds over days or weeks in phases, with smaller, cheaper
   models handling the moment-to-moment beats inside a phase.
5. **Memory.** Arcs are stored, archived, and can be replayed or used as the seed for new ones.
6. **Stakes.** Recurring named characters, factions that gain or lose ground, and rewards for the
   players who took part.

## 2. What the game already has

### 2.1 Sensing: what a script can notice

All *verified* as triggers in the script engine.

| The game can tell us | How | Caveat |
|---|---|---|
| A player said something near an NPC | `OnHearSpeech(self, speaker, text)` on any object within chat range | No setup call: attaching a script that implements it is enough |
| A player came near, or left | Trigger volumes (`OnTriggerVolumeEntered/Exited`), location targets (`OnArrivedAtLocation`), named regions (`OnEnterRegion`) | Trigger volumes must be created from a script on the object itself |
| An NPC was attacked, hurt, defeated, and by whom | `OnCreatureDamaged`, `OnIncapacitated`, `OnDeath`, hate-list triggers | |
| A player died, logged in or out | `OnIncapacitated`, `OnDeath`, `OnLogin`, `OnLogout` | Planet change probably arrives as a login (*inferred*) |
| A player gave an NPC an item | `OnGiveItem(item, giver)` | |
| A player emoted at an NPC | `OnSawEmote` plus a look-at-target check | Fires for everything within 4 m; the target is not passed |
| A player looted, crafted, received an item | `OnLootLotterySelected`, `OnCraftedPrototype`, `OnContainerChildGainItem` | |
| A player entered a building | `OnReceivedItem` on the cell | The script must sit on the cell |
| A player mounted | Nothing | Poll a state flag |

### 2.2 Acting: what a script can make happen

All *verified*.

| We can | How |
|---|---|
| Make an NPC say any text | `chat.chat(npc, text)`. The game's own "ventriloquism" command does exactly this |
| Animate and set mood | `doAnimationAction`, `setAnimationMood` |
| Move an NPC | `pathTo`, `follow`, `loiterLocation`, `wander`, `faceTo`, `stop`, `setPosture`, patrol paths |
| Start and stop a fight | `startCombat` + `addHate`; `stopCombat` + `clearHateList`; `flee` |
| Hold an NPC safe until a cue | `setInvulnerable` |
| Change who an NPC is | `setName`, `setObjectAppearance`, `dressup.dressNpc`, `equipOverride`, `factions.setFaction`, `setLevel` |
| Give an NPC new behaviour at runtime | `attachScript` |
| Spawn and remove | `create.object(name, location, level)`, `createObject`, `destroyObject` |

### 2.3 Narration: how the player is told

| Channel | Free text? |
|---|---|
| System message, quest-channel message | Yes |
| Area, planet and galaxy broadcast | Yes |
| Pop-up window (`sui.msgbox`) and text input (`sui.inputbox`) | Yes |
| In-game mail, including to offline players | Yes |
| Waypoint with a name | Yes |
| Comm window with an NPC portrait | Only through a carrier string: a string-table entry whose text is a placeholder that we fill at runtime. Chronicles does this with `saga_system:holocron_string_message` (*verified use; that the entry is a bare placeholder is inferred*) |
| Floating text over an object | Carrier string only |
| NPC conversation window | Carrier string only, and with a catch: when the player picks a reply, the script learns only which string-table key was picked, so several free-text replies on one carrier look the same. Reading the player's spoken reply with `OnHearSpeech` avoids this |
| Sound, music, visual effects, video | Existing client assets only |

### 2.4 Chronicles

Chronicles (in the code: "PGC", player-generated content) is the game's player-made quest system.
A quest is a holocron object with up to 12 tasks; each task is built from a "relic" the creator
owns.

**An outside game master can author one without the player touching the quest builder**
(*verified in code, not yet run*):

- A message handler on every player, `handleSharedPgcHolocronCreation`, builds a holocron from a
  dictionary with no window and no countdown. With `isShared` set it skips relic costs, the task
  limit from the creator's skill, and the creator's rewards.
- Title, description, per-task title and description, and the custom message on loot and comm
  tasks are free text, stored on the server and sent to the client.
- The creator can be credited to a named persona, so the journal shows a chronicler of our
  choosing. The game decides "someone else's quest" by account id; the bridge gives the player's
  own, so there is no rating window and no token payout ([why](game-systems.md)).
- After creation, a kill or craft task can be pointed at any creature or item by setting values on
  the holocron.
- `pgc_quests.activateQuestHolocron` starts it. Progress is readable, and a task or the whole quest
  can be completed or abandoned from script.
- Items placed in the holocron become claimable rewards. Completion pays quest experience and
  chronicle tokens by the game's own rules.

Task types available:

| Task | What the player does | Notes |
|---|---|---|
| Destroy | Kill N of a creature or social group | 468 relics; target can be overridden |
| Destroy and loot | Same, with a drop chance and a custom message | |
| Go to | Reach a location | A generic relic accepts any coordinates |
| Comm message | Receives a comm call with a portrait, free text | The game means it to complete six seconds after it starts; seen to stay open, so it may need `advance` ([what completes it](../knowledge/comm-call-face.md#what-completes-a-message-task)) |
| Craft | Craft N of an item | 281 relics; item can be overridden |
| PvP objective | GCW kills | |
| Perform | Entertain for a time at a place | Looks broken in stock data (*inferred*); fixable per quest |
| Retrieve item | | No progress handler exists; unusable as it stands |

Limits: 12 tasks, run strictly one after another; 4 active chronicles per player; every task must
use a relic that already exists in the game's collection table; there is no "talk to an NPC" task
and a chronicle cannot spawn anything. The player must be online for progress.

That last limit is where chronicles and scenes fit together: **the chronicle is the journal entry
and the reward wrapper; the scene system supplies the NPCs.** A go-to task brings the player to a
place, our scene plays there, and our code completes the task when the scene resolves.

### 2.5 Systems that already run directed events

| System | What it does | Reusable part |
|---|---|---|
| Storyteller | Players place props, NPCs and effects for their own events; owned, auto-cleaned sets | Spawn-with-owner and cleanup pattern; the ventriloquism command |
| Event perks | Deeds that spawn temporary NPCs and objects with a lifespan | Lifespan that is recomputed on load, so cleanup survives a restart |
| Event-team invasion wizard | A GM sets creature waves, timing and broadcast text | A wave runner with free-text broadcasts |
| GCW city invasions | Phased attacks on Keren, Bestine, Dearic, chained by timers | A phase sequencer; guards and banners that follow a region's score |
| Restuss base builder | A controller with a phase number and a table of what stands in each phase | The clearest "phase swaps the scenery" mechanism |
| Aurilia village | Three-week phases on a master object, with per-phase spawns | Long phases measured against the clock |
| Bestine museum and election | A persisted master object that rebuilds the visible town state from its saved state on every boot | **The pattern to copy for arcs** |
| Holidays | Whole areas of a town switched on by a named event | Event-gated scenery, where areas were authored in advance |

### 2.6 State, time, factions, rewards

- **What survives a restart** (*verified*): values stored on a persisted object, up to 1,000
  characters each; persisted objects themselves, including NPCs and props we create; named regions.
  **What does not:** values on anything placed by the game's static world data (most town spawners
  and controllers), in-memory script values, cluster-wide data, running timers of the alarm-clock
  kind, weather, and event-gated scenery.
- **Timers:** a delayed message to a persisted object can be stored in the database and survive a
  restart, but it counts game time, so downtime probably does not count (*inferred*), and it
  carries at most 1,000 bytes. Calendar alarm clocks exist but are lost at restart. Every long event
  in the game copes the same way: it stores the next deadline as a value and re-arms on boot.
- **Scripts can write files but cannot query the database** (*verified*: the bridge already writes
  its event file; no script uses a database connection).
- **Factions:** a script can add points for either side in a GCW region, and city guards and
  banners already follow that score. NPCs can be given a made-up faction at runtime; players can
  only hold standing with factions the game data defines.
- **Rewards a script can grant:** items and tokens, badges, collection progress (which is also how
  titles work), buffs, experience, schematics, credits, loot-table rolls, GCW points, faction
  standing.
- **Player history the game keeps:** completed quests, badges, collections (including exploration
  badges and kill counters), play time. It keeps no travel log.

## 3. The hard limits

These shape the whole design.

1. **No new client content at runtime.** New item types, creature names in the name table, badges,
   titles, relics, voice lines, scenery areas and phase tables all need authored data, and most need
   a client patch. An arc must be built from what exists: existing templates, runtime names, free
   text in the channels of 2.3, and tables authored ahead of time.
2. **The game cannot be the clock or the memory for an arc.** Its timers and most of its town state
   do not survive a restart. Something outside must hold the arc and reapply it.
3. **A model is too slow to fight.** Seconds per reply. The engine's own AI runs combat; the model
   decides at beats.
4. **One bad call into the engine stops a planet.** Everything goes through typed, validated bridge
   verbs, as today. No agent-written code in this system.
5. **The player must be online** for anything that acts on them.

## 4. Architecture

```
  Director (large model, runs rarely)
     writes and revises arcs, phases, cast
        |
        v
  Arc store  (outside the game, with the MCP server: the source of truth)
     arcs, phases, cast, world changes, ledger, history
        |
        v
  Stage manager (small model or plain rules, runs often)
     turns "this phase is active" plus an incoming event into the next few actions
        |            ^
        v            |  events
  MCP server: scene, actor, narrate, chronicle, town tools; event stream
        |            ^
        v            |
  Game: arc master object, actor scripts, scene objects   (SWG Source scripts)
```

**The arc store is outside the game** because of limit 2. It is one embedded database file
(SQLite) in the MCP server's state folder: no database service, backed up by copying a file, and
the game's own Oracle database is never read or written by it. The server's HTTP interface stays
stateless (no per-client session); the store is data behind it, like the change journal today. The game holds only what it needs to put things back after a restart: on one persisted
"arc master" object, the id and phase of each active arc and the list of objects each arc owns.

**The MCP server is the clock.** It knows the wall-clock time and when the game came back up, so it
decides when a phase starts and reapplies the current phase's world changes after a restart. The
game side keeps only safety expiries, so that a scene or prop never outlives its arc if the server
outside goes quiet.

**Three tiers of model**, so cost follows importance:

| Tier | Runs | Does | Reads |
|---|---|---|---|
| People | Any time, in the Studio service ([studio.md](studio.md)) | Write or approve the setting, themes, server events, cast and arcs the tiers below work from | Everything |
| Director | When an arc is created, and at each phase change | Writes the arc: premise, phases, cast, what changes in the world, what ends each phase | The whole arc, the outcome so far, player history |
| Stage manager | On events during a live scene | Picks the next beat from the phase's plan; writes a line of dialogue or a short narration | The current phase and scene only |
| None (rules) | Always | Pre-loaded reactions ("at half health, say X and flee"), budgets, cleanup, expiry | Nothing |

The stage manager never sees or changes the arc as a whole, and it can only call scene tools. That
is what makes it safe to give to a small model.

### 4.1 What is stored

| Record | Holds |
|---|---|
| Arc | Title, premise, tone, factions involved, status (draft, scheduled, running, ended, archived), schedule, the template it was made from |
| Phase | Order, what starts it (a time, a count, an outcome), world changes to apply, scenes and quests it offers, what ends it, the branches that can follow |
| Cast member | A recurring character: creature template, name, look, home, faction, the id of its persisted NPC if it has one, a few lines of personality and what it knows |
| World change | One reversible change with its undo: a spawner swap, a prop, a guard nudge, a region |
| Scene | A live encounter: player, actors, budget, expiry, state |
| Ledger entry | Who did what in which phase, and whether they have been paid |
| History | What happened, in a few lines per phase, for the director and for later arcs |

Every world change is stored with how to undo it. Ending or cancelling an arc is then mechanical.

### 4.2 Replay and archive

An arc is created from a template: the same structure with the names, places and numbers left
open. When an arc ends it is archived with its history and outcome. A template can be run again
with different cast and places, and the director can be given past outcomes as material for the
next arc ("the smugglers you drove out of Anchorhead have regrouped").

## 5. The features, built from the blocks

### 5.0 Eyes and ears

Nothing above is worth much if the game master stages it blind. Before a scene or a quest it
reads the situation of the player it is for, in one call (`situation`, built):

| Part | Holds | Why a story needs it |
|---|---|---|
| Where | Planet, position, the city or the nearest one, a player city, indoors or out, day or night | The stage, and what it allows |
| War | The Galactic Civil War standing of this region, the planet and the galaxy | Who patrols here, who whispers, what can be done openly. City guards follow the region's score |
| Character | Profession and level, species, faction and standing, whether a Jedi, guild, group, what they are doing now, weapon, time played | Who the story is for: what they can do and care about |
| Nearby | Other players (profession, level, faction) and the kinds of NPCs, hostile first | Who would see it, who would join, who would interfere |
| Setting | The owner's note on what is particular about this server's world | What the game's data cannot say: for example that Jedi are rare and hunted here |

From it the game master writes a short **brief** before it changes anything: who the story is for,
what the place and the war mean for it, the hook, the journey, the turn, two endings, and what
bystanders will see. The skill `swg-source-storytelling` teaches this. Today the brief lives in
the agent's own context; when the arc store exists it is saved with the scene, so that a smaller
model running the beats works from the same plan.

Stories build up. A hook reaches the player, a chronicle sends them on a journey with a waypoint
on every step, the scene plays where they arrive, and the ending leaves a thread.

What the game cannot report, and the store will have to keep: the weather, a player's chosen
title, what they last killed and where they have been. A hidden game master (god mode) and
stealthed players are left out of the nearby list.

### 5.1 Scenes and puppetry

An actor is an NPC we spawn with one small script attached. The script reports what it senses
(2.1) to the scene's event stream and carries out actions (2.2) when told. A scene owns its actors
and removes them when it ends or expires.

- The stage manager is given the scene's plan and each event, and answers with actions.
- Reactions that must be instant are loaded onto the actor when it is spawned.
- The player talks to actors in ordinary spatial chat; the actor hears it. This is more natural
  than a conversation window and avoids its limit.
- Narration at the end goes out as a system message, and optionally as mail, so the player keeps it.

### 5.2 Chronicles written by the director

The director writes a chronicle as part of a phase; the server creates and starts it for a player
(2.4). Uses:

- the arc's "main quest" for each phase, visible in the journal;
- a personal hook for one player, built from their history;
- a wrapper around a scene: go to the place, the scene plays, the task completes.

Built as `chronicle`. Two things learned by playing one:

- The game shows a waypoint only for travel tasks. A hunt with no directions is a chore, so the
  tool puts a waypoint on any task, and the skill makes one mandatory on every step.
- A hunt task can count a creature the game master names, so the creatures a scene spawns at the
  waypoint are the ones the task wants.

### 5.3 Towns that change

A phase can list world changes for a place. Available today:

| Change | How | Survives restart |
|---|---|---|
| Who walks the streets | Change what a town spawner spawns, or add our own spawners | No: our own keeper is placed again by the service; changes to the game's spawners would have to be reapplied |
| Named characters appear | Spawn and name an NPC | No: placed again by the service within a minute |
| Props, barricades, banners, wreckage | Create objects | No: placed again by the service within a minute |
| Guards and faction banners switch sides | Add GCW points for a side in that region; the town's guards and banners follow | Yes, the score is saved, and it decays by itself over time |
| A zone with its own rules | Create a named region | Yes: the game saves a region (not built) |
| Weather | Set per planet | No, reapplied |
| A whole dressed area (as holidays do) | Only where the area was authored in advance | Reapplied |

The arc master reapplies the current phase's changes whenever the game comes back up.

**As built (0.23.0).** There is no arc master object in the game. The game master service is the
memory and the one that reapplies: nothing it places is saved by the game, so a restart always
returns a town to how the game built it, and the service places the current phase's changes again
within a minute. Built: characters kept at a place by our own keeper (the "our own spawners" row),
named characters, objects, war score pushes, and a planet's weather (issue #213; nothing in the
game changes the weather on its own, but it is not saved). Not built: changing the game's own
spawners, named regions, and dressed areas. How it works: [the design](../design/game-master.md), section 7.

### 5.4 Slow-burn arcs

A phase begins on a time, on a count ("thirty raiders defeated by anyone"), or on an outcome. The
MCP server checks these, asks the director to confirm or adjust the next phase, applies the world
changes, and tells players who took part (by mail if they are offline). Between phase changes
nothing costs anything unless a player walks into a scene.

### 5.5 Factions and rewards

- A phase outcome can move a region's GCW score, which the town already shows through its guards.
- Made-up factions work for NPCs. For players, an arc's "sides" are tracked in the ledger, and
  shown through the existing Rebel and Imperial standing where that fits.
- Participation is written to the ledger as it happens. Payout at the end of a phase uses the
  grants of 2.6, and waits for the next login for players who are offline.
- Rewards are picked from what exists: tokens, existing badges and collection pieces, items, buffs.
  A new badge or title for an arc is possible only by authoring it in advance (limit 1).

### 5.6 Different agents

The MCP server already serves instructions, tools and skills. Roles become a property of the token:

| Role | Tools it is given |
|---|---|
| Director | Arc store, town changes, chronicles, cast, history. No direct scene control |
| Stage manager | One scene's actors and narration. Nothing else |
| Storyteller | History and narration only: recaps, personal mail, a comm call from a cast member |
| Quest companion | Quest and history reads, narration |
| Support (today's game master) | Today's tools |

A storyteller token cannot grant credits, whatever its prompt is talked into.

## 6. What the MCP server would add

| Group | Tools |
|---|---|
| Scenes | start, end, list, extend |
| Actors | spawn, say, emote, move, face, follow, attack, stand down, flee, set reactions, despawn |
| Narration | to one player (message, pop-up, comm, mail), to an area |
| Chronicles | create and start for a player, read progress, complete a task, end |
| Cast | create a recurring character, place or withdraw it, read |
| Town | apply and undo a world change, list what an arc has changed |
| Arcs | create from a template, read, schedule, advance, cancel, archive |
| Ledger | record, read, pay out |
| History | a player's recent activity; an arc's story so far |
| Events | wait for the next event of a scene or an arc |

New skills: running a scene; puppeteering and pre-loaded reactions; writing a chronicle within the
relic limits; designing a phase; changing a town and undoing it; narration style; reading a
player's history; consent and limits. New system prompts: one per role.

## 7. What the game side would add

All in the SWG Source scripts, in the style of the existing bridge verbs:

- an actor script (senses, acts, holds pre-loaded reactions, expires);
- a scene object that owns actors and props and cleans up;
- the arc master object (saved state, ownership lists, reapply on boot);
- a chronicle entry point (create, credit, start, complete a task);
- verbs for the town changes of 5.3, each with its undo;
- a per-player activity log (travel, kills, deaths, quests) with a short memory, since the game
  keeps no travel log;
- events for all of the above in the bridge's event file.

## 8. Safety and consent

- **Opt-in.** A player chooses to be part of role-play. Scenes do not happen to people who have
  not asked.
- **Balanced to the player.** Anything a player is meant to fight is spawned at or near that
  player's own level, and at a strength (normal, elite, boss) that makes it a fight; scene actors
  default to the player's level. Fight events carry the damage dealt, so a director can see when
  an encounter was too easy or too hard and adjust the next one. A phase that many players of different levels
  take part in scales each encounter to the player it is staged for.
- **Budgets.** Per scene and per arc: number of spawns, duration, model calls.
- **Everything expires.** Actors, scenes and props carry their own end time.
- **Everything undoes.** No world change without its undo stored.
- **No-go places.** Not in instances, not in player cities without the mayor, not on top of
  another scene.
- **The owner approves town-wide and galaxy-wide changes**, as with today's wide broadcasts.
- **A stop switch** ends every scene and suspends every arc.
- **Text** from the model passes the game's existing text filter before a player sees it.

## 9. Core3 (Pre-CU)

Core3 has no Chronicles, collections or GCW region scores. It does have Lua screenplays with
observers for the same kinds of events (speech, damage, death, proximity), free-text NPC speech,
and this fork's game-master Lua module for spawning and sweeping. The arc store, the tiers and
the tools above are engine-neutral; the Core3 driver would implement scenes, actors and narration
in Lua, and leave out chronicles and GCW changes. This document does not go further into Core3.

## 10. Spikes to run first

Each is small and answers one question.

| # | Question | Done when | Result |
|---|---|---|---|
| 1 | Does the comm-window carrier string show our free text? | A comm call shows a sentence we wrote | **Yes.** The player read the sentence in the comm window, and with `portrait` set to a creature's template the window showed that creature's face |
| 2 | Can the bridge author a chronicle? | A chronicle with our title and three tasks appears in the journal, credited to a persona, and completes | **Yes.** A message, a travel task and a hunt, credited to a made-up chronicler, appeared in the journal and completed; the hunt counted three creatures spawned at its waypoint |
| 3 | Does an actor hear and answer? | A spawned NPC answers what the player says nearby | **Yes.** Every actor in earshot reported the spoken line, with no setup call, and answered in spatial chat |
| 4 | Does a pre-loaded reaction fire in a fight? | An actor speaks and flees at half health with no model call | **Yes.** The reaction ran in the same second as the hit. Thresholds fire in order even when one hit crosses several. Whether an actor survives to react depends on balance: see the note below |
| 5 | Does a town change survive a restart when reapplied? | A swapped spawner and a persisted prop are both back after a restart | **Yes for what was built.** Nothing is persisted: the service places a change again when its objects are gone. A keeper with three creatures and a tent were destroyed behind the service's back and were back 56 seconds later with new object ids; a creature destroyed alone was put back by its keeper. A restart of the whole game takes the same path (the start time of the game's container differs, so every change is placed again), which automated tests cover, and it was watched in game: 58 seconds after the game answered again, the changes were back. Swapping what one of the game's own spawners spawns was not built |
| 6 | Do guards follow a GCW nudge? | A town's guards change side after points are added | **Yes, when the score crosses from one side to the other; not from an exact tie.** The score moved within two minutes of the points. Theed's patrol spawner checks every five to seven minutes and replaces its patrol only when the region has crossed 50%: from the tie a new server starts at, 5,000 Rebel points (33% Imperial) changed nothing; after the region had been pushed to 60% Imperial and then to 42%, the Imperial scout trooper was gone and a Rebel sharpshooter stood in its place. Town guard spawners choose their side at each spawn; the test server has none placed. The points were given back afterwards |
| 7 | Does a login event arrive on planet change? | The event file shows it | **Yes.** A `login` event with the new planet is written about a minute after the character lands |

Also proven while running these: a system message, a pop-up window and an in-game mail from a
made-up sender all show free text; an actor takes a runtime name; "near" fires when an actor is
spawned next to a player.

Also learned with a test client left alone: a client that sends no chat and does not act for
about ten minutes stops receiving the game, and the chat server logs its avatar out, while the
game keeps the character in the world and writes no logout for it. So "who is online" is read
from both the chat server and the game's own events, and the union is used.

On balance: the test character carries a weapon with developer-level damage and killed a
level-90 boss-strength actor (130,000 health) in one hit. The event showed exactly that
(`damage=130000 health=0/130000`), which confirms that the strength setting took effect and that
the numbers in fight events are right. A fight against an ordinarily equipped character has not
been tried.

## 11. Order of building

1. **Scenes.** Actor script, scene and actor tools, narration, events and the wait tool. Result:
   a directed encounter that reacts to speech and combat. **Built**, without a separate scene
   object: actors carry their scene id and expire by themselves, which has been enough so far.
2. **Chronicles.** The entry point and tools. Result: AI-written quests in the journal, and scenes
   wrapped in them. **Built**, together with the situation report of section 5.0.
3. **Arc store and director.** Arcs, phases, cast, the clock, reapply on restart. Result: a
   multi-day arc with phases.
4. **Towns.** World changes with undo. Result: a town that visibly changes with the arc.
   **Built** as `world` and a phase's `world` list.
5. **Ledger, rewards and history.** Result: participation is remembered and paid; arcs can be
   archived and replayed. **Built**: a phase's rewards, payouts held until the next login,
   `history`, and an ended arc written again as a new draft.
6. **Roles.** Scoped tokens, per-role prompts and skills.

Each step is usable without the next.
