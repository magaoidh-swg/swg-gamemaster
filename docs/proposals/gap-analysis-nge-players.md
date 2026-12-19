# Gap analysis: the player and social systems of SWG Source (NGE)

**Status: a proposal, for the owner to choose from.** Nothing here is built and no issue is filed.
It deepens and corrects [game-systems.md](game-systems.md) for one half of the game: the systems
that belong to a **player and their character**, and to players together. The other half (objects,
planets, travel, cities, structures, resources, crafting, spawning, dungeons, space, weather) is
covered by its sibling document, [gap-analysis-nge-world.md](gap-analysis-nge-world.md); this one names those systems only
where a character touches them.

It asks one question of every system: **how finely can a person who writes the canon, an arc, a
phase, a story or a cast entry aim at, read, count and reward what a character does in it, with
the service (not a prompt) holding the line?** That fineness is what this document calls the
*resolution* of the canon.

## Contents

- [How to read it](#how-to-read-it)
- [The short version](#the-short-version)
- [What is decided already, and not reported as a gap](#what-is-decided-already-and-not-reported-as-a-gap)
- [Three missing layers, across every system](#three-missing-layers-across-every-system)
- Each system: [characters and accounts](#1-characters-and-accounts) ·
  [professions, levels, expertise, skills](#2-professions-levels-expertise-skills-and-commands) ·
  [combat, buffs, death](#3-combat-states-buffs-death-and-cloning) ·
  [factions and the war](#4-factions-and-the-galactic-civil-war) · [guilds](#5-guilds) ·
  [groups](#6-groups) · [quests](#7-quests-of-every-kind) · [missions](#8-missions-and-mission-terminals) ·
  [entertainers](#9-entertainers-and-inspiration) · [pets, mounts, vehicles](#10-pets-mounts-vehicles-and-droids) ·
  [chat, mail, report](#11-chat-tells-mail-rooms-report-and-customer-service) ·
  [badges, titles, achievements](#12-badges-titles-and-achievements) ·
  [loot, rewards, credits](#13-loot-rewards-and-the-economy-at-a-character) ·
  [the Storyteller system](#14-the-storyteller-system) · [friends and looking for group](#15-friends-matchmaking-and-looking-for-group) ·
  [login messages and broadcasts](#16-login-messages-and-system-broadcasts) · [holidays](#17-holidays-as-they-touch-a-character)
- [All systems, rated](#all-systems-rated)
- [The ten changes that raise the resolution most](#the-ten-changes-that-raise-the-resolution-most)
- [Questions that are the owner's](#questions-that-are-the-owners)
- [What existing documents state that is wrong](#what-existing-documents-state-that-is-wrong)

## How to read it

File references use the abbreviations of [game-systems.md](game-systems.md#how-to-read-the-file-references)
(`script/…`, `datatables/…`, `shared/…`, `base_class:N`), plus:

| Written as | Is |
|---|---|
| `src:serverGame/…` | `engine/server/library/serverGame/src/shared/…` in the game's C++ `src` repository |
| `src:serverScript/…` | `engine/server/library/serverScript/src/shared/…` (the natives a script calls, and `ScriptFunctionTable.cpp`, the list of every trigger) |
| `db:…` | `game/server/database/schema/…` in the `src` repository: the tables the game saves |
| `gm.ts:N`, `arc.ts:N`, … | This repository: `drivers/swg-source/gm.ts`, `packages/core/arc.ts`, and so on |

Line numbers are those of the checkouts read on 2026-12-17 (the game's `dsrc` at bridge `VERSION = 6`,
`script/gm/gm_bridge.java:62`). A native was read in C++ where this document builds on it; what was
read only as a signature, or read in code and never seen in a running game, is marked *unverified*.

Every system has a section of the same shape: **what the game has**, **what the product does with
it today**, **the gap**, **what it would take**, and **a rating**. A rating has two parts:

| Mapped today | Meaning |
|---|---|
| **unmapped** | No tool, verb, field or check touches it |
| **thin** | A support tool or a line of `situation` reads or sets one part of it; no canon kind, arc or story can name it |
| **adequate** | Read, changed and used by stories where it matters, with gaps that are not the ones that matter most |
| **deep** | Read, changed, counted, rewarded and filtered by the service |

| Value of a deeper mapping | Meaning |
|---|---|
| **high** | Stories, arcs or support would be visibly better on a live server soon after |
| **medium** | Worth it, after the high ones |
| **low** | Nice to have, or the risk outweighs most of the gain |

## The short version

The product reads a character well (`situation full=1` is a rich picture) and changes one well
(typed, journalled, approved tools). What it cannot do is **aim, count or reward through the
game's own player systems**:

1. **Who an arc is for is one free line** (`data.audience`, `arc.ts:242`) that no code reads:
   it is shown to an agent (`gm.ts:807`, `:2207`) and on the pages, and never checked against the
   character, the ledger or a payout. Faction, level band, profession, war rank and "has finished
   that quest" are all facts the game can tell the service.
2. **A phase can only count what an agent says it saw** (`arc count`, with proof from a scene, a
   chronicle task or a prop: `gm.ts:1076`). The game raises a trigger when a character gains a
   level, completes a shipped quest, completes a collection slot or badge, changes war rank,
   faction or city, joins a group, is incapacitated or defeats a target
   (`src:serverScript/ScriptFunctionTable.cpp:70`-`:437`). The bridge listens to four of them on a
   player (`OnLogin`, `OnLogout`, `OnSurveyDataReceived`, `OnPlayerReportedChat`:
   `script/gm/gm_bridge_player.java:43`-`:93`). None of the others reaches an arc.
3. **A story or a phase pays in four kinds** (`ARC_REWARD_KINDS`, `PLAN_REWARD_KINDS`: an item,
   credits, experience, a buff). The game pays most of its own quests in things that cost the
   economy little or nothing: a badge (15 shipped quests), faction standing with one of 108
   factions (132 shipped quests: median 50 points), a collection slot, and a **title** that comes
   with 375 rows of the collection table. None of them is a reward kind.
4. **A phase pays every character the same, whatever their level.** A payout is granted with its
   source set (`gm.ts:2398`), and a grant with a source skips the reward table for the
   character's level (`gm.ts:1652`). A level 5 and a level 90 who took part get the same credits.
5. **The game keeps the player's own signals and the product ignores them**: the "role-play",
   "out of character", "looking for group" and "helper" flags a player sets in the client
   (`src:…/sharedGame/…/MatchMakingId.h:22`-`:40`, saved in `db:player_objects.tab`,
   `character_profile_id`). A game master that stages a scene at a player flagged *out of
   character* is doing what the player asked it not to.

The ten changes ranked at the end close these five, in that order of value.

```mermaid
flowchart LR
    subgraph game["The game (SWG Source)"]
        triggers["Player triggers<br/>level, quest done, slot done,<br/>war rank, faction, city, group, down"]
        state["Player state<br/>faction, rank, level, guild, city,<br/>badges, collections, title, flags"]
        bridge["GM bridge<br/>gm_bridge_player"]
    end
    subgraph today["Service today"]
        events["Events: login, logout, survey,<br/>report, chronicle, prop, scene"]
        agent["An agent's arc count or credit<br/>with proof from those events"]
        text["audience: one free line<br/>shown to the model"]
        reward["Rewards: item, credits, xp, buff<br/>the same for every level"]
    end
    triggers -.->|"not listened to"| bridge
    state -->|"situation, inspect: text for a model"| bridge
    bridge --> events
    events --> agent
    agent --> reward
    text -.->|"enforced nowhere"| reward
```

## What is decided already, and not reported as a gap

Read before writing this, so that nothing approved is reported as missing:

| Issue | What it decides | How this document uses it |
|---|---|---|
| #191 (arc scheduling and roadmap) | Conditions on when an arc runs (`packages/core/conditions.ts:54`): dates, players online, follows, during an event, hold, a resource; a **war requirement** is named as *later* (the issue's table of conditions) | Section 4 specifies that war condition, since the war is in this document's scope |
| #197 (where it applies) | A `content.scope` column with `planets`, approved with all eight recommended answers (2026-12-17); **faction and level band deferred** to "its own issue", with "an audience the service enforces". Decision 7 of the issue; the keys "`factions`, `levels`, `cities`" go "in the same object" | Proposal 1 is that issue, specified |
| #144 (autonomy, feedback, lessons) | What each mode may do alone; the held list (a gift above the table, a protected character) | Every proposal below keeps the held list as it is |
| #217 (a player's conversation, notes) | Notes about a player: one line each, at most 20 per character and name; advice, never a right | Proposal 9 puts the game's facts beside them, never into them |
| #211 (events start turns) | The bridge's events start turns of the game master | Proposal 2's new events start turns through the same intake (`drivers/swg-source/wake.ts`) |
| #229 (agents inside) | The runner answers in game | Nothing changes for it |
| #137, #112, #136 (reward table, shipped quests as steps, support fixes) | The reward table is built (`packages/core/budget.ts:94`); shipped quests as story steps and "restore one step" are proposed in game-systems.md | Sections 7 and 13 add only what those leave out |

## Three missing layers, across every system

Most gaps below are one of three, seen through a different system. Naming them once keeps the
sections short.

### Layer A: facts about a character the service can check

`situation` and `inspect` read a lot, as text for a model. The service itself reads only what
`inspect` returns as `key=value` (`level=`, `faction=`, `admin=`: `script/gm/gm_bridge_player.java:523`)
and the level for the reward table (`packages/core/gifts.ts:72`). Everything an audience, a
condition or a filter would need (faction **status**, war rank, profession, species, guild,
citizenship, a completed quest, a badge, a flag the player set) is either in prose or not read.

**What closes it:** the bridge's `inspect` answers more typed keys (no new verb, the same rule:
online characters only), and the service reads four saved columns for offline characters and
flags no script can read (`db:player_objects.tab`: `skill_title`, `character_profile_id`,
`current_gcw_rating`, `skill_template`), with the same read-only database access the resource
report uses.

### Layer B: what the game reports a character did

A trigger is raised on the character's own object and runs in every script attached to it
([a script attached last runs first](../knowledge/script-attached-last-runs-first.md)), so the
bridge's player script can listen without changing any of the game's scripts. The triggers that
matter, each read where the C++ raises it:

| Trigger | Raised in | Carries |
|---|---|---|
| `OnCombatLevelChanged` | `src:serverGame/object/CreatureObject.cpp:2965` | old and new level |
| `OnSkillGranted` | `CreatureObject.cpp:3690` | the skill (a profession box, an expertise box) |
| `OnQuestCompleted` | `src:serverGame/object/PlayerObject.cpp:5625` | the quest's id (its name by `questGetQuestName`, `base_class:23213`) |
| `OnQuestReceivedReward` | `PlayerObject.cpp:5682` | the quest, and the reward chosen |
| `OnCollectionSlotModified` | `PlayerObject.cpp:7573`, `:7618`, `:7686` | book, page, collection, slot, value, max, completed. Not for the 373 slots marked `noScriptNotifyOnModify` in `shared/collection/collection.tab` |
| `OnCollectionServerFirst` | `CreatureObject.cpp:9970` | the first character on the server to complete a collection |
| `OnPvpRankingChanged` | `PlayerObject.cpp:6825`, `:6857` | old and new war rank |
| `OnPvpFactionChanged`, `OnPvpTypeChanged` | `ScriptFunctionTable.cpp:101`-`:102` | faction; covert, declared |
| `OnCityChanged` | `CreatureObject.cpp:8786` | old and new city of citizenship |
| `OnAddedToGroup`, `OnRemovedFromGroup` | `src:serverGame/object/GroupUpdateObserver.cpp:206` | the group |
| `OnIncapacitated` | `CreatureObject.cpp` near `:6295` | who did it |
| `OnIncapacitateTarget` | `CreatureObject.cpp:6307` | the target the character defeated |
| `OnEnterRegion`, `OnExitRegion` | `ScriptFunctionTable.cpp:331`-`:332` | planet and region |
| `OnGcwScoreCategoryPercentileChange` | `ScriptFunctionTable.cpp:437` | a war region's share moved (on which object: *unverified*) |

Two of them fire far too often to forward one by one (every kill, every region crossed). For those
the service tells the bridge **what it is watching** for this character (Proposal 2), and the
bridge writes an event only for that.

### Layer C: rewards and consequences the game already has

A phase and a story pay `static_item`, `credits`, `xp`, `buff` (`arc.ts:53`, `packages/core/plan.ts:35`).
The game's own quests pay these and also a badge (`REWARD_BADGE`), faction standing
(`QUEST_REWARD_FACTION_NAME`, `QUEST_REWARD_FACTION_AMOUNT`), and through collections a title
(`commandFuncSetCurrentSkillTitle`, `src:serverGame/command/CommandCppFuncs.cpp:6526`: a player may
pick the title of any collection slot, collection or page they completed). The tools to give a
badge and a slot exist (`badge`, `collection`); they are support tools, not rewards a story names.

## 1. Characters and accounts

**What the game has.** A character is a creature object and a player object
(`src:serverGame/object/PlayerObject.h`). Species and gender (`getSpecies`, `getGender`,
`base_class:10060`, `:9995`), the NGE attributes health and action with damage and wounds
(`getAttrib` `:7752`, `getAttribWound` `:7827`), level (`getLevel` `:11142`), birth date and time
played (`getPlayerBirthDate` `:11587`, `getPlayerPlayedTime` `:11604`, saved as `born_date`,
`played_time` in `db:player_objects.tab`), the last login (`getPlayerLastLoginTime` `:18205`), a
biography (`db:biographies.tab`, 1,024 characters), and the account (`station_id` on
`db:player_objects.tab`; `getPlayerAccountUsername` `base_class:26895`). Appearance is
customization data changed only by an image designer, player to player.

**The product today.** `inspect` (level, profession template, faction, place, cash, bank, counts;
`gm_bridge_player.java:523`); `situation` CHARACTER (name, profession and level, species and
gender, faction and war rank, Jedi, guild, group, what they are doing, weapon, time played,
age in days, quests and badges counted: `gm_bridge_player.java:1237`-`:1304`); `sql` for an
offline character (developer only). The Characters page shows what the store holds about a
character (stories, calls, events, notes), not what the game holds.

**The gap.**

- **An offline character is unknown to every tool but `sql`.** An arc's payout waits for the
  character to be online (`gm.ts:2377`), and a support ticket for someone who logged off reads
  nothing. The saved columns would answer level, profession template, war rating, title and
  age, read only.
- **The biography is a player's own words about their character**, saved by the game and never
  read. For a storyteller it is the single best line about who someone wants to be. Reading it
  is also a privacy choice (Question 4).
- **Health and action are not read.** A scene that is balanced against a character who is half
  dead, or a ticket "I am stuck incapacitated", cannot see it. `situation` says "down" only.
- **Species is prose.** A canon entry cannot say "for Wookiee characters" and be held to it
  (#197 decided not to propose species: "nothing asked for it"; kept so, see the ratings).

**What it would take.** `inspect` gains typed keys: `species=`, `gender=`, `health=<n>/<max>`,
`action=<n>/<max>`, `born=<days>`, `played=<hours>` (bridge, small, a new game image). The
service gains an offline read of `player_objects` and `biographies` by the character's object id,
behind the same rule as the resource report: read only, never an account name or id shown to an
agent. **Not to build:** anything that changes appearance, species or name (an image designer's
work, and a rename is customer service's, outside a story); any read of how many characters an
account has (it identifies a person, not a character).

**Rating:** adequate for online characters, thin offline. Value: medium for support (offline
tickets), low for stories (except the biography, which is the owner's call).

## 2. Professions, levels, expertise, skills and commands

**What the game has.** Nine professions and their templates (`shared/skill_template/skill_template.tab`:
`smuggler_1a` to `entertainer_2a`, `trader_0a` to `trader_1d`, `force_sensitive_*`, the pilots,
`politician`, `chronicles`), levels 1 to 90 (`shared/player/player_level.tab`), expertise trees
(`shared/expertise/expertise_trees.tab`, `expertise.tab`), skills and the commands each grants
(`getSkillCommandsProvided` `base_class:4424`, `getCommandListingForPlayer` `:4905`), skill mods
(`getSkillStatMod` `:4950`), experience by type (`getExperiencePoints` `:4399`,
`grantExperiencePoints` `:4632`), the profession change and expertise reset (`script/library/respec.java`,
1,119 lines; the veteran reward `script/systems/veteran_reward/character_respec_reset_device.java`).
Triggers: `OnCombatLevelChanged`, `OnSkillGranted`, `OnSkillTemplateChanged`
(`ScriptFunctionTable.cpp:365`). All saved with the character.

**The product today.** `grant kind=skill`, `kind=xp`; `player action=revoke_skills` (prefixes);
`situation` names the profession and level, and with `full=1` the expertise boxes, pilot, beast
master and chronicler (`gm_bridge_player.java:1431`-`:1455`). The reward table is by level
(`budget.ts:98`). A story's hunt and a scene take a level (`plan.ts` `level`, the bridge's 1 to 90).

**The gap.**

- **No canon kind, arc, phase or story can be aimed at a level band or a profession.** A
  `chronicle_template` for level 10 characters is offered to a level 80; a `story_template` about
  a medic's oath is offered to a commando. #197 deferred level band; nothing proposes profession.
- **A phase pays every level the same** (the short version, point 4).
- **A level gained is not an event.** "When you reach 20, a stranger writes to you" is a story
  the game raises a trigger for (`OnCombatLevelChanged`) and the product cannot hear.
- **Support has no read of experience by type** (only `grant kind=xp`), and no answer to "my
  expertise points are wrong" but `eval`.

**What it would take.**

- The scope keys `levels: {min, max}` (whole numbers 1 to 90, `min` ≤ `max`) and
  `professions` (a list of the nine profession names the template prefixes give, checked against
  `skill_template.tab`) on `story_template`, `scene_template`, `chronicle_template`, `arc` and
  `story` (Proposal 1). Form: two number inputs "Levels from … to …" and a set of nine checkboxes
  "Professions", under "Who it is for".
- Phase rewards by level (Proposal 4).
- A `level` player event (Proposal 2): `{"type":"player","kind":"level","player":"kira","from":19,"to":20}`.
- `inspect` gains `xp_<type>=` only on request (`xp=1`), for support (small).

**Not to build:** setting a level (`setLevel`, `base_class:11151`) or granting expertise or a
profession as a reward. Levels are the game's progression, and a story that hands one out changes
every balance the game holds. A respec is customer service's: if wanted, a support plan with
`eval` approved by a person, not a verb.

**Rating:** thin. Value: high for stories (level band is the first filter every template needs).

## 3. Combat, states, buffs, death and cloning

**What the game has.** States and postures (`getState` `base_class:10262`, `getPosture` `:10189`,
`isIncapacitated` `:10306`, `isDead` `:10316`); combat entered and left (`OnEnteredCombat`,
`OnExitedCombat`, `ScriptFunctionTable.cpp:75`-`:76`); buffs (`script/library/buff.java`,
`applyBuff` `:132`, with a duration `:203`, `removeBuff` `:322`; `shared/buff/buff.tab`; the natives
`_getAllBuffs` and `_getBuffTimeRemaining`, `base_class:26132`, `:26137`); incapacitation and
death (`script/library/pclib.java`: `killPlayer` `:562`, `coupDeGrace` `:575`,
`getEffectiveDeathLocation` `:548`); cloning and its costs (`script/library/cloninglib.java`: the
clone location `:86`, the item damage on cloning `damageItemsOnClone` `:629`). Buffs survive a
logout with their time (*unverified* for every buff); a death is not recorded anywhere a script
can read later.

**The product today.** `player` heal, revive, clearbuffs, kill, invulnerable;
`grant kind=buff` (the table's own duration: `gm_bridge_player.java:372` calls
`buff.applyBuff(self, name)`); a buff is a reward kind and counts as 100 credits' worth
(`budget.ts`); `situation` "now: in combat, down, mounted, performing"; a scene's actors report
their own half, low and defeated (`gm_actor.java:97`-`:133`).

**The gap.**

- **The game master cannot hear a player go down.** A scene's actor knows when *it* is
  defeated; nothing says the player was incapacitated by it, or by anything else. A story about
  danger cannot answer "you fell at the well; someone dragged you out" because it never learns.
- **A buff cannot be given for a time.** A "blessing of the phase" lasting the phase, or a
  quest's buff for an hour, uses the table's duration only. `buff.applyBuff(target, name,
  duration)` exists (`buff.java:203`).
- **Active buffs are not read.** "What is on me?" in a ticket, and a scene that should not stack
  a second buff of the same kind, need `_getAllBuffs`.
- **One buff cannot be removed**; only all of them (`clearbuffs`), which also strips what the
  player paid an entertainer for.

**What it would take.** `grant kind=buff` takes `minutes` (1 to 1,440), bridge: `applyBuff(self,
name, minutes * 60)`; `player action=buffs` (read: name and seconds left) and `action=unbuff
name=` (bridge, small, one image). An `down` player event (Proposal 2):
`{"kind":"down","player":"kira","by":"npc","template":"tusken_raider"}`; `by` is `player` with no
name when another player did it. A story's scene gains a reaction `when: player_down` (service:
the scene's cast `react` list, `plan.ts`).

**Not to build:** a harmful buff (a debuff, a disease) as a story's consequence, except as the
attack of an actor in a scene the player walked into: a debuff out of nowhere is a punishment the
player did not choose, and on a PvP server it changes fights. Any record of player kills by name
(a privacy and a harassment risk).

**Rating:** thin. Value: medium (stories: the down event; support: the buff read).

## 4. Factions and the Galactic Civil War

**What the game has.**

- **Faction and status.** Rebel, Imperial, neutral; covert, declared (attackable), on leave
  (`script/library/factions.java`: `getFaction` `:266`, `isDeclared` `:253`, `isCovert` `:261`,
  `setFaction` `:789`, `goOvertWithDelay` `:168`).
- **Standing with 108 factions** (73 of them a player may hold, column `playerAllowed` of
  `datatables/faction/faction.tab`), not only the two of the war: `Hutt`, `jabba`, `corsec`, `nightsister`, `tusken_raider`, the tribes of
  Endor and Dathomir. `getFactionStanding` `:346`, `addFactionStanding` `:615`. 132 shipped quests
  pay standing (counted over `shared/questlist/quest/`: 36 Rebel, 34 Imperial, 21 Jabba, 13
  underworld, 13 Azure Cabal, the rest local; median 50, three in four at 100 or less, the most
  5,000).
- **War rank and rating.** Twelve ranks with their titles (`datatables/gcw/gcw_rank.tab`:
  private to general), computed from war points by a rating that decays
  (`pvpGetCurrentGcwRank` `base_class:20967`, `pvpGetCurrentGcwRating` `:21015`,
  `pvpModifyCurrentGcwPoints` `:20943`); saved (`db:player_objects.tab`: `current_gcw_points`,
  `current_gcw_rating`, `lifetime_gcw_points`, `max_gcw_*_rating`, `lifetime_pvp_kills`); a
  leaderboard (`db:gcw_leaderboard.tab`).
- **PvP regions** of five kinds (`script/library/regions.java:81`-`:86`: normal, truce,
  battlefield PvP and PvE, advanced) and battlefields (`pvpBattlefieldGetFaction`
  `base_class:20832`).
- **The war score by region** (`adjustGcwImperialScore` `:21116`), city invasions
  (`script/library/gcw.java:247`, next invasion `gcwGetNextInvasionTime` `:2915`), defender
  regions held by cities and guilds (`getGcwDefenderRegions` `base_class:21186`), static bases
  (`datatables/gcw/static_base/`).
- Triggers: `OnPvpFactionChanged`, `OnPvpTypeChanged`, `OnPvpRankingChanged`, a region's share
  moving (`OnGcwScoreCategoryPercentileChange`).

**The product today.** `faction` get, set (faction and status), standing **set** (absolute, Rebel
or Imperial only, -5,000 to 5,000); `situation` CHARACTER "faction, war rank", WAR (who holds the
region, planet, galaxy), `full=1` WAR RECORD (rank, rating, lifetime points and kills, highest
rank: `gm_bridge_player.java:1604`); `world kind=gcw` pushes a region's score for a phase and
takes it out; an arc's `audience` may say "Rebel characters", read by nobody.

**The gap.** This is the system where the canon's resolution is lowest relative to what the game
offers.

- **No arc, phase, story or template can be for one side.** "The Rebel cell on Corellia" is
  offered to Imperials, and an Imperial who kills its raiders is counted and paid. The game knows
  the side and the status of every online character.
- **Nothing can be for a war rank.** "Officers of the Empire, captain and above" is a sentence.
- **Standing with the other 106 factions is invisible.** A story for the Hutts cannot pay Jabba
  standing, nor be offered only to those the Hutts already trust, although the game's own quests
  do both. The `faction` tool refuses every faction but two.
- **A phase cannot wait on the war.** "When the Empire holds Dearic's region above 60 %" is the
  war requirement #191 named as later.
- **Standing cannot be added**, only set: a reward of "+50 with the Rebellion" would need a read
  and a set, and a race.

**What it would take.**

- Scope keys (Proposal 1): `factions` (`rebel`, `imperial`, `neutral`), `status` (`covert`,
  `declared`, `onleave`; only with a side), `warRank: {min, max}` (1 to 12), `standing: [{faction,
  min}]` (a faction with `playerAllowed`, `min` -5,000 to 5,000). Form under "Who it is for":
  "Side" as three checkboxes, "Status" as three, "War rank from … to …" as two selects that show
  the rank titles of the side, "Standing" as rows of a faction picker and a number.
- A reward kind `faction` (Proposal 3): `{kind: "faction", name: "jabba", count: 50}`; the
  bridge's `faction` verb gains `action=add` with any `playerAllowed` faction
  (`factions.addFactionStanding`, `factions.java:619`); the service holds it to a table by level
  drawn from the shipped quests' own amounts.
- A condition `war` (start, and a phase's `until`): `{kind: "war", region, side, above | below}`,
  checked against the region's share as `situation` WAR reads it, read by the service on the arc
  clock's minute (service, medium; a bridge read verb `war`, small: `world action=gcw` needs
  points from 1, so it cannot serve as a read).
- Events `faction` and `warrank` (Proposal 2).

**Not to build:** war points or a war rank as a reward (`pvpModifyCurrentGcwPoints`): they decide
who outranks whom in PvP, and a story that grants them is unfair to every player who earned
theirs. Switching an invasion on (a configuration key and a restart: an operator's decision, as
game-systems.md says). Changing a player's side or status as a story's consequence without their
click (`ask` first, and only with the owner's yes: Question 3).

**Rating:** thin. Value: high for stories and arcs.

## 5. Guilds

**What the game has.** Guilds held by the game (`script/library/guild.java`, 2,593 lines;
natives from `base_class:21417`): name and abbreviation, leader, members with name, profession,
level, permissions and title (`guildGetMemberIds` `:21477`, `guildGetMemberTitle` `:21591`,
`guildGetMemberRank` `:21704`), ranks (`guildGetAllRanks` `:21692`), elections
(`guildGetElectionNextEndTime` `:21442`), the guild's own faction (`guildGetCurrentFaction`
`:21452`) and the war region it defends (`guildGetCurrentGcwDefenderRegion` `:21466`), guild wars
and their kill counts (`guildGetEnemies` `:21613`, `guildGetGuildWarKillCount` `:21800`), mail to
every member (`guild.mailToGuild`, `guild.java:1088`). All saved by the game (`db:guild_objects.tab`)
and readable while the member is offline (the guild's object holds the member list).

**The product today.** `situation` CHARACTER "guild: name"; `full=1` BELONGS "guild, abbreviation,
leader, title" (`gm_bridge_player.java:1582`-`:1592`). An arc's audience may say "a guild", read by
nobody. #197 decided no guild scope: "Names players make: no list to check against".

**The gap.**

- **That reason is weaker than it looks.** The game *does* hold the list: every guild's id, name
  and abbreviation is readable, and a name a person types can be checked against it when the
  guild exists. What is true is that guilds come and go, so a guild scope must survive the guild
  disbanding (it then matches nobody, and the page says so).
- **A story for a guild** ("the Sable Hand is hired to escort a convoy") is a natural arc for a
  server of a few active guilds, and the leader is the person to ask (a guild's own consent, as a
  player city's mayor is for a story in their city).
- **A guild's war and its defended region** are stories the game already keeps score of.

**What it would take.** A bridge read `guild` (action `find` by name or abbreviation, `read` by
id: name, abbreviation, member count, leader's first name, faction, defended region, wars), small.
A scope key `guilds` (a list of guild ids, shown by name; checked on save against `guild find`; a
guild that no longer exists matches nobody). A story step `ask` sent to the guild's leader before
an arc aimed at that guild starts (Proposal 8's consent step, with the leader as the one asked).

**Not to build:** mail to a whole guild (`mailToGuild`) from an agent: it is the guild leader's
channel, and an agent that can mail fifty players at once is a spam tool; a narrator writes to
those in the ledger, one by one, as today. Anything that changes a guild's members, ranks,
elections or wars.

**Rating:** thin. Value: medium (high on a small server with a few guilds).

## 6. Groups

**What the game has.** Groups (`script/library/group.java`: `getPCMembersInRange` `:237`,
`systemPayoutToGroup` `:640` which splits credits between members from a named account; natives
`getGroupMemberIds` `base_class:10884`, `getGroupLeaderId` `:10912`, `getGroupSize` `:10922`,
`getGroupLootRule` `:10952`); triggers on forming, joining, leaving, a new leader
(`ScriptFunctionTable.cpp:213`-`:218`); the game's rule that a kill counts for the group that did
most of the damage (game-systems.md, section 6.2). A group is not saved: it ends when its members
log out (*unverified*: the time it waits).

**The product today.** `situation` "group: alone, or the members' names" and NEARBY. A chronicle's
kill counts when the group killed it (the game's rule). A story belongs to one character
(`plan.ts` `for`). The ledger names one character per line.

**The gap.**

- **A story cannot be for a group.** Four friends who want to play a story together get four
  stories, four scenes, four rewards and four model turns.
- **A phase credits one character per call.** Eight players broke the raid; the agent counts
  eight times, and a ninth who was in the group and healed is forgotten.
- **"Looking for group" is a flag the game keeps** (section 15) and the product cannot see, so it
  cannot bring two players who want company into one scene.

**What it would take.** A plan's `for` becomes one character or `group: <a character>`: the
service reads the group's members in range when the story starts, gives each the quest, holds a
scene until all have arrived or a time passes (service, large; the bridge's `situation` already
lists the members). `arc credit` takes `group: true`: every member of the named character's group
within 128 m (the game's own kill rule) goes into the ledger with the same reason (bridge read
`group` with `range`, small; service small). Events `group` (joined, left) for a story that waits
for a group to form (Proposal 2).

**Not to build:** forming or breaking a group for players (`group` commands on their behalf):
whom a player plays with is theirs.

**Rating:** thin. Value: medium.

## 7. Quests of every kind

**What the game has.**

- **Ground quests**: 1,699 tables (`shared/questlist/quest/`), each with level, tier, type,
  prerequisites and exclusions, `ALLOW_REPEATS`, and its rewards: experience, faction, credits,
  loot, an exclusive choice of loot, weapon and armour with stats, a badge (`REWARD_BADGE`);
  `script/library/groundquests.java` (`grantQuest` `:402`, `completeTask` `:582`); the journal
  saves active and completed quests (`db:player_objects.tab`: `active_quests`,
  `completed_quests`, `quests` to `quests4`). Triggers `OnQuestActivated`, `OnQuestCompleted`,
  `OnQuestCleared`, `OnQuestReceivedReward` (`ScriptFunctionTable.cpp:133`, `:134`, `:327`, `:369`).
- **Repeatable quests and dailies.** There is no daily system: a repeatable quest is gated by its
  giver's conversation script with a time of day (`secondsUntilNextDailyTime`, `base_class:3192`,
  used by `script/conversation/mtp_angry_meatlump_giver.java:53`) and an objvar on the player;
  holidays have their own lockouts (`script/library/holiday.java:1187`).
- **Space quests** (`script/library/space_quest.java`).
- **Chronicles** (player-made quests; `script/library/pgc_quests.java`): mapped in depth in
  game-systems.md, section 6.
- **Collections as quests**: the collection books are quest-like progress the client shows in its
  own window. `saga_relic_book` (1,508 slots) is the relics Chronicles are made of; `slayer_book`
  (480 slots) counts kills of kinds of creature; `achievement_book` (669 slots); `hobbies_book`
  (460). Counted in `shared/collection/collection.tab`.

**The product today.** `quest` lists, reads, grants, completes and clears a ground quest (support);
`chronicle` and playable stories write and run Chronicles, and the bridge's holocron script reports
their progress (`script/gm/gm_chronicle.java`); `collection` reads and advances a slot (support);
game-systems.md proposes shipped quests as story steps (#112) and "restore one step" (#136).

**The gap.**

- **A shipped quest completed is never heard.** The design of a story step that "grants a shipped
  quest and waits for it" (#112) has nothing to wait on but polling `quest status`. The trigger
  exists on the player.
- **"Has completed X" cannot select an audience.** "Only for those who finished the Legacy
  quest", "only for those who have not yet done the Jabba chain": the game saves the completed
  list, `questIsQuestComplete` reads it (`base_class:23215`).
- **A collection cannot be a story's visible progress.** A hunt for "the twelve lost holocrons of
  the arc" could be an existing collection the player sees in their own window; today it is a
  counter in a chronicle task. (A new collection needs client strings and is not possible.)
- **A daily cannot be expressed.** A phase cannot say "one quest a day for each character", and a
  chronicle template cannot be repeatable with a lockout.

**What it would take.**

- Event `quest` (Proposal 2): `{"kind":"quest","player":"kira","quest":"legacy_head_start","done":true}`,
  on `OnQuestCompleted` and `OnQuestCleared`; the story step "shipped quest" waits on it (service,
  in #112's design).
- Scope key `completed: ["<quest>"]` and `notCompleted: ["<quest>"]` (checked against the quest
  tables on save; read by `inspect` with `quests=<names>`: the bridge answers yes or no for each
  of at most ten names, small).
- A reward kind `collection` (Proposal 3): `{kind: "collection", name: "<slot>", count: 1}` with a
  slot of a book a story may use (a list the owner approves; never `saga_relic_book`, which is
  Chronicles' machinery).
- A plan's chronicle template gains `repeat: {everyDays: 1}`: the service refuses to write it
  again for the same character before the time (service, small).

**Not to build:** writing new ground quests (client strings). Granting a quest's exclusive loot
directly.

**Rating:** adequate for Chronicles (deep, in game-systems.md), thin for shipped quests and
collections as quests. Value: high (the event and the "has completed" filter).

## 8. Missions and mission terminals

**What the game has.** Terminals (`script/terminal/mission.java`) build a board when a player asks
(`OnPlayerRequestMissionBoard`, `script/systems/missions/base/mission_player.java:54`); thirteen
kinds (`script/systems/missions/dynamic/`: destroy, deliver, escort, recon, survey, crafting,
entertainer, hunting, bounty, assassin); assigned to a player's mission bag (`OnMissionAssigned`
`mission_player.java:344`, `createMissionObjectInCreatureMissionBag` `base_class:5413`); paid by
level (`datatables/missions/destroy/destroy_rewards.tab`) from the account `missionSystemDynamic`
(`script/library/money.java`). Mission titles are string ids the client holds (`setMissionTitle`
`base_class:5899` takes a `string_id`).

**The product today.** Nothing but the reward table, which is built on the destroy mission's pay
(`budget.ts:50`).

**The gap.** An arc about bandits on Talus cannot make the terminals on Talus offer more bandit
missions, and a phase cannot count "missions done on Talus". This is where the game already pays
players for the work an arc wants done, at the game's own rate and from the game's own account,
with no budget spent. A mission completed is not reported (its success handlers are on the mission
object, *unverified* which message a player script could see).

**What it would take.** First a reading, not a build: which message reaches the player's scripts
when a mission succeeds (*unverified*), and whether a script attached before `mission_player` can
add one mission to the board it is about to show (the board's objects arrive in the trigger's
arguments). Both are bridge work of unknown size. Until then: **nothing**.

**Not to build:** missions with free text (not possible: client strings), or a change to the
mission tables (a new game image for each arc).

**Rating:** unmapped. Value: medium (an arc that pays through the game's own economy is the
cleanest reward there is), size large and *unverified*.

## 9. Entertainers and inspiration

**What the game has.** Performance (`script/library/performance.java`, 3,465 lines): dance and
music, flourishes, the inspiration buff a performer gives listeners (`BUFF_PERFORM_INSPIRATION =
"perform_inspire_1"`, `:48`, ten-minute segments up to three hours, `:46`-`:47`), the buff builder
an entertainer uses to make a buff for one player (`OnBuffBuilderCompleted`,
`ScriptFunctionTable.cpp:390`, `script/systems/buff_builder/`), entertainer missions
(`mission_entertainer.java`), image design. `getPerformanceType` and `getPerformanceStartTime`
(`base_class:10982`, `:11002`). 41 relics of Chronicles name a dance (`what:dance` in
`collection.tab`), and their perform task does not work as shipped (game-systems.md, 6.2).

**The product today.** `situation` "now: performing". A chronicle has no perform task.

**The gap.** An entertainer has no story at all: every step kind is a journey, a hunt, a find, a
scene or a message. A phase "the cantina is full again: perform for an hour in Mos Eisley"
cannot be counted. A story that pays an entertainer cannot pay them in what they value
(inspiration, an audience).

**What it would take.** The perform task of Chronicles (game-systems.md, 6.2: one override). A
`watch` (Proposal 2) of kind `perform` with a place and minutes: the bridge, on the player's
authoritative server, checks `getPerformanceType` and the start time once a minute while watched,
and writes `{"kind":"performed","player":"kira","minutes":60,"planet":"tatooine","x":…,"z":…}`
(bridge, medium). An arc audience by profession (section 2) gives entertainers their own arcs.

**Not to build:** giving the inspiration buff as a reward. It is an entertainer's product; a story
that hands it out takes work away from players.

**Rating:** unmapped. Value: medium (a whole profession with no stories).

## 10. Pets, mounts, vehicles and droids

**What the game has.** Callables in the datapad (`script/library/callable.java`, by type:
rideable, combat pet, familiar), pets (`pet_lib.java`), beasts of the beast master
(`beast_lib.java`), vehicles (`vehicle.java`), ships (`space_transition`); a mount in use
(`getMountId` `base_class:22910`); Love Day's companion
(`holiday.grantLovedayRomanceSeekerCompanion`, `holiday.java:463`).

**The product today.** `situation full=1` OWNS: vehicles and mounts, pets, familiars, ships by
name (`gm_bridge_player.java:1528`-`:1558`); "now: mounted". A reward of a deed is a
`static_item`.

**The gap.** Small. A story cannot hear "you called your speeder" (nobody needs it). The real gap
is the **value of an object** in the budget: every object counts as 1,000 credits' worth
(`budget.ts:114`), a speeder deed the same as a stimpack. A story that pays a mount is cheap by the
budget's count and not by the economy's.

**What it would take.** An item's worth from the bazaar's asking prices the resource report
already reads (`market_auctions`), its median by static item name, with the flat 1,000 where no
price is listed (service, medium; Question 6).

**Not to build:** calling, storing or changing a player's pet or vehicle. A familiar or a mount as
a story's reward beyond what the game's own quests give at that level.

**Rating:** adequate (read). Value: low, except the item's worth (medium, for the economy).

## 11. Chat, tells, mail, rooms, report and customer service

**What the game has.** Tells (`chatSendInstantMessage`, `base_class:3719`), mail
(`chatSendPersistentMessage` `:3730`-`:3772`, with an out-of-band waypoint), chat rooms
(`chatCreateRoom` `:3631`, `chatEnterRoom` `:3691`, `chatSendToRoom` `:3671`), spatial chat and
moods, the ignore list (`isIgnoring` `:22108`), the `/report` path (`OnPlayerReportedChat`;
[a report carries no reason](../knowledge/a-report-carries-no-reason.md)), the customer service
log (`CustomerServiceLog`), wardens (players who moderate chat; `grantWarden` in the command
table), a city's message of the day (`script/player/base/base_player.java:1688`, `:12090`). Mail
and rooms are kept by the chat server; a script cannot read a player's mail.

**The product today.** Deep for what it needs: tells in (the inbox file, `drivers/swg-source/tells.ts`)
and out (`tell`); `narrate` by message, box, comm and mail; `ask` windows; spatial chat through
actors; a report opens a ticket with the chat the game attached (`drivers/swg-source/tickets.ts:454`-`:461`);
tickets, notes (#217) and conversations kept.

**The gap.**

- **An arc has no channel.** Players of one arc cannot talk to each other in character; the
  game has chat rooms the client lists and joins (*unverified*: that the NGE client shows a room
  a script made, and that players can join it by name).
- **A mail cannot carry the waypoint** of the place it speaks of (game-systems.md proposes it).
- **Whom a player ignores is not respected.** A narrator's tell or a character's voice can reach
  a player who ignores that name (*unverified* whether the chat server already drops it).
- The ticket tool's own description is behind the code (see the last section).

**What it would take.** A world change of kind `room` for a phase: the bridge creates a room named
from the arc (`chatCreateRoom(false, "<galaxy>.arc.<id>", title)`), the service lists it in the
arc's situation lines, removes it at the end (bridge, small; *unverified* in the client first).
`narrate how=mail` with `planet`, `x`, `z` (bridge, small).

**Not to build:** any read of players' mail, rooms or tells to each other. The report's chat is
the one exception, and it is the reporter's own and attached by the game. No moderation verb
(mute, ban) for an agent: wardens and people do that.

**Rating:** deep. Value: low (the room is a nice addition; the rest is built).

## 12. Badges, titles and achievements

**What the game has.** Collections are the game's one system for badges, titles and
achievements (`shared/collection/collection.tab`, 6,207 rows, 691 collections in 22 books;
natives `base_class:15206`-`:15341`): `badge_book` (888 slots, 144 of them titles), the
exploration badges among them, `achievement_book` (669), `slayer_book` (480), `account_age_book`,
`character_age_book`, `born_on_book` (titles), `gcw_war_planner_book`. **375 rows are titles**
(column `title`): a player picks one with `/setCurrentSkillTitle`, and the C++ checks that they
completed that slot, collection or page, or hold that guild or city rank
(`src:serverGame/command/CommandCppFuncs.cpp:6526`-`:6661`). The chosen title is saved
(`PlayerObject.h:544` `m_skillTitle`; `db:player_objects.tab` `skill_title`). A first on the
server is a trigger of its own (`OnCollectionServerFirst`). `badge.grantBadge` (`badge.java:19`)
also sends the player the game's own badge message.

**The product today.** `badge` has, grants, revokes; `collection` status, slot, add; `situation`
counts badges, and with `full=1` names the places visited and other badges
(`gm_bridge_player.java:1620`).

**The gap.**

- **A badge, a slot or a title is not a reward a story or a phase can name** (Layer C). A title is
  the reward players keep showing above their heads, and it costs the economy nothing.
- **"Has this badge" cannot select an audience**: "for those who have seen the Krayt graveyard",
  "for every holder of the Jabba's Palace badge".
- **A badge or a slot earned is not heard**, so "the first to complete the slayer collection for
  Tusken gets a visit from a Tusken elder" cannot be staged, although the game raises the trigger
  and even a separate one for a first.
- **Which titles a character may pick is not read**, nor which title they show (the second only
  from the database).

**What it would take.** Reward kinds `badge` and `collection` (Proposal 3), with a list of the
books and slots a story may give that the owner approves on Settings (default: none of
`account_age_book`, `character_age_book`, `born_on_book`, `cts_tracking_book`, `removed_slots_book`,
`saga_relic_book`, `fish_record_current_holder_book`, which record facts of an account, a
character's age, a transfer, or a record held). A scope key `badges: ["<slot>"]` (has every one).
Event `collection` for completed slots in books the owner lists (Proposal 2). The Canon page's
reward row shows, for a slot that is a title, "gives the title …" from the collection table.

**Not to build:** granting a title directly (the game has no such call; it follows the slot), or
revoking what a player earned as a story's consequence.

**Rating:** thin (support tools only). Value: high (the cheapest meaningful reward the game has).

## 13. Loot, rewards and the economy at a character

**What the game has.** Credits in cash and bank (`getCashBalance`, `getBankBalance`,
`base_class:18118`, `:18131`); 48 named accounts that label every credit
(`script/library/money.java`, `customerService`, `groundQuest`, `missionSystemDynamic`, `betaTest`
among them); loot tables by level (`loot.makeLootInContainer(container, table, count, level)`,
`loot.java:1131`); a quest's exclusive loot choice; the static items (`master_item.tab`); the
reward tables (game-systems.md, section 3). Bounties on players (`db:bounty_hunter_targets.tab`,
`script/library/bounty_hunter.java`).

**The product today.** Deep on the guard side: every gift is held to the reward table for the
character's level and to three budgets (`packages/core/budget.ts`, `gifts.ts`), recorded on the
Given page, paid from `betaTest` (`gm_bridge_player.java:341`). `inspect` reads cash and bank.

**The gap.**

- **A phase's payout skips the reward table** (`gm.ts:1652`: `if (!from) await holdToBudget(…)`;
  a payout passes `from`, `gm.ts:2398`). It is held to the arc's budget only. Pays the same to a
  level 5 and a level 90 (the short version, point 4).
- **A reward cannot be "what the game pays at your level".** A writer types 5,000 credits; the
  game's own way is "one destroy mission at the character's level" or "a tier 3 quest's
  experience", which the service already computes (`rewardTable`, `budget.ts:98`).
- **A loot cache from the game's own tables** (game-systems.md proposes it) is still unbuilt;
  it would make a find step pay what the game drops at that level.
- **Every credit is labelled `betaTest`** (issue #137, unchanged).

**What it would take.** Reward amounts by level (Proposal 4): `{kind: "credits", missions: 1}` (one
to three missions' top pay at the character's level, from `destroy_rewards.tab`) and `{kind: "xp",
tier: 3}` (that tier of `quest_experience.tab` at the character's level), computed by the service
at payment time; a fixed amount keeps working and is then held to the reward table at payout as a
`grant` is. The account as an argument of `grant` (as #137 says). A `find` step's `loot: {table}`
(bridge, `makeLootInContainer` on the prop, *unverified* in game).

**Not to build:** placing a bounty on a player as a consequence (it pays other players to attack
them: a PvP and harassment risk). Reading or changing a player's bank beyond `inspect` and `grant`.

**Rating:** deep for guards, thin for reward shapes. Value: high.

## 14. The Storyteller system

**What the game has.** Players with Storyteller tokens place props, NPCs, effects and whole
theaters (`script/library/storyteller.java`, 1,718 lines; `script/systems/storyteller/`: prop,
NPC, effect, theater tokens and controllers, a vendor, blueprints); daily limits on a token
(`getTokenDailyUsageAmount` `:435`); a storyteller can take **assistants** and **invite players
into their story** (`storyteller_commands.java:167` `makeStoryAssistant`;
`systems/storyteller/invitation_terminal.java:44`); a player in a story is marked
(`utils.setScriptVar(player, "storytellerid", …)`, `storyteller.java:1162`) and is shown that
storyteller's effects in the area (`showStorytellerEffectsInAreaToPlayer`, `:1164`). A script
variable: gone at logout. Targets tagged with `storytellerid` are skipped by the quest kill-credit path
(`script/library/xp.java:738–741,835–842`).

**The product today.** Nothing. `world`, `prop` and `scene` place ordinary objects and creatures.

**The gap.** The game has its own notion of **who is inside a story**, and effects only they see.
For a scene that should not disturb a busy town (a vision, a ghost, smoke that only the invited
see) this is exactly the private layer the product lacks. It is also the game's own player
storytellers' tool: the product could help them (an author's draft for a player storyteller's
event) rather than compete with them.

**What it would take.** A reading in game first (*unverified*): whether an effect token's effect
is really shown only to invited players, and whether a storyteller can be a non-player object
the bridge owns. If both hold: a scene's `private: true` that invites its player into the
bridge's story and plays its effects there (bridge, medium). Otherwise: nothing.

**Not to build:** selling or granting Storyteller tokens as rewards (they are a player economy of
their own). Anything placed through Storyteller tokens for a kill task (no credit).

**Rating:** unmapped. Value: low to medium, *unverified*.

## 15. Friends, matchmaking and looking for group

**What the game has.** More than game-systems.md says. On the player object
(`src:serverGame/object/PlayerObject.h`): a **friends list** and an **ignore list** (`:541`-`:542`,
mirrored from the chat server: `PlayerObject.cpp:3334`, `requestFriendList` `:3363`); a
**matchmaking profile** with the flags a player sets in the client: looking for group, helper,
role-play, out of character, looking for work, anonymous, away from keyboard
(`src:…/sharedGame/…/MatchMakingId.h:22`-`:40`; `PlayerObject.cpp:3484`-`:3486`), saved as
`character_profile_id` in `db:player_objects.tab`. Of these a script can read only away from
keyboard (`isAwayFromKeyBoard`, `src:serverScript/ScriptMethodsObjectInfo.cpp:1446`); no native
exposes the others or the friends list (searched in `src:serverScript/`).

**The product today.** `situation` "now: away from keyboard". Nothing else.

**The gap.** These flags are **the player's own consent signals**, set in the game's own window:

- *Role-play* says "I want in-character interaction": the first audience a living-world arc
  should have, and the one the canon cannot express.
- *Out of character* says "not now". A game master that wakes on a player's event and stages a
  scene (#211) does not know.
- *Looking for group* and *helper* are a matchmaking a story could use: bring a helper to a new
  player's story, put two lone players looking for a group into one scene.
- *Anonymous* asks not to be found by search: a story that names who took part in the news
  should leave them out.

**What it would take.** A service read of `character_profile_id` for a character (database, read
only), decoded to the flags; it lags the game by the save interval (*unverified*: how long on
this server). An audience key `flags: ["roleplay"]` and a service rule, not a prompt: a turn the
game starts for a player flagged out of character is not started, and an `ask` or a scene at them
is refused with the reason (Question 2: whether this is on by default). The news leaves out
anonymous players' names. Size: medium, service only, no new game image.

**Not to build:** reading or using the friends list (who a player's friends are is theirs, and a
story that knows it is unsettling), or the ignore list beyond respecting it.

**Rating:** unmapped. Value: high (consent, and the role-play audience).

## 16. Login messages and system broadcasts

**What the game has.** The galaxy's message of the day (`cmdSetGalaxyMessage`, `script/gm/cmd.java:4153`;
shown at login, `base_player.java:1362`); a city's message for its citizens (`base_player.java:1688`);
system messages to one player, a planet or the galaxy (`sendSystemMessage` `base_class:3859`,
`sendSystemMessagePlanet` `:3984`, `sendSystemMessageGalaxy` `:4021`).

**The product today.** Deep: `news action=login_set` and the News page set the galaxy's message,
a switch shows the running arc's phase (bridge `motd`); `broadcast` to an area, a planet (approved)
or the galaxy (approved); the `wake` event at login for a player with an open story.

**The gap.** Small. A planned restart does not set the login message by itself (game-systems.md
names it). A "while you were away" line for a character at login (what happened in their arc
since they last played) is the narrator's to write on the `story` wake, and is not written for an
arc they are in the ledger of (only for an open story).

**What it would take.** The arc ledger as a reason for the login wake (service, small): a player in
the ledger of a running arc whose phase changed since their last logout gets one `story` turn
with the phase's change. Nothing in the game.

**Not to build:** setting a city's message (the mayor's).

**Rating:** deep. Value: low.

## 17. Holidays as they touch a character

**What the game has.** Four holidays (game-systems.md; `script/event/holiday_controller.java`)
with their per-character state: gifts once a year (`holiday.java:20`-`:21`, `currentYearObjVar`
`:724`), lockouts (`setEventLockOutTimeStamp` `:1187`, `getTimeRemainingBeforeLockoutRemoved`
`:1254`), event tokens (`getEventTokens` `:1281`), Empire Day eligibility by faction (`:591`), Love
Day's companion (`:463`) and its matchmaking slot (`:489`), the holiday quests in
`shared/questlist/quest/` (`event_gcwcheerleader_*` and others), badges.

**The product today.** The service starts and stops a holiday on an event's dates (#154; the bridge
verb waits for the game). Nothing per character.

**The gap.** A story set during Life Day cannot tell who took part this year (an objvar and the
holiday's quests completed), and a phase cannot count holiday quests done. Both follow from
Proposal 2 (event `quest`) and the "has completed" audience (section 7), with no holiday-specific
work.

**What it would take.** Nothing of its own.

**Not to build:** granting holiday tokens or gifts outside the holiday (they are its economy).

**Rating:** thin. Value: low.

## All systems, rated

| System | Mapped today | Value for stories | Value for support | The one change that matters most |
|---|---|---|---|---|
| 1. Characters and accounts | adequate online, thin offline | low | medium | Offline reads of the saved columns |
| 2. Professions, levels, expertise | thin | **high** | low | Level band and profession in the audience |
| 3. Combat, buffs, death | thin | medium | medium | The `down` event; a buff for a time |
| 4. Factions and the war | thin | **high** | low | Side, status, war rank and standing in the audience; standing as a reward |
| 5. Guilds | thin | medium | low | A guild scope checked against the game |
| 6. Groups | thin | medium | low | A story for a group; credit a group |
| 7. Quests | adequate (Chronicles), thin (shipped) | **high** | medium | The `quest` event; "has completed" in the audience |
| 8. Missions | unmapped | medium | low | Read first, build later |
| 9. Entertainers | unmapped | medium | low | A perform watch; profession audience |
| 10. Pets, mounts, vehicles | adequate | low | low | An item's worth from the bazaar |
| 11. Chat, mail, report | deep | low | low | An arc's chat room |
| 12. Badges, titles | thin | **high** | low | Badge, slot and title as rewards |
| 13. Loot, rewards, credits | deep (guards), thin (shapes) | **high** | medium | Rewards by level; payouts held to the table |
| 14. Storyteller | unmapped | low to medium | none | A reading in game first |
| 15. Friends, looking for group | unmapped | **high** | low | The player's own flags as consent and audience |
| 16. Login, broadcasts | deep | low | low | An arc's change at login |
| 17. Holidays | thin | low | low | Follows from proposals 2 and 1 |

## The ten changes that raise the resolution most

Ranked by how much each lets a person aim, count and reward through the game, weighed against
risk. Each is written as an issue the owner can file as it stands. None needs a client change.
"A new game image" means the bridge's scripts change and the game restarts (with nobody online).
A backup is not asked for.

```mermaid
flowchart TB
    p1["1 Audience the service enforces"]
    p2["2 Player events from the game"]
    p3["3 Rewards the game already has"]
    p4["4 Rewards by level"]
    p5["5 Consent from the player's flags"]
    p6["6 The war as a condition"]
    p7["7 Shipped quests as steps"]
    p8["8 Group stories and group credit"]
    p9["9 Offline facts"]
    p10["10 Perform watch"]
    p2 --> p7
    p2 --> p10
    p1 --> p8
    p9 --> p1
    p9 --> p5
    p1 --> p6
```

### Proposal 1. An audience the service enforces: side, status, war rank, standing, level band, profession, completed quests, badges

**Why.** #197 deferred it to exactly this issue. Today "Who it is for" is one line no code reads:
an Imperial is counted and paid in a Rebel arc, and a level 80 is offered a level 10 template.
Principle 1: the service decides, not the prompt.

**What.** The keys #197 reserved in `content.scope`, added beside `planets`:

| Key | Type and allowed values | Checked on save against | A character's value from |
|---|---|---|---|
| `factions` | list of `rebel`, `imperial`, `neutral` | fixed | `inspect` `faction=` |
| `status` | list of `covert`, `declared`, `onleave`; only with `rebel` or `imperial` | fixed | `inspect` `status=` (new) |
| `warRank` | `{min, max}`, 1 to 12 | `gcw_rank.tab` | `inspect` `gcw_rank=` (new) |
| `standing` | list of `{faction, min}`, faction with `playerAllowed`, -5,000 to 5,000 | `faction.tab` | `inspect` `standing_<faction>=` on request (new) |
| `levels` | `{min, max}`, 1 to 90 | fixed | `inspect` `level=` |
| `professions` | list of the nine profession names | `skill_template.tab` prefixes | `inspect` `profession=` |
| `completed`, `notCompleted` | lists of up to 10 shipped quest names | `questlist/quest/` | `inspect` `quests=` (new: yes or no for each name asked) |
| `badges` | list of up to 10 slot names of `badge_book` | `collection.tab` | `badge has`, or `inspect` `badges=` (new) |
| `guilds` | list of guild ids, shown by name | bridge `guild find` (new) | `inspect` `guild=` (new: the id) |

The kinds that take them are those that take `planets` in #197 (and `story`, by its character).
The free line `audience` stays for what the game cannot check (a few named characters, "new
players").

**Where it is enforced** (code, not a sentence):

```mermaid
flowchart TD
    call["situation, canon planet, arc count or credit,<br/>story start, chronicle for an arc"] --> read["Read the character's facts<br/>inspect, with the keys the scope names"]
    read --> known{"Every fact the scope names known?"}
    known -->|"no: offline, or the game did not answer"| unknown["Not in the audience: unknown is never taken for true<br/>the call says which fact was missing"]
    known -->|yes| match{"Every key matched?"}
    match -->|yes| inside["In the audience: shown, counted, paid"]
    match -->|no| outside["Outside: left out of situation<br/>count, credit and story start refused, not parked,<br/>with the key that failed"]
```

- `situation` IN FORCE lists only the arcs, themes and events whose scope the character matches.
- `arc count` and `arc credit` that name a character outside the arc's audience are refused with
  the reason (not parked: a person cannot make an Imperial a Rebel by approving). A payout is
  not checked again: the character was inside when they took part.
- `story` start for a character outside the story's scope is refused.
- `canon kind=<template> player=<name>` lists only the templates the character matches.

**Form.** "Who it is for" becomes a group of fields under the planet picker of #197: Side
(three checkboxes), Status (three, shown when a side is ticked), War rank from/to (two selects
with the titles of the chosen side), Standing (rows: faction picker, at least), Levels from/to
(two numbers), Professions (nine checkboxes), Has completed / has not completed (a quest picker,
the same as the `quest` tool's names), Has badges (a badge picker), Guilds (a picker that finds a
guild in the game). The Glossary gains each term.

**Size.** Large (service, web, one bridge change for the new `inspect` keys). New game image:
yes, for the `inspect` keys. **Risk:** low; it only narrows. A character's faction is not
private (others see it in game).

**Done when** seen on a deployed server: an arc scoped to `imperial` with a phase that counts; the
test character set to Rebel with `faction`; `arc credit` naming it is refused with "not in the
arc's audience: side is rebel, the arc is for imperial"; `situation` for it does not list the arc;
set to Imperial, the credit is accepted and the payout paid. Screenshots of the arc page, the
Approvals page (nothing parked) and the tool's answer.

### Proposal 2. The game's own player events reach the service, and a phase can count them

**Why.** A phase counts only what an agent says it saw. The game raises a trigger for every
milestone a living world cares about, and the bridge listens to four.

**What.** The bridge's player script (`gm_bridge_player.java`) handles the triggers of Layer B and
writes events of one new type `player`, each under 4 KB:

```json
{"ts":"…","type":"player","kind":"level","player":"kira","oid":"123","from":19,"to":20}
{"ts":"…","type":"player","kind":"quest","player":"kira","oid":"123","quest":"legacy_head_start","done":true}
{"ts":"…","type":"player","kind":"collection","player":"kira","oid":"123","book":"slayer_book","slot":"kill_tusken_raider","value":50,"max":50,"done":true,"first":false}
{"ts":"…","type":"player","kind":"warrank","player":"kira","oid":"123","from":4,"to":5}
{"ts":"…","type":"player","kind":"faction","player":"kira","oid":"123","faction":"imperial","status":"declared"}
{"ts":"…","type":"player","kind":"city","player":"kira","oid":"123","city":"<city name>"}
{"ts":"…","type":"player","kind":"group","player":"kira","oid":"123","joined":true,"size":3}
{"ts":"…","type":"player","kind":"down","player":"kira","oid":"123","by":"npc","template":"tusken_raider"}
{"ts":"…","type":"player","kind":"defeated","player":"kira","oid":"123","template":"tusken_raider","watch":"<key>"}
{"ts":"…","type":"player","kind":"entered","player":"kira","oid":"123","planet":"tatooine","region":"<region>","watch":"<key>"}
```

`collection` is written only for completed slots, and never for `saga_relic_book` (Chronicles'
own; `gm_chronicle.java` reports those). `defeated` and `entered` are written only for what the
service watches on that character, with a new verb:

| Verb | Params | Reply |
|---|---|---|
| `watch` (bridge 7) | `player`, `action` (`set`, `clear`, `list`); for `set`: `key` (`[a-z0-9:_-]{1,60}`, the arc and phase), `kill` (up to 10 creature templates or `social_group:<g>`), `region` (up to 5 region names on that planet) | event: `watching=<n>` |

The list is a script variable on the player (gone at logout); the service sets it again on each
`login` event for every running phase that counts something the character can do.

**Service.** A phase's `counts` gains a typed form beside the words: `{kind: "defeated",
templates: […]}`, `{kind: "quest", quests: […]}`, `{kind: "collection", slots: […]}`, `{kind:
"level", reach: 20}`, `{kind: "entered", planet, region}`. An event that matches counts by
itself, and puts its character in the ledger (it is a reason the service sees: `gm.ts:1076`),
if the character is in the arc's audience (Proposal 1). The wake intake (#211) may start a turn
for `level`, `quest` and `collection` when the owner switches it on.

**Form.** Under a phase's Count: "What counts" (a select: said by the game master, creatures
defeated, a quest completed, a collection slot completed, a level reached, a place entered) and
its picker.

**Size.** Large (bridge medium, service medium, web small). New game image: yes. **Risk:** event
volume (`defeated` only when watched; at most one event a second for a character, the rest summed
into the next); privacy (`down` from another player has no name).

**Done when** on a deployed server: an arc's phase counts "tusken_raider defeated, 5"; the test
character kills five; the phase ends by itself and its payout is paid with no agent call; the
Turns page shows no turn; the event file has five `defeated` lines and nothing for creatures not
watched. Screenshots and the log lines.

### Proposal 3. Rewards the game already has: a badge, a collection slot (with its title), standing with a faction

**Why.** Most of the game's own quests pay in these, and they cost the economy nothing or little.
Today a story pays only an item, credits, experience or a buff.

**What.** `ARC_REWARD_KINDS` and `PLAN_REWARD_KINDS` gain `badge` (`name`: a slot of `badge_book`),
`collection` (`name`: a slot of a book the owner allows; `count`), `faction` (`name`: a faction
with `playerAllowed`; `count`: points, 1 to 500). The service pays them through the existing
`badge grant` and `collection add`, and a new `faction action=add` (`factions.addFactionStanding`).
In the budgets, a badge and a slot count 0 credits' worth and are limited by count (one of each
per character per story); standing is held to a table by level drawn from the shipped quests
(median 50, three in four at 100 or less) and above it waits for a person. Settings lists the
books a story may pay from (default: `badge_book`, `achievement_book`, `slayer_book`,
`hobbies_book`, `decor_book`).

**Form.** The reward row's kind select gains Badge, Collection slot and Faction standing, each
with its picker; a slot that is a title shows "gives the title …".

**Size.** Medium (service, web; bridge small for `faction add`). New game image: yes, for
`faction add` only. **Risk:** low for badges and slots; standing buys faction items in NGE, so it
is counted.

**Done when** on a deployed server: a story whose last quest pays a `badge_book` slot that is a
title, and 50 standing with `jabba`; the test character completes it; the game's badge message
shows, `/setCurrentSkillTitle` offers the title, `faction get` shows the standing; the Given page
lists all three. Screenshots.

### Proposal 4. Rewards that fit the character's level, and payouts held to the reward table

**Why.** A phase pays every character the same, and a payout skips the reward table
(`gm.ts:1652`). The game's own reward is "what this is worth at your level".

**What.** Reward amounts by level: `{kind: "credits", missions: 1 | 2 | 3}` and `{kind: "xp",
tier: 1 to 6}`, computed at payment from `destroy_rewards.tab` and `quest_experience.tab` for the
character's level then. A fixed amount stays allowed; at payout it is held to the character's
reward table as a `grant` is, and above it the payout waits for a person (the arc was approved
with its amounts, not with every character's level).

**Form.** The reward row's amount gains a choice: "a fixed amount" or "what the game pays at the
character's level" (missions 1 to 3, or a quest tier 1 to 6), with the amounts at levels 10, 30,
50 and 90 shown beside it.

**Size.** Small to medium (service, web). New game image: no. **Risk:** lowers what low levels get
from arcs written with large fixed amounts: say so in the release.

**Done when** on a deployed server: an arc phase paying `missions: 1` and a fixed 30,000 credits;
two test characters of different levels in its ledger; the low-level one is paid the mission's
pay at its level and its 30,000 waits on the Approvals page; the Given page shows both.

### Proposal 5. The player's own flags: role-play as an audience, out of character as a "not now"

**Why.** The game keeps the player's consent signals (section 15) and the product ignores them,
while events now start turns by themselves (#211).

**What.** A service read of `player_objects.character_profile_id` (read only, the database, by
the character's object id), decoded to the flags. A scope key `flags: ["roleplay" | "helper" |
"lfg"]`. A rule in the turn desk and in `ask`, `scene`, `narrate` and story start: a character
flagged *out of character* gets nothing staged at them, and the call answers why. The news does
not name characters flagged *anonymous*.

**Size.** Medium (service). New game image: no. **Risk:** the saved flags lag the game by the save
interval; a player who just set *out of character* may get one more scene. Privacy: the flags are
the player's public profile.

**Done when** on a deployed server: the test character sets *out of character* in the client, and
after the save interval a scene at it is refused with the reason and a quest event starts no
turn; unset, both work. Screenshots of the client's window, the tool's answer and the Turns page.

### Proposal 6. The war as a condition, and a phase that ends on it

**Why.** #191 named the war requirement as later. An arc about the war cannot wait for the war.

**What.** A condition `{kind: "war", region, side: "imperial" | "rebel", above | below: 1 to 99}`
for `start` and as a phase's `until` (beside the resource kind, `arc.ts:82`), with `onFact` giving
an outcome. The arc clock reads the region's share each minute while an arc waits on it (a bridge read verb `war`:
`region` in, `region= imperial=<percent>` out, small). Unknown is not met
(`conditions.ts`).

**Form.** "When it runs" gains "the war in a region": region picker (the rows of
`gcw_score_category`), side, above or below, a percentage; a phase's "or when" gains the same.

**Size.** Medium (service, web; bridge small if a read verb is added). **Risk:** low.

**Done when** on a deployed server: an arc that waits for the Empire above 60 % in a region; a
`world kind=gcw` push moves it there; the arc starts within a minute and its log says why.

### Proposal 7. A shipped quest as a step of a story, waiting on the game's own completion

**Why.** game-systems.md proposes it (#112); it lacks something to wait on. With Proposal 2's
`quest` event it is a step that pays the game's own reward at the game's own level, with nothing
counted against a budget.

**What.** A plan step kind `shipped` (`quest`: a name checked against the quest tables; `title`,
`text` for the story's own journal line), run by the service: `quest grant`, then wait for the
`quest` event with `done: true`. An abandoned quest (`OnQuestCleared`) ends the step as abandoned.

**Size.** Medium (service, web). Needs Proposal 2's image. **Risk:** a shipped quest that needs
prerequisites refuses the grant: the service checks with `quest status` first and says so on
save.

**Done when** on a deployed server: a story whose second step is a shipped level-appropriate
quest; the test character completes it in game; the story moves to its third step by itself.

### Proposal 8. A story for a group, and credit for a group

**Why.** Players play together; stories are written for one.

**What.** A plan's `for: {group: "<character>"}`: at start, every member of that character's
group within 128 m gets the quest; a scene waits for all members (or a time, then starts with
those there). `arc credit` with `group: true`. Before a story for a group starts, the service asks
each member with a yes/no window (the consent step game-systems.md names as missing) and leaves
out who says no.

**Size.** Large (service; bridge small: a `group` read with range). **Risk:** budget per
character as today.

**Done when** on a deployed server: two test characters in a group; a story started for the group
gives both the quest after both said yes; one scene stages for both.

### Proposal 9. A character's saved facts, for offline characters and for support

**Why.** Every read needs the character online. Payouts wait, tickets for someone who logged off
read nothing, and the audience of Proposal 1 needs the database for the flags of Proposal 5.

**What.** A service read (read only, the game's database) of a character's saved columns by first
name: level, profession template, war points and rating, title, born, played, flags, last login,
completed-quest count; shown on the Characters page beside what the store keeps, and available to
`inspect` with `offline=true` for support and game master modes. Never an account name or id.

**Size.** Medium (service, web). New game image: no. **Risk:** privacy (it is the game's own data
about a character, not chat); the save lag.

**Done when** on a deployed server: the test character logged out; its page shows its level,
title and flags from the game; `inspect offline=true` answers the same.

### Proposal 10. An entertainer's story: perform for a time, in a place

**Why.** A whole profession has no step kind, and the Chronicles' perform task does not work as
shipped.

**What.** The `watch` verb (Proposal 2) gains `perform: {planet, x, z, radius, minutes}`: the
bridge checks once a minute while watched and writes `performed` when the minutes are reached. A
plan step kind `perform` and a phase count `{kind: "performed", minutes}`.

**Size.** Medium (bridge, service). New game image: yes (with Proposal 2). **Risk:** low.

**Done when** on a deployed server: the test character, an entertainer, performs for the minutes
at the place; the story step completes by itself.

## Questions that are the owner's

1. **Audience strictness.** When a character's facts cannot be read (offline, the game slow),
   is an audience "not met" (recommended, the rule of `conditions.ts`) or "let the agent judge"?
2. **Out of character.** Should the flag stop every staged scene, quest event turn and `ask` by
   default, or be a setting off by default?
3. **A side changed by a story.** May a story's choice ever set a character's faction or status
   (with the player's own yes in a window), or never?
4. **The biography.** May agents read the biography a player wrote for their character, for
   stories only, or never?
5. **Which collection books a story may pay from**, and whether a title-bearing slot may be a
   reward at all.
6. **Worth of an object.** Keep 1,000 credits' worth for every object, or value each item by the
   bazaar's median asking price where one exists?
7. **Standing as a reward.** Its worth in the budgets (proposed: held to a table by level from the
   shipped quests, counted at 0 credits' worth), and whether the two war factions are allowed or
   only the others.
8. **Guild scope.** Accept a guild scope checked against the game (this document), keeping #197's
   decision against it for the planet issue only?
9. **A player's death.** Should the `down` event say who, when it was another player? (Proposed:
   never.)

## What existing documents state that is wrong

1. **game-systems.md, section 8 ("What can be known about a player")** marks as *bridge work*
   what `situation full=1` reads today: expertise, second careers, gear, vehicles, pets and
   ships, residence, guild with title and leader, city citizenship and mayor, the war record and
   badge names (`gm_bridge_player.java:1431`-`:1645`). It also says guild and city "work offline":
   `situation` needs the character online.
2. **game-systems.md, section 8, "Does not exist in the game"** lists a friends list, chat
   channels, a chosen title and how many characters an account has. The game keeps a friends and
   an ignore list on the player object (`PlayerObject.h:541`-`:542`), chat rooms
   (`chatCreateRoom`, `base_class:3631`), the chosen title, saved (`db:player_objects.tab`
   `skill_title`), and the account of each character (`station_id`). What is true: no script
   native reads the friends list or the title.
3. **gm-bridge-protocol.md, first line**, says "bridge version **3**". The game's scripts are at
   `VERSION = 6` (`script/gm/gm_bridge.java:62`), as the same document's own table says.
4. **The `ticket` tool's description** (`drivers/swg-source/tickets.ts:506`, and so
   docs/tools/swg-source.md) says "there is no window with buttons yet, and the game's own /report
   command does not open a ticket yet". Both are built: `ticket action=ask` opens a yes/no window and
   its answer is read (`tickets.ts:433`), and a report opens or adds to a ticket (`tickets.ts:454`-`:461`).
5. **The `grant` tool's description** (`drivers/swg-source/tools.ts:172`) calls the reward table
   "the most the game's own quests pay at that level". Its credits are three destroy missions'
   top pay and its experience one tier 3 quest (`budget.ts:50`-`:72`); a shipped quest pays up to
   169,946 credits. The game master's guide says it correctly ("three missions from a terminal").
6. **The arc form's help** (`apps/web/src/pages/canon.tsx`, under "Who it is for") says "The game
   master then stages it only for them". Nothing enforces it, and a character outside the
   audience is counted and paid like anyone (#197 says the same of planets).
7. **docs/README.md, the proposals table**, does not list `news-terminals.md`, `design-review.md`
   or `subscription-sign-in.md`, which are in `docs/proposals/`.
