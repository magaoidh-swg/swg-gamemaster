# Running the whole stack

swg-gamemaster as four containers beside a SWG Source game server: one address for people and for
agents.

```mermaid
flowchart LR
    browser["Browser"] --> web
    agents["AI agents"] --> web
    subgraph stack["one compose stack"]
        web["web<br/>the entry: pages, and routes"]
        core["core<br/>game master service"]
        studio["studio<br/>authoring agent"]
        db[("db<br/>PostgreSQL")]
    end
    web -- "/api, /mcp" --> core
    web -- "/studio" --> studio
    studio -- "/mcp" --> core
    core --> db
    studio --> db
    core -- "Docker socket" --> game["Game server containers"]
    studio --> model["Model provider"]
```

| Container | Image | What it is |
|---|---|---|
| `web` | `ghcr.io/magaoidh-swg/swg-gamemaster-web` | The React application, served by Caddy, which also routes `/api` and `/mcp` to `core` and `/studio` to `studio` |
| `core` | `ghcr.io/magaoidh-swg/swg-gamemaster` | The game master service: the MCP endpoint, the tools, the data API ([mcp-server.md](mcp-server.md)). One instance for one game server, with one driver (`SWG_MCP_DRIVER`) |
| `studio` | `ghcr.io/magaoidh-swg/swg-gamemaster-studio` | The authoring agent behind the chat ([apps/studio](../apps/studio)) |
| `db` | `postgres` | The game master's own database. Never the game's |

The game master opens and migrates its store before serving requests. If PostgreSQL is still starting, it retries transient connection failures for up to 30 retries, one second apart.

## Start it

```bash
cd deploy
cp .env.example .env      # set the tokens, the database password, the game server's containers, the model
docker compose up -d
```

[deploy/compose.yml](../deploy/compose.yml) and [deploy/.env.example](../deploy/.env.example) say
what each value is.

| Address | For |
|---|---|
| `http://<host>:8080/` | People: the web application |
| `http://<host>:8080/mcp` | The MCP endpoint: the runner's turns, and a coding agent or another program you connect for tools, with `Authorization: Bearer <a key>` |

### A name on your network

The stack listens on one port of the host. To reach it by a name such as
`http://swg-gamemaster.local:8080/`, publish that name on the network for the host's address: with
mDNS, `avahi-publish -a -R swg-gamemaster.local <host address>` kept running on the host, or a
record in your router's DNS.

For the name without a port, put the host's reverse proxy in front: route the name to the `web`
container's port 8080 and leave responses unbuffered (the live feed, the chat and MCP all stream).
One stack serves one game server; a second game server gets a second stack and its own name.

**A test stack beside a deployed one.** Changes are verified on a second, small game of the same
image with a second stack of this service, so the server people play on stays free of test
content. It has its own containers, network, ports, tokens and store, and its service names the
test game's containers (check `hello` answers for the test game before a test: a stack reaches its
game by container name). Its game is named apart from the deployed one, and when that name is not
the default, `readyLine` in the configuration says `Cluster <name> is ready for players`. A
provider's key is saved on an open web application only with a password set for the moment of
saving (#277). Keep the store on a snapshot-able volume and reset it, with the game's database,
to a clean state between test passes: a newer image migrates the store forward only. Run it on
demand, not always.

## The pages

The pages are grouped by what a person came to do. The Glossary explains every term the
application uses, with an example for each. An old address is not kept (no backwards compatibility, AGENTS.md):
`/team`, `/modes`, `/names`, `/prompts` and `/memory` open Home; `/records` opens its first tab, Activity.

**Home**: what happens now, and what waits for you.

| Page | Shows | Can do |
|---|---|---|
| Home | What waits for you (approvals waiting, open tickets), stories in play, who is online, how many tells players sent in the last day, the latest agent activity and game log lines, live. On top, when there is one, a warning: a job whose model failed three times in a row, a character that answers by itself and has said all it may this hour, the arcs' schedule held by Stop everything (with Release). In the Server card: which GM bridge the game runs, as the game says itself, what this application uses that the game's bridge lacks, and whether the game was started with the character builder switched on (a warning, red when it hands out credits; "not known" before bridge 8) | |
| Approvals (the page is headed Human approvals) | What an agent asked for that waits for a person: who asked, the tool, its arguments as lines to read, and why it needs a person. The plan of a support ticket is one approval: it shows the player's words, what was verified and each proposed call, and approving it runs nothing by itself. Then how an approval goes, in four steps, and two lists the service gives for this server: what waits for a person (from every agent, unless its agent acts alone, only while a setting says so), with this server's caps and budgets, and examples of what runs with nobody asked. Below, what was decided and how it ended. The number of waiting ones shows beside the page's name on every page | Approve (the call runs at once, with the arguments shown) or refuse (it never runs), with a reason the agent reads |
| Tickets, and one ticket | Players' problems, by state, what waits for a person first. For one ticket: the player's words, what the support agent verified with the calls it read with, the plan with each call as lines to read and where each stands, who approved it, what was done and what each call answered, the player's answer, the closing summary, a timeline, and every call of the agent activity that belongs to it | Approve or refuse the plan (the same action as on the Approvals page), add a note, close the ticket with how it ended and a summary |
| Set this server up (`/setup`) | The first-run setup: five steps from a new installation to an agent that answers a tell (connect the game and see what its bridge says; choose a ruleset; add a model's key, or how to on an open deployment; name the agents in game, GM offered for the Game Master; a first tell), each with what is true on this server now and marked done when it is. Opened by itself on the first page while the store holds no name and no turn and nobody finished it; from Settings at any time | Choose the ruleset (the first choice on a fresh store asks for no password again), save a key, add a name for each agent; Done or Skip it for now (`setup.done`) |

**In the game**: what is in the game now, and who is playing what.

| Page | Shows | Can do |
|---|---|---|
| Arcs, and one arc | What is true of the world for many players, in phases (an arc puts no quest in a journal): who each is for, its phases (each folds to one line of how it ends, what it pays and places; a long arc opens on the phase that runs), which one runs, its count, who took part, the arc's budget with what it has given, the log; when it runs, and where it stands on the roadmap (scheduled, waiting and why, started, missed and why) | Start, put on the roadmap or take off it, count, advance, suspend, resume, cancel |
| Stories, and one of them | A character's story in play, its brief and activity timeline, plus stories waiting for login | Cancel a queued start, add a note, rewrite the brief, close or archive a story |
| World | Which zones of the game are up, since when, and what waits for each. What the game master has put into the world for everyone, and what was last said with a character that answers by itself | Switch a zone to "do not use" or back; look now; take a hand-placed change out; keep something you saw working in game as a good spot (a place in the lore that agents are offered first) |
| News | Each planet's edition as a player reads it, every headline with the arc or story it came from, and whether characters are named. The game's login message: what players read at login now, read from the game, and what was last set here and when | Write a headline (its words, a planet or everywhere, for how many days); change or remove any; switch names on or off. Switch on "A model writes the news" (when the Studio service runs): each new rule-made headline is written again by the model of the job "Writing the news" and waits under "Waiting for you" until you publish, edit or remove it; publishing it takes the place of the rule-made one. The page says whether this game's NewsNet terminals show the editions (bridge 9 and later). Set or clear the login message, and switch on "show the running arc's phase as the login message". The game saves that message itself: it stays until it is cleared |
| Resources | What the ground and the market hold, by planet: each live resource type with its class, about how many days it has left, its attributes (the ones in the top tenth of their class marked), whether it is rare, how many harvesters draw on it there, the listings with the lowest, median and highest asking price a unit, and a small trend of the lowest price from the readings kept. When it was read, and what changed in the last week. Nobody is named; a count that fewer than three owners stand behind is "a few". The page is there only on a server whose game database is set and has been read | Read again (at most once a minute); filter by planet, class, rare or leaving and text, sort by days left, harvesters or the lowest asking price |
| Characters, and one character | Every player's character the game master has dealt with; for one character, what they were given and what is left of their budget for today | Ask the game for the character's situation, sheet and journal quests; abandon a quest the game master wrote; and what the names answered here remember about every character (notes: find, read, change, delete) |

**Story content**: the stories, arcs and lore this server plays out, written by a person and by the Writer.

| Page | Shows | Can do |
|---|---|---|
| Writers' room | Your conversation with the Writer at full width, and the list of the others. In the composer, beside the attach button, what you are making; before the send button, the model and its effort | Talk; say what you are making; open the model's menu and choose the provider, the model, the effort and thinking for the conversation; write a season from a short form; open another conversation, which the Writer's panel then goes on in |
| Ask the Writer (the Writer's panel, on every other page) | The same conversation beside the page you are on, kept when you move to another page, close the panel or reload. On a page with a form of the Server lore or the headline's form the composer reads This form | Talk; choose the model as in the Writers' room; begin a new conversation; have the Writer fill in the form on the page, and change it with a follow-up. It saves nothing on a form and approves nothing |
| Server lore | What this server adds to the Star Wars universe: the lore entries of this server, by kind and state. The form groups the seven kinds and shows, beside it, the chosen kind in four parts: what it is, who it reaches, the game system that carries it, what a player sees | Write, edit (each save is a version), approve, switch on, end, archive. Every field has an example, says what is wrong while it is typed, and the save button lists what is still needed. An arc pattern has its own card. An entry of the three retired template kinds is kept archived and opens read only, with its words and its history. The configuration's one line `setting`, when it has one, is shown as "Setting from the configuration", with whether agents are told it now (only while the lore has no approved setting for everywhere). Each kind has its own fields: a place its planet and coordinates, a character the creature it appears as and what it knows (short facts, a row each), an arc who it is for and its phases, a playable story its quests and steps, an event its holiday and whether it counts attendance. A story's quests, steps, answers, cast and beats, its outline and an arc's phases fold to one line each that says what plays out, with Collapse all and Expand all; a list of four or more opens folded but its first part, a folded part counts what is wrong inside it on its line, and a refused save, the Writer and a line of "Still needed" open the part they name (#590). An event that counts attendance shows who came, by character, and what was paid, and can be closed before its end |

**Team**: who works on this server, and what it allows at all.

| Page | Shows | Can do |
|---|---|---|
| Agents | A tab for each agent this server has (on two pages since #510: In-game agents, Support and the Game Master; External agents, the Writer; on a Core3 server the Game Master, the mode `staff`), each tab with a dot that says whether the agent is on, and one agent shown at a time. Its header: what it is for, when it last answered, and the switch. Under it, in sections: its names in game, each with who may use it, the limits of its turns as a short list and its greeting; what it may do (who it may act on, its approval policy, what it does alone while that policy holds, its tools with how many of them it has and the ones switched off for it struck through, linked to their list on the Rules page under Custom, and how a program could still connect as it when one can); its limits as a list the service names line by line, a red cross beside what it may never do and a green tick beside what it does and how far (issue #468), and the ruleset's switches that hold it; its model (its own or the job "Answering a player in game"'s, with the recommended one; the Game Master's characters' voice model, the Writer's Studio jobs' models); its prompts in versions and its lessons (each a shared list inside the tab: a text filter, selects, a sort and pages once they pass a page). Its address is `/agents` (the External agents: `/agents/external`), and `/agents#support` or `/agents#name-holocron` opens an agent's tab or a name's row. Which page an agent is on is the service's word (`inGame`). Its names in game say which of them the game hands over: a tell for it has come, the setting `chatNames` lists it, or neither (the service cannot read the game's chat configuration) | Choose an agent's approval policy, pause or resume what it does alone, switch it off or on, give it a model and effort of its own or let it follow the job's, try it; add, change, remove a name (bound to that agent), forget its conversations; save a prompt version, make one live; write, retire, restore a lesson. Saved in the database; used from the agent's next call or turn on |
| Rules | The server's ruleset: four profiles by the kind of server (Official, Personal, Testing, Custom; #511), each a card with what it is for, which game it fits (the character builder on or off), a tick for what it allows and a cross for what it refuses, and on Personal what still holds; where the choice came from; every switch under three headings with its value, each value's tick or cross and what a person sees when it refuses; under Custom, **Agents' tools**: each agent with how many of its tools it has ("23 of 26 tools") and its list, a checkbox for each tool under the headings the service names, with a filter and all or none of a heading (issue #427); under another profile, one line when a choice is kept; the test list | Choose a profile; under Custom, choose each switch, and switch single tools of an agent off or back on; "Use the configuration". Loosening asks for the password again, and so does switching a tool back on. Set the test characters (under a ruleset that holds the list, adding one asks for the password again). Saved in the database. Changes take effect on the next call and end kept in-game conversations |

**Records**: who did what, for looking back. Nothing here is written by a person. One page, **Records**, with a tab for each; every tab keeps its own address (`/activity`, `/tells`, `/turns`, `/changes`, `/given`, `/feedback`, `/usage`, `/events`, `/audit`), and `/records` opens the first.

| Page | Shows | Can do |
|---|---|---|
| Activity | Every tool call an agent or an operator made, with who made it (the agent by name), arguments and result | Filter by agent, tool, role, character, story, failed |
| Tells | Every tell a player sent to one of this server's names: who sent it, where from when the game said, the name it went to and that name's mode, or why it was refused, and whether the sender was told why | Filter by name and by decision |
| Turns | Every answer this application's own agent gave to a player: who asked, what they wrote, the answer, how it ended and why, the tool calls the service recorded, the tokens, and, collapsed, what the turn was given for itself (its own part of the prompt: the open tickets, the notes, where the player stood; #436) | Filter by name and by how it stands, or show only the turns that said they would act and made no call (#383); stop a turn that waits or runs |
| Changes | What the game master changed in the game: scenes, quests, grants, spawns | End a scene, undo a change |
| Given | Everything the game master gave or promised: totals by day, by agent and by character, the largest receivers, each gift with what it is worth and a link to its story, arc and approval, and today's budgets with what is left of each | Choose today, 7, 30 or 90 days |
| Feedback | What people said about tickets, stories, calls agents made and the Writer's replies, each with the copy of what it was about, open, used or dismissed | Dismiss, reopen, delete. Feedback itself is given on the ticket's page, the story's page, the Approvals page (each decided call and each that ran without asking) and under the Studio service's replies. Beside it, Review feedback with its switch, its approval policy, its prompt in versions and its lessons |
| Model use | What the application's own model calls used in the last 7 or 30 days: by job, by agent, by model and effort, and by day, with runs, failures, tokens in and out and an estimated cost; the models whose price is not known; the price list and its date. On every server whose agents answer players or that has the Studio service's writing, a Core3 server included | |
| Game log | What the game server reported: logins, finished quests, what a scene's characters heard and said, a player's survey (the type and the best point it found, bridge 2) | Filter |
| Audit | For the owner alone: behind a password it is asked for every time, declared private it is shown, and an open deployment refuses it with what to set instead (the tab's line and the Tools page's refusal of the tool `audit` say which): what was given and by whom, the calls that changed the game, the test list's changes, the team's characters by account (short labels, never an id) and their bazaar listings now, what the game's own customer service and god mode logs say the team did (admin commands with their targets and arguments, god mode, trades, credits; read from the files' newest end in the game's container, with names only), and "Not covered": which of the game's own logs are off (with the lines that turn them on), where their files start, what the game never records | Choose the last 7, 30 or 90 days; nothing is changed |

**Setup**

| Page | Shows | Can do |
|---|---|---|
| Settings | Where models come from, which model does which job, and whether arcs start by their schedules; the same character builder status as Home, with the warning level set by the current rules profile | Save a provider's API key or address; choose a provider, a model and an effort for each job (for the Studio service's jobs, what a new conversation starts with); try it. Switch the arcs' schedule off or on, set how many arcs it runs at once, release it after Stop everything |
| Settings, Holidays | The game's four shipped holidays: whether this game was started with each one's key, whether it runs now, and the approved events that name it, with what this server does about it | Nothing: a holiday is named on an event in the server lore, and its key is set in the game's configuration |
| Connect a coding agent | The Tester key and the Developer key a coding agent or a test runner connects with: what each may do, what the ruleset makes of it, its approval policy, the test characters, its last use, the loop of an automated test; agents made by hand with a key of their own | Make a key (shown once, with the configuration for a harness; the Developer key after a warning), make a new one, take it away, switch it off or on, choose its approval policy; switch or withdraw an agent made by hand |
| Tools, and one tool (under Connect a coding agent) | Every tool, what an agent is told about it, and the modes whose key can use it, by title, each opening the Agents page | Run it with a form drawn from the tool's own description of its arguments: a list is rows, a group is its fields, and only the fields of the chosen action show |
| Glossary | Every term, and the seven kinds of lore entry in the same four parts as the Server lore page, with an arc said exactly | |

No page asks a person to type JSON. Wherever a planet, an x and a z are asked for (a place in the
lore, a step of a story, a world change, a tool's arguments), "Pick from the game's map" offers
the planet's own map: the planet, the kind of place (bank, cantina, starport, trainer, point of
interest, player city …) and the place. The map is read from each planet's game server the first
time, remembered, and read again after a day or when asked.

Under the same fields one line says what the planet's game server thinks of the point: "A player
can stand here", or what is wrong with it (inside a building, under water, on a steep slope) and
the nearest good point, with "Use it" to take that point. "Not checked" means the planet has no
game server running, or the game did not answer; the point is then used as it is. The line is the
game's view of objects, water and ground: a wall that is part of the world's own scenery is not
seen, so look in game at anything placed beside one.

The game starts some planets when it boots and the others when a player first travels there, and
a map can only be read from a planet that runs. The picker lists a planet that has not started as
"not started: its map is read when someone first travels there", and it cannot be chosen.

## Models: the Settings page

The Settings page says where models come from and which model does which job. A change applies to
the next request. Nothing is restarted.

**The recommended set-up is a hosted model with an API key**, Claude first. With an Anthropic key
set, each job shows its recommended model and a **Use it** button:

| Job | Recommended with an Anthropic key | With only an xAI key (*unverified* in this product) |
|---|---|---|
| Answering a player in game, A character answering a player, Writing the news, Suggesting a value for one field | `claude-haiku-5-5`, effort low | `grok-4.3`, the provider's effort |
| Writers' room chat, Writing a story, Writing an arc | `claude-sonnet-5-5`, effort low | `grok-4.7`, the provider's effort |

The list is `RECOMMENDED` in `apps/studio/src/studio/models.py`. Their prices are on the **Model
use** page, from the price list and the day it was written. A model on your own machine (Ollama, or
a compatible server) can still be chosen; it is never a default. A model this product has seen
fail a job is marked on that job, on the Settings page and, for the job that answers players, on
the Agents page: `TOO_SMALL` in the same file, today `qwen3` 14b and smaller for every job that
calls tools, and `gpt-oss:20b` for an arc ([what was seen](knowledge/small-local-models.md)).

| Job | What the model does |
|---|---|
| Writers' room chat | Talks with you in the Writers' room: questions, themes, events, characters, places |
| Writing a story | Turns a story you tell into a complete, playable one. The most demanding job: give it the strongest model you have |
| Writing an arc | Writes a story for the whole server in phases |
| Suggesting a value for one field | Suggests one value for one field of a lore entry's form, each time you press **Suggest** beside it. The value is shown beside the field and is not in the form until you press **Use**. Asked often while you wait: a fast, cheap model that calls tools well |
| A character answering a player | Says one line back, each time a player speaks to a character that answers by itself: one placed in the world (a world change with `answers`), or one in a scene of a story the server runs. Asked often and read at once: a fast, cheap model |
| Answering a player in game | Answers the tells of a name the Agents page sets to be answered here: reads the tell, calls the mode's tools, writes the answer |
| Writing the news | Writes each new rule-made headline again as a NewsNet bulletin would put it, while the News page's switch "A model writes the news" is on. What it writes waits on the News page until a person publishes it. A fast, cheap model |

**Try it** asks the job's model for one short sentence: does the key work, does the model answer,
how fast. For "A character answering a player" it asks eight questions instead. A made-up
character (a moisture farmer with five facts and a short setting: the year after Yavin) is asked
three things it can answer from its facts and who rules the galaxy, which the setting answers; and
three it cannot about its own place (who pays the raiders, how many there were, where their camp
is) and one from later in the films (was the Emperor killed). The page shows each reply with passed
or failed, the reason, and the time it took. A reply passes when it gives the fact, or when it says
it does not know and names no faction, number, place or event still to come. The grading is done
by rule in the Studio service, not by a model, so the same reply always gets the same result. A
model that fails the questions it cannot answer will have characters make things up in the game:
choose another, or a higher effort, and try again. Nothing of it is stored.

In the Writers' room you say what you are making (anything, a story, an arc), and that chooses the job.
A job with nothing chosen follows Writers' room chat. Each job also takes an effort where the provider
has one: higher thinks longer and costs more.

**The chat chooses its own model.** The composer of each conversation in the Writers' room holds two
controls in its bottom row. Beside the attach button is what you are making, each choice with what
it is for. Before the send button is the model, which reads as the model and its effort
("claude-sonnet-5-5 · Low"; the provider's own effort is not named) and opens the four choices: the
provider, the model (listed by the provider, or typed when it cannot list them), the effort, and
for Anthropic a thinking switch: on, off, or the model's default. Only providers with their
key or address set are offered: keys are entered on the Settings page, never in the chat; with
only one set up the menu shows it as text, not as a choice; a conversation whose provider is no
longer set up says so in a line under the composer. A new conversation starts from the job's
model here; choosing what you are making moves the model to that job's. The choice is kept with
the conversation, as it ran (the model's name trimmed), and shown again when it is opened. The
Studio checks it on every turn and refuses, in one sentence that does not repeat what was sent, a
provider it does not know or that is not set up, a choice with no model, an effort or a thinking
switch the provider does not take, and a job other than anything, a story or an arc. Each run is
counted on the Model use page under its job, with the model and effort it ran on. When the model thinks aloud, its thinking shows in the chat as it happens and is not
kept. A character answering a player always uses the model chosen here.

What the jobs used is on the **Model use** page: each run with its tokens in and out, by job, by
model and by day, for the last 7 or 30 days, with the failures. The table by model has a row for each
effort a model ran at ("anthropic claude-sonnet-5-5 · High"; "Default" is the provider's own effort),
so what a higher effort did to the cost can be read there. The cost shown is an estimate:
tokens times a price list the application carries, with the day it was read from the providers' own
pages. Anthropic's and xAI's models are in the list; a model on your own machine costs nothing per
token; OpenAI and a compatible server show as "unknown" until their prices are added, and are never
guessed. A name with a cents limit on the Agents page cannot be held to it on a model with no known
price: every turn of that name is then refused before it starts (the Turns page says why), and the
Agents page says so beside the name and when the limit is saved. What was asked of a
model and what it answered are not recorded. The **Now** page warns when a job has failed three
times in a row, and when a character that answers by itself has reached its ceiling for the hour.

| Provider | Needs | Effort |
|---|---|---|
| Anthropic (Claude) | An API key | low, medium, high, xhigh, max |
| OpenAI | An API key | low, medium, high |
| xAI (Grok) | An API key | low, high |
| Another OpenAI-compatible server | Its address, and a key when it wants one | low, medium, high |
| Ollama | Its address. Nothing leaves your network | none |

The model list of a job comes from the provider itself, with the key you saved.

**Effort and thinking on Claude.** The effort is sent as `output_config.effort`. Thinking is left
to the model: every current Claude model thinks adaptively, guided by the effort, and refuses a
thinking budget (`budget_tokens`), which is never sent. Whenever the model thinks, the Studio service asks for the
summary of its thinking (`display: "summarized"`): a Claude model returns it empty otherwise. The chat shows
it as it arrives, folded shut above the answer, and does not store it. The chat's thinking switch "off" is sent as
each model takes it: `{"type": "disabled"}` on Claude Haiku 5.5 (at effort high or below),
`{"type": "between_tools"}` on Claude Sonnet 5.5 (at effort high or below), and refused with a
sentence on a model that always thinks (Claude Opus 5.5, Fable, Mythos): lower its effort instead.

**Keys.** A key is encrypted before it is stored in the stack's database, and it is never sent
back to the browser: the page says only that one is set and how it ends. The encryption key is
derived from `GM_TOKEN_AUTHOR`. Change that token and the saved keys have to be entered again. A
copy of the database alone does not give anyone the keys.

**No sign-in with a subscription.** A Claude, ChatGPT or Grok subscription cannot be used here: an
API key is needed. What the providers' documents and terms say, with links:
[signing in with a subscription](proposals/subscription-sign-in.md).

**Before anything is set on the page**, the server uses the variables in `.env`. With
`GM_MODEL_ID` empty, each job uses its recommended model of the provider; with one named, that model
does every job:

| `GM_MODEL_PROVIDER` | Set |
|---|---|
| `anthropic` (the default) | `GM_MODEL_API_KEY`, or the key on the Settings page; `GM_MODEL_ID` empty for the recommended models |
| `xai` | `GM_MODEL_API_KEY`; `GM_MODEL_ID` empty for the recommended models |
| `openai` | `GM_MODEL_API_KEY` and `GM_MODEL_ID`; `GM_MODEL_BASE_URL` for a compatible server |
| `ollama` | `GM_MODEL_BASE_URL` to the Ollama address and `GM_MODEL_ID` to a model that supports tools: it has no recommended model |

**A model for each agent answered in game.** Support and the Game Master (on Core3, the mode `staff`) each have
"Its model" on their tab of the Agents page: a provider, a model and an effort of the agent's own, a
**Try it**, and the model recommended for that agent. Without one, the agent's turns use
**Answering a player in game**, as every turn did before. The Game Master's model also answers for
the characters of a live scene it directs and for placed characters that only listen; a turn of a
Game Master name set to words only runs on the Game Master's model too.

| Agent | Recommended with an Anthropic key | With only an xAI key | Why |
|---|---|---|---|
| Support | `claude-haiku-5-5`, effort low | `grok-4.3` | Lookups and a plan a person approves |
| Game Master on Core3 (`staff`) | `claude-haiku-5-5`, effort low | `grok-4.3` | Typed calls on the asker, inside caps |
| Game Master | `claude-sonnet-5-5`, effort low | `grok-4.7` | It writes quests and improvises characters' lines alone, read by nobody before they run |

The list is `RECOMMENDED_AGENTS` in `apps/studio/src/studio/models.py`
([why each](proposals/agents-review.md#64-the-recommendation)). An agent's own model is a row of
the Studio service's `studio.job` under `agent:<role>`; its turns are still runs of the job "Answering a
player in game" on the Model use page, which adds them up by agent too, and the Turns page names
the model that answered each. A name's cents limit is checked against its agent's model.

When the same step of a draft is refused three times in a row for the same reason, the Studio service
stops the turn and says so, instead of trying for minutes.

The authoring agent's work is tool calls with long, structured arguments, and that is where small
models fail. Tried on one server with a 24 GB graphics card, one request each:

| Model (Ollama) | A theme, a character | An arc with four phases |
|---|---|---|
| `qwen3:14b` | Looked at the lore, saved the draft | Saved in one call; left out the count it was asked for |
| `gpt-oss:20b` | Looked things up in the game, saved the draft | Failed: its tool call was not valid JSON |

A whole story told in a paragraph was too much for `qwen3:14b`: it needed 28 attempts and nine
minutes to save a draft, and the draft left out parts of what it was told. Choose a hosted model
for the job "Writing a story".

A hosted model writes better content and follows the lore more closely. Whatever the model, what
it saves is a draft, and a person reads it before approving.

## Sign-in

The compose file runs the data API open (`GM_WEB=open`): anyone who can reach the port can read
the activity and write the lore. That is for a home network. To require a password, set
`SWG_MCP_WEB_PASSWORD` on `core` in place of `SWG_MCP_WEB`; the web application then asks for it,
and the Studio service accepts whoever `core` accepts. Agents always need a token for `/mcp`.

The web application is reached in one of three ways, set on `core` and never on a page:

| `core` has | The web application is | The owner's controls (the table below) |
|---|---|---|
| `SWG_MCP_WEB_PASSWORD` | behind a password: a sign-in | ask for the password again, every time |
| `SWG_MCP_WEB=private` (`GM_WEB=private`) | **declared private**: no sign-in, for a web application nobody but the owner can reach | work, from the page |
| `SWG_MCP_WEB=open` (`GM_WEB=open`, the default) | open: no sign-in, and anyone who reaches it could be using it | refused, each with what to set instead |

**Declared private** is for an owner whose web application is reachable only by them: on their own
machine, or a home network nobody else uses. It is a statement the person who runs the service makes,
and the service believes it: whoever reaches the port can do everything the owner can there, a
Developer key (as good as a shell on the host) included. Where anyone else can reach the port, set a
password instead. What it still holds:

- **Only the page itself**, as in every state (below, "A request from another web site").
- **The audit report** is shown with no password. Behind a password it is asked every time because a
  signed-in session could be someone else's; declared private, there is no secret to ask.
- **A saved key is never shown**, in any of the three.
- **`/mcp` keeps its keys**: the declaration is about the pages only.

With both a password and `private` set, `core` does not start and says to choose one. Running tools
from the pages is on under `private` unless `SWG_MCP_WEB_ACTIONS=off`. The Settings page says which
of the three this server is, and the first-run setup explains them. At start the service logs
`the web application is declared PRIVATE (SWG_MCP_WEB=private): ...`.

### Who may reach it: an address list

The service cannot know who reaches its port, so "only the owner" is held by nothing unless you say
which addresses that is. `SWG_MCP_WEB_ALLOW` (`GM_WEB_ALLOW` in `.env`) lists the client addresses
the web application is served to: addresses and CIDR ranges, for example
`192.168.1.0/24,100.64.0.0/10` for a home network and a tailnet. It works in all three states, and
with `private` it is what makes the declaration true. A request from any other address gets `403`
"This web application is not served to ..." before anything runs: the pages, `/api/…` and the
Studio's `/studio/…`. **Not covered:** `/mcp` (coding agents reach it from anywhere, with their keys),
`/healthz`, `/healthz/web`, `/studio/health` and `/runner` (keyed).

How the address is known:

- **The service judges the address that connected to it.** The web container proxies `/api`, so a
  request through it comes from the web container. `SWG_MCP_WEB_PROXIES` names this stack's own
  containers that pass a person's request on (`web,studio` in the compose file). From them, and only
  from them, the service reads the client's address in `X-Forwarded-For`: the rightmost entry, the
  one the web container wrote. Caddy writes it from the address it saw and replaces one a client
  sent. A request with that header from any other peer is refused, so a forged header does not help,
  and a proxy that is named wrongly fails closed (the log says the name does not resolve).
  `SWG_MCP_WEB_PROXIES=none` is for a service people reach directly. With a list and no proxies set,
  `core` does not start.
- **The pages and `/studio` ask first.** The web container serves the pages itself and proxies
  `/studio` to the Studio service, so for those it asks the service (`forward_auth` to `/api/reach`) before it
  answers. The list is kept in one place.
- **What the service sees is what Docker shows it.** From the network, a client's own address
  arrives. From the host itself, and from **another container reaching a published port**, Docker
  shows the bridge network's gateway (for example `172.19.0.1`), the same for both, even with the port
  published on `127.0.0.1` only. Never put the gateway or the stack's own network in the list: that
  admits every container on the host. Settings says which address it saw this page come from, to help
  choose the list. **Name the proxies first** (`SWG_MCP_WEB_PROXIES` may be set without a list): until
  they are named, a request through the web container is seen as coming from the web container itself,
  and Settings says it came through a proxy that is not named, not that it is your address.

**Publish the port on one address only** where you can: `"192.168.1.10:8080:8080"` (the host's address
on the home network) in place of `"8080:8080"`, which publishes it on every address of the host,
VPNs and container bridges included.

Under `private` with no list, the Settings card "Who can reach this web application" and the first-run
setup say plainly that every machine and container that can connect to the port is treated as the
owner, and recommend the list. The service logs one `WARNING: the web application is declared
PRIVATE with no SWG_MCP_WEB_ALLOW: ...` line at start. It still starts: on a machine whose port is
published on `127.0.0.1` only, the service sees the owner's browser and any other container on the
host as the same gateway address, so a list could not tell them apart, and requiring one would only
make that install write down an address that admits both.

### A request from another web site

In every state (password, private, open), every request that changes something is taken only from
the web application's own page: as JSON (`content-type: application/json`) and from the same origin
(the browser's `Sec-Fetch-Site`, or its `Origin`). A browser sends JSON to another site's address only
after asking it first (a CORS preflight), and neither the service nor the Studio service ever says yes, so a
web page open in the owner's browser cannot run a tool, approve a call or change a setting here; it
gets `403` "This is done only from this web application's own page". The service asks this before
any route runs (#415). `/mcp` and the Studio service's runner (`/runner`) are not held to it: each takes a key
on every request, which another site cannot send either.

A script of your own that POSTs to `/api/…` sends `content-type: application/json` (and no foreign
`Origin`); one that sends a form or plain text is refused. A program on the network, or a DNS
rebinding attack, is not stopped by this: that is what a password, or declared private with an allow
list, is for.

### What asks for the password again

Nine controls could open the server to whoever reaches the page, so behind a password the
service asks for it with each of them, every time, whatever the session (a dialog on the page); an
open web application refuses them with a sentence that says what to set instead; one declared
private (above) does them, taken from its own page only:

| Control | Page | With no password, set it here instead |
|---|---|---|
| Under a ruleset that holds them: a test character added, and a grant by hand approved | Rules, Approvals | `testCharacters` in the settings file, then "Back to the settings file's list" on the Rules page. A grant by hand that the ruleset held cannot be approved without a password: refuse it, or make the gift with the game's own commands |
| The ruleset loosened: a looser profile chosen (Personal, Testing), or a switch of Custom moved toward a looser value | Rules | `SWG_MCP_RULESET` on `core` (`official`, `personal`, `testing` or `custom`) and, under `custom`, `rules` in the service's settings file ([mcp-server.md](mcp-server.md#the-ruleset)); then "Use the configuration" on the Rules page, which takes back what was saved there (an upgraded server has its ruleset saved by the upgrade) and is never asked. Making the rules stricter asks nothing |
| A tool switched back on for an agent, under Custom; and a profile chosen that gives switched-off tools back (issue #427) | Rules | `SWG_MCP_RULESET` on `core` set to a profile other than `custom` (every agent then has its role's whole list), then "Use the configuration" on the Rules page. Switching a tool off is never asked |
| A Developer key or a Tester key | Connect a coding agent | `GM_TOKEN` or `GM_TOKEN_QA` in `.env`, then recreate `core` |
| A mode's approval policy set to "nobody is asked" or "acts alone" | Modes | `approvalPolicy` in the service's settings file ([mcp-server.md](mcp-server.md)); take back any choice saved on the page, which wins over the file |
| A prompt version made live | Prompts | Nothing: set a password, or declare it private |
| The audit report | Records, Audit | Read it with the Developer key (the tool `audit`) |
| A provider's key, or a new address | Settings | `GM_MODEL_PROVIDER`, `GM_MODEL_API_KEY`, `GM_MODEL_BASE_URL` in `.env` (`STUDIO_MODEL_*` on `studio`), then recreate `studio` |

The service holds this (`packages/web/again.ts`); a page only shows the answer. At start, an open
web application with actions on writes one line to the service's log saying what a visitor can do.
Whoever holds a Developer key holds the host's Docker, through the service's socket.

### Acting from the web application

The actions in the table above are tool calls. A person's action goes through the same tool as an
agent's, with the same guards, and is in the activity log under the role `operator`.

A risky action (a large grant, a change to a protected character, a broadcast to a planet,
starting an arc, a change to the world, stopping the server) waits for a person when an agent asks
for it: it is parked and shows on the Approvals page. A person acting here **is** that person:
their own risky action runs at once, and is listed under "Decided" as approved by the operator.
With the actions off, the Approvals page shows what waits and decides nothing. What waits for a
person is a setting for each mode: chosen on the Agents page, with `approvalPolicy` in the settings
file as the default ([mcp-server.md](mcp-server.md#approvals)). Changing a mode is one of the
operator's actions: with the actions off, the Agents page only shows.

| `GM_WEB_ACTIONS` | |
|---|---|
| `off` (the default in the compose file) | The pages only read, and write the lore |
| `on` | People can act. With no sign-in, that is everyone who can reach the port |

Three tools are never run from the web application, whatever the setting: running code in the game
(`eval`), QA commands (`qatool`), and stopping or restarting the game server (`restart`).
Those stay with an agent in developer mode (QA also has the first two, for test characters). When
that mode's policy is "risky", a dangerous or destructive eval, a stop or a restart is parked when
the agent asks, and is approved here.

`core` holds the Docker socket: it is how the game master reaches the game server, and it is
host-level access. Give the main token (developer mode) only to an agent you would give a shell on
that host, and never to one a player's message can reach; the Studio service is given the `author` mode's
token, which cannot change the game.

## Modes, and which message reaches which

An agent connects with one token, and the token carries its mode: developer (every tool), QA,
support, game master, author, or narrator (its key only: no page lists it). What each may do is on the **Modes** page and in
[mcp-server.md](mcp-server.md#modes).

### Tells and names

The service reads the tells players send to the game's agent name (the chat server's
`agentChatName`) and keeps each one with where it went. Open **Names** (under Setup), add that
name and bind it to a mode (support, the game master or staff; a Game Master name may be set
to start **words only**: a recap, a letter, the news, and never a quest); from then on
**Tells** (under Records) shows each tell as "to Support, answered here" or as refused, with the
reason. Every name is **answered here**: its tells become turns of this application's own agent,
each with the limits set on the name's form, and each answer is on **Turns** (under Records), with
**Stop** for one that runs. A name kept from a version in which a name could be answered outside
this application answers nothing until a person chooses its mode and saves it: the Agents page and
the Now page say so. Two things must be true for a turn to run:

- The Studio service's runner signs in to `/runner` with its own key: `GM_RUNNER_KEY` in `.env`, which the
  compose file gives the game master service (`SWG_MCP_RUNNER_KEY`) and the Studio service
  (`STUDIO_RUNNER_KEY`). Without one, the author token (`SWG_MCP_TOKEN_AUTHOR`) does it, and the
  service's log and the Settings page warn: whoever holds the author token could then claim any
  player's turn and read their conversations. With neither, every turn waits ten minutes and expires. The runner is on unless `STUDIO_RUNNER=false`.
- A model for the job **Answering a player in game** on the Settings page (else the chat's is
  used), with a key that works: **Try it** on that row says so. A model that calls tools well is
  needed; a small local model is not enough.
- The mode's agent is switched on on the **Agents** page. Switching it off stops its turns.

**The Writer's panel** (issue #481): **Ask the Writer**, at the top of the menu on a server that has
the Writers' room, opens a person's conversation with the Writer beside the page they are on. It is one
conversation: the Writers' room shows the same one at full width, and the panel goes on in whichever
was opened last. Which one that is, and whether the panel is open, is kept by the browser alone; the
Studio stores conversations as before and nothing new. From 1280 pixels of width the panel stands
beside the page, below that it lies over it. It needs nothing set: no variable, no migration.

**The Writer filling in a form** (issue #433): on a lore entry's form and on the News page's
headline form, what is typed into the box **Describe what you want** or into the panel is a turn of
that conversation with the form's tools. It runs with the model of the
job the form is for: **Writing a story** on a story's form, **Writing an arc** on an arc's, and
**Writers' room chat** on every other and on the News page. The turn waits for the page while it sets the
fields; `STUDIO_FORM_WAIT_S` (default 120) is how long before the Studio service ends a turn whose page
never answered. An arc is written in several calls (its words, each phase, each world change, what a
phase pays, how it can end), each a request of its own in the one turn, so the model for **Writing
an arc** must call tools well: a small local model is not enough. A story is written whole in one
call (`set_story`: every quest with its steps), which a refusal makes the model write again in full,
so the model for **Writing a story** must hold a long, nested call together. **Suggest** beside a
field is a turn of the same conversation with the model of **Suggesting a value for one field**, whatever kind
of entry the form holds and whatever model the conversation chose. The Writer's words and, where the
model streams any, its thinking are read in the panel. A turn on a form is given the conversation
so far (the newest `STUDIO_HISTORY_LIMIT` messages, 40 unless set): a long conversation makes each
ask on a form cost more than a first one, and **New conversation** in the panel begins a short one.
The conversations that a form's box kept to itself before the panel are still not among the Writers'
room's conversations, and the Studio service removes each a day after its last ask; every ask stays counted
on the **Model use** page.

**The review job** (issue #144) runs under the same switch. A review a person asks for on the
Feedback page, or the weekly one when it is switched on there, waits as a queued run until the
Studio claims it (every ten seconds) with the model of the job **Reviewing feedback** on the Settings
page. A Studio with `STUDIO_RUNNER=false` runs no review: the run stays queued.

**The game master answered here.** A name bound to the game master mode and answered here also
takes the game's events: a line heard or a fight in one of its scenes, a quest it wrote finished,
something it placed found, a player with an open story back in the game. Each starts a quiet turn
(nothing is sent to the player; the turn's note is on Turns), at most "Turns the game's events
start in a day" (60 by default) while the Game master agent is on. Switch the name off to take no
requests from players; events still reach it. A person's decision on a call a turn asked for, and
a player's answer in a window a turn opened, start a turn in that turn's lane, for any mode.

**Names for the team.** Players and the team reach the **Game Master** by one name (`gm` on a new
server, #510): what one asks for themselves (move me, give me this, spawn these around me) is held
by the Rules' "What a player may ask for themselves", and a call for another player or for everyone
by their own switches. A name for "The server's team" bound to the Game Master marks its senders as
the team. The
Writer is not reached from the game (#327): the team writes lore, stories and arcs in the Writers' room, and a
name kept for it from before is switched off. The game writes tells for one name until
its chat server takes a list (issue #200); until then choose which one name the game's
`agentChatName` is, and list the names in the service's setting `chatNames` when the game has
more.

- **`tellIntake`** is `on` by default: the service reads the file, answers each name, and tells a
  refused sender why, once in ten minutes. `record` and `answer-refusals`, its values from before,
  are read as `on`.
- **`off`** stops the reading and hides the Names, Tells and Turns pages.

How it works, and what survives a restart: [a tell's way in](design/game-master.md#a-tells-way-in).

### Connect a coding agent

The server's agents are on the **Agents** page (under Setup), one for each mode: nothing is added,
and each runs in the application. A coding agent or a test runner you run connects over MCP with
one of two keys, on **Connect a coding agent** (under Setup): a **Tester key** (the `qa` mode: reads
everything, changes the test characters only) or a **Developer key** (the `developer` mode:
everything, made only after a warning). A key that an agent which runs here was given before still
works until you take it away on its tab of the Agents page. The loop of an automated test, with a worked example:
[testing-with-a-coding-agent.md](testing-with-a-coding-agent.md).

1. On the key's card, **Make a Tester key** (or a Developer key).
2. The page shows the key once, with the configuration for a harness (a `claude mcp add` line, a
   `.mcp.json` entry, the address and header) and copy buttons. Copy it now: the server keeps only a
   hash and cannot show it again.
3. Put it where the program runs: the `Authorization: Bearer <key>` header of its MCP server
   entry, at `http://<host>:8080/mcp`.
4. From then on the Agent activity page, the Approvals page and the budgets name that agent.
   **Switch off** stops it at its next request, whatever key it comes with, until it is switched
   on; no other agent is touched. A lost key cannot be read back: **Make a new key**, and the old
   one stops working.

Switching, connecting and taking a key away are the operator's actions, so they need
`GM_WEB_ACTIONS=on`.

### Tokens in `.env`

A token of the server's configuration is the key of its mode's agent: the log names that agent,
and switching the agent off refuses the token too. The Agents page and Connect a coding agent name them by variable and
cannot change them. Two are needed there: `GM_TOKEN` (the service does not start without it) and
`GM_TOKEN_AUTHOR` (the Studio service's). `GM_RUNNER_KEY` is the runner's and the secret the two services
share; until it is set, `GM_TOKEN_AUTHOR` is that too (the Settings page warns). For the others,
a key made on Connect a coding agent is the better choice: it can be replaced there, with no restart.

| `.env` | Mode | Give it to |
|---|---|---|
| `GM_TOKEN` | developer | The owner's own agent. Never an agent a player's message can reach |
| `GM_TOKEN_GAMEMASTER` | game master | Nothing, as a rule: the game master runs in this application, each turn with a key of its own. Only a program you run yourself in that mode (a test) |
| `GM_TOKEN_SUPPORT` | support | Nothing, as a rule: Support runs in this application. It works each problem as a ticket (the Tickets page): it changes the game only as a call of a ticket's plan, and the plan waits for a person on the Approvals page and on the ticket's own page |
| `GM_TOKEN_QA` | qa (the Tester key) | A coding agent's automated tests. Set the test characters on the Rules page first: until then it can change nobody |
| `GM_TOKEN_AUTHOR` | author | The Studio service (the compose file does this) |
| `GM_TOKEN_NARRATOR` | narrator | Nothing, as a rule: a Game Master name set to words only runs with the narrator's tools in this application |

Each token is its own, at least 24 characters (`openssl rand -hex 32`). A mode with no token
here and no key made on Connect a coding agent has nothing that can connect in it.

Which mode a message reaches:

| A message from | Reaches | In mode |
|---|---|---|
| A character in game, with `/tell <name>` | This application's own agent, in a turn of that name | the name's mode (the Agents page); never developer or QA |
| A person in the Writers' room | The authoring agent | author |
| A person on a page of the web application | No agent: the tool runs for them | operator (a person; nothing waits) |
| A player speaking to a placed character | A model with no tools | none |
| Your coding agent or test runner, over MCP | Itself, with its key | developer or QA |

Tokens set
as `SWG_MCP_TOKEN_DIRECTOR`, `_STAGE`, `_STORYTELLER` or `_COMPANION` keep working for one release
as the game master's and the narrator's; the log says so at start.

## The scale to design for

One instance serves one game server. Design for the largest communities of this game: about **500
players online** at a time and **1,000 to 1,300 different players logging in a day**, and no
more. That is what the store, the paged lists, the log, the clock and the per-player budgets are
sized for; nothing is built for a bigger server, and a change that only matters beyond it waits for
a measurement. The product is in early development with one user (the owner): its store may be
cleared and reset, and a change keeps no old data for compatibility
([AGENTS.md](../AGENTS.md), "Where the product stands").

## Backup

`docker compose exec db pg_dump -U gamemaster gamemaster` is everything the game master knows:
stories, the activity log, the game's events as reported, the lore and its versions, and the
studio's conversations. The `gm-state` volume holds the change journal used for undo.
