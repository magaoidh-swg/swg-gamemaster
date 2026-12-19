# A ruleset for the server, and four agents

> Since issue #511 the profiles are by the kind of server: Official, Personal, Testing and Custom.
> Relaxed and Developer, named below, are gone with no upgrade, and a protected character is guarded
> against others only. The current design is
> [the ruleset](../design/game-master.md#what-the-server-allows-at-all-the-ruleset).

The decision document of issue #321, written before any code. The owner agreed on 2026-12-17 that
two things mixed under the word "mode" are separated: what this **server** allows at all (a
**ruleset**: Official, Relaxed or Custom), and which **job** an agent does (four **agents**:
Support, Game Master, Sandbox, Writer). This document says what each ruleset switches and where the
service holds it, what each agent is, how the two kinds of in-game content and the one between them
work before and after, how a running server is upgraded with nothing lost, which pages go, the
answers to the open questions, and the order of building. Issues #322 to #335 build it; section 15
links each to its section.

Read on `main` at the commit of #318 (after release 0.42.0), on 2026-12-17: the issues #321 to #335
with their comments, [AGENTS.md](../../AGENTS.md), [the design document](../design/game-master.md),
[agents-review.md](agents-review.md), [agents-inside.md](agents-inside.md), the three gap analyses,
and the code each names. Section 16 says which mechanisms were confirmed in code and which were
not. A claim not confirmed in a file is marked *unverified*.

Where an issue conflicts with another, with a principle of [AGENTS.md](../../AGENTS.md) section 2,
or with what is built, section 12 says so and proposes the resolution. Answers that are the owner's
to confirm are marked **(owner to confirm)**.

## 1. In short

1. **A ruleset is one choice for the whole server**, kept in the store and read by the service on
   every call: an agent's, a person's in the web application, a program's over MCP. Official gives
   nobody what they did not earn, the people who run the server included. Relaxed lets anyone ask
   for anything. Custom sets each switch. Every switch is code in the service (section 4); none is
   a sentence in a prompt.
2. **Four agents**, one for each job an MMO has behind the scenes: **Support** (customer service),
   **Game Master** (the event team and the storyteller; the narrator is folded in as a setting of
   its name), **Sandbox** (do what the asker asks, for the asker; who may ask is the ruleset's), and
   **Writer** (drafts in the web application, never reachable from the game). Reviewing feedback is
   a button. QA and the developer are two kinds of key for a coding agent.
3. **The ids stay.** `support`, `gamemaster`, `staff`, `author`, `reviewer`, `narrator`, `qa` and
   `developer` remain the role ids in tokens, the activity log, the approvals, the gifts, the turns
   and the names. Only the pages change their words. The word "mode" leaves every page.
4. **A running server changes nothing by upgrading.** It gets the ruleset **Custom, as before**:
   every switch set to what it does today. Its names keep working, except a name bound to the
   Writer in game, which is switched off and named in the upgrade notes. Choosing Official or
   Relaxed is a person's act on the Rules page.
5. **Two corrections to the issues** matter most (section 12): a token set for the narrator must
   not start opening the whole Game Master, and the Official ruleset leaves a hole the issues do not
   close: a test character is exempt from every rule, so the test list itself must be held.

## 2. The words

| Word | Means | Seen on |
|---|---|---|
| **Ruleset** | What this server allows at all, for everyone: Official, Relaxed or Custom | The Rules page, the first-run setup, the activity log of a refusal |
| **Switch** | One rule of a ruleset, set by Official and Relaxed, chosen one by one under Custom | The Rules page |
| **Agent** | A job, with its tools, its limits, what waits for a person and who it may act on | The Agents page |
| **Name** | What a player types after `/tell` to reach an agent in game | The agent's tab on the Agents page |
| **Lore** | What this server says is true in its own world: setting, themes, characters, places, stories, arcs. Approved lore is what agents are told; a draft is a draft | The Server lore page and every page that cites it (#331) |
| **Event** | Something run at a place for a time, without an arc, whose attendance is recorded (#325) | Events and arcs |
| **Rehearsal** | A draft story played for one team or test character, with nothing paid and nothing kept (#334) | A draft's page |
| **Tester key**, **Developer key** | The two keys a coding agent connects with (#332) | Connect a coding agent |

**What keeps the old word.** The role ids above, the token variables (`SWG_MCP_TOKEN_<ID>`), the
setting keys (`mode.policy.<id>`, `mode.testCharacters`, `autonomy.paused.<id>`), the store's
columns that name a role (`name.mode`, `tool_call.role`, `approval.role`, `turn.mode`,
`agent.role`, `agent.defined`), the code's types (`Role`, `RoleBook`, `modes.ts`) and the word
`canon` as a kind and a table name. A page never shows them; a reader of the code still finds them
under the names [AGENTS.md](../../AGENTS.md) uses.

### 2.1 The jobs of an MMO, and the agents

| MMO job | Role id | Agent | Where it works | Why |
|---|---|---|---|---|
| Customer service: a stuck player, a bugged quest, a lost quest item | `support` | **Support**, as built | In game, a name for everyone | It is already the job: a ticket, verified by reading, a plan a person approves. Nothing in it changes |
| Event team and storyteller: events, quests, arcs, the news, the characters that answer players | `gamemaster`, `narrator` | **Game Master**; the narrator is a setting of its name (#326) | In game | One storyteller is easier to understand than two. The narrator's one property worth keeping, "words only", is a choice of what a tell to the name may start, held by the service (section 5.2) |
| None ("give me", "teleport me") | `staff` | **Sandbox** (#324) | In game | It is the same job on a five-friends server and for a team: do what the asker asks, for the asker. Who may ask is a rule of the server, not a second agent |
| Content writer: lore, stories, arcs, the roadmap, as drafts | `author` | **Writer**, in the web application only (#327) | Making content | A writer works where the drafts are. In game it ran on the cheap model of the job that answers players, so the same request got a weaker writer there |
| Improving the agents from feedback | `reviewer` | Not an agent on the list: the **Review feedback** button (#327) | Making content | An owner thinks of it as a step of reading feedback, not as someone to talk to. Its permissions stay in code: it reads players' words and its drafts change prompts |
| QA and developers | `qa`, `developer` | Not agents: a **Tester key** and a **Developer key** on **Connect a coding agent** (#332) | Outside, over MCP | They are programs the owner runs, not anyone a player talks to. Putting them beside Support made the key that opens code sit one click from the rest |

**"Game Master" is the title.** It is what MMOs call the staff who run events and help players,
and it is not tied to fantasy. The name players write to in game stays the owner's choice
(section 13, question 1).

## 3. Layers and technology

Nothing new is added to the stack. The ruleset is a few rows of the store's `setting` table, read by
a pure module beside the routing, and asked by the places that already hold each boundary.

```mermaid
flowchart TB
    subgraph people["People"]
        owner["Owner<br/>browser"]
        player["Player<br/>in game"]
        coder["Coding agent<br/>Tester or Developer key"]
    end
    subgraph web["Web application"]
        rules["Rules page<br/>the ruleset and its switches"]
        team["Agents page<br/>four agents, their names, models, prompts"]
        connect["Connect a coding agent<br/>keys"]
        records["Records<br/>given, audit, activity"]
    end
    subgraph service["Game master service"]
        api["Data API<br/>asks the password again to loosen"]
        ruleset["ruleset.ts<br/>pure: the switches as they stand"]
        route["route.ts<br/>routeTell, checkName"]
        roles["roles.ts<br/>refusal, roleView"]
        gifts["gifts.ts<br/>holdToBudget"]
        storyrun["storyrun.ts<br/>runs and rehearsals"]
        mcp["mcp.ts<br/>keys and views"]
    end
    store[("Store<br/>setting rows, names, agents, gifts")]
    subgraph studio["Studio service"]
        runner["Runner<br/>a model for each agent"]
        voice["Voice<br/>what a character knows"]
    end
    owner --> rules & team & connect & records
    rules & team & connect & records --> api
    api --> store
    player -- "a tell" --> route
    coder --> mcp
    route & roles & gifts & storyrun & mcp --> ruleset
    ruleset --> store
    route --> runner
    runner -- "a turn's token" --> mcp --> roles --> gifts
    storyrun --> voice
```

| Choice | Taken | Why | Not taken, and why not |
|---|---|---|---|
| Where the ruleset is kept | Rows of the store's `setting` table: `ruleset` and, under Custom, `ruleset.<switch>`, each with who saved it and when | The pattern the approval policies already use (`policyNow` in `packages/core/modes.ts`): read per call, shared by every process, kept across a restart, changed on a page | The settings file alone: it needs a restart and cannot be set by an owner on a page. It stays the fallback, as for a policy, so an open deployment (no password) can set it |
| Where it is decided | A new pure module `packages/core/ruleset.ts`: the switches, what Official and Relaxed set, and the sentence each refusal says. No I/O, unit tested like `route.ts` | One place says what a switch means; the places that hold a boundary ask it | A check in each driver: two copies of the same rule |
| Where it is enforced | In the function that already holds each boundary (section 4.2): `routeTell` and `checkName`, `refusal`, `holdToBudget`, `policyRead`, the story runner | Principle 1: the service decides. Each switch then holds for an agent, a person and a program alike | A line in the agents' prompts: advice, not a rule |
| Who may change it | A person on the Rules page. Loosening asks for the password again (`packages/web/again.ts`); no tool offers it to an agent | Changing it can open the server to every player's requests | An agent's tool: it would let a model loosen its own rules |
| A model for each agent | Rows of the Studio service's `studio.job` table under the key `agent:<role id>`, falling back to the job "Answering a player in game" | `job` is a text key (Studio migration 2), the keys are already there and encrypted, and the runner already reads it per turn | A column on the names: a model belongs to the agent, and the Studio service, not the service, holds models and keys |
| Events and attendance | Two tables of the store, and the existing `payout` table for the token | Payouts are held until login and unique per character already | A new payout path |
| Rehearsal | A field of the story's run (`RunState`, kept as JSON in the store's key-value rows by `storyrun.ts`) | No migration; the run is already where every step's decision is made | A second runner |
| The audit report | A read-only reader in the driver; no table | It reports what the game and the service already recorded | A copy of the game's logs in the store |

## 4. The ruleset

### 4.1 What it is

- **One value for the server**: `official`, `relaxed` or `custom`. Under `custom`, a value for each
  switch, each starting from the ruleset it was made from. (Issue #426 made the profiles four: what
  this document calls Relaxed, every switch at its loosest, is named Developer in the product, and
  Relaxed is a profile between the two. The values of each are in
  [the design](../design/game-master.md#what-the-server-allows-at-all-the-ruleset).)
- **Read on every call** from the store, like a mode's policy. When the store cannot be read, the
  strictest reading stands: Official. A tell to the Sandbox is refused, a person's grant waits.
- **Changed only by a person** on the Rules page. A change toward Relaxed (to Relaxed, or a switch
  of Custom toward Relaxed's value) asks for the password again, like a policy set to act alone; an
  open deployment is told to set it in the configuration instead (`SWG_MCP_RULESET`, read until a
  page saves one). A change toward Official asks nothing: it only takes power away. Each change is
  a row of `setting` with who and when, a line on the Changes tab of Records, and a line in the
  activity log.
- **A new installation chooses it first** (the first-run setup, section 10.3). Until then it reads
  as Official.
- **A running server's upgrade** sets Custom with every switch as it behaves today (section 11):
  the upgrade never makes a server stricter or looser by itself.

```mermaid
stateDiagram-v2
    [*] --> Unset: a new installation
    [*] --> AsBefore: a running server is upgraded
    Unset --> Official: the first-run setup
    Unset --> Relaxed: the first-run setup
    Unset --> Custom: the first-run setup
    AsBefore --> Custom: it is Custom, every switch as the server behaved
    Official --> Relaxed: a person, password asked again
    Official --> Custom: a person
    Relaxed --> Official: a person
    Relaxed --> Custom: a person
    Custom --> Official: a person
    Custom --> Relaxed: a person, password asked again
    Custom --> Custom: a switch changed, password asked again when it loosens
```

### 4.2 The switches

Each row is held by the service. "As built" names where the boundary is held today; "after" is the
new check. What a person sees is the sentence the service writes; an agent hands it on to the
player in its own words, and the activity log keeps the service's sentence with the ruleset named.

| Switch | Official | Relaxed | Custom | Held where | What a person sees when it refuses |
|---|---|---|---|---|---|
| **Who may use the Sandbox** (#324) | Nobody | Everyone | Nobody, the team, or everyone | As built: `checkName` in `packages/core/route.ts` refuses the `staff` role for a name everyone may use (`staffOnly`). After: `checkName` refuses to save a Sandbox name wider than the switch; `routeTell` refuses a tell to a Sandbox name the switch does not allow, with a new reason `ruleset`. The team is the game's admin table, read by `inspect` as today | The player, once in ten minutes (`refusalAnswer`): "GM is not available on this server: its rules let nobody ask for things for themselves." The Agents page: the Sandbox card says "Off under the Official ruleset" and offers no name for it. The Tells page: refused, reason `ruleset` |
| **Gifts given because someone asked** (#323) | Never | Yes | Never or yes | After: `refusal` in `packages/core/roles.ts`, before the approval policy: a call in a turn (`asker` set) of `grant`, or of a tool that gives skills, a badge, a collection slot or faction standing, is refused unless it is a call of a ticket's approved plan. Under Official the Sandbox is off anyway; the switch matters under Custom, where the Sandbox may move and heal the team but give nothing | The agent's tool result: "this server's ruleset (Official) gives nothing because it was asked: credits, items, experience and skills come from what a player does." Refused, not parked |
| **A person's grant** in the web application, or a program's with a Developer key (#323) | Held to the reward table and the budgets, and waits on the Approvals page; a character on the test list is exempt | Free, as today | Either | As built: `holdToBudget` in `packages/core/gifts.ts` leaves a person's own call out of the agent's day and lets `needsPerson` pass it (`c.person` set). After: under Official, a person's grant with no route to a character not on the test list is parked like an agent's; when approved, it is held to the table and the budgets again (section 12, conflict 3). The same in `drivers/core3/staff.ts`, which calls the same keeper | The Tools page: "waiting for approval 41: under the Official ruleset a grant by hand to a character who is not on the test list waits like an agent's, and is held to the reward table for their level." The Given page: route "by hand", who approved |
| **A character's admin level counts** with an agent | No: the team's characters are treated as any player's | Yes | Yes or no | As built: the admin level is read in one place, `routeTell` (access `staff` and a lowest level). After: under "no", `checkName` refuses a name for the team or a list for Support and the Game Master, and `routeTell` refuses a tell to such a name kept from before (reason `ruleset`). So no route is the team's alone (section 12, conflict 4) | The Agents page: "Under the Official ruleset every name is for everyone: a name for the team would give the team a way players do not have." |
| **What an agent may give** (#323, #325) | Only what was earned: an event's attendance, an arc's ledger, a quest's own reward, a ticket's one quest item | Anything its tools give | Either | After: `holdToBudget` refuses, for an agent, a gift whose source (`GiftFrom.source`) is none of: a quest reward, a phase's payout, an event's token, the call of a ticket's plan | The agent's tool result, as two rows up. The Given page shows the route of every gift |
| **Code, SQL and the console over MCP** (#332) | Changes on test characters only | On, as today | Either | After: the developer role is held to the QA rule (`acts: "test"` in `refusal`): a changing call that names a character must name a test character. What names no character (`eval` that changes, `sql` that writes, a console command that changes, `qatool`, `restart`) cannot be held to a character, so it waits for a person: `policyRead` in `packages/core/modes.ts` reads the developer's `none` as `risky` and those calls call `needsPerson` (section 12, conflict 6) | The coding agent's tool result: "this server's ruleset (Official) lets a Developer key change test characters only: kira is not on the test list." Or "waiting for approval n" |
| **Rehearsing a draft in game** (#334) | Off | On | Off or on | After: the story runner refuses `rehearse` and `try step`; the data API refuses the same; the Sandbox's rehearsal actions are refused | No button on a draft's page; a call says "rehearsals are off under the Official ruleset" |
| **Who may be put on the test list** (proposed here, not in #322) | Held: adding a character asks for the password again and is listed in the audit report | As today | Either | After: `saveMode` in `packages/core/modes.ts`, and the data API's `asked` | "Under the Official ruleset a test character is exempt from every rule: adding one asks for the password again and is recorded." (section 12, conflict 5) |

An event's reward token is a field of the event itself (#325), chosen from the game's own tokens
(`packages/core/tokens.ts`), and attendance is counted by account, always (section 13, question 3):
neither is a setting of the Rules page.

### 4.3 A tell, from a player to an answer, under each ruleset

```mermaid
flowchart TD
    tell["A player tells a name"] --> found{"A name of this server,<br/>switched on?"}
    found -- no --> silent["Recorded, not answered"]
    found -- yes --> agent{"Which agent<br/>is the name bound to?"}
    agent -- "Sandbox" --> sb{"Who may use the Sandbox<br/>under this ruleset?"}
    sb -- "Official: nobody" --> refR["Refused, reason ruleset<br/>the player is told why"]
    sb -- "Custom: the team" --> admin{"Does the game report<br/>the sender as an admin?"}
    admin -- no --> refA["Refused, reason not_allowed"]
    admin -- yes --> turnS["A Sandbox turn<br/>acting on the asker only"]
    sb -- "Relaxed: everyone" --> turnS
    turnS --> give{"Asks for credits, an item,<br/>experience, a skill?"}
    give -- "gifts when asked: never" --> refG["Refused by refusal<br/>nothing parked"]
    give -- "gifts when asked: yes" --> budget["holdToBudget<br/>over the table waits for a person"]
    agent -- "Game Master" --> starts{"What may a tell<br/>to this name start?"}
    starts -- "words only" --> words["A turn with the words-only tools<br/>a recap, a letter, the news"]
    starts -- "stories and quests" --> gm["A Game Master turn<br/>a quest's reward is earned by playing it"]
    agent -- "Support" --> sup["A Support turn<br/>a ticket, a plan, a person approves"]
```

Under every ruleset a call that names another character than the asker is refused (`asker` in
`refusal`), and a call outside an agent's tools does not exist for it.

### 4.4 What is kept, and what survives a restart

| What | Where | Survives a restart of the service | Of the game |
|---|---|---|---|
| The ruleset and Custom's switches | Store, `setting`: `ruleset`, `ruleset.<switch>` | Yes: read again on the next call | Yes: nothing is in the game |
| Who changed it, and when | `setting.saved_by`, `setting.updated`; a line on the Changes tab | Yes | Yes |
| The fallback for an open deployment | The configuration (`SWG_MCP_RULESET`) | Yes, read at start | Yes |
| A refusal by the ruleset | The tell's row (`reason` `ruleset`), the activity log's row | Yes | Yes |

## 5. The four agents

### 5.1 Each agent

| | **Support** | **Game Master** | **Sandbox** | **Writer** |
|---|---|---|---|---|
| Role id (tokens, log, approvals) | `support` | `gamemaster` (and `narrator`, section 5.2) | `staff` | `author` |
| Who reaches it | Everyone, through its name | Everyone, through its name; the game's events | Nobody, the team or everyone: the ruleset (4.2) | Whoever uses the web application: the Writers' room chat, Write a story, an arc, a season |
| What starts a turn | A tell; a person's decision on its plan; a `/report` opens a ticket (no turn) | A tell; a scene's actor hearing a player; its quest finished or a prop found; an answer in a window; a decision (as built, `wake` in `packages/core/desk.ts`) | A tell (both engines), a mail (Core3), a decision | A message in the Studio service; a click on Write a story, an arc, a season |
| What it does alone | Reading; `tell`; under `autonomous`, a plan whose every call is on its list (as built, `SUPPORT_ALONE`) | Quests with a reward inside the table and the budgets, scenes, narration, waypoints; under `autonomous`, `world place` inside a running phase | Anything on the asker inside the caps and budgets, as the ruleset allows | Drafts |
| What waits for a person | Every change, as a plan approved as a whole | A protected character, a reward over the table or a budget, an arc's start or cancel, a world change, a headline, the login message | A gift over the table, a cap or a budget; anything for a protected character | Everything: a draft reaches the game only once a person approves it |
| Its tools (as built, SWG Source) | 20, unchanged | 26, unchanged; with "words only", the narrator's 15 | 22, unchanged; plus the rehearsal's actions where rehearsals are on (#334) | 14, unchanged; `canon` offered as `lore` (#331) |
| Its model | Its own, else the job "Answering a player in game" | Its own, else the same job. Its card also shows "A character answering a player", the voice job, since an owner thinks of those characters as its voices | Its own, else the same job | The Studio service's jobs: Writers' room chat, Writing a story, Writing an arc |
| Its prompt | Its name's prompt (slot `name:<name>`), versions on its card | The same | The same | The Studio service's job prompts (`job:chat`, `job:story`, `job:arc`) |
| Its lessons | Scope `name:<name>` and its tools' scopes | The same | The same | Scopes `job:chat`, `job:story`, `job:arc`, `all` |
| Its memory | Kept conversations by name and player (`session_blob`), notes about players (`player_note`), tickets | The same, and stories, their notes and arcs | Kept conversations, notes | The Studio service's conversations (`studio.conversation`) |
| SWG Source | Yes | Yes | Yes | Yes |
| Core3, now | No (the game's chat server takes tells from staff only) | No | **Yes**, the only agent: typed tools, Lua written by the service | No (Core3 has no canon tools) |
| Core3, waits for | Tells from players (#264, then a Support role) | Quests a model can write, actors that hear ([gap-analysis-core3.md](gap-analysis-core3.md)) | Nothing | The canon on Core3 |

Not on the list, and why:

- **Review feedback** (`reviewer`): a button on the Feedback tab of Records. It runs as today (the
  review job, `POST /api/reviews`, a review token, `apps/studio/src/studio/review.py`), its drafts
  wait on the same tab, its model is the job "Reviewing feedback" and its prompt `job:review`, both
  set beside the button. Its role in `drivers/swg-source/roles.ts` is unchanged.
- **The Tester key** (`qa`) and **the Developer key** (`developer`): section 5.4.
- **The narrator** (`narrator`): section 5.2.

### 5.2 The narrator folded into the Game Master (#326)

What is kept of the narrator is one property: a tell that can start only words. It becomes a
setting of a Game Master name, **what a player's tell may start**: *words only* (a recap, a letter,
what an item is called, the news) or *stories and quests too*.

How the service holds it:

- The setting is a column of the name (`name.starts`: `words` or `stories`), saved on the Agents
  page, checked by `checkName`.
- A turn of a name set to `words` is given the narrator's view: its tools and its `only` (the
  narrator role of `drivers/swg-source/roles.ts`, unchanged in code). A tool outside it does not
  exist for that turn, and a call of one is refused by `refusal`, as for any role. The turn is
  recorded under the Game Master agent with the name, so the Game Master's tab of the Agents page counts it, and its calls
  carry the role id `narrator`, which says truthfully which tools it held.
- **The `narrator` role stays in the code, off every list.** A token set as
  `SWG_MCP_TOKEN_NARRATOR`, or a key of the narrator's agent, keeps opening the words-only view. It
  must not become a former name (`was`) of `gamemaster`: `roleTokensIn` would then open the whole
  Game Master for a token that today opens words (section 12, conflict 2).
- Records that carry `narrator` (turns, calls, approvals, lessons, prompt versions of a narrator
  name) still read, because nothing renames them.

A narrator name on a running server is bound by the upgrade to the Game Master with *words only*
(section 11.3). Nothing it could do changes.

### 5.3 One Writer, in the web application only (#327)

- The `author` role loses `inside` in `drivers/swg-source/roles.ts`. `insideModes` then leaves it
  out, so `checkName` refuses to bind it to a name ("This application cannot answer Writer in the
  author mode"), and the runner never claims a turn for it.
- The Writers' room chat and the writing jobs keep the author token of the configuration, as today: they
  are not turns of the runner.
- A name bound to it on a running server is switched off by the upgrade and kept, so its notes, its
  prompt versions and its kept conversations stay readable (section 11.3). A tell to it is then
  refused as `off` and its sender told "Writer is not available right now", once in ten minutes.
- Trying a draft in game is a rehearsal (section 7), steered by the Sandbox, never by the Writer.

### 5.4 Connect a coding agent (#332)

| | Tester key | Developer key |
|---|---|---|
| Role id | `qa` | `developer` |
| In one sentence | Reads everything, and changes the test characters only | Everything, code and the console included |
| Made | On the page, with the password asked again (as today for QA and the developer, #277) | The same, after a warning that says what it opens |
| Under Official | As today | Held to the test characters, and code, SQL and the console wait for a person (4.2) |
| Existing keys | The defined agents `qa` and `developer` keep their keys (`agent` rows, hashes only); the configuration's `SWG_MCP_TOKEN_QA` and `SWG_MCP_TOKEN` keep working | The same |
| Seen | Last use of each key, withdraw a key, the harness configuration to copy | The same |

A guide, `docs/testing-with-a-coding-agent.md`, is part of #332: the loop of an automated test with
a Tester key against a test character, and what the activity log shows.

### 5.5 A model for each agent (#328)

```mermaid
flowchart TD
    turn["A turn of a name, claimed by the runner"] --> agentrow{"Is a model chosen<br/>for this agent?<br/>studio.job agent:role"}
    agentrow -- yes --> use["That provider, model and effort"]
    agentrow -- no --> job{"Is one chosen for<br/>Answering a player in game?"}
    job -- yes --> use
    job -- no --> chat{"Is one chosen<br/>for Writers' room chat?"}
    chat -- yes --> use
    chat -- no --> env["The server's variables"]
    use --> built["The model is built for this one turn"]
    env --> built
```

- The runner asks for the model with the turn's role id (`_choice` in
  `apps/studio/src/studio/runner.py` takes none today; `choice_of(app, settings, "answer")` in
  `app.py`). A turn of a words-only Game Master name uses the Game Master's model.
- No Studio migration: `studio.job.job` is a text key, and `agent:gamemaster` is a new value of it.
  The type `JobId` widens to take it.
- The Model use page groups by agent: a model call of the runner already keeps the in-game name and
  the turn (Studio migration 5), and a name's agent is read from the names.
- The cache stays per name: the fixed part of a turn's system prompt is the same for every player of
  one name (#286), whichever model the agent uses.

## 6. In-game content: written, improvised, and the one between

| | Written and approved | Between: a character that answers by itself | Improvised |
|---|---|---|---|
| What | A playable story: one to five quests of up to ten steps (`message`, `go`, `hunt`, `find`, `scene`, `choice`); an arc's phases | One spoken line of a character placed with `answers`, or of a character of a server-run story's scene (id `sv-`) | A quest the Game Master writes for a player; a scene it directs; a character that `listens`; the actors of a live scene; an event it runs tonight |
| Written by | The Writer with a person, at draft time; every line of a scene is written then | Nobody in advance: the voice job writes one line | The Game Master, in a turn, from the lore and the loose templates |
| Approved by | A person, on the Server lore page, before it can start | The lore it reads was approved; the line is not | The service's rules: the table, the budgets, what waits; a person for what is held |
| Run by | The service, by rule, from the game's events (`storyrun.ts`). No model while it is played | The service asks the voice job (`voice.ts`, `apps/studio/src/studio/voice.py`) | A model, in a turn, with tools |
| Model | None | "A character answering a player": no tools, one line | The Game Master's model |
| Can change the game | Only what the approved plan says | No: no token, no tools | Through its tools, inside its role |
| The page says | "Written and approved" on the Server lore and Stories pages | "Answers by itself" on the World page and in a scene's cast | "Improvised" on the Turns page and a story's record |

```mermaid
flowchart LR
    subgraph written["Written and approved"]
        draft["A draft<br/>Writer and a person"] --> approve["A person approves<br/>on the Server lore page"]
        approve --> run["The service runs it by rule<br/>from the game's events"]
    end
    subgraph between["Between"]
        heard["A player speaks to a character<br/>with answers, or in a story's scene"] --> voicejob["The voice job<br/>one line, no tools"]
    end
    subgraph improvised["Improvised"]
        ask["A tell, a scene's actor hears,<br/>an arc's player part"] --> turnG["A Game Master turn<br/>with tools, inside its role"]
    end
    lore[("Approved lore<br/>setting, themes, cast")]
    news[("The planet's news<br/>arcs that ended")]
    lore --> draft
    lore --> voicejob
    news --> voicejob
    lore --> turnG
    run -- "a scene's character is spoken to" --> heard
    turnG -- "writes a quest the game then runs" --> game["The game's journal"]
    run --> game
```

### 6.1 What a character that answers by itself knows (#335)

As built (`placed` in `drivers/swg-source/voice.ts`, the scene's part in `storyrun.ts`, the rule in
`apps/studio/src/studio/voice.py`), and after:

| Block | A placed character, as built | A story scene's character, as built | Both, after |
|---|---|---|---|
| Who it is | Its cast entry, or the first line of the world change's `about` | The quest, the scene and its own lines | Unchanged |
| What it knows | The cast entry's `knows`, further lines of `about`, at most twenty | "You know nothing beyond this scene" | Unchanged; a cast entry may **narrow** what everyone knows with a sentence ("knows nothing of politics"), never widen it |
| WHAT EVERYONE KNOWS | Nothing | Nothing | The approved `setting` entries and the switched-on themes that apply on its planet ([where an entry applies](../design/game-master.md#where-a-lore-entry-applies)), setting first, capped in length |
| What is true now | The running arc's phase; the planet's news ("which you have heard like anyone else") | Nothing: `world: ""` | The same for both: the planet's edition as a NewsNet terminal shows it |
| WHAT HAPPENED HERE | Nothing | Nothing | The arcs that ended on its planet lately, each with the sentence its outcome ended on; at most three, within ninety days, both settings. Read from the arc runs by rule, no model |
| The rule | "You know only what is written below" | The same | Two rules: what any ordinary person of this galaxy knows, as WHAT EVERYONE KNOWS says it, it knows in its own voice and station; what happens on this server it knows only from its own blocks, and says so otherwise. The lore, not the model's memory, is the era: nothing later |

**This is words, not power.** The rule about the era is a sentence in a prompt, and principle 1
says such a sentence is advice. That is acceptable here for the reason the design gives for the
voice: it holds no token and no tool, so a wrong line can only be wrong. It is measured, not
trusted: the exam (`apps/studio/src/studio/exam.py`) gets a question the setting answers and one
from later in the films.

**Cost.** The stable blocks (who it is, what everyone knows) come before what changes (the news,
the last lines). The voice job is called with no cache today (`cache = None` for `voice` in
`apps/studio/src/studio/models.py`); #335's pull request measures a line before and after and
caches the stable part where the provider caches a prompt of that size.

**Without an approved setting** the voice behaves as it does today. A new installation is offered
one setting entry as a draft (the era, who rules, the war, what an ordinary person has and has not
heard of), for the owner to edit and approve.

## 7. Rehearsing a draft in game (#334)

What this document fixes, so that #334 does not have to decide it:

- **A rehearsal is a run of the draft with `rehearsal: true`** in its `RunState`, played for one
  character on the test list or of the team (the game's admin table, read by `inspect`). Anyone
  else is refused by the service.
- **Nothing is paid.** The story runner pays a quest's rewards through `grant` with a `GiftFrom`
  (`drivers/swg-source/gm.ts`); for a rehearsal it pays nothing and writes "not paid: rehearsal" in
  the run's log. The check is in the runner, where the payment is decided, so no rehearsal gift
  reaches `holdToBudget` or the Given page.
- **Nothing is kept.** No headline, no arc ledger line, nothing in the character's history: the
  rehearsal's story record has its own state, and the readers of history, the Given page and the
  news leave it out. Voice lines of a rehearsed scene are marked as rehearsal and left out of the
  kept conversation and the game log's counts.
- **A step alone** places what that one step needs, exactly as a run would, with no quest in the
  journal. **The whole story** is a real run in the journal. Because a run keeps its plan, a changed
  draft is rehearsed again by ending and starting.
- **Steering from the game** is the Sandbox's: actions *again (here)*, *next*, *back*, *end*, on the
  asker's own rehearsal only, made by the service by rule. Under a ruleset where the Sandbox is
  usable by nobody but rehearsals are on (Custom), steering is from the page only.
- **Ending** abandons its quests and takes out what was placed. A time limit does the same. A game
  restart leaves at most a journal quest, abandoned at the character's next login because the run
  says rehearsal.
- **Not with another player in range**: the service asks the game who is near before placing.
  Which read answers that (`situation`, the scene's `near` events) is *unverified* and is #334's to
  find.
- **Off under Official** (4.2). An arc is never rehearsed: it runs once for the whole server.

```mermaid
stateDiagram-v2
    [*] --> Placed: Try this step, or Rehearse from the start, for a test or team character
    Placed --> Placed: again, here (the page or a tell to the Sandbox)
    Placed --> Placed: next or back
    Placed --> Ended: End rehearsal, or its time limit
    Placed --> Leftover: the game restarts
    Leftover --> Ended: the character logs in, the journal quest is abandoned
    Ended --> [*]: nothing placed, nothing paid, nothing in the news or history
```

## 8. The audit report (#333)

What the design fixes: the report is read only, for the owner only, and says what it cannot see.

| Line of the report | Source | Confirmed? |
|---|---|---|
| Every gift the game master made, by route | The store's `gift` table (the Given page) | Yes, in code |
| Every call an agent or a person made | The activity log (`tool_call`) | Yes, in code |
| Admin commands that created or gave something, with who ran them | The game's customer service log: the engine writes every admin command a character runs with its target and arguments, and `script/gm/cmd.java` writes what some of them gave; god mode on its own channel ([note](../knowledge/the-game-keeps-no-customer-service-log.md)) | It lands nowhere as the game ships. Three lines in `localOptions.cfg` and a restart turn both logs on (the owner approved it for the NGE server); the report then reads the team's lines from the files' newest end. In the source; not yet seen on a running game |
| Trades, bank and bazaar transfers from a team or test character to another | The same log (`Trade:`, `Money:`, `Bank:`, `Auction:`); the bazaar's listings now in `market_auctions` | The listings now: read by the report. The rest: read from that log, once it is on. Mail that carries an item: none found |
| The team by account | `players.station_id` for the test list and the staff characters | Read by the report; an admin account with no character on either list is found only when the game's log shows it using an admin power |
| The same on Core3 | Core3's logs | Not found |
| What is not covered | A row of its own, listing each source the game did not give | |

- **Owner only.** A tab of Records (Audit) that asks for the password again every time, refused on an
  open deployment, and a tool `audit` held by the developer role alone (and never run by the Tools page). It names accounts and characters: nothing of it goes into a public issue.
- **Under Official it is the answer to decision 5 of #321**: what goes round the game master is
  found, not prevented. Under Official it also lists every change to the test list (4.2).

## 9. An event's attendance and its token (#325)

- **An event** is an event of the lore that asks for attendance (`data.attendance`): a person approves
  it on the Server lore page (an agent only drafts it), and it opens by itself when it begins: a place, a
  start, an end, a rule of attendance, and its reward.
- **Attendance by rule, from what the game already reports.** A scene's actors write `near` and
  `left` within 16 metres for each player, and `heard` when one speaks
  ([the protocol](../design/gm-bridge-protocol.md)). An event places a herald character, and the
  service counts a player present for N minutes from those events, or present by a named action
  (saying a word to the herald). A placed world-change character that listens writes `near` and
  `left` as a scene's actor does: `world kind=npc listens=1` attaches `gm.gm_actor`, whose 16 m trigger
  volume writes them (dsrc `script/gm/gm_world.java`, `script/gm/gm_actor.java`), so the herald is a
  world change.
- **The reward is paid as a phase's payout is**: one `payout` row for each attendee, with `arc` set
  to the event's id and `phase` 0. The table's unique key (player, arc, phase) means a second close
  or a second claim pays nothing, and the row waits until the character's next login. A payout can
  carry an item already (`static_item` is one of `ARC_REWARD_KINDS`).
- **The token** is one of the game's own: a live-event badge (`collection.tab`), or a holiday's
  currency on an event that names that holiday. The gear tokens (heroic, battlefield, Galactic Civil
  War, Chronicles and content tokens) buy gear with stats: refused under Official, warned of
  otherwise. Nothing is invented. Each token's worth in the budgets is data (`packages/core/tokens.ts`).
- **By account.** The game's database maps each character to its account (`players.station_id`,
  src `game/server/database/schema/players.tab`), and the service already reads that database, read
  only. The account is kept as a keyed hash and never shown: one person's two characters are paid once
  (section 13, question 3).
- **Under Official** an event's token is earned, and the Given page shows the event, its attendees
  and what each got.

## 10. The pages after

### 10.1 The Agents page (#328)

One card for each of the four agents. On each: its name or names in game and who may write to each
(with "what a tell may start" on a Game Master name); what it may do, as sentences, from its role
and the ruleset; what waits for a person; its approval policy and pause (from the Modes page); its
prompt and lessons (from Prompts and Memory); its model and effort, falling back to the job's; its
limits (from Names); on or off (from Agents); when it last answered. The Game Master's card also
shows the voice job's model.

### 10.2 The navigation (#329)

| Page today | After |
|---|---|
| Now | **Home**: what happens now, and what waits for you (approvals, tickets) |
| Approvals, Tickets | Home, and their own addresses |
| Studio, Roadmap | **Write** |
| Canon | **Write**, as **Lore** |
| Arcs | **In the game**, as Events and arcs |
| World, News, Resources, Stories in play, Characters | **In the game** |
| Modes, Agents, Names, Prompts, Memory (lessons) | **Agents** (called Team when this was written); notes about players move to the character's page |
| (new) | **Rules** |
| Agent activity, Game log, Tells, Turns, Changes, Feedback, Given, Model use | **Records**, one page with a tab for each, and the audit tab |
| Tools | Under **Connect a coding agent**, as the reference of every tool |
| Settings, Glossary | **Settings**; the words stay, shorter (#330) |

Every old address opens its new place. A page a Core3 server has no feature for stays hidden, as now
(`navFor` and the features in `apps/web/src/lib/features.ts`).

### 10.3 The first-run setup (#329)

```mermaid
stateDiagram-v2
    [*] --> Rules: a fresh store, no names and no turns
    Rules --> ModelKey: the ruleset is chosen
    ModelKey --> Names: a provider's key is saved
    Names --> Answered: an agent is named, and answers a tell
    Answered --> [*]: setup done is saved
    [*] --> Skipped: a store with names, a running server
    Skipped --> [*]
```

The setup is offered while the store holds no names and no turns, and a setting `setup.done` ends
it. The first choice of a ruleset on a fresh store asks for no password again: there is nothing to
loosen. A running server never sees it.

### 10.4 Every page in plain words (#330)

After #328 and #329, once: one sentence for what a person does on a page; one word for one thing
(ruleset, agent, name, lore, story, arc, event); a setting says what happens when it is on; no
sentence about how the application got here; the glossary (`apps/web/src/lib/words.ts`, 482 lines)
keeps only the words a page uses.

### 10.5 Canon renamed Lore (#331)

| Says Lore | Keeps "canon" |
|---|---|
| The page and its address (`/lore`, with `/canon` opening it), its group text, the Studio service's words, `words.ts`, the guides, the prompts, the scenarios, the documents | The store's kind names, tables and columns (`content`, kind values) |
| The tool `lore`, offered to every role that holds `canon` today | The tool `canon`, which keeps answering for one release and is named in the upgrade notes |
| What agents are told: "approved lore" | The code's identifiers where renaming would touch the store |

## 11. The upgrade of a running server

### 11.1 Where each stored thing goes

| Stored thing | Where it is | After the upgrade | Changed by the upgrade? |
|---|---|---|---|
| The modes' approval policies | `setting` `mode.policy.<id>` | Shown on the agent's card | No |
| The pause of what a mode does alone | `setting` `autonomy.paused.<id>` | The agent's card | No |
| The test list | `setting` `mode.testCharacters`, else the settings file | The Rules page (it is a rule: who is exempt), and named on Connect for the Tester key | No |
| Protected characters | The settings file | Unchanged | No |
| Names: mode, access, list, level, greeting, on, limits, events | Table `name` | The card of the name's agent | A narrator name and an author name: 11.3 |
| Agents: the defined ones, their switch, their keys' hashes, agents made by hand | Table `agent` | Support, Game Master, Sandbox, Writer on Agents; QA and Developer on Connect; the reviewer's switch beside Review feedback; the narrator's row kept and hidden | No |
| Keys of the configuration | `SWG_MCP_TOKEN`, `SWG_MCP_TOKEN_<ID>` | Unchanged: each still opens its role | No |
| Prompt versions and which is live | Table of migration 24, `setting` `prompt.live.<slot>`; slots `name:<name>` and `job:*` | A name's on its agent's card; `job:chat`, `job:story`, `job:arc` on the Writer's; `job:review` beside Review feedback | No |
| Lessons | Table of migration 26, scopes `all`, `job:*`, `names`, `name:<name>` and their tools | The same cards | No |
| Notes about a player | Table `player_note`, by character and name | The character's page | No |
| Kept conversations | Table `session_blob`, by name and player | Unchanged: a name keeps its key, so the next turn reads it | No |
| Feedback, proposals, review runs | Tables of migrations 25 and 31 | The Feedback tab of Records | No |
| Approvals, waiting and decided | Table `approval`, by role id | Unchanged; a waiting one runs as its role when approved | No |
| Gifts, budgets | Table `gift`, settings | The Given tab | No |
| Turns, tells, the activity log | Tables `turn`, `tell`, `tool_call` | The Records tabs | No |
| Models for the jobs, providers' keys | Studio `studio.job`, `studio.provider` | Settings; an agent's own model is a new row, empty at first, so every agent keeps today's model | No |
| Model use | Studio `studio.model_call` | The Model use tab | No |
| The canon | Table `content` | The Server lore page | No |
| The ruleset | (none) | `setting` `ruleset` = `custom`, each switch as the server behaves today | Added |

### 11.2 The store's migrations, in outline

Each takes the next free number when its issue is built (35 is the next free number as this is
written; [`gm-store`](../../.agents/skills/gm-store/SKILL.md) says how a number is taken).

| Migration | Issue | What |
|---|---|---|
| A name's `starts` | #326 | A column `starts` on `name` (`stories` by default). In the same migration: every name bound to `narrator` is bound to `gamemaster` with `starts` `words` |
| The Writer leaves the game | #327 | Every name bound to `author` is switched off (`is_on` 0), with `updated_by` `upgrade` |
| The ruleset of a running server | #322 | When the store holds any name or turn: rows `ruleset` = `custom` and each `ruleset.<switch>` at today's behaviour (the Sandbox for the team, gifts when asked yes, a person's grant free, admin level counts, everything an agent may give, code on, rehearsals off since none exist, the test list as today), `saved_by` `upgrade`. A fresh store gets none, and the setup asks |
| Events and attendance | #325 | Tables `event` (place, start, end, rule, reward, state, who opened it) and `attendance` (event, character, from, to, counted) |
| None | #324, #328, #331, #332, #334, #335 | A Sandbox is the `staff` role under a new title; a model for each agent is a Studio row; Lore is words; keys are `agent` rows; a rehearsal is a field of the run's JSON; the voice's blocks are read, not stored |

Each runs on both backends (SQLite and PostgreSQL), once, under the migrations' lock.

### 11.3 A name bound to a role that leaves the list

| Name bound to | Upgrade | Why |
|---|---|---|
| `narrator` | Bound to the Game Master, *words only* | The same tools as before (5.2): nothing it could do changes, and its players keep writing to it |
| `author` (a Writer in game) | Switched off and kept | The Writer is not reachable from the game (#327). Kept so its notes, prompt versions and conversations stay readable. Its prompt versions are not moved to the Studio service's jobs: they were written for a turn in game |
| `staff` under a ruleset that allows nobody | Never by the upgrade, which keeps Custom as before. When a person later chooses Official, the name stays and is refused by the ruleset (reason `ruleset`), and its card says so | A name a person bound is not deleted by a rule |
| `staff` named "GM" | Not moved by the upgrade (#324) | Section 13, question 1 |

### 11.4 Two deployments, as examples

**A SWG Source server with four names answered here.** One name for stories (the Game Master, for
everyone), Support (for everyone), Writer (the author, for the team), and GM (the staff role, for
admins of level 10 and above). After the upgrade: the story name is the Game Master's, *stories and
quests too*, unchanged; Support unchanged; Writer is switched off, and a tell to it is answered
"Writer is not available right now"; GM is the Sandbox's, for the team, under Custom as before.
Every policy, limit, prompt, lesson, note and kept conversation is where it was. The owner then
decides: choose Official, which turns GM off, or keep Custom.

**A Core3 server with a staff name.** One name bound to the staff role, which its game's chat server
lets staff alone reach. After the upgrade: the name is the Sandbox's, Custom as before. Choosing
Official there leaves no agent in game at all (section 12, conflict 7).

### 11.5 What the upgrade notes say

At the top of the release's changelog entry, because a default changes what a running server may do
(the rule of [AGENTS.md](../../AGENTS.md) section 4):

1. Nothing changes by upgrading: the server's ruleset is **Custom**, each switch as it behaved. The
   Rules page shows each; Official and Relaxed are a choice there.
2. A name bound to the narrator is the Game Master's, *words only*: the same tools.
3. A name bound to the Writer in game is switched off; the Writer is in the Studio service.
4. The Agents, Modes and Names pages are the Agents page; their addresses open it. QA and the
   developer are keys on Connect a coding agent; their keys keep working.
5. The name "GM" is not moved. To give the Sandbox a name of its own: on the Agents page, bind the new
   name to the Sandbox, then bind "GM" where you want it (section 13, question 1).
6. The tool `canon` is offered as `lore`; `canon` answers for one more release.
7. Under Relaxed, or Custom with the Sandbox for everyone, any player may ask for anything for
   themselves. The service still holds the caps, the budgets and the asker rule.

### 11.6 The upgrade, as a flow

```mermaid
flowchart TD
    start["The service starts on the new release"] --> mig["Store migrations run once, under the lock"]
    mig --> anyrow{"Does the store hold<br/>any name or turn?"}
    anyrow -- no --> fresh["A fresh store: no ruleset row<br/>the first-run setup asks"]
    anyrow -- yes --> asbefore["ruleset = custom<br/>each switch as the server behaved"]
    asbefore --> narr["Names bound to narrator:<br/>Game Master, words only"]
    narr --> auth["Names bound to author:<br/>switched off, kept"]
    auth --> keep["Everything else unchanged:<br/>policies, prompts, lessons, notes,<br/>conversations, keys, approvals"]
    keep --> pages["Old addresses open the Agents page"]
    fresh --> pages
```

**What survives a restart during the upgrade.** The migrations are each one transaction and are
recorded in `schema_migration`: a restart in the middle runs the rest, never one twice. Turns that
were running end as `interrupted`, as on any restart. The game is not touched.

## 12. Conflicts, and how this document resolves them

1. **Relaxed against the Sandbox's three answers.** #322 sets the Sandbox to "Everyone" under
   Relaxed; #324 says "nobody, the team, or everyone". *Resolution:* the switch is the widest a
   Sandbox name may be; the name's own access may be narrower. The team is a Custom value. A Relaxed
   server's GM name for admins stays for admins.
2. **The narrator's token would widen.** #326 says tokens that carry `narrator` "still read". The
   way this code reads an old name (`was`, `roleTokensIn`) would make `SWG_MCP_TOKEN_NARRATOR` open
   the whole Game Master: from words to quests and world changes. *Resolution:* the narrator role
   stays in code, off the lists, and its token keeps opening words only (5.2).
3. **A person's grant that "waits for approval" is approved by the same person.** With one sign-in
   for the web application (agents-review S5 is not built), parking the owner's grant for the owner
   to approve is a second click, not a second person. *Resolution:* under Official a grant by hand
   to a character not on the test list is parked, and its approval asks for the password again and
   holds it to the table and the budgets once more: over them, it is refused, not approvable
   **(owner to confirm)**. What it really buys is the record: the route "by hand" on the Given page
   and in the audit report. It becomes a second person's check once a sign-in per person exists.
4. **"Admin level counts: no" has nothing to hold today.** The admin level is read only by the
   routing. *Resolution:* under "no", a name for Support or the Game Master must be for everyone;
   otherwise the team would have a story or support line players lack, which is the advantage
   Official forbids.
5. **The test list is a hole in Official.** #322 and #323 exempt test characters from every rule.
   An owner can put their own second character on the list. *Resolution:* a switch not in #322
   (4.2): under Official, adding a test character asks for the password again and is listed in the
   audit report, with every gift to a test character **(owner to confirm)**.
6. **"Changes on test characters only" cannot hold for code.** An `eval`, a `sql` write or a console
   command names no character; the service cannot tell whom it changes. *Resolution:* under
   Official those wait for a person; the calls that name a character are held to the test list
   (4.2).
7. **Core3 under Official has no agent.** Its one agent is the Sandbox, and its game takes tells
   from staff only. Official on Core3 means no agent in game, and Relaxed means the team in
   practice. The Rules page says so on a Core3 server. Official there becomes useful once Core3 has
   a Support role.
8. **Prompts and lessons are kept by name, the Agents page shows them by agent.** Slots are
   `name:<name>`, and one agent may have several names. *Resolution:* nothing moves; the card lists
   each name with its prompt and lessons. One name for each agent is what the first-run setup
   makes.
9. **Principle 3 loosens.** [AGENTS.md](../../AGENTS.md) says a mode that gives the one who asks what
   they ask for cannot be bound to a name everyone may use (`forStaff`). #324 allows it under a
   ruleset that says so. *Resolution:* allowed only by a person's explicit choice of Relaxed, or of
   Custom with the Sandbox for everyone, which asks for the password again; never by the upgrade.
   #324 changes the sentence of principle 3 and puts this at the top of its changelog entry.
10. **What a player can be given, against a person's grant.** #322 says under Official a player is
    given "only what was earned", and in the row above that a person's grant waits for approval. A
    grant by hand is earned by nothing. *Resolution:* the earned-only switch holds what an **agent**
    may give; a person's grant is the other switch, and its route is "by hand" (conflict 3).
11. **Review feedback on a page that moves.** #327 puts the button on the Feedback page; #329 makes
    Feedback a tab of Records. *Resolution:* the button is on that tab.
12. **The issue's assumption and #324 disagree on "GM".** #321 assumes the name goes to the Game
    Master; #324 says the upgrade does not move it. *Resolution:* section 13, question 1.
13. **The voice's era rule is a prompt.** Principle 1 prefers code. *Resolution:* acceptable,
    because the voice has no power, and measured by the exam (6.1).

## 13. The open questions of #321, answered

Each is the owner's to confirm.

1. **The name "GM" in game.** *Taken:* on a running server the upgrade does not move it; it stays
   the Sandbox's, and the upgrade notes say how to bind it to the Game Master and give the Sandbox
   a name of its own. On a new installation the first-run setup offers "GM" for the Game Master.
   *Alternative:* the upgrade moves it to the Game Master. *Cost of the alternative:* the team's
   "heal me" tells reach the storyteller with no warning, and a player-facing name changes under
   them. *Cost of the choice:* until the owner acts, MMO players reading "GM" get the team's tool,
   refused to them.
2. **The team's self-service under Official.** *Taken:* off entirely; the team has the game's own
   admin commands, and the audit report shows their use. *Alternative:* a team-only Sandbox whose
   gifts are counted. *Cost of the alternative:* an advantage the service itself hands out, which
   Official exists to prevent. *Cost of the choice:* a teleport for the team is an admin command,
   with no record in this application but the audit report's.
3. **An event's attendance: by character or by account.** *Taken:* by account, from the start. The
   premise of the first answer was wrong: the game's own table `players` holds each character's
   account (`station_id`), and the service reads that database read only, with no game change
   (issue #325's research). The account is kept as a keyed hash, never shown. *Alternative:* by
   character. *Cost of the alternative:* one person with two characters is paid twice.
4. **A rehearsal started by a tell.** *Taken:* left out; it is started in the web application, and
   steered from the game by the Sandbox. *Alternative:* a tell to the Sandbox starts one.
   *Cost of the choice:* one trip to the page per rehearsal.
5. **A character's knowledge of the world: narrow only, or widen too.** *Taken:* narrow only, as a
   sentence in its cast entry; widening is what its own facts are for. *Alternative:* a detail
   that widens. *Cost of the alternative:* a second way to say what a character knows.
6. **A grant by hand over the table under Official** (raised here, conflict 3). *Taken:* refused.
   *Alternative:* approvable. *Cost of the choice:* a real refund above the table is made with the
   game's own commands, and shows in the audit report.
7. **The test list under Official** (raised here, conflict 5). *Taken:* held. *Alternative:* as
   today. *Cost of the choice:* adding a tester asks for the password again.
8. **The ruleset a running server gets** (raised here). *Taken:* Custom as before. *Alternative:*
   Official. *Cost of the alternative:* the GM name stops answering at the next deploy.

## 14. The order of building

As #321 lists the issues. "Seen" is the issue's own "done when", on a deployed server.

| Order | Issue | Depends on | Can start | Done when, seen on a deployed server |
|---|---|---|---|---|
| 1 | #322 A ruleset and a Rules page | This document | At once | Under Official a tell to the Sandbox name by a test character is refused with a sentence; under Relaxed it is answered; both in the activity log with the ruleset; a restart keeps the choice |
| 2 | #323 Official: nobody gets what they did not earn | #322 | After #322 | Under Official a grant by hand to a normal test character is parked and counted; to a character on the test list it goes through; an admin test character asking an agent for credits is refused; the Given page shows each |
| 3 | #324 The Sandbox | #322 | After #322 | Under Relaxed a test character that is not an admin is given an item by the Sandbox; under Official refused; giving to another character refused under both |
| 4 | #325 Events, attendance and a token | #322 (the token on the Rules page); finding the game's token items can start at once | Its research at once | Two test characters at an event get one token each, a third none; a second close or claim gives nothing; the Given page shows it |
| 5 | #333 An audit report | #322 for the test-list lines; finding the game's logs can start at once | Its research at once | An admin test character makes an item and trades it to a normal test character; the day's report shows both |
| 6 | #326 The narrator folded in | Nothing of the ruleset | At once, though listed after | No narrator in the agents list; a words-only Game Master name gets a recap and cannot start a quest, refused in the activity log; set to stories, it can |
| 7 | #327 One Writer; Review feedback a button | Nothing of the ruleset | At once, though listed after | Support, Game Master, Sandbox and Writer listed; a tell to the old Writer name refused; Review feedback runs from its tab |
| 8 | #334 A rehearsal | #322, #324, #327 | After #324 | Under Relaxed a scene step is tried and the journal has no quest; a changed line is heard; "again, over here" by tell; a whole rehearsal pays and records nothing; End leaves nothing; others refused; under Official no buttons |
| 9 | #328 The Agents page, a model for each agent | #322, #324, #326, #327 | After those | Four agents on the Agents page; the Game Master on a stronger model than Support, each turn on its own on the Model use page; the earlier Modes and Names pages gone from the navigation |
| 10 | #329 Fewer pages, a first-run setup | #328 | After #328 | The navigation as in 10.2; an old address opens its place; a fresh stack walked from the first page to an agent that answers |
| 11 | #330 Plain words | #328, #329 | After #329 | Someone new reads each page and says what it is for |
| 12 | #331 Lore | #330 for the words; the tool alias at once | The tool at once | The page is Lore; a turn calls `lore`; a program calling `canon` is answered |
| 13 | #332 Connect a coding agent | #322 (Official's Developer key), #329 | After #329 | A coding agent with a Tester key sets a test character up and is refused another; both in the activity log; the guide followed once |
| 14 | #335 A character knows its world | Nothing | At once | A placed character and a story scene's character answer "who rules the galaxy?" from the setting, do not know a made-up name or a later event, give a NewsNet headline, and remember an ended arc |

**What can start at once:** #322 (everything else hangs on it), #335 (independent), and the
finding-out steps of #325 (the game's token items) and #333 (where the game logs admin commands and
trades). #326, #327 and #331's tool alias do not depend on the ruleset either; #321 lists them later
so that the pages' text is written once.

```mermaid
flowchart LR
    d321["Issue 321<br/>this document"] --> r322["Issue 322, ruleset"]
    r322 --> o323["Issue 323, Official"]
    r322 --> s324["Issue 324, Sandbox"]
    r322 --> e325["Issue 325, events"]
    r322 --> a333["Issue 333, audit"]
    d321 --> n326["Issue 326, narrator"]
    d321 --> w327["Issue 327, Writer"]
    s324 --> h334["Issue 334, rehearsal"]
    w327 --> h334
    s324 --> t328["Issue 328, Agents page"]
    n326 --> t328
    w327 --> t328
    t328 --> p329["Issue 329, pages"]
    p329 --> p330["Issue 330, words"]
    p330 --> l331["Issue 331, Lore"]
    p329 --> c332["Issue 332, Connect"]
    d321 --> v335["Issue 335, voice knows its world"]
```

## 15. Each issue, and its section

| Issue | Sections |
|---|---|
| #322 A ruleset for the server, and a Rules page | [4](#4-the-ruleset), [4.2](#42-the-switches), [11.2](#112-the-stores-migrations-in-outline) |
| #323 Official: nobody gets what they did not earn | [4.2](#42-the-switches), [12](#12-conflicts-and-how-this-document-resolves-them) conflicts 3, 5, 10 |
| #324 The Sandbox agent | [5.1](#51-each-agent), [4.2](#42-the-switches), [11.3](#113-a-name-bound-to-a-role-that-leaves-the-list), conflict 9 |
| #325 An event's attendance and its token | [9](#9-an-events-attendance-and-its-token-325) |
| #326 The narrator folded into the Game Master | [5.2](#52-the-narrator-folded-into-the-game-master-326) |
| #327 One Writer; Review feedback a button | [5.3](#53-one-writer-in-the-web-application-only-327), [5.1](#51-each-agent) |
| #328 The Agents page, a model for each agent | [5.5](#55-a-model-for-each-agent-328), [10.1](#101-the-team-page-328) |
| #329 Fewer pages, a first-run setup | [10.2](#102-the-navigation-329), [10.3](#103-the-first-run-setup-329) |
| #330 Every page in plain words | [10.4](#104-every-page-in-plain-words-330), [2](#2-the-words) |
| #331 Canon renamed Lore | [10.5](#105-canon-renamed-lore-331) |
| #332 Connect a coding agent | [5.4](#54-connect-a-coding-agent-332) |
| #333 An audit report | [8](#8-the-audit-report-333) |
| #334 A rehearsal | [7](#7-rehearsing-a-draft-in-game-334) |
| #335 A character knows its world | [6.1](#61-what-a-character-that-answers-by-itself-knows-335) |

## 16. What was confirmed in code, and what was not

**Confirmed in code**, on `main` at the commit named at the top:

- The roles and their tools, `only`, limits, policies, `inside`, `forStaff`, `was`, the narrator's
  and the author's definitions (`drivers/swg-source/roles.ts`, `drivers/core3/roles.ts`); `refusal`,
  `roleView`, `roleTokensIn`, `insideModes` (`packages/core/roles.ts`).
- `checkName`, `routeTell`, `refusalAnswer` and the admin level read only there
  (`packages/core/route.ts`); the `name` table's columns (`packages/core/store.ts`).
- `needsApproval`, `needsPerson` and a person passing both (`packages/core/approvals.ts`);
  `policyRead` reading `none` for a mode that may not ask nobody (`packages/core/modes.ts`); what
  asks for the password again (`packages/web/again.ts`).
- `holdToBudget` leaving a person's own call out of an agent's day, and `grant` calling it unless a
  gift has a source (`packages/core/gifts.ts`, `drivers/swg-source/gm.ts`); Core3's staff calling
  the same keeper (`drivers/core3/staff.ts`).
- `DEFINED_AGENTS` and the agent rows (`packages/core/agents.ts`).
- Prompt slots by name and job (`packages/core/prompts.ts`), lesson scopes
  (`packages/core/lessons.ts`), `player_note` and `session_blob` keyed by name.
- The story run kept as JSON in the store's key-value rows, a story started only once approved,
  and a scene character's voice built with `world: ""` (`drivers/swg-source/storyrun.ts`); a placed
  character's world with the planet's news (`drivers/swg-source/voice.ts`).
- The Studio service's jobs, `studio.job` keyed by text, the model chosen per job, `cache = None` for the
  voice (`apps/studio/src/studio/models.py`, `db.py`), the runner's `_choice` taking no argument
  (`runner.py`).
- The `payout` table's unique key and `static_item` among the payout kinds (`packages/core/store.ts`,
  `packages/core/arc.ts`); the highest store migration, 34.
- The navigation (`apps/web/src/lib/nav.ts`).

**Not confirmed**, and left to the issue named:

- Where the game writes its customer service log, and any record of trades, mail, bank and bazaar
  transfers (#333): nowhere as it ships, see section 8. Core3's equivalent: not looked at.
- Which of the game's items are tokens (#325): answered, see section 9.
- Whether a placed world-change character writes `near` and `left` as a scene's actor does (#325):
  yes, see section 9.
- Which read tells the service that another player is near a character (#334).
- Whether the game can report a character's account (#325): it need not; the game's database holds it
  (section 9).
- The cost of a voice line with the new blocks, and whether the provider caches a prompt that short
  (#335).
