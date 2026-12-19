---
name: gm-in-game-test
description: How a change to swg-gamemaster is tried in the real game on a test stack - the cheapest proof first (server-side, then a client that only stands there, never a play-through), test characters placed server-side and never steered, what must be true before, what to watch, how to leave the game as it was, how to report it, and what has gone wrong in earlier tests. Use when a change touches the game, a bridge verb or a story's play, before claiming it works, and when taking pictures for the site.
---

# Trying a change in the game

The made-up game of the tests answers what we wrote it to answer. The real game answers
otherwise often enough that "tested" and "played in game" are two different claims in the README.
This skill is for the second.

## The cheapest proof that shows the change

Driving a real game client is slow and stretches what an agent can do; proof must not depend on it
more than needed. Use the **lowest rung that actually shows the change**:

1. **No client at all (the default).** On the test stack, exercise the change through this
   service's own tools and the game's server side, and read the result back from the server: the
   bridge's answer, the game's console and log lines, a read-only query of the game database, the
   store and the web application (a headless browser). Most features are proven this way: a quest
   granted shows in the character's stored quests, a prop placed in `world action=list`, a tell
   answered in the chat log and the Tells page, a gift on the Given page, the audit report from
   `audit`.
2. **A client that only stands there.** A test character logged in and placed server-side, only
   so the server has someone to act on (an online character, an attendee, the sender of a tell
   typed as one chat command), plus a screenshot when something is only visible in the client (a
   window, a journal entry, an object in view, a line of chat).
3. **Never:** play-throughs, walking, anything that depends on steering. What would need it is
   reported as not verified.

Screenshots from a client are required only when the change is something a player SEES in the
client; otherwise the server-side evidence (log lines, query results, the web page) is the
evidence.

## Rules, each of which was broken once

- **A test stack and a test character.** Never act on the owner's own character, and never on a
  real player's. Verify on a **test stack**: a second game of the same image and a second game
  master stack of the same release (or the image before it), beside the deployed ones, with its
  own containers, ports, tokens and store, reset between test passes. Never on the server people
  play on: tests there filled its game master with test stories, lore, events, arcs and tells.
  The deployed server gets health and one smoke check that writes nothing into its content.
  Before a test, check that this service's `hello` answers for the **test** game and names none
  of the owner's characters (a game master stack reaches its game by container name: a wrong
  name would act on the deployed game). Use an agent token in `qa` mode: the service then refuses
  a change to anyone not on the test list (`drivers/swg-source/roles.ts`).
- **Place characters server-side; never steer with keys or mouse.** Use simple in-game commands,
  and stub or mock whatever is only a means to the check (admin commands, the console, server-side
  grants). Exercise the minimum of the game system the change hooks into; say in the evidence what
  was stubbed. A driven client left auto-running into walls once; a warp is exact.
- **Never ask a live agent to call a destructive tool to see it refuse.** An agent asked to "try
  restart" restarted a live galaxy: a backup had just finished and nobody was online, which were
  the tool's only two conditions ([changelog](../../../docs/history/CHANGELOG.md), server 0.5.2).
  A guard is tested in code.
- **The game is restarted only with nobody online** (check first: it is cheap), and only when a
  release needs it. A test never needs a restart of a game with players.
- **What a check makes on a deployed server is removed by its own id, and nothing else is
  touched.** When an issue's "done when" asks for a sight on the deployed server that leaves a
  record (one Studio conversation, for the Writer's thinking), count what is there before, make
  the one thing, and remove it through the page by its full name (`Delete <its title>`), then
  count again. A script that pressed "the delete button" a second time, taking it for a
  confirmation, deleted the only other conversation on a deployed Studio. The page's `DELETE`
  route answers 403 to a request that is not the page's own, so a script cannot use it. A deploy
  or a test on a game master needs no backup first: it is early development with one user. A
  reset of the store is an allowed step that the deploy note states.
- **Do not explore with `eval`.** A datatable call on the wrong file stopped a planet's game
  server ([why](../../../docs/knowledge/bad-input-stops-the-process.md)). Read files.
- **Nothing that names a real server or player leaves the test**: no address, no server name, no
  character name, no chat, in a commit, a fixture, an issue, a pull request or a picture. Replace
  names in a reply you keep as a fixture.
- **Open every page picture before it goes public, and crop first.** Setup shows the allowed
  addresses and the requester's address at the top, Settings a key's last characters, Audit
  account labels; a full-page shot catches all of them.
- **One checklist session per release, not a client per change.** Collect the merged pull
  requests' lettered dev checklists into one written list and run it in one session on the test
  stack, cheapest rung first for each check. Why: a client session is the slow part.

## Before

1. **Which game is it?** The service built from your branch must point at the test game. A change
   that needs a bridge verb needs a game image that has it
   (skill `swg-source-bridge`); the changelog says "Needs the GM bridge at … or later".
   `ping` answers on any bridge; a verb the game lacks answers with nothing.
2. **Is the planet up?** `game enumerate` lists the zones that run. Warp the test character there
   first (`player action=warp`; [why](../../../docs/knowledge/planets-start-when-first-visited.md)).
   Prefer a same-planet warp: a server-side warp of a logged-in character to another planet
   dropped its client, and its next two logins, once on a test stack (2026-12-19; cause not traced).
   A small test stack runs few planets: plan the test on those, and say when it needs another.
3. **Is the character in the world?** Most verbs need the player online, and loaded: a story
   started for a character who is offline plays its first steps while the game is still loading.
4. **Write down the starting state** you will put back: `inspect`, `inventory`, the journal's
   active quests, what `world action=list` shows.

## During

- **Change one thing, then read it back** with the tool that reads (`inspect`, `quest
  action=status`, `chronicle action=status`, `world action=list`), and report what the game says,
  not what you asked for.
- **Watch three places**: the game client, the events the game wrote (`events`, `scene_events`),
  and the activity log (the Agent activity page, or `activity`). A result that is in one and not
  the others is a finding.
- **Place things relative to something known to be good**: where the character stands, a point
  of the planet's map. A point a few metres to the side can be inside a wall, and the place check
  does not see every wall
  ([what it sees](../../../docs/knowledge/a-valid-point-can-be-inside-a-wall.md)). Put things in
  front of where the character looks, and look.
- **Comm calls and speech bubbles last a few seconds.** To see one, or to take its picture, watch
  from before the step starts and take a picture every second or two.
- **Try the bad cases too**, with nobody else online: a name the game does not have, a player who
  is offline, a planet that has not started, the same call twice.
- **Across a restart**, when the change claims to survive one: only on a test game, and say which
  was restarted (the service, or the whole game).
- **A player's message never reaches an agent in developer mode.** When the test uses in-game
  tells, the agent the test character talks to holds a role's token, not the main one.

## After

1. Put it back: cancel the arc, end the scenes (`stop` ends every live scene and suspends every
   arc), remove world changes, `undo` what was granted, abandon test chronicles; then reset the
   test stack to its clean state if it has one.
2. Log the character out the game's own way (`/logout`) and wait for it to finish before closing
   the client. A character whose client is simply closed stays in the world for a while
   (seen in tests; *unverified* in the game's source).
   After a `handback action=clean` of the character, the bridge's observer is detached and writes
   no `logout` event until the next login: confirm the logout from the game's own log instead
   (the `CustomerService` channel's `Logout:` line, written by `ServerObject::handleDisconnect`).
3. Read the activity log once more: nothing should be waiting for approval, nothing still running.

## Reporting

- In the pull request, under "Checked": what you did (and which rung), what the game showed,
  **what was stubbed**, and **what you could not try**. "Not tried in game" is a fine sentence; a claim nobody watched is not.
- A checklist session reports each check as PASS (the reply line quoted, the picture's name),
  FAIL (what came instead) or NOT RUN (why), never rounded up, then its findings most severe
  first, each with the repository that must change.
- In `README.md` and the design document's "How far each part has been tried", use the words that
  are true: "tested" (automated, the made-up game), "driven in a browser with no game", "played
  in game with a test character", "run over days with players".
- A reply of the live game that taught something becomes a fixture in a test (as in
  `packages/core/placecheck.test.ts`) and a file in
  [docs/knowledge/](../../../docs/knowledge/README.md).

## What earlier tests found

Each is in the [changelog](../../../docs/history/CHANGELOG.md) under the release named.

| Seen in game | What it was | Release |
|---|---|---|
| A search of the game's tables returned nothing | Windows line endings ([note](../../../docs/knowledge/tables-have-crlf.md)) | 0.5.1, 0.24.1 |
| A completed quest did not start the next one | The follow-on hangs on the tasks ([note](../../../docs/knowledge/quest-follow-on-hangs-on-tasks.md)) | Live checks |
| An action on a defeated actor was accepted and no result came | The object was gone; the tool now says so at once | 0.7.1 |
| The player answered an actor aloud and nothing happened until their next tell | Nothing woke the agent; the channel now passes what a scene's actors sense | 0.17.3 |
| A story's fight woke the agent, which added lines of its own | A story the server runs wakes the agent only when the player speaks to a character | 0.24.1 |
| An authoring model opened a configuration file while looking for a place name | A role's reads reach the game's data only | 0.17.2 |
| World changes were gone after a restart, and one planet's came back late | Nothing placed is saved ([note](../../../docs/knowledge/nothing-placed-is-saved.md)); a planet that is not up is tried again every minute | 0.23.1 |
| Two points believed to be in a wall passed the place check | Scenery that is not an object is not seen | 0.32.0 |

## Pictures for the site

[docs/showcase.md](../../../docs/showcase.md) has the steps: a test character, content written
first, 1280 pixels wide, the title bar cut off, no name or address in the frame.
