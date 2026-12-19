---
name: swg-source-chronicles
description: Writing a quest into a player's journal on a SWG Source (NGE) server with the game's Chronicles system through chronicle - choosing relics, the kinds of task, putting a waypoint on every step, pairing a task with a scene, and managing a running quest. Use when a story needs a journey, objectives the player can see, or the game's own quest rewards.
---

# Writing a chronicle

**Objectives in any order.** Tasks run one at a time, in order, unless a task has
`with_previous: true`: then it is open together with the task before it, the journal shows both,
and the player does them in either order. Up to four together, and only one travel task among
them. What follows opens when all of them are done. `advance` takes `task` (the task's number)
when you resolve one of several open objectives yourself.

**Things to find.** A task with `find: true` (no relic; planet, x, z and place required) is an
objective the game cannot complete by itself. Start the quest, then place the thing with
`prop`: `chronicle` is the quest's id from the result, `task` is the find task's number,
and `x`, `z` put it at the waypoint. It completes when the player opens or uses the object, and
not before, and they are shown the `text` you gave it. Use it for a cache at the end of a
journey, a datapad a courier dropped, proof left at a camp.

**Quests that pay and continue by themselves.** Give `rewards` (items, credits, xp, a buff, or `loot`: rolls of a reviewed loot table) and
the server grants them the moment the game reports the quest complete, once, with no agent
connected. Give `then` (a whole quest: title, text, by, tasks, its own rewards and then) and it
starts when this one completes, up to five in a chain. Promise in a quest's text only what its
rewards hold. An abandoned quest pays nothing and ends the chain. Keep rewards small: what a quest
pays is held to the reward table for the character's level and to the day's budgets when you write
it (every quest of a chain, with the experience the game itself pays for completing each), and a quest above them is parked for a person before anything is
written (skill `swg-source-game-master`, "What you may give"). A quest with no credits is the
common case in the game itself. With `story=<id>`, each task
done, the payment and the next quest are logged in the story, so you can read later how far the
player got.

**A reward the player chooses.** Give `choose`, 2 to 8 rewards each with a `label`, and when the
quest completes the server opens a list window and pays the one the player picks, once, besides
`rewards`. It is the game's list window, not its quest reward window: that one opens only for the
game's own quest tables, which a Chronicles quest does not have. Write each label as the player
reads it ("A field medic's kit"), never the item's code name, and only what the option pays. Every
option is held to the reward table with `rewards`, and the budgets count the most valuable one
until the player picks. A window they close, or lose at a logout, opens again at their next login,
or when they speak near one of this server's characters; nobody picks for them, and a choice not
made in 14 days pays nothing. `history` shows a choice not made yet. A story's quest takes `choose`
the same way. Do not open another window for the player (an `ask`) while theirs is up: it would
cover it.

Chronicles is the game's player-made quest system. A chronicle shows in the player's journal with
your title and text, runs its tasks strictly in order, and pays quest experience when it
completes. Each task is built on a **relic**, which fixes what the player has to
do. You write everything the player reads.

Plan the story first (guide `swg-source-storytelling`). A chronicle is the skeleton of the journey;
it is not the story.

## Finding relics

`catalog kind=relic query=<words>`. Each row shows the relic, its kind and its data.

| UIType in the row | Task | What the data says |
|---|---|---|
| `Kill` | Defeat `count` creatures | `creature_name:` one creature, or `social_group:` a whole group (any Tusken, any Nightsister) |
| `Kill` with a message | The same, each kill has `drop` percent chance to count | Use for "search the bodies" |
| `Location` | Travel to a place | `waypoint:planet,x,y,z,…,Name`. `relic_goto_global_generic` goes anywhere you say |
| `Message` | A comm call from the speaker. The game means it to complete six seconds after it starts, but on this game one was seen to stay open: check it (Limits) | `appearance:` the speaker's portrait, `display:` their name. `relic_comm_message_box` is a plain window |
| `Craft` | Craft `count` of an item | `template:` the item |

The first number of `relic_data` is the relic's level. Search by what you need: `relic_comm` for
speakers, `relic_goto_tato` for places on Tatooine, `relic_destroy_tusken` for a creature.

Perform and retrieve relics do not work; the tool refuses them.

## Rules that make a chronicle playable

1. **Every step says where.** The game shows a waypoint only for travel relics. On every hunt and
   craft task give `planet`, `x`, `z` and `place`, and say in the task text what is there. A
   player who does not know where to go has been given a chore, not a quest.
2. **A hunt needs something to hunt.** Either the creature lives at the waypoint already (check
   with `find` in the spawn data, or send the player to a place you know), or you put it
   there: when the travel task before it completes, cast them with `scene` (`hold=false`) or
   `spawn` at the player, and set the task's `target` to that same creature name so the kills
   count. When spawning is refused and the quarry's exact location is unknown, a verified landmark
   can mark the start of the search. Use a suitable Kill relic for the quarry and describe the
   waypoint as a trailhead.
3. **Balance to the player.** A relic's level and the creatures it names should suit the
   character's level from `situation`. For creatures you spawn, the scenes guide has the rule.
4. **Open with a voice.** A Message task first, from someone with a reason to ask. Close with one
   too, so the ending is told and not just a counter reaching its number.
5. **Short.** Three to six tasks. Twelve is the limit, not the target. A player can hold four
   chronicles at once; check `action=status` before adding one.
6. **Travel is part of it.** One to three legs, each with a reason. Do not send a low-level
   character across hostile country.

## Pairing with a scene

A travel task brings the player to the place. Watch for it:

1. `chronicle action=status` shows which task each chronicle is on. Poll it while the player
   travels (every 20 to 30 seconds is enough).
2. When the travel task is done, stage the scene there (`scene`).
3. If the scene itself is the objective (a conversation, a choice), write the story of the lore
   with a scene step: its runner completes the step when the scene resolves. A Message task right
   after it carries the outcome.

## Managing

- `action=status`: the active chronicles and their current task.
- `action=advance`: completes the current task. It is a request, made only in a turn the player's
  own tell started and held by what the server lets a player ask for themselves; it is a gift too,
  since completing the quest pays its rewards and the game's own experience. Use it to free a player
  from a task that cannot be done, when they ask. Say what you did. Advancing a quest this server did
  not write waits for a person.
- `action=abandon`: removes a chronicle you wrote that went wrong. A request, as `advance` is. Never
  abandon a chronicle the player made or received from another player: check the chronicler's name
  in `status`.

## Limits

- The player progresses only while online.
- There is no "talk to this NPC" task. A conversation is a scene.
- Titles are at most 60 characters, the description 500, a task text 300, a message 500.
- The game pays quest experience for a completed chronicle, and nothing else: no tokens and no
  rating. A reward of your own is a separate, deliberate `grant` when `status` shows the
  chronicle gone from the active list, with the usual rules. Say in the quest text what is
  promised, and keep the promise.
- **Treat every Message task as one that may need `action=advance`.** A comm call from a speaker
  relic is meant to complete six seconds after it starts, whether its window is still up or not,
  and a plain window (`relic_comm_message_box`) when the player presses OK; on this game each was
  seen to stay open, and nothing in the game completes it later. Check `action=status` a minute
  later: if the Message task is still the open task, it needs `action=advance`. A Message task left
  open at a logout never completes by itself.
- A kill counts when the player or their group did most of the damage and is near the corpse. It
  does not count if NPCs did most of it, so do not send strong allies along.
