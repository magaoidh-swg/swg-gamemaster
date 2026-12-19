# swg-gamemaster: instructions for agents

Read this before you change anything. It says what the product is for, what every change is held
to, how work is done, and where what we learn is written down. The detail of each kind of work is
in a skill (section 3); the facts about the game engines are in
[docs/knowledge/](docs/knowledge/README.md). This file stays short: when you add to it, ask
whether a skill or the knowledge base is the better place.

## Where the product stands

The owner's statement of what this is today:

1. **Nobody uses the application right now.** The owner is its only user. It is developed and
   tried on the owner's private game servers.
2. **The game's database and the game master's store may be cleared and reset.** Nothing is at
   stake and nobody is playing for real.
3. **It is early development, and the risk is low.**
4. **Anything developed or changed is designed and built with no backwards compatibility.** No
   running service is supported. A change does not read an old configuration value, keep a
   redirect for an old link, or keep a row only for the past's sake, unless the feature itself
   needs it. See "Rules that have cost us before" for what a change that invalidates stored rows
   or a setting says.
5. **The scale to design for**, should it become a product others run: about 500 players online
   and 1,000 to 1,300 different players logging in a day, and no more
   ([docs/stack.md](docs/stack.md#the-scale-to-design-for)).

**What does not change.** The principles of section 2 (the service decides, a person approves, who
an agent may act on, the economy, everything recorded) are the product's design, not
compatibility. The repository is public. Keys are kept as before (their hash, never the key).
Verifying a change with evidence before its issue closes, trying it on the test stack first, and
creating nothing test-like on a deployed game master all hold.

## 1. What this is

A service that lets AI agents work inside a running Star Wars Galaxies server, through the
systems the game already has, with a person in control.

It has **two uses**. They share the service, the log and the web application. They do not share
trust.

| | **Operations** | **Living world** |
|---|---|---|
| For whom | The people who run the server, and players with a problem | Every player |
| What an agent does | Looks things up, tests, fixes, supports | Tells stories: quests, scenes, arcs, characters who answer, a town that changes |
| Succeeds when | The problem is verified, fixed exactly, and recorded | Players have something to do that feels written for them, and the world's economy and rules are as they were |
| Fails when | It gives a player more than they lost, or changes something nobody approved | It hands out wealth, places something broken, or says something the world does not hold |
| Its modes | **Developer** (everything, for the owner alone), **QA** (test characters only), **Support** (read, propose, fix after approval) | **Game master** (one agent in game, reached by `/tell gm`: what a player asks for, as far as the server's Rules allow by who it touches, and stories inside what is approved and inside a budget; a name of it may be set to start words only, which runs as the `narrator` role; the Sandbox, id `staff`, is merged into it, #510, and on Core3 the Game master keeps that id), **Writer** (id `author`: drafts, in the web application only, never reached from the game), and **a character's voice** (words only, and no token: it is not a mode) |

One instance of the application serves one game server. A second server gets a second instance.

## 2. What every change is held to

1. **The service decides, not the prompt.** A limit that matters is code in the service: who may
   do it, how much, to whom. A sentence in a prompt is advice. Never add a rule an agent is
   merely told to follow where the service could refuse instead.
2. **A person approves what matters, by acting, not by being quoted.** Content is approved in the
   web application before it reaches the game. A risky action waits for a person: the service
   parks the call and runs it when someone approves it on the Approvals page. An agent's claim
   that "the owner said yes" is not an approval, and no tool of either driver takes one as an
   argument (`confirmed_by_owner` is gone). A new risky action calls `needsApproval(reason)` before it sends anything to
   the game; it never adds an argument, and it adds its line to the list the Approvals page shows
   (`drivers/swg-source/held.ts`, `drivers/core3/held.ts`; `tests/held.test.ts` fails without it). A reason that touches the economy, a protected character
   or everyone on a planet is held: `needsPerson(reason)`, which waits under every policy but the
   developer's and QA's `none` and which a mode that acts alone never passes. A support fix is
   approved as a whole: the plan of a ticket is one approval, and only the plan's calls are made.
3. **A mode is a role: tools, limits, an approval policy, and who it may act on.** The product
   defines one agent for each mode (`DEFINED_AGENTS` in `packages/core/agents.ts`; a new mode gets
   its agent there): a person never invents one, and switches one off on the Agents page, which
   the service holds for every key it comes with. A key carries one role, and the agent is never
   told about tools outside it. The log, the approvals and the budgets name the agent, also for a
   key of the configuration. The service keeps a key's hash, never the key. Text from a player must never reach an agent that holds
   administrator tools wider than the server's ruleset allows: which mode a player's tell would reach is decided by the service from the
   name that was told and what the game says about the sender (`packages/core/route.ts`), and a
   mode that holds every tool cannot be bound to a name everyone may use. The Game master, which a
   player reaches, does what a player asks only as far as the ruleset lets it, decided by the service
   on every call of a turn by what the call does and who it touches (#510, `packages/core/ruleset.ts`,
   `touchRefusal` in `packages/core/roles.ts`, each tool's class in the driver's `roles.ts`): a
   request for the one who asked (`forSelf`), a call that touches another player (`forOthers`), or a
   change for everyone (`forWorld`); a refused call names the rule and is never parked, and a request
   is made only in a turn a player's tell started (or an answer that continues it), never in one the
   game or the clock started. The profiles are by the kind of server (#511): Official (nothing
   because it was asked; a change for everyone is the team's), Personal (what anyone asks, no caps),
   Testing (anyone for themselves, the team alone for another player or everyone) and Custom; a
   profile or a Custom value that loosens a switch asks for the password again. A protected character
   is guarded against others: a change another player asked for, or an agent made with nobody asking,
   waits for a person (`needsPerson`); what it asks for itself in its own turn is held by `forSelf` as
   anyone's is (`ownRequest` in `packages/core/approvals.ts`, which knows the asker from the service,
   never from a call's text). A mode that does nothing but requests (`forStaff`: Core3's Game master, id `staff`) is
   bound no wider than `forSelf` lets it: `checkName` refuses a wider name and `routeTell` refuses a
   tell to a name that is wider than the ruleset allows. A turn of this
   application's runner gets a token of its own that names the player who asked: a call made with
   it acts on that player only (`asker`), and the service, not the model, says who that is
   (`packages/core/turns.ts`). Each driver's roles are in its `roles.ts`
   (`drivers/swg-source/roles.ts`); what every mode shares (its shape, who it may act on, its view
   of the server, its settings and approvals, the turns) is `packages/core` (`roles.ts`,
   `modes.ts`, `mode-approvals.ts`, `desk.ts`), never copied into a driver. What a role may never
   do goes into `refusal` (`packages/core/roles.ts`) or the driver's `more` (it is asked before the
   approval policy, so it is refused and not parked), never into the role's prompt. Which of its
   role's tools an agent has is a person's choice under the Custom profile, kept as what is taken
   away (`packages/core/agent-tools.ts`, #427) and held in the same place, `roleView`: a tool that is
   off is not offered, and a call to it is refused there. Anything that hands a role's tools to an
   agent or runs a call for one goes through the role's view, or the choice does not hold for it.
4. **Use the game's own systems.** Quests are the game's Chronicles. Places come from the game's
   map. A reward is the game's item, a creature the game's creature. Before building something
   new, find what the game already has (section 7) and drive that. Nothing is added to the
   client, and no table to the game's database.
5. **Nothing is invented.** A name, an item, a creature, a coordinate is checked against the
   running game before it is saved or used. A place must be somewhere a player can stand.
6. **The economy is not ours to spend.** A reward is small, fits the character's level, and is
   counted against a budget. When in doubt the answer is no reward. The service holds this, not
   the prompt (`packages/core/budget.ts`): everything given is recorded, a gift above the reward
   table for the character's level or over a budget (a character's day, an agent's day, an arc)
   waits for a person, and an arc's payout stops at the arc's budget. One switch of the server's
   ruleset lifts these caps and budgets, and only these: `caps`, held under Official, off under
   Personal and Testing or a Custom a person chose with the password again (`capsHeld`; the owner's
   decisions in #426 and #511, for a server where nothing is at stake). With it off nothing is cut, parked or
   refused for its size, and everything given is still recorded and can still be undone; the asker rule
   and protected characters hold under every profile. Whatever cuts, parks or refuses by a cap or a
   budget asks that switch. The server's ruleset (`packages/core/ruleset.ts`) can also hold more: under Official an agent gives only what was earned and nothing because it was asked (`refusal`), and a person's grant waits like an agent's (`holdToBudget`). A new way of giving
   something goes through `grant` in `drivers/swg-source/gm.ts`, so that it is checked and
   recorded; it never sends its own grant to the game.
7. **Everything is recorded, and what can be undone has an undo.** Every tool call is in the
   activity log with who made it: the agent, when its token named one. A change to the game is in
   the journal. Every model call the application makes is recorded with its tokens, never with
   its prompt or its reply (`apps/studio/src/studio/usage.py`).
8. **Features are settings.** What a server uses (which models, which modes, what needs approval,
   which budgets) is chosen on a page, not in a file, and the web application shows only what
   this server has.
9. **A model is used where judgement is needed and nowhere else.** A story that is approved runs
   by rule. A character's voice gets words and no tools.
10. **Plain words for people.** No page asks a person for JSON. Every term a page uses is on
    the Glossary page, with an example.

When a change conflicts with one of these, stop and say so in the pull request. Do not work
around it.

## 3. How it is built, and where to read

| Part | Where | Notes |
|---|---|---|
| Game master service | `packages/core`, `packages/web`, `drivers/swg-source` (SWG Source, NGE), `drivers/core3` (SWGEmu Pre-CU) | TypeScript on Bun. The MCP endpoint, the guards, the store (PostgreSQL or SQLite), the data API |
| Web application | `apps/web` | React, shadcn/ui, built with Bun |
| Studio service | `apps/studio` | Python 3.15, FastAPI, Strands Agents. Holds the models and their keys; the authoring agent, a character's voice, and the runner that answers the names answered here |
| Guides for in-game agents | `skills/<driver>/`, `prompts/` | Served with the tools by the product. `bun run gen` after editing. Not the skills below |
| The game's side | The GM bridge scripts live with the game's scripts, in the SWG Source forks; `bridge/` here says which files they are and cuts a release of them with an install step (`bridge/README.md`) | A change there needs a new game image and a restart, and a new release |

**Documents**, in this order: [README.md](README.md) (what is built and how far each part has
been tried), [docs/design/game-master.md](docs/design/game-master.md) (layers, state, flows, what
happens across a restart), [docs/design/domain.md](docs/design/domain.md) (every entity of the
world's content, its fields and relations, and the loop: read it before a change to a kind of
lore, a field of one, or what agents are told), [docs/stack.md](docs/stack.md) (running it),
[docs/proposals/design-review.md](docs/proposals/design-review.md) (what is weak, and the issues
that fix it). History is only in `docs/history/`; every other file describes the present.

**Skills for working on this repository** are in `.agents/skills/` (Claude Code finds them
through the pointers in `.claude/skills/`). Load the one that fits before you start:

| Skill | Use it for |
|---|---|
| [`gm-workflow`](.agents/skills/gm-workflow/SKILL.md) | From an issue to a merged, released change. Start here |
| [`gm-checks`](.agents/skills/gm-checks/SKILL.md) | Running every check, reading the output, the made-up game of the tests, what CI runs |
| [`gm-add-a-tool`](.agents/skills/gm-add-a-tool/SKILL.md) | Every place a new tool, action or argument touches |
| [`gm-store`](.agents/skills/gm-store/SKILL.md) | Migrations by number, both backends, testing them |
| [`gm-web-page`](.agents/skills/gm-web-page/SKILL.md) | A page: navigation, words, the data API, forms, the place picker, a browser |
| [`gm-studio`](.agents/skills/gm-studio/SKILL.md) | The Studio service: Strands, the model jobs, tests without a model |
| [`swg-source-engine`](.agents/skills/swg-source-engine/SKILL.md) | How the NGE server works, and where to look a fact up |
| [`swg-source-bridge`](.agents/skills/swg-source-bridge/SKILL.md) | Adding a verb to the GM bridge, end to end |
| [`core3-engine`](.agents/skills/core3-engine/SKILL.md) | Core3 as far as its driver needs |
| [`gm-in-game-test`](.agents/skills/gm-in-game-test/SKILL.md) | Trying a change in the real game, and what went wrong before |

**The shared SWG skills** of [magaoidh-swg/swg-agent-skills](https://github.com/magaoidh-swg/swg-agent-skills)
(plugins `swg-source`, `swg-client`, `swg-handoff` and `core3`) are installed into this checkout
from the release pinned in `swg-agent-skills.lock.json`, by the installer copied from that release
as `tools/install-skills.mjs`. Git ignores what it writes. In a new clone or worktree, before the
first session:

```sh
node tools/install-skills.mjs apply --lock swg-agent-skills.lock.json
node tools/install-skills.mjs check --lock swg-agent-skills.lock.json
```

`check` prints the release and commit in effect (CI runs both). If a skill below is missing, say
so in your report instead of guessing; do not read a copy from another checkout.

| Task | Skill (relative path) |
|---|---|
| How the NGE server works: the console, `runScript`, triggers, objvars, datatables, string ids, login, tells, mail | `swg-source-server`: `.agents/skills/swg-source-server/SKILL.md` |
| Which NGE build target to run for a script, a table or a template, and what it changes | `swg-source-build`: `.agents/skills/swg-source-build/SKILL.md` |
| Choosing a read or write interface to the NGE server for a tool, and restricting console and script access | `swg-source-integration`: `.agents/skills/swg-source-integration/SKILL.md` |
| A running NGE client's configuration, a missing asset, a UI binding or label | `swg-source-client-runtime`: `.agents/skills/swg-source-client-runtime/SKILL.md` |
| Building or packaging an NGE client | `swg-source-client-build` (64-bit) or `swg-source-client-build-stock` (stock Win32): `.agents/skills/swg-source-client-build/SKILL.md`, `.agents/skills/swg-source-client-build-stock/SKILL.md` |
| Core3 Lua and its engine pitfalls | `core3-lua`: `.agents/skills/core3-lua/SKILL.md` |
| Building and running a Core3 server, its console and logs | `core3-server`: `.agents/skills/core3-server/SKILL.md` |
| Core3 rates and feature switches | `core3-tuning`: `.agents/skills/core3-tuning/SKILL.md` |
| Start a test character, capture the client, log out | `swg-client-drive`: `.agents/skills/swg-client-drive/SKILL.md` |
| Choose and publish evidence for a deployed change | `swg-client-verify`: `.agents/skills/swg-client-verify/SKILL.md` |
| Triage an issue, delegate, hand back or resume work | `swg-handoff-triage`: `.agents/skills/swg-handoff-triage/SKILL.md` |

A brief that delegates work names each skill above that the task needs, with its path. A shared
skill grants no permission: commands, tests and rules for this repository are in this file and
in our own skills. When a shared skill is wrong, run `check` and note the release and commit, and
follow the skills repository's
[correction route](https://github.com/magaoidh-swg/swg-agent-skills/blob/main/CONTRIBUTING.md): a
fact true of any server goes there after its privacy check, what applies only here goes into this
repository, and deployment details go to neither.

**Agent setup**, the same for every coding harness. Run `bun run agents:setup` once after you
clone, and again to update:

- **Documentation servers**, declared in `.mcp.json` (Claude Code and others) and
  `.codex/config.toml` (Codex): Context7, for current documentation of the libraries (its
  queries leave the machine: ask about a library, never send project text), and the Strands
  Agents documentation server for `apps/studio` (needs `uv`). A harness asks you to approve them,
  and reads them only in a folder you trust.
- **The shared SWG skills** above: the setup runs the installer's `apply` and `check` with
  `swg-agent-skills.lock.json`. They come by that route alone: do not also install or enable
  the `swg-agent-skills` plugins for this folder, or each skill is there twice. To move to a new
  release, follow the skills repository's guide to adopting (`update-lock` from the release's
  inventory, and the installer copied from the same commit).
- **Third-party skills**, pinned to a commit in `scripts/agent-skills.json`: shadcn/ui's own skill
  and three of Docker's. The setup copies them into `.agents/skills/` and `.claude/skills/`, where
  git ignores them. To update one, change its commit there.

**The engines' sources** are other repositories: SWG Source in
[swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) (scripts, tables),
[swgsource-src](https://github.com/magaoidh-swg/swgsource-src) (C++) and
[swgsource-main](https://github.com/magaoidh-swg/swgsource-main) (the build); Core3 in
[swgemu-Core3](https://github.com/magaoidh-swg/swgemu-Core3). When you are unsure what the game
does, while planning or refining an issue as much as while building, read the source and cite the
file and line. Do not guess, and do not trust a function's name.

## 4. How work is done

The steps, with their detail, are the skill [`gm-workflow`](.agents/skills/gm-workflow/SKILL.md).

1. **Work comes from a GitHub issue** in this repository that says why, what, and when it is
   done. If it does not, write that into it first.
2. **A branch and a pull request for each issue.** The pull request follows the template: why,
   what, how, what was checked, what was learned. It ends with `Refs #n`, not `Closes #n`: the
   merge does not close the issue (step 9). Squash merge.
3. **Tests with the change.** Rules go in a file without React or I/O and get unit tests. The
   made-up game in `drivers/swg-source/story.test.ts` plays the game's part.
4. **Every check passes before you ask for a merge**
   ([`gm-checks`](.agents/skills/gm-checks/SKILL.md)). Read the whole output: a check that printed
   an error above the last line has failed.
5. **Try it for real** when it touches the game, a model or a page: against the stack built from
   your branch, in a browser, or in the game with a test character. Say in the pull request what
   you saw, and what you could not try.
6. **Documents with the change**: the README's status table, the design document (a diagram for a
   new flow, and the answers to "what survives a restart"), `docs/stack.md`, an entry under
   "Unreleased" in `docs/history/CHANGELOG.md`, a new term in `apps/web/src/lib/words.ts`.
7. **What you learned, written down** (section 5).
8. **A release** is a pull request of its own, made by the agent without asking whenever `main`
   holds changes that passed the test stack: the version, the changelog heading, then the tag
   `v<version>`, and the deploy in the same pass. Pull requests are merged by the agent that made
   them; the owner files issues and is not asked to merge, release or deploy.
9. **Verified on a test stack, smoke-checked where it is deployed, then closed.** A change is
   seen working on a **test stack**: a second game and a second game master stack of their own,
   beside the deployed ones and never connected to them, running the version that will be
   deployed (before a release, the `sha-*` images CI publishes for `main`, or a branch's images
   built locally), reset to a clean state between test passes. The **deployed** server is then
   checked only by health, unchanged settings and **one smoke check that writes nothing into its
   game master's content** (the overview and one harmless read). The issue closes when both are
   true; the closing comment names both versions, says what was done and seen on the test stack
   and what the smoke check showed, and attaches the evidence. Tests are not enough by
   themselves. What could not be verified is said on the issue, and the issue stays open.
   **Use the cheapest proof that shows the change** (skill
   [`gm-in-game-test`](.agents/skills/gm-in-game-test/SKILL.md)): no game client at all when the
   server can show it; a client that only stands there when the server needs a character online
   or the player must SEE something; never a play-through.

### Rules that have cost us before

Each is one line here. Where a skill or a note has the detail, it is named.

- This repository is public. No address or name of a real server, no real player's character,
  no key, no private text of the owner's in a commit, a test, an issue or a picture.
- Never act on the owner's own character. Test with a test account and test characters, **on a
  test stack, never on the server people play on**: tests there filled its game master with test
  stories, lore, events, arcs and tells and got in the way of the people playing. On a deployed
  server nothing test-like is created; its test character is for the smoke check only. Where no
  test stack exists yet for an engine, say so on the issue and still write no test content into
  the deployed game master.
- Place test characters server-side; never steer them with keys or mouse. Use simple in-game
  commands, and stub or mock whatever is only a means to the check (admin commands, the console,
  server-side grants). Exercise the minimum of the game system the change hooks into; say in the
  evidence what was stubbed.
- Never ask a live agent to call a destructive tool to see it refuse. Test guards in code.
- The game is restarted only with nobody online (check first: it is cheap). A backup is not asked
  for, and a reset of the game's database or the game master's store is a step that needs no
  question, said in the issue's closing comment.
- **No backwards compatibility** (see "Where the product stands"). A change that makes stored rows
  or a setting invalid, or that loosens a limit by default (the developer mode's "nobody is asked"
  is one), says so at the top of its changelog entry in one line. The upgrade step is a reset of
  the store, or a migration that drops what no longer fits. No old configuration value is still
  read, no redirect is kept for an old link, no hidden row is kept for history's sake, unless the
  feature needs it.
- A tool's name says what it does and nothing about the kind of server: `status`, never a prefix
  for the driver or the era. One instance offers one driver's tools, and a host names them
  `<server name>__<tool>` by itself ([`gm-add-a-tool`](.agents/skills/gm-add-a-tool/SKILL.md)).
- A page says which feature it needs, and a feature is derived from the tools and parts an
  instance has, never from the driver's name ([`gm-web-page`](.agents/skills/gm-web-page/SKILL.md)).
- A tool names the character it acts on with `player`, `to` or `target`; a new tool is a change
  until `drivers/swg-source/changes.ts` lists it as a read; a tool that names game data is
  checked through `TOOL_NAMES`; a gift goes through `grant`; a support fix is a call of a
  ticket's approved plan and never a direct call; a tool is described for the agent that will
  read it ([`gm-add-a-tool`](.agents/skills/gm-add-a-tool/SKILL.md)).
- A store migration has a number that is taken in the issue, is never renumbered once merged,
  and is higher than the migration that creates the table it alters
  ([`gm-store`](.agents/skills/gm-store/SKILL.md)).
- A control of the web application that could open the server to whoever reaches the page (a key
  as good as a shell, a mode that acts with nobody asked, a prompt made live, a provider's key) asks
  for the password again in the service (`asked` in `packages/web/api.ts`, the rules in
  `packages/web/again.ts`), an open deployment refuses it with what to set instead, and one declared private
  (`SWG_MCP_WEB=private`, set only in the environment) takes it as JSON from its own page only (#386).
- Another web site can make the owner's browser POST to the web application. Every request that changes
  something is refused by the router before any route runs unless it is JSON from the page's own origin
  (`crossSite` in `packages/core/same-origin.ts`, the Studio service's `same_origin.py`), in every access state:
  only #386's eight were held before (#415). A new route needs nothing; a path that takes its own key on
  every request is added to `keyed` (the Studio service's `KEYED_PATHS`), and a test's POST sends
  `content-type: application/json`.
- The service cannot know who reaches its port: "declared private" is held only by `SWG_MCP_WEB_ALLOW`,
  judged by the router (`packages/core/reach.ts`, #419). A forwarded address is read only from the
  containers `SWG_MCP_WEB_PROXIES` names, and a request carrying one from any other peer is refused. A
  new way into the pages (a new upstream in `apps/web/Caddyfile`) asks `/api/reach` first. Docker shows
  the host and another container reaching a published port as the same gateway address: never trust it.
- The service's own work calls a guarded tool inside `asService`. A call with nobody known behind
  it stops at `needsApproval`: that is the safe default, and a test that calls a guarded function
  directly wraps it in `asPerson`.
- A rule of the service that starts a story makes its own checks. `story action=start` holds a start
  to who an arc is for, the budgets, the reward table and a protected character, and those checks do
  nothing inside `asService` (`holdToBudget` in `packages/core/gifts.ts`, `needsPerson` in
  `packages/core/approvals.ts`).
- A price is data with a date, and an unknown price is shown as unknown. Never write a price into
  `PRICES` (`apps/studio/src/studio/usage.py`) from memory
  ([`gm-studio`](.agents/skills/gm-studio/SKILL.md)).
- A native that sounds like the answer may be a stub: read its C++ before you trust it, and run
  it against a live game before you claim it
  ([note](docs/knowledge/natives-that-are-stubs.md)).
- An object placed or given from a template works as its template says: a terminal banks, sells or
  builds characters for anyone. Outside the developer's mode the service places only what its files
  say does nothing ([note](docs/knowledge/a-placed-object-works-as-its-template-says.md)).
- A coordinate a few metres off can be inside a wall, and the place check does not see every
  wall. Place things relative to something known to be good, and look
  ([note](docs/knowledge/a-valid-point-can-be-inside-a-wall.md)).
- A planet that has not started has no game server: no map to read, nothing to check or place
  ([note](docs/knowledge/planets-start-when-first-visited.md)).
- A game may run older bridge scripts than the service knows. Ask what the bridge is (`hello`)
  and refuse with both versions named; never find out by calling a verb and reading silence
  ([note](docs/knowledge/a-missing-verb-answers-nothing.md)).
- A quest's tasks cannot be hidden or skipped: what depends on a player's choice is a new quest,
  written when they have chosen ([note](docs/knowledge/a-quest-cannot-branch.md)).
- Anything new that acts on a planet asks `packages/core/zones.ts` whether its zone is up, and on
  one that is not it tries nothing, fails nothing, waits, and shows that it waits and why
  ([design](docs/design/game-master.md#zones-that-come-and-go)).
- A check that rebuilds what an agent sent refuses a field it does not know, with where it belongs;
  it never drops one. A story's level put one object too deep vanished, and its reward check with it
  (`PLAN_FIELDS` in `packages/core/plan.ts`). A lore entry's `data` holds its kind's fields and no other
  (`KIND_DATA_FIELDS` in `packages/core/kind-fields.ts`, #494): a new field of a kind is added there, or a save
  refuses it. A tool that saves something answers with what was saved, read back, so an agent reports the store
  and not its intention.
- A check that becomes stricter refuses at the save, in a sentence that names what to change. An
  entry the store holds that fails it is dropped by a migration or by a reset of the store, and no
  new code is written to keep reading it.
- A read an agent is told to make before it writes something dated covers the dates it writes for,
  not a fixed horizon from today, and the service checks the saved draft against the same rows: an
  author asked in December for May read 90 days and drafted over an arc armed in May (#318,
  `draftOverlaps` in `packages/core/roadmap.ts`).
- The game's tables have Windows line endings ([note](docs/knowledge/tables-have-crlf.md)).

## 5. When you learn something

Every change teaches something. Writing it down is a step of the change, in the same pull
request, and the pull request template asks where it went. The next agent starts with no memory
of your session: what is not in the repository is lost.

| What you learned | Where it goes |
|---|---|
| A fact about a game engine: what a native really does, a limit, an order, something seen in game | A file in [docs/knowledge/](docs/knowledge/README.md): the fact, how it was found (file and line, or what was seen), what it means for us. Add it to the index. A fact true of any server, not only with this product, also goes to [swg-agent-skills](https://github.com/magaoidh-swg/swg-agent-skills) by its own pull request, and the note here keeps what it means for us |
| A way of working: a command, a place a change must touch, a check that would have caught the mistake | The skill it belongs to in `.agents/skills/`. A new skill when none fits, with its pointer in `.claude/skills/` and its row in section 3 |
| A decision, or a rule a mistake taught | The section of this file it belongs to: a principle in section 2, one line under "Rules that have cost us before", a row of section 7 |
| A game system found or newly used | The table in section 7, and [docs/proposals/game-systems.md](docs/proposals/game-systems.md) |
| A question only the owner can answer | Section 8; removed when answered, with the answer written where it belongs |
| What a release changed, and what running it found | `docs/history/CHANGELOG.md` |

Rules for all of it:

- Write the fact, not the story of finding it. History is only in `docs/history/`.
- A claim you could not confirm in a file or in game is marked *unverified*.
- Correct what you find to be wrong, where it stands. A wrong note costs more than a missing one.
- When a mistake could have been caught by a test, write the test as well as the note.
- Nothing learned on a real server is written with its address, its name or a player's name.
- "Nothing new" is an allowed answer in the pull request, and it should be rare.

## 6. Done means

- The issue's "done when" is true, and you watched it be true on a test stack running that
  version, and the release is deployed with its smoke check passed, with the evidence attached
  to the issue (section 4, step 9). What could not be verified is said on the issue, and the
  issue stays open.
- The checks pass, in CI too.
- A person could use it without reading the code: the page explains itself, the tool's
  description is enough for an agent.
- The principle it touches in section 2 is stronger, or at least not weaker.
- The documents say what is true now, and what was learned is written down (section 5).

## 7. The game's systems, and what uses them

Before adding a feature, find the system the game already has (principle 4). The index is the
first table of [docs/proposals/game-systems.md](docs/proposals/game-systems.md#the-index-each-system-what-uses-it-what-does-not-yet):
each system of the game, what the product uses it for, and what it does not use yet. The rest of
that document says where each system is in the game's files, what it would need, the numbers the
game pays by level, and where the product built its own.

When you find and use a new system, add a row to the index and change the section that covers it,
in the same pull request. What a design must not assume about the game is
[section 9](docs/proposals/game-systems.md#9-what-a-design-must-not-assume) there, and the
findings with a file and line are in [docs/knowledge/](docs/knowledge/README.md).

## 8. Open questions for the owner

Keep this list short and current. Remove a question when it is answered, and write the answer
into the section it belongs to.

- Does a hosted model write whole playable stories on the live server? A local 14B model could not
  (issue #112). Claude Sonnet 5.5 at low effort, the recommended model for the Studio service's writing, wrote
  one from one description against the made-up game, saved on its first try
  (`docs/history/scenarios/2026-12-17-story-from-one-description.md`); none has been written on the
  live server or played in game yet.
- Should characters be named in the news, or described ("a smuggler")? Until this is answered they
  are named, and the News page has the switch.
- May a ticket be closed as fixed when the player was asked and never answered? Until this is
  answered, no: `fixed` needs the player's yes, for an agent and for a person alike, and a ticket
  with no answer is closed as `no_answer` with a summary that says what was done.
- May an agent's words reach every player unread? A headline an agent or a model writes waits for a person.
  The outcome it gives when it advances a phase does not: it is printed in that phase's headline.
