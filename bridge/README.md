# The GM bridge: a release of the game's side

swg-gamemaster talks to a SWG Source (NGE) server through the **GM bridge**: Java scripts in the
game's own script folder, a few edits to the game's files, and (for players' `/tell`s to an agent)
a small change to the C++ chat server. None of it is in upstream SWG Source. It lives in two forks:
[magaoidh-swg/swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc) and
[magaoidh-swg/swgsource-src](https://github.com/magaoidh-swg/swgsource-src), branch `magaoidh`.

A **release** carries exactly that, cut from given commits of the forks, so another server can
install it without reading either fork. It is named after the bridge's version, which the game
reports itself (`hello`): **`gm-bridge-<version>`**.

## What a release holds

| In the release | What it is |
|---|---|
| `files/dsrc/…/script/gm/gm_bridge.java`, `gm_bridge_player.java`, `gm_actor.java`, `gm_chronicle.java`, `gm_prop.java`, `gm_world.java`, `gm_news.java`, `gm_lease.java`, `gm_lair.java`, `…/script/library/gm_bridge_lib.java` | The bridge's own scripts, whole. New files in the game |
| `files/dsrc/GM-BRIDGE.md` | The fork's own record of the bridge: what each file does and what outlives it. Copied to the top of `dsrc`; the game does not read it |
| `patches/dsrc.patch` | The edits to five of the game's files: `base_player.java` (attaches the player script at login), `base_class.java` (a tell from any chat name), `survey_tool_script.java` (the survey event), `terminal_newsnet.tpf` (the news on NewsNet terminals), `datatables/name/reserved.tab` (the names `gm` and `support` reserved) |
| `patches/src.patch` | The chat server's change (`ChatServer.cpp`, `ConfigChatServer.*`: tells to the names in `[ChatServer] agentChatName` go to `logs/agent-inbox.jsonl`). C++: only for tells, and it needs a build of the server |
| `install.sh` | The install step below |
| `release.json` | The bridge version and protocol, the commits it was cut from, the upstream bases, every file with its SHA-256 |
| `SHA256SUMS` | The same checksums, for `sha256sum -c` |

Beside the archive: `gm-bridge-<version>.tar.gz.sha256`, the archive's own checksum.

Which files make the bridge is [manifest.json](manifest.json). The patches are against the upstream
commits it names (`base`): SWG Source `dsrc` at `cb2ef6066` and `src` at `6d5b37d5`. They apply to
a stock checkout at or near those commits.

## What the bridge needs from the game

Each file, the game's own entry point it hangs on, and what is lost without it (issue #538). The
bridge's version is in `gm_bridge.java`; `hello` reports it, the lease, and whether the two names
are reserved ([the protocol](../docs/design/gm-bridge-protocol.md#hello-what-this-bridge-is)).

| File | The game's entry point | Without it |
|---|---|---|
| `gm_bridge.java` | The console's `runScript` (`game any` or `game <pid>`): every verb comes in here | No verb at all |
| `gm_bridge_player.java` | Attached to each player at login (`base_player.java`); the player's triggers `OnLogin`, `OnLogout`, `OnSurveyDataReceived`, `OnPlayerReportedChat`, `OnSomeTaskCompleted`, `OnAddedToGroup`, `OnGroupFormed`, `OnGroupMembersChanged`, `OnCollectionSlotModified`, and the windows' callbacks | No player verb, no `login`, `logout`, `survey`, `report` or `interest` event, no answer to `ask` |
| `gm_actor.java` | Attached to each actor of `scene` (and a listening `world` character); its triggers: speech heard, emotes seen, a trigger volume, damage, incapacitation, death, a gift | Actors that neither report nor react |
| `gm_chronicle.java` | Attached to a Chronicle holocron the bridge starts; the quest object's messages (its `startPerform` and `CheckPerformanceComplete` in place of the game's own), `OnTransferred`, `OnDestroy` | No `chronicle` event; tasks opened together not marked in the journal; a perform task never completes |
| `gm_prop.java` | Attached to a `prop`; its menu and the opening of a container | A prop that does nothing when used |
| `gm_world.java` | Attached to the keeper of a `world` npc change | No character kept or put back |
| `gm_news.java` | Attached to NewsNet terminals by `terminal_newsnet.tpf`; their menu, `OnInitialize`, a trigger volume | The game's own headline only, and no call-out |
| `gm_lease.java` | Attached to everything the bridge places | Placed things stay after the service has gone |
| `gm_lair.java` | The lair script of a lair the bridge places: the stock `npc_lair` script, attached by the game's own launcher because the bridge names it in the lair's `poi.script`; it marks each creature as it is made | A placed lair spawns nothing (its script is missing) |
| `gm_bridge_lib.java` | Shared by the scripts above | Nothing compiles |
| `base_player.java` (edit) | The game's login handler | The player script is never attached |
| `base_class.java` (edit) | A tell sent with a sender of the caller's choosing | `tell` cannot answer as the agent's name |
| `survey_tool_script.java` (edit) | The survey tool's request | The `survey` event carries no resource name |
| `terminal_newsnet.tpf` (edit) | The terminal's template | No edition and no call-out on NewsNet terminals |
| `reserved.tab` (edit) | The game's name check at character creation | A player can take the name `gm` or `support` |
| `ChatServer.cpp`, `ConfigChatServer.*` (src) | The chat server's player tell | Tells to the agents' names are lost as tells to nobody |

The bridge observes players and keeps what it placed only while the service holds its **lease** on
each game server, renewed every few minutes. Without it nothing is observed, nothing is placed, and
what was placed removes itself within 30 seconds of the lease's end
([the lease](../docs/design/gm-bridge-protocol.md#lease-the-services-lease-on-a-game-server-bridge-10),
with the few exceptions it states).

**Deploy the service and the game image together, in one pass, with nobody online.** Since
service 0.59.0 the service refuses most bridge calls when the game's `hello` lacks a mark it
requires (`askEnds`, `gcwPending`, `leaseOpens`). An older service does not know a newer bridge.
A bridge 10 game beside a service that does not hold the lease writes no events and refuses every
placement. When the bridge changed, neither side goes out alone
([the protocol's versions](../docs/design/gm-bridge-protocol.md#6-versions)).

Services 0.59.0 and 0.60.0 speak GM bridge 10 in its final form only (`hello` answers `askEnds=1 gcwPending=1
leaseOpens=1`) and refuses a game on an older bridge: it wants the published
[GM bridge 10](https://github.com/magaoidh-swg/swgsource-dsrc/releases/tag/gm-bridge-10). A service
before 0.59.0 speaks the published
[GM bridge 9](https://github.com/magaoidh-swg/swgsource-dsrc/releases/tag/gm-bridge-9).

## Install it on a stock SWG Source server

On the machine (or in the container) that holds your server's `swg-main` checkout, with `git`. Run the installer with `sh` so archives made on Windows work after unpacking on Linux:

```bash
sha256sum -c gm-bridge-10.tar.gz.sha256
tar -xzf gm-bridge-10.tar.gz
cd gm-bridge-10 && sha256sum -c SHA256SUMS
sh ./install.sh --check /swg-main      # what is there and what is not; changes nothing
sh ./install.sh /swg-main              # add the scripts, apply the edits
```

`install.sh` checks every part first and changes nothing when one would not apply cleanly: a
script that is already there in another version, or an edit that conflicts. Run again, it leaves
what is installed as it is. It changes files under `/swg-main/dsrc` only (and `/swg-main/src` with
`--with-src`). Then, in this order:

1. **Compile** what changed, from `/swg-main`: `ant compile_java compile_tab compile_tpf` (the
   scripts, the reserved names, the NewsNet terminal's template).
2. **Configure.** Leave `[GameServer] gmBridgeEval` unset: it lets an agent run code inside the
   game, and nothing needs it. For tells only: `[ChatServer] agentChatName=GM,Support` (the names
   players `/tell`, the two the game reserves; comma-separated, no spaces) in
   `exe/linux/localOptions.cfg`, after `sh ./install.sh --with-src /swg-main` and `ant compile_src compile_chat`
   (the C++ server: a long build).
3. **Restart the game, with nobody online.** A backup is not asked for. A reset of the store or
   of the game's database is an allowed step, said in the deploy note.
4. **Check it** (below).

## Take it out

The game keeps some of what the bridge did, so take it out in two steps.

1. **Hand back** ([the off contract](../docs/design/gm-bridge-protocol.md#the-off-contract-bridge-10)).
   Switch the game master off in the game on its **Setup page** (the game step, "The bridge in the
   game": switch off, with a reason), or with the `stop` tool: the service sends `lease action=off`
   to every game server process and holds no lease after. At once nothing is observed, and within
   30 seconds nothing the bridge placed stands. Without the service, send `lease action=off` to
   every game server yourself (each pid of `game enumerate`), or stop the service and wait out the
   lease it last renewed: nothing changes until that `ttl` runs out (up to 15 minutes with the
   service's rhythm), and 30 seconds later nothing it placed stands. The Setup page shows the lease
   of each process; `lease action=get` on each game server says the same: `lease=0` everywhere means
   the lease is gone. The news edition ends at its `ttl`.

   Then read what the game still keeps: the `handback` tool, or "What the bridge left" on the Setup
   page. With no player it says whether the login message is set (clear it with `news
   action=login_clear`, or `motd action=clear`); with a player, a page of that character's
   inventory and datapad at a time (`from=` names the next page), it lists the bridge's scripts and
   objvars on the character (the objvar `invulnerable`) and the objects that carry them (a
   Chronicle holocron with its watcher). Before the clean, for each character the service touched:
   `act action=vulnerable` (the clean keeps `invulnerable`, which the game's GM command also sets),
   `chronicle action=abandon` for an open chronicle, and `waypoint action=remove` for the waypoints
   the service's journal says it made (a waypoint carries no mark of the bridge's); and set the
   weather back.

   Then **clean**: on the Setup page, "Handback mode on, clean everyone". The service switches the
   game master off in the game first (as above), then sends `handback action=clean` to every game
   server, each pid of `game enumerate` (`game <pid> runScript gm.gm_bridge handback
   id=<id>&action=clean`, answered `mode=1 lease=0 queued=<n> scene=<planet>`). Handback mode
   **ends the lease** on that game server, as `lease action=off` does, and refuses a renewal while it
   lasts. It reaches only that game server: each character it is authoritative for gets a clean job,
   ten characters a second. A job removes the bridge's scripts and objvars from the objects of the
   character's inventory and datapad (holocrons active, completed or returned) and then from the
   character, with its script variables of the bridge; reads everything again; and only when that
   read finds nothing detaches the player script `gm.gm_bridge_player`. A job works a little at a
   time: one game server spends at most 400 objects or containers a second on all its jobs together.
   **Each job ends in exactly one `handback` event**: `cleaned` (`ok` true when the character came out
   clean, `left=none observer=detached`), `stopped: <why>` (moved to another game server, logged
   out, handback mode resumed, a newer clean), or `failed: <why>` (an error, caught: the observer
   stays). The Setup page counts the events against each game server's `queued` and names what has
   not ended after the wait. The game server stays in **handback mode** (in memory, until `handback
   action=resume` or its restart): every character who logs in or arrives there is cleaned the same
   way, just after its login. One character at a time: `handback action=clean&player=<name>`, one
   call (it takes no `from`); its single result comes when the clean ends, `left=none
   observer=detached` meaning nothing is left. Grants, quests and war score are the game's own and
   stay, as any player's would.

   **End handback mode** (`handback action=resume`) only ends the mode: it leases nothing and
   attaches nothing again. The observer comes back at each character's next login, and the lease
   when a person switches the game master on (the Setup page).

   `handback` answers only the game's console: whoever can run `ServerConsole` against
   CentralServer's console port, with or without a lease (in the game master's stacks, whoever can
   run a command in the game's container). No player, no in-game command, no eval and no other
   script reaches it. An eval is no isolation boundary, though: whoever may run one is trusted like
   an operator.
2. **Remove the files.** Use the unpacked release that was installed. From its directory,
   set the absolute checkout and release paths:

   ```sh
   main=/swg-main
   bundle=$(pwd -P)
   sh ./install.sh --check --with-src "$main"
   git -C "$main/dsrc" apply --reverse --check "$bundle/patches/dsrc.patch"
   git -C "$main/src" apply --reverse --check "$bundle/patches/src.patch"
   ```

   Omit `--with-src` and the `src` commands if you installed only the Java side. If a check
   fails, resolve the difference before removing files. After the checks pass:

   ```sh
   git -C "$main/dsrc" apply --reverse --whitespace=nowarn "$bundle/patches/dsrc.patch"
   git -C "$main/src" apply --reverse --whitespace=nowarn "$bundle/patches/src.patch"
   (cd "$bundle/files/dsrc" && find . -type f -print) |
     while IFS= read -r file; do rm -- "$main/dsrc/$file"; done
   ```

   Remove the `agentChatName` setting if you added it, then compile and restart.
   A character that did not log in while handback mode was on keeps `gm.gm_bridge_player` in its
   saved list of scripts, which the game can then no longer load (*unverified* in a running game:
   a line in the game's log is expected), and the objects of its inventory keep what the bridge put
   on them. Keep the mode on and the files in until those characters have logged in once, or reset
   the game's database.

## Check it

With the swg-gamemaster stack beside the game:

```bash
docker compose exec core bun /app/swg-source-mcp.mjs --bridge-check
```

It asks the running game `hello` and prints the bridge version, its protocol, every verb it
answers, whether eval is on, and what this service uses that the game lacks. Its exit code is 0 when
the game has everything the service uses, 1 when it does not (the lines say what to install), and 2
when the game cannot be asked (not running, or the wrong container). It changes nothing.

By hand, inside the game's cluster container:

```bash
cd /swg-main/exe/linux && printf '%s\n' 'game any runScript gm.gm_bridge hello id=h1' \
  | timeout 20 ./bin/ServerConsole -- -s ServerConsole serverAddress=127.0.0.1 serverPort=61000
```

The answer holds `OK h1 protocol=2 bridge=10 verbs=…`, then `reserved=gm:1,support:1` when the
reserved names are in the running game, and at its end `chroniclePerform=1 lootGrant=1 payout=loot:none,xp:stock handbackClean=1 handbackMode=0`. No `OK` line at all, after the game has started,
means the scripts are not in the running game (or are older than bridge 1).

The chat server's change is seen by a tell: `/tell GM hello` from a test character, then
`logs/agent-inbox.jsonl` in `/swg-main/exe/linux` has a line `{"type":"tell","to":"GM",…}`.

## Cut a release (for the forks' maintainer)

From a clone of this repository, with read-only clones of the two forks:

```bash
bun scripts/bridge-release.mjs \
  --dsrc ../swgsource-dsrc --ref gm-bridge-10 \
  --src ../swgsource-src --src-ref gm-bridge-10 \
  --out release
```

`--ref` and `--src-ref` take a tag or a commit. The script reads with `git show` and `git diff`
only, takes the version and protocol from `gm_bridge.java` at that commit, and **refuses a commit
that changed any file of the game the manifest does not name** (or does not change one it names),
so the manifest cannot fall behind the fork. It writes `release/gm-bridge-<version>/`, the archive
and its checksum. Leave out `--src` for a release without the chat server's patch.

**The src tag.** The src fork's `magaoidh` also carries a fix of its own that is not the bridge's:
a guard in `engine/server/library/serverGame/src/shared/object/CreatureObject.cpp`, so that an
unknown expertise name sent by a client does not stop the game server. The manifest does not name
it, so the script refuses `magaoidh` itself as `--src-ref`. Tag a commit that changes only the
three chat server files since the base instead:

```bash
git -C ../swgsource-src switch -c bridge-src 6d5b37d58d74ae9cf850e840e384bbc031b9bcbb
git -C ../swgsource-src checkout origin/magaoidh -- \
  engine/server/application/ChatServer/src/shared/ChatServer.cpp \
  engine/server/application/ChatServer/src/shared/ConfigChatServer.cpp \
  engine/server/application/ChatServer/src/shared/ConfigChatServer.h
git -C ../swgsource-src commit -m "GM bridge: the chat server's tells, alone"
git -C ../swgsource-src tag -a gm-bridge-10 -m gm-bridge-10
```

Push that branch and the tag. The expertise guard stays on `magaoidh` as the fork's own fix, and
the game the forks build keeps it.

**The service and the game image go out together.** A bridge version that changes what the
service must send, or a mark the service requires in `hello`, is deployed with the matching
service release in one pass, with nobody online. An older service does not know a newer bridge,
and a newer service refuses most calls when `hello` lacks a mark it requires.

**The steps around it, in the forks:**

1. Raise `VERSION` in `gm_bridge.java` with every change of the bridge (the forks' rule, and
   [the protocol's section 6](../docs/design/gm-bridge-protocol.md#6-versions)).
2. Tag the commit of each fork `gm-bridge-<version>` (`git tag -a gm-bridge-10 <commit>`; push the
   tag; for src, the commit above). The service's `BRIDGE_NEWEST` (`drivers/swg-source/hello.ts`)
   names the version it needs.
3. Cut the release as above, and attach the archive and its `.sha256` to a GitHub release
   `gm-bridge-<version>` of [magaoidh-swg/swgsource-dsrc](https://github.com/magaoidh-swg/swgsource-dsrc/releases)
   (`gh release create gm-bridge-10 release/gm-bridge-10.tar.gz release/gm-bridge-10.tar.gz.sha256 -R magaoidh-swg/swgsource-dsrc`).
4. When a file of the bridge is added or a stock file gains an edit, add it to
   [manifest.json](manifest.json) in the same change: the script refuses until it is there.
