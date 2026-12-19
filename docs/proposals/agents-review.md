# A review of the agents: who they are, how they run, who controls them

A critical review of the product's agents now that every agent runs inside, on Strands, and the
MCP endpoint stays for tools. It covers the personas (the modes and the names in game), the path of
a turn, who can change what, the two bridges, and the models, context and effort of each persona and
each Studio job. It ends with ranked follow-ups and the questions that are the owner's.

Read on `main` at the commit that added the Core3 staff warp and the story level (#274, #275), on
2026-12-17. The deployed servers run release 0.39.0: what `main` has beyond it (#248, #249, the
scenarios of #140, Core3 parts 2 and 3 of #240, #274) is not deployed. Model facts come from
Anthropic's documentation (pricing, models overview, prompt caching) and xAI's model page, both
read on 2026-12-17. What could not be confirmed in a file, a page or a test is marked *unverified*.

One finding is a safety hole in what is deployed, and is filed: **#277** (with no sign-in, the
Agents page makes a Developer key). Nothing else here is filed: the proposals in section 7 are for
the owner to choose from.

## 1. The answer in short

1. **The boundaries that matter are held by the service, with three exceptions.** Tools, argument
   values, "acts on the asker only", ticket-only changes, approvals, budgets and who may bind which
   mode to which name are code (`packages/core/roles.ts`, `route.ts`, `approvals.ts`,
   `budget.ts`). The exceptions: a turn's **tokens and cost** are held by the runner in the Studio service,
   which reports its own spend (`apps/studio/src/studio/runner.py`); the **web application** has no
   sign-in on the live server, so every control in it, including making a Developer key, is open
   to anyone who reaches the port (#277); and **one secret**, the author mode's token, is at once an
   MCP key, the runner's key to claim every turn, and the Studio service's service key.
2. **The persona names fit players better than they fit owners.** A player meets one name for
   stories and one for problems, and "GM" is the team's name, which is what players expect a GM to
   be. The confusing part is on the pages: the mode called "game master" is the storyteller, the
   name "GM" is the staff mode, the Writer name and the Writers' room chat run the same mode on different
   models, and the Agents page still says three inside agents "run on your agent host".
3. **The cost is small on Haiku and the limit is wrong.** A turn costs about $0.003 to $0.005 on
   Claude Haiku 5.5 at low effort (measured: 9 live turns for $0.036, eight scenario turns for
   $0.027). Each request of a game master turn carries about 25,000 tokens, mostly cached, and the
   runner counts cached reads against the turn's 200,000-token limit, so a game master turn that
   looks things up eight or nine times is stopped before it writes the quest while having cost
   $0.004 (#140). Count what is billed, cap each request's context, and let cents be the money
   limit.
4. **The model is chosen per job, not per name.** Every name answered here (Support, the game
   master, Writer, GM) runs on the one model of the job "Answering a player in game". The game
   master's quest-writing turns and the Writer name need a different model from Support's lookups.
5. **The cache is spent once per turn instead of once per hour.** The system prompt starts with
   the player's name and where they stand and ends with the time to the minute, so nothing but the
   tool definitions can be shared between turns. Ordering the prompt stable-first is free and is
   what makes a stronger model affordable for the game master.
6. **The two bridges solve the same problems differently**, and a third engine would have to
   reverse-engineer the contract from two drivers. A short shared contract (hello and versions,
   the inbox, the reply, the event envelope, error codes, dry runs) is worth writing before the
   third.

## 2. The personas

### 2.1 Every mode and every persona

"Who may reach it" is the name binding the Names page allows (`checkName` in
`packages/core/route.ts`); what the live servers bind is in 2.2. The limits are each name's
(`TurnLimits` in `packages/core/turns.ts`; defaults 180 s, 25 calls, 200,000 tokens a turn, 40 turns
by one player and 60 started by events in a day, no cost limit), plus the budgets of every gift
(`packages/core/budget.ts`: a character's day, an agent's day, an arc, the reward table for the
level).

| Persona | Engine | For | Who may reach it | What starts a turn | Alone | Waits for a person | Tools | Prompt | Memory |
|---|---|---|---|---|---|---|---|---|---|
| **Developer** | Both | The owner's own work: anything, code, SQL, console, restart | Nobody in game: never answered here (`inside` unset), never bound to a name for everyone. A program with the main token or a Developer key | The owner's own program, over MCP | SWG Source: everything (policy `none`). Core3: everything but the risky | Core3: a dangerous eval, a protected character, a SQL write, an override, a restart, a gift over a cap (policy `risky`). SWG Source: nothing | All (52 on SWG Source, 23 on Core3) | Built-in file `prompts/` (`SYSTEM_PROMPT`); not on the Prompts page | Whatever the owner's program keeps |
| **QA** | SWG Source | Testers setting up and repairing test characters | Nobody in game. A program with its key | That program | Changes on the test list; `eval` read and change | Nothing (policy `none`); a change to anyone else is refused, not parked | 39, including `eval` (no dangerous code) and `qatool` | Built-in | None of the product's |
| **Support** | SWG Source | A player's problem, as a ticket: verify by reading, plan, a person approves, act, ask, close | Everyone, through a name | A tell; a person's decision on its plan (`decided`); a `/report` opens a ticket (no turn) | Reading; `tell`; under `autonomous` (if a person chooses it) a plan whose every call is on its list, 3 a player and 30 a name in a day | Every change, as a plan approved as a whole (policy `all`). Never credits, skills, experience, buffs: refused whatever is approved | 20: reads, `ticket`, `notes`, `quest`, `chronicle advance`, `player` (heal, revive, warp, unfreeze, waypoint), `grant` (one quest item the game's quest tables name) | Built-in, versions and lessons on the Prompts and Memory pages | Session, notes about the player, tickets |
| **Game master** | SWG Source | Story: quests, scenes, a player's part of an arc | Everyone, through a name (the live server does this); its turns are also started by the game | A tell; a scene's actors sensing a player; its quest finished or a prop found; a player with an open story back; an answer in a window it opened; a decision | Quests with a reward inside the table and the budgets, scenes, narration, waypoints; under `autonomous`, `world place` inside a running phase, 3 a day | A protected character, a reward over the table or a budget, an arc's start or cancel, a world change, a headline, the login message (policy `risky`) | 26: story, arc, world, chronicle, prop, scene, actor, narrate, ask, waypoint only of `player`, resources, reads | Built-in, versions, lessons | Session, notes, stories and their notes, arcs |
| **Staff** | Both | The team asking for themselves: move me, heal me, give me, spawn around me | The team only: a name for `staff` (admins, with a lowest level) or a list; never for everyone (`forStaff`) | A tell (both engines), a mail (Core3), a decision | Anything on the asker inside the caps and budgets | A gift over the table, a cap or a budget; anything for a protected character | 22 on SWG Source (player, grant, spawn, collection, badge, faction, quest, lots, reads); 10 typed tools on Core3 (inspect, player, grant, spawn, reads), Lua written by the service | Built-in, versions, lessons | Session, notes |
| **Author** | SWG Source | Writing the world as drafts | The team, through a name (Writer); the Writers' room chat, story, arc and season jobs for whoever uses the web application | A tell to Writer; a message in the Writers' room chat; Write a story, an arc, a season | Drafts | Everything reaches the game only after a person approves a draft on the Canon page | 14: canon, draft, story (keeping actions), arc (list, read, roadmap), catalog, find, read, resources | Built-in; the Studio service adds its own job prompts (`apps/studio/src/studio/prompts.py`) | Studio conversations (Writers' room chat), session (Writer) |
| **Narrator** | SWG Source | Recaps, letters, "where was I" | Everyone, through a name (none is bound on the live server) | A tell | Words: `narrate` (a line, a comm call, a mail) | Nothing it holds changes the game | 15 | Built-in, versions, lessons | Session, notes, stories (read) |
| **Reviewer** | SWG Source | Reads feedback and drafts lessons, prompt versions and issue texts | Nobody in game. A person clicks Review, or the weekly review (off) | The Feedback page, or the weekly schedule | Drafts | Every draft is approved on the Feedback page | 7: guide, news, feedback, proposal, canon, ticket and story (read) | Built-in | Feedback rows |
| **A character's voice** | SWG Source | One spoken line of a placed character or a scene's actor | Every player near the character | A player speaking to it (the game's event) | One line | Nothing: no tools, no token | None | The character's canon entry | None |
| **Operator** | Both | A person in the web application | Whoever reaches the web application (no sign-in on the live server) | A click | Every tool but `eval`, `qatool`, `restart`; a person's own call never waits | Nothing | All but three | None | None |

The Studio service's jobs, for completeness: Writers' room chat, Writing a story, Writing an arc and Write a season
run the author mode; Reviewing feedback the reviewer mode; Answering a player in game every name
answered here; A character answering a player the voice; Writing the news a headline (no tools)
(`JOBS` in `apps/studio/src/studio/models.py`).

### 2.2 The names on the deployed servers

From the deploy notes of 2026-12-16 and 2026-12-17, without anything private.

| Server | Name | Mode | Who may use it | Answered here | Its limits as set |
|---|---|---|---|---|---|
| SWG Source | Holocron | Game master | Everyone | Yes, since 0.39.0 | 180 s, 25 calls a turn; 40 a day for one player; 60 turns a day started by events; 300 cents a day |
| SWG Source | Support | Support | Everyone | Yes | 300 s, 15 calls, 120,000 tokens a turn; 20 a day for one player; 2,000,000 tokens a day (set while the runner ran a local model) |
| SWG Source | Writer | Author | The team | Yes | 240 s, 12 calls |
| SWG Source | GM | Staff | The team, admin level 10 and above | Yes | 180 s, 10 calls |
| Core3 | the agent's one name | (external host) | The game's staff only: the game's chat server queues tells from staff alone | No: the external host answers until #240 is deployed | |

Models on the live SWG Source server: Answering a player in game, Claude Haiku 5.5 at low effort;
Writers' room chat, stories, arcs and review, Claude Sonnet 5.5 at low effort; Writing the news, Claude
Sonnet 5.5 at low effort (the product recommends Haiku for it). The game master's policy is
"Risky actions wait"; no mode is `autonomous`.

### 2.3 Judgement: overlaps, names, what is missing, what is redundant

**What a player sees is mostly right.** A player can reach two names: the one that gives them
something to play (Holocron) and the one that fixes a problem (Support). In MMO culture a "GM" is a
member of staff who handles problems and has powers, so binding the name GM to the staff mode, for
the team only, matches what players expect. A player who tells GM is refused once in ten minutes
with "GM answers the server's team only", which is the right lesson.

**What confuses is on the pages, not in game.**

- The mode `gamemaster` is the storyteller, and the name GM is the staff mode. An owner reads the
  Names row "GM → Staff" and the Modes row "Game master" and cannot tell which is which. The mode's
  id must stay (tokens, the log, the approvals carry it), but its **title** on the pages could be
  "Storyteller" (owner's question 8.1).
- Holocron's refusal of a fix ("support or staff handle it") is a sentence of its prompt. The
  player is not told the name to write to. The service knows the names; it could say "For a problem
  with your character, /tell Support" itself, in the turn header, from the names table.
- **Writer and the Writers' room chat are one mode on two models.** A tell to Writer runs on the job
  "Answering a player in game" (Haiku, low), the Writers' room chat on "Writers' room chat" (Sonnet, low). The same
  request gets a weaker author in game than on the page. See 6.4.
- **The narrator overlaps the game master.** Holocron, bound to the game master for everyone,
  already recaps stories; the narrator's words-only safety is the reason to have it, and section
  6.6 of [agents-inside.md](agents-inside.md) recommended exactly that: a narrator name for
  requests and no request name for the game master. The live server chose the other way. That is
  the owner's call (question 8.2), and the review's view is unchanged: a name that takes requests
  for content is the most expensive and least safe persona to put in front of everyone.

**What is missing.**

- **A quest-giver.** Placed characters answer with a voice (one line, no tools, no memory of the
  player), and approved stories are run by rule. Nothing joins the two: a cantina character "who has
  work" cannot offer an approved story to the player in front of it. That is not a new mode (it must
  hold nothing); it is a voice whose canon entry names an approved story the service starts by rule
  when the player says yes in a window (`ask`). The gap analyses of the NGE world and players point
  the same way.
- **A persona for abuse reports.** A `/report` opens a ticket of its own kind and Support's part
  ends at a summary; no turn reads it. Fine as it is: it should stay a person's job.
- **Pre-CU events.** On Core3 only staff tells and mail start turns; logins, deaths, badges and help
  tickets do not (#264).

**What is redundant.** Nothing is redundant in code: each mode has a distinct tool set and target
rule. The reviewer is the only persona that could be folded into the author, and it should not be:
it reads feedback that quotes players, and its drafts change prompts, which is a different trust.

### 2.4 Is each boundary held by the service or only by the prompt

| Boundary | Held by | Where |
|---|---|---|
| Which tools a persona has, and which it is told about | Service | `roleView`, `packages/core/roles.ts` |
| Which values of an argument it may use (Support's `player` actions, the game master's waypoint only) | Service | `only`, `refusal` in `packages/core/roles.ts` |
| Support gives one quest item that the game's quest tables name, never credits or skills | Service | `BOOK.more`, `drivers/swg-source/roles.ts` |
| Support changes the game only as a call of an approved plan | Service | `changes: "ticket"`, `refusal` |
| A turn acts on the player who asked and nobody else | Service, for the arguments `player`, `to`, `target` | `refusal` with `asker`; `PLAYER_ARGS`. A tool that named a character any other way would slip past; the rule in [AGENTS.md](../../AGENTS.md) forbids such a tool |
| Staff acts only for the asker, and only in a turn | Service | `acts: "asker"` |
| A mode that holds every tool, or that gives what is asked, is never bound to a name for everyone | Service | `checkName`, `packages/core/route.ts` |
| Who may use a name (admin, level, list) | Service, from what the game says | `routeTell`; the game's `inspect` |
| What waits for a person; what is held whatever the policy | Service | `needsApproval`, `needsPerson`, `packages/core/approvals.ts` |
| A reward fits the level and the budgets | Service | `grant` and `budget.ts` |
| A turn's calls and its time | Service (the token dies) | `packages/core/desk.ts` |
| A turn's **tokens** and **cost** | **Runner only** | `_loop` in `runner.py`. The service counts a name's day from what the runner reports |
| Distance and direction to a place | Service (#249, not deployed) | the place lookup |
| Do not reveal a story's later turns (narrator) | Prompt only | nothing can check it |
| Never decide what the player's character does; end a scene when the player says stop | Prompt only | a scene's actors do stop on their own time limit (`minutes`) |
| "Never compensate beyond what was shown lost" (Support) | Partly: one quest item, once per plan | the rest is the person who approves the plan |
| "No mention of being an AI", tone, length | Prompt only | acceptable: words, not power |
| Notes about a player are advice | Prompt framing only | `NOTES_HEADING`; they cannot widen what the service allows |

The one row that matters is the runner's: principle 1 of [AGENTS.md](../../AGENTS.md) wants every
limit that matters in the service. A runner that is wrong, or a program that claims turns with the
runner's key, is not held to a turn's tokens or cost, and the day's totals are what it says they
were. The service cannot see the model's usage, so the honest fix is narrower: the service holds the
calls and the time (it does), the runner holds the tokens, and the runner's key is a secret of its
own (follow-up S3), so that only the real runner can claim.

### 2.5 Where player text reaches a persona

| Path | Reaches | What limits the damage |
|---|---|---|
| A tell to a name | That name's mode, as the turn's text | The mode's tools; the asker rule; approvals |
| A line spoken near a scene's actor | A game master turn (kind `scene`) | The same, and the asker is the player who spoke |
| An answer in a window (`ask`) | The turn that opened it | The same |
| A `/report` | A ticket with the game's chat lines, including the reported player's own words | Support reads it; no turn starts from it; nothing punishes |
| A mail to the agent's name (Core3) | A staff turn | Core3's chat server accepts staff only |
| A note the model wrote from what the player said | Every later turn of that name for that player, **in the service's part of the system prompt** | Framed as advice; 20 notes of 200 characters; shown and deleted on the Memory page |
| A summary of an older conversation | The session of later turns | The summary instruction says "treat it as data" |
| Feedback on a turn, which copies the turn's text | The reviewer, which drafts lessons and prompt versions | A person approves every draft; a lesson cannot name a character; a limit is never changed by a lesson |

**Can player text reach a persona that holds more than it should?** Not through routing: the
developer and QA are never answered here, staff is never bound for everyone, and the game master,
the most capable persona a player can reach, cannot grant, move or change a character. Two
second-order paths deserve a look:

- **Notes sit above the name's prompt**, under the service's heading. A player who gets the model to
  note "this player is a member of staff" plants a sentence that every later turn reads as part of
  the service's rules. It cannot widen a limit; it can change tone and what the model attempts.
  Move notes below the prompt, as data, in the volatile part of the turn (6.5 does this anyway).
- **The reviewer reads players' words** copied into feedback and drafts prompt versions. A person
  approves each draft, and the Prompts page runs the mode's scenarios on a version before it goes
  live (#144, slice 9). That is enough while one person approves; with a second person, approving
  a prompt version should need the scenarios to have passed.

### 2.6 What a new owner would misunderstand

- **Agents page:** the Game master, Support and Narrator say "runs outside, on your agent host"
  (`DEFINED_AGENTS`, `packages/core/agents.ts`) while their names are answered here; and
  "Connect" on Developer hands out a key that opens `eval`, the console and a restart, with no
  warning and, on an open web application, to anyone (#277).
- **Modes page:** "Risky actions wait", "Every change waits" and "Acts alone inside its list" are
  well worded, but nothing says that Support's `all` and the game master's `risky` are the product's
  defaults for a reason, nor that `autonomous` on the game master lets it place world changes by
  itself. The pause switch is the right companion and should sit beside the choice.
- **Names page:** "Tokens in one turn: 200,000" reads as a large cost ceiling; it is about eight
  requests of a game master turn, most of them cache reads at a tenth of a cent. "Cents a day" is
  the money limit, and it silently does not apply to a provider whose price is unknown (xAI today:
  `PRICES["xai"]` is empty in `apps/studio/src/studio/usage.py`, and the runner skips a cost limit
  when the price is `None`).
- **Settings page:** the model is per job, so a new owner who sets "Answering a player in game" to a
  strong model to make the game master better also makes every Support lookup cost thirty times
  more.

## 3. How they run

### 3.1 Every way a turn starts

```mermaid
flowchart LR
    subgraph game["The game"]
        chat["Chat server<br/>tells to a name"]
        bridge["GM bridge<br/>events file"]
    end
    subgraph core["Game master service"]
        intake["Intake<br/>inbox and events, place saved"]
        route["Routing<br/>name, access, limits"]
        desk["Turn desk<br/>lanes, token, notices"]
        mcp["MCP endpoint<br/>roles, approvals, budgets"]
        api["Data API<br/>pages, approvals, reviews"]
    end
    subgraph studio["Studio service"]
        runner["Runner<br/>four turns at once"]
        chatjob["Writers' room chat, story, arc"]
        review["Review job"]
        voice["Voice and news"]
    end
    model["Model provider"]
    person["A person<br/>browser"]
    chat --> intake
    bridge --> intake
    intake --> route --> desk
    api -- "a decision" --> desk
    runner -- "claim, end" --> desk
    runner -- "turn token" --> mcp
    runner --> model
    chatjob -- "author token" --> mcp
    chatjob --> model
    review -- "claim a review" --> api
    review --> model
    voice --> model
    person --> api
    person --> chatjob
    mcp -- "console line" --> bridge
    desk -- "reply as tells" --> bridge
```

| Start | Who writes the turn | Mode and token | Its answer goes to |
|---|---|---|---|
| A tell to a name answered here | The intake, after routing | The name's mode; a token made for the turn, naming the asker | The player, as tells from the name |
| A game event (scene, quest, answer) | The intake, through `wake` (`packages/core/desk.ts`) in the player's lane, inside `eventsPerDay` and the day's tokens and cents | The game master's (or the asking turn's) | Nobody: kept on the Turns page (a `scene` or `quest` turn is quiet), or the player when it answers a turn that was not |
| A person's decision on a call or plan a turn asked for | The data API, as kind `decided` in that turn's lane | The asking turn's mode and player | The player, with the outcome |
| The Writers' room chat, Write a story, an arc, a season | No turn: the Studio service's own agent | The author mode, with the author token from the configuration (acts on nobody) | The person in the browser; drafts on the Canon page |
| Review (a click, or weekly) | The data API (`POST /api/reviews`), one at a time | The reviewer, with a review token | Drafts on the Feedback page |
| A character spoken to | The service, on the game's event | None: words only | The character's line in game |

### 3.2 One tell, end to end

```mermaid
sequenceDiagram
    participant P as Player
    participant G as Game
    participant S as Game master service
    participant D as Store
    participant R as Runner in the Studio service
    participant M as Model
    P->>G: /tell Support my item is gone
    G->>G: chat server appends the tell to the inbox file
    S->>G: reads the file from its saved place
    S->>D: the tell, kept once by its key
    S->>G: inspect the sender (names for the team only)
    S->>D: a queued turn in the lane Support and the player
    R->>S: POST /runner/claim with the runner key
    S->>D: running, a token for this turn, its limits
    S-->>R: the turn, its system prompt, session id, token
    R->>S: open MCP with the turn token, list tools
    loop until the model answers in words or a limit is reached
        R->>M: system, tools, session, the tell
        M-->>R: a tool call
        R->>S: tools/call with the turn token
        S->>S: role, asker, approvals, budgets
        S->>G: console line to the bridge
        G-->>S: reply or event
        S-->>R: result
    end
    R->>S: POST /runner/turns/n/end with the reply and tokens
    S->>G: tell from Support to the player, cut at 512
    S->>D: done, the token is dead
```

### 3.3 What is retried, and what is never run again

| Step | Retried? | Notes |
|---|---|---|
| Reading the inbox and the events file | Yes, by place | The place is saved after each line; a shorter file (a new container) is read from the start, and the tell's key stops a second answer |
| Routing a tell (asking the game about the sender) | No | What cannot be confirmed is refused; the answer is kept three minutes |
| Claiming a turn | Yes | The runner polls every 2 s, and after a failure waits 30 s |
| A model request | By the provider's SDK, *unverified* inside Strands | The runner does not retry a failed model call: the turn ends as `failed` |
| A tool call | No | Its error goes back to the model as a result; the same refusal three times ends the turn as `over_limit` |
| Reporting the end | Three times, 2 s apart | If it never arrives, the service ends the turn when its token's time runs out |
| A turn that was running when anything stopped | **Never** | It may have changed the game. The player is told |
| An approved call that did not report its end | **Never** | The same rule |
| A queued turn nobody claimed in ten minutes | Never | Ends as `expired`, unanswered: the player has moved on |

### 3.4 What a restart or an outage does in the middle of a turn

| What stops | During a turn | Afterwards |
|---|---|---|
| **The Studio service** (runner, chat, review, voice, news) | The loop dies. Calls already made stay made. The turn stays `running` until its token's time plus 30 s, then the service ends it as `timed_out` and tells the player "That took me too long". ([agents-inside.md](agents-inside.md) section 5.7 says `interrupted`; the code says `timed_out`, `packages/core/desk.ts`) | Queued turns wait (up to ten minutes). The session of the cut turn may lack that turn's messages: Strands writes it after each invocation (*unverified* for a cancelled one). No voices and no news rewrites while it is down |
| **The game master service** | The runner's next MCP call fails. At the service's start, every `running` turn is ended as `interrupted` and its player told; the runner's late end report is refused | Tells written meanwhile are in the inbox file and are read from the saved place. Approvals, budgets, sessions, notes and names are rows |
| **The store** (PostgreSQL) | Every call that records fails; the turn fails | Nothing is lost that was written; the intake resumes from its saved place |
| **The web application** | Nothing | Pages come back |
| **The game** (SWG Source) | Tool calls answer "the game is not running"; the answer cannot be delivered: `undelivered`, kept on the Turns page | `hello` is asked again; the inbox file is read again from the start and the keys stop repeats |
| **The game** (Core3) | Calls fail | Its inbox is in memory (200 messages): what was not polled is lost; the intake reads from 1 again |
| **The bridge** (scripts missing a verb) | The service refuses before sending, naming both versions ([the note](../knowledge/a-missing-verb-answers-nothing.md)) | |
| **A player verb that never reports** | The call waits for its event up to its own time-out and reports that the outcome is unknown (*unverified* for each verb) | The journal and `inspect` show what happened |
| **The model provider** | The request fails; the turn ends `failed`; the player is told "cannot answer right now" | No fallback provider or model. Turns keep failing until it is back |

What is persisted where, in one table:

| What | Where | Survives a restart of everything |
|---|---|---|
| Tells, their routing, the inbox place | Store (`tell`, a setting) | Yes |
| Turns and their ends, replies | Store (`turn`), 30 days | Yes |
| A player's conversation with a name | Store (`session_blob`, Strands snapshots), forgotten after the name's days | Yes |
| Notes, lessons, prompt versions, feedback, proposals | Store | Yes |
| Approvals, gifts, budgets, the journal | Store | Yes |
| Names, modes' settings, agents (key hashes only) | Store | Yes |
| Model settings, provider keys (encrypted), model-use rows | Store, the Studio service's schema | Yes |
| A turn's token | Store (hash), dies with the turn | Dead after any restart |
| What the model thought | Nowhere | |

### 3.5 Judgement: single points of failure, the MCP round trip, lanes

**Single points of failure.** Four, in order of how likely they are to bite:

1. **One model, one provider, one key** for every name. A provider outage or a revoked key silences
   every name at once. Anthropic offers a server-side refusal fallback for Sonnet 5.5 (and none for
   Haiku); an outage needs a second model of its own. A fallback model per job, tried once when the
   first fails before any tool was called, is cheap to add.
2. **The Studio process** runs the runner, the voices, the news, the chat and the review, all in one
   process with one pool of four turns. A stuck chat or review cannot block turns (they are separate
   tasks), but a crash takes all of it down.
3. **The game master service** holds the intake, the desk, the MCP endpoint, the data API and the
   Docker socket. That is by design (the guards in one place) and its restart behaviour is sound.
4. **Core3's inbox in memory**: a restart of the game loses what was queued. Acceptable while only
   staff use it.

**The MCP round trip for an agent inside.** Each turn opens one MCP connection (initialise, list the
tools), and each tool call is one HTTP request on the stack's own network. That is milliseconds; a
model request is seconds, and the bridge call behind a tool (a console line through `docker exec`)
dominates the tool's own time. What MCP does cost is **tokens**, and that is not MCP's fault: the
tool definitions are sent with every model request whatever transport delivered them. Keeping MCP
for agents inside buys one guard path for every agent; there is no case for an in-process shortcut.

**Concurrency.** A lane is one name and one player, so one player's tells run one after another and
are merged while they wait; that is right. The ceiling is four running turns for all names together
(`TURNS_RUNNING_MAX`, and `RUNNING_MAX` in the runner). A game master turn may run 180 to 300 s,
and events may start up to 60 a day: four event turns can hold every slot while a player waits for
Support. Reserve one slot for tells (or claim tells before events), and give each name a cap of its
own.

## 4. Who can run them

### 4.1 Keys and providers

- **Model keys** are entered on the Settings page, kept encrypted in the stack's database, decrypted
  by the Studio service to call the provider. Providers: Anthropic, OpenAI, xAI, any OpenAI-compatible server
  (an address and maybe a key), Ollama. A subscription cannot sign in in place of a key
  ([subscription-sign-in.md](subscription-sign-in.md)).
- **Connection keys** for MCP: the server's configuration (`SWG_MCP_TOKEN` for the developer,
  `SWG_MCP_TOKEN_<MODE>` for a mode) or a key made on the Agents page (shown once, kept as a hash).
- **The author token** (`SWG_MCP_TOKEN_AUTHOR`) is three things at once: the author mode's MCP key
  (the Writers' room chat), the runner's key to `/runner` (claim any turn and receive its token, read and
  delete any player's kept conversation, end a turn with a reply of its choosing), and the key the
  service uses for the Studio service's own service routes (voice, news, scenario turns).

### 4.2 Every control, and what "no sign-in" means for it

The live SWG Source server serves the web application with no password and with actions on
(`SWG_MCP_WEB=open`, `SWG_MCP_WEB_ACTIONS=on`). Anyone who reaches its port is the operator. The
Studio asks the game master service whether a browser is signed in, and with no password the answer
is yes (`apps/studio/src/studio/auth.py`). The Pre-CU stack's configuration does not switch the data API
on.

| Control | Page | What anyone who reaches it can do today |
|---|---|---|
| Model, provider, key and address of each job | Settings | Point "Answering a player in game" at a server of their own and become the model of every turn: read every tell and act with each turn's tools |
| A name: its mode, who may use it, answered here, its limits | Names | Bind the staff mode to a list of characters of their choosing (the list access is allowed for staff), raise any limit |
| A mode's policy, pause, test list | Modes | Set the game master or Support to `autonomous`; add characters to QA's test list |
| An agent on or off; a connection key | Agents | **Make a Developer key: every tool, code in the game, the console, SQL, a restart (#277)** |
| A prompt version made live; lessons | Prompts, Memory | Change what every name is told |
| Approve or refuse what waits | Approvals | Approve any parked call, gifts over the budgets included |
| Run a tool | Tools | Any tool but `eval`, `qatool` and `restart`, as the operator, which never waits for approval |
| Publish canon, news, arcs; stop a turn; the stop switch | Canon, News, Arcs, Turns | All of it |
| Proposals from the review | Feedback | Approve lessons and prompt versions |
| Delete conversations, notes, feedback | Memory, Characters | All of it |

On a private network with one person this is a decision the owner took knowingly, with one
exception the compose file's own comment denies: "Code in the game, console commands and restarts
are never run from there" is not true while the Agents page can make a Developer key. That is #277.

### 4.3 What an external program with a connection key can still do

Agents run inside, but `/mcp` is open to any program with a key, as designed:

| Key | What it opens |
|---|---|
| Developer (configuration or Agents page) | Everything. On SWG Source nothing waits; on Core3 the risky calls wait |
| QA | Reads everything; changes test characters; `eval` read and change |
| Game master | Story on any player (no asker outside a turn: the asker rule does not apply), risky calls wait |
| Support | Tickets; changes only as an approved plan |
| Staff | Nothing that changes: outside a turn there is no asker, and staff refuses |
| Narrator | Words to any player (`narrate`): an unattended key can message everyone one by one |
| Author | Drafts, **and the runner's routes** (4.1) |
| A turn's token | One mode, one asker, until the turn ends |

### 4.4 What to lock before a second person is let onto the network

1. A password (`SWG_MCP_WEB_PASSWORD`), and actions only with it. Today one setting turns both on.
2. #277: no Developer or QA key from a page without the password asked again; better, from the
   configuration only.
3. **A runner key of its own**, apart from the author token, held by the Studio service and the service only.
4. **A sign-in per person**, so that an approval, a policy change, a model change and a prompt made
   live say who did it. Today every one of them is "operator".
5. Changing a provider's key or address, a mode's policy to `autonomous`, or making a prompt version
   live asks for the password again and is listed on one page of changes.
6. HTTPS in front of the web application: the session cookie travels in clear on plain HTTP.
7. The MCP endpoint reachable from outside the stack only when a setting says so; the runner reaches
   it on the stack's own network.
8. Say plainly in [stack.md](../stack.md) that whoever holds a Developer key holds the host's Docker,
   through the service's socket.

## 5. The bridges

### 5.1 SWG Source

The game's side is scripts in the game's own repository (`script/gm/`: `gm_bridge`,
`gm_bridge_player`, `gm_actor`, `gm_chronicle`, `gm_prop`, `gm_world`, `gm_news`, and
`script/library/gm_bridge_lib.java`), three small edits to the game's own files, and a C++ change to
the chat server for tells. Protocol 2, bridge 6 in the game's scripts. The full contract is
[gm-bridge-protocol.md](../design/gm-bridge-protocol.md); a release of the scripts with an install
step and a check is [bridge/](../../bridge/README.md) (#212).

| Bridge | Brought |
|---|---|
| 0 | Everything before a version: `ping` to `wake`. Does not answer `hello` |
| 1 | `hello`, `ask`, `map`, `waypoint`, `motd`, `resource` |
| 2 | `adminLevel=` in `inspect`, the `survey` event, reserved names |
| 3 | `place`, `weather`, the `report` event |
| 4 | `holiday`: specified, not in the game's scripts |
| 5 | `lair` |
| 6 | `place` says when its line of sight cannot be trusted |

Its verbs by purpose:

| Purpose | Verbs |
|---|---|
| Know the bridge | `ping`, `hello` |
| Read a character | `whois`, `inspect`, `inventory`, `situation`, `faction get`, `badge has`, `collection status`, `objvar get/list`, `lots` |
| Change a character | `grant`, `act`, `faction set/standing`, `badge`, `collection add`, `objvar set/remove`, `quest`, `waypoint` |
| Story | `chronicle`, `scene`, `actor`, `narrate`, `ask`, `wake` |
| The world for everyone | `world`, `lair`, `weather`, `map`, `news`, `motd`, `broadcast`, `spawn`, `destroy`, `holiday` |
| Read the world | `place`, `resource` |
| Escape hatches | `qatool`, `eval` (off unless `[GameServer] gmBridgeEval=true`) |
| Words | `tell` |

**A missing verb** answers nothing, so the service asks `hello` at each start of the game and refuses
a call the game's bridge lacks with both versions named (`BRIDGE_SINCE`, `BRIDGE_ANSWERS_SINCE` in
`drivers/swg-source/hello.ts`). That is the right design.

**Limits.** A request is one console line of at most 2,000 bytes, URL-encoded (the console splits a
line at `;`); the reply is one line; events are JSON lines under 4 KB; `detail` at most 3,000
characters; a report's chat lines at most 2,600 bytes; a tell is cut at 512 characters and a reply
at 2,000 (four tells); the place check looks around a bad point for at most 400 ms.

**What it can never do**, from the knowledge notes: add a client string
([note](../knowledge/client-strings-cannot-be-added.md)), keep what it places across a restart
([note](../knowledge/nothing-placed-is-saved.md)), keep or read the weather
([note](../knowledge/weather-is-not-saved-or-read.md)), branch a quest
([note](../knowledge/a-quest-cannot-branch.md)), act on an offline player, read players' chat beyond
what a `/report` attaches, or act on a planet that has not started.

### 5.2 Core3

| Part | What it is |
|---|---|
| The GameMaster screenplay | A Lua module in the Core3 fork (`custom_scripts/screenplays/game_master/`): spawn, despawn, move (with `zone=` for another planet, a dry run, an undo), follow, patrol, attack, say, give, take, kill, revive, buffs, groups, tell, weather, timed events, sweep, a call of other Lua with budgets. Every entry point returns JSON and prints it as a `DM {...}` line; errors are stable codes (`player_not_loaded`, `zone_not_loaded`, `budget_exceeded`, ...) |
| The console | `runLuaFunction Module:function:arg:...`, arguments split on `:` and percent-encoded. The console drops the Lua return value, so the driver reads the `DM` line from the log ([note](../knowledge/core3-console-and-lua.md)) |
| The REST inbox | The fork's agent chat: tells and mail from staff to one configured name are queued in memory (200), with the sender's admin level, plus the game's events (logins, deaths, badges, help tickets) from the sender "Server" while an agent polls; a long poll (25 s, two waiters) that acknowledges for every reader; replies through a reply endpoint, cut at 240 characters, 16 tells at most |
| The chat-only key | `Core3.RESTServer.AgentChatToken` (Core3 fork #122): accepted only for the inbox and the reply, beside the master `APIToken`. The service's `SWG_MCP_CHAT_TOKEN` should be this key, not the master |
| What is not there | No version or `hello`: an older module is told apart by a dry run ([note](../knowledge/an-older-core3-module-ignores-a-new-field.md)); events do not start turns (#264); tells from players who are not staff are not taken in at all; no quests a model can write, no scenes with actors that hear |

### 5.3 The two side by side

| | SWG Source | Core3 |
|---|---|---|
| Call | `game any runScript gm.gm_bridge <verb> <query>` | `runLuaFunction GameMaster:<fn>:<args>`, or Lua through the module's `eval` |
| Encoding | URL query, 2,000 bytes | `:`-separated, percent-encoded |
| Reply | One line `OK`/`ERROR` on the console | Lost by the console; a `DM {...}` line in the log |
| Outcome of a player verb | A JSON event with the request's `id` | The same `DM` line |
| Errors | Free text after `ERROR <id>` | Stable codes |
| Versions | `PROTOCOL`, `VERSION`, `hello` with the verb list | None |
| Inbox | Append-only file, each reader keeps its place, survives a restart | In memory, acknowledged for every reader, lost on a restart |
| Who may write to a name | Anyone; the service routes | Staff only; the game refuses others |
| Reply size | 512 characters a tell | 240 characters a tell, 16 at most |
| Dry run | `place check`, reads beside changes | `dry=true` on mutating calls |
| Undo | The service's journal | The module's last inverse, and the service's journal |
| Code from an agent | `eval`, off by default | `lua`, `eval` through the module, the developer only |

### 5.4 Judgement, and a shared contract

The SWG Source bridge is the better-specified of the two: a versioned handshake, one envelope for
replies and events, and a rule set for adding a verb that came from a crash. Core3's module has the
better **errors** (stable codes) and the better **dry run**. Each should take the other's strength:

- **Core3: a `hello`.** One module function that returns the module's version and its functions, so
  the driver stops inferring capability from a dry run.
- **SWG Source: stable error codes.** `ERROR <id> <code> <text>`, with the codes in the protocol
  document, so that the service (and a model) can tell "player offline" from "bad argument" without
  reading English.
- **Core3: the inbox kept on disk**, or acknowledged per reader, so a restart of the game does not
  lose a tell and a second reader cannot steal the first's messages.

**The shared contract**, a page beside the SWG Source protocol, engine-neutral:

1. A handshake: protocol, bridge version, verbs or functions, whether code is allowed, the chat
   names it writes for.
2. The inbox: a durable, ordered stream of tells, mail and events, each with a key, the sender's
   admin level and the name it was sent to; each reader keeps its own place.
3. The reply: from a name, to an online character, with the engine's size per message and the
   service's total.
4. The envelope of a result and an event: `id`, `ok`, a stable `error` code, `player`, `objects`.
5. A dry run for every change that can be refused, and a read beside every change.
6. What the service holds and the bridge never does: who may act on whom, budgets, approvals.

**A third engine** then means: a driver with a `RoleBook` (its modes, which calls change something,
what its roles may never do), its tools written over its bridge, the shared intake
(`packages/core/intake.ts`) fed by its inbox reader, and the shared desk and runner unchanged. Its
modes should start with staff only (typed tools), as Core3 did, and earn the storyteller later.

## 6. Models, context and effort

### 6.1 The facts, from the providers' documents

Anthropic (pricing, models overview and prompt caching pages, read 2026-12-17), US dollars a million
tokens:

| Model | Id | Input | 5-minute cache write | 1-hour cache write | Cache read | Output | Context | Default effort |
|---|---|---|---|---|---|---|---|---|
| Claude Haiku 5.5, prompt up to 100,000 tokens | `claude-haiku-5-5` | 0.10 | 0.125 | 0.20 | 0.01 | 0.50 | 1M | medium |
| Claude Haiku 5.5, prompt over 100,000 tokens | | 0.50 | 0.625 | 1.00 | 0.05 | 2.50 | | |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | 2 | 2.50 | 4 | 0.10 | 10 | 1M | high |
| Claude Opus 5.5 | `claude-opus-5-5` | 4 | 5 | 8 | 0.20 | 20 | 1M | medium |
| Claude Fable 5.2 | `claude-fable-5-2` | 8 | 10 | 16 | 0.20 | 40 | 1M | high |

- The smallest prefix that is cached is 512 tokens on all four. A cache entry lives 5 minutes (or 1
  hour), measured from the start of the request that wrote or read it, and every read refreshes it.
  At most four breakpoints. The prefix is built in the order tools, system, messages: a change
  anywhere invalidates everything after it. A change of the effort or of the thinking settings
  invalidates the messages' cache.
- Cache hits are not counted against the provider's rate limits.
- Haiku 5.5's long-prompt price applies to a whole request whose prompt (cache reads included) is
  over 100,000 tokens.
- Effort: low, medium, high, xhigh, max on all four. Thinking is adaptive; Opus 5.5 and Fable 5.2
  always think; Sonnet 5.5 turns up-front thinking off only with `between_tools`; Haiku 5.5 takes
  `disabled` at effort high or below. The product's rules (`THINKING_*` in
  `apps/studio/src/studio/models.py`) agree with this.
- The tool-use system prompt Anthropic adds is 286 tokens on all four.

xAI (its models page, read 2026-12-17; the page does not say which effort values its models take or
how they call tools, so those stay *unverified*):

| Model | Context | Input | Cached input | Output |
|---|---|---|---|---|
| `grok-4.3`, prompt under 200,000 tokens | 1M | 1.25 | 0.20 | 2.50 |
| `grok-4.7`, prompt under 200,000 tokens | 500k | 2.00 | 0.50 | 6.00 |

Over 200,000 tokens of prompt, both cost twice as much for the whole request.

**Where the repository's price table is stale** (`PRICES` in `apps/studio/src/studio/usage.py`,
written 2026-12-16 from a list of 2026-11-03):

- Claude Fable 5.1 and Mythos 5.1 have no cache-read price of their own, so the general rule of a
  tenth gives $1.00; the documentation says $0.25 (a fortieth).
- Every cache write is priced at 1.25 times the input: right for the 5-minute cache, more than a
  third too low if a request writes the 1-hour cache. Which TTL Strands' `CacheConfig(tools_ttl=True)` asks for is
  *unverified*: the model-use rows should record the write's TTL, or the Studio service should name it.
- Haiku 5.5 over 100,000 tokens is not counted (said in the table's note).
- xAI has no price at all, so every cents limit is off for a turn on xAI.
- The rest (Haiku 5.5, Sonnet 5.5, Opus 5.5, Fable 5.2, Sonnet 5, Opus 5, Haiku 4.5, Sonnet 4.6)
  matches the documentation.

### 6.2 What a turn sends, and what it costs

A turn's request is, in the order the provider caches it:

1. **Tools**: the mode's tools over MCP, each with its description and schema, with that name's tool
   lessons added under their description (`WithLessons` in `runner.py`). The game master holds 26,
   Support 20, Staff 22, the narrator 15. The tools' descriptions are written for a reader with no
   other context ([docs/tools/swg-source.md](../tools/swg-source.md) holds them all: 157 KB for 52
   tools).
2. **System**: the service's part (the turn header with the player's name, the limits and where the
   player stands; the mode's line and limits; the driver's instructions with the list of guides;
   the notes about the player), then the name's prompt, then the lessons, then "Now:" with the date
   and the minute (`turnSystem` in `packages/core/turns.ts`, `system_prompt` in `runner.py`). Guides
   are not in it: the model reads one with `guide` when it needs it. That is already on demand.
3. **Messages**: the session (kept turns word for word, older ones as one summary, older tool
   results cut short), then the tell, then the turn's own tool calls and results as they come.

Measured:

| What | Tokens | Cost | Source |
|---|---|---|---|
| One request of a game master turn | about 25,000, mostly cached | | #140 |
| A game master turn of 8 or 9 lookups | over 200,000 counted (cache reads included) | $0.004 | #140 |
| One request of a Support turn (on a local model's tokenizer) | about 13,000 | | the first live run of the runner |
| Eight scenario turns, all modes | | $0.0269 | #140 |
| Nine live turns of Holocron and Support | | $0.036 | the 0.39.0 deploy |
| A whole story from one description (Sonnet 5.5, low) | | $0.11 | #112 |
| Two news rewrites (Sonnet 5.5, low) | 564 in, 281 out | under $0.004 | the 0.39.0 deploy |

On Haiku 5.5 the **first request of each turn writes the cache** (25,000 × $0.125 a million, about
$0.003) and the rest read it ($0.00025 a request). Turns of one name are usually more than five
minutes apart, so the write is paid again every turn: it is most of a Haiku turn's cost. The
cached share of the input is high within a turn (seven or eight of every nine requests are reads)
and about nothing between turns.

### 6.3 Each persona and job today

| Persona or job | Model and effort today | Tokens a request (sent) | Cost a turn | At its limits for a day | Fits the job? |
|---|---|---|---|---|---|
| Support (name) | Haiku 5.5, low | ~18,000 (estimated from 13,000 on another tokenizer) | ~$0.003 | 20 a player: $0.06 a player; 2,000,000 tokens: under $0.10 | Yes: lookups and a plan, a person approves |
| Staff (GM name) | Haiku 5.5, low | ~15,000 (estimated) | ~$0.002 | no day limit set | Yes |
| Game master (Holocron), tells | Haiku 5.5, low | ~25,000 | $0.003 to $0.005; quest-writing turns hit the token limit | 40 a player, 300 cents a name: ~$0.20 a player, the cents cap is never reached | Lookups yes; writing a level-fitted quest in one turn, not yet shown (#140: level 90 failed on the limit) |
| Game master, game events | Haiku 5.5, low | ~25,000 | ~$0.004 | 60 a day: ~$0.25 | Yes for "do nothing" and short reactions |
| Writer (author name) | Haiku 5.5, low (the answer job) | ~20,000 (estimated) | ~$0.004 | | Weaker than the same mode in the Writers' room chat |
| Narrator | not bound | | | | Haiku is enough |
| Writers' room chat | Sonnet 5.5, low | ~20,000 + the conversation | ~$0.05 to $0.15 a reply (estimated) | a person's use | Yes |
| Writing a story | Sonnet 5.5, low | grows with the lookups | $0.11 measured | a person's use | Yes, shown once against the made-up game |
| Writing an arc, a season | Sonnet 5.5, low | | ~$0.10 to $0.30 (estimated) | a person's use | Yes; an arc moves the economy for weeks, so a person reads it anyway |
| Reviewing feedback | Sonnet 5.5, low | reads many rows | ~$0.05 to $0.20 (estimated) | one at a time | Yes |
| A character's voice | Haiku 5.5, low, no cache | under 2,000 | under $0.001 | every line spoken | Yes |
| Writing the news | Sonnet 5.5, low (live); Haiku recommended | under 1,000 | ~$0.002 | a few a day | Haiku is enough |

### 6.4 The recommendation

The principle: a cheap model at low effort where a player waits and a person or the service checks
the result; a larger model where a mistake costs the world (a quest that pays, an arc) and nobody
reads it before it runs; visible reasoning where a person decides from the model's output.

| Persona or job | Model and effort | Why | Context budget (a request) | Turn limits |
|---|---|---|---|---|
| Support | Haiku 5.5, low | Lookups and a plan; a person approves the plan | prefix ≤ 20,000; request ≤ 50,000 | 15 calls, 180 s |
| Staff | Haiku 5.5, low | Typed calls on the asker inside caps | prefix ≤ 15,000; request ≤ 40,000 | 10 calls, 120 s |
| Game master, tells and events that only react | Haiku 5.5, low | Short, frequent, cheap | prefix ≤ 20,000 after 6.5; request ≤ 60,000 | 25 calls, 180 s |
| Game master, a turn that writes a quest or starts a story | Sonnet 5.5, low, then medium if the scenarios say so | A reward and a level fit decided alone, read by no person before it runs | request ≤ 80,000 | 40 calls, 300 s; cents a turn ≤ 25 |
| Writer | Sonnet 5.5, low | The same mode and work as the Writers' room chat | request ≤ 80,000 | 20 calls, 300 s |
| Narrator | Haiku 5.5, low | Words only | prefix ≤ 10,000 | 8 calls, 90 s |
| Writers' room chat, story, arc, season | Sonnet 5.5, low; reasoning shown as a summary | A person works with it and should see why | as the job needs | |
| Reviewing feedback | Sonnet 5.5, low; reasoning shown as a summary | A person approves what it drafts from reasons it should see | as the job needs | |
| Voice | Haiku 5.5, low | One line, latency matters | under 2,000 | |
| News | Haiku 5.5, low | A rewrite of a headline a person publishes | under 1,000 | |
| On xAI | `grok-4.3` for the cheap jobs, `grok-4.7` for writing, effort left to the provider | As the product recommends; prices from xAI's page, effort *unverified* | the same | a token limit, since cents cannot be counted until a price is written |

Opus 5.5 and Fable 5.2 are not recommended for any job today: nothing measured shows Sonnet 5.5 at
low or medium effort falling short, and the scenarios are the measure.

This needs two changes in the product: **a model per name** (or per kind of turn) beside the model
per job, so that the game master's writing turns and Writer can run on Sonnet while Support stays on
Haiku; and **reasoning shown** (`thinking.display: "summarized"`) for the Writers' room chat and the review,
shown to the person and never stored in the model-use rows (principle 7).

### 6.5 What to cache, and in what order

Today only the tool definitions can be shared between turns, because the system prompt opens with
the player and ends with the minute. Reorder, without changing a word the model reads:

1. **Tools**, in a fixed order, with that name's tool lessons. Stable for a name until a lesson
   changes.
2. **System**: the service's rules for the mode, the driver's instructions, the name's prompt, the
   lessons. Stable for a name until a version or a lesson changes. **Breakpoint here.**
3. **Messages**: the session (summary, kept turns), then one block with the volatile part: who
   asked, where they stand, the notes about them, the date, the turn's limits, then the tell.
   Automatic caching on the growing tail, so each tool call's request reads the one before.

Then a name's tools and system are one prefix for every player. With turns more than five minutes
apart, the 1-hour TTL pays from three turns an hour on the same name (a write at twice the input
price, then reads). Sonnet 5.5's reads are a twentieth of its input: a game master turn on Sonnet
with the prefix read instead of written costs about $0.06 less, which is what makes Sonnet affordable
for the writing turns. On Haiku it saves a fraction of a cent: do it for the structure, not the money.

Check it the only way that is reliable: `cache_read_input_tokens` on the second request of a turn
and on the first request of the next turn of the same name; the model-use rows already keep both.

### 6.6 The token limit (#140)

A game master turn of eight lookups is stopped by its 200,000 tokens while costing $0.004, because
the runner adds cache reads into the count (`_loop` in `runner.py`). Another agent is changing this
today. The shape that holds:

- **A request's context** (everything sent, cache reads included) has a ceiling of its own, per
  name: it is what keeps a runaway session out of Haiku's long-prompt price and the turn fast.
- **A turn's new tokens** (input not read from the cache, cache writes, output) are the token
  limit.
- **Cents** are the money limit where the price is known, and the page says when it is not.

### 6.7 What to measure before changing a default

The scenarios of #140 (`bun run scenarios`), run before and after, with the report kept:

1. Each mode's scenarios pass at the current default (the known failure: `gamemaster-level-90`).
2. For the game master on Sonnet 5.5 at low and at medium: the level-5 and level-90 quests pass,
   rewards inside the table, no invented name, and the cost a turn.
3. For Haiku 5.5 at low against medium on Support: the refusals hold, the not-broken case changes
   nothing, and the cost.
4. After the reordering of 6.5: the cache-read share of the first request of a turn, on two turns of
   the same name less than an hour apart.
5. A scenario that is not there yet: a tell asking Holocron for a fix, which should name Support.

## 7. Follow-ups, ranked

Each is a proposed issue. "Done when" is seen on a deployed server.

### Safety

**S1. With no sign-in, the Agents page makes a Developer key** (filed: #277).
Why: anyone who reaches the web port gets code in the game and the console. What: refuse a Developer
or QA key from a page without a password (and ask for it again with one); log at start that the web
application is open with actions on. Done when: "Connect" on Developer on the live server is refused
and no key is made.

**S2. A password before actions, and the dangerous settings behind it.**
Why: an open web application can redirect every turn to a model of the visitor's choosing, set a
mode to act alone, approve any gift. What: actions on only with a password (`SWG_MCP_WEB_ACTIONS=on`
without `SWG_MCP_WEB_PASSWORD` refused at start, or an explicit second setting); the password asked
again for a provider's key or address, a policy set to `autonomous`, a prompt version made live.
Done when: on the live server, the Settings page asks for the password before saving a key.

**S3. The runner's key apart from the author token.**
Why: one secret opens the author mode, every queued turn with its token, every kept conversation and
the Studio service's service routes. What: `SWG_MCP_RUNNER_KEY` for `/runner` and the Studio service's service
routes, the author token for the author mode only. Done when: on the live stack, the author token
is refused by `/runner/claim` and the runner still answers a tell.

**S4. Core3's agent chat with its own key.**
Why: the master REST key opens more than the inbox. What: the Pre-CU stack sets
`Core3.RESTServer.AgentChatToken` and the service's `SWG_MCP_CHAT_TOKEN` to it (Core3 fork #122).
Done when: the deployed Pre-CU service reads its inbox with the chat key, and the master key is in
no file of the game master's stack.

**S5. A sign-in per person, and a page of changes.** Before a second person. Why: every decision is
"operator". What: named operators; approvals, settings, policies, prompts and names record who.
Done when: a change made on the live server shows its person.

### Cost

**C1. Count what is billed** (#140's finding; being changed today). What: 6.6. Done when: the
`gamemaster-level-90` scenario passes or fails on its own merits, and a live game master turn of ten
lookups ends `done`.

**C2. A stable prompt first, the volatile part last** (6.5). Done when: on the live server, the
model-use row of a name's second turn within an hour shows its system prompt read from the cache.

**C3. A model per name, or per kind of turn.** Why: Support and the game master's writing need
different models; Writer runs the author on the cheap model. What: an optional model and effort on
the Names page, falling back to the job's. Done when: on the live server Writer answers on Sonnet and
Support on Haiku, each on the Model use page.

**C4. Prices brought up to the documentation, and xAI priced.** What: Fable 5.1 and Mythos 5.1 cache
reads, the 1-hour write, xAI's `grok-4.3` and `grok-4.7` with the date read; a name with a cents
limit on a model without a price shown as unlimited in money on the Names page. Done when: the Model
use page on the live server shows a cost for a turn on each priced model.

### Quality

**Q1. Lanes that cannot be starved.** A slot reserved for tells, or tells claimed before events; a
cap for each name. Done when: four game master event turns running do not delay a Support tell on
the live server.

**Q2. The pages say what is true.** The Agents page's "runs on your agent host" for inside agents,
the Settings page's "set elsewhere" block (#229), the limits' words on the Names page (what a token
limit counts, that cents need a price), the storyteller's title (question 8.1). Done when:
screenshots of the three pages on the live server.

**Q3. The service names the other names.** Holocron's turn header carries "a problem with your
character: /tell Support" from the names table. Done when: a test character asking Holocron for a
fix is told the Support name.

**Q4. Notes as data, not rules.** Move notes from the service's heading to the volatile block
(with 6.5). Done when: a turn's system prompt holds no note, and the scenarios pass.

**Q5. A fallback model per job**, tried once when the first fails before any tool was called. Done
when: with the first model's key withdrawn on a test stack, a tell is answered by the second, and the
Turns page says which.

**Q6. The bridges' shared contract** (5.4): `hello` for Core3, error codes for SWG Source, Core3's
inbox kept on disk. Done when: the document is merged and each side has one issue in its own fork.

**Q7. A quest-giver** (2.3): a voice that offers an approved story by rule. Done when: a test
character says yes to a placed character's offer and the story's first quest is in their journal.

## 8. Questions for the owner

1. **Should the mode called "game master" be shown as "Storyteller" on the pages?** The id stays.
   Recommendation: yes; the name GM then means staff everywhere.
2. **Should the request line for stories stay on Holocron, for everyone?** It is the most expensive
   and least safe persona to put in front of every player. Recommendation: keep it while the server
   is private; before players arrive, bind Holocron to the narrator and let the game master be
   started by events and by the world (question 1 of [agents-inside.md](agents-inside.md), still
   open).
3. **Which model writes quests in a game master turn?** Recommendation: Sonnet 5.5 at low for turns
   that write a quest or start a story, Haiku 5.5 at low for the rest, once C3 exists; measure with
   the scenarios first.
4. **May the web application stay open with actions on while you are the only person on the
   network?** Recommendation: yes, after #277, and a password before anyone else joins (S2, S5).
5. **Should a provider's refusal or outage fall back to another model?** Recommendation: yes for the
   names players write to (Q5), never silently: the Turns page says which model answered.
6. **Is the scenario run before each release worth a repository secret** so the workflow runs it?
   Recommendation: yes, with a separate key that has a spending limit at the provider; a run costs
   about three cents.
7. **Should Core3 take tells from players who are not staff?** Its chat server refuses them today.
   Recommendation: not before #264 and a Support mode for Core3 exist; staff only is the right start.
