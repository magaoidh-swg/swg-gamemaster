# swg-gamemaster

An AI game master for Star Wars Galaxies servers.

It sits beside a game server as an add-on. Its own AI agents run inside the application and act in
the game through its tools, over its MCP endpoint; the people who run the server watch what the AI does, and write the world it
works from, in a web application.

**[Project site](https://magaoidh-swg.github.io/swg-gamemaster/)** · [What it looks like](https://magaoidh-swg.github.io/swg-gamemaster/#seen) · [How it works](docs/design/game-master.md) · [Run the stack](docs/stack.md) · [Tools](docs/tools/swg-source.md)

```text
/tell Holocron a bounty hunter is after me, make it a story
```

What happens next on a SWG Source server: the agent reads the lore the owner wrote and the
player's situation (where they are, who holds the city in the war, their profession and faction,
who is nearby), writes a short quest into the player's journal with a waypoint on every step,
stages NPCs at the destination that talk, listen and fight on cue, narrates the ending, and
records the story so another agent can continue it next week.

## What it is made of

| Part | What it does | Built with |
|---|---|---|
| **Game master service** | The MCP endpoint agents connect to: typed tools with guards, an activity log, a data API | TypeScript, Bun, the official MCP SDK |
| **Web application** | See what the AI is doing; write and approve the lore; chat with an authoring AI; step in: add a note to a story, end a scene, undo a change | React, shadcn/ui, assistant-ui, Bun |
| **Studio service** | The authoring agent behind the chat: turns a story you tell it into a complete, playable one, and drafts themes, server events, arcs and characters. Its models are chosen in the chat, for each conversation, from the providers set up on the Settings page, which also holds what each job starts with | Python 3.15, FastAPI, Strands Agents |
| **Database** | Everything the game master knows that the game does not | PostgreSQL |
| **GM bridge** | The small endpoint inside the game that the tools call | The game's own scripts (kept with the game, not here) |

The game server gets the bridge and nothing else: no client files, no engine change, no table in
the game's database. Quests the AI writes are ordinary quests the game runs and saves by itself.

## Supported servers

| Server | Driver | What is supported |
|---|---|---|
| **SWG Source** (NGE; C++ engine, Java scripts, Oracle) | `swg-source` | Everything: 55 tools ([reference](docs/tools/swg-source.md)), storytelling, the web application and the Studio service |
| **Core3** (SWGEmu Pre-CU; C++ engine, Lua scripts, MariaDB) | `core3` | Game-master support: 23 tools ([reference](docs/tools/core3.md)) that read the server and run Lua on it, each `eval` change with its undo (the staff mode's typed tools are journalled, with no undo); a staff mode with typed tools only (look up, warp on their planet or to another the server has loaded, revive, grant within the budgets, spawn and clear) for the team's own requests, answered in game by this application's runner when the service reads the game's agent inbox; the game's own events (a death, a badge, a help ticket, a login with something open) start quiet turns of a name that chose them; risky calls wait on the Approvals page; the web application with the activity log, approvals, what was given, modes, agents and the Tools page ([the driver](docs/core3.md)) |

Core3 is an emulator of an earlier version of the game, and several systems the storytelling side
builds on are not in it: the Chronicles quest builder, collections, and war scores by region (Core3
has one per planet, which Lua reads and cannot push). The server lore, the Writers' room, stories and arcs are the
service's own and need none of them; what the Core3 driver lacks is the game-facing end, a quest the
game runs and the events that count it, so today it covers support and events run by Lua. A CU-hybrid server built on the SWG Source engine uses the `swg-source` driver.

**One instance of the application serves one game server.** It runs one driver and offers that
driver's tools and no others; a second game server gets a second instance. So a tool's name says
what it does and nothing about the server: `status`, `story`, `world`, `grant`, `guide`. An MCP
host that connects to several servers tells their tools apart by itself: it shows an agent each
tool as `<server name>__<tool>` (or in its own way), with the name the server was given in the
host's configuration. That part of the name is the host's, not this server's.

There is one web application for every kind of server. It asks the service what this server has
(the driver, and a list of features read from its tools) and shows the pages for that: all of
them on a SWG Source server; the activity log, the Tools page and the settings on a Core3 server.

## What the game already had, and what is used

Nothing here invents a quest system or an NPC system. The game master drives what the game ships:

| Game system | Used for |
|---|---|
| Chronicles (player-made quests) | Quests the AI writes: journal entries, tasks, waypoints, kill and craft counters, saved by the game. The game master adds what Chronicles lacks: events as a quest moves on, rewards, chains, and things to find |
| Creature AI and combat | NPCs of a scene fight by the game's own rules, at the game's own strength classes (normal, elite, boss) |
| Spatial chat, emotes, comm calls, mail, pop-ups | How NPCs speak and how a story is narrated |
| Windows that ask: yes or no, a list, a line of text, OK only (bridge 8) | A choice in a playable story, an agent's question, a support ticket's "is it fixed?", a story's message the player acknowledges |
| The planetary map, datapad waypoints, the login message | A phase's camp on every player's map; a waypoint without a quest; a notice everyone reads at login |
| Script triggers (speech heard, players near, damage, death, gifts) | How the AI learns what a player said and did |
| Regions, cities and the Galactic Civil War score | The situation report: where a player is and who holds the place |
| Resources: the named types the game spawns for a few weeks and replaces by itself, players' harvesters, the bazaar | The resource report, read from the game's own database and never changed: what a planet has, what is rare, what leaves soon, what it is offered for |
| Admin console and script reload | How the tools reach the game, with nothing added to the engine |

What the engine allows beyond this, and where it stops: [docs/proposals/game-systems.md](docs/proposals/game-systems.md).

## Run it

The whole stack, beside a game server on the same Docker host:

```bash
cd deploy
cp .env.example .env     # tokens, database password, the game server's containers, the model
docker compose up -d
```

- People open `http://<host>:8080/`.
- The MCP endpoint, `http://<host>:8080/mcp`, is what the application's runner uses for its turns;
  a coding agent or another program may connect to it for tools, with `Authorization: Bearer <key>`.

Details, the pages, the models and their API keys, sign-in and backup: [docs/stack.md](docs/stack.md).
Trying it on your own test server, step by step or with a prompt for your coding agent: [docs/getting-started.md](docs/getting-started.md).
The game master service alone, without the web application (either driver):
[docs/mcp-server.md](docs/mcp-server.md).

The game master service reaches the game through the host's Docker socket. That is host-level
access: give the main token (developer mode) only to an agent you would give a shell on that host,
and never to one a player's message can reach.

## What the SWG Source driver can do

| | Tools |
|---|---|
| See the server | `status`, `online`, `logs`, `console`, `sql`, `events` |
| Look things up | `catalog`, `find`, `read`, `guide` |
| Help a character | `inspect`, `inventory`, `grant`, `player`, `quest`, `faction`, `badge`, `collection`, `lots`, `objvar`, `tell`, `broadcast`, `spawn` |
| Know the world | `lore` (what the owner wrote and approved), `situation` (place, war standing, the character, who is near), `history` (what a character has done with the game master; who took part in an arc), `news` (the server's news: each planet's edition, and a headline of your own), `resources` (what the ground and the market hold: a planet's live resource types with their days left, harvester counts and asking prices, read from the game's database, and where a type is richest on a planet, asked of that planet's game server; it names no player) |
| Tell a story | `chronicle` (a quest in the journal, with objectives in order or open together, rewards, a reward the player chooses, and the quest that follows), `prop` (something to find), `scene`, `actor`, `scene_events` (NPCs it directs), `narrate` (from bridge 9 also the game's countdown bar for a step with a time limit), `ask` (a question in a window: yes or no, a list, a line of text, with the player's own answer), `story` (the plan and the log, kept between sessions; starts an approved story of the lore for a character, which the server then runs step by step), `arc` (a story for the whole server, in phases, with a ledger of who took part and what each phase pays them; on the roadmap it starts and ends by its schedule) |
| Change the world | `world` (characters kept at a place, objects, a push on a region's war score, and from bridge 9 who holds a war region now, read from the game's own score: placements are put back after a restart and leave when their phase ends. War points stay in the game's score. A placement can be listed on every player's planetary map), `player action=waypoint` (a waypoint in one character's datapad, with undo), `news action=login_set` (the login message everyone reads) |
| Write the world | `draft` (a draft for the lore; a person approves it) |
| Remember a player | `notes` (one line kept about a character for the name you answer as, given to every later turn of that name for them; a person reads, changes and deletes each on the character's page) |
| Review feedback | `feedback` (what people said about finished work, with a copy of what it was about), `proposal` (the review job's drafts: a lesson, a prompt version, an issue's text; a person approves each) |
| Support a player | `ticket` (a player's problem from the first message to "is it fixed?": verify by reading, a plan of exact calls, a person's approval, the calls made, the player's answer, a summary) |
| Keep it safe | `approval` (how a call that waits for a person stands), `stop` (the stop switch: every arc suspended, every live scene ended, the schedule held), `journal`, `undo`, `activity` (every call an agent made), `audit` (the owner's report: what was given and changed and by whom, the team by account and its bazaar listings, what the game's own logs say the team did, and what nothing records), `backup`, `restart` |
| Last resort | `eval`, `qatool` |

## Modes

Each mode has one agent, and the key an agent connects with carries its mode. A mode is a role:
its tools, its limits, what of its calls waits for a person, and who it may act on. The service
enforces all four ([docs/mcp-server.md](docs/mcp-server.md#modes)), and the Agents page of the web
application shows them and lets a person choose each mode's approval policy and the test
characters.

The agents are the product's own, one for each mode, listed on two pages (#510): **In-game agents**,
the Game master (reached by `/tell gm`: what a player asks for, as far as the server's Rules allow, and
stories) and Support (`/tell support`), and **External agents**, the Writer
(drafts, in the web application only, #327); the narrator is a
setting of a Game Master name, "words only" (#326), and reviewing feedback is the button Review feedback on
the Feedback page (#327). Each can be switched off, and
is then refused whatever key it comes with. Every one of them runs inside the application, on the
Strands Agents SDK in the Studio service, with the model key entered on the Settings page; players
reach them through the names of the Agents page. A coding agent or a test runner you run is not one
of them: it connects to the MCP endpoint with a **Tester key** (changes the test characters only) or a
**Developer key** (everything), made on the page Connect a coding agent and shown once; the service
keeps only a hash of it ([how](docs/stack.md#connect-a-coding-agent), and the guide
[testing with a coding agent](docs/testing-with-a-coding-agent.md)). The MCP endpoint is also what the runner's own
turns use. A key set as an environment variable is its
mode's agent's. The activity log, the approvals and the budgets name the agent.

| Mode | For | Holds | Waits for a person | Acts on |
|---|---|---|---|---|
| `developer` (the main token) | The owner alone | Every tool | Nothing | Anyone |
| `qa` | Developers and testers | Every read; the tools that change a character; `qatool`; `eval` in read and change modes | Nothing | Test characters only |
| `support` | A player with a problem | The ticket (`ticket`); reads of a player's state; move, heal, revive, unfreeze; quest fixes; one quest item; `tell`. Never credits, skills or experience, and no change outside a ticket's approved plan | A ticket's plan, as a whole | Any player, through a ticket whose plan was approved |
| `staff` | The server's team, asking in game for themselves (a name such as GM) | Reads; move, heal, revive, clear buffs, a waypoint; grant, spawn, collection, badge, faction, quest, lots; `tell`. No code, database, world, arc or story | A gift over the reward table, a cap or a budget; a protected character | The one who asked, only, in a turn of this application |
| `gamemaster` | Every player, as story | Stories, scenes, actors, chronicles, props, narration, arcs, the world, the lore, a headline for the news (with a person's approval) | The risky and held actions; with "acts alone inside its list", a world change inside a running arc's phase does not wait (3 a day) | Any player |
| `author` | The Studio service's authoring agent | Reads, the lore, drafts | Nothing it can do | Nobody |
| `narrator` | The role of a Game Master name set to start words only (#326): recaps, and a player's questions about their own story. On no page | Reads, the lore, the story memory, narration | The risky actions | Any player, with words |

Only the developer and QA can run code in the game or read the database; only the developer can
stop the server. A player's message must never reach an agent in developer mode: no name in game
can be bound to it ([a tell's way in](docs/design/game-master.md#a-tells-way-in)).

A person in the web application acts through the same tools, recorded as `operator`
([docs/stack.md](docs/stack.md#acting-from-the-web-application)).

## Where state lives

| State | Where |
|---|---|
| Quests the game master wrote, and a player's progress in them | In the game, as ordinary game objects the game saves |
| NPCs of a scene | In the game's memory only; they expire |
| Stories, arcs and the phase each is in, the news, the activity log, the agents (never their tokens), the game's events as reported, the tells players sent to a name and the names, the lore, the Studio service's conversations, what the application's own model calls used | The game master's PostgreSQL (a SQLite file when the service runs alone) |
| The change journal, for undo | A file in the state folder |
| The game's database | Read on request (`sql`); never written |

## Safety

- **A risky action waits for a person.** A large grant, a change requested for another player's protected character, a
  broadcast to a planet or the galaxy, starting an arc, a change to the world, dangerous code,
  and stopping or restarting the server are not run when an agent asks: the service parks the
  call, tells the agent its number, and runs it when a person approves it on the Approvals page.
  A protected character's own request follows the Rules page's switch for what a player may ask
  for themselves. Changes an agent makes to a protected character with nobody asking are held.
  A Developer or Tester key set to “Nothing waits” skips held approval reasons.
  No tool takes anyone's yes as an argument, on either driver. A restart also needs nobody online
  and a fresh backup.
- **Journal and undo.** Every change is recorded. Granted objects, spawned creatures and scripted
  changes can be undone.
- **Everything is logged.** Every tool call, an agent's or a person's, with its arguments and result, is in the activity log.
- **Validated before the game sees it.** Tools check names and values first; a typed tool cannot
  stop the game server. Running agent-written code in the game (`eval`) can, so
  it is a last resort, and on SWG Source the server must switch it on.
- **The authoring agent cannot publish.** Its drafts become lore only when a person approves.
- **No secrets in this repository.** Every deployment value is configuration.

## State of the project

A working first version, run on one private server. "Tested" means automated tests against a
made-up game; "played in game" means a person watched it with a test character. What each part
is, and the detail of how far it was tried:
[the design document](docs/design/game-master.md#10-how-far-each-part-has-been-tried).

| | State |
|---|---|
| Game-master support tools, both drivers | In use |
| Scenes, the situation report, journal quests | Built; played in game |
| Story memory, activity log, event intake | Built; tested |
| Tells taken in by the service: each tell kept once and routed by a table of names (a name in game, its mode, who may use it); the Names and Tells pages | Built as a first version; tested against a made-up inbox, and the pages driven in a browser against the service with no game. A routed tell becomes a turn of the runner: every name is answered here, and one kept from before every name was, which waits for a person, answers nothing. On a live server, tells to the game master's name start turns (issue #211) |
| Events start turns: a line heard or a fight in a scene, a finished quest and a find start quiet turns of the game master answered here; a person's decision and an answer in a window wake the turn that asked; the game master and the narrator can be answered here; limits of event turns and of cost for a turn and a day (issue #211) | Built; tested against the made-up game with the test playing the runner (each kind of event, once each, inside the limits, nothing while the agent is off or the name is answered elsewhere, a decision reaching the player, a restart), the service's reader of the event file, and the Studio service's cost limit with a scripted model; the Turns and Agents pages tried in a browser against the stack built from the branch. Not yet deployed or run in game |
| A lore entry's `data` holds its kind's fields and no other (issue #494): a save, the check that saves nothing, the tool `draft` and the Writer's form tools refuse any other field by name, with the fields the kind has; an entry saved before keeps the field, is read as it is, and opens on the Server lore page with each such field and a button that takes it out | Built; unit-tested, on both stores, against the made-up game (the tool `draft`, a pattern's draft, the Writer's form tool on such an entry), and tried in a headless browser against a store written by the version before, with no game. Not yet seen on a test stack |
| The Writer fills in the form you have open (issue #433, steps 1 to 3 of 8): a box on the new lore entry form, **Describe what you want**; the Writer sets the title, the summary and the text with a tool the page runs, saves nothing, and what it set can be undone; one description of a lore entry's fields for the forms and the Writer; a check that saves nothing (`POST /api/content/check`) | Built for the three common fields. Tested with a scripted model and the real agent loop in the Studio service (a turn that waits for the page across two requests, a refusal, a page that never answers), the form's rules held to the service's check, and tried in headless Edge against the service and a Studio with a scripted model, with no game. Phases, world changes, rewards and a suggestion for one field are not built. Not yet run with a real model or on a test stack |
| The Writer's panel (issue #481, step 1 of 5): **Ask the Writer** on every page opens one conversation with the Writer beside the page, the same one the Writers' room shows at full width, with the model chosen in its composer; the box on a form types into it, and a follow-up in the panel changes the form that was filled; which conversation a browser talks in is kept by the browser, and nothing new is stored | Built. Its rules tested without React (what a request carries with and without a form, a suggestion's own job, what the browser keeps), the Studio service's side with a scripted runner, and tried in a headless browser at 1280 and 390 pixels, light and dark, against the service with no game and a Studio with a scripted model. Steps 2 to 5 are the next row. Not yet run with a real model or on a test stack |
| The Writer acts on the page (issue #481, steps 2 to 5): it is told the page that is open and what it shows, as untrusted data beside the message; a page offers the Writer the tools it declares in the web application's registry, and the Studio service takes no other (a page added later needs no change to the Studio service); `open_page`, `open_entry` and `set_filter` take the person where the answer is, and the turn goes on with the new page's tools; `fill_form` proposes a ticket note or closing summary, a new tell name on Agents or Tells, and an arc's dates together on the Roadmap. It also works with the Settings arc schedule and job models, Agents model settings, and Rules profiles, switches and individual tool restorations; a model on the person's own machine is never proposed. It saves nothing from the panel: the person's button does | Built. Tested without React (the moves, the filter, a plain form, every refusal in one sentence, page text that asks for more changes nothing), the Studio service's side with a scripted model in a real Strands agent (a turn that opens a form and fills it, a tool a page does not declare refused), and tried in a headless browser against the service with no game and a Studio with a scripted model. Not yet run with a real model or on a test stack |
| Turns: a tell to a name becomes a turn, with a token made for it that opens the name's mode for the player who asked and dies with the turn; the limits, Stop, the working notices; the Turns page, with what each turn was given for itself (its own part of the prompt: the open tickets, the notes, where the player stood; #436). Support, the game master, staff, author and the narrator can be answered | Built as a first version. What a turn was given: kept at the claim and read back on both stores, tested against the made-up game (a Support turn keeps the open ticket and not the closed one, a game master's turn none), the page tried in headless Edge against the service built from the branch with made-up turns; not yet seen on a test stack. The service's side tested against the made-up game with the test playing the runner, from a tell to a closed ticket; the runner in the Studio service tested with a scripted model (answers, Stop, time and token limits, no key, a refused key), and the whole stack run in containers with no game and no key. Not yet run with a real model or against a game |
| Several names for the team: the `staff` mode (acts on the one who asked only; the Writer is no name in game since #327), a lowest admin level for a team's name, the list of names the game writes tells for (`chatNames`) | The service's side built as a first version; tested against the made-up game: an admin's "teleport me" to GM is made, the same for another character refused, a player's tell to GM refused. The game writes tells for one name until #200 (a list in the chat server, a reserved name for each, the admin level in `inspect`) is in a game image. Not run against a game |
| Server rules with four profiles by kind of server (Official, Personal, Testing, Custom), including who may ask the Game Master to act and what happens when they ask for gifts (issue #511). A protected character's own request follows the rule for what a player may ask for themselves. Personal and Testing turn off reward caps and budgets. Custom lets you choose each switch on the Rules page | Built and tested with SQLite, PostgreSQL, the data API, and both drivers' simulated games and inboxes. Not yet deployed |
| One Game master in game (issue #510): the Sandbox merged into it, so one agent reached by `/tell gm` does what a player asks and tells stories; the ruleset's switch `sandbox` replaced by three that decide by who a request touches (the one who asks, another player, everyone), each refusal naming its rule; a tell to an external agent's name (the Writer) answered with where it is reached; the Agents page and the menu split into In-game agents and External agents; store migration 47 binds the Sandbox's names to the Game master, writes its switch as `forSelf` and deletes the rest of it (no backwards compatibility); every tool and action classed in one table per driver; a request only in a turn a player's tell started | Built; tested with no game (the rules, the routing, the store on SQLite and PostgreSQL, the pages' rules) and against the made-up game (an admin's request and story in one turn, another player's refused by the rule, a player's tell to the Writer); the pages looked at in a headless browser against the service built from the branch. Not yet seen in game |
| Each agent's tools switched off and on one by one under Custom (issue #427): kept in the store as what is taken away, not offered and refused when called, for both drivers; the section Agents' tools of the Rules page | Built; tested with no game (the rules, the guard over HTTP and for a parked approval, the data API, the page's rules) and against the made-up games (a turn's tools, a ticket's plan, Core3's Game Master). The Rules page's section and the Agents page's count were driven in a headless browser against the service with no game. Not tried with a real agent or on a live server |
| Modes: seven roles, each with limits, an approval policy and a target rule; the Agents page | Built; tested. Not yet run with two agents on a live server |
| The lore, the web application, the Studio service | Built as a first version; not yet used by people other than its author |
| Where a lore entry applies: everywhere or the planets picked, checked on save and on approval, a filter and badges on the Server lore page; what agents are told by it in `situation` and `lore`, and `draft planets=`; an arc's world changes and a character of the cast kept on their planets, the news of a one-planet arc, a pattern's drafts carrying their planet, every planet of the forms picked (issue #197) | Built; tested (the rules, both stores, the data API, the made-up game's situation on a planet, in orbit and unknown, the world tool and the news), and the Server lore page tried in a browser against a stack built from the branch. Not yet deployed |
| Who a lore entry is for (issue #496): a theme, a server event and an arc say which sides (Rebel, Imperial, Neutral; on leave counts as neutral) and which levels they are for, picked on the Server lore page beside the planets; `situation` leaves out what a character is not for, by the side and level the game reports; `lore` says who each line is for; an arc's ledger (`count`, `credit`, `chronicle arc=`) refuses a character outside them and waits for a person when the game cannot say; an arc's line of who it is for is offered no more and kept as written | Built; unit-tested, on both stores, against the made-up game answering a side and a level (and failing to), and the Server lore page tried in a headless browser against a store written by the version before, with no game. Not yet seen on a test stack with two test characters |
| An arc's phase names its playable stories (issue #497): up to five approved stories, checked on save and on approval; a player who finishes one while the phase runs is in its ledger by rule, once for each story and only if the arc is for them; a phase may count by them and end on its count with nobody counting by hand; `situation` lists them; the arc's page says when one has left the lore | Built; unit-tested on both stores, against the made-up game (two characters finish the story, the phase ends and both are paid; a character of another side is refused and takes no line), and the data API. Not yet seen on a test stack with two test characters |
| A character of an arc's phase offers one of the phase's stories to whoever says its word (issue #500): the service checks who the arc is for, the reward table and the budgets (the arc's too), a story running or finished in the phase and the journal, asks in the game's own yes/no window, and starts it only on that player's Yes, once; behind the switch "Characters that offer stories" on the World page, off by default; no bridge change | Built; unit-tested, and against the made-up game on both stores (the word, one window, a stale word, another character's Yes, a duplicate Yes, a running and a finished story, a full journal, a No and its rest, a speaker who walked away, read from the event file, an answer from another object id, window or time, answers read at once, a restart at each step of the start, a character the keeper put back, a logout while the Yes is checked, the arc's budget carried and two Yeses at once, sixty questions asked since, a cheap refusal, a story that stages a fight under each rule, the phase ending with a window open, a budget, a protected character's own Yes, the switch off and the listening it sets); the World page's switch in a headless browser. Not yet seen in game on a test stack |
| The lore's seven kinds (issue #482): the three template kinds retired, their entries archived by store migration 46 and read only on the Server lore page; a setting and a theme told by one rule (the summary in `situation`, the whole text in `lore` and to a character that answers by itself), said on the form; the configuration's `setting` told only while the lore has no approved setting for everywhere, and shown on the Server lore page; an arc pattern's own card | Built; migration 46 tested as an upgrade with entries of all ten kinds on SQLite (PostgreSQL in CI), `lore` and `situation` against the made-up game, the data API's refusals, and the Server lore page in a headless browser against the service with a seeded store. Not yet on a test stack |
| An agent running a whole story from a plain request; quest events, rewards, chains, things to find, objectives open together; a scene that wakes the agent | Built; played in game with a test character |
| A reward with a choice (issue #402): a chronicle's and a story quest's `choose`, 2 to 8 rewards the player picks one of in the game's list window when the quest completes; the pick paid once through `grant`, each option held to the reward table, the most valuable promised against the budgets; the window opened again at login, lapsed after 14 days | Built; tested against the made-up game (the window, a pick paid once, a closed window, a restart of the service, an offline player, the lapse, a story's quest) on SQLite, and the plan and budget rules unit-tested. Not yet seen in a game client or on a test stack |
| Acting from the web application; arcs with phases, a clock, a ledger and payouts held until a player's next login | Built as a first version; tested, not yet run over days with players |
| A playable story from one description: written by the Writer, checked against the game, approved by a person, run by the server with no model | Built as a first version; see the changelog for how far it has been played |
| A playable story's scene names a cast entry of the lore (issue #498): the character is that entry's creature, under its title, with its bearing, and a story in play keeps the resolution from when it started | Built; tested against the made-up game (saved, approved, rehearsed under the entry's name; a step on another planet refused with both planets named). Not tried in a browser or on a test stack |
| A story's step list names a cast entry by its title, and the scene's cast picker offers only entries for the step's planet (issues #524, #525) | Built; tested against the made-up game (the Server lore page's step list and `story action=read` show the title, and the id when the entry is gone) and the picker's list. Not tried in a browser or on a test stack |
| Towns that change with an arc and the stop switch | Built as a first version; placed, lost, put back and removed in game with a test character, and put back after a restart of the whole game |
| Approvals: a risky action is parked and runs only after a person's click; a policy for each role | Built as a first version; tested, not yet used in a browser or in game |
| The review job: Review on the Feedback page (and a weekly review, off until switched on) runs a Studio job in the mode `reviewer` (no tool that changes the game) that reads the open feedback and drafts lessons, prompt versions and issue texts with their limits in code (names replaced in an issue); a person approves or dismisses each there; an approved issue opens on GitHub in the person's browser, with no token kept; the job's prompt is editable and its model chosen on the Settings page (issue #144, slice 7) | Built; tested against the made-up game with the test playing the Studio service, through the data API, the Studio service's tests with a scripted model, and the Feedback page tried in a browser against a stack built from the branch (a review asked for, claimed by the Studio service and failed for want of a key as set up; the weekly one queued by the clock; drafts approved, dismissed and opened). Not yet run with a real model or deployed |
| Support plans that run without a person: under "acts alone inside its list", chosen for support on the Agents page, a ticket's plan written in a turn for the player who asked, whose every call is on support's list (a warp to a known place, heal, revive, unfreeze, a waypoint, a quest granted again or cleared, a quest step advanced, one quest item), runs with nobody asked inside 3 plans a player and 30 a name in a day; the same item once in 30 days; the inventory read again first; what is held still waits (issue #144, slice 6) | Built; tested against the made-up game with the test playing the runner, and the Agents page tried in a browser against a stack built from the branch. Off until a person chooses it. Not yet deployed or tried in game |
| Scenarios that test what an agent does: a scripted player's tell, one turn of a real model in the name's mode against the made-up game, what must and must not be in the activity log, a report compared with the last kept one ([docs/scenarios.md](docs/scenarios.md)) | Built as a first version; eight scenarios for support, staff, the game master and the author, run with Claude Haiku 5.5. Not yet run for a release |
| A name's prompt and lessons in its turns: each name answered here has a prompt in versions (starting as its mode's) and lessons of its own, for every name, one name or one of its tools; each turn records what it ran with; feedback on a turn (issue #144, slice 5) | Built; tested against the made-up game with the test playing the runner (a live version and lessons given and recorded, a version that allows credits still refused them, an external agent still given the built-in prompt), through the data API and the Studio service's tests with a scripted model, and the pages tried in a browser against the stack built from the branch. Not yet deployed or run with a real model |
| A player's conversation, kept: the store of the runner's Strands sessions (`/runner/sessions/blob`), read and forgotten on a character's page and the Agents page, the window's settings on the Agents page, forgotten after the name's days (issue #217, second part) | Built; tested through the runner's route and the sweep against the made-up game, the data API, and the store on both backends; the pages tried in a browser against the stack built from the branch. Since the third part the runner keeps every turn's conversation there as a Strands session (`SnapshotSessionManager`) and summarises past the name's settings (`ContextManager`): tested with a scripted model and a made-up service (restored, the new prompt over it, summarised past the turns and for a returning player, the summary's tokens counted, an unreadable conversation not written over), and four short real turns of Claude Haiku 5.5 (a returning player's answer known from the summary). Not yet deployed |
| Notes about a player: one line each, for one character and one name answered here, kept by the name's agent (tool `notes`) or a person on the character's page and the Characters page, given to every turn of that name for that character; limits in code (issue #217, first part) | Built; tested against the made-up game with the test playing the runner (kept for the asker and the turn's name only, given to the next turn, twenty at most), through the data API and the store on both backends, and the page tried in a browser against the stack built from the branch. Not yet deployed or run with a real model |
| Lessons, the server's memory: one line each, for every job or one, given to the next run after its prompt; limits in code (length, how many, no character's name); each agent's tab of the Agents page (issue #144, slice 4) | Built; tested through the data API, the runner's route, the store on both backends and the Studio service's tests with a scripted runner, and the page tried in a browser against the service built from the branch. Not yet deployed |
| Feedback: good, not good or should have asked on a ticket, a story, a call (decided or run without asking) and a reply of the Writer, with a copy of each; "should have asked" pauses the mode; the Feedback page (issue #144, slice 3) | Built; tested through the data API and on both stores, and the pages tried in a browser against the service built from the branch. Not yet deployed |
| Prompts on a page: the Studio service's jobs (chat, a story, an arc) work from a prompt a person edits in versions, compares, makes live, and takes back to an earlier one or the built-in one; each run records which it used; a header the service writes stays above it (issue #144, slice 2) | Built; tested through the data API, the Studio service's tests with a scripted runner, and the made-up runner route, and the page tried in a browser against the service built from the branch. Not yet deployed |
| A year of arcs: a yearly arc's next-year copy written as a draft by rule when it has ended, expired or been missed (dates a year on, its follows on the copies, not armed, once); "Write a season" in the Writers' room asks the arc job for linked arcs from a theme, as drafts on the roadmap for a person to approve and arm (issue #191, slice 7) | Built; unit-tested on both stores (the copy, its dates, the follower following the copy, once), a season of three linked drafts on the roadmap as drafts in the made-up game, the season's message tested, and the pages tried in a browser against a stack built from the branch. Not run with a real model or deployed |
| What agents are told about coming arcs: `arc action=roadmap` (the next 90 days, or a window up to a year and a half ahead with `from` and `to`, issue #318; a draft arc whose dates overlap what runs or is on the roadmap is saved with a warning in the draft's reply and on the Server lore and Roadmap pages), "coming:" lines in `situation` and `lore` seven days before an armed arc starts (its summary, never its phases), the Studio service's author reading the roadmap before it drafts an arc (issue #191, slice 6) | Built; unit-tested, tested against the made-up game (situation, lore and the roadmap for an arc five days ahead, its follower estimated, nothing of its phases; the author may read the roadmap and may not start an arc), and the Studio service's checks. Not run with a real model or deployed |
| The Roadmap page: a year of arcs as bars with estimates and conflicts the service works out without a model, the events' lane, the list (the page on a phone), and a person's acts: put on and take off the roadmap, arm a chain, change the dates, archive the year (issue #191, slice 5) | Built; unit-tested (bars, estimates, conflicts, chains, the year's archive), through the data API, and the page tried in a browser against the stack built from the branch, wide and at a phone's width. Not yet deployed |
| Players online, holds and pacing: an armed arc that needs players starts only after they have been online for its minutes (counted across a restart); a running arc with a hold rule is held while too few are online and released when they are back, never a person's pause; a phase's count waits for its least days (issue #191, slice 4) | Built; unit-tested on both stores (unknown never taken for true, the count kept, a hold, a release that moves the phase's clock on, a person's pause left alone, least days). The driver's count of who is online is the one `online` already uses, not run through the made-up game. Not yet deployed or tried in game |
| The schedule runs: an approved arc a person puts on the roadmap is started by the service's clock when its schedule allows, expires at its end by date or most days, and is missed when its window closes or the arc it follows ended another way; Stop everything holds it; the Settings page's switch and arcs at once (issue #191, slice 3) | Built; unit-tested on both stores, tested against the made-up game with nobody connected (a start, its world change placed and taken out at its expiry, a follower started and a branch missed, Stop everything, a restart that starts what was due late), and the pages tried in a browser against the service built from the branch. Not yet deployed or tried in game |
| When an arc may run: a schedule written with the arc (dates, players online, the arcs it follows, an event), checked on save and approval, loops refused; the lore's "When it runs" and what it would wait for (issue #191, slice 2; nothing acts on it yet) | Built; unit-tested, tested through the data API and the made-up game, and the pages tried in a browser against the service built from the branch. Not yet deployed |
| Outcomes of an arc: the ways it can end, the one its last phase gives on its count, on time or when advanced, in the news and on its page, corrected by a person (issue #191, slice 1) | Built; tested against the made-up game, and the pages tried in a browser against the service built from the branch. Not yet deployed or tried in game |
| Risky and held: held reasons wait under every policy but the developer's and QA's; the policy "acts alone inside its list" for the game master, its count, "ran without asking" on the Approvals page, Pause and Resume (issue #144, slice 1) | Built; tested against the made-up game, and the pages tried in a browser against a stack built from the branch. Not yet deployed or tried in game |
| Support tickets: verify by reading, a plan of exact calls, one approval, the player's answer; the Tickets pages | Built as a first version; tested against the made-up game, and the pages driven in a browser against the service with no game. Not yet used in game with an agent and a player. The game's own `/report` opens a ticket with the chat the game attached, and asks the reporter for a reason in a window (issue #210): tested against the made-up game and the ticket's page tried in a browser; needs a game with bridge 3 |
| Budgets: every gift recorded and counted against a reward table by level and budgets for a character's day, an agent's day and an arc; the Given page | Built as a first version; tested, and the pages looked at in a browser with made-up records; not yet used in game |
| A token for each agent: shown once, kept as a hash, named in every record, withdrawn alone | Built; tested over HTTP, and driven in a browser with no game. Not yet used by an agent on a live server |
| The agents defined by the product, one for each mode, each with a switch; the configuration's keys named by their agent | Built; tested over HTTP on SQLite and PostgreSQL, and driven in a browser against a stack with no game: a program connected as Support, switched off (its key and `SWG_MCP_TOKEN_SUPPORT` refused with 403), on again. Not yet tried on a live server |
| The Agents page: a tab for each agent and one agent shown at a time, with a switch that turns it on or off in its header and its names, what it may do, its limits, its model, and its prompts and lessons in short sections; the addresses of the Team, Modes and Names pages open it at the same agent or name; a model and effort for each agent answered in game, falling back to the job "Answering a player in game" (issues #328, #425) | Built; tested (the Studio service's choice for each turn with a scripted model, the page's rules) and tried in a browser against stacks with no game, SWG Source and Core3; the tabs and the switch in a browser against a service with no game and a made-up Studio. Not yet deployed |
| The navigation by what a person came to do (Home, In the game, Story content, Team, Records with a tab for each record, Setup), every old address opening its new place; a first-run setup from the game to a first tell, offered on a fresh store only (issue #329) | Built; tested (when it is offered, the first ruleset choice, each step's words, the old addresses) and walked in a browser on a fresh stack with no game and the made-up game. Not yet deployed |
| What the models cost: the Model use page, and warnings on the Now page | Built as a first version; tested with a scripted model. Prices are listed for Anthropic's models only; no real provider's usage has been recorded yet |
| Settings: API keys for Anthropic, OpenAI, xAI, a compatible server or a local Ollama, and a model with an effort for each job; the recommended model of each job with a key, and a warning on a model known to be too small (issue #218) | Built; Claude used on a deployed server for answering players and the Writers' room. The recommended models and the warnings tested, and the Settings and Agents pages tried in a browser against a stack built from the branch. Not yet deployed |
| The Writers' room chat chooses its own provider, model, effort and thinking, kept with each conversation; the choice sits in the composer, what you are making beside the attach button and the model with its effort before the send button (#483) | Built; tried in a browser against a stack with no game, with a made-up key (the provider was called with the chosen model and refused the key). The composer's controls tried in a headless browser at 1280 and 390 pixels wide against the Studio service with a scripted model: what you are making, the provider, the model and the effort each changed and read back from the conversation; thinking seen sent with the turn, with the page's Settings answered by the test. No real model turn yet |
| Places picked from the planets' own maps, read from the running game | Built as a first version; read from a live game (four zones in 11 seconds) and used in a browser |
| Places checked against the game before anything is put there; a bad point moved within 15 m or refused | Built as a first version; the checker was run once against a live game (six points in Theed). It tells a building from open ground and refuses a cliff edge. It does **not** detect the case it was written for: two points believed to be inside a palace wall read like the open plaza, because world geometry that is not an object is not seen (issue #138 stays open). Placing through it, and the page, have not been tried live |
| Names checked before a tool sends anything: one the game does not have is refused with close names | Built; tested against a made-up game, not yet run against a live one |
| A character's voice kept to what it knows; eight questions that try the chosen model | Built; the grading is tested; the eight questions and three voice scenarios were put to Claude Haiku 5.5 once (#335), not on a live server |
| A character that answers by itself knows its world: the approved setting and themes for its planet, the planet's news (a story scene's character too), how the arcs there ended (#335) | Built and tested against the made-up game; one line measured on Claude Haiku 5.5 (+711 tokens, the shared part read from the cache); not yet in game |
| The place picker names the planets that have not started | Built; the API is tested, the page has not been tried in a browser |
| Zones that come and go: what is for a zone that is not up waits and is placed when it is; one zone's restart puts back that zone's things; a zone can be switched to "do not use" | Built as a first version; tested against the made-up game, and the Zones card looked at in a browser with no game. Not yet seen with a zone going down on a live game |
| A placed character that answers players by itself, with a model of your choice and no agent awake | Built as a first version; talked to in game with a test character |
| The news: headlines by rule when an arc or a story moves, an edition for each planet, the News page | Built as a first version; tested, not yet tried with players. The NewsNet terminals show it in a game whose bridge is version 9 or later, and the News page says whether this game's do. The game shows an edition for 15 minutes after each send (the service resends every five); a graceful stop, a planet switched off while its zone is up, and an edition found that the service does not hold clear it, so the terminals show the game's own headline |
| A model writes the news: each new rule-made headline written again as a bulletin, waiting on the News page until a person publishes it | Built; tested with a made-up Studio and the Studio service's job with a made-up model, the page looked at in a browser with no game and no model. Not yet tried with a real model |
| The bridge says what it is: the service asks the game for its bridge version and verbs, shows them in `status` and on the Now page, and a tool that needs a newer bridge says which | Built; tested against a made-up game with the new verbs and one without. The game's side is merged in the game's scripts and compiled; not yet tried in a game |
| A placed object does not work as its template says: outside the developer's mode only scenery, containers and signs are placed (read from the template's files), and a game with bridge 7 takes the template's scripts off what `world` and `prop` create unless the developer's mode keeps them; the Now page says which lock the game has (issue #267) | Built; tested against the made-up game with bridge 6 and bridge 7. **Bridge 7 is merged in the forks and not in any game yet** (it needs a new game image); not yet seen in game |
| A question in a window (`ask`); a choice in a playable story that takes the branch the player picked, with no model; a ticket's "is it fixed?" as a yes/no window | Built as a first version; tested, both branches and a service restart in the middle. Not yet tried in a game |
| A draft story rehearsed in game for a test or team character: one step alone with no quest in the journal, or the whole story with nothing paid or kept; steered from the Server lore page and by a tell to a Game Master name (again, next, back, end; the Sandbox's before #510); ended by itself after two hours and after a game restart; off under the Official ruleset (issue #334) | Built; tested against the made-up game (a step alone, the whole story, a restart in the middle, the time limit, Official, a character of neither list, another player near) and the page tried in a browser against the service with no game. Not yet seen in game |
| A playable story's plain message done when the player presses OK, on a game with bridge 8: a window with an OK button only, shown again when it was closed another way or the player logged out with it open; on bridge 7 or older shown and completed at once (issue #313) | Built; tested against the made-up game with bridge 8 and bridge 7. **Bridge 8 is merged in the forks and not in any game yet** (it needs a new game image); not yet seen in game |
| The character builder: the Now page's Server card, the Settings page, `status` and `--bridge-check` say whether the game was started with it switched on, and warn when it is, the most when it hands out credits; "not known" on an older bridge (issue #267) | Built; tested against the made-up game with bridge 8 and bridge 7, the two pages looked at in a browser against a stack built from the branch. Needs a game with bridge 8; not yet seen in game |
| A world change's place on the planetary map; a waypoint for a character, with undo | Built as a first version; tested. Not yet tried in a game |
| A lair, the game's own hunting ground, as a world change (`world kind=lair`, a phase's world list): checked against the game's tables, outside towns, checked again a few seconds after it is placed, never twice in one run, placed again after a restart (issue #226) | Built; tested against the made-up game, and the phase editor tried in a browser against a stack built from the branch. Needs a game with bridge 5; not yet seen in game |
| A planet's weather as a world change (`world kind=weather`, a phase's world list): held for a person, set again after a restart, undone to what was there (issue #213) | Built; tested against the made-up game, and the World page and the phase editor tried in a browser against a stack built from the branch. Needs a game with bridge 3; not yet seen in game |
| The login message: set and cleared by a person, an agent's parked for approval, a switch that follows the running arc's phase; the card on the News page | Built as a first version; tested, and the page looked at in a browser with no game. Not yet tried in a game |
| What fits (issue #557): `catalog kind=fit` says whether one name may be placed or given, and here, with the reason of each step (the compiled file and its build time, the factory, what it does, who may move it, a player's building, a player city, a blocked region, how it is read back), and `not known: refused` for what it cannot read; `grant kind=template` refuses a datapad object or an object only staff can move; a partial batch is recorded as what was made; a grant whose reply was lost is never sent twice; a world object and a gift are read back after they are made | Built; tested against the made-up game and the game's own lines (templates, master_item, the no-trade, region and city rank tables). Not yet run against a game. A world object is read back with bridge 10's `world action=read` (held, cell or container, position, change tag, lease), tested against the made-up game; not yet against a game |
| Places beside a character, in their sight (`catalog kind=place` `beside <character>`, the place check with `canSee` from the character); good spots kept from the World page and offered first; the verb `place` for a game with eval off | Built; tested against the made-up game. The line of sight has not been run against a live game, and the verb `place` is specified for the game's side, not in a game yet |
| The game's shipped holidays as events of the lore: an event names one, and the service starts it on the event's start and stops it on its end, for a holiday whose key the game was started with; Settings shows the keys | Built on the service's side; tested against a made-up game, Settings and the Server lore editor looked at in a browser. **Needs the bridge verb `holiday` (bridge 4), specified on issue #154 and not in the game yet** |
| One vocabulary of when (issue #495): a server event that comes back every year (`data.schedule.repeat: "yearly"`: its holiday started and stopped and its attendance counted and paid each year), an event that is over set to ended by the clock with a line in the activity, one check of a schedule's words for a theme, an event and an arc and one answer to "is it in force" (`packages/core/when.ts`); the Server lore list says whether an event is in force and the Roadmap shows its windows of the year and the next | Built; unit-tested on both stores and against the made-up game on a made-up clock (told, runs, out of its time, runs again a year later; ended by the clock); the event form, the Server lore list and the Roadmap tried in a browser against the service built from the branch. A theme's time is read since #486. Not yet deployed or run in game |
| A theme's time (issue #486): told only while in force (its dates, each year, during an event, with or after an arc, until a fact of the game; no time: always), as coming seven days before; switched off and on without archiving; at most so many at once on one planet (`themesAtOnce`); a line in the activity and its headline in the news at each turn; a row each and a list on the Roadmap (store migration 45, `theme_turn`) | Built; unit-tested on both stores and against the made-up game on a made-up clock; the theme's form, the Server lore list, the switch and the Roadmap tried in a browser against the service built from the branch. Not yet deployed or run in game |
| The owner's audit report: the tool `audit` (the developer's alone) and the Audit page (Records; asked for the password every time, shown when declared private, refused when open): what was given and by whom, calls that changed the game, the test list's changes, the team by account and its bazaar listings now (read only from the game's database), what the game's own customer service and god mode logs say the team did (admin commands, god mode, trades, credits), and "Not covered", read from the game's logging configuration and logs | Built on the service's side; tested against a made-up game, database, configuration and log files in the game's format; the page looked at in a browser. The game's logs are off as it ships: three lines of its configuration and a restart turn them on, approved for the NGE server and not yet done, so no line of a running game has been read yet (#333) |
| An event's attendance (`data.attendance` on an event of the lore): a herald placed for the event's dates, presence counted from its `near`, `left` and `heard` and from logouts, one count per account (read from the game's database, kept as a keyed hash), and the same token for every account that came (a live-event badge, or a holiday's coin while it runs; gear tokens refused under Official), paid once at the next login. The event's page shows who came, by character | Built on the service's side, no game change; tested against a made-up game and database (two characters of one account paid once, a second close pays nothing, a restart keeps the count); the Server lore editor and the event's page looked at in a browser. Not yet tried on a running game |
| A phase that ends on a fact of the game (`until`: a resource type is gone, or has N days left, read from the resource report) and an arc pattern with slots, written as a draft for each new type that fits and waiting for a person; both on the Server lore page | Built; tested against a made-up game and database, the Server lore page looked at in a browser. The patterns' richest point needs the bridge verb `resource` in the game (bridge 1) |
| The ground: `resources action=density` and `action=richest` through the bridge verb `resource` (bridge 1), the richest point kept for each type and planet; a world change keeps 150 m (characters) or 40 m (objects) from players' structures, read from the game's database, and is moved or not placed; a player's survey (bridge 2) in the game log | Built; tested against a made-up game and database. **The game's side is merged and not in the running game yet** (it needs a new game image); the structures query has not been run against a real database |
| News and voices from the resource report: headlines by rule (a type of rare quality found or leaving, a worked type gone and what came, a price that moved), two at most in an edition; the asking prices in what a character that answers is told; nobody named | Built as a first version; tested against a made-up database. Not yet tried with a real database or players |
| The resource report: the game's database read every 15 minutes with constant, read-only queries; live resource types by planet with days left, what is rare, harvesters and asking prices as aggregates behind a floor of three owners; the tool `resources`, two lines in the situation report, the Resources page; `grant` refuses a resource crate | Built as a first version; tested against a made-up database, and the page looked at in a browser. **The queries have not been run against a real database yet** |

## In-game tells

A player talks to the game master with `/tell <name>`. The service reads the game's tells itself,
routes each by the Agents page, and this application's own agent answers it: a turn of the runner
in the Studio service, with the name's mode's tools through the MCP endpoint and a key made for that turn
([a tell's way in](docs/design/game-master.md#a-tells-way-in),
[a turn of the runner](docs/design/game-master.md#a-turn-of-the-runner)). Nothing else has to be
installed or run. The game's events (a line heard in a scene, a finished quest or a find)
start turns the same way.

On Core3 (Pre-CU) the service reads the game's agent inbox, staff tells and mail and the game's own
events, when `tellIntake` is `on` ([docs/core3.md](docs/core3.md)).

## Layout

```text
drivers/swg-source/      the game master service for SWG Source: tools, modes (roles), instructions
drivers/core3/           the game master service for Core3
packages/core/           MCP server, the store, content checks, guides, guards
packages/web/            the data API for the web application
packages/server-driver/  what every driver can be asked: status, logs, find, read, sql, backup, restart
packages/docker-engine/  Docker Engine socket client, and a fake engine for tests
apps/web/                the web application (React, Bun) and the stack's entry
apps/studio/             the Studio service (Python)
deploy/                  the stack as a compose file
bridge/                  the game's side (the GM bridge): which files of the SWG Source forks, its install step, its release
skills/                  how-to guides for in-game agents, baked into each driver
prompts/                 system prompt examples
site/                    the project site (GitHub Pages)
docs/                    how to run it, tool reference, design
docs/knowledge/          what was learned about the game engines, one finding to a file
docs/proposals/          designs for what is not built yet
docs/history/            decisions, earlier plans and release notes: the only place the past is kept
```

## Develop

```bash
# the game master service (Bun 1.4)
bun install --frozen-lockfile && bun run typecheck && bun run test   # the Docker tests need a Unix socket: Linux, macOS or WSL
bun run gen                                  # after editing skills/ or prompts/

# the web application (Bun)
cd apps/web && bun install && bun dev

# the Studio service (Python 3.15, uv)
cd apps/studio && uv sync && uv run ruff check src tests && uv run ty check src tests && uv run pytest

# the scenarios: what an agent does, with a real model (spends money; before a release)
bun run build && bun run scenarios -- --help
```

Tests keep the documentation honest: every tool must have a use case and examples that fit its
schema, the pages in `docs/tools/` are generated from the tools (`UPDATE_DOCS=1 bun run test`), every
link must resolve, and nothing outside `docs/history/` may tell how the repository got here.

Working on this repository, as a person or with a coding agent, starts at
[AGENTS.md](AGENTS.md): what every change is held to and how work is done. The step-by-step
guides are the skills in [`.agents/skills/`](.agents/skills/) (the checks, adding a tool, the
store, a page, the Studio service, the GM bridge, trying a change in game), and what has been learned
about the two game engines is in [docs/knowledge/](docs/knowledge/README.md).

A coding agent gets the rest with one command, whatever the harness: `bun run agents:setup`. The
repository declares two documentation servers (Context7 and the Strands Agents documentation, in
`.mcp.json` and `.codex/config.toml`), offers Claude Code the shared SWG server skills
([magaoidh-swg/swg-agent-skills](https://github.com/magaoidh-swg/swg-agent-skills)) in
`.claude/settings.json`, and the setup installs those skills and the pinned third-party skills of
`scripts/agent-skills.json` (shadcn/ui, Docker). [AGENTS.md](AGENTS.md) section 3 has the detail.

Releases: a tag `v<version>` publishes the three images (`swg-gamemaster`, `swg-gamemaster-web`,
`swg-gamemaster-studio`) under that version. `bun scripts/bump-version.mjs <version>` sets the server's version in every file that
carries it.

## License

[MIT](LICENSE)
