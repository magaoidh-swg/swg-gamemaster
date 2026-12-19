# The domain model: what the world's content is made of

Every entity the game master keeps about the world: what it is for, its fields, its life, its
relations, what it drives in the game, and what agents are told of it. Then the loop that makes the
world move, with each place it is done by hand or not done at all.

**How to read it.** Sections 1 to 9 say what is true of the code now. Sections 10 and 11 are
proposals: the decisions the design takes and the changes they need, each with its reason and its
cost. Nothing in 10 or 11 is built until its issue is; section 11 marks a change that is.

**Sources.** Read from this repository at `c4dd47f` (server 0.53.0) and from the game's sources:
scripts and tables
in swgsource-dsrc at `447020a49`, the C++ server in swgsource-src at `4fe32183`. Path short forms:
`dsrc/` is `swgsource-dsrc/sku.0/sys.server/compiled/game/`, `src/` is `swgsource-src/`; a bare path
is in this repository. A claim about the game names its file and line. A claim about this
repository names its file and function: line numbers move, so they are given only where a line is
the point. What could not be confirmed in a file is marked *unverified* and listed in section 12.

**The field tables are generated.** Each stands between two markers and is written by
`bun run gen` (`scripts/gen.mjs`, `domainFieldBlocks`) from the description the forms and the tool
`draft` read (`packages/core/content-form.ts`) and from a playable story's own list (`PLAN_FIELDS`,
`packages/core/plan.ts`). `tests/generated.test.ts` fails when a kind or a field is in the code and
not here. In those tables "Held to" is what the description itself says of a value; what is looked
up in the game is in section 6. The tables hold what a form or `draft` may send, and the two
fields the service writes itself, marked "written by the service": a place's `seen` (4.5) and an
arc's `from` (4.10). **A table is the whole list**: a save refuses a field of `data` that its
kind's table does not have (`KIND_DATA_FIELDS`, `packages/core/kind-fields.ts`; section 3).

---

## 1. The short version

- **The lore** is seven kinds of entry in one table (`content`): `setting`, `theme`, `event`, `cast`,
  `place`, `story`, `arc`. A person or the Writer writes a draft; only a person approves it. Five
  kinds carry fields the game is driven from; a setting and a theme are words, told apart by time.
  The store still reads three retired template kinds, every entry of them archived (4.7).
- **Records** are what the lore makes when it runs: an arc's run, its place on the roadmap, its
  world changes, its ledger and payouts, an event's attendance, a story's run, the headlines, the
  gifts. No person approves a record: a rule or a tool writes it.
- **The game holds almost nothing of it.** What the bridge places is in the game's memory and is
  put back by the service after a restart. The game keeps a quest in a journal, a waypoint, the war
  score and the login message. Nothing is added to the client or to the game's database.
- **Agents are told by three reads**: `lore` (the whole canon), `situation` (what is in force where
  one character stands) and the prompt of a character that answers by itself. The service filters;
  no agent is asked to ignore what does not apply.
- **The loop** turns by rule in three places (an arc's clock, a playable story's runner, an event's
  attendance) and by a person or a model everywhere else. Section 8 draws it and section 9 names
  fifteen gaps.
- **Six of the game's own systems** that the content does not drive yet each sit in an entity the
  model has (D6): a set piece is a world change, a treasure map a reward, the conversation window
  how a cast entry speaks, the countdown bar how a phase's end is shown, and NewsNet's call and its
  fallback belong to a headline's edition. None is a new kind or a new record.

```mermaid
erDiagram
    SETTING
    THEME ||--o| THEME_TURN : "is switched, and seen turn, in"
    THEME }o--o| EVENT : "is in force during"
    THEME }o--o{ ARC : "is in force with, or after"
    EVENT ||--o| EVENT_RUN : "is counted in"
    EVENT_RUN ||--o{ ATTENDANCE : "holds, one for a character"
    EVENT ||--o| HERALD : "places while it runs"
    HERALD }o--o| CAST : "may be, by id"
    ARC ||--|{ PHASE : "has, in order"
    ARC }o--o{ ARC : "follows, not with"
    ARC }o--o| EVENT : "runs during"
    ARC ||--o{ ARC : "writes drafts of itself"
    ARC ||--o| ROADMAP_ENTRY : "is armed as"
    ARC ||--o| ARC_RUN : "runs as"
    PHASE ||--o{ WORLD_CHANGE : "places while it runs"
    PHASE ||--o{ REWARD : "pays at its end"
    WORLD_CHANGE }o--o| CAST : "may be, by id"
    ARC_RUN ||--o{ LEDGER_LINE : "records who took part"
    ARC_RUN ||--o{ PAYOUT : "owes"
    PAYOUT ||--o{ GIFT : "is paid as"
    ATTENDANCE ||--o| PAYOUT : "is owed"
    STORY ||--o{ STORY_RUN : "is started as, for one character"
    STORY_RUN ||--|| STORY_RECORD : "is logged in"
    STORY_RUN ||--o{ CHRONICLE : "writes, one quest at a time"
    CHRONICLE ||--o{ GIFT : "promises, then pays"
    HEADLINE }o--o| ARC_RUN : "is written by rule for"
    HEADLINE }o--o| STORY_RECORD : "is written by rule for"
    HEADLINE }o--o| THEME : "is written by rule for"
    PLACE }o--o| WORLD_CHANGE : "is kept from, by a person"
```

`PLACE` and `SETTING` have no checked relation to any other entity: section 6 says what that
means. A theme names the event and the arcs its time depends on (4.2).

## 2. Layers: where each entity lives and who writes it

```mermaid
flowchart TB
    subgraph people["People"]
        owner["Owner and team<br/>write, approve, arm, switch"]
    end
    subgraph lore["Layer 1: the lore (table content)"]
        kinds["setting, theme, event, cast, place,<br/>story, arc"]
    end
    subgraph records["Layer 2: records (the store's other tables)"]
        runs["arc run, roadmap entry, world change,<br/>ledger line, payout, gift, event run,<br/>attendance, story record and run, headline"]
    end
    subgraph told["Layer 3: what agents are told"]
        reads["lore, situation,<br/>a character that answers by itself"]
    end
    subgraph game["Layer 4: the game"]
        mem["In memory, put back by the service:<br/>placed characters, objects, lairs, weather,<br/>holiday list, NewsNet edition, map entry"]
        kept["Kept by the game itself:<br/>a quest in a journal, a waypoint,<br/>the war score, the login message"]
    end
    owner -->|"writes and approves"| kinds
    kinds -->|"the clock and the tools"| runs
    kinds -->|"filtered by the service"| reads
    runs -->|"filtered by the service"| reads
    runs -->|"bridge verbs"| mem
    runs -->|"bridge verbs"| kept
    game -->|"events file"| runs
```

| Layer | Kept in | Written by | Checked by |
|---|---|---|---|
| 1. The lore | The store's table `content`, with every version in `content_history` (`packages/core/store.ts`, migration 4; `scope` migration 32) | A person on the Server lore page, the Writer through `draft`, an in-game agent through `draft` (drafts only) | `checkDraft` (`packages/core/content-check.ts`): shape, then the game's names, then where it applies, then when it runs |
| 2. Records | The store's own tables and its key-value table | The clock (`clock()` in `drivers/swg-source/gm.ts`, each minute), the story runner, the tools | Each tool's own guard: mode, budget, approval (`packages/core/approvals.ts`, `budget.ts`) |
| 3. What agents are told | Nowhere: built on each read from layers 1 and 2 | `lore`, `situation` (`drivers/swg-source/gm.ts`), `voice.ts` | The service filters by state, by time and by planet |
| 4. The game | The game's memory, and for four things its own database. An item given is the player's and saved with them, a treasure map too (D6) | The bridge's verbs (`dsrc/script/gm/gm_bridge.java:21-57`) | The bridge refuses what the game does not have |

**Which part is a model, which is a rule.**

| Part | A model, live | A rule, no model |
|---|---|---|
| Writing a draft | The Writer; an in-game agent's `draft` | A pattern's draft for a new resource type (`draftPatternsOnce`); next year's draft of a yearly arc (`yearlyDrafts`) |
| Approving | Never | Never: a person |
| Starting and ending an arc, moving its phases | Never | The arc clock (`clockArcs`, `packages/core/arc-clock.ts`) |
| Placing a phase's world changes | Never | `syncWorldNow` |
| Counting toward a phase | An agent (`arc action=count`, `action=credit`) | Only "a quest written for the arc was completed" |
| Running a playable story | Never while it runs | The story runner (`drivers/swg-source/storyrun.ts`) |
| Starting a playable story | An agent (`story action=start`) or a person | Never |
| An event's holiday, herald, attendance, token | Never | `syncHolidays`, `syncEvents` |
| Headlines | An agent's own headline (waits for a person); the rewrite of a rule's headline (waits for a person) | `report` in `packages/core/news.ts`; the resource report's |
| A placed character's answer | One line from the Studio service's model | What it is told: by rule |
| A placed character's conversation window (D6, proposed) | A live line from the voice, for one that answers | Its greeting and topics: written in its cast entry, approved by a person |
| The tier of a treasure map paid as a reward (D6, proposed) | Never | The character's level, by the game's own rule |

## 3. A lore entry: what every kind has

**1. What it is for.** One approved statement about this server's world, of one kind. The question
it answers: "what has a person decided is true, and where?"

**2. Fields.**

<!-- fields:entry -->
| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `title` | text | yes | 1 to 80 characters | One line of up to 80 characters. |
| `summary` | text | yes | 1 to 300 characters | One or two sentences an agent can skim: one line of up to 300 characters. |
| `text` | text | yes | 1 to 8000 characters | The content itself, up to 8000 characters. |
| `starts` | text | no | its type only | Themes, events and arcs: when it begins, e.g. 2026-12-19T18:00:00Z. An event needs it. |
| `ends` | text | no | its type only | Themes, events and arcs: when it ends. A theme or an event that does not repeat is ended by the clock then. |
| `planets` | list of text | no | up to 12 of them; each: the shape `planet`: `^[a-z0-9_]{2,32}$` | Where it applies: the planets it is for, such as ["tatooine", "rori"]. Leave out for everywhere (on a rewrite: as it was); [] for everywhere. Not for a place, a story, or an event that names a holiday. |
| `sides` | list of one of a list | no | up to 3 of them; each: `rebel`, `imperial`, `neutral` | A theme, a server event or an arc: the sides it is for, such as ["rebel"]: rebel, imperial, neutral (a character on leave counts as neutral). Leave out for every side (on a rewrite: as it was); [] for every side. The service tells it only to characters of those sides and puts no other in an arc's ledger. Not for an event that names a holiday or counts attendance. |
| `levels` | fields of its own | no | its own fields, in the rows below | A theme, a server event or an arc: the levels it is for, such as {"min": 20, "max": 40}, each from 1 to 90. Leave out for every level (on a rewrite: as it was); {} for every level. The service tells it only to characters of those levels and puts no other in an arc's ledger. Not for an event that names a holiday or counts attendance. |
| `levels.min` | whole number | no | 1 to 90 | The lowest level it is for. Left out: 1. |
| `levels.max` | whole number | no | 1 to 90 | The highest level it is for. Left out: 90. |
<!-- /fields:entry -->

Beside those, the store keeps for every entry (`Content`, `packages/core/store.ts:238`):

| Field | Type | What it is |
|---|---|---|
| `id` | text, `^[a-z0-9-]{3,60}$` | Made from the title when it is first saved; never changes |
| `kind` | one of `CONTENT_KINDS` (`store.ts:225`) | Never changes after the first save (`checkDraft` keeps the old kind) |
| `data` | JSON text, up to 8,000 characters (60,000 for a story) | The kind's own fields and no other; section 4 and "What `data` may hold" below |
| `state` | `draft`, `approved`, `active`, `ended`, `archived` | Below |
| `author` | `human`, `ai`, `both` | Who wrote its versions |
| `scope` | none, or `{"planets":[...], "sides":[...], "levels":{"min","max"}}` with the words it names | Who and where it is for; section 7 |
| `version`, `created`, `updated` | number, two times | Each save is a new version, kept in `content_history` |

**What `data` may hold.** Only the fields of the entry's kind: the tables of section 4, which are
`KIND_DATA_FIELDS` (`packages/core/kind-fields.ts`) for every kind but a playable story and
`PLAN_FIELDS` (`packages/core/plan.ts`) for that. A setting has none; a theme has its time and its
headlines.

- **A save refuses any other key by name**, with the fields the kind has and what to do:
  `data.creature is not a field of a cast entry. The data of a cast entry has mobile, mood and
  knows: take it out, and put what it says in one of those or in the entry's text`. It is one
  check (`checkContent`, `packages/core/content.ts`), so the web application's save and its check
  that saves nothing, the tool `draft` and the Writer's form tools all say that sentence. It is
  asked last, so what is wrong with a field the kind does have is said first; and the check that
  reports (`checkDraft`, `packages/core/content-check.ts`) goes on without the key, so it hides
  nothing the game would refuse.
- **The two fields the service writes** (`seen`, `from`) are taken as they stand from anyone: an
  entry the service made is edited and saved again with them. Their shape is not checked.
- **An entry saved before a save refused such a key keeps it.** No migration touches the store.
  The entry is read, listed, told to agents, approved, archived and copied as it is. Its next save
  is refused with the sentence above, and nothing is written. The Server lore page lists each such field
  with what it holds and a button that takes it out ("Fields this entry cannot keep"), and its
  save button waits until none is left. Three readers still meet such a field: a character that
  answers by itself is told its cast entry's (`details`, `drivers/swg-source/voice.ts`); a draft
  written from a pattern leaves the pattern's out, and the pattern's log says which
  (`fillPattern`, `packages/core/pattern.ts`); a copy and a yearly arc's next draft carry it, and
  are refused for it when a person first saves them.

**3. Its life.**

```mermaid
stateDiagram-v2
    [*] --> draft: a person, the Writer or an agent saves it
    draft --> draft: edited, a new version
    draft --> approved: a person approves, after the checks
    approved --> draft: a person sends it back
    approved --> active: an arc, when its run starts
    active --> ended: an arc, when its run ends
    approved --> ended: a server event, by the clock, when its time is over for good
    approved --> archived: a person
    ended --> archived: a person
    archived --> draft: a person reopens it
```

- **Who moves it.** A person, with `POST /api/content/<id>/state` (`packages/web/api.ts`), which
  takes any of the five states. On approval the route checks again: where it applies, a story
  against the game as it is now, an event's holiday, an arc's names and places, its schedule, and
  its cost against the arc budget.
- **What moves it with nobody there.** Only an arc: `startArc` sets `active`, `advanceArc` and
  `expireArc` set `ended` (`packages/core/arc-clock.ts`, `arc.ts`), and an agent's
  `arc action=cancel`, which a person approves, sets `ended` (`drivers/swg-source/gm.ts`). And a
  server event: the clock sets one whose time cannot come again to `ended` (`endOver`,
  `packages/core/when-clock.ts`; 4.3), from `approved` or from `active`, in one statement that
  moves it only from the state it was read in (`moveContentState`, `store.ts`). **No code moves a
  setting, a theme, a cast entry, a place or a story.**
- **In canon** means `approved` or `active` (`CANON_STATES`, `store.ts:231`). Only that is told to
  in-game agents.

**4. Relations.** Section 6.

**5. In the game.** An entry by itself changes nothing in the game. What does is in section 4, kind
by kind.

**6. What agents are told.** `lore` with no argument is the overview; `lore kind=<kind>` lists one
line for each entry (id, kind, title, dates, where, summary: `formatContentLine`,
`packages/core/content.ts`); `lore id=<id>` is the whole entry. `drafts=true` adds drafts. With
`planet=`, what applies only elsewhere is left out.

## 4. The seven kinds

### 4.1 `setting`

1. **What it is for.** What is always true of this server's world: the year, who rules, what
   ordinary people believe. The question: "what does everyone here take for granted?"
2. **Fields.**

<!-- fields:setting -->
Takes `planets` (where it applies).

No field of its own: a save refuses any field in `data`.
<!-- /fields:setting -->

3. **Life.** The common one. Nothing ends it but a person.
4. **Relations.** None that is checked. A theme no longer depends on it: a character that answers
   by itself is told the themes in force where it stands whether or not a setting applies there
   (`everyoneKnows`, `packages/core/voice-world.ts`; #486).
5. **In the game.** Nothing. With the game master off, nothing remains.
6. **Told**, by the one rule for a setting and a theme (D5, #482): its **summary** with every
   `situation` on its planets (`setting: <title>: <summary>`, for everywhere too); its **whole
   text** in `lore` (under SETTING, with its title) and to a character that answers by itself
   (first in WHAT EVERYONE KNOWS, the block cut at 3,000 characters, `EVERYONE_MAX`). The Server lore
   form says so beside it (`KINDS.setting`, `apps/web/src/lib/kinds.ts`).

**The configuration's line is the fallback only** (D1, #482). The service's configuration may hold
one line called `setting` (`drivers/swg-source/tools.ts`, `settings.setting`). `lore` prints it
first under SETTING, and `situation` last under its own heading, **only while the lore has no
approved setting for everywhere** (`configSettingTold`, `packages/core/content.ts`). The Server lore page
shows it as "Setting from the configuration", and whether it is told now (`GET /api/lore/setting`).
A theme with no time is always in force, but it is told as a theme (4.2).

### 4.2 `theme`

1. **What it is for.** What is true now, and was not always: "a tone or subject that is true now:
   told only while it is in force" (`CONTENT_KIND_HELP`, `packages/core/content.ts`). A setting is
   what is always true; a theme is what is true now, and its time is what tells the two apart.
2. **Fields.**

<!-- fields:theme -->
Takes `planets` (where it applies), and `sides` and `levels` (who it is for). A save refuses a field of `data` that is not in this table.

| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `data.schedule` | fields of its own | no | its own fields, in the rows below | When it runs or is in force, beside starts and ends. An arc: its words below; a person still puts it on the roadmap; not with pattern. A server event: repeat only. A theme: its words below, all of which must hold at once; none: always in force. |
| `data.schedule.maxDays` | whole number | no | 1 to 365 | An arc: it ends after that many days at the latest. A theme: how many days it stays in force after the arc it follows ended (needs follows). |
| `data.schedule.follows` | list of fields of its own | no | up to 6 of them | It follows other arcs. An arc: it may start when one ended. A theme: in force from the day one ended with one of the outcomes named. |
| `data.schedule.follows[].arc` | list of text | yes | 1 to 6 of them; each: the shape `cast`: `^[a-z0-9-]{3,60}$` | - |
| `data.schedule.follows[].outcomes` | list of text | no | up to 8 of them; each: the shape `outcomeId`: `^[a-z0-9-]{1,40}$` | - |
| `data.schedule.follows[].afterDays` | whole number | no | 0 to 365 | Days more. |
| `data.schedule.during` | text | no | the shape `cast`: `^[a-z0-9-]{3,60}$` | The id of an event of the lore. An arc: it may start only while that event is in force. A theme: in force exactly while that event is. |
| `data.schedule.with` | text | no | the shape `cast`: `^[a-z0-9-]{3,60}$` | A theme: the id of an arc of the lore; the theme is in force while that arc runs. |
| `data.schedule.until` | fields of its own | no | its own fields, in the rows below | A theme: out of force when this fact of the game is true: kind resource, a resource type is gone or has days left or fewer (type, planet, days); kind war, a side holds a war region (region, side, share). |
| `data.schedule.until.kind` | one of a list | yes | `resource`, `war` | - |
| `data.schedule.until.type` | text | no | the shape `resourceType`: `^[A-Za-z0-9_]{1,60}$` | resource: the resource type's name as the resource report gives it, such as Oxaxis. |
| `data.schedule.until.planet` | text | no | the shape `resourcePlanet`: `^[a-z][a-z0-9_]{1,31}$` | resource: gone from this planet; left out, from every planet. |
| `data.schedule.until.days` | whole number | no | 1 to 21 | resource: days left or fewer; left out, gone. |
| `data.schedule.until.region` | text | no | the shape `region`: `^[a-z0-9_]{3,64}$` | war: the war region as the game's score names it, such as gcw_region_tatooine_9. |
| `data.schedule.until.side` | one of a list | no | `imperial`, `rebel` | war: the side that holds it. |
| `data.schedule.until.share` | whole number | no | 51 to 100 | war: the least share of the region's score, in percent; left out, more than half. |
| `data.schedule.repeat` | one of a list | no | `yearly` | Every year. A server event and a theme: the window (starts to ends, both needed, shorter than a year) comes back each year by itself, and the entry is never ended. An arc: when it is over, next year's draft is written for a person to approve. |
| `data.headlines` | fields of its own | no | its own fields, in the rows below | A theme: what the news says when it comes into force and when it goes out of it. Both optional; without one, nothing is said. |
| `data.headlines.begins` | text | no | 1 to 200 characters | The headline when the theme comes into force: one line of up to 200 characters. |
| `data.headlines.ends` | text | no | 1 to 200 characters | The headline when it goes out of force: one line of up to 200 characters. |
<!-- /fields:theme -->

3. **Life.** The common one for its state, and a time (D3). **A theme is in force when it is in
   the lore (approved or active), switched on, its time has come, and there is room for it**:

   - **Its time** is its `starts` and `ends` and the words of its `schedule`, all of which must
     hold at once: every year (`repeat`: the window from `starts` to `ends` comes back by itself;
     one over the new year is one window), during an event (`during`: exactly while that event is
     in force), with an arc (`with`: while it runs or is paused), after an arc (`follows`, with
     `afterDays`, and `maxDays`: from the day it ended with one of the named outcomes, for so many
     days), until a fact of the game (`until`: out of force while a resource type is gone, or has
     so few days left). No time written: always, as a setting is. Checked by `checkWhen` on every
     save; the event and the arcs it names are checked against the lore on save when they exist
     and on approval that they do (`themeProblemsIn`, `packages/core/themes.ts`). Answered by
     `inForce` (`packages/core/when.ts`), the one function every reader of a time asks. **A
     condition that cannot be read is never taken for true**: a theme whose schedule no longer
     passes, whose event or arc nobody could look up, or whose fact has no reading (the resource
     report has none) is not in force, and the page and the clock's line say why.
   - **Its switch**, On and Off, is a person's, on the Server lore page and the Roadmap (`POST
     /api/content/<id>/switch`). Off takes it out of force at once and keeps its time and its
     text; On brings it back with its time unchanged. It is not a state and not a field of the
     entry (a save would be a new version): it is the record `theme_turn` (5.12). A theme never
     switched is on. No tool of an agent's switches a theme. Archiving is for a theme that is not
     wanted any more.
   - **How many at once.** At most `themesAtOnce` themes in force on one planet (3 unless set;
     1 to 50; the Roadmap page sets it). A theme for everywhere counts on every planet. Over it,
     the ones that began first stay: those the clock already saw in force, by when it saw them
     turn, then by when their time came. One that waits is not in force, and says which hold its
     place (`standings`, `packages/core/themes.ts`).

   In force is computed on each read and stored nowhere. **The clock** (`clockThemes`, each
   minute, after the arcs and the events) writes what it saw: each turn into force and out of it is
   one line in the activity with what turned it (its date, the event, the arc, a fact of the game,
   a person, the number at once, the lore), written once even when two clocks run in the same
   minute; and the theme's headline for that turn, when it has one. A turn that only the reading
   made (into or out of "cannot be read") and a theme a person took out of the lore get the line
   and no headline. **The one state the clock writes is `ended`**, when a theme's time cannot come
   again: its `ends` has passed and it does not repeat, the days after the arc it follows are over,
   the arc it went with is over, or the arc it follows ended in a way it does not follow. A theme
   that repeats, one during an event and one until a fact stay approved between their times.
4. **Relations.** `schedule.during` names an event, `schedule.with` and `schedule.follows` name
   arcs (section 6).
5. **In the game.** Nothing. A theme is words told to agents and nothing else: it places nothing,
   so out of force, switched off, or with the game master off, nothing of it remains in the game.
   A season that needs characters, objects or weather is a theme and an arc with the same time.
   Its two headlines are news (5.7) and reach the NewsNet terminals as every headline does.
6. **Told.** Only a theme in force, on its planets, by the one rule a setting is told by (D5, #482).
   `lore`: under THEMES, title, until when (where its time has an end), its **whole text** and id; one whose time begins within seven days is told as
   `coming:` with its dates, so that a story can lead into it; `(none in force)` when the lore has
   themes and none is in force. `situation`: the themes in force where the character is,
   `theme: <title> (until …): <summary>`, and `coming theme:` for one that begins within seven days;
   one for other sides or levels than the character's is left out (section 7, #496).
   A character that answers by itself: the themes in force where it stands, title and **whole
   text**, after the settings, **whether or not a setting applies there**. A theme with no time is
   told as one always in force.

### 4.3 `event` (a server event)

1. **What it is for.** Something with dates that the whole server is told of, and that can switch
   on one of the game's own holidays and count who came. The question: "what is on, when, and who
   was there?"
2. **Fields.** `starts` is needed. With `holiday`: `ends` is needed and `planets` is refused (the
   game's holidays run on every planet). With `attendance`: `ends` is needed and the herald stands
   inside `planets` (`checkContent`, `content.ts`). Its `schedule` takes one word, `repeat`: with
   it `ends` is needed and the time from `starts` to `ends` is less than a year. Any other word of
   a schedule is refused in a sentence that says which kinds take it ("schedule.hold: a server
   event does not take it; only an arc does"; `checkWhen`, `packages/core/when.ts`).

<!-- fields:event -->
Takes `planets` (where it applies), and `sides` and `levels` (who it is for). A save refuses a field of `data` that is not in this table.

| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `data.holiday` | one of a list | no | `halloween`, `lifeday`, `loveday`, `empireday_ceremony` | An event: one of the game's own holidays, started on starts and stopped on ends. |
| `data.attendance` | fields of its own | no | its own fields, in the rows below | An event that counts who came and pays each the same token when it ends. Needs ends. |
| `data.attendance.herald` | fields of its own | yes | its own fields, in the rows below | The character who counts who came. It always listens and cannot be fought. |
| `data.attendance.herald.planet` | text | yes | the shape `planet`: `^[a-z0-9_]{2,32}$` | Its planet. |
| `data.attendance.herald.x` | number | yes | -8000 to 8000 | x, from -8000 to 8000: a point a player can stand on. |
| `data.attendance.herald.z` | number | yes | -8000 to 8000 | z, from -8000 to 8000: a point a player can stand on. |
| `data.attendance.herald.mobile` | text | no | the shape `creature`: `^[a-z0-9_]{1,64}$` | The creature, or cast. |
| `data.attendance.herald.cast` | text | no | the shape `cast`: `^[a-z0-9-]{3,60}$` | The id of a cast entry of the lore, in place of mobile. |
| `data.attendance.herald.name` | text | no | up to 40 characters | - |
| `data.attendance.herald.yaw` | whole number | no | -180 to 360 | The way it faces, in degrees. |
| `data.attendance.herald.mood` | text | no | the shape `mood`: `^[a-z0-9_]{1,40}$` | Its bearing. |
| `data.attendance.herald.onMap` | fields of its own | no | its type only | - |
| `data.attendance.minutes` | whole number | no | 1 to 240 | How long near the herald counts as present (10 when left out). |
| `data.attendance.word` | text | no | the shape `attendanceWord`: `^[A-Za-z][A-Za-z'-]{1,29}$` | One word a player says to the herald to be counted. |
| `data.attendance.reward` | fields of its own | yes | its own fields, in the rows below | - |
| `data.attendance.reward.kind` | one of a list | yes | `badge`, `static_item` | - |
| `data.attendance.reward.name` | text | yes | its type only | One of the game's tokens an event pays. |
| `data.attendance.reward.count` | whole number | no | 1 to 50 | How many each attendee gets; 1 for a badge. |
| `data.schedule` | fields of its own | no | its own fields, in the rows below | When it runs or is in force, beside starts and ends. An arc: its words below; a person still puts it on the roadmap; not with pattern. A server event: repeat only. A theme: its words below, all of which must hold at once; none: always in force. |
| `data.schedule.repeat` | one of a list | no | `yearly` | Every year. A server event and a theme: the window (starts to ends, both needed, shorter than a year) comes back each year by itself, and the entry is never ended. An arc: when it is over, next year's draft is written for a person to approve. |
<!-- /fields:event -->

3. **Life.** The common one for its state. Whether it is in force is computed on each read and
   kept nowhere (`inForce`, `packages/core/when.ts`): an event in canon is in force from `starts`
   until `ends`, the end not included. The answer is one of five:

   | Answer | When | What reads it as |
   |---|---|---|
   | In force, with its window | From `starts` until `ends`; with no `ends`, for good | Told as running; its holiday runs; its attendance is open |
   | Coming, and when | Before its first `starts` | Told as upcoming from 14 days before (`EVENT_LOOKAHEAD_MS`, `toldAs`) |
   | Out of its time, and until when | Between two windows of an event that comes back every year | Told as upcoming from 14 days before the next window, with that window's dates; before that, not told |
   | Over for good | After `ends`, with no `repeat`; or its state is `ended` | Not told. The clock ends it |
   | Unknown, and why | It has no `starts`, or its `schedule` cannot be read | Never taken for in force, and never ended by the clock |

   - **Every year.** With `schedule.repeat: "yearly"` the window from `starts` to `ends` comes back
     on the same day and minute of each later year (UTC; 29 February falls on the 28th,
     `yearsOn`, `packages/core/yearly.ts`). The first window is the one written: there is none
     before it. A window over the new year is one window. Such an event is never over: it stays
     `approved` between its windows.
   - **The end.** Each minute the clock sets every event in canon that is over for good to `ended`
     (`endOver`, `packages/core/when-clock.ts`, called by `gm.clock` and, with no game configured,
     by the tick in `main.ts`), with a line in the activity by "clock" under the tool `lore` and a
     line in the entry's history. It runs whether or not the arcs' schedule is switched off or
     held. What ended while the service was down is ended at the first tick.
   - **Again.** An ended event is run again by a person: new dates, saved, and "Switch on again"
     (`active`). A save keeps the state, so new dates alone leave it `ended`.
4. **Relations.** An arc may run `during` it (4.10). Its herald may name a cast entry.
5. **In the game.**

   | What | Game system | Bridge verb | What a player sees | What remains |
   |---|---|---|---|---|
   | `holiday` | The game's holidays: a universe-wide event that brings the buildout's decorations, vendors and characters (`dsrc/script/event/holiday_controller.java:13-29`), gated by a key of the configuration (`:41-44`) | `holiday` (`dsrc/script/gm/gm_bridge.java:708-761`): `startUniverseWideEvent`, `stopUniverseWideEvent` | The holiday as the game ships it, on every planet | Started at the start of each window and stopped at its end: each year for an event that comes back. An approved, active or ended event still names its holiday (`holidayEvents`, `packages/core/holidays.ts`), so the holiday is stopped whenever the game is found running it outside a window; an archived event names none, and the game's own controller decides again. With the game master off, that controller decides by the key alone ([two switches](../knowledge/holidays-two-switches.md)) |
   | `attendance.herald` | A placed character that listens (`gm.gm_world`, `gm.gm_actor`) | `world` (`gm_bridge.java:833-854`) | A character at a point; on the map with `onMap` | Taken out when the event closes; game memory only |
   | Who came | Standing there is the actor's trigger volume of 16 m (`NEAR_RANGE`, `dsrc/script/gm/gm_actor.java:19`): `near` (`:76`) and `left` (`:86`). A word is `heard` (`:50-62`), which that volume does not bound: ordinary speech is heard at 50 m ([the distance](../knowledge/ordinary-speech-is-heard-at-50-m.md)) | Events out, no verb | Nothing | An `attendance` row for each character, the account as a keyed hash |
   | `attendance.reward` | A badge (`badge.grantBadge`, `dsrc/script/gm/gm_bridge_player.java:709-730`) or a static item (`doGrant`, `:286`) | `badge`, `grant` | The token, at the close or at their next login | The player keeps it |

6. **Told.** `lore`: under SERVER EVENTS, "running" or "upcoming" with its line. `situation`:
   "event" or "upcoming event" with title, dates and summary. An event that comes back every year
   is told with the dates of the window it is in or that comes next, and ", every year". A
   character that answers by itself is not told of events. To a person: the Server lore list says of an
   event in canon whether it is in force ("in force until 2027-01-06", "out of its time: comes
   back 2027-12-20"; `forceWords`), and the Roadmap shows its windows of the year shown and of the
   next (`windows`), from the same function.

### 4.4 `cast` (a character)

1. **What it is for.** A recurring character: who they are, how they talk, what they want, what
   they know. The question: "who is this, wherever they appear?"
2. **Fields.** None is needed. `mobile` is looked up in the game's creatures on save (`draftRefs`).

<!-- fields:cast -->
Takes `planets` (where it applies). A save refuses a field of `data` that is not in this table.

| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `data.mobile` | text | no | its type only | A cast member: the creature it appears as (catalog kind=creature). |
| `data.mood` | text | no | its type only | A cast member: its bearing, as the game names it. |
| `data.knows` | list of text | no | its type only | A cast member: short facts it knows. When it answers players by itself, it knows nothing beyond them. |
<!-- /fields:cast -->

3. **Life.** The common one.
4. **Relations.** A world change of an arc's phase and an event's herald may name it by id
   (`cast`, in place of `mobile`). **A playable story's scene does not**: its cast is written in the
   plan, creature by creature (`PLAN_FIELDS.cast`), with no reference to this entry.
5. **In the game.** Nothing by itself. Named by a world change: placed as its `mobile`, with its
   title as the name and its `mood` (`putIn`, `drivers/swg-source/gm.ts`), by the bridge's `world`
   verb (`gm_bridge.java:1028-1046`: an unseen keeper that spawns the characters and puts back the
   defeated, `dsrc/script/gm/gm_world.java:60-132`). Placement is refused when the entry is not in
   canon, is for other planets, or names no `mobile`.
6. **Told.** `lore`: counted under ALSO IN THE LORE; `lore kind=cast` lists them. Not in
   `situation`. A character that answers by itself and names this entry is told who it is (summary
   and text, and any field kept from before a save refused it, section 3) and its `knows`, one fact
   a line; it is told to know nothing of this server
   beyond them (`drivers/swg-source/voice.ts`).

### 4.5 `place`

1. **What it is for.** A named spot players can be sent to. The question: "where exactly is that?"
2. **Fields.** All three are needed.

<!-- fields:place -->
Takes no `planets`: its planets are those its own fields name. A save refuses a field of `data` that is not in this table.

| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `data.planet` | text | yes | the shape `planet`: `^[a-z0-9_]{2,32}$` | A place: its planet, as the game names it. |
| `data.x` | number | yes | -8000 to 8000 | A place: x, from -8000 to 8000: a point a player can stand on. |
| `data.z` | number | yes | -8000 to 8000 | A place: z, from -8000 to 8000: a point a player can stand on. |
| `data.seen` | written by the service | no | taken as it stands | When and from which world change a person kept the point as a good spot, and what stood there: {at, from, what} (spots.ts). |
<!-- /fields:place -->

   `data.seen` is in no form. A place that has it is a "good spot" and is listed first (`placeOf`,
   `canonPlaceLines`, `packages/core/spots.ts`).

3. **Life.** The common one. A person can keep a world change's point as a place:
   `POST /api/world/<id>/spot` saves it approved (`spotFrom`, `packages/core/spots.ts`).
4. **Relations.** None that is checked. A story's step and a world change hold their own `planet`,
   `x` and `z`; a step's `place` is the waypoint's name, not this entry's id.
5. **In the game.** Nothing. It is words and a point for whoever writes or stages.
6. **Told.** `catalog kind=place` finds approved places by name beside the game's own regions and
   map (`canonPlaceLines`, `spots.ts`). Counted in `lore`. Not in `situation`.

### 4.6 `story` (a playable story)

1. **What it is for.** A complete story for one character, played by the game with no model: its
   quests, their steps, a choice, the rewards. The question: "what can be started for a character
   and will run to its end by itself?"
2. **Fields.** `data` is the plan, checked whole and stored as checked (`checkPlan`,
   `packages/core/plan.ts`): up to 5 quests, up to 10 steps a quest, 12 journal tasks, a choice
   only as a quest's last step. `level` holds its rewards to the reward table for that level
   (`planRewardProblems`); with none they are held to level 1. A quest, and a branch with steps,
   may also offer `choose` (part `pick`): 2 to 8 rewards the player picks one of when it is done,
   each held to the table with the quest's `rewards` (#402). It is a reward with a choice, not a
   new kind or record: the chronicle the quest is written as keeps where the choice stands.

<!-- fields:story -->
Takes no `planets`: its planets are those its own fields name.

Every field `data` may hold, part by part. A field that is not listed is refused.

| Part | Its fields |
|---|---|
| story | `for`, `by`, `level`, `quests` |
| quest | `title`, `text`, `steps`, `rewards`, `choose` |
| reward | `kind`, `name`, `count`, `level` |
| pick | `label`, `kind`, `name`, `count`, `level` |
| message | `kind`, `title`, `text`, `message`, `speaker` |
| go | `kind`, `title`, `text`, `planet`, `x`, `z`, `place` |
| hunt | `kind`, `title`, `text`, `planet`, `x`, `z`, `place`, `creature`, `count`, `spawn`, `name`, `level` |
| find | `kind`, `title`, `text`, `planet`, `x`, `z`, `place`, `thing` |
| thing | `name`, `text`, `letter`, `template` |
| scene | `kind`, `title`, `text`, `planet`, `x`, `z`, `place`, `cast`, `beats` |
| cast | `id`, `creature`, `cast`, `name`, `count`, `level`, `toughness`, `fights`, `enters` |
| beat | `actor`, `say`, `emote`, `narrate`, `wait`, `ambush` |
| choice | `kind`, `title`, `text`, `question`, `options` |
| notice | `kind`, `title`, `text`, `notice`, `quest`, `task`, `with`, `slot`, `value` |
| option | `label`, `title`, `text`, `steps`, `rewards`, `choose`, `ends` |
<!-- /fields:story -->

3. **Life.** The common one for the entry. Started, it is a story run (5.9) that holds its own copy
   of the plan: a later edit, or archiving the entry, does not change a story in play.
4. **Relations.** None to another lore entry. An arc's phase may name it (`phases[].stories`, 4.10):
   a run of it finished while that phase runs puts the character in the phase's ledger (5.4).
5. **In the game.**

   | Step | Game system | Bridge verb | What a player sees |
   |---|---|---|---|
   | A quest | Chronicles: a holocron the game builds and activates (`gm_bridge_player.java:1860`, `:2080`), 12 tasks at most (`dsrc/script/library/pgc_quests.java:26-28`) | `chronicle` | The quest in the journal, saved by the game |
   | `message` | A window with OK, then the task is completed by the service | `ask` (or `narrate`), then `chronicle action=advance` | A message box |
   | `go`, `hunt`, `find` | A Chronicles task with a waypoint; for `hunt` with `spawn`, creatures kept there as a world change of the story's own (`worldKeep`, `storyrun.ts`); for `find`, a prop | `chronicle`, `world`, `prop` | A waypoint, creatures to defeat, a thing to use |
   | `scene` | Actors (`gm.gm_actor`) who speak their beats | `scene`, `actor` | Characters who talk, emote and may attack |
   | `choice` | A list window | `ask` | A question; the answer picks the branch |
   | `rewards` | The service's `grant`, under the reward table and the budgets | `grant` | Credits, experience, an item. The game adds its own quest experience for every completed chronicle ([note](../knowledge/a-completed-chronicle-always-pays-experience.md)) |
   | `choose` | A list window when the quest completes (not the game's quest reward window, which needs the game's own quest tables); the pick paid by the service's `grant` | `ask`, `grant` | A window "Choose one reward", and the one picked ([how it works](game-master.md#a-reward-with-a-choice)) |

   What remains when it ends: what was paid. With the game master off in the middle: the quest in
   the journal stays where it is, and nothing stages its next step until the service is back.
6. **Told.** Counted in `lore`; `lore kind=story` lists them; `story action=plan` reads one. An
   agent is told nothing of a story while it runs. Not in `situation`.

### 4.7 The three retired templates: `story_template`, `scene_template`, `chronicle_template`

Retired (D1, D4, #482). They had no field of their own, nothing in the service ran, filled or told
apart the three, and the game has no system for one. The store still reads them (`RETIRED_KINDS`,
`packages/core/store.ts`), so an entry keeps its words and its versions; it is not a kind a new
entry, a save, a copy or a tool's `kind` argument takes (`CONTENT_KINDS`).

- **Store migration 46** archived every entry of them that was not archived, with a line in its
  history by `upgrade` (`approved -> archived (store migration 46: the template kinds are
  retired)`). No other entry changed.
- **Refused**: a save of one (`checkContent`, by `retiredRefusal`, `packages/core/content.ts`), a
  copy (`POST /api/content/<id>/copy`), and any state but `archived` (`POST
  /api/content/<id>/state`). The refusal is one sentence: it names the kind and what to write
  instead.
- **Read**: the Server lore page lists them under their own heading, "(retired)", and opens one read
  only, with its words and its history. Archived, it is in no read an agent makes.
- **What is left of the idea**: a copy ("Tell it again", for every kind) and an arc pattern (4.10,
  D4), shown as its own card, "Arc pattern", beside the form and on the list.

### 4.10 `arc`

1. **What it is for.** A story for the whole server, in phases over days or weeks: what is true in
   each phase, what the phase puts into the world, what ends it, what it pays, how the arc can end.
   The question: "what is happening to everyone, and what comes of what players do?"
2. **Fields.** An arc is one of two things. **An arc that runs** has `phases`, and may have
   `outcomes`, `audience` and `schedule`. **A pattern** has `phases` whose words hold slots, and
   `pattern`; it has no schedule and no dates and is never started (`checkContent`).

<!-- fields:arc -->
Takes `planets` (where it applies), and `sides` and `levels` (who it is for). A save refuses a field of `data` that is not in this table.

| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `data.phases` | list of fields of its own | yes | 1 to 12 of them | An arc: its phases, in order. Its fields: the table "A phase". |
| `data.outcomes` | list of fields of its own | no | 2 to 6 of them | An arc: the ways it can end, or left out. |
| `data.outcomes[].id` | text | yes | the shape `outcomeId`: `^[a-z0-9-]{1,40}$` | Such as "held". |
| `data.outcomes[].label` | text | yes | 1 to 60 characters | What the news says: one line of up to 60 characters. |
| `data.audience` | text | no | 1 to 200 characters | An arc: a line of who it is for, up to 200 characters, kept from before an entry said its sides and levels (#496). It is told as written and holds nobody; no form offers it. Say who an arc is for with sides and levels. |
| `data.schedule` | fields of its own | no | its own fields, in the rows below | When it runs or is in force, beside starts and ends. An arc: its words below; a person still puts it on the roadmap; not with pattern. A server event: repeat only. A theme: its words below, all of which must hold at once; none: always in force. |
| `data.schedule.startBy` | date and time | no | its type only | Not started by then, it is missed. |
| `data.schedule.maxDays` | whole number | no | 1 to 365 | An arc: it ends after that many days at the latest. A theme: how many days it stays in force after the arc it follows ended (needs follows). |
| `data.schedule.players` | fields of its own | no | its own fields, in the rows below | Characters online: min, max or both. |
| `data.schedule.players.min` | whole number | no | 0 to 10000 | At least. |
| `data.schedule.players.max` | whole number | no | 0 to 10000 | At most. |
| `data.schedule.players.minutes` | whole number | no | 0 to 1440 | For that long. |
| `data.schedule.follows` | list of fields of its own | no | up to 6 of them | It follows other arcs. An arc: it may start when one ended. A theme: in force from the day one ended with one of the outcomes named. |
| `data.schedule.follows[].arc` | list of text | yes | 1 to 6 of them; each: the shape `cast`: `^[a-z0-9-]{3,60}$` | - |
| `data.schedule.follows[].outcomes` | list of text | no | up to 8 of them; each: the shape `outcomeId`: `^[a-z0-9-]{1,40}$` | - |
| `data.schedule.follows[].afterDays` | whole number | no | 0 to 365 | Days more. |
| `data.schedule.notWith` | list of text | no | up to 12 of them; each: the shape `cast`: `^[a-z0-9-]{3,60}$` | Arcs it does not run with. |
| `data.schedule.during` | text | no | the shape `cast`: `^[a-z0-9-]{3,60}$` | The id of an event of the lore. An arc: it may start only while that event is in force. A theme: in force exactly while that event is. |
| `data.schedule.endsWithEvent` | true or false | no | its type only | It ends when that event ends. Needs during. |
| `data.schedule.hold` | fields of its own | no | its own fields, in the rows below | It stands still while few are online. |
| `data.schedule.hold.playersBelow` | whole number | yes | 1 to 10000 | Fewer characters online than this. |
| `data.schedule.hold.minutes` | whole number | no | 0 to 1440 | For that long. |
| `data.schedule.repeat` | one of a list | no | `yearly` | Every year. A server event and a theme: the window (starts to ends, both needed, shorter than a year) comes back each year by itself, and the entry is never ended. An arc: when it is over, next year's draft is written for a person to approve. |
| `data.pattern` | fields of its own | no | its own fields, in the rows below | An arc written once for every new resource type that fits; its words hold the slots {type} {class} {planet} {x} {z} {density}. No schedule and no dates. |
| `data.pattern.classes` | list of text | yes | 1 to 20 of them; each: the shape `resourceClass`: `^[a-z0-9_]{2,64}$` | - |
| `data.pattern.planet` | text | no | the shape `resourcePlanet`: `^[a-z][a-z0-9_]{1,31}$` | Only types on this planet. |
| `data.pattern.rare` | true or false | no | its type only | Rare types only. |
| `data.pattern.minDays` | whole number | no | 1 to 21 | The fewest days left a type may have (3 when left out). |
| `data.from` | written by the service | no | taken as it stands | The pattern a drafted arc was filled from, with the resource type and its planet: {pattern, type, planet} (pattern.ts). |
<!-- /fields:arc -->

   **A phase** (`checkPhases`, `packages/core/arc.ts`). It ends by its `days`, by its `count`, or
   on its `until`, whichever comes first (`phaseOver`). Its count is moved by `arc action=count`,
   or, with `countBy: "story"`, only by the service: each character's first finished story of the
   phase counts one (`storyFinished`, `packages/core/arc-stories.ts`).

<!-- fields:phase -->
| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `title` | text | yes | 1 to 80 characters | One line of up to 80 characters. |
| `text` | text | yes | 1 to 1500 characters | What is true while the phase runs and what a game master should stage, up to 1500 characters. |
| `days` | number | no | above 0 to 60 | Ends the phase by the clock. |
| `count` | whole number | no | 1 to 100000 | Ends the phase when that many are counted. Needs counts. |
| `counts` | text | no | 1 to 60 characters | What is counted, in a few words: up to 60 characters. |
| `atLeastDays` | number | no | above 0 to 60 | With count: the phase does not end on its count before that many days. Never more than days. |
| `rewards` | list of fields of its own | no | up to 5 of them | Paid to everyone in the phase's ledger when it ends. Its fields: the table "A reward". |
| `until` | fields of its own | no | its own fields, in the rows below | Ends the phase on a fact of the game: kind resource, a resource type is gone or has days left or fewer (type, planet, days); kind war, a side holds a war region (region, side, share). |
| `until.kind` | one of a list | yes | `resource`, `war` | - |
| `until.type` | text | no | the shape `resourceType`: `^[A-Za-z0-9_]{1,60}$` | resource: the resource type's name as the resource report gives it, such as Oxaxis. |
| `until.planet` | text | no | the shape `resourcePlanet`: `^[a-z][a-z0-9_]{1,31}$` | resource: gone from this planet; left out, from every planet. |
| `until.days` | whole number | no | 1 to 21 | resource: days left or fewer; left out, gone. |
| `until.region` | text | no | the shape `region`: `^[a-z0-9_]{3,64}$` | war: the war region as the game's score names it, such as gcw_region_tatooine_9. |
| `until.side` | one of a list | no | `imperial`, `rebel` | war: the side that holds it. |
| `until.share` | whole number | no | 51 to 100 | war: the least share of the region's score, in percent; left out, more than half. |
| `world` | list of fields of its own | no | up to 8 of them | What the phase puts into the world while it runs. Its fields: the table "A world change". |
| `stories` | list of text | no | up to 5 of them; each: the shape `cast`: `^[a-z0-9-]{3,60}$` | The playable stories of the lore that belong to the phase, by id: each approved, and played inside where the arc applies. A character who finishes one while the phase runs is in its ledger, once for each story. |
| `countBy` | one of a list | no | `story` | story: the count is moved by the service, one for each character's first finished story of the phase, and not by arc action=count. Needs count, counts and stories. |
| `onTime` | text | no | the shape `outcomeId`: `^[a-z0-9-]{1,40}$` | The last phase only: the id of the outcome the arc ends with when the phase ends on its days. |
| `onCount` | text | no | the shape `outcomeId`: `^[a-z0-9-]{1,40}$` | The last phase only: the id of the outcome the arc ends with when the phase ends on its count. |
| `onFact` | text | no | the shape `outcomeId`: `^[a-z0-9-]{1,40}$` | The last phase only: the id of the outcome the arc ends with when the phase ends on its until. |
<!-- /fields:phase -->

   **A reward** of a phase, paid to everyone in the phase's ledger.

<!-- fields:reward -->
| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `kind` | one of a list | yes | `static_item`, `credits`, `xp`, `buff`, `loot` | What is paid: credits and xp need count; static_item, xp, buff and loot need name. loot: rolls of one of the game's reviewed loot tables; the game decides what each roll makes, and the budgets count each roll at the most its table can make. |
| `name` | text | no | the shape `rewardName`: `^[A-Za-z0-9_./:-]{1,200}$` | static_item: the item (catalog kind=item). xp: the experience type (catalog kind=xp). buff: the buff (catalog kind=buff). loot: a reviewed loot table, table or table:column (catalog kind=loot). As the game names it. Not for credits. |
| `count` | whole number | no | 1 to 2000000000 | The amount of credits or experience, how many of the item, or for loot the rolls (1 to 50, default 1). |
| `level` | whole number | no | 1 to 90 | loot: the level its table is rolled at. Left out: each character's level when it is paid. Not for the other kinds. |
<!-- /fields:reward -->

   **A world change** of a phase (`checkWorldSpec`, `packages/core/world.ts`). The same fields are
   what the tool `world` takes by hand.

<!-- fields:world_change -->
| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `kind` | one of a list | yes | `npc`, `object`, `gcw`, `weather`, `lair` | npc: characters kept at a place. object: a thing placed there. lair: one of the game's lairs. weather: a planet's weather. gcw: a push on a region's war score. |
| `planet` | text | no | the shape `planet`: `^[a-z0-9_]{2,32}$` | The planet, as the game names it: tatooine. Not for a gcw push that names region. |
| `x` | number | no | -8000 to 8000 | x, from -8000 to 8000: a point a player can stand on. |
| `z` | number | no | -8000 to 8000 | z, from -8000 to 8000: a point a player can stand on. |
| `mobile` | text | no | the shape `creature`: `^[a-z0-9_]{1,64}$` | npc: the creature (catalog kind=creature), or cast, never both. |
| `cast` | text | no | the shape `cast`: `^[a-z0-9-]{3,60}$` | npc: the id of a cast entry of the lore, in place of mobile. |
| `name` | text | no | up to 40 characters | npc, object: the name shown, one line of up to 40 characters. |
| `count` | whole number | no | 1 to 8 | npc: how many. |
| `radius` | whole number | no | 0 to 60 | npc: how far around the point they stand, in metres. |
| `level` | whole number | no | 1 to 90 | npc: their level. lair: the level of what it spawns (needed). |
| `attackable` | true or false | no | its type only | npc: can be fought. |
| `respawn` | whole number | no | 30 to 3600 | npc: seconds until one that was defeated is back. |
| `loot` | one of a list | no | `none`, `stock` | npc, lair: what a creature drops when killed. none (the default): nothing. stock: its own loot table and cash, a gift the ruleset may hold back. |
| `xp` | one of a list | no | `stock`, `none` | npc, lair: the combat experience a kill gives. stock (the default): the game's own. none: nothing. |
| `wander` | true or false | no | its type only | npc: walks around the point. |
| `listens` | true or false | no | its type only | npc: one an agent speaks through. Never with answers, attackable or a count above 1. |
| `answers` | true or false | no | its type only | npc: one that answers players by itself. Needs cast or about. |
| `about` | text | no | up to 1000 characters | npc: who it is, for one that answers by itself, up to 1000 characters. |
| `offers` | fields of its own | no | its own fields, in the rows below | npc: offers one of this phase's stories to whoever says the word near it, in the game's yes/no window, while the server lets characters offer stories. One character; never with listens or attackable. |
| `offers.story` | text | yes | the shape `cast`: `^[a-z0-9-]{3,60}$` | The id of a story this phase names (stories). |
| `offers.word` | text | yes | the shape `attendanceWord`: `^[A-Za-z][A-Za-z'-]{1,29}$` | One word a player says near the character, such as Bounty. |
| `mood` | text | no | the shape `mood`: `^[a-z0-9_]{1,40}$` | npc: its bearing, as the game names it. |
| `yaw` | whole number | no | -180 to 360 | npc, object: the way it faces, in degrees. |
| `template` | text | no | the shape `template`: `^object\/(static\|tangible)\/[a-z0-9_/]{1,140}\.iff$` | object: the server object template, under object/static/ or object/tangible/. |
| `lair` | text | no | the shape `creature`: `^[a-z0-9_]{1,64}$` | lair: the lair type, a table of the game's datatables/npc_lair/, such as bantha_herd. |
| `weather` | one of a list | no | `clear`, `mild`, `heavy`, `severe` | weather: what the whole planet gets. |
| `side` | one of a list | no | `imperial`, `rebel` | gcw: the side that gains. |
| `points` | whole number | no | 1 to 20000 | gcw: the points it gains. |
| `region` | text | no | the shape `region`: `^[a-z0-9_]{3,64}$` | gcw: the war score category, such as gcw_region_tatooine_9; or give planet, x and z for the region at that point. |
| `onMap` | fields of its own | no | its own fields, in the rows below | npc, object, lair: list the place on the planetary map while the phase runs. |
| `onMap.name` | text | yes | 1 to 40 characters | As players read it on the map. |
| `onMap.category` | text | yes | its type only | One of the game's map categories. |
<!-- /fields:world_change -->

3. **Life.** The entry: the common one, with `active` and `ended` set by the clock. Its run and its
   place on the roadmap: 5.1 and 5.2.
4. **Relations.** `schedule.follows` and `schedule.notWith` name arcs; `schedule.during` names an
   event; a world change's `cast` names a cast entry; a phase's `stories` name playable stories
   (section 6). A pattern's draft holds
   `data.from {pattern, type, planet}`, written by the service only
   (`packages/core/pattern.ts`); a yearly arc's next draft has the id `<arc>-y<year>`
   (`packages/core/yearly.ts`).
5. **In the game.** Through its phases' world changes (5.3), its payouts (5.5) and its headlines
   (5.10). The arc itself touches nothing: "Nothing here touches the game"
   (`packages/core/arc.ts:1-8`).
6. **Told.** `lore`: under ARCS, each running arc with its phase's text (up to 400 characters), how
   it stands, `[only for: <audience>]` when it keeps such a line, and who and where it is for; an arc on the roadmap that starts within seven days, by
   title and summary and never its phases (`comingFor`, `COMING_DAYS`); approved arcs not started;
   patterns, marked "never started". `situation`: the running arcs that apply on the planet (phase
   text up to 300 characters), each with the approved stories its phase names, by title and id, to
   start with `story action=start`, and the coming ones. A character that answers by itself: the phase
   of the arc that placed it, and what happened here (5.11).

## 5. Records: what the lore makes when it runs

Each record below answers the same six questions, shortly. None is lore: none is approved, each is
written by a rule or a tool, and each is in the store (`packages/core/store.ts`).

### 5.1 An arc's run (`arc_run`, with its log `arc_log`)

| | |
|---|---|
| For | "Which phase is the arc in, since when, with what count, and how did it end?" |
| Fields | `arc`, `state`, `phase`, `phaseStarted`, `count`, `started`, `suspendedAt`, `suspendedBy` (`person`, `stop`, `rule`), `ended`, `endCause` (`last_phase`, `expired`, `event`, `cancelled`, `out_of_canon`), `outcome` |
| Relations | One run for an arc at a time. An arc that leaves canon while it runs ends as `out_of_canon` at the next tick (`tickArcs`) |
| In the game | Nothing itself |
| Told | Through the arc's lines in `lore` and `situation`; `arc action=read` gives the whole of it |

```mermaid
stateDiagram-v2
    [*] --> running: a person starts it, or the clock does for an armed arc
    running --> running: a phase ends by days, count or a fact, the next begins
    running --> suspended: a person, the stop switch, or the schedule's hold
    suspended --> running: a person resumes, or the hold is released
    running --> ended: last phase over, expired, its event ended, or out of canon
    running --> cancelled: an agent or a person cancels, a person approves
    suspended --> cancelled: the same
    ended --> [*]
    cancelled --> [*]
```

The clock's order each minute (`clockArcs`): ends, holds, phases, starts, missed, next year's
drafts. At most `arcsAtOnce` arcs run (2 by default, `ARCS_AT_ONCE_DEFAULT`).

### 5.2 An arc's place on the roadmap (`arc_schedule`)

| | |
|---|---|
| For | "Has a person let the clock start this arc, and why does it wait?" |
| Fields | `arc`, `state`, `armedBy`, `armedAt`, `armedVersion`, `status` (why it waits), `metSince` |
| Relations | One for an arc. An arc sent back to draft or archived is disarmed (`api.ts`) |
| In the game | Nothing |
| Told | `arc action=roadmap`; the coming arcs in `lore` and `situation` |

```mermaid
stateDiagram-v2
    [*] --> armed: a person puts the approved arc on the roadmap
    armed --> started: the clock, when every condition is met and the game is up
    armed --> missed: its start-by date passed
    armed --> disarmed: a person, or the arc left canon
    disarmed --> armed: a person
    missed --> armed: a person, after changing its dates
```

The conditions are `Condition` in `packages/core/conditions.ts`: `not_before`, `start_by`,
`players`, `follows`, `not_with`, `during`, `end_by`, `max_days`, `ends_with_event`, `hold`. A
condition that cannot be read is never taken for true.

### 5.3 A world change (`world_change`)

| | |
|---|---|
| For | "What has the game master put into the world for everyone, where, and for which phase?" |
| Fields | `id` (`w-`, or `wv-` for one that answers, `wh-` for a herald), `key` (`<arc>:<phase>:<n>` for a phase's), `arc`, `phase`, `kind` (`npc`, `object`, `lair`, `weather`, `gcw`), `spec` (the fields of 4.10), `state`, `objects` (the game's object ids), `boot`, `result` |
| Relations | Its arc and phase; or a story run's step (key `story:<story>:<quest>:<task>`); or none when placed by hand with the tool `world`. Its `cast` |
| Told | `world action=list`; a character that answers by itself is told its own |

```mermaid
stateDiagram-v2
    [*] --> wanted: its phase began, or the tool world was called
    wanted --> applied: the bridge placed it
    wanted --> failed: the game refused, or the place is bad
    applied --> applied: the game or its zone restarted, it is placed again
    applied --> wanted: its zone is not up or is switched off, it waits
    failed --> applied: tried again after ten minutes, and placed
    applied --> failed: a lair the game has lost, until its zone starts again
    applied --> removed: its phase ended, or a person removed it
    wanted --> removed: its phase ended before it was placed
    failed --> removed: its phase ended
    removed --> [*]
```

| Kind | Game system | Bridge verb | What a player sees | What remains |
|---|---|---|---|---|
| `npc` | A keeper object that spawns creatures and puts back the defeated (`gm.gm_world`, `gm_bridge.java:1028-1046`) | `world action=place kind=npc` | Characters at a point; with `attackable`, a fight | Nothing: game memory |
| `npc` with `listens` | The same, with `gm.gm_actor` on it (`gm_world.java:128-132`) | the same | A character an agent speaks through | Nothing |
| `npc` with `answers` | The same; `heard` goes to `voice.ts` | the same | A character that answers in spatial chat | Its conversation, in the store |
| `object` | `createObject` with the template's scripts taken off (`gm_bridge.java:996-1011`) | `world action=place kind=object` | A thing at a point | Nothing |
| `lair` | The game's lair object and its lair type (`gm_bridge.java:1068-1156`) | `lair` | A lair that spawns and respawns its creatures; gone at once in a mission city (`dsrc/script/theme_park/poi/poi_object.java:41-54`) | Nothing |
| `weather` | `setWeatherData` (`gm_bridge.java:654-706`) | `weather` | The planet's weather, within about 30 seconds | Stays until the game restarts |
| `gcw` | `adjustGcwImperialScore`, `adjustGcwRebelScore` on a war score category (`gm_bridge.java:940-953`) | `world action=gcw` | Guards, patrols and banners that read the score, at their next check | **The game saves the score and lets it decay** |
| `onMap` | `addPlanetaryMapLocation`, `MLT_DYNAMIC` (`gm_bridge.java:289-292`) | `map` | An entry on the planetary map | Nothing |

### 5.4 A ledger line (`participation`)

| | |
|---|---|
| For | "Who took part in this phase, and by what?" |
| Fields | `ts`, `player`, `arc`, `phase`, `what` (`counted`, `quest`, `credit`), `amount`, `text` |
| Life | Written once, never changed. `quest`: by rule, when the game reports complete a chronicle that an agent wrote with `arc=` while that arc runs (`gm.ts`, the `complete` event), and when the story runner finishes a run of a playable story that the running phase names (`storyFinished`, `packages/core/arc-stories.ts`; its text `finished the story "<title>" (<id>)`), once for a character and story in the phase, never for a rehearsal, and only for a character the arc is for (#496): one outside it, or one the game cannot say, takes no line and the arc's log says why. `counted` and `credit`: by an agent's `arc action=count` and `action=credit`, each of which needs a reason the service can see (`ledgerReason`) or waits for a person |
| In the game | Nothing |
| Told | `arc action=read` lists who is in the phase's ledger |

### 5.5 A payout (`payout`) and a gift (`gift`)

| | |
|---|---|
| For | A payout: "what is this character owed for a phase or an event?" A gift: "what was given to whom, by what, and against which budget?" |
| Fields | Payout: `player`, `arc`, `phase`, `rewards`, `created`, `paid`, `result`. An event's payout has `arc` = the event's id and `phase` 0. Gift: `source` (`tool`, `quest`, `arc`, `event`), `state`, what and how much |
| Life | A payout is queued when a phase ends (`queuePayouts`) and paid by `payNow` at the character's next login or at once: cut to the reward table for their level, and stopped at the arc's budget (`packages/core/budget.ts`). A gift is `promised` when a quest with rewards is written, `given` when it is paid, `dropped` when its quest ends unpaid or its grant is not made (`settleGift`) |
| In the game | `grant`: `static_item.createNewItemFunction`, a bank transfer, `grantExperiencePoints`, `buff.applyBuff` (`gm_bridge_player.java:286-380`) |
| Told | `arc action=read`; the Given page |

```mermaid
stateDiagram-v2
    [*] --> promised: a quest with rewards is written
    promised --> given: the game reports the quest complete and the grant is made
    promised --> dropped: the quest ends unpaid, or the grant is not made
    [*] --> given: a grant, an arc payout or an event token is paid
    given --> [*]
    dropped --> [*]
```

### 5.6 An event's run (`event_run`) and attendance (`attendance`)

| | |
|---|---|
| For | "Is the event counting now, who has been near its herald for how long, and who was paid?" |
| Fields | Run: `event`, `state`, `herald` (the world change), `reward` and `rule` as they were when it opened, `opened`, `closed`, `result`. **One run for each window**: `event` is the event's id for an event with one window, and `<id>@<year>` for one that comes back every year, the year its window began in (`runKey`, `packages/core/attendance.ts`). The attendance rows, the herald's world change (`event:<run>`), the payouts and the gifts carry the same key, so an account is paid once for each year. Attendance: `event`, `player`, `oid`, `account` (a keyed hash of the station id, read from the game's table `players`, `src/game/server/database/schema/players.tab:4`), `seconds`, `said`, `paid` |
| Relations | The event. An event sent back to draft, archived, or ended by a person before its end while its run is open closes it and **pays nobody** (`drivers/swg-source/events.ts`). An event the clock ended is over, not taken out: its run closes at the end of its window and pays |
| In the game | The herald (5.3) and the token (4.3) |
| Told | Not told to agents |

```mermaid
stateDiagram-v2
    [*] --> waiting: the event runs and its herald is not placed yet
    waiting --> open: the herald stands
    open --> open: near, left and heard are counted each minute
    open --> closed: the event's end, attendees are owed the token
    open --> closed: the event left canon, nobody is paid
    closed --> [*]
```

### 5.7 A headline (`news`)

<!-- fields:headline -->
| Field | Type | Needed | Held to | What it is |
|---|---|---|---|---|
| `text` | text | yes | 1 to 200 characters | The headline: one or two sentences as a news bulletin would put it, one line of up to 200 characters. |
| `planet` | text | no | the shape `resourcePlanet`: `^[a-z][a-z0-9_]{1,31}$` | The planet it is news on, as the game names it: naboo. Left out or empty: everywhere. |
| `days` | number | no | 1 to 60 | How many days it is news, from 1 to 60 (7 when left out). |
<!-- /fields:headline -->

| | |
|---|---|
| For | "What would a player on this planet read as news today?" |
| Fields | The three above, and `sourceKind` (`arc`, `story`, `operator`, `agent`, `resources`, `theme`), `sourceId`, `key`, `state`, `expires` |
| Life | Written by rule when an arc starts, a phase ends, a count passes half, an arc expires, a story is done (`report`, `packages/core/news.ts`), when a theme comes into force or goes out of it and has a headline for that turn (written by a person, or by the Writer and approved with the theme: `clockThemes`, `packages/core/themes.ts`), and from the resource report (`packages/core/resource-news.ts`); by a person on the News page; by an agent, which waits for a person. It stops being news at `expires` |
| In the game | The planet's edition on its NewsNet terminals: the newest 6, sent by `syncNewsNow` with the bridge verb `news` (`gm_bridge.java:798-830`) and shown by `gm.gm_news` in front of the game's war headline (`dsrc/script/gm/gm_news.java:26-36`). Game memory only, nothing saved. Sent with bridge 9's `ttl` (15 minutes) and again every five minutes while an edition is in force; the game shows it only until the `ttl` runs out. Cleared when the service stops, when the planet is switched off, and when a run of the planet's server is found holding one the service does not hold (`news action=get`). A crash leaves it until its `ttl` runs out |
| Told | `situation`: the edition for the character's planet. A character that answers by itself: the same |

```mermaid
stateDiagram-v2
    [*] --> published: a rule or a person writes it
    [*] --> waiting: an agent writes it, or a model rewrote a rule's headline
    waiting --> published: a person approves
    waiting --> removed: a person removes it
    published --> removed: a person or an agent removes it
    published --> [*]: its days are over
    removed --> [*]
```

### 5.8 A story record (`story`)

| | |
|---|---|
| For | "What is the game master doing with this one character, and how did it end?" An agent opens one for any story it tells; a started playable story has one too |
| Fields | `id`, `player`, `title`, `status` (`open`, `closed`), `result` (`done`, `failed`, `abandoned`), `archived`, `brief`, and its notes |
| In the game | Nothing |
| Told | `story action=read` |

### 5.9 A story run (tables `story_run`, `story_start` and the key-value row `runof:<chronicle>`)

| | |
|---|---|
| For | "Which quest and task is this character's playable story on?" |
| Fields | `RunState` (`drivers/swg-source/storyrun.ts`): `story`, `content`, `version`, `player`, `plan` (its own copy), `quest`, `task`, `branch`, `chose`, `chronicle`, `state`, `waiting`, and for a rehearsal `rehearsal` |
| Life | Started by `story action=start`, by an agent or a person, for one character. The reservation holds the approved plan version, giver and full payout, and survives a service restart. If the character is offline, the start is checked again at login. A move comes from the game's `task`, `complete`, `answer`, `prop` and `scene` events. Played to its end (`done`, never a rehearsal), it tells the arcs whose running phase names its story (5.4) before closing. The same character and plan can have one queued start or active run. The indexed arc-phase references hold starts to the audience of each current phase that names the plan (#496) |
| In the game | 4.6 |
| Told | Nothing while it runs |

```mermaid
stateDiagram-v2
    [*] --> queued: started for a character who is offline
    [*] --> running: started for a character who is online
    queued --> running: their next login
    running --> running: the game reports a task done, the next step is staged
    running --> waiting: the step's zone is not up
    waiting --> running: the zone is up
    running --> done: the last quest completes
    running --> abandoned: the player abandons the quest
    done --> [*]
    abandoned --> [*]
```

### 5.10 The facts of the game the service reads

| Fact | Read from | Used for |
|---|---|---|
| The resource types, how long each has left, what is rare (`resource_reading`, `resource_change`) | The game's database, read only, six constant queries (`packages/core/resources.ts`) | A phase's `until` (`kind: resource`); a pattern's drafts; headlines; lines in `situation` |
| Which zones are up | `game enumerate` (`packages/core/zones.ts`) | What can be placed now |
| Who is online | The bridge | A schedule's `players` and `hold` |
| A character's planet, level, profession and faction | The bridge's `situation` and `inspect` (`gm_bridge_player.java:515-523`, `:1137-1144`, `:1249-1254`) | The head of `situation`. **Nothing of the lore is matched against level, profession or faction** |
| A region's war score | Answered once by the push itself (`getGcwImperialScorePercentile`, `gm_bridge.java:953`) | Nothing reads it as a fact |

### 5.11 What happened here

Not stored: built on each read from the ended arc runs on a planet, the newest 3 within 90 days,
without the cancelled and those that left canon (`happenedHere`, `packages/core/voice-world.ts`;
the numbers are the setting `voice:past`). Told only to a character that answers by itself.

### 5.12 A theme's switch and its last turn (`theme_turn`)

| | |
|---|---|
| For | "Has a person switched this theme off, and what did the clock last see of it?" |
| Fields | `theme` (its id), `switched` (`on` or `off`), `switched_by`, `switched_at`, `force` (`in` or `out`: what the clock last saw), `since` (when it saw it turn), `cause` (what turned it, in a word: `date`, `event`, `arc`, `fact`, `person`, `limit`, `lore`, `unknown`), `why` (the same in a sentence, as the activity has it), `updated`. A theme with no row is on and was never seen in force |
| Written by | A person's switch (`switchTheme`, on the Server lore page and the Roadmap: a line in the activity by `operator`), and the clock (`turnTheme`, only while the row still says what it was read as, so two clocks write one turn; `noteTheme`, when a theme that stays out is out for another reason) |
| Relations | The theme. In force is never stored here as the truth: it is computed on each read (4.2) |
| In the game | Nothing |
| Told | Not told to agents. The Server lore page and the Roadmap show the switch, who set it and when |

## 6. Relations: what is checked, and what happens when one end goes

| From | Field | To | Checked when | When the far end is archived or sent back to draft |
|---|---|---|---|---|
| An arc | `schedule.follows[].arc` | An arc | On save when it exists, on approval that it exists, is an arc, is not archived, has the named outcomes, and that no chain loops (`scheduleProblems`, `packages/core/schedule.ts`) | The follower waits for ever: the condition is not met. Its approval is refused while it is so |
| An arc | `schedule.notWith` | An arc | The same | The condition is met: nothing to keep apart |
| An arc | `schedule.during` | An event | The same, that it is an event | The event is not in force: the arc does not start, and with `endsWithEvent` a running one ends |
| A world change, a herald | `cast` | A cast entry | When it is placed (`putIn`): in canon, on its planets, with a `mobile`. By D6 its greeting and topics are placed with it | Placement is refused; one already standing stays until its zone restarts, and is not put back |
| A pattern's draft | `data.from.pattern` | The pattern | Never | Nothing: the draft stands by itself |
| A yearly arc's next draft | its id, `<arc>-y<year>` | The arc | Never | Nothing |
| An arc's run, roadmap entry, world changes, ledger, payouts | `arc` | The arc | Always: they are made from it | The run ends `out_of_canon` at the next tick, its world changes are taken out, it is disarmed. Payouts already queued are still paid |
| An event's run | `event`: the event's id, or `<id>@<year>` | The event | Always | The run closes and nobody is paid; the same when a person ends the event before its end. Ended by the clock: it closes at its window's end and pays |
| A story run | `content`, `version` | The story | When it starts: approved | Nothing: the run plays its own copy |
| An arc's phase | `stories` | Playable stories | On save and on approval: each in the lore, a story, approved, and its steps' planets inside where the arc applies (`storyProblemsIn`, `packages/core/arc-stories.ts`). When a run of one starts: held to who the arc is for, while that phase runs | Runs in play finish and still count; no new run starts (the story is not approved); `arc action=read` and the arc's page say which phase names a story that is not in the lore, and the arc's approval is refused while it is so |
| A headline | `sourceKind`, `sourceId` | An arc, a story, a theme | Never | Nothing: it stays news for its days |
| A theme | `schedule.during` | An event | On save, when it exists, that it is an event; on approval, that it exists and is not archived (`themeProblemsIn`, `packages/core/themes.ts`) | The event is not in force: neither is the theme. Its approval is refused while it is so |
| A theme | `schedule.with`, `schedule.follows[].arc` | An arc | The same, that it is an arc, and that a `follows` names its outcomes | The arc does not run: the theme is not in force; once the arc is over, the theme that went with it is ended by the clock |
| A theme's record (`theme_turn`) | `theme` | The theme | Always | Kept: the switch holds if the theme comes back into the lore. A theme taken out of the lore goes out of force with a line in the activity |

**Names of the game's.** On save, each of these is looked up in the game (`draftRefs`,
`packages/core/content-check.ts`; the driver answers from the tables its tools are checked
against): an arc's world changes (`mobile` as a creature, `template`, `lair`) and its rewards
(item, buff, experience type); a cast entry's `mobile`; an event's herald and reward; a story's
creatures, rewards, relics and templates. By D6, a world change's `theater` is looked up as a lair
is; a reward of kind `treasure_map` names nothing, and its tier is chosen when it is paid. A name the game does not have refuses the save, with
close names. A name nobody could ask about (the game is down) is saved and reported as unconfirmed.

**What is not a relation and reads like one.** A story's scene cast and the `cast` kind; a step's
`place` and the `place` kind; an arc's `audience` (a line kept from before) and anything the game
knows of a character; a theme and the setting it colours.

## 7. Who, where and when, as they are written today

**Who and where** is one object, the entry's `scope` (D2, #496), checked by `checkScope`
(`packages/core/scope.ts`; any other key is refused: "who and where takes planets, sides and levels
only"). Each word left out is everyone, everywhere:

| Word | Field | Held to | Taken by | The game's answer for a character |
|---|---|---|---|---|
| Where | `scope.planets` | 1 to 12 of the game's ground planets | Eight kinds; a place and a story take none: their planets are those their own fields name (`entryPlanets`) | `planet:` of the bridge's `situation`; a space zone counts as its planet (`groundOf`) |
| Which side | `scope.sides` | One or two of `rebel`, `imperial`, `neutral` (all three is none) | A theme, an event, an arc (`WHO_KINDS`); not an event that names a holiday or counts attendance | `faction:` of `situation`, `faction=` of `inspect` (`drivers/swg-source/who.ts`); a character on leave counts as neutral |
| Which levels | `scope.levels` | `{min, max}`, 1 to 90 (1 to 90 is none) | The same | `profession: …, level N` of `situation`, `level=` of `inspect` |

The service holds them (`fitsWho`, `notFor`): `situation` leaves out a theme, an event or an arc
the character is not for; `lore` says who and where each line is for; an arc's ledger refuses a
character outside its sides or levels (`arc action=count` and `credit`, `chronicle arc=`). A word
of the character the game does not give is not known: nothing is hidden by it, and a ledger line
for that character waits for a person.

Two other fields say who, and neither is who may see an entry:

| Kind | Field | What it is | Who judges it |
|---|---|---|---|
| `arc` | `data.audience` | A line of free text kept from before sides and levels, up to 200 characters ("Rebel characters on Tatooine"). No form or tool offers it | Nobody: it is told as written (`[only for: …]`, `FOR:`) until a person takes it out |
| `story` | `data.for` | One character's first name | Nobody: it is printed ("Written for …") |
| `story` | `data.level` | A level, 1 to 90 | The service, for the rewards only |

**When** has one vocabulary in the code and three kinds that are read by it. The words, the kinds
that take each, the shared check and the one answer are in `packages/core/when.ts` (`WHEN_WORDS`,
`checkWhen`, `inForce`); an arc's own words and its check stay in `packages/core/schedule.ts`,
which calls the shared check first.

| Kind | Fields | Checked by | Read by |
|---|---|---|---|
| `event` | `starts`, `ends`, and `data.schedule`: `repeat` | `checkWhen`, on every save | `inForce`: `lore`, `situation`, the holiday sync, the attendance sync, the clock's end, the Server lore list, the Roadmap; an arc's `during` |
| `arc` | `starts`, `ends`, and `data.schedule`: the shared `repeat`, `during`, `follows`, `maxDays`; its own `endsWithEvent`, `startBy`, `players`, `notWith`, `hold` | `checkSchedule`: `checkWhen`, then its own words | The arc clock, through `Condition` |
| An arc's phase | `days`, `count`, `atLeastDays`, `until` (a fact of the game: `kind: resource`) | `checkArc` | `phaseOver` |
| `theme` | `starts`, `ends`, and `data.schedule`: `repeat`, `during`, `with`, `follows`, `maxDays`, `until` | `checkWhen`, on every save; the names it holds against the lore (`themeProblemsIn`) | `inForce`, through `standings` (`packages/core/themes.ts`): `lore`, `situation`, a character that answers by itself, the themes' clock, the Server lore list, the Roadmap |
| Every other kind | `starts`, `ends` may be saved | Nothing | Nothing: `inForce` answers "in force" while it is in canon |

A condition that cannot be read is never taken for true: `inForce` answers "unknown" with the
reason, and every caller treats it as not in force.

## 8. The loop

```mermaid
flowchart LR
    write["1 Write<br/>a draft"] --> approve["2 Approve<br/>a person"]
    approve --> force["3 In force<br/>by its time"]
    force --> world["4 Into the game<br/>bridge verbs"]
    force --> tell["5 Told to agents<br/>lore, situation, a voice"]
    tell --> stage["6 Agents stage<br/>quests, scenes, stories"]
    world --> play["7 Players act"]
    stage --> play
    play --> report["8 The game reports<br/>events file"]
    report --> record["9 Recorded<br/>ledger, attendance, runs"]
    record --> turn["10 The world turns<br/>phase ends, payouts, news, outcome"]
    turn --> force
    turn --> tell
    facts["11 Facts of the game<br/>resources, who is online"] --> force
    facts --> write
    turn -.->|"12 by hand"| write
```

| Arrow | Carried by | Code that runs it | By | Where it is broken or done by hand |
|---|---|---|---|---|
| 1 to 2 | A draft entry | `draft` (`gm.ts`), `POST /api/content`, `checkDraft` | A person, the Writer, an agent | Works |
| 2 to 3 | An approved entry; for an arc, its roadmap entry | `POST /api/content/<id>/state`; `armArc`; `clockArcs`; `inForce`; `endOver` | A person approves and arms; then a rule | A theme is in force by its time and its switch, and ended by the clock when its time cannot come again (`clockThemes`). An event comes back each year and is ended by the clock. An arc waits for a person to arm it: by design |
| 3 to 4 | A phase's world changes; an event's holiday and herald; headlines | `syncWorldNow`, `syncHolidays`, `syncEvents`, `syncNewsNow`, each minute (`tick`, `drivers/swg-source/main.ts`) | A rule | Works. A theme places nothing: by design |
| 3 to 5 | The entries in force | `lore`, `situation`, `voice.ts` | A rule, on each read | **How much is told depends on the kind, not on a rule the form states (G11, G12)**. Who and where it is for is held by the service (`scope`, #496) |
| 5 to 6 | What an agent read; a phase's character that offers a story | A turn of the runner: `chronicle`, `scene`, `story action=start`, `narrate`; `offers.ts` on a player's word and Yes | A model, or a person; a rule on a player's Yes | A playable story is started by a model or a person, or by rule when a player says the word of a phase's character that offers it and presses Yes (G5, #500, behind a switch that is off by default). The three templates are retired and archived (G9) |
| 4 and 6 to 7 | Quests, characters, a herald, the weather, the news | The game | Players | Works |
| 7 to 8 | `chronicle`, `scene`, `prop`, `answer`, `login` events | `gm.gm_chronicle`, `gm.gm_actor` (`dsrc/script/gm/gm_chronicle.java:80-90`, `gm_actor.java:50-150`), the tailer | A rule | Works |
| 8 to 9 | A story run's step; an attendance row; a ledger line | `storyrun.ts`; `events.ts`; the `complete` event in `gm.ts`; `storyFinished` (`arc-stories.ts`) | A rule | Works: a finished story the running phase names is a ledger line, and counts when the phase counts by its stories (#497). `arc action=count` stays for what only a person or an agent can judge |
| 9 to 10 | The run's phase; payouts; headlines; the outcome | `tickArcs`, `advanceArc`, `queuePayouts`, `payNow`, `report` | A rule | Works once a count is in |
| 10 to 3 | An outcome that another arc follows; next year's draft | `followersStarted`, the `follows` condition; `yearlyDrafts` | A rule, then a person approves the draft | Works for arcs written and armed before, and for a theme that follows an outcome |
| 10 to 5 | What happened here | `happenedHere` | A rule | Told only to a character that answers by itself, and of arcs only (G15) |
| 11 to 3 | A resource fact | `phaseOver` with `ResourceFacts` | A rule | **Only as a phase's end, and only resources (G8)** |
| 11 to 1 | A pattern's draft | `draftPatternsOnce` | A rule, then a person approves | Works |
| 12 | Nothing | Nothing | A person | **The end of an arc proposes nothing (G13)** |

## 9. Findings: what is wrong or missing today

| | Finding | Where it is seen |
|---|---|---|
| G1 | **Closed (#486): a theme has a time.** It is in force by its dates, its season each year, an event, an arc or a fact of the game, and a person switches it on and off without archiving it (4.2) | `standings` and `clockThemes`, `packages/core/themes.ts` |
| G2 | **Closed (#495): an event repeats and ends.** `schedule.repeat` brings its window back each year, and the clock sets a past event to `ended` (4.3) | `inForce`, `packages/core/when.ts`; `endOver`, `packages/core/when-clock.ts` |
| G3 | **Closed (#497): a phase may count by its stories.** With `countBy: "story"` each character's first finished story of the phase counts one, by rule, and `arc action=count` is refused for it; without, `count` is moved by an agent or a person as before | `storyFinished`, `packages/core/arc-stories.ts`; the `count` action in `gm.ts` |
| G4 | **Closed (#497): a phase names its playable stories.** `phases[].stories`, checked on save and on approval; a finished run of one is the ledger line `quest`, once for a character and story | `storyProblemsIn`, `storyFinished`, `packages/core/arc-stories.ts`; `finished` in `storyrun.ts` |
| G5 | **Closed (#500): a phase's character offers its story by rule.** `offers: {story, word}` on a phase's `npc`; the player's word opens the game's yes/no window, and their Yes starts it, held to who the arc is for, `forSelf` for a story that stages a fight, the reward table and the budgets (the arc's too, checked and promised in one step at the Yes) and the journal, behind the switch "Characters that offer stories". Otherwise a model or a person calls `story action=start` | `drivers/swg-source/offers.ts`, `packages/core/offers.ts` |
| G6 | **Closed (#496): who an entry is for is held by the service.** A theme, an event and an arc say their sides and levels in `scope`, and `situation` and an arc's ledger hold them (section 7). Left of it: an arc saved before with a line of `audience` keeps it, told as written, until a person takes it out | `fitsWho`, `notFor`, `packages/core/scope.ts`; `drivers/swg-source/who.ts`; `gm_bridge_player.java:1249-1254` |
| G7 | **A story's scene cannot name a cast entry.** A character written once is typed again as a creature and a name | `PLAN_FIELDS.cast`, `plan.ts` |
| G8 | **A fact of the game is a condition only as a phase's end, and only for resources.** The war score is pushed and never read back | `Condition`, `conditions.ts`; `gm_bridge.java:953` |
| G9 | **Closed (#482): the three templates are retired.** Every entry of them is archived and read only (store migration 46); the chooser offers seven kinds | 4.7 |
| G10 | **Closed (#494): a field in `data` that the kind does not have is refused**, for every kind, by name (section 3). Left of it: an entry saved before keeps such a field until a person takes it out, and the two fields the service writes (`seen`, `from`) are taken with any shape. The check and the placement of a cast entry read `data.mobile` (`worldRefs`, `packages/core/names.ts`; `putIn`, `drivers/swg-source/gm.ts`), and `data.creature` is refused with that name | `checkContent`, `packages/core/content.ts`; `tests/generated.test.ts` holds the tables to what a save takes |
| G11 | **Closed (#486, #482): a setting and a theme are told by one rule**: the summary with every `situation` on their planets, the whole text in `lore` and to a character that answers by itself, said on the form. A theme is told whether or not a setting applies there | 4.1, 4.2; `everyoneKnows` |
| G12 | **Closed (#482): the setting is in one place.** The configuration's line is told only while the lore has no approved setting for everywhere, and the Server lore page shows it as from the configuration | 4.1; `configSettingTold`, `packages/core/content.ts` |
| G13 | **The end of an arc proposes nothing.** What follows exists only if a person wrote and armed it before | No code |
| G14 | **Three things are called a story**: the lore's playable story, one character's story record, and a story's run | 4.6, 5.8, 5.9 |
| G15 | **What happened here knows arcs only**, and only characters that answer by themselves are told | `happenedHere` |

---

## 10. Decisions

Proposed. Each says what is decided, why, what it costs, and what it changes for a person who
writes lore. The owner's rules they are held to: enough structure to drive what the game can do, no
kind the game has no use for, the least change that does it, nothing added to the client or to the
game's database. Settled before this document and not reopened: a theme is not folded into a
setting; a setting is what is always true, a theme is what is true now and has a time (#486).

### D1. Seven kinds stay; the three templates go; nothing is added; no kind changes its name in the store

**Decided, and built (#482; 4.1, 4.7).**

| Today | Decision | Why |
|---|---|---|
| `setting` | Stays | What is always true. The game has no system for it and needs none: it is what every agent and every placed character is told |
| `theme` | Stays, and gets a time (D3, #486) | What is true now. Its time is what tells it from a setting |
| `event` | Stays | The one kind that switches the game's own holidays and counts a gathering |
| `cast` | Stays | Placed as a character by a world change and a herald; who a character that answers is |
| `place` | Stays | A point the game checked, found by name |
| `story` | Stays | The one kind the game plays from start to end with no model |
| `arc` | Stays, with its pattern inside it | Phases, world changes, the ledger, payouts, outcomes |
| `story_template`, `scene_template`, `chronicle_template` | **Go** (D4) | No field, nothing runs one, the game has no system for one |
| The configuration's one line `setting` | **Becomes the fallback only**: printed while the lore has no approved setting for everywhere, and shown on the Server lore page as "from the configuration" | One place for the setting (G12) |

- **Not merged: an event and an arc.** An event is a date the game itself can act on (a holiday, a
  gathering at a herald). An arc is a story in phases with a ledger. They share one vocabulary of
  time (D3), and an arc runs `during` an event when a holiday needs world changes.
- **Not lore, and they stay records**: a headline, a world change, a ledger line, a payout, a gift,
  an event's run and attendance, an arc's run and roadmap entry, a story's record and run. Nobody
  approves them one by one; each follows from the lore or from the game by a rule.
- **Nothing is missing as a kind.** What is missing is relations and fields: a time for a theme and
  a repeat for an event (D3), who an entry is for (D2), a phase's stories and what moves its count
  (D5). A season is not a kind: it is themes and arcs with the same time.
- **No kind is given a new name in the store.** The pages already say Setting, Theme, Server event,
  Character, Place, Playable story, Arc (`apps/web/src/lib/kinds.ts`); the store and the tools keep
  `cast` and `story`. A pattern is shown as its own card, "Arc pattern", and is stored as an arc.
- **Cost.** A store migration, on both backends, that archives every entry of the three template
  kinds; the store still reads them, so their words and versions are kept, and nothing new is
  saved with those kinds. Two words stay for one thing in two places (`cast` and Character, `story`
  and Playable story): the Glossary carries both. A server that leaned on the configuration's line
  beside its own settings reads one line fewer.
- **For a person writing lore.** The chooser offers seven kinds, each of which does something they
  can name. "Use this template" is gone; "Tell it again" (a copy) and an arc pattern are what is
  left, and they are the two that work.

### D2. One vocabulary for who and where: `scope`, with planets, sides and levels

**Decided, and built (#496; section 7).** Who and where an entry is for is one object, the `scope` every entry already has, with
three words, each a list the game can answer:

| Word | Field | Held to | The game's answer for a character |
|---|---|---|---|
| Where | `scope.planets` | This game's ground planets (as today) | `planet:` of the bridge's `situation` |
| Which side | `scope.sides` | `rebel`, `imperial`, `neutral` | `factions.getFaction` (`gm_bridge_player.java:1137-1144`); a character on leave counts as neutral |
| Which levels | `scope.levels` | `{min, max}`, 1 to 90 | `getLevel` (`gm_bridge_player.java:515-523`) |

Left out means everyone, everywhere, as today. `planets` is taken by the kinds that take it today.
`sides` and `levels` are taken by the three kinds that are for players at a time: a theme, an event
and an arc. An arc's free line `audience` is not offered any more; an arc that has one keeps it and
it is told as written until a person replaces it. A story keeps `for` and `level`: they say whose
story it is and what it may pay, not who may see it.

**Enforced by the service, not by a prompt** (principle 1): `situation` leaves out a theme, an
event or an arc the character is not for, as it leaves out another planet's today; `lore` says who
each line is for; `arc action=count` and `action=credit` refuse a character the arc is not for.

- **Why.** The service filters by planet and asks a model to judge the rest from a sentence (G6).
  The game reports side and level for every character on the same read that reports the planet.
- **Not taken now: profession.** The game reports it (`getSkillTemplate`), and an arc about a
  resource is for traders. It is left out until an arc needs it: a fourth word is one more list on
  every form, and an arc told to a character it does not suit harms nothing.
- **Cost.** No store migration: `scope` is JSON and gains two keys. `checkScope` takes them; the
  reads in `gm.ts` filter by them; the arc form's "who it is for" becomes two selects; the scope
  line of every list says them. A character whose side changes sees a different `situation` at the
  next read, with no notice.
- **For a person writing lore.** "Where it applies" becomes "Who and where": planets, sides, levels,
  each picked from a list. Nothing is typed.

### D3. One vocabulary for when: the entry's dates and one `schedule`, for a theme, an event and an arc

**Decided.** Time is written with the words an arc's schedule already has, in the same fields,
checked by one function and read by one clock. Six words:

| Word | Field | A theme | An event | An arc |
|---|---|---|---|---|
| From, until | `starts`, `ends` (the entry's own) | Both optional | `starts` needed | Both optional |
| Every year | `schedule.repeat: "yearly"` | Its window comes back by itself | Its window comes back by itself | Next year's draft is written and waits for a person, as today |
| During an event | `schedule.during` | In force exactly while the event is | Not taken | May start only then; `endsWithEvent` ends it with the event |
| With an arc | `schedule.with` (new) | In force while that arc runs | Not taken | Not taken |
| After an arc | `schedule.follows`, with `afterDays`, and `schedule.maxDays` | In force from the day that arc ended with one of the named outcomes, for `maxDays` | Not taken | May start then; ends after `maxDays` at the latest |
| Until a fact of the game | `until` (`kind: resource` today) | `schedule.until`: out of force when the fact is true | Not taken | A phase's `until`, as today |

An arc alone keeps the words that belong to something that starts once and can be missed:
`startBy`, `players`, `notWith`, `hold`.

**Built.** The words, the split check and the one answer (`packages/core/when.ts`), an event's
`repeat`, and the clock's `ended` for an event (#495, 4.3, section 7). A theme's save, its reads,
its switch, how many at once and its place on the Roadmap (#486, 4.2), which call them: no second
check and no second clock.

- **In force is computed, not stored**, for a theme and an event: approved, and its time has come.
  The clock writes one thing: `ended`, when an entry's time cannot come again (its `ends` has
  passed and it does not repeat), with a line in the activity. So the Server lore list stops showing a
  past event as approved (G2). An arc keeps `active` and `ended` as today, because it has a run.
- **Every year means two things, and the difference is deliberate.** A theme and an event that
  repeat were approved with that written on them: nothing is spent and nothing is placed that the
  approval did not cover, so they come back alone. An arc's dates, its followers and its budget
  move from year to year, so its next year is a draft a person approves.
- **A fact of the game is one list**, `Condition` in `conditions.ts`: `resource` (#172) and `war`,
  who holds a war region (#499, built), read by the service with bridge 9's `world action=gcw_status`
  from the raw score and cached for five minutes (`drivers/swg-source/warfacts.ts`). A fact added once
  serves a phase's end and a theme's time alike.
- **A person's switch is not part of when.** An arc has "on the roadmap" (armed, disarmed). #486
  gives a theme On and Off. They are the same idea on the same page: a person's yes for the clock.
  They do not share a table. A theme's switch is the record `theme_turn` (5.12), not a field of
  the entry, because a save of an approved entry is a new version.
- **Why.** Three kinds have a time and three ways of writing it (section 7), one of which reads
  nothing (G1) and one of which cannot repeat (G2).
- **Cost.** No store migration: `starts` and `ends` are columns and `schedule` is in `data`. The
  check of a schedule is split into the shared part and an arc's own. A theme's and an event's
  `data` is then read, so an unknown field in it is refused (D5). One function, `inForce`,
  is what the clock, `lore`, `situation` and the voice all call. The name `schedule` stays, though
  "when" would read better for a theme: a new name would be a migration of every arc for a word.
- **For a person writing lore.** One block, "When", with the same rows in the same order on the
  three forms, and under it one sentence of what it will do ("In force each year from 20 December
  to 6 January").

### D4. Template, pattern, copy: two of the three stay

**Decided, and built (#482; 4.7).**

| | What it is | Who fills it | Decision |
|---|---|---|---|
| **Copy** | An entry's words as a new draft with no dates: "Tell it again" (`POST /api/content/<id>/copy`). A yearly arc's next draft is the same thing with the dates moved (`nextYear`) | A person, by editing the draft | Stays, for every kind |
| **Pattern** | An arc whose words hold slots (`{type}`, `{class}`, `{planet}`, `{x}`, `{z}`, `{density}`), written once for every new resource type that fits | **A rule**, from a fact of the game; a person approves each draft | Stays, for an arc only, shown as its own card |
| **Template** | Words with the names left open | A person or a model, by reading it | **Goes** |

- **Why.** A template earns structure when a rule fills it: that is a pattern, and there is one.
  A template a person fills is a copy with more typing. A template a model reads is advice to an
  agent about how to tell a story, which is not a statement about the world and is not what a
  person approves lore for.
- **Not added: a story with slots.** A story is started by rule only when a phase's character
  offers it (G5), and that story is written for the phase already. A story with a slot for the
  phase's place is the next candidate, and it would be a pattern, not a fourth thing.
- **Cost.** An in-game agent that improvises loses `lore kind=story_template`; the storytelling
  skill's line about it changes to the approved playable stories, which it can read and start.
- **For a person writing lore.** To reuse something, copy it. To have the server write an arc for
  each new resource, write a pattern.

### D5. Enough structure, kind by kind

| Kind | Enough to drive the game? | What changes |
|---|---|---|
| `setting` | Yes: it is words | One rule for how much is told, said on the form: the summary with every `situation` on its planets, the whole text when `lore` is read and to a character that answers. An empty `data`: anything in it is refused |
| `theme` | Yes, since #486: it has a time | D3, built. A theme is told to a character that answers whether or not a setting applies (G11). An empty `data` but for its `schedule` and its two headlines |
| `event` | Nearly | `repeat` and an end by the clock (D3). An unknown field in `data` is refused. Not added: world changes of its own; decorations beyond the game's holiday are an arc `during` it |
| `cast` | Nearly | An unknown field in `data` is refused (G10). A story's scene may name a cast entry by `id`, as a world change does (G7) |
| `place` | Yes | Nothing. A step and a world change keep their own point: a story in play must not move because a place was edited. The form may fill a point from a place |
| `story` | Yes, for one character | A phase may name it (below) |
| `arc` | Yes, since #497 | A phase names the playable stories that belong to it (`stories`, checked ids); a completed run of one writes the ledger line `quest` by rule, and counts toward the phase when the phase says so (`countBy: "story"`), once for a character (G3, G4). `counts` and `arc action=count` stay for what only a person or an agent can judge. Who it is for is its `scope` (D2, built) |

**The loop after these.** A phase that names stories and counts by them turns by itself once an
agent or a person has started the stories: arrows 8 to 9 need no hand. What still needs a model or
a person is the start of a story, unless a character of the phase offers it (G5, #500): a player
says its word, and their Yes in the game's window starts it by rule. The checks of `story
action=start` (who the arc is for, the budgets, the reward table, a protected character) do nothing
when the service itself starts a story: it runs inside `asService`, so the offer makes its own
(`decide` in `packages/core/offers.ts`, `overFor` in `packages/core/gifts.ts`), before the window
and again on Yes ([game-master.md](game-master.md#a-character-that-offers-a-phases-story-500)).

**Named and not changed.** Three rewards have three shapes (a phase's, a quest's, an event's
token): each is paid by a different path under a different limit, and one check already values
them all (`creditValue`, `packages/core/budget.ts`). Three things are called a story (G14): this
document's words for them, playable story, story record and story run, are what the pages should
say; no table changes its name. The end of an arc proposes nothing (G13): the Writer can be asked,
and nothing asks it.

### D6. The game's own systems that the content does not drive yet: where each sits in the model

Six systems of the game have a plan in an issue (#404 tracks them) and no place in the model yet.
Each sits in an entity the model already has. **None is a new kind of lore and none is a new
record.** Two add a value to a list the model has (one of them with a field of its own), one adds
two fields to a kind, one adds a setting, two add nothing to the lore.

| Game system | Issue | It belongs to | It adds | Who sees it, and what |
|---|---|---|---|---|
| A theater: a set piece of many objects from one table | #398 | **A world change** of a phase (4.10, 5.3), and the tool `world` by hand | The value `theater` of a world change's `kind`, and one field `theater` (the table's name) | Everyone who passes the point while the phase runs |
| A treasure map: an item whose own scripts run a hunt | #400 | **A reward**: of a phase (paid to its ledger) and of a playable story's quest | The value `treasure_map` of a reward's `kind`, with no `name` | The character paid: a map in the inventory, then the game's hunt |
| The NPC conversation window | #397 | **A cast entry**: how it speaks when a world change or a herald places it | Two fields of `cast`: `data.greeting` and `data.topics` | A player who picks Converse on that character |
| The countdown bar | #396 | **A phase's end**, shown: the time a phase with `days` already has | Nothing in the lore. One server setting | The characters of the phase's ledger who are online in its last hour |
| The terminal calls out a new edition | #395 | **A headline's edition** (5.7) | Nothing in the lore. One stamp the service sends with the edition | Players who pass a NewsNet terminal |
| The edition across a restart | #394 | **A headline's edition** (5.7) | Nothing in the lore or the store | Players who read a NewsNet terminal |

Read as the model reads them, they are four things:

- **What a phase puts into the world or pays out.** A set piece is placed, a treasure map is given.
  A set piece stands at the phase's point for everyone; a map picks its own planet and point and
  belongs to one character. So one is a world change and the other a reward, and neither is a
  place.
- **How a cast entry speaks.** The window is the cast entry's voice in the game's own window. It
  is written once, in the entry, and goes wherever the entry is placed.
- **How a time the model has is shown.** The bar shows the end of a phase. It holds no time of its
  own: the one vocabulary of when (D3) gains no word for it.
- **The headline's edition.** When it is new, and what is left of it when the game master is off.

#### A set piece (#398)

1. **The system.** The engine places every object of a table under one hidden master object, and
   destroying the master destroys them all (`createTheater` at a point, `dsrc/script/base_class.java:6816-6817`;
   `src/engine/server/library/serverGame/src/shared/object/IntangibleObject.cpp:356-382`). The
   game's event perk deeds place 24 such tables, a crashed X-wing, a graveyard, a stage
   (`dsrc/datatables/event_perk/perk_data.tab:36-96`; `createTheater(spawn, here, script,
   TLT_none)` at `dsrc/script/systems/event_perk/event_perk_deed.java:206`). The camps that
   `library/theater.java` builds are a different system, reached already through a lair type whose
   name holds `theater` (`dsrc/script/systems/npc_lair/npc_lair.java:33-44`).
2. **Where it belongs: a world change**, because its life is a world change's (5.3): a phase wants
   it while it runs, the bridge places it at a point, the service puts it back after a restart and
   takes it out when the phase ends. Not a place: a place drives nothing (4.5). Not a step of a
   playable story: a step stages for one character, and a set piece stands for everyone who
   passes.
3. **What it adds.** In the table "A world change": `kind` takes `theater`; a new field `theater`,
   the table's name under `datatables/theater/event_perk/`, with the shape of `lair`; it takes
   `planet`, `x`, `z` and `onMap`, and not `yaw` (no overload of the native takes a heading,
   `base_class.java:6769-6918`).
   The name is looked up on save as a lair type is (`draftRefs`, section 6), against a catalog
   kind `theater` that lists only the tables the spike showed standing on the ground.
4. **The game master off, and a restart.** The master and every object are made unsaved
   (`ServerWorld::createNewObject(..., 0, false)`,
   `src/engine/server/library/serverScript/src/shared/ScriptMethodsObjectCreate.cpp:294` and
   `IntangibleObject.cpp:238`), so the zone's next restart clears it. Until then it stands, as scenery,
   as an `object` world change does today. The service puts it back after a restart of the game,
   like every world change.
5. **Proven, and the spike.** Read only. **The plan and the model disagree on one point**: the plan
   keeps the list of tables that may be placed in the bridge's Java. Decided: the list is the
   catalog's, so the service refuses on save with the names it has, and the bridge still refuses
   any table outside its folder. The reason is principle 1 (the service decides) and one place for
   the list. The spike must show that a set piece placed from the console handler stands on the
   ground. The master is made at height 0 (`ScriptMethodsObjectCreate.cpp:293`), and only an object
   whose shared template snaps to the terrain is lifted onto it
   (`src/engine/server/library/serverGame/src/shared/object/ServerObject.cpp:1359`); static objects
   do not (`swgsource-dsrc/sku.0/sys.shared/compiled/game/object/static/base/shared_static_base.tpf:16`),
   so a graveyard or a fire pit may sit below the ground. The spike measures each object's height,
   and that `world remove` takes every object with the master.

#### A treasure map (#400)

1. **The system.** Nine items, `item_treasure_map_1_10` to `item_treasure_map_81_90`. The map picks
   its own planet, gives the waypoint on that planet only, brings the guards and the chest, and
   cleans up after 1000 seconds (`dsrc/script/systems/treasure_map/base/treasure_map.java:912-948`,
   `:311-314`; `dummy_treasure_drum.java:33`, `treasure_drum.java:13`, `treasure_guard.java:29`). The
   game gives one with `static_item.createNewItemFunction` (`dsrc/script/library/loot.java:2308`),
   the call `grant kind=static_item` makes (`dsrc/script/gm/gm_bridge_player.java:311`).
2. **Where it belongs: a reward**, because what the service does with it is pay it: through
   `grant`, recorded as a gift, held to the reward table and the budgets (5.5). Not a world change:
   the map chooses its planet and its point, so it cannot stand at a phase's place. Not a step: the
   game reports nothing of the hunt (no script of ours is on the map), so no step can wait for it
   and no phase can count it.
3. **What it adds.** In the tables "A reward" (a phase's) and `reward` (a playable story's quest):
   `kind` takes `treasure_map`, with no `name` and no `count`. **The service picks the tier when it
   pays**, from the character's level, by the game's own rule (`getPlayerTreasureMapString`,
   `loot.java:2319`). A character below level 5 is paid nothing for it, and the gift is `dropped`
   with that reason: the map cannot place its guards below level 5
   (`treasure_map.java:874-879`). A `static_item` reward that names `item_treasure_map_…` is
   refused on save with a sentence that says to use `treasure_map`. A map is valued as any item
   (`ITEM_VALUE`, `packages/core/budget.ts`).
4. **The plan and the model disagree.** The plan has an agent pick the tier, told by a guide.
   Decided: the service picks it. The reason is principle 1: a rule a prompt states is advice, and
   a map of the wrong tier sends a character to guards it cannot fight. The tool `grant` keeps
   `kind=static_item` for a map an agent gives by hand, as built in 0.54.0.
5. **The game master off, and a restart.** The map is an ordinary item, saved with the character.
   The hunt runs on the game's own scripts and cleans up after itself. One gap is the game's, not
   ours: a chest left unopened by an owner who is offline at its 1000 seconds is never removed
   (`dummy_treasure_drum.java:124-128`).
6. **Proven, and what is left.** Seen on a test stack (0.54.0, #400): `grant` gives a whole map
   (its levels, its guard, its planet, its row of the game's table), `undo` removes it, and the bare
   template is refused. Not seen: the hunt. It needs a player who uses the map and travels; it is
   not a spike, and no change waits for it but the reward value above.

#### The conversation window (#397)

1. **The system.** A conversable NPC opens the game's window with a greeting and answer buttons
   (`npcStartConversation`, `dsrc/script/base_class.java:13379`). The script learns which button
   was picked by its string id only, never its text or index
   (`src/engine/server/library/serverGame/src/shared/object/TangibleObject_Conversation.cpp:372-390`),
   so each button needs a string of its own; the game tells its own buttons apart the same way
   (`dsrc/script/npc/skillteacher/dance_advancement_trainer.java:47-85`). The NPC's line is also
   spoken in spatial chat to those around
   (`src/engine/server/library/serverGame/src/shared/core/NpcConversation.cpp:142-143`).
2. **Where it belongs: a cast entry**, because it is how that character speaks, and a character
   is written once (4.4). Not a world change: the same character placed by two phases says the
   same things. Not the voice: a character that answers by itself speaks in spatial chat from a
   model's line, and the window's buttons must be loaded before the player picks one
   (`TangibleObject_Conversation.cpp:390`): no model is asked in between.
3. **What it adds.** Two fields of `cast` in `KIND_DATA_FIELDS`: `data.greeting`, one line of up to
   400 characters; `data.topics`, up to 4 of `{label, line}`, a label of up to 80 characters and a
   line of up to 400. They reach the game when a world change or a herald names the entry (`cast`,
   section 6): the bridge's `world` verb hands them to the placed character. A world change with
   `mobile` and no `cast` has no window. A playable story's scene reaches it once its cast can name
   a cast entry (#498).
4. **The plan and the model disagree.** The plan has the voice write the topics from the entry's
   `knows` when the character is placed. Decided: a person writes them, in the entry, and approves
   them with it. The reason is principle 2 of AGENTS.md (content is approved before it reaches the
   game) and principle 3 of #404: the topics stay on the character when the game master is off, so
   what stays must be what a person approved. A character that answers by itself may still add a
   live line in the open window (the plan's `talk_line`); that is the voice, as today.
5. **What a player sees.** Converse on the character's menu; the window with the greeting, the
   topics and Goodbye; each topic's line as the character's answer.
6. **The game master off, and a restart.** The topics are on the character and go with it: a
   character placed by a world change stays until its zone restarts (5.3), with its window. The
   bound is the character's own, which the model already accepts. After a restart of the game the
   service places it again with its topics.
7. **Proven, and the spike.** Read only. The spike, on the test client: does the window draw our
   text, carried as the one parameter of a string the game already has, for the greeting and for
   each button (the five such strings were found in the server's tables by the plan; the client's
   copy is *unverified*). If it shows string ids, the window cannot be used without a client
   change, and these two fields are not added.

#### The countdown bar (#396)

1. **The system.** A window that counts from "current, total", up to 86,400 seconds
   (`dsrc/script/library/sui.java:58-67`, `countdownTimerSUI` at `:202`). The game's one use of
   the plain bar is the 15 seconds before a clone, closed by the server
   (`dsrc/script/player/base/base_player.java:3336`, `:3369`). The engine deletes a player's
   windows at logout (`ServerUIManager::onPlayerLogout`,
   `src/engine/server/library/serverGame/src/shared/core/ServerUIManager.cpp:61`).
2. **Where it belongs: the end of a phase, shown.** It is not a time: it shows one the model
   already holds. Of the times the model has, only a phase that ends by `days` has an end the
   service knows in advance; one that ends by `count` or `until` does not. A playable story's step
   has no time (`drivers/swg-source/storyrun.ts` keeps a scene's cast for `SCENE_MINUTES`, which is
   not the player's deadline). So the bar shows **the last hour of a phase that ends by `days`**, to the characters
   of its ledger who are online, and again at login in that hour with the time already gone. It
   closes when the phase ends, by whatever ends it first.
3. **What it adds.** No field. One setting of the server's arcs, off by default (principle 8 of
   AGENTS.md): the phase's last hour is shown. Not a field of the phase: how a phase is shown is
   the server's choice, as its news is, and an arc written for one server reads the same on
   another.
4. **The plan and the model disagree.** The plan starts with a timed story step. Decided: no story
   step has a time, and a time for a step is a word of D3 that this decision does not add: a quest
   cannot fail or branch on a clock (a quest cannot branch,
   [note](../knowledge/a-quest-cannot-branch.md)), so a step's time is its own design. The phase's
   last hour is the one time there is. The plan's cap of one hour stays.
5. **The game master off, and a restart.** The client does not close the bar at zero: it stays,
   empty, until the server closes it (seen, point 6). So the script that opens the bar also sends
   itself a message for the bar's end and closes it then (the plan's `messageTo`), in the game, with
   no service needed; a bar also goes at logout, and nothing is saved. With the service off the
   phase does not end, so a bar may end on nothing for up to an hour: the cap is the only bound.
   After a restart of the service, the end is read from the run (5.1) and shown again.
6. **Proven, and the spike.** Seen on a test stack through `eval`, with a client looking
   (2026-12-18, [the note](../knowledge/the-countdown-bar-takes-our-text.md)): the bar draws our own
   prompt followed by the seconds left ("Hold the pass until the convoy is through: 589"), counts by
   itself, takes a time already gone (an hour's bar opened half empty at 1800), **draws no title**,
   **stays at zero until the server closes it**, and a second bar covers the first. The number is
   plain seconds also for an hour, so the prompt says what it counts. Still open: a logout, a
   planet change, and the game's own short bar while ours is open.

#### The headline's edition: a new one, and what is left of it (#395, #394)

The edition is the newest 6 headlines of a planet (5.7). Both issues are about it, and neither
adds a field to a headline.

1. **When an edition is new (#395).** The game's terminal means to call out and never does: its
   timer names `barkForAttention` and its handler is `factionBaseUnitRefund`
   (`dsrc/script/systems/gcw/newsnet_terminal.java:125-136`). Its call through `chat.chat` would
   also likely be dropped: only a creature has a command queue
   (`src/engine/server/library/serverGame/src/shared/object/CreatureObject.cpp:767`,
   `TangibleObject.cpp:5797`; *unverified* that no other object adds one). The game's own terminals
   show fly text (`dsrc/script/theme_park/warren/cell_terminal.java:68`). So `gm_news` shows the
   game's line `gcw:newsnet_extra` as fly text, once for each edition at each terminal, when a
   player comes near.
   - **New means a new headline**, not a changed text. The edition changes too when a headline
     expires, and it is sent again every ten minutes. Decided: the service sends with the edition
     the time its newest headline was published, and the terminal calls out when that stamp is
     newer than the one it last called out for. It costs one optional field of the verb `news`.
     The plan compares the text; that would call out for a headline that left.
   - **Once for each terminal**, as the plan says, and not for each player: the fly text is seen by
     everyone near, so one call for each player would repeat it for all of them.
2. **What is left when the game master is off (#394).** The owner's direction (2026-12-17): the
   terminals go back to the game's own headline. Decided, as the plan's verdict: the edition is
   kept in memory and sent again, and nothing is saved on the planet. The service clears it
   **by the planet's state, not by what it remembers sending**: when it stops, on every planet that
   is up; when a planet is switched off (`zones:off`); and once when it starts, on every planet
   that is up and has no edition in force. A crash leaves the edition until its zone restarts, and
   that is the one bound left.
   - **The plan and the model disagree.** The plan's first follow-up clears what `newsSent` holds.
     It lives in memory (`newsSent`, `drivers/swg-source/gm.ts`), so after a crash it is empty and
     an expired edition is never cleared. Decided: by planet state, as above.
3. **What a player sees.** An "extra" over a terminal when there is a new headline; the edition when
   they read it; the game's war headline when there is none, at once after the game master stops.
4. **Across a restart.** Of the game: the edition and each terminal's stamp are gone; the service
   sends the edition within a minute of the zone being up, and each terminal calls out once more
   for it. Of the service: nothing is lost; the edition is built again from the store.
5. **Proven, and the spike.** Today's resend is code (`syncNewsNow`, `gm.ts`). The spike for #395:
   that the client has `gcw:newsnet_extra` and shows it over a terminal. For #394 no spike: a
   check on a test stack that a stop and a planet switched off bring back the game's headline,
   and that a container's stop reaches the service as `SIGTERM` (*unverified*).

- **Why one decision for six.** Each is decided by the same test: which entity's life is its life.
  Nothing new is needed because the model already has a place for something placed, something
  paid, a character's words, a time, and the news.
- **Cost.** Two values in two lists (`ARC_REWARD_KINDS` and `PLAN_REWARD_KINDS` take
  `treasure_map`; a world change's `kind` takes `theater`), three fields (`theater` of a world
  change, `greeting` and `topics` of `cast`, in `KIND_DATA_FIELDS`), one setting, and one optional
  field of the verb `news`. No store migration. Each waits for its spike, except the reward value
  and the clearing of the edition, which need none.
- **For a person writing lore.** A phase's world change offers "a set piece"; a reward offers "a
  treasure map at the character's level"; a character has "what they say when spoken to", a
  greeting and up to four topics. The rest is not theirs to write.

## 11. The changes the design needs

In the order to take them. Each is an issue of `magaoidh-swg/swg-gamemaster`; none changes the
client or the game's database.

| | Issue | Change | Decision | Closes | Before or after |
|---|---|---|---|---|---|
| 1 | #494 | An unknown field in `data` is refused for every kind. **Built** (section 3) | D5 | G10 | First: it is small, and every later change adds its fields to `KIND_DATA_FIELDS`, or a save refuses them |
| 2 | #495 | One check and one "in force" for the time of a theme, an event and an arc; an event repeats each year and ends by the clock. **Built** (4.3, 5.6, section 7) | D3 | G2, half of G1 | After 1. Before 3 |
| 3 | #486 | A theme's time, its switch, how many at once, what is told, the Roadmap rows. **Built** (4.2, 5.12) | D3 | G1 | After 2 |
| 4 | #496 | Who and where: `scope` takes sides and levels; the service filters by them; an arc's `audience` is not offered any more. **Built** (section 7) | D2 | G6 | After 1. Beside 2 and 3 |
| 5 | #482 | The three templates go; one rule for how much of a setting and a theme is told; the configuration's line is the fallback; no kind changes its name. **Built** (4.1, 4.2, 4.7; store migration 46) | D1, D4, D5 | G9, G11, G12 | After 3, so that a theme has its time before the form says what tells it from a setting |
| 6 | #497 | A phase names its playable stories and counts by them. **Built** (4.10, 5.4, section 6) | D5 | G3, G4 | After 4: a story started for a phase is checked against who the arc is for |
| 7 | #498 | A story's scene names a cast entry | D5 | G7 | Any time after 1 |
| 8 | #499 | A fact of the game: who holds a war region, as a condition. **Built** (a phase's and a theme's `until` of kind `war`, read by the service every five minutes; game-master.md, "A fact of the game: who holds a war region") | D3 | G8 | After 2 |
| 9 | #500 | A phase's character offers a playable story to whoever says its word; the player's Yes starts it. **Built** (G5), behind a switch that is off by default | D5 | G5 | After 6. The study decided who may be handed a quest unasked: only on their own Yes |
| 10 | #394 | The edition is cleared by the planet's state: when the service stops, when a planet is switched off, once when it starts | D6 | | Any time: the service only |
| 11 | #400 | A reward of kind `treasure_map`, its tier chosen from the character's level when it is paid | D6 | | After 1. The hunt itself is seen when a player plays one |
| 12 | #395 | The terminal calls out a new headline, by a stamp the service sends with the edition | D6 | | After 10, so that no edition is left to call out for when the game master is off. After its spike |
| 13 | #398 | A world change of kind `theater` | D6 | | After its spike, which decides which tables the catalog lists |
| 14 | #397 | A cast entry's greeting and topics, in the game's conversation window | D6 | | After its spike. A scene uses it once 7 is built |
| 15 | #396 | The last hour of a phase that ends by `days`, as the game's countdown bar, behind a setting. **Built** (`arcPhaseBar`, off by default; game-master.md, "The bar of a phase's last hour") | D6 | | After its spike |

## 12. Not verified

- **In a running game.** Nothing in this document was run: no stack was started for it. What a
  player sees is read from the scripts' own calls and from the design document's records of what
  was seen (`docs/design/game-master.md`, section 10).
- **The game's line numbers** are of the two commits named at the top. A fork's later commit moves
  them; the function named beside each stands.
- **`src/game/server/database/schema/players.tab`** was read for the column `station_id`; that the
  deployed game's database has it is taken from
  [the note](../knowledge/a-characters-account-is-in-players.md).
- **The war score decays and is saved**: from the bridge's own comment (`gm_bridge.java:851-853`);
  the engine's code for it was not read.
- **What the Server lore page offers for `active`** on a kind other than an arc was not read: the route
  takes any of the five states for any kind.
- **A character already standing when its cast entry is archived** stays until its zone restarts:
  read from `syncWorldNow` and `putIn`, which check the entry only when placing. Not tried.
- **A chronicle's own experience** on completion: from
  [the note](../knowledge/a-completed-chronicle-always-pays-experience.md), not read again.
- **The deployed servers' lore** (2 entries in all, no setting, theme or template) is from #482,
  read on 2026-12-18; it was not read again.
- **D6, what each spike must still show.** Every fact of D6 was read in the game's sources; none
  of the six systems was seen as D6 uses it, but a treasure map given by `grant`. *Unverified*,
  each with what answers it:

  | Unverified | Answered by |
  |---|---|
  | A set piece of static scenery only (`graveyard`, `fire_pit`), one on a slope, and one placed from the console handler stand on the ground; what a client draws. (Seen on a test stack, 2026-12-18: `crashed_xwing` placed from a script with no self stood at the ground's height with its effects above it, nothing saved, and all five objects went with the master: [the note](../knowledge/a-theater-is-made-at-height-zero.md)) | The rest of the spike of #398: the other tables' heights on the server, and a screenshot |
  | The treasure hunt after the map is used: the waypoint, the guards, the chest, the loot, and the map's own texts in the client | A player who uses a map given by `grant` (#400) |
  | The conversation window draws our text, carried as the one parameter of a string the game has, for the greeting and each button; the client has those strings; the picked button is not echoed as the player's own speech | The spike of #397, with a second character near |
  | The countdown bar across a logout and a planet change, and with the game's own short bar open. (Seen on a test stack, 2026-12-18: it draws our prompt and the seconds left, counts by itself, takes an elapsed time, draws no title, **stays at zero until the server closes it**, and a second bar covers the first: [the note](../knowledge/the-countdown-bar-takes-our-text.md)) | The rest of the spike of #396 |
  | The client shows `gcw:newsnet_extra` as fly text over a NewsNet terminal. (Seen on a test stack, 2026-12-18: the server reads the string as "EXTRA! EXTRA!"; `chat.chat` from a terminal 3 m from a test character put nothing in its chat and no bubble on the screen; the fly text was called and not caught in a picture, so it is still open) | The spike of #395, with a camera that stands still |
  | A container's stop reaches the service as `SIGTERM`, so it can clear the editions | A check of #394 on a test stack |

## 13. Where the state of this model lives

| Question | Answer |
|---|---|
| Where is the lore kept? | The store, table `content`, every version in `content_history` |
| Where are the records kept? | The store: `arc_run`, `arc_log`, `arc_schedule`, `world_change`, `participation`, `payout`, `gift`, `event_run`, `attendance`, `theme_turn`, `news`, `story`, and the key-value rows of a story's run |
| What survives a restart of the service? | All of it. What was due meanwhile is done at the first tick, late, or missed if its window closed. Whether an event is in force is computed from its dates on each read: an event that ended meanwhile is set to `ended` at the first tick, its holiday stopped and its attendance closed at its end. So is a theme: what turned while the service was down is one line each at the first tick, and its switch is kept |
| What survives a restart of the game? | Everything in the store. In the game: quests in journals, waypoints, the war score, the login message. Everything placed, the weather, the holiday list, the NewsNet editions and the map entries are put back by the service within a minute of the game being up ([nothing placed is saved](../knowledge/nothing-placed-is-saved.md)) |
| What is in the client or the game's database? | Nothing of ours |
| What would the decisions add to the store? | One migration, for the three template kinds (D1): store migration 46, built (4.7). Everything else is a field in `data` or `scope`, which are JSON; D6 adds fields and values and no table. Not counted here: where #486 keeps a theme's switch and the turn the clock last saw, the record `theme_turn` of that issue's own (store migration 45; 5.12), as an event's run is (5.6) |

The whole design, with every lifecycle in full, is [game-master.md](game-master.md); this document
is its model of the content. The same model drawn against the game's systems is in
[the game map](../game-map/README.md), section 7.
