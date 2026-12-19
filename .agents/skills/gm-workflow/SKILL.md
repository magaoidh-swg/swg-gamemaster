---
name: gm-workflow
description: How a change to swg-gamemaster goes from a GitHub issue to a merged, released, deployed and verified change - the issue, the branch, tests, checks, trying it for real, documents, the changelog's Unreleased heading, store migration numbers, what was learned, who releases, verifying on a test stack (the sha-* image before a release) and closing the issue only with that evidence plus the deployed server's smoke check. Use at the start of any task in this repository, before opening an issue or a pull request, and before closing an issue.
---

# From an issue to a verified change

Read [AGENTS.md](../../../AGENTS.md) first: sections 1 and 2 say what every change is held to.
This skill is section 4 as steps.

## Steps

1. **The issue.** Work comes from an issue in `magaoidh-swg/swg-gamemaster`. Read it and what it
   links to: `gh issue view <n> -R magaoidh-swg/swg-gamemaster`. It must say why, what, and "done
   when". If it does not, write that into it first. Always pass `-R`: `gh` can pick another
   repository.
2. **Look before you build.** Find the system the game already has
   ([AGENTS.md](../../../AGENTS.md) section 7, then
   [game-systems.md](../../../docs/proposals/game-systems.md)). Read
   [what we know about the engines](../../../docs/knowledge/README.md) for the area you touch.
3. **A worktree and a branch for the issue**, from `origin/main`
   (`git worktree add <folder> -b <branch> origin/main`), never in the main checkout. Why: other
   agents work in the same clone at the same time. One issue, one branch, one pull request.
4. **A store migration?** Say in the issue which number the change takes, before you write it
   (skill `gm-store`).
5. **Write the change with its tests.** Rules go in a file without React or I/O and get unit
   tests. The made-up game plays the game's part (skill `gm-checks`).
6. **Run every check and read the whole output** (skill `gm-checks`).
7. **Try it for real** when it touches the game, a model or a page: a browser against the
   service built from your branch (skill `gm-web-page`), or the game with a test character (skill
   `gm-in-game-test`). Write down what you saw and what you could not try.
8. **Documents with the change**, all in the same pull request:
   - `README.md`: the status table, when what works has changed.
   - `docs/design/game-master.md`: a diagram for a new flow, and the answers to "what survives a
     restart".
   - `docs/stack.md` for anything a person running it must know; `docs/mcp-server.md` for a
     setting.
   - `docs/history/CHANGELOG.md`: an entry under `## Unreleased` at the top. When the change makes
     stored rows or a setting invalid, or loosens a limit by default, say so in one line at the top
     of the entry and name the upgrade step: a reset of the store, or a migration that drops what no
     longer fits. The product has no backwards compatibility ([AGENTS.md](../../../AGENTS.md),
     "Where the product stands").
   - A new term a page uses: `apps/web/src/lib/words.ts`.
9. **Write down what you learned** ([AGENTS.md](../../../AGENTS.md), "When you learn
   something"): a fact about an engine in `docs/knowledge/`, a way of working in a skill here, a
   decision in the section it belongs to.
10. **The pull request.** `gh pr create -R magaoidh-swg/swg-gamemaster --base main`. The template
    asks for why, what, how, what was checked and what was learned. End with `Refs #<n>`, never
    `Closes #<n>`: GitHub would close the issue at the merge, before anyone saw the change
    deployed (step 13). Title: `feat: …`, `fix: …`, `docs: …` or `chore: …`, with the issue
    number.
    - A change the game or a page must show ends its pull request (and a builder's final report)
      with a short **dev checklist**: lettered checks, each with the call and the reply or sight
      it expects. Why: one test session per release runs every merged change's list in turn,
      instead of a client for each change.
11. **Wait for CI.** If `main` moved and there is a conflict, merge `origin/main` into the branch
    and resolve; do not rebase a branch someone is reviewing.
    Pull requests made side by side each add their entry at the top of `## Unreleased`, so each
    conflicts in `docs/history/CHANGELOG.md` once another merges: keep both entries. A pull request
    with a conflict runs **no CI** (`gh pr checks` says "no checks reported"): fetch, merge `origin/main`
    and push before waiting for it.
12. **Merge is a squash merge, and yours to make.** The owner does not merge and is not asked:
    merge your own pull request once CI is green and you tried the change (AGENTS.md section 6,
    item 5). A pull request left open waiting for a person is unfinished work. Only a conflict
    with a principle of AGENTS.md section 2 stops a merge; say so in the pull request.
    - **A builder that works for a lead hands its pull request back unmerged**; the lead merges.
      Why: the lead reviews and orders the merges of several builders.
    - **Never `gh pr merge --auto`.** `main` requires no checks, so it merges at once, before CI
      ran. Wait for `gh pr checks` to pass, then merge.
13. **Verify it on a test stack, smoke-check the deploy, then close the issue.** The issue stays
    open after the merge. The change is seen working on a **test stack** (a second game and game
    master stack beside the deployed ones, never connected to them) running the version that will
    be deployed: before a release the `sha-*` images of `main` (below), after it the release. The
    cheapest proof first (skill `gm-in-game-test`): server-side through this service's tools, the
    game's logs and database, the store and the web application; a game client only when the
    server needs a character online or a player must see it; never a play-through. Then the
    release is deployed and the **deployed** server checked by health (containers up, the game
    ready, migrations applied, the web application's version), unchanged settings, and **one
    smoke check that writes nothing into its content** (the overview and one harmless read). No
    test stories, lore, events, arcs, news, world changes, gifts or rehearsals on a deployed
    server. Post one closing comment:
    - **Verified on:** the test stack's versions (game image, `sha-*` or `v<version>`), and
      **Deployed:** the version the deployed server runs, the date, and what the smoke check showed.
    - **What was done** and **what was seen**, and **what was stubbed** (placed, granted or forced
      server-side only as a means to the check).
    - **Pictures or log lines**, attached to the issue: screenshots of the page or the game, the
      few log lines that prove it. The repository is public: no real player's name, no account,
      no address or host name (crop the browser's address bar), no key; crop or blur, and look at
      every picture again after.
    - **Not verified:** what could not be checked, and why. If anything is listed here, the issue
      stays open and the comment says what is missing.

## Releases

- A feature pull request does not change the version. Its changelog entry sits under
  `## Unreleased`.
- A release is a pull request of its own, `chore: release <version>`:
  `bun scripts/bump-version.mjs <version>` sets the version in every file that carries it
  (`tests/version.test.ts` checks the drivers), and the `## Unreleased` heading becomes
  `## Server <version>` with a new empty `## Unreleased` above it.
- **Before the release pull request, run the scenarios** ([docs/scenarios.md](../../../docs/scenarios.md)):
  `bun run build`, then `bun run scenarios -- --label "release <version>"` with the answer job's
  model from `STUDIO_MODEL_*` (the key read at run time, never into a file), or the workflow
  **scenarios** on GitHub. It spends money: about three cents for the turns with Claude Haiku 5.5 at
  low effort (2026-12-17), plus the Writer's story on the story job's model ($0.10 with Claude Sonnet 5.5 at low effort, 2026-12-17), so about twelve cents in all; `--story` adds the opt-in story (about six to eleven cents); `bun run scenarios -- --list` says what the last kept run cost. Commit
  the report as `docs/history/scenarios/v<version>.md` and `.json` in the release pull request, with
  its row in `docs/history/README.md` (`tests/docs.test.ts` asks for it), and list in the pull request every failed scenario and every one under **Broke**. A failure is a finding:
  run it once more, then file it as an issue and fix it before the release; it is never a reason to
  loosen a scenario.
  - **Most turns `undelivered`?** The scenarios' made-up game (`drivers/swg-source/scenarios/game.ts`)
    must answer `hello` as the bridge the service requires (`helloTen` of
    `drivers/swg-source/hello.fixture.ts`). Why: otherwise the service refuses every bridge call
    and the turns fail for a reason that is not the model (0.59.0, #597).
- After that merge, the tag `v<version>` publishes the three images (`.github/workflows/ci.yml`,
  job `image`). The tag is annotated, on the merge commit, with the message `Server <version>`
  (`git tag -a v<version> -m "Server <version>" origin/main`): this repository refuses a tag without a message.
- **A release is made by the agent, without asking,** whenever `main` holds merged changes
  that passed the test stack, and **every release is deployed** in the same pass. The owner
  files issues; agents take each one from the issue to deployed, verified and closed, and ask
  nothing on the way. What that leaves out is the care, not the work: only the game master's own
  services recreated; the game restarted only when the release needs it and nobody is online; the
  deployed server given health checks and one smoke check and nothing else. A backup is not asked
  for, and a reset of the store or of the game's database is allowed, said in the closing comment.
- **An unreleased image on a test stack, before any deploy.** CI publishes
  `ghcr.io/magaoidh-swg/swg-gamemaster{,-web,-studio}:sha-<12>` (and `:edge`) for every push to
  `main` whose `check`, `studio` and `web` jobs pass: a pull request gets none, and a red `main`
  gets none (fix `main` first). On the test stack: set its game master version to `sha-<12>` of the commit, pull the
  three images, recreate the three services (not the game, not the store), check that the web
  application and the overview show that version and that `hello` answers for the test game, run
  the issue's check. A branch that is not merged: build the three images locally from the
  repository (`docker build <repo>#<branch>`, `#<branch>:apps/studio`, `#<branch>:apps/web`),
  never pushed, and delete them after. The store migrates forward only: going back to the release
  means resetting the test stack's store to its clean state. Only a migration that is meant to keep
  rows is tried on rows: make them on the release first (start the test stack on the release, do the
  thing the migration keeps), then move the pin. A change that drops what no longer fits, or needs
  a reset, is seen on a clean store.
- **Release order:** verified on the test stack on `sha-*` (or a branch's images), the release,
  the test stack moved to the release and the issue's check passed once more, then the deploy
  with health and one smoke check.
- After the images are published and deployed, each issue the release carries is closed by
  step 13, or left open with what is missing.
  - Before the deploy, prepare each issue's closing material: a status for every "Done when"
    point (shown, test-defined, or the one check missing and its kind) and a draft comment with
    placeholders for the deployed versions. Why: closing after the deploy is then one pass.

## Rules that are easy to break

- The repository is public: no address or name of a real server, no real player's character, no
  key, in a commit, a test, an issue, a pull request or a picture.
- History is kept only in `docs/history/`. Every other document says what is true now;
  `tests/docs.test.ts` fails on phrases that tell how the repository got here.
- When a change conflicts with a principle of AGENTS.md section 2, stop and say so in the pull
  request. Do not work around it.

## Done means

[AGENTS.md](../../../AGENTS.md) section 6.
