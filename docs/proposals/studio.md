# The Writers' room: people and AI write the world together

**Status: proposal, built as a first working version.** Built: content records with versions and
approval, `canon` and `draft`, the `author` role, the React application with its Canon
editor and Writers' room chat, and the Studio service on Strands Agents
([how to run it](../stack.md), [how it fits together](../design/game-master.md)). Not built: the
Calendar and Templates pages, checking a draft's names against the game before approval, arcs,
and accounts for admins who may write but not approve.

## 1. What it is for

So far every story starts from an agent's own invention. A server's owner and its admins know
things no agent can: the tone they want, the factions of their community, the event planned for
Saturday, the villain who has been running for a month. They need to put that into the system, and
they should not have to fill in forms to do it.

- **Server admins set the scene** for their private server: themes, a server-wide event, a story
  that runs across the whole server.
- **People write with the AI's help**, in a chat like ChatGPT: "draft me a three-week arc about a
  spice shortage on Tatooine", then edit what comes back.
- **The in-game AI uses what was written.** An approved theme, event or character is something
  every game-master agent reads before it invents anything.
- **Everything the AI did stays visible**, as in the platform's pages today.

## 2. The parts

```mermaid
flowchart TB
    people["Owner, admins<br/>browser"]
    agents["In-game agents<br/>(game master, director, stage…)"]
    subgraph stack["swg-gamemaster (one stack, one address)"]
        web["Web application<br/>React, shadcn, assistant-ui — built with Bun"]
        studio["Studio service<br/>Python, FastAPI, an agent SDK"]
        core["Game master service<br/>Node: MCP endpoint, tools, guards, data API"]
        db[("PostgreSQL")]
    end
    llm["Model provider"]
    game["Game server<br/>(the bridge)"]
    people --> web
    web -- "pages, records: /api" --> core
    web -- "chat, drafts: /studio" --> studio
    studio -- "its tools: /mcp, role author" --> core
    studio --> llm
    studio --> db
    agents -- "/mcp" --> core
    core --> db
    core --> game
```

| Part | What it does | Technology |
|---|---|---|
| Web application | Every page of the platform, and the Studio service's chat and editors | React, TypeScript, shadcn/ui (Tailwind), assistant-ui for the chat, built and run in development with Bun; served as static files |
| Studio service | Runs the authoring agent: takes a person's message, lets the model use tools, streams the answer, saves drafts | Python, FastAPI, an agent SDK, the `assistant-stream` package to speak assistant-ui's stream format |
| Game master service | What exists today: the MCP endpoint, the tools and their guards, the store, the data API | Node, TypeScript (unchanged) |
| Database | Everything: stories, activity, events, and the content of section 4 | PostgreSQL (one database, both services) |

**The Studio service's agent is one more MCP client.** It connects to `/mcp` with a role token, like any
other agent, and that is how it looks things up in the game: creature names, relics, places, who
is online, the war standing. Nothing about the game is implemented twice, the guards apply to it
as to everyone, and its calls appear in the activity log with its role.

## 3. Technology choices

| Choice | Why | Instead of |
|---|---|---|
| **React with shadcn/ui** | The owner's choice. Components that are copied into the repository and owned, on Tailwind; the standard the chat library builds on | The plain HTML pages that exist today, which were a first read-only view and are replaced by this |
| **assistant-ui** for the chat | A ChatGPT-like thread with streaming, tool calls shown as they happen, editing and branching, built on shadcn. It leaves the backend open | Writing a chat interface |
| **Bun** | One tool for installing, building and running the web application's development server; fast | Node with a separate bundler for the web application. The game master service runs on Bun as well |
| **A Python service for the authoring agent** | The agent SDKs worth using are best in Python, and the chat does not need the speed of the tool path. FastAPI is small and well known | Putting the chat agent into the Node service, which would tie the choice of agent SDK to TypeScript |
| **An agent SDK, not a hand-written loop** | Tool calling, streaming, handoffs between agents, tracing and guardrails are solved problems | A model client and a while-loop |
| **The agent reaches the game only through `/mcp`** | One set of tools, one set of guards, one activity log | A second, direct path from Python to the game |
| **Drafts are approved by a person before the in-game AI can use them** | An authoring agent that can publish by itself is an agent that can change the tone of the server because a prompt was unclear | Auto-publish |

**Which agent SDK:** Strands Agents is the one in use, because Anthropic, OpenAI and a local
Ollama are all first-party providers in it, and the owner's models are on the first and the last.
The agent sits behind one small interface in the Studio service, so the choice can be revisited. Both
candidates fit the design, because both take a streamable-HTTP MCP server as a tool source:

| | OpenAI Agents SDK | Strands Agents |
|---|---|---|
| Models | OpenAI's first; others through an adapter | Bedrock by default; Anthropic and OpenAI as first-party providers; others by a provider interface |
| MCP | A streamable-HTTP MCP server class, passed to the agent | An MCP client whose tools are passed to the agent |
| Multiple agents | Handoffs between agents | Agents as tools, and multi-agent patterns |
| Tracing | Built in, to OpenAI's dashboard or elsewhere | OpenTelemetry |


## 4. Content people write

New records in the database. Each has a state, an author and a history of versions.

| Record | What it is | Example | How the in-game AI uses it |
|---|---|---|---|
| **Setting** | What is true of this server's world | "Jedi are rare and hunted" | Shown with every situation report (this exists today as one configured note; it becomes editable) |
| **Theme** | A tone or subject running for a while | "The spice shortage: prices up, tempers short" | Agents colour every story with the themes in force |
| **Server event** | Something happening to the whole server, with dates | "Boonta Eve races, Friday to Sunday, Mos Espa" | Listed in the situation report when it is running or near; agents point players at it |
| **Story template** | A story's shape with the names left open | "A debt called in": hook, journey, turn, two endings | A director fills it in for a player |
| **Scene template** | A cast, their lines and reactions, a place | "Checkpoint shakedown": two troopers, an officer | A stage manager plays it |
| **Chronicle template** | A quest's tasks with the places and targets left open | Message, travel, hunt, message | A director gives it to a player with the blanks filled |
| **Cast member** | A recurring character | "Vess Tarkin, moisture farmer, owes money to Dravis" | Agents use the same name, voice and facts every time |
| **Place** | A named spot with coordinates | "The old well, 3900 -4600, Tatooine" | Waypoints and scene locations |
| **Arc** | A story for the server in phases over weeks | The living-world proposal's arc | The director runs it |

```mermaid
stateDiagram-v2
    [*] --> Draft: written by a person, by the AI, or together
    Draft --> Draft: edited (a new version)
    Draft --> Approved: an admin approves it
    Approved --> Active: its dates begin, or an admin switches it on
    Active --> Ended: its dates end, or an admin ends it
    Approved --> Draft: sent back
    Ended --> Archived
    Archived --> Draft: copied to start a new one
```

Only **approved** and **active** content reaches the in-game agents. Each record says who wrote it:
a person, the AI, or both, with the conversation it came from.

Everything is checked against the game before it can be approved: a creature that does not exist,
a relic that is not a relic, coordinates off the map, a chronicle template with thirteen tasks are
caught by the same lookups the tools use.

## 5. How the in-game AI uses it

One new read tool for every role, and a rule.

- **`canon`**: the approved content that applies now. Without arguments: the setting, active
  themes, running and upcoming server events. With a place or a character: the cast members,
  places and templates that fit.
- **The rule, in the server's instructions:** read the canon before inventing. Use a cast member
  who exists before making a new one. Do not contradict a theme in force or an event.
- **`situation`** gains a section for running server events and the themes in force, so an agent
  that only looks at the situation still sees them.
- When an agent uses a template or a cast member, the story records which, so the pages can show
  where each piece of content was used.

## 6. The chat

```mermaid
sequenceDiagram
    participant P as Admin
    participant W as Web application
    participant S as Studio service
    participant M as Model
    participant G as /mcp as role author
    participant D as PostgreSQL
    P->>W: "Draft a weekend event around the Boonta Eve races"
    W->>S: message (stream)
    S->>M: conversation + tools
    M-->>S: call catalog, find (what exists in Mos Espa?)
    S->>G: tool calls
    G-->>S: names, places
    M-->>S: a draft server event, two scene templates
    S->>D: save as drafts, linked to this conversation
    S-->>W: text and draft cards, as they are written
    W-->>P: the answer, with the drafts to open and edit
    P->>W: edits, asks for changes, approves
    W->>S: approve
    S->>D: state = approved
```

The authoring agent can read the game and write drafts. It cannot change the game: its role holds
no tool that grants, spawns or creates a quest. Trying a draft out in the game is a button for a
person, and goes through the game master's tools with the usual confirmation.

Conversations are kept, with the drafts they produced.

## 7. Pages

The platform's pages, rebuilt in React, plus:

| Page | Shows | Can do |
|---|---|---|
| **Studio** | A chat with the authoring agent; the drafts it and you have made in this conversation | Write, ask, edit a draft beside the chat |
| **Canon** | Setting, themes, server events, cast, places, by state | Edit, approve, switch on, end, archive |
| **Templates** | Story, scene and chronicle templates | Edit, approve, see where each was used |
| **Calendar** | Server events and arc phases on a timeline | Move dates |

## 8. Order of building

1. **Content records and `canon`.** The tables, validation against the game, the read tool,
   the rule. Content can be written by hand through the API. The in-game AI starts using it.
2. **The React application.** The platform's existing pages in React, shadcn and Bun, with Canon
   and Templates editors. The plain pages are removed.
3. **The Studio service and the chat.** FastAPI, the agent SDK, the author role, assistant-ui.
4. **Calendar and arcs.** Dates, phases, the living-world proposal's director on top.

Step 1 does not depend on any decision below.

## 9. Open questions

- **Which model** for the Studio service in the long run. A local model works and costs nothing; a larger
  hosted model writes better.
- **Who may approve.** One operator today. Admins who can draft but not approve would need
  accounts and roles in the web application.
- **How much the in-game AI may deviate** from a template: fill in the blanks only, or adapt
  freely within the theme.
