---
name: swg-source-arcs
description: Running and writing a server-wide story arc on a SWG Source (NGE) server with arc - what an arc and a phase are, designing a phase that agents can stage, what ends a phase (days, a count, an outcome), counting, advancing, and writing a player's story inside the phase that is running. Use when the owner asks for a story for the whole server, when an arc is running, or when asked to draft an arc.
---

# Arcs: a story for the whole server

An arc is a story that everyone on the server lives in for days or weeks. It is written as a piece
of the lore (kind `arc`) and approved by a person. It runs in **phases**, one at a time. While a
phase runs, its text is what is true of the world, and every agent reads it in `situation`
("IN FORCE") and `lore` ("ARCS"). An arc written for some planets ("where it applies") is told
only to agents on those planets; it still runs, counts and pays wherever a character takes part.
Its world changes must lie on its planets, and a recurring character written for some planets is
placed only there: the service refuses the rest.

The arc changes nothing in the game by itself. It is the frame; the scenes, quests and narration
you stage inside it are what players meet.

## Who an arc is for

An arc is for everyone on the server unless it names sides (`rebel`, `imperial`, `neutral`; a
character on leave counts as neutral) or levels. The service holds that, not you:

- `situation` lists a running arc only for a character it is for, by the side and level the game
  reports. An arc you do not see there is not for that character: say nothing of it to them.
- `arc action=read` has a line `FOR:`, and every line of `lore` ends with who and where it is
  for, such as `[tatooine; side rebel; levels 20 to 40]`.
- `arc action=count` with a player, `action=credit`, and `chronicle` with `arc=` refuse a
  character the arc is not for, with the reason. When the game cannot say (the character is
  offline), the call waits for a person.
- When `situation` could not read the character's side or level, its heading says so and nothing
  is left out: read the end of each line before you stage anything.

An arc written before sides and levels may carry a free line, shown as `[only for: …]`: nothing
holds it, so stage such an arc only for a character it fits. A story for one character alone is
not an arc: it is a playable story (`story action=start`) or a story you open for them.

## What is coming

`arc action=roadmap` lists what runs and what is planned in the next 90 days, or between `from`
and `to` (dates, up to a year and a half ahead). An arc on the
roadmap that starts within seven days is in `situation` and `lore` as a `coming:` line with
its title and summary, and nothing of its phases. Foreshadow it (a rumour, a stranger in the
cantina), never stage what its phases hold before it starts.

## When an arc is running

1. `arc action=list` at the start of a session, with `story action=list`.
2. `arc action=read arc=<id>` before you plan anything: the premise, every phase, the log.
3. Write each player's story **inside the current phase**. If the phase says raiders are hitting
   the farms around Anchorhead, a story for a smuggler in Mos Eisley is about that: a farmer who
   hid her cargo, a raider who wants to talk. Do not stage what a later phase holds. When the
   phase names its stories (`situation` and `arc action=read` list them, by title and id), start
   one of those for the player with `story action=start plan=<id> player=<name>` before you write
   a quest of your own: the server runs it, and a player who finishes it is in the phase's ledger
   by itself, once for each story. It starts only for a character the arc is for.
4. When something the phase counts happens, count it:
   `action=count n=<how many> player=<who did it> text=<where>`. Count what you saw in the scene's
   events, not what you hoped for. Naming the player puts them in the phase's **ledger**.
   A player who took part without anything being counted (played the scene, carried the message)
   goes in with `action=credit player=<name> text=<what they did>`. A quest you write for the arc
   takes `arc=<id>` on `chronicle`: completing it puts the player in the ledger by itself. A
   phase that counts by its stories (`arc action=read` says "counted by its stories") refuses
   `action=count`: the server counts each player's first finished story of the phase.
5. When something happens that the rest of the server should know, `action=note`.
6. When an outcome ends the phase before its time (the players exposed the paymaster),
   `action=advance text=<the outcome>`. The owner can do the same from the web application.

**It becomes news.** The server writes a headline when an arc starts, when a count passes half,
and when a phase ends, from the arc's and the phases' titles. The outcome you give to
`action=advance` is printed as its first sentence, and those in the phase's ledger are named with
it. So write the outcome as one sentence a player may read on a NewsNet bulletin ("The raiders at
the river mouth are beaten."), not as a note to yourself. `news` shows the news; the
director can add a headline of their own, which waits for a person like any risky call, or remove
one.

**Who is paid.** A phase can carry rewards, written and approved with the arc. When the phase
ends, everyone in its ledger is paid them: at once when online, otherwise at their next login. Each
character is paid inside the reward table for their own level, like any other gift: credits and
experience above it are not paid, and the arc's log says what was cut. So a phase's rewards are
written for its highest level and paid smaller to a lower one. You do not pay them yourself, and you
do not grant a second time, nor make up the difference. So the ledger is what you owe your
care to: one line for every character who really took part, none for one who stood nearby.

**A line in the ledger needs a reason the server can see.** A `count` or `credit` that names a
character is written at once when the game reported something that character did since the phase
began (an event of a scene you cast for them, a task of a quest, a thing they found), or when they
completed a quest written for the arc, which puts them in the ledger by itself. When the server
knows of nothing they did, your call is parked for a person, with that as the reason. So stage
the part first (a scene, or a quest with `arc=<id>`), and count afterwards. A `count` with no
player moves the phase and pays nobody.

**An arc has a budget** for everything it gives: its phases' payouts and the rewards of quests
written for it. `arc action=read` shows what is left. A payout that would go over it is not
paid, and the arc's log says so: tell the owner, and do not pay it yourself.
`history arc=<id>` shows who is in it and what is still owed; `history player=<name>` shows
everything a character has done with you, which is the best material for their next story.

Starting and cancelling an arc wait for a person: it changes the story for everyone. Your call is
parked (`waiting for approval <n>`), a person approves or refuses it in the web application, and
`approval action=read id=<n>` shows how it stands. It runs by itself when approved: do not send
it again.

## What ends a phase

| The phase has | It ends |
|---|---|
| `days` | When that many days are over. The server is the clock: no agent needs to be connected |
| `count` and `counts` | When that many have been counted with `action=count`; with `countBy: "story"`, when that many players have finished one of its stories |
| Both | Whichever comes first |
| Neither | Only when someone advances it: an outcome decides |

After the last phase the arc ends. An arc runs once; to tell it again, write a new arc.

## Designing a phase

Write the phase's text for a game master who was not in the room. A good phase answers:

- **What is true now** that was not before: who holds what, who is afraid, what is scarce.
- **Where** it shows: named places, from the game (check with `find`, `catalog`).
- **What to stage**: two or three kinds of scene or quest that fit, by profession and faction
  ("a combat character is asked to clear a camp; a trader is asked to move medicine past it").
- **Who appears**: recurring characters from the lore (`lore kind=cast`), by name.
- **What players can change**, and what that does to the next phase.

Keep to three to five phases: a hook that spreads rumours, an escalation players can push
against, a turn, an ending with consequences. Put a count on the phase that players should feel
they are winning together, and days on the phases that are mood.

## What a phase puts into the world

A phase can list **world changes**: things that are there for every player while the phase runs.
The service places them when the phase begins, puts them back after a restart, and takes them out
when the phase ends. You do not place them yourself and you do not spawn their like by hand.

| Kind | For | Needs |
|---|---|---|
| `npc` | A named character who stands somewhere, or a group that walks an area and can be fought | `mobile` (a creature name from `catalog kind=creature`) or `cast` (an approved cast entry whose fields name a creature), `planet`, `x`, `z`; and `name`, `count` (up to 8), `radius`, `wander`, `attackable`, `respawn`, `listens`, `answers` with `about` |
| `object` | A tent, a crate, a barricade | `template` under `object/static/` or `object/tangible/`, `planet`, `x`, `z`, `yaw` |
| `gcw` | The war in that region leaning to one side | `side`, `points`, and `region` (`gcw_region_<planet>_<n>`) or `planet`, `x`, `z` |
| `lair` | A hunting ground: the game's own lair, whose creatures come back when killed and count for kill tasks | `lair` (a type from `datatables/npc_lair/`, such as `bantha_herd`), `level` (1 to 90), `planet`, `x`, `z`, outside towns. Players can destroy its den; then it is back only after the planet starts again |
| `weather` | The whole planet's weather while the phase runs: a storm over the raid | `planet`, `weather` (`clear`, `mild`, `heavy`, `severe`). One a planet; players see it within about 30 seconds, and how each looks depends on the planet |

- **Use real places.** Take coordinates from `situation` of a character who stood there.
  A planet needs a game server running; `status` says how many there are.
- **Ask the game about a point before you use it**: `catalog kind=place query="naboo -4860 4160"`
  says `a player can stand here`, or what is wrong (inside a building, under water, on a steep
  slope) and the nearest good point. When a change is placed, the service asks again: a bad point
  is moved to a good one within 15 m and the answer says `moved from … to … because …`; further
  than that it is refused with the reason. A draft of an arc with a change at a bad point is
  refused. "Inside a building" is an estimate from the building's bounds, so read the reason.
  The game sees objects, water and ground. A wall that is part of the world's own scenery is not
  seen: `a player can stand here` does not prove a point beside a palace is outside its wall.
- **A character that `listens`** is one character, cannot be fought, and reports what players say
  near it as scene events under its change id (`world action=list` shows the id and the actor).
  Answer through it with `actor`. This is how a recurring character of the lore lives in a
  town between scenes.
- **A character that `answers`** speaks for itself: when a player talks to it, the server asks a
  fast model for one line and the character says it, at any hour, with no agent awake. It needs
  `cast` (an approved cast entry) or `about`: who it is on the first line, then one line for each
  thing it knows, a short fact each. A cast entry carries its facts in its detail `knows`. The
  character also knows what any ordinary person of the galaxy knows (the approved setting and
  the themes in force on its planet), its planet's news and how the arcs there ended. Of anything else on this
  server it says it does not know. You are not told what it hears and you do not speak through it.
  Put what it should be able to tell players into its entry and the current phase. Give `answers` to the
  innkeeper everyone talks to, and `listens` to the informant whose words must fit one player's
  story.
- **On the map.** A character or an object with `onMap: { name, category }` is listed on the
  planetary map of every player on that planet while the phase runs, so players find the place
  without being told in chat: `onMap: { name: "The raiders' camp", category: "camp" }`. Use
  `camp` or `poi` (a point of interest) for most places. One or two a phase is plenty: the map
  is the game's, and a crowded one helps nobody. `world action=list` says when a place could not
  be listed (an older game says which bridge version it needs).
- **A group that can be fought** comes back after its respawn time for as long as the phase runs.
  Players cannot clear it for good: say so in the phase text, and end the phase by a count if
  clearing it is the point.
- **A war score push** stays with the game when the phase or the lease ends. The game has no undo for points. A counter-grant adds new points. Guards take the side of the score when
  they next spawn; some towns' patrols are replaced when a region crosses from one side to the
  other, and not from an exact tie. Do not promise players a visible change from it.
- Up to eight changes a phase. `world action=list arc=<id>` shows what the game took and what
  it refused, with the reason.

## Drafting an arc

`draft kind=arc` with `title`, `summary`, `text` (the premise: who wants what, and why now) and
`data.phases`: a list of `{title, text, days?, count?, counts?, rewards?, world?}` in order. `rewards` is
what everyone who took part in the phase is paid when it ends: up to five of
`{kind: static_item|credits|xp|buff, name, count}`, with names from `catalog`. Keep them
modest and in scale with the players' level: they are paid to everyone in the ledger. Who it is for
goes beside `planets`, never into the text: `sides` (`["rebel"]`) and `levels`
(`{"min": 20, "max": 40}`), left out for everyone. It is a draft until a
person approves it; then the owner starts it.

```json
{
  "kind": "arc",
  "title": "The Smuggler War",
  "summary": "Someone is paying raiders to bleed the moisture farms around Anchorhead.",
  "text": "Dravis, a smuggler pushed out of Mos Eisley, wants the farmers' land for a landing field...",
  "data": {
    "phases": [
      { "title": "Rumours", "text": "Farmers talk of raids that take nothing of value...", "days": 3 },
      { "title": "The raids", "text": "Raider camps ring Anchorhead. Farmers ask anyone armed for help...", "days": 7, "count": 30, "counts": "raiders defeated by anyone" },
      { "title": "The paymaster", "text": "A captured raider names Dravis. He hides in Mos Eisley..." },
      { "title": "Aftermath", "text": "The farms are safe, or sold. Prices follow...", "days": 4 }
    ]
  }
}
```

**Its dates.** Before you choose them, read `arc action=roadmap` with `from` and `to` around the
dates the arc would occupy: asked in December for an arc in May, `from=<next year>-05-01
to=<next year>-05-31`. A draft whose dates overlap an arc that runs or is on the roadmap is saved
with a warning, in the draft's reply and on the Server lore and Roadmap pages: move its dates, or tell
the person that those dates are taken.

## Limits

- The arc places only what its phases list under `world`, and grants only a phase's own
  rewards. Stage everything else the phase says with `scene`, `chronicle` and
  `narrate`, per player.
- When the owner says to stop everything, `stop` suspends every arc and ends every live scene.
  Stage nothing new until the owner says so.
- A payout is made once. A reward the game refused, or one the arc's budget did not cover, is
  recorded as not paid and is not retried: tell the owner.
- The game does not report kills to the arc. A count moves only when an agent or the owner counts.
- One run per arc. To tell it again, the owner writes it again as a new draft from the arc's page.
