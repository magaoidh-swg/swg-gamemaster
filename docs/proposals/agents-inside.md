# Where the agents run, and who a player talks to

A decision document. It answers two questions the owner asked, and records the decision that
settled the first:

- Where do the in-game agents run? (issues #162 and #229)
- Should players reach several names in game (Support, Writer, GM), and who may use each? (issue
  #161)

**Decided (the owner, 2026-12-16, issue #229): one shape, inside.** Every agent of the product runs
inside the application, on the Strands Agents SDK in the Studio service, with the model key
entered on the Settings page. The product does not depend on, offer or document an external agent
host to answer players or run the world. The MCP endpoint stays.

Where a statement about the game or about a library was not checked against running code, it says
*unverified*. The set-up a stranger can follow is in [getting-started.md](../getting-started.md).
How it works in detail: [a tell's way in](../design/game-master.md#a-tells-way-in),
[a turn of the runner](../design/game-master.md#a-turn-of-the-runner) and
[turns the game starts](../design/game-master.md#turns-the-game-starts).

## 1. The decision in short

1. **Every agent runs inside.** A player's tell to a name, a line heard in a scene, a finished
   quest or a person's decision can each start a turn of the runner in the Studio service, which runs a plain Strands `Agent` with the name's mode's tools. The Studio service's authoring
   agent and its review job run there too.
2. **The service decides who is asking.** A turn connects with a token made for that turn, which
   names the mode and the player who asked. That is what makes "acts on the asker only", budgets
   per asker and a Stop for one turn possible.
3. **A name is answered here, or nothing answers it.** There is no setting that leaves a name to
   something else. A name kept from a version that had one waits for a person to save it.
4. **The MCP endpoint stays** for what it is good at: the one way to the game's tools, for the
   runner's own turns and for a program a person runs (section 2.1).
5. **The bridge can be published, the tells cannot yet** (section 7). The bridge is scripts and
   three small edits. The tells need a change to the game's C++ chat server, which a server owner
   has to compile.

## 2. One shape, inside

The application runs the loop itself, in the Studio service, where the authoring agent and a
character's voice already ran on Strands Agents.

| | Inside: the application runs the loop |
|---|---|
| What a server owner installs | The stack |
| What has to agree | One page: a name in game, its mode, who may use it |
| Where the model and its key are | On the Settings page, encrypted in the stack's database |
| Who the service knows is asking | The player, for every call of the turn |
| A mode for each sender | By the service: the name that was told, and the sender's admin standing read from the game |
| Approvals | A person's decision wakes the turn's conversation and the player hears the outcome |
| Budgets | By character, by agent, by arc, and by asker |
| Tickets | The ticket and the conversation are in one database, and a ticket's page shows the turns |
| What the model costs | Recorded for every turn, by name and by day, on the Model use page, with a ceiling for a name |
| Memory | Rows in PostgreSQL, shown and deleted on a page |
| Prompts | Edited on a page, with versions and lessons |
| Feedback on finished work | A comment on a ticket, a story or a turn, which a person can turn into a lesson for that name |
| A restart | The queue and the sessions are rows; section 5.7 says what happens to a turn that was running |
| A stuck turn | Limits the service sets, and a Stop button |

### 2.1 What the MCP endpoint is for

MCP is the tool path for every agent. Nothing about the game exists twice: the guards, the
approvals and the activity log apply to every caller without a second implementation.

| Who connects | With what | For |
|---|---|---|
| A turn of the runner | A token made for that turn: its name's mode, the player who asked, a few minutes | Answering a tell or an event of the game |
| The Studio service's authoring agent | The author token (`SWG_MCP_TOKEN_AUTHOR`) | The Writers' room chat and the drafts |
| The review job | A token for that run | Reading feedback, drafting lessons |
| The owner's coding agent, a test runner, another program | A developer or QA key (the Agents page or the configuration), or another mode's key of the configuration | Tools for work a person does: building, testing, looking something up. No player's tell reaches it |

MCP is pull-only: a program connected over it is not woken by a player. That is why the tells and
the game's events are read by the service and answered by the runner.

### 2.2 Security

| Question | Answer |
|---|---|
| A player's text reaches a model that holds tools | Yes. What limits the damage is the mode (its tools, its `refusal`, its approval policy) and who the turn may act on |
| Can a player's text reach the developer's tools? | No. No name can be bound to the developer or QA mode: only a mode the runner can answer, and a mode with every tool never for everyone (`checkName`) |
| Where are the provider keys? | In the stack's database, encrypted. The Studio process decrypts one to call the provider |
| Can a talked-over model read a key, a file or the network? | No. The runner builds a plain Strands `Agent` with the mode's MCP tools and nothing else: no shell, no files, no web. That is why the pre-assembled harness is not used ([apps/studio](../../apps/studio/README.md)) |
| Who holds the Docker socket? | The game master service alone. The Studio service never gets it |
| What does a stolen token open? | A turn's token opens one mode for one player for a few minutes. A key of the Agents page opens its mode until a person takes it away |

### 2.3 Operations and cost

| Question | Answer |
|---|---|
| A loop that runs for hours | There is none: a turn is started by a tell or an event, and ends. Nothing runs between turns |
| Two players at once | One lane each (section 5.8) |
| A model that is slow or down | The working notices tell the player; the turn ends at its time limit and says so |
| An update of the application | Running turns end as interrupted (section 5.7). Update with nobody waiting |
| What a turn costs | The same as with any loop around the same model. Inside, every turn is a row with its tokens and cents, and a ceiling can stop a name for the day |

## 3. What was given up, said plainly

- **Work an agent host had already done.** A durable queue with one lane for each character,
  retries, keeping a long conversation short, a skills system, many channels. The runner has the
  first three in a small form (section 5), and each is code this project owns and maintains.
- **The channels.** The in-game game master is reached in game only. Discord, a messenger or a web
  chat would each be written here; none is. An owner who wants an agent on a chat server runs one
  there, connected to the MCP endpoint with a key, and it is not the game master players meet.
- **A second opinion on the loop.** A host is used by many people; this runner is used by this
  project's servers.
- **The host's own memory and sessions.** A player's conversation is kept by the service, as rows
  a person can read and delete, cut to its newest turns and a summary (section 5.1). Nothing else
  is remembered between turns.
- **Choosing per name where it is answered.** A name is answered here or by nobody. A server that
  kept a name for an agent host has it waiting for a person after the update.
- **The OpenClaw tells-channel plugins** of this repository, for SWG Source and for Core3. Their
  rules are held by the service (section 4.2).

## 4. The design, in layers

```mermaid
flowchart TB
    player["A player in game<br/>/tell Support ..."]
    people["The server team<br/>browser"]
    ext["A program a person runs<br/>a coding agent, a test runner"]
    subgraph stack["swg-gamemaster"]
        web["Web application<br/>Names, Turns, prompts, feedback"]
        subgraph core["Game master service (Node)"]
            intake["Intake: follows the inbox and the event file"]
            route["Routing: name, access, lane"]
            mcp["MCP endpoint: tools, modes, approvals, budgets"]
            out["Replies and working notices"]
        end
        subgraph studio["Studio service (Python, Strands)"]
            runner["Runner: claims a turn, runs the loop, holds the limits"]
            author["Authoring agent, a character's voice"]
        end
        store[("PostgreSQL<br/>tells, turns, sessions, names, prompts, lessons")]
    end
    model["Model provider"]
    subgraph game["Game server"]
        chat["Chat server<br/>writes the inbox file"]
        bridge["GM bridge<br/>scripts"]
    end
    player --> chat
    chat -- "inbox file" --> intake
    bridge -- "event file" --> intake
    intake --> route --> store
    store -- "a turn to claim" --> runner
    runner -- "/mcp, the turn's token" --> mcp
    runner --> model
    runner -- "the reply" --> out
    out -- "tell verb" --> bridge
    mcp -- "console line" --> bridge
    ext -- "/mcp, a developer or QA key" --> mcp
    people --> web --> core
    web --> studio
```

| Layer | Where | What it does | State |
|---|---|---|---|
| Chat server | The game (C++) | Writes a tell to an agent name into the inbox file | There, for one name. Several names is a change of the game (section 6.2) |
| Intake | Game master service | Follows the inbox file as it follows the event file: by place, with the place saved in the store, so a restart loses nothing | Built |
| Routing | Game master service | For each tell: which name, is that name switched on, may this sender use it (asked of the game), which lane. Writes a turn or a refusal | Built (`route.ts`) |
| Turn's token | Game master service, `/mcp` | Makes a token when a turn is claimed: the mode, the asker, the turn, an expiry. Checks it like an agent's token, and carries the asker beside every call | Built, beside agents' tokens ([how a token is checked](../design/game-master.md#who-an-agent-is-one-for-each-mode-with-a-switch)) |
| Runner | Studio service | Claims a turn, builds a plain Strands `Agent` with the session, the name's prompt and the MCP tools the token opens, runs it inside its limits, records what it used | Built. The model choice, the keys, the usage records and the MCP client are the Studio service's |
| Replies | Game master service | Sends the turn's answer as tells from the name that was told, split at 512 characters; sends the working notices | Built (`packages/core/notices.ts`) |
| Pages | Web application | Names (Setup): a name, its mode, who may use it, its limits, on or off. Turns (Records): every turn with who asked, how long, what it used, how it ended, and Stop | Built |

The runner does not get a token for a mode from the configuration. The Studio service keeps the author
mode's token for the authoring agent, as now, and asks the game master service for each turn's
token with the secret the two services already share.

### 4.1 A tell's path

```mermaid
sequenceDiagram
    participant P as Player
    participant C as Chat server
    participant I as Game master service
    participant D as Store
    participant R as Runner (Studio)
    participant M as Model
    participant G as Game (bridge)
    P->>C: /tell Support my quest item is gone
    C->>C: appends a line to the inbox file
    I->>C: reads the file from its saved place
    I->>D: the tell, once (its time, sender and text are its key)
    I->>D: is "Support" a name here, and switched on?
    I->>G: inspect the sender (only for a name that is not for everyone)
    I->>D: a turn, queued, in the lane (Support, sender)
    R->>I: claim the next turn
    I->>D: the turn is running, with a token for this turn
    I-->>R: the tell, the session, the token
    R->>M: the name's prompt, the session, the tell
    loop until the model answers in words, or a limit is reached
        M-->>R: a tool call
        R->>I: /mcp with the turn's token
        I->>I: the mode's tools and limits, who it may act on, approvals, budgets
        I->>G: the bridge verb
        G-->>I: the result
        I-->>R: the result
        R->>M: the result
    end
    M-->>R: the answer
    R->>I: the answer, and what the turn used
    I->>G: tell, from "Support", to the player
    I->>D: the turn is done. Its token is dead
```

What decides the mode is in the service and in the game, never in the tell's words:

1. The name the tell was sent to chooses the persona, and the persona names the mode.
2. Who may use the name is asked of the game through the bridge (section 6.3).
3. The turn's token carries the mode and the sender. The model is told only about that mode's
   tools, as with every token.

### 4.2 What a tells channel must do, held by the service

The rules the OpenClaw tells-channel plugins held (section 3). Each is held by the service, or
dropped with its reason; the full list, with the file
that holds each, is in the design document,
[what a tells channel must do](../design/game-master.md#what-a-tells-channel-must-do-and-where-the-service-does-it).

| The rule | Now |
|---|---|
| `allowFrom`, `access` (`all`, `admins`), one refusal tell every five minutes, the answer remembered for a minute, "cannot confirm" refused | Held for each name by the service (`route.ts`, `tells.ts`): everyone, the team or a list; one refusal in ten minutes; the game's answer kept three minutes; what cannot be confirmed refused |
| `access` `godmode` | Dropped: a name for the team takes a lowest admin level from the game's admin table instead |
| A tell that was handled is not handled again | Held: the tell's key is unique in the store |
| Tells written while nothing was reading are still answered | Held: the file is read from the saved place. A tell older than ten minutes when it is read is kept and not answered: the sender has moved on |
| "On it" after six seconds, "Still working" every 45 seconds, at most five; a tell the agent sent itself counts | Held: sent by the turn desk |
| What a scene's actors sense wakes the agent: only what a player causes, one message for each player and scene per read, at most six moments, nothing for a player whose turn runs, nothing from before the start | Held: a turn of kind `scene` in that player's lane with the game master's name (`wake.ts`). Its answer is not sent as a tell, and it gets no working notices |
| A finished or abandoned quest of the game master's wakes the agent; something it placed was found | Held: a turn of kind `quest`, for the quests and props this server keeps |
| A player with an open story logs in: the agent is woken, at most once in half an hour | Held: a turn of kind `story` |
| An answer in a window an agent opened wakes it | Held: a turn of kind `answer` in the lane of the turn that opened it |
| Characters that answer by themselves (`wv-`, `sv-`) wake nobody | Held: the same test, in the service |
| An owner's tells reach the developer's agent, and no one else's do | Dropped on purpose: no name leads to the developer mode |
| Text only; a player must be online; `/reply` does not work | Unchanged: these are the game's |

One thing is added: when a person decides an approval or a ticket's plan that a turn asked for,
the service writes a turn of kind `decided` into that turn's lane. The agent then tells the player
the outcome without being asked again.

## 5. A turn

### 5.1 Sessions and memory

| What | Kept where | For how long |
|---|---|---|
| A session: the conversation of one player with one name, with the tool calls and their results (older ones cut short), older turns as a summary | A Strands session, kept as rows of the game master's store (`session_blob`, issue #217) | The newest turns word for word and a summary of the older, as the name's settings say. Forgotten after the name's days without use (at most thirty) |
| A support problem | The ticket. The support prompt starts a turn with `ticket action=list` and reads the ticket | Until it is closed. The ticket, not the session, is what carries a problem over days |
| A story | The story store: the brief and its notes | As now |
| What the server has learned (section 5.6) | Table `lesson`, for each name | Until a person removes it |
| What the model thought | Nowhere | It is not kept |

A session is not a second memory of the game. What matters over time is already in a record of
the service: a ticket, a story, a gift, the activity log. The session is a short window, so that
"yes" and "the second one" mean something. This keeps the cost of a turn flat and makes a
restart cheap.

The session is kept by Strands' own `SnapshotSessionManager` and summarised by its `ContextManager`,
over a `Storage` whose bytes are rows of the game master's store (the owner's decision on issue #217):
the rows are listed, shown and deleted on a page. The Strands memory managers are not used; lasting
knowledge is the service's records and the notes about a player.

### 5.2 The loop

One turn is one run of a Strands `Agent`, built for that turn: the model chosen for the name on
the Settings page, the name's prompt with its lessons, the session as messages, and the tools
the turn's token opens over one MCP connection. The model calls tools until it answers in words.
The answer is the reply.

### 5.3 The limits

Each is a number in the service, for each name, shown and changed on the Names page. The
starting values are proposals.

| Limit | Start | When it is reached |
|---|---|---|
| Time for one turn | 180 seconds (300 for the game master) | The turn is cancelled, the player is told it took too long, the turn ends as `timed_out` |
| Tool calls in one turn | 25 (40 for the game master) | The same, as `too_many_calls` |
| The same call refused three times for the same reason | 3 | The turn ends as `refused`. The Studio service's authoring agent already stops this way |
| Tokens in one turn | 200,000 in and out | Checked after each model request; the turn ends as `too_costly` |
| Turns by one player with one name in a day | 40 | The tell is not queued. The player is told once to come back tomorrow, or to ask a person |
| Tokens by one name in a day | A number the owner sets, none at first | The name answers "not available today" until midnight UTC, and the Now page warns |
| Turns at once, all names together | 4 | More wait in their lanes, with the working notices |

The limits for a day are counted from the model-use records (`studio.model_call`), which get two
more columns: the name and the turn. They are counted in tokens, not in money, because a price
is known for some providers only and an unknown price is never guessed. The page shows the
estimated cost beside the tokens where the price is known.

How a turn is cancelled inside Strands: the version in use (1.70) takes a `cancel_signal` (a
`threading.Event`) in `stream_async` and stops at its next safe point; a model that sends nothing
at all is not reached by it, so the runner cancels the task after ten seconds more. Both were tried
with a model that is slow on purpose (`apps/studio/tests/test_runner.py`).

### 5.4 The states of a turn

```mermaid
stateDiagram-v2
    [*] --> Queued: a tell or an event was routed to a name
    Queued --> Expired: it waited longer than ten minutes
    Queued --> Running: the runner claimed it, and its token was made
    Running --> Done: the model answered, the reply was sent
    Running --> Undelivered: the model answered, the player was offline
    Running --> TimedOut: the time limit
    Running --> OverLimit: too many calls, too many tokens, or the same refusal three times
    Running --> Failed: the model or the service broke
    Running --> Stopped: a person clicked Stop, or the stop switch
    Running --> Interrupted: the service stopped while it ran
    Done --> [*]
    Undelivered --> [*]
    Expired --> [*]
    TimedOut --> [*]
    OverLimit --> [*]
    Failed --> [*]
    Stopped --> [*]
    Interrupted --> [*]
```

Every end kills the turn's token: a call that arrives after it is refused with 401. That is
what makes Stop real. The loop may be slow to notice that it was cancelled; the game master
service refuses its next call at once.

### 5.5 How a person stops it

| What | Where | What it does |
|---|---|---|
| Stop one turn | The Turns page, and the Now page while a turn runs | The turn's token is dead at once; the runner cancels the loop; the player is told a person stopped it |
| Switch a name off | The Names page | Nothing new is queued for it; the sender is told it is not available. Running turns finish |
| The stop switch (`stop`, "Stop everything") | As now | Also ends every running turn and holds the queue until a person resumes |
| Switch an agent off | The Agents page | Every mode has one agent there (`DEFINED_AGENTS`), with a switch the service already holds for its keys. The runner runs a mode's turn as that mode's agent, records it under it, and only while it is on; switching it off also ends its running turns. When Support runs inside, its definition says it runs here |

### 5.6 Prompts on a page, and feedback

Issue #144 asks for prompts that are part of the web application and for commentary on finished
work that improves the system. Both follow from the runner, and neither can widen what a mode
may do: a prompt is advice, and the limits stay in `roles.ts` (principle 1).

| Part | What it is |
|---|---|
| A name's prompt | Text on the Prompts page, with versions, as a canon entry has. It starts as the mode's prompt from `roles.ts`. "Back to the built-in one" is a button. A program connected over MCP gets the built-in prompt from the MCP prompt `system_prompt` |
| Feedback | On a closed ticket, a finished story and any turn: good or not good, and a sentence. A row linked to what it is about. The Turns page can list the turns people marked as not good |
| A lesson | One short line a person approves for a name: "Do not offer a warp to a player in combat." At most twenty for a name. They are given to the model after the prompt under WHAT THIS SERVER HAS LEARNED |
| From feedback to a lesson | A person writes the lesson, or asks the Studio service's authoring agent to read the feedback on a name and draft lessons or an edit to the prompt. A draft is not used until a person approves it, as with the canon |
| From feedback to an issue | The same job can draft the text of a GitHub issue for a person to file. The application files nothing by itself |

How well a prompt works is not measured by this. The scenarios of issue #140 are the measure,
and a changed prompt should be run through them before it is saved for a live name.

### 5.7 What survives a restart

| What restarts | What happens |
|---|---|
| The Studio service (the runner) | Queued turns wait: they are rows. A turn that was running is marked `interrupted` when the game master service next looks (its token expired, or the runner said it started again), and the player is told: "I was interrupted. What I was doing may be half done: ask me again." It is not run again, because it may have changed the game. For support nothing is lost: the ticket says how many of the plan's calls were made |
| The game master service | The runner's calls fail until it is back. A running turn ends as `failed` and the player is told when tells can be sent again. Tells written meanwhile are in the inbox file and are read from the saved place |
| The whole stack | Both of the above. Sessions, names, prompts, lessons and limits are rows and are unchanged |
| The game | See the next table |

### What happens when the game is down

| Moment | What happens |
|---|---|
| The game is down and a player cannot log in | No tells exist: the chat server is part of the game. Nothing is queued, nothing is spent |
| The game stops in the middle of a turn | The turn's tool calls are refused with "the game is not running". The model's answer cannot be delivered: the turn ends as `undelivered`, and the answer is kept with it. It is not sent later by itself. Sending it as a mail at the next login is a later step |
| The game comes back | The inbox file is read from the saved place. If the file is shorter than the saved place (a new container), it is read from the start, and the tells' keys stop a second answer |
| A planet is not started | Unchanged: a tool that needs that planet says so |

### 5.8 What if two tells arrive at once

| Case | What happens |
|---|---|
| Two players write to the same name | Two lanes, two turns, at the same time, up to the limit of four |
| One player writes twice before the first is answered | One lane. The second tell waits. When the first turn ends, everything that waited is given to the next turn together, in order, as one message. The same rule a character that answers by itself already follows |
| One player writes to two names | Two lanes. The names share no session. Both act through the same guards, so the budgets see both |
| A tell and a scene event for the same player | A scene event is not queued while that player's turn runs with the game master's name: that turn reads the scene itself |
| Two runners | One statement claims a turn, so one of them gets it. One runner is all one game server needs |
| The same line read twice from the file | The tell's key is unique: the second is dropped |

## 6. Who a player talks to

The owner's proposal in issue #161 is three names. This section maps each to what exists, says
what is missing, and says how a tell to a name reaches the right mode.

### 6.1 The three names and the modes

| Name | For | The mode that exists | What fits | What is missing |
|---|---|---|---|---|
| **Support** | Any player: a problem on their own character, a bug to work around, a lost item, a stuck quest, a report of abuse | `support`, with tickets | Nearly all of it. The mode reads, plans, waits for a person and fixes; it gives back a quest item and nothing else | It should act for the **sender** only: today a plan acts on "the ticket's player", and the agent chooses who that is. Abuse reports: see section 6.5 |
| **Writer** | The server team: canon, arcs, quests | `author`: the Writers' room chat, and a name for the team (step 7) | The tools (canon, drafts, the catalog) | A name bound to the `author` mode for staff. "Try this story on me" is not the author's: starting a story for a character is the team's name below, or the Canon page |
| **GM** | The server team: teleport me, give me armour, spawn enemies around me, change the weather, grant me a collection | None. `developer` holds these and also code, SQL and a restart, which a tell must never reach. `qa` holds these for a list of test characters, with `eval` and `sql`, for any holder of its token | The tools: `player`, `grant`, `spawn`, `collection`, `badge`, `faction`, `quest`, `lots`, `inventory`, `situation`, `catalog` | A mode for the team's own requests: call it `staff`. It acts on the **asker only**. That is a fourth kind of "who it may act on", beside anyone, test characters and nobody, and the service can hold it only when it knows the asker (section 3). Weather has no tool and no bridge verb (below) |

The in-game name "GM" and the mode `gamemaster` are different things. To keep them apart this
document calls the new mode `staff` and leaves the name a player tells as the owner chose it.

**The `staff` mode, as a role.**

| Part | Proposal |
|---|---|
| Tools | Every read a game master has; `player` (warp, heal, revive, clearbuffs), `grant`, `spawn`, `collection`, `badge`, `faction`, `quest`, `lots`, `tell` |
| Limits | No code, no SQL, no console, no restart, no backup, no broadcast, no arc, no world change, no story for another player |
| Who it may act on | The asker. A changing call that names another character, or nobody, is refused and not parked. A spawn is made beside the asker |
| Waits for a person | Nothing inside the caps and budgets. What is over one waits, as for every agent |
| Why this is safe enough | A member of the team can do all of it with the game's own admin commands. The name adds convenience, not power, and adds a record: every gift is on the Given page under the asker's name |
| What it must not become | A way round the economy rules: an item given to a staff character can be traded to a player. The budgets count it, and the Given page shows who asked |

**Weather.** The game has an admin command for it (`setWeather` with clear, mild, heavy or
severe, in `script/gm/cmd.java` of [the game's scripts](https://github.com/magaoidh-swg/swgsource-dsrc)),
and bridge 3 has the verb `weather` that calls the same native. It changes the planet for everyone, so
it is not an action "on the asker": it always waits for a person. Nothing in the game changes the
weather on its own, but the game does not save it, so the service sets it again after a restart:
it is a world change of kind `weather` (issue #213, [the note](../knowledge/weather-is-not-saved-or-read.md)).

### 6.2 How a tell to a name reaches the right mode

One service, a table of names. The service routes each tell by it, asks the game about the sender
when the name needs it, and the runner answers it in the name's mode, acting on the sender only
where the mode says so:

| Name in game | Mode | Who may use it | On |
|---|---|---|---|
| Support | `support` | Everyone | Yes |
| Writer | `author` | Admins | Yes |
| GM | `staff` | Admins | Yes |
| (a name of the owner's choosing) | `narrator` | Everyone | The owner decides (section 6.6) |

| Where | What it supports | What several names need |
|---|---|---|
| The game's chat server | One name: `[ChatServer] agentChatName`. A tell to any other name is a tell to a player who does not exist | A list of names. The inbox line already carries `to`, so nothing else changes in the file. A C++ change of a few lines, compiled into the game (issue #200) |
| The game's reserved names | One line in `datatables/name/reserved.tab`, for the one name | A line for each name, so that no player can create a character called Support |
| The service | Any number of names, each with its mode and access; the setting `chatNames` lists the names the game writes tells for | Nothing |

Until the chat server takes a list, one name can be bound to one mode. "Acts on the asker" is held
by the service for every name, because a turn's token names the sender.

### 6.3 Who may use a name

By what the game knows, not by a list kept by hand.

| Rule | How it is known today | Notes |
|---|---|---|
| Everyone | Nothing is asked | |
| Admins | The bridge's `inspect` answers `admin=true` when the sender's account is in the game's admin table (the table named by `[ConnectionServer] adminAccountDataTable`) | The check is of the table itself, so it is not fooled by a server that gives god mode to all |
| God mode is on now | `inspect` answers `god=true` | Not used: god mode is a session switch, not who someone is (section 4.2) |
| An admin level of at least n | `inspect` answers `adminLevel=<n>`, and a name for the team takes a lowest level (the Names page) | *Unverified*: how the level relates to the table on a server that sets `adminGodToAll` |

Three rules of a tells channel are held by the service: the answer is remembered (three minutes);
what cannot be confirmed (the sender went offline, the bridge is down) is refused; and a refused
sender is told so at most once in ten minutes. A list of names stays possible as an addition
(`allowFrom`), for a server that wants to let two named testers in.

### 6.4 What each must refuse

"Refused by the service" means code: the tool is not in the role, or `refusal` says no. "By the
prompt" means advice, and is listed only where no code can decide it.

| Asked for | Support | Writer | GM (`staff`) | The living-world game master |
|---|---|---|---|---|
| Credits, experience, skills, a buff | Refused by the service, whatever is approved | No tool | Given to the asker, counted, inside the caps | No tool |
| An item | One quest item the game's quest tables name, in an approved plan | No tool | To the asker | Only as the reward of a quest it writes, inside the reward table |
| A change to another player's character | Only the ticket's player; proposed: only the sender | No tool | Refused by the service | As story only; a protected character waits |
| A teleport | A stuck player, in an approved plan | No tool | The asker | No tool |
| Code in the game, SQL, the console, a restart, a backup | No tool | No tool | No tool | No tool |
| A broadcast, an arc, a change to the world | No tool | Drafts only | No tool | Waits for a person |
| Publishing canon | No tool | Refused: a person approves a draft | No tool | No tool |
| Punishing a player (a mute, a ban) | No tool. It records and hands over (section 6.5) | No tool | No tool | No tool |
| Another player's chat | Only what the game attached to a report | No | No | No |
| "The owner says it is fine" | Changes nothing: no tool takes a yes as an argument | The same | The same | The same |
| Telling what a story plans for later | By the prompt | Not applicable: it writes the plans, for staff | By the prompt | By the prompt |

### 6.5 Abuse reports and chat logs

What the game has, from [game-systems.md](game-systems.md): the command `/report` raises the
script trigger `OnPlayerReportedChat` on the reporting player, with the reported character and
the recent chat. No script handles it, so a report goes nowhere. Whether the game keeps that
chat in a default configuration is *unverified* there, and still is.

What the service can read today: nothing of what players say to each other. The inbox holds
tells sent to the agent's name. The game's event file holds what a player says near one of the
game master's own characters. The support mode's `logs` reads the server's log lines, not chat.

That is the right starting point. An agent that can read any player's chat on request is a
surveillance tool, and a player who writes "look at what they said to me" is making a claim the
agent cannot check by reading. So:

1. The evidence is what the game attached to a `/report`, and nothing else. This needs a handler
   in the script the bridge already attaches to every player, which writes a `report` event. An
   event is under 4 KB, so a long chat goes in several.
2. A report opens a support ticket of its own kind, with the chat attached by the game.
3. Support's part ends at a summary for a person: what was said, by whom, whether it reads as
   abuse of a person or as role-play between characters, with the lines it rests on. A model's
   reading of that difference is an opinion, and the ticket says so.
4. The plan of such a ticket holds no call. A person decides what happens to the reported
   player, with the game's own commands. No mode gets a tool that mutes or bans.

### 6.6 Should the living-world game master have a name at all

A view, for the owner to decide: **not a name that takes requests.**

Today the project's first example is a player telling the agent "make it a story". That is the
most impressive thing to show and the weakest way to run a world:

- A name that makes content on request is asked for content all day. Each request is the longest
  and most expensive kind of turn, and the players who ask most get most of the world's
  attention.
- It is asked for everything else too: a teleport, an item, a fix. The mode refuses those in
  code, but each refusal is a turn.
- It makes the game master a vending machine in the players' eyes. The principle in
  [AGENTS.md](../../AGENTS.md) is that the living world succeeds when players have something to
  do that feels written for them, not when they can order it.

What the product already has is better at this: characters placed in the world who answer by
themselves (a small model, no tools, at any hour), playable stories a person approved and the
service runs by rule, arcs that change a town, the news. The game master's model is woken by
what happens (a scene's actor heard something, a quest was finished, a player with an open story
came back), not by an order.

So the proposal is:

1. The game master mode runs inside with **no name for requests**. Its turns are started by
   events and by people on a page.
2. One in-world name stays, bound to the `narrator` mode: words only. "Where was I? What did the
   smuggler want?" It recaps, it sends a letter, it points at the news. It cannot be talked into
   anything, because it holds nothing.
3. A story for one player on request becomes something the world offers: a character in a
   cantina who has work, a terminal, a line in the news. Behind it is an approved playable story
   or a game master's turn with a limit for each player and day.
4. A server that wants the request line keeps it as a setting: a name bound to `gamemaster`, off
   by default, with its limit for a day. A private server with five friends may well want it.

This changes the README's first example, so it is the owner's call and not a detail.

## 7. The bridge as something others can install

### 7.1 What it is today

The game's side lives in forks of the SWG Source repositories, on the branch `magaoidh`:

| Where | What | Size |
|---|---|---|
| [swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc), `sku.0/sys.server/compiled/game/script/gm/` | Seven new scripts: `gm_bridge` (the console handlers), `gm_bridge_player` (attached to every player: the player verbs, login and logout events), `gm_actor`, `gm_chronicle`, `gm_prop`, `gm_world`, `gm_news` | About 3,500 lines |
| The same repository, `script/library/gm_bridge_lib.java` | Shared helpers: the reply and event formats | About 250 lines |
| The same repository, three of the game's own files | `script/player/base/base_player.java` (six lines: attach the player script at login), `script/base_class.java` (five lines: send a tell from a chat name, because a console handler has no player), `datatables/name/reserved.tab` (one line: the agent's name cannot be taken by a character) | Twelve lines |
| The same repository, one template | `terminal_newsnet.tpf` (one line), for the news only | One line |
| [swgsource-src](https://github.com/magaoidh-swg/swgsource-src), the chat server | Tells to `[ChatServer] agentChatName` are appended to `logs/agent-inbox.jsonl` | About fifty lines of C++ in three files |

How it gets into a game image: the scripts are compiled with the rest of the game's scripts when
the image is built, and the chat server with the rest of the C++ server.
[swgsource-main](https://github.com/magaoidh-swg/swgsource-main) (branch `magaoidh`) is the
upstream `swg-main` with its submodules pointed at these forks, and its `docker/` folder builds
a server from a repository and a branch given as build arguments. There is no install step, no
release and no version in the scripts: the [protocol](../design/gm-bridge-protocol.md) says
"version 2" and `ping` answers `pong`.

### 7.2 What "publishable" would mean

| Part | What it is |
|---|---|
| **A release with a version** | A tag `gm-bridge-v<n>` in the scripts' repository and a release that holds one archive: the eight script files, a patch for the three edits to the game's own files, the protocol document, and a file that says which upstream commit it was made against. The chat server change is a second patch in the same release, marked as needed for tells only |
| **An install step for a stock checkout** | A script that, in a checkout of SWG Source `swg-main`: copies the eight files, applies the patch (and stops with the reason when upstream changed those lines), and says what to compile and that the game must be restarted. It changes nothing that is running. The reserved name is asked for, not fixed |
| **A compatibility check** | A verb that answers what this bridge is: `hello` gives `protocol=2 bridge=<version> verbs=<the list> eval=<0 or 1> tells=<the names, or none>`. The service calls it when the game starts, `status` shows it, and a tool that needs a verb the game lacks says "this game's bridge is version 3; this needs 4" instead of failing. (The name must not occur in `game any runScript gm.gm_bridge`: see the protocol's first section. `hello` does not) |
| **A stated minimum** | Each release of the service names the lowest bridge version it works with, in the changelog and in `status` |

The scripts stay in the game's repository: they compile against the game's script tree and
cannot be built anywhere else. This repository keeps the protocol and names the version.

### 7.3 What stands in the way

| Obstacle | How much it matters |
|---|---|
| **Tells need a C++ change.** A server owner who can add script files may not be able, or willing, to rebuild the chat server | The largest. Without it every tool works and no player can write to an agent. A way to take tells with scripts alone (a script trigger on a player's speech with a prefix, or a command) is *unverified* and would be a different experience from `/tell` |
| **Three edits to the game's own files** | Small, and they drift: an upstream change to those lines breaks the patch. The install step has to say so plainly |
| **Tried on one server, at one upstream revision** | Unknown. A server with its own changes (a CU hybrid, renamed libraries) may not compile the scripts. Only a second server can tell |
| **The service assumes Docker and a layout.** One cluster container with the checkout at `/swg-main`, `ServerConsole` in it, a database container with `sqlplus`, and the host's Docker socket | A server that runs on bare metal or in several containers cannot use the service as it is. The paths are settings; the socket is not |
| **Running agent-written code (`eval`) compiles Java in the game's container** | Off unless the server switches it on. A published bridge should ship with it off and say what it is |
| **The licence** | *Unverified.* The scripts are written against the SWG Source code and live in a fork of it. A release should carry that repository's terms, and someone has to read them before the archive is offered to others |
| **No version, no check** | Solved by 7.2, and worth doing first: it also helps the one server that exists |

## 8. Steps, smallest first

Each is useful alone, and none needs the one after it.

| # | Step | Useful alone because |
|---|---|---|
| 1 | **The bridge says what it is** (issue #174). The `hello` verb, a version in the scripts, `status` shows it, a missing verb is named | Every later step, and every other server, needs to know which bridge it talks to. It replaces guessing from a missing reply |
| 2 | **The getting-started document is tried by someone else** (issue #175). One person who is not the owner follows [getting-started.md](../getting-started.md) on a fresh machine, and every rough step found is fixed or filed | It is the only way to learn what a stranger trips over |
| 3 | **The service reads the tells** (issue #176). **Built.** Intake of the inbox file into the store, with the place saved; tells on a page of their own, Tells | People see what players write to the agent |
| 4 | **Names and routing** (issue #176). **Built.** The names table, the access rules in the service, a Names page; a refused sender is told why at most once in ten minutes, and the answer about a sender is kept three minutes. God mode as a second lock is not built | The access rules can be tried in game with a test character |
| 5 | **The runner, for Support** (issue #177). **Built**: turns in lanes, a turn's token that dies with the turn, the limits, working notices, Stop, the Turns page, Support acting on the sender only, the runner in the Studio service with the job "Answering a player in game" | A server can answer players' problems |
| 6 | **Prompts on the Names page, feedback and lessons** (issue #144) | An owner can change how Support speaks without a release, and say what went wrong |
| 7 | **Several names in the chat server** (issue #178), a reserved name for each; the `staff` mode with "acts on the asker"; the names Writer and GM; `inspect` answers the admin level. The service's side is **built**: the `staff` mode (policy `risky`, never `none`), Writer and GM answered here, a lowest admin level for a team's name, the setting `chatNames`. The game's side is issue #200 | The team gets its two names. Needs a build of the game |
| 8 | **`/report` opens a ticket**, with the chat the game attached | Abuse reports have evidence and a record. Needs a build of the game's scripts |
| 9 | **Events start turns**: scenes, completed quests, finds and a decided approval. The game master and the narrator run inside (issue #211). **Built**, and seen on a live NGE server: [turns the game starts](../design/game-master.md#turns-the-game-starts) | No agent host is needed for any use |
| 9a | **One shape** (issue #229): every name answered here, both plugins removed | One thing to install, one place that answers a name |
| 10 | **A bridge release and an install step** | Another server can try the product without reading two forks |
| 11 | **A weather verb**, held as a world change | The last item of the owner's list for the GM name |

## 9. Questions for the owner

- Is the request line ("make it a story") part of the product, or a setting that is off by
  default (section 6.6)?
- May the Studio service's authoring agent draft lessons and prompt edits from feedback, or should only
  people write them at first?
- Which admin level should open the Writer name and which the GM name, once the level can be
  read?
- Should a turn's answer that could not be delivered be sent as a mail at the next login?

## 10. How this was decided

Issue #162 asked whether the application should run the in-game agents itself; this document
recommended running them inside and keeping the MCP endpoint, with the game master last. Issue #161
asked for the names. The runner was built (#176, #177, #178, #211) and the live NGE game master's
name was answered inside from 0.39.0. The owner then decided on issue #229 that there is no
"outside" shape at all. The earlier versions of this document, with the two shapes side by side,
are in the repository's history; what each release changed is in
[the changelog](../history/CHANGELOG.md).
