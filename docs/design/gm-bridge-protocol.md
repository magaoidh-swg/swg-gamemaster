# GM bridge protocol (SWG Source)

Protocol version **2**, bridge version **10** ([section 6](#6-versions) says what each number
means, and which bridge first had each verb). The contract between the game-side endpoint
`gm.gm_bridge` (Java, in the server's `dsrc` scripts) and any caller.

## 1. Request

One line to the cluster's console (`ServerConsole`, talking to CentralServer):

```
game any runScript gm.gm_bridge <method> <query>
```

- `<query>` is a URL-encoded query string (`id=g7&player=name&count=2`), one line, at most 2,000
  bytes. Every request carries `id`, the caller's request id (`[A-Za-z0-9_-]{1,40}`). From bridge
  10 both are enforced: a missing id or one outside the pattern is refused with
  `ERROR - missing or bad id ([A-Za-z0-9_-]{1,40})`, and a query of more than 2,000 bytes (as
  sent, still URL-encoded) with `ERROR <id> query: at most 2000 bytes`.
- `player` is a character's **first name**. The game's own lookup keeps only what comes before the
  first space, so from bridge 10 a name with a space is refused before anything is looked up:
  `ERROR <id> player: a character's first name, without a space`.
- The handler receives the text after the *first occurrence of the method name* in the line and
  throws when nothing follows it. Always send a query, and never add a method whose name occurs in
  `game any runScript gm.gm_bridge`.
- It runs on **any** game server, with no `self`. Console handlers must not call a script helper
  that uses `getSelf()` (`messageTo`, `LOG`); they find the player by first name and hand the work
  to `gm.gm_bridge_player` on the player's authoritative server with `remoteMessageTo`.

## 2. Reply and events

- **Reply**, synchronous, one line: `OK <id> <text>` or `ERROR <id> <reason>`. For a player verb,
  `OK <id> accepted` means handed over; the outcome is an event with the same `id`.
- **Events**: JSON lines appended to `logs/gm-bridge-events.jsonl` under the server's `exe/linux`
  directory, each under 4 KB.

```json
{"ts":"2026-12-15T12:00:00Z","type":"result","id":"g7","ok":true,"player":"name","detail":"granted static_item x","objects":["123"]}
{"ts":"...","type":"login","player":"name","oid":"123","scene":"tatooine"}
{"ts":"...","type":"logout","player":"name","oid":"123"}
{"ts":"...","type":"scene","scene":"alley-ambush","actor":"456","kind":"heard","who":"Name","who_oid":"123","text":"who sent you?"}
{"ts":"...","type":"chronicle","player":"name","oid":"789","kind":"task","title":"The Owed Crate","task":2,"tasks":3}
{"ts":"...","type":"prop","player":"name","oid":"790","kind":"found","name":"A dusty crate","who":"Name","chronicle":"789"}
{"ts":"...","type":"answer","id":"q7","player":"Name","oid":"123","kind":"yesno","answer":"yes"}
{"ts":"...","type":"survey","player":"name","oid":"123","scene":"tatooine","resource":"Oxaxis","x":-1200,"z":340,"density":0.873,"points":25}
{"ts":"...","type":"report","player":"Reporter","oid":"123","scene":"tatooine","reported":"Bob","reported_oid":"456","reason":"","lines":["<time> [tell] SWG.<galaxy>.bob -> SWG.<galaxy>.reporter: ..."],"lines_total":7,"lines_left_out":0}
{"ts":"...","type":"interest","player":"Name","oid":"123","key":"k1","run":"r42.3","kind":"task","quest":"some_quest","task":2,"state":"task_complete"}
{"ts":"...","type":"interest","player":"Name","oid":"123","key":"k2","run":"r42.3","kind":"group","group":"900","leader":"123","with":["bob"],"with_oids":["456"],"members":2}
{"ts":"...","type":"interest","player":"Name","oid":"123","key":"k3","run":"r42.3","kind":"collection","slot":"some_slot","collection":"some_collection","value":5,"current":5}
```

`detail` is at most 3,000 characters. `gm.gm_bridge_player` is attached to every player at login
and writes the `login` and `logout` events.

**Observations need the lease (bridge 10).** A game server writes the events that watch players
and what the bridge placed only while the service holds the bridge's lease on that game server
([`lease`](#lease-the-services-lease-on-a-game-server-bridge-10)): `login`, `logout`, `survey`,
`report`, `chronicle`, `prop`, `scene` and `interest`. Without it none of them is written, so a
`login` has no `logout` when the lease ended between the two. What a verb answers is written whatever the
lease: the `result` of a player verb and the `answer` of an `ask`. The `story` event of `wake` is
an answer too.

A `survey` event (bridge 2) is written when a player's survey tool finishes a survey: `resource` is
the type the player picked (kept in a script variable from the survey tool, since
`OnSurveyDataReceived` carries none, and from bridge 10 only while the game server holds the lease;
`""` for a survey started any other way), `x`, `z` and
`density` are the richest point of the survey's own grid, where the game also puts its "Resource
Survey" waypoint, and `points` is how many points the grid read. Nothing is sent back. The service
keeps it in its game log.

A `report` event (bridge 3) is written by `gm.gm_bridge_player` on the trigger
`OnPlayerReportedChat`, after the game accepted a player's `/report <name>`: `player`, `oid` and
`scene` are the reporter, `reported` and `reported_oid` the reported player (`"0"` when the game had
none), `reason` the text after the first `|` (at most 300 characters, `""` when there is none, the
usual case), and `lines` the chat lines the game attached, oldest first, each
`<time> [<channel>] <from>[ -> <to>]: <text>` and at most 300 characters; `lines_total` and
`lines_left_out` say how many the game had and how many did not fit (at most 2,600 bytes of lines,
the reported player's first). The report's header (account names, station ids) and the client's
voice chat details are never written. The service opens a ticket for it
([a player's report](game-master.md#a-players-report)).

## 3. Methods

| Method | Params | Result |
|---|---|---|
| `ping` | | `OK <id> pong` |
| `whois` | `player` | `oid=<n> online=<0/1>` |
| `inspect` | `player` | event: `level= profession= faction= scene= x= y= z= indoors= cash= bank= skills= quests_active= quests_completed= god= admin=` (`admin`: the account is in the server's admin table; `adminLevel=<n>`, its `AdminLevel` there, is issue #200 and is read when present) |
| `quest` | `player`, `action`; see below (bridge 9: `signal`) | event |
| `grant` | `player`, `kind` (`static_item`, `template`, `credits`, `skill`, `xp`, `buff`, `frog`, and from bridge 10 `loot` with `level` and `allow`), `name`, `count`; see [direct loot grants](#direct-loot-grants-392) | event with `objects` |
| `act` | `player`, `action` (`heal`, `revive`, `warp` with `scene`,`x`,`y`,`z`, `clearbuffs`, `revoke_skills` with `prefixes`, `kill`, `freeze`, `unfreeze`, `invulnerable`, `vulnerable`) | event |
| `faction` | `player`, `action` = `get`; `set` with `faction` (Rebel, Imperial, neutral) and `status` (covert, declared, onleave); `standing` with `faction` and `value` (-5000 to 5000) | event |
| `badge` | `player`, `action` (`has`, `grant`, `revoke`), `name` (collection slot) | event |
| `collection` | `player`, `action` = `status` (`name` = collection), `slot` or `add` (`name` = slot, `count` 1–1000) | event |
| `objvar` | `player`, `action` (`get`, `list` with optional prefix `name`, `set` with `type` int/float/string and `value`, `remove`), `name` | event |
| `inventory` | `player` | event: object ids with static item name or template, first 60 |
| `lots` | `player`, optional `delta` (-50 to 50) | event: lots used |
| `broadcast` | `scope` = `galaxy` (no player), or `planet` / `area` with `player` and `range` (1–256 m); `text` (1–400 characters) | event |
| `spawn` | `player`, `mobile`, `count` (1–20), `radius` (0–100), `level` (1–90), and from bridge 10 `loot` (`none`, the default, or `stock`), `xp` (`stock`, the default, or `none`; [what it pays](#what-a-placed-creature-pays-bridge-10)) | event with `objects`; from bridge 10 the detail ends `; loot= xp=` (and `stock=`) |
| `destroy` | `oids` (comma list); players, buildings and structures are refused | event |
| `tell` | `from`, `to`, `text` (split at 512 characters) | `OK <id> sent` |
| `qatool` | `player` (in god mode, QA tool attached), `command` | event |
| `eval` | `class` (`e_[A-Za-z0-9_]{1,40}`), optional `player` | reply (console context) or event (player) |
| `scene` | `player`, `scene` (`[a-z0-9_-]{1,32}`), `mobile`, `count` (1–6), `radius` (0–60), `level` (default: the player's own), `toughness` (`normal`, `elite`, `boss`), `minutes` (1–180), `hold` (0/1), `name`, and from bridge 10 `loot` (`none`/`stock`), `xp` (`stock`/`none`; [what it pays](#what-a-placed-creature-pays-bridge-10)) | event with `objects`: the actors; from bridge 10 the detail ends `; loot= xp=` (and `stock=`) |
| `actor` | `oid`, `do`, and per action `text`, `target` (player), `dx`, `dz`, `run`, `when`, `then`, and from bridge 10 `only`; see below | event |
| `situation` | `player`, `range` (16–128 m) | event: lines under WHERE, WAR, CHARACTER and NEARBY. Read-only; each part is gathered separately, so one that fails is reported in place |
| `chronicle` | `player`, `action`; see below | event; `start` and `status` with `objects` (the chronicles) |
| `narrate` | `player`, `how` (`message`, `box`, `comm`, `mail`, and from bridge 9 `timer`), `text`, and `title`, `portrait`, `seconds`, `from`, `elapsed`; see [the countdown bar](#the-countdown-bar-narrate-howtimer-and-timer_close-bridge-9) | event |
| `timer_close` | Bridge 9. `player`, optional `page`; see [the countdown bar](#the-countdown-bar-narrate-howtimer-and-timer_close-bridge-9) | event |
| `world` | `action` (`place`, `check`, `remove`, `gcw`, from bridge 9 `gcw_status`, and from bridge 10 `read`); see below. No player | reply: `objects=` (for `kind=npc` from bridge 10 with `loot= xp=` and `stock=`), `alive=`, `removed=`, `region= imperial=`, for `gcw_status` `region= imperial= points=` / `scene= regions=` (from bridge 10 with ` pending=` while a grant waits), or for `read` `scene= read=` |
| `wake` | `player`, `story` (a story id: 3 to 60 of `a-z`, `0-9` and `-`), `title` | `OK <id> written`. Bridge verb only. The service no longer sends it or consumes `story returned` as a turn trigger |
| `news` | `action` (`set`, `clear`, and from bridge 9 `get`), `scene`, and for `set` `title` (up to 60 characters), `text` (1 to 1000 characters), from bridge 9 `ttl` (60 to 86400 s, required) and `stamp`; see below. No player | reply: `set scene=<scene> chars=<n> ttl=<s>`, `cleared scene=<scene>`, or `set=0 scene=` / `set=1 scene= chars= left= stamp=` |
| `hello` | Bridge 1. Nothing but `id`; see below | reply: `protocol= bridge= verbs= eval= scene=`, bridge 7 to 9 `detached=`, from bridge 8 `builder= builderCredits=`, from bridge 10 `scripted=refuse` (in place of `detached=`) and `lease= leaseLeft= interestCap= reserved= chroniclePerform= lootGrant= payout=loot:none,xp:stock handbackClean= handbackMode= askEnds=1 gcwPending=1 leaseOpens=1` |
| `ask` | Bridge 1. `player`, `ask` (the question's id), `kind` (`yesno`, `list`, `text`, and from bridge 8 `ok`), `text`, `title`, `choices`, and from bridge 10 `seconds` and `action=close`; see below | event; the answer is a later `answer` event |
| `map` | Bridge 1. `action` (`add`, `remove`, `check`), `scene`, `oid`, and for `add` `name`, `category`, `sub`; see below. No player | reply: `added=`, `removed=`, or `on=` |
| `waypoint` | Bridge 1. `player`, `action` (`add`, `remove`, `list`); see below | event; `add` with `objects`: the waypoint |
| `motd` | Bridge 1. `action` (`set`, `clear`, `get`), and for `set` `text`; see below. No player | reply: `set chars=<n>`, `cleared`, or `set=` |
| `weather` | Bridge 3. `scene`, `action` (`get`, `set`), and for `set` `weather` (`clear`, `mild`, `heavy`, `severe`); see below. No player; on the planet's own game server | reply: `scene= weather= by=`, or `set scene= weather= was= by=` |
| `lair` | Bridge 5. `action` (`place`, `check`, `remove`); `place` takes `change`, `scene`, `x`, `z`, `lair`, `level`, and from bridge 10 `loot` (`none`/`stock`), `xp` (`stock`/`none`; [what it pays](#what-a-placed-creature-pays-bridge-10)); the others `oids`; see below. No player; on the planet's own game server | reply: `objects=` (from bridge 10 with `loot= xp=`), `alive=` or `removed=` |
| `holiday` | Bridge 4 (specified, not in a game yet). `action` (`list`, `start`, `stop`), and `name` for the last two; see below. No player | reply: `running= keys=`, with `started=` or `stopped=` |
| `resource` | Bridge 1. Read-only, no player. `action` (`density`, `richest`), `scene`, `type`, and `x`, `z`, `range`; see below | reply: `type= scene= x= z= density=`, with `step=` for `richest` |
| `lease` | Bridge 10. `action` (`renew` with `ttl`, `off`, `get`). No player; on each game server; see [below](#lease-the-services-lease-on-a-game-server-bridge-10) | reply: `lease= left= scene=` |
| `interest` | Bridge 10. `player`, `action` (`add`, `list`, `clear`); `add` takes `key`, `run`, `ttl`, `kind` (`task`, `group`, `collection`) and its subject; see [below](#interest-notice-one-fact-about-a-player-once-bridge-10) | event; what is noticed is a later `interest` event |
| `effect` | Bridge 10. `name` (an immediate effect of the game's storyteller table), `range`; at a place `scene`, `x`, `z` (no player), or at `player`; see [below](#effect-a-visual-effect-from-the-games-own-files-bridge-10) | reply `played= file= scene= x= z= players=`, or event |
| `handback` | Bridge 10. `action` (`read`, the default, or `clean`; without a player also `resume`). Optional `player`, and with it, for a read only, `from` (a page); see [below](#handback-what-outlives-the-bridge-bridge-10) | reply `motd= mode= scene=`, `mode=1 lease=0 queued= scene=` or `mode=0 scene=` (no player), or event (for a player's `clean`, one result when its job ends); handback mode's jobs write `handback` events |

The verbs marked "Bridge 1" are merged in the game's scripts and were compiled there; they have
not been tried in a running game yet. What was not seen in a client is said with each verb below.

Player verbs answer `ERROR <id> no such player` or `ERROR <id> player offline` when they cannot be
delivered. From bridge 10 the player is checked again when the verb runs on the player's game
server, which comes after the reply: one who is no longer connected, in the world and authoritative
there gets nothing done, and the verb's `result` is a failure with `detail`
`player offline: not connected and in the world when the verb ran; nothing done`.

### `quest` (ground quests)

| `action` | Params | Behaviour |
|---|---|---|
| `list` | `state` = `active` (default) or `completed`; `match` = substring | Names without the `quest/` prefix |
| `status` | `name` | `active=` and `complete=`; from bridge 9 followed by ` \| waits task=<n> signals=<name>(<got>/<needed>),…` for each step of the quest that waits for a signal (`signals=(no signal name in the table)` for a waiting step whose quest table names no signal) |
| `grant` | `name` | Activates the quest without the acceptance window; the engine's result code is reported when it refuses |
| `signal` | `name`, `signal` (`[A-Za-z0-9_-]{1,64}`) | Bridge 9; see below |
| `complete` | `name` | Only an **active** quest. Completes each active task first (a completed task can activate the next), then the quest itself if it is still open. The follow-on quest and the signals hang on the tasks, so this is what lets the game start the next quest; completing the quest alone skips them |
| `clear` | `name` | Removes the quest, active or completed |

A name is resolved with `questGetQuestId`, a lookup by checksum in a table loaded at start-up that
returns 0 for an unknown name; an unknown name is refused before any other quest call. Space quests
are a different system and are not covered.

**`signal` (bridge 9, not in a game yet; issue #391).** Sends one signal to a step of a ground quest
that waits for a signal (a `wait_for_signal` task), as the game's own senders do
(`groundquests.sendSignal`). The
waiting steps are read from the objvars the game's `wait_for_signal` script keeps on the player
(`quest.wait_for_signal.<quest>.<task>`, set when a step starts, removed when it ends): the same list
its handler (`quest/task/ground/wait_for_signal.java`, `questSignal`) walks. That handler wakes
**every** waiting step that listens for the name, in every quest of the player, so the bridge sends
the signal only when exactly one step listens, the one in the named quest.

The signal is applied before the answer: `sendSignal` is a `messageTo` with no delay to the player,
and the bridge's player script runs on the player, so `base_class.messageTo` calls the game's
`questSignal` handler on the spot. The handler counts **one** signal for that step; the step ends
when that signal's count reaches the number the step needs (`NUM_REQUIRED`). On a step that needs
several, one call only raises the count, and the caller sends it again for each signal it means.
Results:

- `sent signal <s> to quest <q> task <n> (before: <counts>); one signal counted: read status` (ok).
  `<counts>` is the step's counts before this signal, one `<name>(<got>/<needed>)` for each signal
  name the step listens for, separated by commas (`(no signal name in the table)` when the table
  names none); `status` shows the counts after it, or no waiting step once it ended;
- refused: `signal: a signal name of letters, digits, _ and - (1 to 64)`; `<state> (only an active
  quest can get a signal)`; `quest <q> does not wait for signal <s> (it waits for: <names>)` or
  `(no step of it waits for a signal now)`; `not sent: signal <s> would also wake <quest> task <n>, …
  (the game wakes every step that waits for it)`.

The bridge stores nothing. What the signal changes (the step's count, the step completed) is the
game's own quest state and is saved with the character like any quest. With the service off nothing
is sent; a restart changes nothing.

### `scene`, `actor` and scene events

`scene` spawns creatures next to the player and attaches `gm.gm_actor` to each. An actor is not
persisted, removes itself after `minutes`, and with `hold` stands still and cannot be attacked.
`toughness` `elite` or `boss` gives it that class's health and weapon damage for its level from the
game's `stat_balance` table. From bridge 10 an actor gives no loot unless the call says `loot=stock`, and the
game's own experience unless it says `xp=none` ([what a placed creature pays](#what-a-placed-creature-pays-bridge-10)).

`actor` is not a player verb: the bridge sends the action straight to the object `oid`, on
whichever game server holds it. An `oid` that is not an actor gives no result event. `target` is
resolved to an online player by the bridge (a first name; one with a space is refused as `target
is not an online player`) and must be within 200 m of the actor.

**What reaches the actor (bridge 10).** The console builds the message to the actor afresh: `id`,
`do`, and only the parameters that action takes in the table below. The object ids the actor acts
on (`target_oid`, `only_oid`) are set by the console alone, from the names it resolved with the
game's lookup; a caller that sends them itself has them dropped. When the action runs, the actor
checks the target again: a player, connected, in the world, on the actor's planet and within 200 m.
Otherwise the result fails with `target is not a player in the world within 200 m of the actor`.
`attack` checks once more as it starts, also when a reaction runs it (`not attacking: the target is
not a player in the world within 200 m of the actor`, in the `reacted` event's `text` then).

| `do` | Params | Behaviour |
|---|---|---|
| `say` | `text` (1–400), optional `target` to face | Spatial chat, through the game's text filter |
| `emote`, `mood` | `text` = animation or mood name | |
| `name` | `text` (1–40) | Display name |
| `move` | `target`, or `dx`/`dz` in metres; `run` | Paths there |
| `follow`, `face`, `attack` | `target` | `attack` makes the actor attackable |
| `flee` | optional `target` to flee from | Ends combat, makes it safe again, removes it after 20 s |
| `stay`, `calm`, `leave` | | `calm` ends combat and makes it safe again |
| `react` | `when` (`near`, `attacked`, `half`, `low`, `defeated`), `text`, `then` (`attack`, `calm`, `flee`, `leave`), from bridge 10 `only` (a character's first name) | Stored on the actor and run by it when the moment comes, with no call from outside |

A reaction's line is the actor's **spatial** chat, as `say` is: everyone near the actor reads it,
not only the character it reacts to, a reaction held for one character included.

**A reaction for one character (bridge 10; issue #549).** `only` names the one character a
reaction may act on. The console resolves it to that character's object id before it sends the
action (`[a-z'-]{2,40}`, then the game's `getPlayerIdFromFirstName`; refused with
`ERROR <id> only: not a character's first name`), and the actor keeps the id with the reaction
(objvar `gm_actor.react.<when>.only`). When the moment comes, the actor checks who brought it
about (whoever came near, or the attacker) against that id **then**, not at set time, and checks
that the named character is a player, connected, in the world, on the actor's planet and within
200 m. Otherwise nothing is said or done, the reaction stays set and can run for the named
character later, and the actor writes a `scene` event of kind `held`, once for each moment and
each one who brought it about (until the reaction is set again): `text`
`<when>: the reaction is only for <oid>` for someone else, `<when>: the character is not a player
in reach` for the named one. The `who` and `who_oid` of a `held` event are whoever brought the
moment about, so they can name a **pet or an NPC** (its name, not a player's).

- **Thresholds and reactions are kept apart.** `attacked`, `half` and `low` are each reported once,
  by the hit that crosses them, whoever's it is. Each one's reaction runs once: at the first hit at
  or past its threshold by the named character (by anyone, without `only`). So a pet's hit that
  crosses `half` writes `half` and a `held`, and the named character's next hit runs the reaction.
  A reaction set after its threshold was crossed runs at the next qualifying hit. Setting a
  reaction again lets it run again.
- `then=attack` needs `only`: the actor attacks only the character named when the reaction was
  set. Refused (failed result): `then=attack needs only: the one character the reaction may
  attack`.
- **A held attack.** When an `only` reaction attacks, the actor fights that character and no one
  else for as long as the fight lasts: at every hit it takes and every 2 seconds, anyone else is
  taken off its hate list and the named character is kept its target. Others can still hit it (it
  is attackable), but it does not fight them. The hold ends when the fight is over, at `calm`,
  `flee`, `leave` or another `attack`; when the named character stops being a player in reach
  the actor stands down (as `calm`) and writes a `held` event with `text`
  `attack: the character is out of reach; the actor stood down`. The `reacted` event's `text`
  ends `attacking, only <oid>`.
- `only` with `when=defeated` is refused (`only: for near, attacked, half or low (defeated runs no
  action)`): a defeated actor says its line and does nothing more.
- The result is `reaction set for <when>, only for <oid>` (without `only`: `reaction set for
  <when>`).
- Without the lease no reaction runs, the defeated line included, and the actor writes no `scene`
  event (it removes itself: [the lease](#lease-the-services-lease-on-a-game-server-bridge-10)).

An actor writes `scene` events: `heard` (a player spoke where the game delivers speech: 50 m for ordinary speech, [the distance](../knowledge/ordinary-speech-is-heard-at-50-m.md); at most one a second), `near`
and `left` (16 m), `attacked`, `half`, `low` (once each; `text` is `damage=<n> health=<now>/<max>`, with ` lethal` when the hit
killed the actor, in which case its reaction does not run), `defeated`, `gift`, `emote` (only
when the player is looking at the actor), `reacted` (`text`: the line said and the action taken),
`held` (bridge 10, above), `expired`, `left_scene`. For ten seconds after it appears an actor reports `near` once per player
and no `left`. Only players are reported, except in `held` and in the threshold events
(`attacked`, `half`, `low`, `defeated`), whose `who` is whoever dealt the hit, a pet or an NPC
included.

### Direct loot grants (#392)

From bridge 10 (`hello` answers `lootGrant=1`; not in a game yet) `grant` takes `kind=loot`: rolls
of the game's own loot code (`library/loot.java`, as `makeLootInContainer` fills a creature's
corpse) into the player's inventory. It is a player verb like every `grant`: the reply is
`OK <id> accepted` (or `ERROR <id> no such player` / `player offline`), and the outcome is a
`result` event with `objects`, written three seconds after the roll ([the answer](#the-answer-of-a-loot-grant)).

```text
game any runScript gm.gm_bridge grant id=g8&player=Testa&kind=loot&name=creature%2Fpeko_peko_albatross_high&count=2&level=80&allow=object%2Ftangible%2Fcomponent%2Farmor%2Ffeather_peko_albatross.iff
  OK g8 accepted
```

| Param | |
|---|---|
| `name` | One of the reviewed tables, `<table>` or `<table>:<column>` of `datatables/loot/loot_types/`: `creature/krayt_dragon_high`, `creature/krayt_dragon_low`, `creature/peko_peko_albatross_high`, `creature/ris_armor_components:gurk_king`, `creature/ris_armor_components:woolamander`. The bridge holds the same list as the service's catalog (`LOOT_TABLES`, in `drivers/swg-source/loot.ts` and in `gm_bridge_player.java`); another name is refused |
| `count` | How many rolls: a whole number from 1 to 50. One roll makes one object at most |
| `level` | The level of the roll (weapons, armour, components and medicine are randomized to it): a whole number from 1 to 90. Required |
| `allow` | Every outcome the service checked, separated by commas: a static item's name (`item_medpack`), an object template (`object/tangible/…/x.iff`), or `resource`, the row that makes nothing |

**Refused before anything is rolled**, each with `ok:false`, `objects:[]` and `detail` starting
`loot grant refused: `:

- `name: one of the reviewed loot tables (…)`; `count: a whole number from 1 to 50`;
  `level: a whole number from 1 to 90`; `allow: the outcomes the service checked, separated by
  commas` (none given); `allow: outcome names (static items, object templates, resource),
  separated by commas` (a name outside `[A-Za-z0-9_./-]{1,200}`).
- `the game has no loot table <name>`: the compiled table or its column is missing.
- `<name> gives required items besides the roll`: its `strRequiredItems` column holds any.
- `<name> has no rows to roll`; and for an item table the roll would reach, `the loot item table
  <ref> has no rows the game can roll`, `the loot item table <ref> names <row> without one column`,
  or `the loot item table <ref> is not one the bridge follows (a bad name, a loop, or more than 8
  deep)`.
- `<name> can roll <outcome>, which allow does not hold`: every outcome the table can reach, in its
  item tables and in the nested `loot_items/<table>:<column>` rows they name (followed as
  `createLootItem` follows them), must be in `allow`.
- `count: at most <k> rolls of <name> fit in one answer`: the answer names every object and a
  result's `detail` is at most 3,000 characters (the bridge's own bound, `DETAIL_MAX` in
  `gm_bridge_lib.java`: the result goes to the event log, not through the console), so `k` is
  counted from the longest outcome the table can reach, an object id of 19 digits and units of up
  to five digits. With today's tables: 30 for `creature/ris_armor_components:woolamander`, 34 for
  `creature/peko_peko_albatross_high`, 38 for `creature/ris_armor_components:gurk_king`; the two
  Krayt tables take all 50.
- `no inventory`; `the inventory has room for <free> of <count> item(s)`. The test is the game's
  own for creating an object in a container (`VolumeContainer::checkVolume`, through
  `ServerWorld::createNewObject`): the inventory's current volume plus the object's must stay within
  its total. The inventory's current volume already counts what its bags hold, and `getVolumeFree`
  is its total less that, so room inside a bag is never counted. Every outcome of today's tables has
  volume 1 (its object template), so `count` rolls need `count` of it.
- `player offline: not connected and in the world when the verb ran; nothing done`, when the
  player left between the reply and the verb.

A failure before the roll that is none of these (a script exception) answers `ok:false` with
`detail` `exception: …`; nothing was rolled.

**The roll.** `count` rolls, each made as `makeLootInContainer` makes one: a random row of the
table's column, a random row of the item table that row names (a nested `loot_items/<table>:<column>`
row followed to its outcome as `createLootItem` follows it), then the game's own
`loot.createLootItem` for that outcome (`static_item.makeDynamicObject` for a `dynamic_` row, the
call `createLootItem` makes for it). The bridge takes the two random picks itself, with the game's
`rand`, instead of calling `makeLootInContainer`: that call answers only whether it made anything,
and what it made could not be told from anything else in the inventory. The creators return the
object they made, so the bridge knows exactly the objects of this roll and never reports or
destroys any other. A `resource` row makes nothing, as in the game.

Each roll first needs room for one more object; without it the rolls stop. The game makes a
template only where it fits (else it makes nothing); it makes a static item even past the room
(overloaded), so a static item that leaves the inventory past its room is destroyed at once (it
was made by this roll a moment before), written to the game server's log (channel `gm_bridge`),
and the rolls stop. A script error part way stops the rolls; what was made stays and is answered.
Then the result is `ok:true`, even when nothing was made.

#### The answer of a loot grant

Some objects stack by themselves: `item_junk_*` and `item_consumable_drop_*` carry the game's
`object.autostack`, which one second after the object arrives adds its count to a like stack in
the inventory (same static item, else same template) and destroys it (`loot.stackItem`); when the
stack it joined lacked that script it is attached there, and stacks again a second later. An object
id taken at the roll can so be gone a second later. The bridge therefore writes the result
**three seconds after the roll** (`gmBridgeLootSettle`, a guaranteed message: should the character
leave the game server first, the game keeps it and the result is written when the character is
next loaded), and answers for each object made the object that holds it then.

```json
{"ts":"2026-12-15T12:00:03Z","type":"result","id":"g8","ok":true,"player":"Testa","detail":"rolled loot creature/ris_armor_components:woolamander L80 x2 of 2: 123=item_consumable_drop_agi_lvl70_01_02:3 777=item_junk_creature_71thru80_01_02:1","objects":["123","777"]}
```

`detail` is `rolled loot <name> L<level> x<made> of <count>:`, then ` <oid>=<outcome>:<units>` for
each object made, in the order made; when nothing was made it ends at the colon. `objects` holds
the same `<oid>`s in the same order, one for each pair, so an id can repeat.

- `<outcome>` is the row rolled: a static item's name or an object template, always one of `allow`.
- `<units>` (a whole number, at least 1) is what that object brought: its count when made, a
  count of 0 being one, as the game's stacking counts. A static item with `charges` in
  `master_item.tab` is one object holding that many uses (3 for the woolamander and gurk king
  consumables); a component the game drops several of at once is one object with that count.
- `<oid>` is where those units are at the check: the object itself when it is still there (also
  when other objects of the roll stacked into it); when the game's stacking destroyed it, the like
  object of the inventory whose units rose since the roll (or, for an object of this roll, since it
  was made) by at least as many, else the one that rose most. The inventory is read before the roll
  for that: only a rise over what an object held then counts, and an object that came from
  elsewhere since counts nothing. `0` when none rose: the player moved, used or dropped it first.

**What it leaves.** The objects made are the player's: the game's own state, which stays. The
bridge keeps nothing of the roll but the guaranteed message that writes its result. It needs no lease: like every grant it is a request, not
something placed.

### `chronicle` (Chronicles quests)

A quest is too long for one console line, so it is built in steps kept on the player until `start`.

| `action` | Params | Behaviour |
|---|---|---|
| `draft` | `title` (1–60), `text` (1–500), `by` (the chronicler's name) | Starts a draft, replacing any earlier one |
| `task` | `relic`, `title` (1–60), `text` (1–300); by kind `count`, `message`, `drop`, and from bridge 10 `what` on a perform task; optional waypoint `planet`, `x`, `z`, `place`; optional `target` on a kill task | Adds one task. The relic must be a slot of `saga_relic_book`. From bridge 10 a perform relic is taken ([below](#perform-tasks-bridge-10)); a retrieve relic is refused. `relic_goto_global_generic` needs the waypoint |
| `start` | | The game's own shared-chronicle creation builds the quest (no relic cost, no builder window), then it is activated as its menu would. Refused at 4 active chronicles |
| `status` | | Active chronicles: object id, title, chronicler, current task |
| `advance` | `oid` | Completes the current task of that chronicle |
| `abandon` | `oid` | Abandons it and destroys the holocron |

#### Perform tasks (bridge 10)

`hello` answers `chroniclePerform=1` (issue #393; not in a game yet). `task` takes a perform relic:
a slot of `saga_relic_book` whose collection is `saga_relic_perform` (41 rows of `collection.tab`,
each naming a `cell_name` and a `duration` of 120 seconds), and `what`, the kind of performance:
`0` any (the default when it is left out), `1` dance, `2` music, `3` juggling.

```text
game any runScript gm.gm_bridge chronicle id=g7&player=Testa&action=task&relic=relic_perform_eisley_cantina&title=The%20set&text=Perform%20inside&what=2
  OK g7 accepted
  result detail: task 1 added: perform relic_perform_eisley_cantina
```

Refused, each with a failed `result`: `what` other than `0` to `3` (`what: a whole number from 0
to 3 (0 any performance, 1 dance, 2 music, 3 juggling)`); `what` on another relic (`what: only a
perform relic takes a performance type`); a perform relic whose row names no cell (`relic <relic>
names no room to perform in (no cell_name in its row of collection.tab)`; none does today); a
retrieve relic (`relic <relic> is a retrieve task, which the game never completes; use a find task
and place the object with prop`). A waypoint (`planet`, `x`, `z`, `place`) is taken as on any task.

The task is written `<n>~<relic>~<title>~<text>~0`, so the game's own builder weighs it as a
perform task and marks the quest as entertaining; at `start`, before activation, `what` is written
onto the task (objvar `what` in its data), which the game reads before the relic's own.

**How it completes.** The game's own handlers on the quest item never complete a perform task:
`quest_holocron`'s `CheckPerformanceComplete` reads the played time of the quest item instead of
the player's (the game answers -1 for an object that is not a player), so the time left never runs
out; and a start outdoors reads the name of no cell. The watcher `gm.gm_chronicle`, attached last
and so first in the quest item's script list, handles `startPerform` and `CheckPerformanceComplete`
on the quests the bridge starts and returns `SCRIPT_OVERRIDE`, so the game's handlers do not run.
A `CheckPerformanceComplete` that is not one of its own timers (they carry `gmEnd`) is the game's:
the watcher returns `SCRIPT_CONTINUE` and leaves it to the game's handler.

- When the player starts a performance, each open perform task of the current phase whose kind
  fits (`what` 0, or the same kind) and whose cell the player stands in (by the cell's name, as the
  game checks it; never outdoors) starts its clock: the player's played time plus the duration,
  kept in the quest item's script variables. A new start replaces it; the game's own `stopPerform`
  clears it.
- When the duration has passed, the task completes if it is still open in the current phase, its
  clock is the one that start set (a timer of an earlier start does nothing), the player is
  connected, in the world and still giving that kind of performance (the game's `active_dance`,
  `active_music` or `active_juggle` script on them) in that cell, and their played time has reached
  the end. Not reached yet: it looks again when it would be. Not performing, another kind or
  another cell: the clock is cleared and the task stays open.
- The completion is the game's own (`setTaskComplete`): the journal, the next phase, the quest's
  experience, and the watcher's `chronicle` event `task`.

A performance that was already running when the task opened does not count: the player starts one
after. A logout ends it. The cell is checked by its name only, as the game does: a cell of that
name in another building counts too (the main room of every cantina is `cantina`). Nothing is kept
but the quest item's script variables and the task's `what`, which goes with the quest item.

**Tasks open together.** A `task` with `with=1` is open at the same time as the task before
it. At `start`, before activation, it is moved into that task's phase (the game allows four to a
phase) and the phases left empty are removed. The watcher marks every task of the first phase
active in the journal, which the game's own start does only for the first, and reports each
completed task by its number in the order they are done. `advance` takes `task`, a number, and
is refused for a task that is not open.

**Props.** The `prop` verb (`player`, `template`, `name`, `text`, `minutes`, and optionally
`x` and `z`, `chronicle` and `task`, and from bridge 7 `scripts`) places an existing object for one player, a few metres
from them or at a place on their planet, and attaches `gm.gm_prop`. A template with scripts of its own is
refused from bridge 10 unless the call says `scripts=keep` (bridges 7 to 9 detached them; see [what a placed object keeps](#what-a-placed-object-keeps-bridge-7-refused-from-bridge-10)). The result carries the
object's id. When that player uses it, or opens it when it is a container, the script shows the
text and writes a `prop` event with kind `found`; if it belongs to a chronicle and the player is
on that task, the task is completed first, and otherwise the player is told "not yet" and nothing
changes. It removes itself after being found, or when its minutes are over (`expired`).

From bridge 10, `prop`, `scene` and `spawn` check their numbers before they create anything
(`prop`: `x`, `z`, `minutes`, `task`; `scene`: `count`, `radius`, `level`, `minutes`; `spawn`:
`count`, `radius`, `level`), and refuse one that is not a whole number with a failed result
`<param>: a whole number`. Each object is given to the lease as it is made; one whose template the
game saves is destroyed again and refused, as for [`world`](#world-things-placed-for-everyone), and
so is a prop whose `gm.gm_prop` could not be attached (`gm.gm_prop could not be attached; nothing
placed`). `scene` and `spawn` keep what they made before such a refusal and say so:
`<…> x<n> of <count>: <why>`.

**The fuller picture.** `situation` with `full=1` adds, after the nearby list: `CAREERS`
(expertise boxes, pilot, beast master, chronicler), `GEAR` (the wielded weapon with its damage
and speed, and worn items with their required level), `OWNS` (vehicles and mounts, pets,
familiars, ships), `BELONGS` (residence, city, guild and title), `WAR RECORD` and `BADGES`. A
weapon whose damage is more than twice the highest in the game's own weapon table is marked
`OUT OF SCALE`. Account names and ids are never written. Each part that cannot be read says so
and the rest still shows.

**Chronicle events.** `start` attaches a watcher script (`gm.gm_chronicle`) to the quest before
it is activated. The watcher writes `chronicle` events, each once: `activated`; `task` with the
number of the task just completed and the total; `complete`; `abandoned` (by the player in the
journal, or by this verb); `destroyed` for a quest removed before it ever ran. It has handlers
for the messages the game's own quest script receives and for the quest object being moved, looks
one second later, and changes nothing, except that from bridge 10 it times and completes perform
tasks ([above](#perform-tasks-bridge-10)).

The quest shows `by` as its chronicler and carries the player's own station id, so the game treats
it as self-made: no rating window (its chronicler payout would go to the player), no chronicle
tokens, half the quest experience. Rewards beyond that are the game master's to grant.

### `world` (things placed for everyone)

`world` has no player. It runs on the game server the console line is sent to, so the caller
sends it to the process that runs the planet (`game <pid> runScript …`, with the pid from
`game enumerate`); a server that does not run the `scene` refuses. It answers in the reply line,
not with an event. Nothing it makes is saved to the database: the caller remembers what it placed
and places it again after a restart.

| `action` | Params | Reply |
|---|---|---|
| `place`, `kind=object` | `change` (`[a-z0-9_-]{1,32}`), `scene`, `x`, `z`, `template` (under `object/static/` or `object/tangible/`), `name`, `yaw`, and from bridge 7 `scripts` (`keep`, or left out) | `objects=<oid>`. From bridge 10 a template with scripts of its own is refused unless `scripts=keep` (below) |
| `place`, `kind=npc` | `change`, `scene`, `x`, `z`, `mobile`, `name`, `count` (1–8), `radius` (0–60), `level` (0 = the creature's own), `yaw`, `mood`, `attackable`, `wander`, `listens` (0/1), `respawn` (30–3600 s), and from bridge 10 `loot` (`none`, the default, or `stock`), `xp` (`stock`, the default, or `none`) | `objects=<keeper oid> actors=<oid>,…`, from bridge 10 then `loot=<none\|stock> xp=<none\|stock>`, and with `loot=stock` `stock=<entry>,…` ([below](#what-a-placed-creature-pays-bridge-10)) |
| `check` | `oids` | `alive=<oid>,…`: those that are still there |
| `remove` | `oids` | `removed=<oid>,…` |
| `gcw` | `side` (`imperial`, `rebel`), `points` (1–50000), and `region` (a row of `gcw_score_category`) or `scene`, `x`, `z` (the `gcw_region…` at that point) | submission: `region=<name> side=<side> points=<n>` |
| `gcw_status` | Bridge 9. `region` (a row of `gcw_score_category`) **or** `scene` (a planet). Read only; any game server | `region=<name> imperial=<percent\|unknown> points=<n>`, or `scene=<planet> regions=<name>:<percent\|unknown>:<points>,…`; from bridge 10 either may end with ` pending=<region>:<imperial\|rebel>:<points>,…` |
| `read` | Bridge 10. `oids` (1 to 3). Read only; no lease; any game server | `scene=<scene> read=<n>`, then one entry per id ([below](#reading-objects-back-bridge-10)) |

A creature cannot be created from a console handler, which has no script context. So an `npc`
change places an unseen **keeper** (`object/tangible/ground_spawning/patrol_waypoint.iff` with
the script `gm.gm_world`), and the keeper's own script spawns the characters. Every thirty seconds
it looks at them and puts back one that was defeated, once the respawn time has passed. Removing
the keeper removes its characters. A character is invulnerable unless `attackable=1`, stands
unless `wander=1`, and with `listens=1` gets `gm.gm_actor` and the scene name of its `change`,
so it reports what players say near it and can be directed with `actor`.

Everything the verb makes carries the objvar `gm_world` with the change's id; `check` and
`remove` touch nothing else. From bridge 10 `place` needs the service's lease on that game server,
and what it places removes itself once the lease ends
([the lease](#lease-the-services-lease-on-a-game-server-bridge-10)); so do `lair`, `scene`, `prop`
and `spawn`.

**Checked before anything is created (bridge 10).** `place` refuses a number that is not a whole
number (`x`, `z`, `yaw`, `count`, `radius`, `level`, `respawn`) with `ERROR <id> <param>: a whole
number` before it creates anything; a whole number outside its range is still clamped to it.
Every object is then given to the lease as it is made. **A template the game saves is refused**:
an object whose template persists by default is saved by the game the moment it is created
(`ServerWorld::createNewObjectIntermediate`), no script call makes it unsaved again, and a saved
object would come back after a restart with nothing to remove it. Such an object is destroyed at
once and the call answers `ERROR <id> the game saves objects of <template> (persistByDefault); the
bridge places only what goes with its lease; nothing placed`. Any other step that fails after
creation destroys what was made and answers an error (`… ; nothing placed`), except the refusal of
a template with scripts of its own, which says instead that those scripts ran
([below](#what-a-placed-object-keeps-bridge-7-refused-from-bridge-10)).

#### What a placed creature pays (bridge 10)

Issue #566; not in a game yet. A creature the bridge places — each creature of `spawn`, each actor
of `scene`, each character of `world kind=npc` (the ones a keeper puts back too), each creature of
a `lair` (its boss too) — **gives no loot** when it is killed unless the call says `loot=stock`,
and **the game's own combat experience** unless the call says `xp=none`. `hello` says so:
`payout=loot:none,xp:stock`. Each is one of the game's own marks, an objvar set as the creature is
made, before anything can fight it, and read at its death.

**Loot: none by default** (`loot=none`, or left out), by `atmosphericFlight.npcNoLoot`
(`atmospheric_npc_targets.NO_LOOT`). With it:

- `ai.ai` `aiCorpsePrepared` returns before it adds loot. It adds no credits, loot items, collection
  item, rare chest, Chronicles loot or card. Weapons the NPC already carried can remain on its
  corpse, including a pistol.
- `library.corpse` refuses loot permission for the entire corpse, including those weapons
  (`hasLootPermissions`), and refuses harvesting it (`harvestCreatureCorpse`).

It does **not** stop what the kill itself gives, outside the corpse:

- kill collections and badges, and quest "destroy" and "destroy and loot" counters, all reached
  through `receiveCreditForKill`, which `xp.grantQuestKillCredit` sends to the killers before any
  loot or experience is decided;
- any award a creature's own death script makes (the April Fools AT-AT's `event.aprilfools.atat_actor`,
  for one, completes the collection slot `toy_recaller` for its attackers).

`loot=stock` leaves the mark off, and the corpse is the game's own.

**Experience: the game's own by default** (`xp=stock`, or left out). `xp=none` sets
`combat.zeroXP`, which does far more than take the combat experience away. With it:

- `xp.assessCombatResults` grants no combat experience for the kill, and with it no ground war
  (GCW) points, no faction or standing change, no beast experience and no harvest-droid
  registration of the kill;
- `atmospheric_npc_targets` refuses the creature as an atmospheric flight target;
- `atmospheric_base_turret` gives no Restuss turret credit for it.

The kill's quest credit (`xp.grantQuestKillCredit`, granted before that check) **stays** with
`xp=none` too: a quest step that counts kills still counts these.

`loot` takes `none` or `stock` and `xp` takes `stock` or `none`; either may be left out, and
anything else is refused before the lease is checked and before anything is created
(`ERROR <id> loot: none (the default) or stock` and `ERROR <id> xp: stock (the default) or none`
for `world` and `lair`; a failed result with that detail for `spawn` and `scene`). A keeper or a
lair keeps the choice (objvars `gm_payout.noLoot`, `gm_payout.noXp`), so a character a keeper puts
back and a creature a lair makes later are marked the same way.

**A lair's creatures** are made by the game's lair script, not by the bridge. For a lair it places,
the bridge sets the lair's objvar `poi.script` to `gm.gm_lair`, and the game's own launcher
(`theme_park.poi.launch`, `launchPoi`) attaches that script in place of
`systems.npc_lair.npc_lair`. `gm.gm_lair` **is** the stock lair script (a subclass, every handler
the game's own) with three additions at the moment the lair makes something, before the stock
handler that made it goes on; nothing is marked by distance:

- every creature the stock script makes through `spawnMobile` (its first wave, the later waves, the
  defenders, the respawns) gets the marks the lair asks for and the lair's lease stamp with
  `gm.gm_lease` as soon as it exists, so it also goes with the lease on its own;
- each boss (`handleSpawnBossMonster`, which the game's `lair_destruct` sends when the objective is
  nearly destroyed) gets them between its creation and the `startCombat` the stock handler gives it:
  `gm.gm_lair` carries that handler, the stock one with this step added;
- **the lair's objective** (the building or object players destroy) gets `combat.zeroXP` as it is
  made (`setHpAndXpValues`), **only with `xp=none`**, because destroying it pays combat experience
  through the same check (`systems.combat.credit_for_kills`, `xp.assessCombatResults`), so
  `xp=none` would otherwise not mean none. It never gets the no-loot mark: it is not a creature and
  leaves no corpse. With the default (`xp=stock`) nothing is set on the objective.

**What the answer says.** Every answer that placed creatures ends with what they pay:
`loot=<none|stock> xp=<none|stock>` (in the reply of `world` and `lair`, after `; ` in the detail
of `spawn` and `scene`). With `loot=stock` it adds `stock=` and, for each creature placed at once
(not for `lair`, whose creatures come later), what the game will give at its death, read from the
creature as the game reads it then; `stock=none` when none was placed at once (`spawn`, `scene` and
`world kind=npc` alike):

```text
<oid>(table=<loot.lootTable|none> items=<loot.numItems> level=<intCombatDifficulty> cash=<lo>-<hi>)
```

- `table` and `items`: the loot table and the number of item rolls `create.initializeCreature` set
  on it from `creatures.tab` (each roll an item of that table made at `level`, beside the table's
  required items); `none` and `0` for a creature with no loot.
- `cash`: the range of credits `loot.getNpcMoney` gives, for an NPC only (`0-0` for a creature of
  another niche): `minCash` to `maxCash` of `creatures.tab` when both are set; the level to 10 times
  the level when `maxCash` is 0; otherwise the level (or `minCash`, if higher) to 17 times the level
  (or `maxCash`, if lower).
- Not in the entry, because the game decides them at the death with its own chances and
  settings: the collection item, the rare chest (`rlsEnabled`), the Chronicles loot
  (`chronicleLootChance`), a beast's enzymes and resources, and the card.

With the default `xp=stock` the killers share the game's combat experience for the creature's level
and, for a factional kill, its war points.

#### Reading objects back (bridge 10)

`read` (issue #557; not in a game yet) says where objects are, so the service can confirm where a
placed object landed. It changes nothing, needs no lease and no player, and answers on any game
server for the objects that game server holds. It answers only for **objects the bridge placed**:
those carrying the lease stamp (objvar `gm_lease.id`) or a `gm_world` tag. Any other object (a
player, a player's item, anything of the game's own) answers `here=0`, exactly as an object this
game server does not hold. `oids` is 1 to 3 object ids, separated by commas; the reply has one entry
per id, in the order asked:

```text
game <pid> runScript gm.gm_bridge world id=w5&action=read&oids=123,456
  OK w5 scene=tatooine read=2 | oid=123 here=1 in=0 cell=none x=3470 y=12 z=-4850 template=object/tangible/container/drum/large_plain_crate_s01.iff change=c7 lease=mk3v9q2 | oid=456 here=0
```

- `here=0`: this game server holds no object of the bridge's by that id: there is none, another
  game server is authoritative for it (ask each pid of `game enumerate`), or it is not one the
  bridge placed.
- `here=1`, then: `in=` the cell or container that holds it (`0` in the world); `cell=` the name of
  the cell it stands in (`none` outdoors); `x= y= z=` its position in the world, in whole metres;
  `template=`; `change=` its `gm_world` tag (what `world` and `lair` placed; `none` otherwise); and
  `lease=` the id of the lease it was placed under (objvar `gm_lease.id`, on everything the bridge
  places; `none` otherwise).

Each word is at most 64 characters (a template 200), so an entry is at most 519 characters, and the
bridge cuts the answer after `OK <id> ` at 1,800 characters, which three entries never reach. The
console itself cuts no reply: the game carries it back as a string with a 32-bit length (the game
server's `CentralConnection` answers with a `ConGenericMessage`, which the central server passes to
the console as it is).

Refused: `ERROR <id> bad oid <text>`; `ERROR <id> oids: 1 to 3 object ids, separated by commas`.

#### What a placed object keeps (bridge 7; refused from bridge 10)

What `world` (`kind=object`) and `prop` create keeps its template's scripts only when the call says
`scripts=keep`; any other value of `scripts` is refused before anything is created (`ERROR <id>
scripts: keep, or leave it out` for `world`, a failed result with that detail for `prop`).
Characters (`world kind=npc`, `scene`, `spawn`), a `lair` and what `grant` gives keep their
scripts: a creature needs its AI, a lair is its spawner script, and a gift is meant to work as the
game's item.

**From bridge 10 (issue #566) a template with scripts of its own is refused** without
`scripts=keep`, where bridges 7 to 9 detached them (`detachAllScripts`) and placed it.

**The service checks first.** No Java native reads a template's scripts before the object is
made (the server's `ServerObjectTemplate::getScriptsCount` and `getScripts` are not exposed to
scripts), but the service reads the template files for its catalog: it reads the template's script
list (with those of its bases) and does not send a `world kind=object` or `prop` for a template
with scripts unless it sends `scripts=keep`. The bridge's check is the **second line**.

**The bridge's check comes after creation.** The object is created, its scripts read
(`getScriptList`), and when it has any it is destroyed again before its name, facing, objvars or
lease stamp are set, and the answer says plainly that they ran:

```text
ERROR <id> template: it works through scripts of its own (<script+…>), which ran before it was removed; placed only with scripts=keep
```

for `world`, and the same words as the failed result of `prop`. The scripts are named without
`script.`, joined with `+`, at most 200 characters. One line naming the template and its scripts
goes to the game server's log (`gm.gm_bridge: refused template <template>: its scripts <…> ran
before it was removed (scripts=keep not given)`). **The refusal is not free, and it does not say
"nothing placed".** A template's scripts are attached inside `createObject`, so each one's
**`OnAttach`** and **`OnInitialize`** have run once before the refusal, and the destroy runs what
the template does when it goes. **Anything such a script made is not tracked**: it carries no mark
or lease stamp of the bridge's, the lease does not take it, and `world check` and `remove` do not
see it. `wke_freedom_corpse_spawner`, for one, creates a separate invulnerable corpse in its
`OnInitialize`, which stays when the spawner is destroyed; `planet_map.map_loc` of a bank terminal
puts the object on the planetary map in `OnInitialize`. The service's own refusal of working
templates in every mode but the developer's ([the
note](../knowledge/a-placed-object-works-as-its-template-says.md)) and its script check are
therefore the first lock, and this refusal the second. `prop` attaches `gm.gm_prop` only to an
object that passed.

The service decides `scripts=keep` from the template's script list, read before anything is sent:
a template with no scripts is sent without it; one whose scripts only make it what it is (a
container, a sign) is sent with it for any caller, since refusing it would refuse the default prop
crate; any other template is sent with it only for a call of the developer's mode (which may also
place a template the service cannot read), and for every other caller it is refused, in the
service's own words, before anything reaches the game. A world change does not store the choice:
it is decided again from the template each time the change is placed, after a restart too.
`hello` answers `scripted=refuse` from bridge 10, and no longer `detached=1`.

`gcw` adds points with the engine's own `adjustGcwImperialScore` / `adjustGcwRebelScore`. The
reply `region=<category> side=<side> points=<n>` confirms submission of the adjustment. The engine
queues it by that same category in `PlanetObject::adjustGcwImperialScore` or its Rebel counterpart.
A non-authoritative process forwards its batch on a 10-second timer, and the authoritative process
writes the score objvars on a 60-second timer. Until then, `gcw_status` reads the previous totals
and can answer `region=<category> imperial=unknown points=0` when there was no score yet. There is
no undo in the game. `world action=remove` refuses a war-points change before approval. The
points remain through a phase ending, lease expiry or service shutdown. A grant to the other side
adds new points.

#### `gcw_status` (who holds a war region; bridge 9, not in a game yet; issue #499)

A read: it changes nothing, and it may be sent to any game server (`game any …`).

```text
game any runScript gm.gm_bridge world id=<id>&action=gcw_status&region=gcw_region_tatooine_9
  OK <id> region=gcw_region_tatooine_9 imperial=62 points=1834
game any runScript gm.gm_bridge world id=<id>&action=gcw_status&scene=tatooine
  OK <id> scene=tatooine regions=gcw_region_tatooine_1:unknown:0,gcw_region_tatooine_2:55:240,gcw_region_tatooine_3:100:12,…
```

- `region`: a war score category, checked against `datatables/gcw/gcw_score_category` before any
  native (`[a-z0-9_]{3,64}` and a row of the table). Any category of the table is taken, also
  `<planet>_pvp`; the service sends regions.
- `scene`: every row named `gcw_region_<scene>_<n>` (all 148 such rows are the regions a side can
  hold, `GcwRegionDefender` 1), in the table's order; 11 to 18 a planet, the planet's "Uncontested
  Region" and "System" included ([the regions](../knowledge/war-score-regions-and-resource-classes.md)).
- `imperial` and `points` are **both from the raw score**, read in the same call: the score is kept
  on the Tatooine planet object as the objvars `gcwScore.Imp.<category>` and
  `gcwScore.Reb.<category>`, two numbers each, scaled by 1000 and removed when they fall to 0
  (`…/object/PlanetObject.cpp:1262-1303`, `:1345-1380`; read back at start, `:1413-1432`). Each side
  is the sum of its two numbers, each at least 0. `imperial` is the engine's own formula on them
  (`Pvp::calculateGcwImperialScorePercentile`, `…/pvp/Pvp.cpp:837-862`): Imperial times 100 over
  both together, rounded down; the Rebel share is 100 minus it. `points` is both sides together,
  in the game's points (one point is `c_gcwScoreScaleFactor` = 1000, `…/pvp/Pvp.h:136`), rounded
  down.
- **`unknown` instead of 50**, only when both sides together hold under one point: the engine calls
  that a tie. The verb does not use the engine's `getGcwImperialScorePercentile`, which answers the
  master guild's cached figure, recalculated on the game's own clock: it can be older than the
  objvars, and it is 50 both for a real tie and for no data (no master guild object,
  `ServerUniverse::getGcwImperialScorePercentile`,
  `engine/server/library/serverGame/src/shared/core/ServerUniverse.cpp:980-985`; a category the guild
  has not counted, `GuildObject::getGcwImperialScorePercentile`, `…/object/GuildObject.cpp:2331-2339`).
  A real tie with at least one point is `50`. File and line are in
  [swgsource-src](https://github.com/magaoidh-swg/swgsource-src) at `4fe32183`, under
  `engine/server/library/serverGame/src/shared/`.
- Refusals: `region or scene: one of the two`; `region: not a war score category
  (gcw_region_<planet>_<n>)`; `scene: a planet's name`; `scene: <scene> has no war regions`; `this
  game server has no tatooine planet object, which keeps the war score`.
- Stores nothing. The score is the game's and **the game saves it** (the objvars on the Tatooine
  planet object): a restart keeps it, and a read just after gives the same answer. It decays by the game's own clock. With
  the service off nothing is read.
- *Unverified*: that the Tatooine planet object's objvars are readable on a game server that does not
  run Tatooine (the `motd` verb relies on the same). The reply for a planet is at most about 650 characters.

**Points granted and not yet counted (bridge 10, `hello` answers `gcwPending=1`).** The game does
not apply a `gcw` grant at once: it queues the points in memory and adds them to the score objvars
about 60 to 70 seconds later, so a read just after a grant shows the score without it. The game
server that took a grant remembers it (memory only) and, while it does, its `gcw_status` answer
ends with

```text
  OK <id> region=gcw_region_tatooine_9 imperial=62 points=1834 pending=gcw_region_tatooine_9:rebel:50
  OK <id> scene=tatooine regions=… pending=gcw_region_tatooine_2:imperial:200,gcw_region_tatooine_2:rebel:30
```

one entry for each side with points waiting (for `scene=`, the entries of every region of the
planet). The figures before it stay the game's score as it stands. The record goes once either
side's score objvar of that region changes (the game applied its queue, or anything else moved it)
or 120 seconds after the latest grant; a read sent to another game server never shows it. It is an
estimate, never a figure to add. The service reads it (`readPending`,
`drivers/swg-source/warscore.ts`): each entry `<category>:<imperial|rebel>:<points>`, a category the
answer names, a side at most once a region, points a whole number above 0; anything else makes the
whole answer unreadable. It keeps the game's figures as they are and says the rest beside them
("50 Rebel points granted and not yet counted by the game"), in the tool's answer and in the war
facts an arc's `until` reads; it never adds them.

### `news` (the edition on a planet's NewsNet terminals)

Why it is built this way, with the script `gm.gm_news` and the one changed line of the
terminal's template, is in [the assessment](../proposals/news-terminals.md).

Like `world`, it has no player and runs on the game server the console line is sent to, which
must be the one that runs the `scene`. `set` keeps `title` and `text` in script variables on the
planet object (`gm_news.title`, `gm_news.text`); `clear` removes them. Nothing is saved: the
caller sends the edition again after a restart. While a planet has an edition, "Read Headline" on
a NewsNet terminal there shows it; without one the terminal shows the game's own headline.

**From bridge 9 (not in a game yet; issues #394, #407, #395) the edition ends by itself.**

| `action` | Params | Reply |
|---|---|---|
| `set` | `scene`, `title` (up to 60), `text` (1 to 1000), `ttl` (60 to 86400 seconds, **required**), optional `stamp` (`[A-Za-z0-9_.:-]{1,40}`) | `set scene=<scene> chars=<n> ttl=<s>` |
| `clear` | `scene` | `cleared scene=<scene>` |
| `get` | `scene` | `set=0 scene=<scene>` (none, or its time is over), or `set=1 scene=<scene> chars=<n> left=<seconds> stamp=<stamp>`; `stamp=` is always there, empty when the edition has none |

- **The game's text filter.** Players read the title and the text in a message box, so `set` passes
  both through the game's filter (`pgc_quests.useFilteredQuestText`, as every free-text window of
  the bridge) before it keeps them; `chars=` counts the filtered text. A `set` replaces the whole
  edition, and when a write to the planet object fails it removes the edition and answers a failure.
- `get` reads the clock once: `left` is at least 1 when `set=1`.
- **A planet object is needed.** A game server can run the scene before it has the planet object
  (`getPlanetByName` answers none). Then `set`, `clear` and `get` are refused before anything is read
  or written, and a terminal there shows the game's own headline.
- `set` keeps, besides the text and title, the time the edition ends (`gm_news.until`, the game
  server's calendar time plus `ttl`) and the stamp (`gm_news.stamp`), all script variables on the
  planet object. `gm.gm_news` shows the edition only while that time is not over; after it, or after
  `clear`, "Read Headline" shows the game's own headline again. So **a game master that stops
  sending leaves the game's own news behind within `ttl`**, with nothing saved and no call needed.
  The caller sends the edition again before `ttl` runs out (the service sends `ttl=900` and resends
  every five minutes: three resends within it). The time is the game server's own clock: the caller's
  clock never meets it.
- `stamp` marks the newest headline of the edition (#395); any newly published headline that becomes the newest in an edition changes its stamp. A resend of the same edition keeps the stamp, even when its text happens to match a new edition. Each terminal keeps the last stamp it showed in its own script variable (`gm_news.shown`).
  A `set` without `stamp` removes it.
- **The call-out (bridge 10, issue #395).** Each NewsNet terminal makes a trigger volume of its own
  (`gmNewsNear`, 20 m, made in `OnInitialize` and `OnAttach` of `gm.gm_news`). A player who comes
  into it reads one line in the chat box, `NewsNet: <title>` (`NewsNet has a new headline.` when
  the edition has no title), sent with the game's `sendSystemMessage` to that player only, when
  all of these hold: the player is connected and in the world, the service holds the lease on that
  game server, the planet's edition is not
  over, it has a `stamp`, and the player has not heard that stamp yet. The title is the one `set`
  passed through the game's text filter. **Once a player for each stamp**, whichever terminal: the
  stamps heard are kept on the player (script variable `gm_news.heard`, comma-joined): from issue
  #566 it **remembers the last eight distinct stamps**, the oldest dropped first, so a stamp heard
  on one planet is not called out again on another while it is current; "Read Headline" adds the
  stamp too, so a player who read the headline is not called, and only while the game server holds
  the lease: without it, reading the headline writes nothing on the player. The lease is checked
  before anything else. An edition without a `stamp` is never
  called out. No client change: it is the system line the game already writes in the chat box.
  Fly text over the terminal and a line spoken by the terminal are not used: fly text needs a
  client string not proven in this client, and a terminal has no command queue, so its spatial
  chat is dropped.
- The call-out keeps nothing durable: `gm_news.heard` goes with the player's session (and with
  `handback action=clean`), so after a logout or a restart a player hears the current stamp once
  more. With the service off, the lease
  ends and so does the call-out; the edition itself ends with its `ttl`. *Unverified*: that the
  shipped terminals placed by the game's buildout run `OnInitialize` with `gm.gm_news` attached (a
  terminal whose volume was not made calls nobody out), and the line in a client.
- Refusals: `action: set, clear or get`; `this game server runs <x>, not <scene>`; `planet
  unavailable: this game server has no planet object for <scene>`; `the edition could not be kept on
  the planet object; the terminals show the game's own headline` (`set`); `ttl: 60 to 86400
  seconds`; `stamp: [A-Za-z0-9_.:-]{1,40}, or leave it out`; `text: 1 to 1000 characters`; `title: up
  to 60 characters`.
- A restart of the planet empties all of it, and the terminals show the game's headline until the
  service sends the edition again. A bridge before 9 ignores `ttl` and `stamp` and keeps an edition
  until `clear` or a restart.

A game built before this verb has no such console handler. The service does not find that out
by calling it: the bridge says what it has (`hello`), a game that does not answer `hello` is
bridge 0, and the service treats `news` as a verb of bridge 1. It says once for each start of
the game that this game has no news terminals, and sends nothing.

### The countdown bar: `narrate how=timer` and `timer_close` (bridge 9)

Not in a game yet (issue #396). Player verbs, each ending in one `result` event. The game's own
countdown bar (`Script.CountdownTimerBar`, `sui.SUI_COUNTDOWNTIMER`) with a prompt of our own: what
the client does with it is in [the countdown bar takes our text](../knowledge/the-countdown-bar-takes-our-text.md).

| Call | Params | Result `detail` |
|---|---|---|
| `narrate how=timer` | `text` (1 to 200 characters), `seconds` (1 to 3600: the bar's whole time), `elapsed` (0 to `seconds` - 1: the time already gone; default 0) | `timer shown page=<pid> seconds=<n> left=<n>`, with ` (closed page=<old>)` or ` (gone page=<old>)` when a bar was open; the failure `the bar could not be opened` can carry the same suffix |
| `timer_close` | optional `page` (the `pid` the timer answered: a non-negative int, up to ten digits) | `closed page=<pid>`, `gone page=<pid>` or `no bar open` (all ok); failed: `page <n> is not the open bar (page=<m>); left open`, `page <n> could not be closed (the player's client is not connected); still the open bar` |

- The prompt goes through the game's text filter, as every free-text window of the bridge does
  (`pgc_quests.useFilteredQuestText`). The client draws it as written, then a colon and the seconds
  left; the bar has **no title** (`title` is not used). The number is plain seconds, so the prompt
  says what it counts.
- **One bar a player.** The page id of the open bar is the script variable `gm_timer.pid` on the
  player; a timer closes the open bar (`forceCloseSUIPage`) before it opens another. When that
  bar cannot be closed, the timer fails with `the open bar (page=<old>) could not be closed; no new
  bar`.
- **Every step is checked**, as the game's own countdown does (`sui.countdownTimerSUI`): setting the
  prompt and the time, showing the page, keeping its id and scheduling its end. When one fails, the
  page is closed and its id forgotten, and the answer is `the bar could not be opened`. A native
  fails when the page is gone or the player's client is not connected
  (`ServerUIManager.cpp:178-197`, `:221-236`).
- **Closed, or known to be gone.** `forceCloseSUIPage` fails only for a page the game no longer has
  (the engine drops a player's pages at logout) or one whose player has no client. The bridge tells
  the two apart by setting a property on the page (which fails only for a missing page; the page is
  never shown again): `closed page=<pid>` when it closed, `gone page=<pid>` when the game no longer
  has it, both forgetting the id; otherwise a failure that keeps the id, so the next timer or
  `timer_close` tries again.
- **The server closes it at zero**, because the client does not: the timer sends itself
  `gmBridgeTimerEnd` with its page id after `seconds - elapsed` (`messageTo`), and that closes the bar
  only if it is still the open one, so an earlier timer never closes a later bar.
- With `page`, `timer_close` closes only that bar; without it, whatever bar is open. At zero,
  `gmBridgeTimerEnd` closes it the same way; a bar it cannot close keeps its id.
- Refusals (failed result): `text: 1 to 200 characters for timer`, `seconds: 1 to 3600 (the bar's
  whole time)`, `elapsed: 0 to seconds - 1 (the time already gone)`, `the bar could not be opened`, `the open bar
  (page=<old>) could not be closed; no new bar`,
  `page: the page id narrate how=timer answered, or leave it out`. `how` other than the five:
  `how: message, box, comm, mail or timer`.
- **Stores nothing durable.** The engine drops a player's windows at logout, and the script variable
  goes with the player's session: a bar is not shown again by the game after a logout or a restart.
  The caller shows it again at the next login with `elapsed` worked out from its own deadline (and
  sends nothing when the deadline has passed). With the service off, an open bar still closes itself
  at zero.
- **From bridge 10** the bar also closes when the lease it was opened under ends (the 30 second
  look of [windows and what closes them](#windows-and-what-closes-them-bridge-10)) and at a handback
  clean of the character; while such a clean runs, a timer opens nothing and fails with `a handback
  clean of this character is running; no window opens until it ends`. The service opens a bar only
  while it holds the lease on every game server, as it does every window.
- *Unverified*: the bar and its script variable across a planet change (an authority transfer), the
  player closing the bar themselves (the callback is `noHandler`, so nothing is told; the variable
  then names a closed page until the timer's end or the next bar, whose close then answers `closed`
  or `gone`), and the game's own short bar (a
  holocron) over ours.

### `hello` (what this bridge is)

`game any runScript gm.gm_bridge hello id=h1` answers
`OK h1 protocol=2 bridge=1 verbs=act,actor,ask,…,world eval=1 scene=tatooine`: the protocol, the
version of the bridge's scripts (section 6), every verb the console can call (read from the script
class itself, so the list cannot fall behind), whether eval is switched on, and the planet of the
game server that answered. Bridges 7 to 9 add `detached=1`: what `world` and `prop` place loses
its template's scripts; from bridge 10 `scripted=refuse` stands in its place: such a template is
refused ([above](#what-a-placed-object-keeps-bridge-7-refused-from-bridge-10)). From bridge 8 it
ends with `builder=<0|1> builderCredits=<0|1>`: whether the game was started with the character
builder switched on (`[CharacterBuilder] builderEnabled`), and whether it hands out credits
(`creditsEnabled`), each `1` when the setting is `true` or `1`, read as the builder terminal reads
them (`terminal/terminal_character_builder.java`, `checkConfigSetting`); a missing section or key
is `0`. An account with god level is let through by the terminal whatever they say. A `hello`
without the two fields (bridge 7 or older) says nothing of the builder: the service shows "not
known". It changes nothing.

From bridge 10 (issue #538) it ends with what the bridge needs from the game and found there:

```text
OK h1 protocol=2 bridge=10 verbs=… eval=0 scene=tatooine scripted=refuse builder=0 builderCredits=0 lease=1 leaseLeft=840 interestCap=8 reserved=gm:1,support:1 chroniclePerform=1 lootGrant=1 payout=loot:none,xp:stock handbackClean=1 handbackMode=0 askEnds=1 gcwPending=1 leaseOpens=1
```

- `lease=<0|1> leaseLeft=<seconds>`: the service's lease on the game server that answered
  ([`lease`](#lease-the-services-lease-on-a-game-server-bridge-10)); `leaseLeft=0` without one. The
  clock is read once for both, so `lease=1` always comes with `leaseLeft` of 1 or more.
- `interestCap=<n>`: the most interests a character keeps (8).
- `reserved=gm:<0|1>,support:<0|1>`: whether the game refuses each of the two names players
  `/tell` as a character's name, asked with the game's own check (`isNameReserved`, which reads
  `datatables/name/reserved.tab`). `0` means a player can take that name: the bridge's edit to the
  table is not in the running game.
- `chroniclePerform=1`: `chronicle` takes perform relics and completes them
  ([perform tasks](#perform-tasks-bridge-10)).
- `lootGrant=1`: `grant` takes `kind=loot` ([direct loot grants](#direct-loot-grants-392)).
- `payout=loot:none,xp:stock`: what `spawn`, `scene`, `world kind=npc` and `lair` place gives no
  loot unless the call says `loot=stock`, and the game's own experience unless it says `xp=none`
  ([what a placed creature pays](#what-a-placed-creature-pays-bridge-10)).
- `handbackClean=1 handbackMode=<0|1>`: `handback` takes `action=clean` (and `resume` without a
  player), and whether the game server that answered is in handback mode
  ([`handback`](#handback-what-outlives-the-bridge-bridge-10)).
- `askEnds=1`: `ask` takes `seconds` and `action=close`, and every window closes at its time, at the
  end of the lease it was opened under and at a handback clean
  ([windows and what closes them](#windows-and-what-closes-them-bridge-10)).
- `gcwPending=1`: `gcw_status` names the points granted and not yet counted
  ([`gcw_status`](#gcw_status-who-holds-a-war-region-bridge-9-not-in-a-game-yet-issue-499)).
- `leaseOpens=1`: `ask` and `narrate how=timer` open nothing on a game server process that holds no
  live lease, and say so in a failed result
  ([windows and what closes them](#windows-and-what-closes-them-bridge-10)).

The service speaks only the final bridge 10: a `hello` that answers `bridge=10` without every one
of these fields is too old, and the service says so in one sentence that names what is missing
(`finalTenLacks`, `drivers/swg-source/hello.ts`) and asks for the game's scripts to be updated.

What `hello` cannot see from inside the game is not in it: whether the login hook attaches the
player script, whether the survey tool notes the resource, whether the NewsNet template attaches
`gm.gm_news`, and the chat server's tell interception. Those are checked on the installed files
(`install.sh --check`, [bridge/README.md](../../bridge/README.md#what-the-bridge-needs-from-the-game))
and on a character with `handback`.

A game whose scripts are from before the version has no such console handler and answers the call
with no `OK`/`ERROR` line. The caller takes that, after a `ping` that was answered, as **bridge 0**.

### `place` (is a point a place to stand; bridge 3)

Read-only, no player. `game <pid of the planet's game server> runScript gm.gm_bridge place
id=<id>&scene=<planet>&pts=<x,z;x,z;…>[&anchor=<object id>]`: up to six points; `anchor`, an
object in the world on that planet (a character who stands in the open). It runs on the game
server of `scene` and refuses with `ERROR <id> this game server runs <x>, not <scene>` elsewhere.
The reply is the same escaped multi-line text as the service's place checker answers through
`eval` (`PLACE_EVAL_BODY` in `packages/core/placecheck.ts`): `OK <id> scene=<planet> n=<points>`,
then for each point `p|x|z|h=|w=|d=|r=|c=|n=|b=|v=`, and for a bad point the nearest good one as
`s|…`, `s|none` or `s|late`. `v` is `1` when the anchor sees the point 1.5 m above the ground,
`0` when it does not, `-` with no anchor (or one that does not exist or is not in the world), and
`?` when the game could not say. A game has it from the bridge that the service names 3 for it
(`BRIDGE_SINCE`); the service asks with it when `hello` lists it, and through `eval` otherwise.
The specification for the game's side, with the natives and their C++, is on issue #138.

From **bridge 6**, with an anchor, `v` has two more values (issue #238), and neither says whether
the point is seen:

| `v` | Meaning |
|---|---|
| `@` | The point is within a building's bounds (the measure behind `b=` is at most 1). The engine asks a point with no cell as open world, so its answer is not counted. Takes precedence over `~` |
| `~` | Another point with the same anchor, planet and x rounded toward zero to 5 m was asked first, earlier in this call or in a call less than 3 s ago: the engine's line-of-sight cache (1.5 s, keyed on x alone) gave this point that one's answer. The same exact point asked again in one call keeps its own answer |

The game still calls a point bad for its ring search when `canSee` said 0, marked or not. The
service reads `@` and `~` only from a game whose `hello` reports bridge 6 or later
(`BRIDGE_ANSWERS_SINCE` in `drivers/swg-source/hello.ts`); for an older one, or through `eval`,
anything but `1` and `0` is no answer about sight. When more than a quarter of the points asked
around a character come back `~`, it asks them again after 3.5 s, one point per x strip a call.
The bridge cannot see an entry another caller made in the last 1.5 s with the same anchor (the
eval checker, a game script): do not run both on one anchor within 3 s.

### `ask` (a question in a window)

A player verb. `player`, `ask` (the question's id, chosen by the caller, `[A-Za-z0-9_-]{1,40}`),
`kind`, `text` (1 to 1000 characters), `title` (up to 60), and for a list `choices`: 2 to 8
answers of 1 to 80 characters each, separated by `|`.

| `kind` | The window | `answer` in the event |
|---|---|---|
| `yesno` | Two buttons | `yes` or `no` |
| `list` | A list and OK | `choice`, with `index` (from 0) and `text` (the line picked) |
| `text` | A line to type and OK | `text`, with `text` (what was typed, up to 127 characters) |
| `ok` (bridge 8) | The message and an OK button only | `yes` for OK; `closed` for any other way the window is closed |

The reply is `OK <id> accepted`, then a `result` event (`asked <ask> (<kind>); the answer is an
"answer" event`). The answer is one more event, written when the window closes:

```json
{"ts":"...","type":"answer","id":"q7","player":"Name","oid":"123","kind":"list","answer":"choice","index":1,"text":"Walk away"}
```

A window closed without a button, with Cancel, or with OK and no row selected, is `answer`
`closed`. **A player who logs out with the window open sends nothing**: the caller keeps its own
time limit. Text, title and choices go through the game's text filter. Nothing is saved: an open
question is kept in script variables on the player and is gone with a restart. From bridge 10 a
window also has a time of its own and ends with the lease it was opened under (below).

`kind=ok` (bridge 8) takes no `choices`; an empty `title` shows a blank one. A bridge before 8
refuses the kind (`ERROR <id> kind: yesno, list or text`): the service never sends it to such a
game (`asksOk` in `drivers/swg-source/hello.ts`). The service shows a playable story's plain
message with it and completes the step only on `yes`: closing it completes nothing, and the
message is shown again ([the design](game-master.md#a-plain-message-in-a-playable-story)).

#### Windows and what closes them (bridge 10)

Bridge 10 (`hello` answers `askEnds=1`; issue #566) gives every window an end the game keeps. The
game's own description is the section "Windows and what closes them" of `GM-BRIDGE.md` in
[swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc).

```text
game any runScript gm.gm_bridge ask id=<id>&player=<name>&ask=<question>&kind=yesno&text=…&seconds=300
  result detail: asked <question> (yesno); the answer is an "answer" event
game any runScript gm.gm_bridge ask id=<id>&player=<name>&ask=<question>&action=close
  result detail: closed ask=<question> page=<page id>[,…]   or   no window ask=<question>   (both ok)
```

- `seconds` (1 to 3600, default 3600; otherwise `seconds: 1 to 3600 (how long the window stays
  open)`): the window's time. At its end the game closes it.
- `action=close ask=<id>` closes every window of that question at once (the service may open one
  question on two pages). `no window ask=<id>` is fine: none was open.
- **What closes a window**: the player (the one `answer` event); its time; the end of the lease it
  was opened under, at the game's next look (every 30 seconds while such a window is open, a
  `messageTo` that is not exact: up to about 40 seconds after the lease ended was seen, 37 s at a
  switch-off), when the lease ran out, was switched off, handback mode began or a new lease was taken; `action=close`;
  a handback clean of the character; the logout. **Only the player's click writes an event.** A
  close at its time, at its lease's end, by `action=close`, at a clean or at a logout is silent: the
  caller records the question's end itself.
- **A click answers only before the window's end and while the lease it was opened under is the
  live one.** Otherwise the window is closed and nothing is written. A window opened without a lease
  never answers. The first click that answers closes the question's other windows.
- **A planet change** (an authority transfer) carries the windows to the other game server process,
  whose lease has another id: its next look closes them, and a click there before it is refused.
  The game writes a `login` event at every planet change.
- **The game opens no window without a live lease** (`hello` answers `leaseOpens=1`; swgsource-dsrc
  pull request 35). The character's own game server process checks it as it handles the open: the
  console still answers `OK <id> accepted`, and the refusal is the `result` event of the same request
  id, `ok: false`, with the detail `ask: this game server holds no live lease; no window opens` (for
  the bar: `narrate: this game server holds no live lease; no window opens`). A window counts as open
  only once its result says ok.
- **While a handback clean of the character runs** (and the lease is live), `ask` and
  `narrate how=timer` open nothing and fail, in the same result form, with `a handback clean of this
  character is running; no window opens until it ends`; `action=close` still works, without a lease
  too. The clean closes the character's windows.
- **A window whose end cannot be queued** is closed again, and `ask` fails with `the window could
  not be given its time; closed again`.

What the service does with it (issue #566):

- **It opens a window only while it holds the lease on every game server.** Before `ask` and
  `narrate how=timer` it reads the process list again (`game enumerate`), checks that the lease of
  every game server process is held and has not run out (a process started since the last round is
  not leased yet), renews once if not, and otherwise refuses in one sentence: `no window was
  opened: a window opened without the game master's lease never answers, and the lease is not held
  on every game server now (<why>)` (`forWindows`, `drivers/swg-source/lease.ts`). The gap left
  (a lease that ends in the game between that check and the open) is the game's: its refusal is
  authoritative, nothing is recorded open, the lease of that process is taken again at once, and
  the service says `no window was opened: the game server of <planet> that <Name> is on holds no
  live lease of the game master (it may have just started, or its lease just ended), so the game
  opens no window there; the lease is renewed within a minute, and the window opens at the next try
  (the next login, word or restage)`. The handback refusal becomes `no window was opened: a
  handback clean of <Name> is running in the game, and no window opens until it ends (its handback
  event)`. No result in time: the window is closed again and counts as not opened.
- **Every `ask` carries `seconds`**, counted from the window's absolute end right before the send
  (after the lease's check): what is left of the question's own time (a question of the `ask` tool,
  a notice, a ticket's or report's question), or an hour from the opening for a story's choice or
  message and a reward choice, which wait for the player's next visit anyway. An end already past
  sends nothing (`no window was opened: its time was over before it could be sent`).
- **Every opening has an id of its own** (the `ask` id): a story's step and a reward choice that are
  opened again get a new one (`qs-…-<n>`, `rc-<chronicle>-<n>`; the chronicle stays the reward's
  payout key). An answer or a close counts only for the current opening; one of an earlier opening
  is ignored and logged once. A story's answer counts only for the lines the player saw in that
  window. A reward's windows are opened and closed one at a time for each character (its window
  lock): a replacement is never sent while the close of the one before is on its way.
- **It stamps each window with the lease it was opened under and its process**, as a lease token of
  its own (`epoch`, `drivers/swg-source/lease.ts`): for the game server process the player is on
  (the planet of their last `login` event), the service's run, the process and a count raised
  whenever that process's lease may have ended; for an unknown process, the galaxy's token, which
  moves with any process's lease end. It does not know the game's lease id. A lease end on one
  process ends the windows opened there and leaves another process's windows open and answerable.
  A window an earlier run of the service opened is taken as still open until this run sees a lease
  end: a renewal of a live lease keeps its id, so a restart of the service alone closes nothing (a
  lease that ran out while the service was down is then known only at the window's time, a login
  or a clean). The countdown bar keeps the same mark, and is shown again once the game closed it at
  its lease's end or at a clean.
- **It records every silent end itself** (`drivers/swg-source/windows.ts`): at the window's time
  (with five seconds' grace for a click in its last second), at its lease's end (the token moved
  on), at the player's `login` event (a logout or a planet change closed it: every window of an
  earlier **session**, so a relog within a minute ends what the logout closed, and a window opened
  right after the login is kept), and at a handback clean of the character (the `handback` event,
  and the `result` of an operator's clean of that one character, `handback <Name> cleaned: …`, also
  when it is read late: only the windows opened before it end). A login is one move: the login's
  cleanup and the story's windows first, then one reward window, once. At its time, a login and a
  lease's end it also sends `ask action=close`, which is harmless when the game closed it already
  (a close that fails then is not logged: the window is closed), and it does whenever it ends a
  question itself (a story abandoned or restaged, a reward choice set aside, a question run out, an
  agent's `ask action=close`). **After a handback clean it sends no close**: the clean closed the
  windows and detached the observer, so a close would never be answered.
- **A close it did not send is recorded as unknown.** A confirmed close (`closed ask=<id> page=…`)
  whose request id is not one of the service's own closes (one typed at the game's console) ends
  that opening at once, as a question's `no answer`, a story's closed window or a reward choice
  that waits again, with the reason `closed in the game; the service does not know by whom`. So
  does an agent's first `ask action=close` that finds `no window ask=<id>`: something closed it, and
  nothing says what. The service never guesses a reason (a later lease end or clean does not give
  it one). The ids of its own closes are kept in memory: after a restart of the service, a late
  result of a close sent before it is taken as not its own.
  A close is **certain** only when the game confirmed it (`closed ask=…` or `no window ask=…`) or
  closed the window by itself; one that timed out or was refused leaves the question or the choice
  open and **closing** (an answer still counts), and the clock sends it again. Before a question is
  ended with no answer, an answer the game already wrote (read or still in the events file) wins.
  - A question (the `ask` tool, a notice, a ticket's or report's question) becomes `no answer`, and
    the answer says why when it was not its time: `the window ended before its time (the game
    master's lease it was opened under ended, and the game closed it)`.
  - A story's choice or message window becomes `closed` with the same reason in the story's notes;
    it opens again when the player next arrives or speaks, or at `story action=restage`, and the
    reward windows it held back are freed.
  - A reward choice goes back to waiting (never stuck): it opens again at the player's next login,
    when they speak near one of the server's characters, or when the window that held it back ends.
- **A late `answer`** for a question the service had ended is not taken (a story's choice is still
  taken, as before: the step is the player's decision), and the service logs it once at warning
  level.

### `map` (a place on the planetary map)

No player. Like `world`, it runs on the game server the line is sent to, which must run the
`scene`. `action` is `add`, `remove` or `check`; `oid` is an object the `world` verb placed on
that game server (an object, or the keeper of an npc change), and the place is where that object
stands.

| `action` | Params | Reply |
|---|---|---|
| `add` | `scene`, `oid`, `name` (1 to 40), `category` and optionally `sub` (rows of `datatables/player/planet_map_cat`) | `added=<oid> category=<category> x=<x> z=<z>` |
| `check` | `scene`, `oid` | `on=0`, or `on=1 category=<c> x=<x> z=<z> name=<name>` |
| `remove` | `scene`, `oid` | `removed=<oid>` |

The game does not save such a place (it is a dynamic map location, kept in memory): it is gone
after a restart, and the caller adds it again. `world action=remove` of its object takes the
place off the map too. `add` can answer before the planet's map has the place, when the planet
object is kept by another process; `check` reads it back. An unknown category is refused by the
verb, because the engine would refuse it with only a line in its log.

### `waypoint` (a waypoint in a datapad)

A player verb. `action` is `add`, `remove` or `list`.

| `action` | Params | Result event |
|---|---|---|
| `add` | `planet` (one of the twelve ground planets a chronicle takes), `x`, `z`, `name` (1 to 60), optional `color` (`blue`, `green`, `orange`, `yellow`, `purple`, `white`) | `waypoint <oid> at <planet> <x> <z>`, `objects` `["<oid>"]` |
| `remove` | `oid` | `waypoint removed`; refused for an id that is not a waypoint in that player's datapad |
| `list` | | `waypoints: <n>`, then a line `<oid> <planet> <x> <z> <name>` for each |

The game saves a waypoint with the character: it survives a restart and stays until it is removed,
by this verb or by the player. The verb cannot tell a waypoint it made from the player's own, so
a caller passes `remove` only ids it was given by `add`.

### `motd` (the login message)

No player; any game server. `action` is `set` (with `text`, 1 to 500 characters), `clear` or
`get`. Replies: `set chars=<n>`; `cleared`; `set=0`, or `set=1 text=<text>`.

It is the game's own login message, the object variable `galaxyMessage` on the Tatooine planet
object that the god command `/setLoginMessage` sets: every player reads it in red at login, once
a session, and with `/motd`. **The game saves it itself**: it is still there after a restart and
stays until `clear`. A `get` straight after a `set` can still show the old text, when the planet
object is kept by another process.

### `resource` (how rich the ground is in a resource type)

Read-only, no player. A console handler, sent to **the game server of the planet** (the pid from
`game enumerate`): the density map is that server's planet's.

```text
game <pid> runScript gm.gm_bridge resource id=<id>&action=density&scene=<planet>&type=<type name>&x=<x>&z=<z>
game <pid> runScript gm.gm_bridge resource id=<id>&action=richest&scene=<planet>&type=<type name>[&x=<cx>&z=<cz>][&range=<m>]
```

| Param | Bounds |
|---|---|
| `scene` | Must be the answering server's scene, else `ERROR <id> this game server runs <scene>, not <asked>` |
| `type` | `[A-Za-z0-9_]{1,60}`, a resource **type**'s name (not a class), looked up with `getResourceTypeByName` before any other native; unknown: `ERROR <id> no such resource type` |
| `x`, `z` | Required for `density`; clamped to -8000..8000. For `richest`, the centre, default 0 0 |
| `range` | `richest` only: 320..8000 m from the centre to the edge, default 8000 (the whole map) |

Any other `action`: `ERROR <id> action: density or richest`. The reply is one line:

```text
OK <id> type=<name> scene=<planet> x=<int> z=<int> density=<0.000..1.000>
OK <id> type=<name> scene=<planet> x=<int> z=<int> density=<0.000..1.000> step=<m>     (richest)
```

The density is `getResourceEfficiency`, whose C++ is `ResourcePoolObject::getEfficiencyAtLocation`,
the multifractal the survey tool reads. It is **0** for a type that has ended, a type with no pool
on that planet, and a point in a cell, so `density=0.000` from `richest` means "not here". With
the game's `spawnAllResources` on, a type has a pool on every planet
([resources](../proposals/resources.md#14-the-configuration-that-changes-all-of-this)), so the
service takes the planets a type is on from its database, not from this verb. `richest` reads a
65 × 65 grid `range/32` apart, then 21 × 21 points a tenth of that apart around the best one
(4,666 reads): `step` is the finer spacing (25 m for the whole map), and the true best is within
about one step. The service asks `richest` once for each type and planet and keeps the answer: a
type's ground does not change while it lives.

### `weather` (a planet's weather, bridge 3)

No player; sent to the planet's own game server, like `news`.

```text
game <pid> runScript gm.gm_bridge weather id=<id>&scene=<planet>&action=get
  OK <id> scene=<planet> weather=<clear|mild|heavy|severe> by=<verb|start>
game <pid> runScript gm.gm_bridge weather id=<id>&scene=<planet>&action=set&weather=<clear|mild|heavy|severe>
  OK <id> set scene=<planet> weather=<name> was=<name> by=<verb|start>
```

It calls `setWeatherData(index, windX, windZ)` with index 0 to 3, as the game's own
`/admin setWeather` does. Players see it at their next time sync, within about 30 seconds. **No
native reads the weather**: the verb answers what it set, kept in the planet object's script
variable `gm_weather`, which a restart clears as it clears the weather. `by=start`: the verb has not
set it since this game server started, and the game starts clear. `was=` and `by=` in a `set` reply
are what `get` would have answered just before: the service's undo sets `was` again. A weather set
with `/admin setWeather` since is not seen. Refusals: `action: get or set`, `this game server runs
<x>, not <scene>`, `this game server has no <scene> planet object`, `weather: clear, mild, heavy or
severe`, `the game could not set the weather`. The service holds it as a world change of kind
`weather` ([a world change](game-master.md#a-world-change)); the natives:
[the weather is not saved](../knowledge/weather-is-not-saved-or-read.md).

### `lair` (the game's own hunting ground, bridge 5)

No player; sent to the planet's own game server, like `world`. The answer is the reply line, with
no event.

```text
game <pid> runScript gm.gm_bridge lair id=<id>&action=place&change=<change>&scene=<planet>&x=<x>&z=<z>&lair=<lair type>&level=<1..90>
  OK <id> objects=<lair oid>
game <pid> runScript gm.gm_bridge lair id=<id>&action=check&oids=<oid,...>
  OK <id> alive=<oid,...>
game <pid> runScript gm.gm_bridge lair id=<id>&action=remove&oids=<oid,...>
  OK <id> removed=<oid,...>
```

`place` makes the game's own spawner's calls: the lair object, its level, its difficulty and its
type, then the message that sets it up; its creatures appear about four seconds later. The type
must be a table of `datatables/npc_lair/` (checked by the game before any native, and by the
service before it sends). The lair is tagged `gm_world=<change>`, as everything `world` places, so
`map add` can list it; `check` and `remove` take only lairs with that tag. `remove` destroys the
lair and takes it off the planetary map; the game clears its creatures. Refusals: `action: place,
check or remove`, `this game server runs <x>, not <scene>`, `change: …`, `x and z: …`, `level: 1 to
90`, `lair: a table of datatables/npc_lair/ …`, from bridge 10 `x: a whole number` (and `z`,
`level`) and the lease's refusals ([the lease](#lease-the-services-lease-on-a-game-server-bridge-10)),
`the lair could not be created`, `bad oid <oid>`. From bridge 10 `place` takes `loot` (`none`, the
default, or `stock`) and `xp` (`stock`, the default, or `none`; `loot: none (the default) or stock`
and `xp: stock (the default) or none` otherwise), and its reply is `objects=<lair oid>
loot=<none|stock> xp=<none|stock>`. Its lair script is `gm.gm_lair` (the lair's `poi.script`), the
game's own lair script that marks each creature as it makes it, its first wave, every later one, the
defenders, the respawns and the boss before its `startCombat`, and stamps each with the lease; with
`xp=none` its objective too ([what a placed creature pays](#what-a-placed-creature-pays-bridge-10)).
When the lease takes a lair, its creatures go with it at once, whether they fight or not (below):
each carries the lease's stamp of its own. What a lair does after (not saved, gone at once in a mission city, ends by itself):
[a lair](../knowledge/a-lair-is-not-saved-and-takes-its-creatures.md).

### `holiday` (a shipped holiday; specified, not in a game yet)

No player; any game server. Specified on issue #154 for the game's side.

```text
game any runScript gm.gm_bridge holiday id=<id>&action=list
game any runScript gm.gm_bridge holiday id=<id>&action=start&name=<holiday>
game any runScript gm.gm_bridge holiday id=<id>&action=stop&name=<holiday>
```

`name` is one of `halloween`, `lifeday`, `loveday`, `empireday_ceremony`, the four the game's
`holiday_controller` knows, checked against that list before any native. `start` calls
`startUniverseWideEvent` and is refused with `ERROR <id> this game was not started with
[GameServer] <name>=true` when the key is off; `stop` calls `stopUniverseWideEvent`. Every answer
carries what runs after the call and the keys the game was started with:

```text
OK <id> running=<getCurrentUniverseWideEvents()> keys=halloween:0,lifeday:1,loveday:0,empireday_ceremony:0
OK <id> started=lifeday running=lifeday keys=…
OK <id> stopped=lifeday running= keys=…
```

`running` is the game's own list of universe-wide events: it can hold an empty name (removing the
first of several events leaves its comma, `PlanetObject::removeUniverseEvent`) and events other than
the four holidays. The service keeps only the four holidays from it.

The game does not save what runs: a restart empties it, and the game's own controller starts a
holiday whose key is on about ten minutes later
([two switches](../knowledge/holidays-two-switches.md)).

### `lease` (the service's lease on a game server; bridge 10)

Not in a game yet (issues #539, #540). No player. The service says, again and again, that it is
there; a game server where it has stopped saying so watches no player and keeps nothing the bridge
placed.

```text
game <pid> runScript gm.gm_bridge lease id=<id>&action=renew&ttl=<60..3600>
  OK <id> lease=1 left=<ttl> scene=<planet>
game <pid> runScript gm.gm_bridge lease id=<id>&action=off
  OK <id> lease=0 left=0 scene=<planet>
game <pid> runScript gm.gm_bridge lease id=<id>&action=get
  OK <id> lease=<0|1> left=<seconds> scene=<planet>
```

- Refusals: `ERROR <id> ttl: 60 to 3600 seconds` (`ttl` is digits only); `ERROR <id> action: renew,
  off or get`; and for `renew` on a game server in handback mode, `ERROR <id> handback: this game
  server is in handback mode (handback action=resume first)`.
- **Handback mode ends the lease** (issue #566). `handback action=clean` without a player ends the
  lease on that game server exactly as `action=off` does, and while the mode is on a `renew` is
  refused as above (`off` and `get` answer as always). `handback action=resume` ends the mode and
  takes no lease: the lease comes back only with the service's next `renew`.
- **One lease for each game server.** The lease is the time until which the service has said it is
  there, kept in the memory of the game server the line reached (a property of its Java VM,
  `gm.bridge.lease`, holding the end on that game server's own clock and the lease's id), so every
  script of that game server reads the same one. `game any` reaches one game server only: the
  service sends `renew` to each pid that `game enumerate` lists, and to a new one as soon as it
  appears. `left` is rounded up to the second, and the clock is read once for each answer, so
  `lease=1` never comes with `left=0` (in `hello` too). A `renew` sets the end to `ttl` from now,
  shorter or longer than before.
- **The lease's id.** A `renew` of a live lease keeps its id. A `renew` that finds no live lease
  (the first, after `off`, after the lease ran out) starts a new id. Everything the bridge places
  is stamped with the id of the lease it was placed under (objvar `gm_lease.id`) and goes once that
  is not the live id: a lease that ran out and was renewed before the next look still takes what
  was placed under the old one.
- **A game server starts without one.** After a restart of a game server (a planet, or the whole
  game) nothing is leased there until the service renews; nothing is saved.
- **The service's rhythm**: `ttl=900`, renewed every five minutes, as the news edition is. If the
  service stops, everything below ends within 15 minutes and 30 seconds, with no call.

**While a game server is leased**, the bridge there observes and keeps what it placed. **Without the
lease** on it:

| What | Without the lease |
|---|---|
| Player observations | No `login`, `logout`, `survey`, `report`, `chronicle`, `prop`, `scene` or `interest` event ([section 2](#2-reply-and-events)). The Chronicle watcher marks nothing as told, so it reports what changed at its first look with a lease |
| The observers' own work (issue #566) | Returns before reading, allocating, logging or queueing anything: the interest triggers (`OnSomeTaskCompleted`, `OnAddedToGroup`, `OnGroupFormed`, `OnGroupMembersChanged`, `OnCollectionSlotModified`), `OnSurveyDataReceived` (the survey's script variable stays for the next survey to set again), and on a Chronicle holocron `ChroniclesMessageBoxCompleted` (no log line) and the watcher's look (none is queued). The game's own handling goes on. What is not observation is not gated: the logout's cleanup of interests, and on a Chronicle holocron the **activation** (`handleQuestHolocronActivated`: the quest marked active, its first phase's tasks shown open by `gmChronicleShowOpen`) and the **timing and completion of perform tasks** (`startPerform`, `CheckPerformanceComplete`). They are active quest behaviour for a player who is playing the quest, and run without a lease |
| `handback` | Answers, and `action=clean` cleans, whatever the lease; the `handback` events are written whatever the lease too (they record a removal, not an observation). Only the game's console calls it, never an eval or another script ([who](#handback-what-outlives-the-bridge-bridge-10)) |
| `world action=place` (both kinds), `lair action=place` | `ERROR <id> the bridge is not leased on this game server (lease action=renew first); nothing placed`, checked after the arguments and before anything is created |
| `scene`, `prop`, `spawn` | A failed result, `the bridge is not leased on this game server (lease action=renew first); nothing placed`. The lease checked is that of the player's own game server |
| `interest action=add` | A failed result, `the bridge is not leased on this game server (lease action=renew first); no interest kept`. Interests already kept notice nothing |
| A placed actor | Runs no reaction (the defeated line included) and reports nothing |
| A placed prop | Completes no task and writes nothing: a player who uses it reads "There is nothing more here." |
| A world keeper | Puts back no character |
| The news call-out | Calls nobody out (the edition itself ends with its own `ttl`) |

**What the bridge placed removes itself.** Each object `world` (`kind=object`), the keeper of
`kind=npc` and each character it spawns, a `lair`, each actor of `scene`, a `prop` and each
creature of `spawn` is stamped with the lease's id and gets the script `gm.gm_lease` when it is
placed (from its `OnAttach`, and from `OnInitialize` too). It looks every 30 seconds
(`gmLeaseLook`, a `messageTo` that is not guaranteed: it is lost only when its object is unloaded
by the game; each look sends the next before it does anything else) and, once its stamp
is not the live lease's id, removes its object:

- **A creature** (an actor, a character, a creature of `spawn` or of a lair) is first made
  invulnerable, its hate list cleared and its combat state ended, so no script of the game defers
  the removal for the fight (the game's lair creatures otherwise put theirs off while in combat:
  `theme_park.poi.poi_object`, in steps of 60 and 120 seconds). It is then destroyed **in the
  middle of a fight too**: the player it fought is left with no opponent.
- **A corpse** goes the same way, **with its loot**: what nobody looted by then is gone.
- **A lair** first finds its creatures (those within 256 m whose `poi.baseObject` is the lair),
  stamps them, gives them `gm.gm_lease` and removes them as above; then itself.
- **Then the object** is taken off the planetary map and destroyed.
- **A removal the game refuses** (a script of the object answering its destroy trigger with an
  override) is tried again at the next look, every 30 seconds, until it succeeds.

**The bound.** Everything stamped with a lease other than the live one is gone within 30
seconds of the moment its id stopped being the live one: at `lease action=off`, when the lease
runs out unrenewed, or when a new lease is taken after one of those. So `lease action=off` clears
the game server within 30 seconds; a stopped service leaves nothing standing within the `ttl` it
last sent and 30 seconds (with the service's rhythm, 15 minutes and 30 seconds). The exceptions,
stated: an object one of whose own scripts keeps refusing its destroy stays, tried every 30
seconds; and a lair creature more than 256 m from its lair when the lair goes is left to the game's
own lair cleanup, which waits until it is out of combat. An object that passes to another game
server is judged by that game server's lease. `world action=remove` stays the way to remove one
change at once. The timers of `scene` (`minutes`) and `prop` (`minutes`) still end them earlier.

**Nothing placed is saved.** An object whose template the game saves (persists by default) is
destroyed again and refused at placement ([`world`](#world-things-placed-for-everyone)), so after a
restart nothing the bridge placed comes back.

The lease does not stop what a verb asks for: reads, `ask`, `narrate`, `tell`, `grant`, `act`,
`quest`, `effect`, `handback` and the other verbs answer whatever the lease. The changes the game keeps from
them are listed by [`handback`](#handback-what-outlives-the-bridge-bridge-10).

*Unverified*: that the game's Java VM lets a script set a system property (if it refuses, `renew`
answers an error and nothing is leased, so the bridge stays off); the removal seen in a client; a
keeper's characters and a lair's creatures going with it; a creature removed in the middle of a
fight; the refusal of a template that persists by default.

### `interest` (notice one fact about a player, once; bridge 10)

Not in a game yet (issues #556, #558). A player verb on the player's own game server: the reply is
`OK <id> accepted`, then one `result` event. The service asks the player's observer
(`gm.gm_bridge_player`) to notice one fact once; when it happens, the observer reads the game's
state again and writes one `interest` event, then forgets the interest.

```text
game any runScript gm.gm_bridge interest id=<id>&player=<name>&action=add&key=<key>&run=<run>&ttl=<s>&kind=task&quest=<quest>&task=<n or TASK_NAME>
game any runScript gm.gm_bridge interest id=<id>&player=<name>&action=add&key=<key>&run=<run>&ttl=<s>&kind=group[&with=<first name>]
game any runScript gm.gm_bridge interest id=<id>&player=<name>&action=add&key=<key>&run=<run>&ttl=<s>&kind=collection&slot=<slot>[&value=<n>]
game any runScript gm.gm_bridge interest id=<id>&player=<name>&action=list
game any runScript gm.gm_bridge interest id=<id>&player=<name>&action=clear[&key=<key>]
```

| `action` | Params | Result `detail` |
|---|---|---|
| `add` | `key` (`[A-Za-z0-9_-]{1,40}`; the same key again replaces that interest), `run` (the story run and its revision, `[A-Za-z0-9_.:-]{1,60}`), `ttl` (60 to 86400 seconds), `kind` and its subject (below) | `interest <key> added kind=<kind> <subject> run=<run> ttl=<ttl> baseline=<baseline> (<n> of 8)` |
| `list` | | `interests: <n> of 8`, then a line for each: `<key> <kind> <subject> run=<run> left=<seconds> pending=<0\|1>` (`pending=1`: a check is queued) |
| `clear` | optional `key` | `cleared <n>` (every interest without `key`; `0` when there was none) |

| `kind` | Subject params | `<subject>` | `baseline=` (the fact as it is when added) |
|---|---|---|---|
| `task` | `quest` (a ground quest, `[A-Za-z0-9_/]{1,100}`, looked up with `groundquests.getQuestIdFromString`), `task` (its step: a number from 0 to the quest's last, at most 15, or the step's `TASK_NAME`) | `quest=<quest> task=<n>` | `quest=<active\|complete\|none> task=<complete\|active\|none>` |
| `group` | optional `with` (another character's first name, `[a-z'-]{2,40}`) | `with=<name\|any>` | `grouped` or `alone` |
| `collection` | `slot` (a row of `datatables/collection/collection.iff`), optional `value` | `slot=<slot> value=<n>` | `current=<n>` |

Refusals (failed result), checked in this order: `action: add, list or clear`; `key: [A-Za-z0-9_-]{1,40}`
(for `clear`: `key: [A-Za-z0-9_-]{1,40}, or leave it out for all`); `run: [A-Za-z0-9_.:-]{1,60}
(the story run and its revision)`; `ttl: 60 to 86400 seconds`; `the bridge is not leased on this
game server (lease action=renew first); no interest kept`; `full: 8 interests on this character
(clear one first)` (a key being replaced does not count, and the interests whose `ttl` is over are
dropped before the count); `kind: task, group or collection`; then
by kind:

- `task`: `quest: unknown quest '<quest>'`; `task: a step of <quest> (0 to <last>, or its
  TASK_NAME)`.
- `group`: `with: another character's first name, or leave it out` (a name of no character, or the
  player's own).
- `collection`: `slot: not a collection slot`; `slot: <slot> is hidden from players` (the slot, its
  collection, page or book is `hidden` in the table); `slot: the game does not tell scripts about
  <slot> (noScriptNotifyOnModify)`; `value: 1 to <top> for <slot>` (`<top>` is 1 for a slot that is
  one bit, the slot's `maxSlotValue` for a counter, 1000000 for a counter with no maximum; without
  `value`, the top, and a counter with no maximum needs `value`); `slot <slot> is already at <n>
  (value <value>): nothing to cross`.

**What is noticed.** An interest waits for a change, not a state: the `baseline` says how things
stand when it is added, and the service decides what to do when the fact already holds.

| `kind` | The game's trigger on the player | The check, read again | The event's own fields |
|---|---|---|---|
| `task` | `OnSomeTaskCompleted` for that quest and step (the engine fires it after it marked the step complete and before the quest goes on, completes or is cleared) | 1 s later: the quest still active with the step complete is `task_complete`; the quest completed, `quest_complete`; neither active nor completed, `quest_cleared` (a quest that clears on that step). An active quest whose step is not complete is not confirmed | `"quest":"<quest>","task":<n>,"state":"task_complete\|quest_complete\|quest_cleared"` |
| `group` | `OnAddedToGroup` or `OnGroupFormed` (the character joins or forms a group), or `OnGroupMembersChanged` with someone added (someone else joins the character's group: the only trigger a member already in it gets, `GroupUpdateObserver`); all are one notice | 5 s later: the character is in a group, with at least one other player of it present (connected, in the world, on the same planet, within 100 m), and `with` among them when given | `"group":"<oid>","leader":"<oid>","with":[<first names of those present, up to 8>],"with_oids":[…],"members":<the group's size, the character included>` |
| `collection` | `OnCollectionSlotModified` for that slot, a rise across the value (before below it, now at or above; a reset is not one) | 1 s later: the slot is at the value or above | `"slot":"<slot>","collection":"<collection>","value":<n>,"current":<n>` |

Each event also carries `"player"`, `"oid"`, `"key"`, `"run"` and `"kind"` ([section 2](#2-reply-and-events)).
A check that does not confirm the fact writes nothing and leaves the interest waiting for its next
trigger; so does a check that finds the character no longer connected, in the world and
authoritative on that game server. An interest is consumed only once its event is written: when the
line cannot be appended, the interest is kept and checked again 30 s later.

**How it stays cheap and safe.**

- Kept in script variables on the player only (`gm_interest.*`: in memory, never saved), at most 8 a
  character. Without the lease, or with no interest kept (issue #566; the lease is tested first), each trigger returns at once,
  before it reads, allocates or queues anything, and writes nothing. Every trigger
  answers `SCRIPT_CONTINUE`, so the game's own handling goes on, and an error in it is caught.
- One check at a time for an interest: after a trigger queues its check (`gmInterestCheck`, a
  `messageTo` that is not guaranteed), further triggers for it are ignored until the check has run.
  A check queued more than 30 s before is taken as lost (a planet change) and the interest listens
  again. A check for an interest that was cleared or replaced since does nothing.
- An interest ends when its event is written, at `clear`, when its `ttl` is over (it is dropped at
  the next trigger, check or `list`), and at logout.
- **With the service off** the lease ends: triggers act on no interest and no event is written. An
  interest is kept until its `ttl` or the logout, and listens again if the lease is renewed before.
- **At a restart** of the player's game server the player is disconnected: the interests are gone.
  The service adds them again after the next `login` event.
- *Unverified*: the five triggers in a running game (`OnGroupMembersChanged` is read from the
  engine's `GroupUpdateObserver` and its trigger table, `OO[O[O[`, not seen fire), a quest that
  clears on its step, a group joined and left within 5 s, a collection rise and reset, and whether
  the script variables go with a character to another game server at a planet change.

### `effect` (a visual effect from the game's own files; bridge 10)

Not in a game yet (issue #542). The effects are the game's own: the rows of type
`immediate_effect` (`type` 2) of the storyteller table
(`datatables/item/master_item/storyteller_item.iff`, the 26 rows named `st_ie_…`), whose file the
game's storyteller plays with `playClientEffectLoc`. The caller names a row, never a file.

At a place, no player, on the planet's own game server:

```text
game <pid> runScript gm.gm_bridge effect id=<id>&scene=<planet>&name=<st_ie_…>&x=<x>&z=<z>[&range=<m>]
  OK <id> played=<name> file=<file> scene=<planet> x=<x> z=<z> players=<n>
```

At a player (a player verb: `OK <id> accepted`, then a `result` event):

```text
game any runScript gm.gm_bridge effect id=<id>&player=<name>&name=<st_ie_…>[&range=<m>]
  result detail: played <name> (<file>) at <x> <z> on <planet> for <n> player(s) within <range> m
```

- `name`: `st_ie_[a-z0-9_]{1,60}` and a row of type 2 whose file is `clienteffect/….cef` or
  `appearance/….prt` (lowercase letters, digits, `_` and `/`). Refusals: `name: an immediate effect
  of the game's storyteller table (st_ie_...)`; `name: <name> is not an immediate effect of the
  game's storyteller table`; `name: <name> names no effect file the bridge plays`. At a place, first
  `this game server runs <x>, not <scene>`, and `x and z: where on the planet's ground` when either
  is missing. `x` and `z` are **whole numbers** of metres, clamped to -8000..8000; the effect is
  played at the ground's height.
- `x`, `z` and `range` that are not whole numbers (a sign and digits) are refused, at a place with
  `ERROR <id> <param>: a whole number`, at a player with a failed result `range: a whole number`.
- `range` (16 to 165 m, a whole number, default 80; a value outside is clamped): the players within it at that
  moment are sent the effect, and only they see it. `players=0` sends nothing. At a player, the
  effect plays where the player stands.
- Plays once. It places no object, keeps nothing and carries no text, so it needs no lease; with
  the service off nothing is played, and a restart has nothing to forget.
- *Unverified*: each of the 26 effects as a client draws it.

### `handback` (what outlives the bridge; bridge 10)

Not in a game yet (issues #540, #566). It says which of the changes the bridge made the game keeps,
so that taking the bridge away can be checked, and from issue #566 removes them (`action=clean`).
It needs no lease: it answers, cleans and writes its events whatever the lease.

**Who can call it: the game's console only.** A line reaches it from whoever can send a line to the
game's console, that is run `ServerConsole` against CentralServer's console port; in the game
master's stacks that is whoever can run a command in the game's container (the service does it with
`docker exec`). No player and no in-game command reaches the console. The verb answers only when
the outermost Java frame is the engine's console entry (`script.script_entry.runConsoleHandler`)
and no class an eval compiled (`script.gm.eval.*`) is on the stack; otherwise every action, the
read included, is refused with `ERROR <id> handback: only the game's console calls it (not an eval,
not another script)`. A player's clean, `gmHandbackClean` and `gmHandbackStep` do nothing with an
eval's class on the stack, and turning handback mode on or off is private to `gm.gm_bridge`.
**Eval is not an isolation boundary**: an eval runs in the game server's Java VM and can reach what
that can (system properties, any class, a delayed message to any object). These checks keep the
plain ways shut, and the service refuses an eval whose code names handback in any way; whoever may
run an eval (`[GameServer] gmBridgeEval=true`) is trusted like an operator.

```text
game <pid> runScript gm.gm_bridge handback id=<id>[&action=read]
  OK <id> motd=<0|1> mode=<0|1> scene=<planet>
game <pid> runScript gm.gm_bridge handback id=<id>&action=clean
  OK <id> mode=1 lease=0 queued=<n> scene=<planet>
game <pid> runScript gm.gm_bridge handback id=<id>&action=resume
  OK <id> mode=0 scene=<planet>
game any runScript gm.gm_bridge handback id=<id>&player=<name>[&action=read][&from=<n>]
  result detail: handback <Name>: scripts=<script+…|none> objvars=<invulnerable|none> items=<oid>(scripts=<…> objvars=<…>),…|none from=<n> looked=<n> more=<0|1>
game any runScript gm.gm_bridge handback id=<id>&player=<name>&action=clean
  result detail (once, when the clean ends): handback <Name> cleaned: items=<n> looked=<n> checked=<n> kept=<invulnerable|none> left=none|<oid>(scripts=<…> objvars=<…>),…[ (+<n> more)] observer=<detached|stays>
                                         or: handback <Name> stopped: <why>
                                         or: handback <Name> failed: <why>
```

**What it reads.**

- Without `player` (`action=read`, or no `action`): whether the Tatooine planet object carries the
  login message (`galaxyMessage`, [`motd`](#motd-the-login-message)), and whether the game server
  the line reached is in handback mode (below). The game's own `/setLoginMessage` sets the same
  objvar, so `motd=1` may not be the bridge's; `motd action=clear` clears it. Refused with
  `ERROR <id> this game server has no tatooine planet object`.
- With `player`, on the player's game server: the bridge's scripts on the character (those of the
  bridge's own list: `gm.gm_bridge_player`, `gm.gm_chronicle`, `gm.gm_prop`, `gm.gm_actor`,
  `gm.gm_world`, `gm.gm_lease`, `gm.gm_news`; the character always has `gm.gm_bridge_player` while
  the bridge is installed), the objvar `invulnerable` (`act action=invulnerable`; the game's own GM
  command sets the same), and every object of the inventory and the datapad, looked into to the
  bottom, that carries one of those scripts or an objvar root `gm_chronicle`, `gm_prop`,
  `gm_world`, `gm_world_keeper`, `gm_actor`, `gm_lease` or `gm_payout`: a Chronicle holocron with
  its watcher, for one, active, completed or returned.
- **In pages**, so the answer is never cut: the objects are taken in one order, the inventory's
  then the datapad's, and `from` (a whole number, default 0; otherwise refused with `from: a whole
  number`) is the first one looked at. One call looks at no more than 1000 objects and lists no
  more than 2,000 characters of `items`; an object whose entry would not fit is left for the next
  page. The answer always ends `from=<from> looked=<n> more=<0|1>`: `looked` is how many objects
  this page looked at, and `more=1` means there are more, from `from` plus `looked`. Each page is
  read as the inventory is at its call. A read changes nothing.
- Refused: `action: read, clean or resume` (no player), `action: read or clean (resume has no
  player)` (with a player), `from: not with action=clean (a clean starts at the first object and
  keeps its own place)`.

**The clean job.** Every clean of one character, whoever asked for it, is a **clean job** on the
character: `action=clean` with a player (`how=request`), handback mode's job for each character of
a game server (`how=planet`), and the job a login or an arrival queues on a game server in handback
mode (`how=login`). The caller cannot page it: a job always starts at the first object and keeps its
place itself, on the game server, in script variables of the character (memory only:
`gm_handback.job`, `gm_handback.todo`, `gm_handback.items`, and `gm_handback.ended`, the last few
jobs that answered). It is a chain of messages to the character itself, each **at least a second**
after the last (a delayed message, never a zero-delay one, which the game would run inside the
sender), so no step runs inside the call or the handler that started it.

1. **Clean.** It walks the inventory and the datapad **one container's listing at a time**: the
   containers still to list and the listing in hand are kept between steps, and a container found
   inside is listed in a later step, so the whole tree is never listed at once. From each object
   that carries something of the bridge's it detaches the bridge's scripts and removes the
   bridge's objvar roots; the holocron, the item, stays the game's. After the last object it cleans
   the character itself: its scripts of the bridge other than the observer, its objvar roots of the
   bridge, and its script variables of the bridge (the interests `gm_interest.*`, a Chronicle draft
   `gm_chronicle.*`, a survey's type, the NewsNet stamps heard).
2. **Read again.** It walks again from the top, fresh, and reads every object and the character
   once more, so an object that moved, or came into the inventory, while the job ran is seen. It
   changes nothing in this pass.
3. **Only when that read finds nothing** it detaches the observer `gm.gm_bridge_player`, checks
   that the game says it went, and only then answers `ok: true` and `observer=detached`. When the
   read finds something, the answer is `ok: false`, `left=` names each object still carrying
   something (at most 2,000 characters, the rest counted as `(+<n> more)`), and `observer=stays`:
   the caller cleans again. When the game refuses the detach, the answer is `ok: false` with
   `left=none observer=stays`.

**The work is bounded on each game server**, whatever the number of jobs:

- a step spends at most **50 units**, a unit being one object looked at or one container listed;
- all the clean jobs of one game server process together spend at most **400 units a second** (a
  property of its Java VM, `gm.bridge.handback.rate`); a step that finds the second's budget spent
  does nothing and looks again a second later, so a running job costs at most one message a second;
- handback mode starts at most **10 characters' jobs a second**, the first a second after the call.

A character of 1,000 objects (two walks, about 2,000 units) so takes at least 40 seconds alone and
at most five seconds of its game server's budget; 500 such characters on one game server take about
40 minutes together.

`items` is how many objects the clean took something from, `looked` how many it looked at in the
first walk, `checked` how many the second walk read. The objvar `invulnerable` is **kept** and named
in `kept=`, since the game's own GM command sets it too: `act action=vulnerable` removes it, before
the clean.

**Every job ends in exactly one answer** (a request's `result`, or a `handback` event for the jobs of
handback mode), and the answer is one of three:

| Answer | When |
|---|---|
| `handback <Name> cleaned: …` | The job ran to its end (`ok` as above) |
| `handback <Name> stopped: <why>` (`ok: false`) | `a newer clean of this character took over; the newer one answers`; `moved to another game server` (the character's authority moved to another game server process: each job carries the token of the process it began on, `gm.bridge.process`); `handback mode was resumed on this game server, after <n> objects cleaned; the observer stays`; `a newer handback clean of this game server began, after <n> objects cleaned; the observer stays`; `the player is no longer connected and in the world here, after <n> objects cleaned; the observer stays`; `the player logged out; the observer stays, and a login on a game server in handback mode cleans them`. A job of handback mode that ends before it began says so: `moved to another game server before the clean began; the observer stays`, `the player logged out before the clean began; …`, `a newer handback clean of this game server began before the clean began; …` |
| `handback <Name> failed: <why>, after <n> objects cleaned; the observer stays` (`ok: false`) | A step's error, caught (and logged by the game server): the observer stays, so the next login on a game server in handback mode cleans the character |

**A character who moves** to another game server process while a job runs is answered by the source
(`stopped: moved to another game server`), and cleaned by the destination when that process is in
handback mode: the game runs `OnLogin` at every scene's ready, a login or an arrival, and there the
destination queues its own `how=login` job.

**Windows and a clean (bridge 10, `askEnds=1`).** While a clean of the character runs, `ask` and
`narrate how=timer` open nothing and fail with `a handback clean of this character is running; no
window opens until it ends`; `ask action=close` still works while the clean runs. The clean closes the character's
windows (the `ask` windows and the countdown bar) in its first phase and once more right before it
detaches the observer; a page it still cannot close then fails the clean with `handback <Name>
failed: a window could not be closed (page=<ids>), after <n> objects cleaned; the observer stays`.
Those closes write no `answer`. The service answers the refusal with one sentence (`no window was
opened: a handback clean of <Name> is running in the game, and no window opens until it ends (its
handback event)`), and at the character's `handback` event that ends `cleaned` ends every window it had
open for them, as [windows and what closes them](#windows-and-what-closes-them-bridge-10) says. A clean that
ends `stopped` (it may not have begun) or `failed` (the observer stays, and a window may still be up) ends
none: those windows stay open, an answer still counts, and their time or lease ends them with a close the
observer answers.

After a clean **the character has no observer** until its next login, when the game's
`base_player.OnLogin` attaches `gm.gm_bridge_player` again (outside handback mode it then stays).
Until then a player verb sent for that character, `handback` and `ask action=close` among them,
writes no result: the clean's own second read stands in for a later one, and the service sends no
close for the windows the clean closed. **Nor is a `logout` event written**: the bridge writes no
`logout` after a clean, so nothing should wait for one (a client's logout script times out). The
game's own record of that logout is its `CustomerService` log channel (the `Logout:` line written
by `ServerObject::handleDisconnect`, where that channel is kept:
[the note](../knowledge/the-game-keeps-no-customer-service-log.md)). **Detaching `gm.gm_chronicle`** from a holocron
whose perform task is open leaves that task to the game's own handlers, which never complete it:
`chronicle action=abandon` or the task's end comes first.

**`action=clean` without a player** is for taking the bridge out. It is sent to each game server
(each pid of `game enumerate`), and reaches **only the game server the line was sent to**:

- It turns **handback mode** on there, with a new id (`<request id>.<millis>`, a property of that
  game server's Java VM, `gm.bridge.handback`, in memory only, like the lease; no other game server
  sees it, and a restart of that game server ends it).
- It **ends the lease there**, exactly as `lease action=off` does: what the bridge placed removes
  itself within 30 seconds and no observer writes an event; while the mode is on a `renew` is
  refused ([`lease`](#lease-the-services-lease-on-a-game-server-bridge-10)).
- It queues one job for each character that game server is authoritative for (the players of its
  world, each one connected, in the world and authoritative there; a character whose own game
  server is another is left to that game server's clean), ten a second, and answers at once with
  `mode=1 lease=0 queued=<n> scene=<planet>`, `queued` being how many jobs it queued. **Each queued
  job ends in exactly one `handback` event** with `how=planet` and this call's `id`, so the caller
  counts the events against `queued`.
- While the mode is on, **each character who logs in or arrives on that game server is cleaned the
  same way**: the login queues a job a second later, as a message to the character, so it runs once
  the login and the observer's attachment (`base_player.OnLogin`) have finished, never inside
  `OnAttach` or `OnLogin`; no `login` event is written then. Its event has `how=login` and the id
  of the call that set the mode.
- `action=resume` turns the mode off (`mode=0 scene=<planet>`), **and only that**: it takes no lease
  and attaches nothing again. The jobs still queued or running end `stopped: handback mode was
  resumed …`. The observer comes back at each character's next login, and the lease when the
  service renews it.

```json
{"ts":"…","type":"handback","id":"<id of the clean that set the mode>","player":"<Name>","oid":"<oid>","how":"planet|login","ok":true,"detail":"handback <Name> cleaned: items=… looked=… checked=… kept=… left=none observer=detached"}
```

`ok` is the answer's `ok`. **A character who never logs in** on a game server in handback mode while
the scripts are installed is not cleaned: `gm.gm_bridge_player` stays in its saved script list
(`OBJECTS.SCRIPT_LIST`) and the objects of its inventory keep what they carry. Either it logs in
once before the scripts are taken out, or the game's database is reset; what the game does at a
login with a saved script whose class is gone is not verified. *Unverified*: that the world's list
of players (`getAllPlayers`) holds the characters inside buildings too; one it misses is cleaned at
its next login while the mode is on.

**What it does not list**, and where it is kept instead:

| Change | Kept by the game | How it is given back |
|---|---|---|
| What `world`, `lair`, `scene`, `prop` and `spawn` placed, and their map places | No (not saved) | By itself: [the lease](#lease-the-services-lease-on-a-game-server-bridge-10) |
| The news edition | No | By itself, at its `ttl` |
| The weather | No; a restart clears it | `weather set` back to `was` |
| War score (`world gcw`) | Yes, on the Tatooine planet object | The game keeps the points. A counter-grant is a new change |
| A waypoint of `waypoint add` | Yes, with the character; it carries nothing of the bridge's, so `clean` cannot tell it from the player's | `waypoint remove` with the ids `add` answered, from the service's journal |
| Grants (the objects of a loot roll among them), skills, experience, badges, collections, faction, quests (a perform task's `what` among them) | Yes: they are the game's own and carry no mark | The service's journal of what it granted |

### The off contract (bridge 10)

1. `lease action=off` on every game server: from that moment no player is observed, and within 30
   seconds nothing the bridge placed stands. Or the service stops and the lease runs out by
   itself: the same, from the end of the `ttl` the service last sent (up to 15 minutes with the
   service's rhythm). The exceptions are those of [the bound](#lease-the-services-lease-on-a-game-server-bridge-10).
2. The news edition ends at its `ttl`. At an explicit off the service gives back what the lease
   does not take: each weather it set is set back to the `was` the game answered (one whose `was`
   it does not know is left, and said), and the login message it set is cleared (`motd action=clear`).
   The answer and Setup show what it gave back. These two can be set again when switched on.
   War points remain in the game's score on off, lease expiry or service stop. The engine can add
   points and has no undo for them.
3. For each character the service touched: `act action=vulnerable`, `chronicle action=abandon` for
   an open chronicle, `waypoint action=remove` from its journal. Then `handback action=clean`
   without a player on every game server (each pid of `game enumerate`), which ends the lease there
   too: each cleans the characters it is authoritative for, ten a second, each job ending in exactly
   one `handback` event, and every character who logs in or arrives there while the mode is on is
   cleaned after its login. `handback` with no player shows the login message and the mode.
4. Then the bridge can be taken out of the game ([bridge/README.md](../../bridge/README.md#take-it-out)).

### What the service promises (bridge 10)

The game's side is above. The service built for bridge 10 (`drivers/swg-source`) keeps these:

- **Bridge 10 only.** On a game whose `hello` says an older bridge, every send but `hello`,
  `ping` and `whois` is refused before it goes out, with one sentence: `this service speaks GM
  bridge 10; the game runs bridge <n>: install the bridge release gm-bridge-10, compile, and
  restart the game. Nothing was sent`. `hello`, `status`, `--bridge-check` and the pages still say
  what the game runs.
- **Off is a latch, set before any other shutdown work.** Once it is set no renewal starts. The
  `off` to each process is sent after that process's renewal in flight has ended, inside one
  deadline; a renewal that answers after the latch is followed at once by an `off` to its process,
  so no renewal answer leaves a process leased after an off. One renewal is in flight on a process at
  a time, whoever asks for it. When `game enumerate` does not answer within 2 seconds, or fails, the `off` goes to the
  processes last known, and the answer says so. The answer names apart the processes that confirmed
  `lease=0`, those that refused and those that did not answer.
- **Fail closed.** When the switch cannot be read from the store, the service treats the game
  master as off: it renews nothing, and says so in its log and on the overview.
- **Any "not leased" answer renews at once.** Any reply or result that carries the game's words
  `the bridge is not leased on this game server (lease action=renew first)`, of any verb, marks the
  lease lost on the process that said it and renews it at once, without waiting for the next round:
  one recovery at a time for each process, not again within 15 seconds, unless the process's last
  answer was `lease=1`. For a player verb, whose process the result does not name, every process not
  confirmed leased since that refusal is asked `lease action=get`, and one that answers `lease=0` is
  renewed; another refusal's recovery is never reused. Only the exact refusals above, of `world
  place` and `lair place` (the reply), `scene`, `prop` and `spawn` (the result) and `interest add`
  (the result), are sent once more after it; a second refusal is said plainly. Any other refusal is
  said as the game wrote it.
- **The lease shown is the game's last answer.** `status`, the pages and the overview say what each
  process last answered (`lease=`, `left=`) and how long ago, never a time left counted down on the
  service's clock: a lease ended from outside shows in the game's next answer.
- **A read-back uses `world action=read`.** After a world object is placed, the service reads it
  back on its planet's process with `read` (three ids a call), and says where it stands, how far
  from the point it was sent, and a tag or a lease stamp that is not the one it gave. An answer of
  another `scene=`, of other ids than those sent (one missing, one more, one twice), or an entry
  `here=1` without every field above, establishes nothing ("not established"), never a default.
- **An interest event counts only for the registration the game confirmed.** Each `add` carries a
  new revision at the end of `run`. The service keeps the add it sent apart from the one the game's
  result confirmed, and moves a story only on an event whose player, `key`, `run` (with that
  revision), `kind` and subject are the confirmed one's. It consumes the registration only after
  that check; any other event (from before a re-login, of a wrong kind or subject, of an unknown
  key) is dropped and logged. Adds for one player go one at a time. An add with no confirmed result
  is tried again when a process holds the lease again and by the clock; at a story's close every key
  that may be live (confirmed or in flight) is cleared.
- **What a notice reveals.** A story's log says only the fact its step waits for. A story with a
  notice step is read in a player's turn by its own player only, and one started on a named player
  from outside a turn waits for a person.
- **A `held` scene event is shown, never acted on.** It is display-only: it moves no story and
  starts no turn.
- **An effect touches everyone.** `effect` is classed as a change for every player who sees it,
  at a player as at a place, in every turn.
- **`handback` without a player reads each game server by process ID.** The answer reports the
  mode and login-message read from each process and names any process that could not be read. If
  enumeration fails, the service says so and tries the processes last known to the lease.
- **`handback` says "nothing is left" only for a whole read** (`from=0`, `more=0`); a page says
  what it read, and that the rest is not read. After a clean that detached the observer, a read of
  that character is answered from the clean's own result until the character's next login, since
  the character has no observer to answer it.
- **A clean is the operator's.** The agents' `handback` tool only reads, and an `eval` whose code
  names handback in any way (`handback`, `gmHandbackClean`, a `gm_handback.*` variable, the
  properties `gm.bridge.handback` and `gm.bridge.process`), in code, a string or a comment, is
  refused in every mode. This is no isolation boundary (an eval runs Java in the game server); it
  keeps the plain ways shut, as the game's own console check does. A clean of a character, handback
  mode (`action=clean` without a player, sent to each game server that holds a planet) and
  `action=resume` are sent only from the web application's Setup page, where the bridge's other
  operator acts are, with the web application's actions turned on. A clean's result is waited for
  once (at least a minute); a lost result is never sent again by time: the operator reads, then
  cleans again. After a mode change the service reads `hello` again, so the overview shows the mode
  the game answered.
- **Handback mode is the game master switched off first.** Before any game server is put in
  handback mode the service does what the Setup page's switch does: the latch, the setting, `lease
  action=off` to every game server, and the weather and login message it set given back. War points stay in the game's score.
  It never sends a `renew` to a game server it knows is in handback mode (one whose `clean` answered
  `mode=1`, or that refused a renewal with the handback refusal); the Setup page shows each such
  game server as in handback mode with no lease. `resume` only ends the mode: nothing is leased or
  attached again by it. Observers come back at each character's next login, and the lease when a
  person switches the game master on.
- **Each handback mode is accounted for.** For each game server the service keeps what its `clean`
  queued and counts the `handback` events of that call's `id` with `how=planet` as the intake reads
  them (never an HTTP request waiting): cleaned, not clean, stopped, failed, and logins or arrivals
  cleaned since. After two minutes and five seconds for each character it queued, what has not ended
  is named as unaccounted for (the game does not say whose: the operator reads each character
  online). The Setup page and `handback` without a player show it. In memory: a restart of the
  service forgets it.
- **What a placed creature pays is held like a gift.** `loot` and `xp` are read once, before the
  ruleset, the approvals or the tool see them: trimmed and lower-cased, and refused in the
  bridge's words when they are neither value, so ` STOCK ` is `stock` everywhere. `loot=stock` is a
  gift: refused where the ruleset gives only what was earned (Official), and while the ruleset
  holds caps it **waits for a person for every role**, the developer's and QA's policy `none`
  included, since what the game adds at a death has no bound. While caps are held a `spawn` or
  `scene` also counts each creature's experience at the bound of the game's table (`stat_balance`,
  the higher of the creature's and the player's level, the server's experience rate) and its stock
  loot at the table's top (3 items, 160,000 credits) against the budgets. The experience bound is
  recorded for the creatures the game says it placed (`x<placed> of <asked>`), and what the
  result's `stock=` says was attached is recorded as given. A spawn's `radius` is at most 100 m, the
  game's own range.
- **World changes with stock loot obey the ruleset in force, every time.** A `world kind=npc` or
  `lair` with `loot=stock` is refused under a ruleset that refuses the gift, and otherwise waits for
  a person while caps are held (its creatures come back after every kill); the person is kept with
  the change. An arc whose world change has `loot=stock` is refused, naming each such row, when it
  is approved on the web, put on the roadmap or started under a ruleset that refuses the gift. The
  schedule clock applies the same refusal before it starts the arc or posts its news: the arc stays
  on the roadmap, and its status says why. And
  at **every placement and put-back** the rule is asked again under the ruleset in force then: a
  change it now refuses is **not placed** (its state `failed` with the reason, and on an arc's log
  `NOT placed: …`), as a template that now carries scripts of its own is not placed; while caps are
  held, a change by hand is placed only if a person stood behind it when it was made.
- **The NewsNet edition is sent again when its `stamp` changes**, even with the same words.

### `eval`

Runs `public static String run(obj_id self, dictionary args)` of a freshly compiled class
`script.gm.eval.<class>`. Refused unless the server sets `[GameServer] gmBridgeEval=true`. It can
stop a game server: see the rules below, which exist so that it is not needed. **It is not an
isolation boundary**: the code runs in the game server's Java VM and can reach what that can. The
game keeps `handback` out of its plain reach ([who may call it](#handback-what-outlives-the-bridge-bridge-10)),
and the service refuses code that names handback; whoever may run an eval is trusted like an
operator.

## 4. Tells to the bridge

The chat server, when `[ChatServer] agentChatName` is set, appends a tell addressed to that name to
`logs/agent-inbox.jsonl` (`{"ts","type":"tell","from","to","text"}`) and reports it delivered. It takes a
comma-separated list of names, and `to` is the name that matched, as configured
([swgsource-src](https://github.com/magaoidh-swg/swgsource-src) pull request 3). The service routes by `to`,
and its setting `chatNames` says which names the game writes for.

The file is only appended to. Its reader, the game master service, follows it by byte offset and
keeps its place ([a tell's way in](game-master.md#a-tells-way-in)). A reader takes a line that also says where the sender stood
(`planet`, with `x` and `z`); the chat server writes no such fields today.

## 5. Rules for adding a verb

1. Reuse the library call the game's own GM command or QA tool makes. No new game logic here.
2. Validate every argument with a lookup that is safe on bad input **before** the first native
   call. Many native functions stop the process on bad input; a Java `try` does not help.
3. Never pass a caller-supplied path to a loader (`dataTableOpen`, an unchecked object template).
4. A player verb runs on the player's authoritative server and ends in exactly one `result` event.
5. Add a read alongside every change, so a caller can check state without `eval`.
6. Keep the diff small: these scripts live in a fork of an upstream project.
7. Raise the bridge's `VERSION` with the change, and give the verb its row in section 6.

## 6. Versions

Two numbers, both in `script/gm/gm_bridge.java`, and both in the `hello` reply.

- **Protocol** (`PROTOCOL`, 2): how a request and a reply are written (sections 1 and 2). It
  changes only when a caller built for the old one could no longer talk to the game at all.
- **Bridge** (`VERSION`): the version of the scripts. It is raised by one with every change to
  the bridge, in the same commit, and a new verb says here which version brings it.

| Bridge | What it adds | In the game's scripts since |
|---|---|---|
| 0 | Everything before the scripts carried a version: `ping` to `wake` in the table of section 3. It does not answer `hello` | |
| 1 | `hello`, `ask`, `map`, `waypoint`, `motd`, `resource`; `news` is known to be there (it came just before the version did) | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 19 |
| 2 | No new verb. `inspect` adds `adminLevel=` (issue #200); the `survey` event (issue #173); the names `support`, `writer` and `gm` are reserved, so no player can take one | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 20 |
| 3 | `place` (issue #138) and `weather`; a `report` event | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 21 |
| 4 | `holiday` (issue #154) | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 22 |
| 5 | `lair` (issue #226) | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 23 |
| 6 | No new verb. `place` answers `v=@` and `v=~` (issue #238): the service reads them from this bridge on (`BRIDGE_ANSWERS_SINCE`) | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 24 |
| 7 | No new verb. What `world` (`kind=object`) and `prop` place loses its template's scripts unless the call says `scripts=keep`; `hello` answers `detached=1` (issue #267; `BRIDGE_ANSWERS_SINCE`) | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 25 |
| 8 | No new verb. `ask` takes `kind=ok`, a message with an OK button only (issue #313); `hello` answers `builder=` and `builderCredits=` (issue #267); a line of the game's own message window (`ChroniclesMessageBoxCompleted`) in the game server's log, channel `gm_bridge` (`BRIDGE_ANSWERS_SINCE`: `askOk`, `builder`) | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 26 |
| 9 | `timer_close` (issue #396). Answers of existing verbs: `quest action=signal` and the waiting steps in `quest action=status` (issue #391); `narrate how=timer` (issue #396); `world action=gcw_status` (issue #499); `news set` takes `ttl` and `stamp`, the edition ends by itself, and `news action=get` (issues #394, #407, #395). Not in a game yet | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull request 27 |
| 10 | `lease` (issues #539, #540), `interest` (issues #556, #558), `effect` (issue #542), `handback` (issue #540). Answers of existing verbs: without the lease no player observation is written and `world place`, `lair place`, `scene`, `prop` and `spawn` refuse, and what they placed removes itself; `actor do=react` takes `only`, `then=attack` needs it, and an actor writes `held` (issue #549); the NewsNet call-out (issue #395); `hello` answers `lease= leaseLeft= interestCap= reserved=` (issue #538). The game reserves the names `gm` and `support` only. Also: the request id and the query's length are enforced, a player name with a space is refused, a player verb checks the player again as it runs, the actor takes only the fields of its action, placements refuse what the game saves and numbers that are not whole, and `handback` pages (`from=`, `more=`). Then: `chronicle` takes perform relics and `gm.gm_chronicle` completes them (issue #393), `grant kind=loot` (issue #392), `world action=read` (issue #557), and `hello` answers `chroniclePerform=1 lootGrant=1`. Then (issue #566): what `spawn`, `scene`, `world kind=npc` and `lair` place gives no loot unless `loot=stock` and the game's own experience unless `xp=none`, and `loot=stock` answers what the game will give; a lair's creatures are marked as they are made by `gm.gm_lair`, the stock lair script the lair's `poi.script` names; `world kind=object` and `prop` refuse a template with scripts of its own unless `scripts=keep`, saying that its scripts ran; `handback action=clean` with a player is one job that keeps its own place, reads everything again and only then detaches the observer, and without a player turns handback mode on for the game server that received it alone, queuing its characters ten a second, its jobs stamped with the mode's id, with a `handback` event for each, and `action=resume` ends it; the observers do no work without the lease; the NewsNet call-out remembers the last eight distinct stamps; `hello` answers `scripted=refuse` in place of `detached=1`, and `payout=loot:none,xp:stock handbackClean=1 handbackMode=`. Then (issue #566): every `ask` window has a time of its own (`seconds`, 1 to 3600, default 3600) and is closed at it, at the end of the lease it was opened under and at a handback clean, and answers only before its end under its live lease; `ask action=close`; while a handback clean runs `ask` and `narrate how=timer` open nothing, and the countdown bar closes at its lease's end and at a clean; `gcw_status` names the points granted and not yet counted (` pending=`); `hello` answers `askEnds=1 gcwPending=1`. Then: `ask` and `narrate how=timer` open nothing on a game server process that holds no live lease, and say so in a failed result (`ask: this game server holds no live lease; no window opens`, `narrate: …`); `hello` answers `leaseOpens=1`. Not in a game yet | [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) pull requests 31, 32, 33, 34 and 35 |

**Bridge 10 needs a service that speaks it: deploy the service and the game image together, in one
pass, with nobody online.** A game running bridge 10 beside a service that does not hold the lease
writes no player observation at all (no `login`, `logout`, `survey`, `report`, `chronicle`, `prop`,
`scene` or `interest` event) and refuses every placement (`world place`, `lair place`, `scene`,
`prop`, `spawn`: not leased). An older service does not know a newer bridge. Since service 0.59.0
the service refuses most bridge calls when the game's `hello` lacks a mark it requires
(`askEnds`, `gcwPending`, `leaseOpens`). When the bridge changed, neither side goes out alone.

**The final marks of bridge 10 (`askEnds=1 gcwPending=1 leaseOpens=1`, issue #566): the service and the game
image are deployed together, in one pass, with nobody online.** The service requires all three. While the game's
bridge lacks one, it refuses every bridge send other than `hello`, `ping`, `whois`, status and the lease's
renewal, in one sentence that names what is missing (`finalTenLacks`, `drivers/swg-source/hello.ts`), and its
pages, `status` and `--bridge-check` say so. So the release of a service that needs a mark and the game image
that has it go out in the same pass.

**What a caller does with it.** The service asks `hello` once for each start of the game, and
again when the game has restarted (a new image can bring new scripts). It keeps the table above
in code (`BRIDGE_SINCE` in `drivers/swg-source/hello.ts`): the version that first had each verb.
On a game older than bridge 10 it refuses every call but `hello`, `ping` and `whois` with one
sentence and sends nothing:

```text
this service speaks GM bridge 10; the game runs bridge 1: install the bridge release gm-bridge-10, compile, and restart the game
```

On bridge 10, a call that needs a verb the game's own list lacks (scripts changed by hand) is
refused before it is sent, naming the verb and the bridge that has it.

`status` and the Now page of the web application show the bridge and what the game lacks. A game
that is not up is not judged: the call says that the game is stopped.

**Adding a verb** therefore touches three places besides the scripts: `VERSION`, this table, and
`BRIDGE_SINCE`. A new file of the bridge, or a new edit to one of the game's files, also goes into
[bridge/manifest.json](../../bridge/manifest.json): the release is cut from it ([bridge/README.md](../../bridge/README.md)).

**Releases.** Each version is released as `gm-bridge-<version>`: the scripts, the edits as patches,
an install step and checksums, cut from tagged commits of the forks by `scripts/bridge-release.mjs`.
`--bridge-check` of the service asks a running game `hello` and says whether its bridge is all the
service uses. **A new answer of an existing verb** that an older caller would misread goes in
`BRIDGE_ANSWERS_SINCE` instead, and the service reads it only from that bridge on.
