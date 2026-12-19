---
name: gm-checks
description: How to run every check of swg-gamemaster and read its output - vitest, the type check, the Studio's ruff, ty and pytest, the web build, the generated files, what CI runs - and how the made-up game in the tests works and is extended. Use before asking for a merge, when a check fails, and when a test needs the game to answer something new.
---

# The checks

Every check passes before you ask for a merge. Read the whole output: a check that printed an
error above its last line has failed.

## What to run

| Part | Where | Commands |
|---|---|---|
| Game master service | the repository root, Bun 1.4.5 | `bun install --frozen-lockfile`, `bun run typecheck`, `bun run test`, `bun run build` |
| Studio service | `apps/studio`, Python 3.15 with uv | `uv sync --locked`, `uv run ruff format --check src tests`, `uv run ruff check src tests`, `uv run ty check src tests`, `uv run pytest -q` |
| Web application | `apps/web`, Bun | `bun install --frozen-lockfile`, `bun run build` |

- **A PostgreSQL for the tests.** Set `TEST_DATABASE_URL` (for example
  `postgres://postgres:test@127.0.0.1:5432/gm`, a throwaway container of `postgres:17-alpine`).
  Without it the store's PostgreSQL tests are skipped and every Studio test of the API is skipped:
  a green run without it has not checked them.
- **A PostgreSQL test that times out at 5000 ms** on a busy machine is the machine, not the change:
  run that file alone before you look further. CI is the judge.
- **The full suite's truth is a Linux run** (`oven/bun:1.4.5`, a throwaway PostgreSQL, below), as
  CI runs it. Known Windows-only failures, also on `main`, are not regressions: three in
  `tests/bridge-release.test.ts` (git's tag signing, below), timeouts in `story.test.ts` and
  `resources.test.ts` under load (they pass alone), and "claims an identical grant atomically on
  SQLite". Name them in the pull request; any other failure is yours.
- **Bun is the package manager, the script runner and the runtime** (#444): the lockfile is
  `bun.lock`, the image runs `bun /app/<driver>-mcp.mjs`, and the tests run in Bun.
  - **`bun run test`, never `bun test`.** `bun test` is Bun's own runner and cannot run vitest's
    files; `bunfig.toml` makes it stop with a sentence. The script is `bun --bun vitest run`:
    without `--bun`, a machine that has Node runs vitest in Node (its `#!/usr/bin/env node`), and the
    image's runtime is then not what was tested. `process.versions.bun` in a test says which it is.
  - **One Bun version** in `Dockerfile`, the workflows' `bun-version` and the documents:
    `tests/bun-version.test.ts` fails when they differ. To move it, change all of them and run the
    whole suite in a container of the new `oven/bun:<version>-alpine`.
  - **Node is not checked any more.** The code uses only `node:` modules and the built file still
    starts on Node 22.13 or newer; to run the suite there, `node node_modules/vitest/vitest.mjs run`.
  - What differs in Bun and how it was found: [the note](../../../docs/knowledge/bun-as-the-runtime.md).
- **The Docker tests need a Unix socket**: run on Linux, macOS or WSL, not in a Windows shell.
  From Windows, a container of `oven/bun:1.4.5` (Debian; `-alpine` is the image's base, and there
  `apk add git` first) of your own works: copy the working tree in
  (`git ls-files -co --exclude-standard -z | tar --null -T - -cf - | docker exec -i <it> tar -xf - -C /src`,
  with `MSYS_NO_PATHCONV=1` in Git Bash), install `git` and `git init -q` there for
  `tests/skills.test.ts` and `tests/bridge-release.test.ts` (which commits: set `user.name` and
  `user.email`), `bun install --frozen-lockfile`,
  and keep its temporary files in memory: on the container's own disk every test that opens a
  SQLite file takes seconds and some sixty time out at 5000 ms; in memory the whole suite takes
  seconds. `TMPDIR=/dev/shm` works, but `/dev/shm` holds 64 MB and a run leaves about 25 MB there:
  empty it before each run, or start the container with `--tmpfs /tmp:size=1g` instead.
- **The Studio's tests with a database do not run on Windows**: with `TEST_DATABASE_URL` set, every one
  that opens the store ends in `PoolTimeout` after "Psycopg cannot use the 'ProactorEventLoop'", and a
  whole run waits half a minute for each. On Windows run ruff, ty and the tests that need no database
  (`uv run pytest -q` without the variable: the others are skipped), and the whole suite in a Linux
  container as below, or leave it to CI's `studio` job (seen 2026-12-18).
- **The Studio's checks without `uv` on the machine**: any Debian container with `curl`, uv from
  its own installer (`curl -LsSf https://astral.sh/uv/install.sh | sh`, then `~/.local/bin` on the
  PATH), on a copy of `apps/studio`: `uv sync --locked` fetches Python 3.15 itself (uv 0.14.0,
  2026-12-18). The image `ghcr.io/astral-sh/uv:bookworm` carries an older uv whose newest 3.15 is an
  alpha, and pytest fails to import on it (`NameError: name 'frozendict' is not defined`): not the
  change.
- **A plugins folder in an old clone** holds only build output git ignores (the OpenClaw plugins
  are gone). Nothing reads it; delete it. While it is there, a test that checks whether a path
  exists (`tests/skills.test.ts`, `tests/docs.test.ts`) passes here and fails in CI for a path
  that only that folder makes true: run those two in a fresh worktree too.
- **A git config that signs commits and tags** (a WSL clone or a Windows machine of a person who signs) makes
  `tests/bridge-release.test.ts` wait for ever at its `git tag`, not only its commit: run the tests
  with `GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=commit.gpgsign GIT_CONFIG_VALUE_0=false
  GIT_CONFIG_KEY_1=tag.gpgsign GIT_CONFIG_VALUE_1=false` in that command's environment only.
- One test file: `bun run test drivers/swg-source/roles.test.ts`. One test: add `-t "<name>"`.
- **Mermaid is not checked by any test.** Parse every block you add or change: load
  `mermaid.min.js` in a headless browser and call `mermaid.parse` on each block of the file. A `;`
  in a sequence diagram's message ends the statement, and a second `:` in a state diagram's
  transition label is an error; GitHub then shows the diagram as an error box. A flowchart node named `call` (or `click`, `style`, `end`) is a keyword and fails to parse: name it otherwise.
- **The game map is not checked by any test either.** After a change to `docs/game-map/model.c4` or
  `views.c4`: `npx -y likec4@latest validate docs/game-map`, and read its whole output. A description
  is one text in single quotes: an apostrophe inside it ends it, and every element after it is then
  unknown. Its README says how to add to the model without changing the views drawn before.

## Generated files

| File | Made from | Regenerate |
|---|---|---|
| `docs/tools/swg-source.md`, `docs/tools/core3.md` | The tools' descriptions and `tool-docs.ts` | `UPDATE_DOCS=1 bun run test drivers/swg-source/tool-docs.test.ts` (and `drivers/core3/…`) |
| `drivers/<driver>/guides.generated.ts` | `skills/<driver>/` and `prompts/<driver>.md` | `bun run gen` |
| `apps/web/src/lib/content-form.generated.ts` | `packages/core/content-form.ts` | `bun run gen` |
| The field tables of `docs/design/domain.md`, each between `<!-- fields:<name> -->` and `<!-- /fields:<name> -->` | `packages/core/content-form.ts` (`formDefinition`, `KIND_DATA_FIELDS`) and `PLAN_FIELDS` of `packages/core/plan.ts` | `bun run gen`. A new kind or a new part needs its two markers in the document first: the generator says which. A new field of `dataFields()` needs its kind in `KIND_DATA_FIELDS` |
| `packages/core/game-lists.generated.ts` | The game's experience types and animation moods, read from the public fork of its data at one commit | `bun scripts/game-lists.mjs <commit>` (it reads `raw.githubusercontent.com`); `tests/game-lists.test.ts` holds the file to the generator's output |

`tests/generated.test.ts` and the two `tool-docs.test.ts` fail when one is stale. Commit the
regenerated file.

## What the tests in `tests/` hold

| Test | Fails when |
|---|---|
| `tests/docs.test.ts` | A relative link in any `.md` or in `site/*.html` points at nothing; a page outside `docs/history/` tells the past; the README names a tool that does not exist |
| `tests/skills.test.ts` | A skill in `.agents/skills/` has no front matter, a name that is not its folder, or no pointer in `.claude/skills/`; a path in backticks in `AGENTS.md`, a skill or `docs/knowledge/` names a file that does not exist |
| `tests/generated.test.ts`, `tests/version.test.ts`, `tests/eras.test.ts` | The generated guides are stale; a driver's version is not the package's |
| `tests/wording.test.ts` | A tool's description, a guide, a Core3 setting or the NGE console's refusal names a plugin, an agent host, a gateway or the old repository (there is none since 0.41.0) |

## What CI runs

`.github/workflows/ci.yml`, on every pull request: job `check` (the shared SWG skills installed and checked
from `swg-agent-skills.lock.json` with Node 24, then Bun 1.4.5: typecheck, the tests in Bun with a
PostgreSQL, build, the image builds), job `studio` (the five commands above),
job `web` (the build). The PostgreSQL services and the base image of the build are pulled through
`mirror.gcr.io/…` (`library/postgres`, `oven/bun`), Google's mirror of Docker Hub: Docker Hub refuses pulls from the shared
runners at times (`429 Too Many Requests` in "Initialize containers"), and then every job fails
before a test runs. A job that failed so is not the change: look at its first step. On `main` and on a `v*` tag, job `image` publishes. `pages.yml` publishes
`site/` when it changes. **The scenarios are not in CI**: they run a real model
([docs/scenarios.md](../../../docs/scenarios.md)), with `bun run scenarios` or by hand with the
workflow `scenarios.yml`, which runs nothing without the secret `SCENARIOS_MODEL_API_KEY`. Their
judge and scenarios are tested without a model in `drivers/swg-source/scenarios/judge.test.ts`, which
CI runs.

## The made-up game

No test talks to a real game. A fake Docker engine (`packages/docker-engine/fake-docker.ts`)
answers the service's `docker exec` calls, and the test decides what the game says.

- `boot()` at the top of `drivers/swg-source/story.test.ts` is the fullest one. Its `onExec`
  reads the console line `game (any|<pid>) runScript gm.gm_bridge <method> <query>`, records the
  call in `calls`, and answers `OK <id> …` or appends a `result` event to the events file.
- What it holds: who is online (`online`), every character's level (`levels`, 34 unless said),
  every character's side (`world.sides`: "Rebel", "Imperial", "on leave", "neutral", or "" for a game that
  cannot say; unset, `situation` has no CHARACTER part and `inspect` says `faction=neutral`), where a character
  stands (`world.where`, tatooine unless said),
  the names its tables do not have (`UNKNOWN`), its quest items (`QUEST_ITEMS`), where nobody can
  stand (`BAD_PLACES`), how many quests a character has in its journal (`world.journal`, 0 unless said, as
  `chronicle action=status` answers `active=N of 4`), two planets that run (`game enumerate`, from `world.zones`: delete a zone to take it down, give
  it a new number to bring it back as another process), what bridge 1 keeps (the places on the map `world.map`, the
  login message `world.motd`, the datapad's waypoints `world.waypoints`), and switches a test can flip
  (`world.silent`, `world.tablesDown`, `world.manyQuests` for a quest id of its own each time, and `more.bridge0` for a
  game from before the bridge carried a version: it answers nothing to `hello` and the verbs after it).
- A window's answer is an event the test hands in: `server.gm.gameEvents([answerEvent(id, "yes")])`.
- **Two quests in one test need two quest ids** (`world.manyQuests = true`: 700, then 701): what a completed quest
  owes is kept by its id (`earned:<player>:chronicle:<id>:<n>`, #392), so a chain's next quest written with the same
  id 700 pays nothing, as no game ever reuses an object id. A test of a late or lost grant result uses
  `world.grantLost` and `world.release()` with a short `resultWaitMs`; edit `world.lostResults` before the release to
  hand in a result that is wrong (another character, no `ok`). A grant's `result` event carries `player` (the real
  bridge's `getPlayerName`): one without it is not counted for anybody (#392).
- **Two services on one store** are two `boot(file)` on the same file: `sharedStore` gives both the same `Store`
  object, so a test can wrap its methods (`store.atomically`, a slow `budgetGiftSum`, a `markPayoutPaid` that throws
  once) to put a failure or the other service's step between a check and its write. A race test must make the two
  steps overlap (each read waits for the other's): two services that take the same rows in the same order never
  meet in the middle, and the test passes without the fix. Check a regression test by undoing the fix and seeing it
  fail.
- **Its clock is one variable of the test file** (`tick` in `drivers/swg-source/story.test.ts`), shared by every
  test after it. A test of what happens later (an arc's schedule, an event's end, the same window a year on) reads
  where it stands (`const T0 = tick`), moves it, calls what the minute's tick calls (`gm.clock()`, `gm.syncHolidays()`,
  `gm.syncEvents()`), and puts it back in `finally`. Give such a test a store file of its own: the clock's end of
  events looks at every event in the store.
- **The fake engine runs in the test's runtime, and the two HTTP servers differ at an upgrade**: on
  Node the upgraded socket still carries the request's body, in Bun it carries only what comes after
  (an exec's stdin). `fake-docker.ts` takes the start call's body off only when it is there
  (`isStartBody`). A fake that reads a hijacked socket must not count bytes by `Content-Length`.
- **To extend it**: add the reply of your verb or action to `onExec`, next to the others, as
  the real game answers it ([the protocol](../../../docs/design/gm-bridge-protocol.md)). Keep
  every name made up. Then assert on `calls` (what was sent) and on the tool's text.
- **A made-up game's `hello` must carry every mark the service requires**: `helloTen` in
  `drivers/swg-source/hello.fixture.ts` (used by `gm.test.ts`, `scene.test.ts`,
  `resources.test.ts` and the scenarios' `scenarios/game.ts`) and the `hello` reply of `boot()`.
  A change to the required marks changes both. Why: a game whose `hello` lacks one gets every
  other call refused.
- **The runner of the turns** is played by the test: `inside()` in `drivers/swg-source/story.test.ts`
  ("the runner's turns") puts the tell intake, the turn desk, the agents, `/mcp` and `/runner` together
  over HTTP; the test writes inbox lines, claims a turn, calls tools with the turn's token through
  the MCP client as a model would, and reports the end. The Studio's own runner is tested with a
  scripted model (skill `gm-studio`).
- **A form tool of the Writer against it**: `page()` in the same file ("the Writer fills in an arc's form")
  puts the made-up game behind the web application's check and save routes as `main.ts` wires them, holds a
  form as the Server lore page does and runs a form tool as the page runs it (`calls(tool, args)`). The made-up game
  lists no creature for `catalog kind=creature`, though it refuses an unknown one with the names near it: a
  test that wants the Writer to look something up first uses `kind=place`.
- `drivers/swg-source/gm.test.ts` has a smaller `boot({ script })` for one verb's replies and
  events.
- `drivers/swg-source/tells.test.ts` has `game()`: the made-up chat server's inbox file (`tell`
  appends a line), who its admin table names, and the tells it was asked to send. It needs no fake
  Docker: the intake takes the container's `exec`, `inspect` and `sendTell` as functions.
- Replies taken from a live game are kept as fixtures, with nothing that names a server:
  `packages/core/placecheck.test.ts`.
- **The game's database is made up too.** A fake container named as `databaseContainer` answers
  the `sqlplus` exec; its `onExec` gets the script as `input`, so a test can assert on exactly
  what the database was sent. `packages/core/resources.fixture.ts` builds the answer of the
  resource report's queries from a made-up game, and `drivers/swg-source/resources.test.ts` boots
  the cluster and the database together. Never point a test at a real database.

## Rules for tests

- A guarded function called directly stops at `needsApproval`: wrap the call in `asPerson`
  (`packages/core/approvals.ts`). The service's own work runs inside `asService`.
- Test a guard in code. Never ask a live agent to call a destructive tool to see it refuse.
- A rule a page uses lives in a file without React (`apps/web/src/lib/*.ts`) and is tested from
  `packages/web/*.test.ts`.
- A playable story a test saves straight into the store (`store.saveContent`, past `checkContent`) needs every
  quest's `rewards`, even `[]`: without it `planRefs` throws, `entryPlanets` swallows that and reads no planets,
  and a check of where the story is played passes for the wrong reason (#497).
- A page is tried in a browser: skill `gm-web-page`.
- **SQLite's own busy wait blocks the thread** (`node:sqlite` is synchronous): with two connections to one file in
  one process, the waiting one holds up the step it waits for, and fails with "database is locked". The store waits
  for a busy file without blocking (`unbusy` in `packages/core/store.ts`); never set `pragma busy_timeout` (#392).
