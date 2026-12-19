# Getting started on your own test server

swg-gamemaster gives a Star Wars Galaxies server a web application and an MCP endpoint, which lets
an external coding agent call the server's tools. This guide is for SWG Source (NGE). Run it on a
private test server that you can rebuild. The service can use the Docker socket to reach the game,
and its developer token can change characters and stop the server.

You can also [start without a game](#2-download-the-stack). The web application, its own database,
and the Studio service start on their own. Game data and game tools require a running game. Writers' room chat and
in-game replies also need a model and its API key.

## What you need

- Docker running Linux containers and the `docker compose` plugin, on Linux or Docker Desktop.
  Run the commands in a shell with `curl`, `openssl` and `git`. For the bridge archive you also
  need `tar` and `sha256sum`.
- For the game steps, an SWG Source test cluster and Oracle on the **same Docker host**, and a
  test character. The supported layout has `/swg-main` in the cluster
  container and `sqlplus` in the Oracle container. If you need a stock game, start with the
  [upstream Docker instructions](https://github.com/SWG-Source/swg-main/tree/master/docker).
  The game's first build compiles the C++ server and can take hours.
- For model calls, an API key for Anthropic, xAI, or OpenAI. A consumer subscription does not
  supply an API key. You can also use an Ollama model with tool support.
  See [model settings](stack.md#models-the-settings-page).

## Part 1 — Set it up

### 1. Put the GM bridge in the game

Skip to step 2 for a preview without a game.

The **GM bridge** is the Java code the service calls inside the game. The optional C++ chat
server patch hands in-game tells to the service. Stock SWG Source needs the release archive.
A game built from the forks already includes both parts.

Match the game to the service image you plan to run. The published `gm-bridge-10` archive matches
services 0.59.0 and 0.60.0. Set `GM_VERSION=0.60.0` in step 2 to pin that service version. Bridge 10's game
processes require a **lease**, a permission the service renews for events and placements. Deploy
service 0.60.0 and the bridge 10 game together, in one pass, with nobody online: a service before
0.59.0 does not work with bridge 10 (it wants
[`gm-bridge-9`](https://github.com/magaoidh-swg/swgsource-dsrc/releases/tag/gm-bridge-9)), and
service 0.59.0 and later refuse most bridge calls when `hello` lacks a mark it requires (`askEnds`,
`gcwPending`, `leaseOpens`). A successful `hello` alone does not confirm that the service renews
the lease. See [the bridge release guide](../bridge/README.md).

#### Option A — Install the published bridge on stock SWG Source

1. Download `gm-bridge-10.tar.gz` and `gm-bridge-10.tar.gz.sha256` from the
   [bridge release](https://github.com/magaoidh-swg/swgsource-dsrc/releases/tag/gm-bridge-10).
   Run these commands from the download directory:

   ```sh
   sha256sum -c gm-bridge-10.tar.gz.sha256 && tar -xzf gm-bridge-10.tar.gz
   cd gm-bridge-10 && sha256sum -c SHA256SUMS
   ```

2. In the unpacked release, point the installer at the checkout that will be compiled.
   Replace `/swg-main` with that checkout's path if needed.

   ```sh
   sh ./install.sh --check /swg-main
   sh ./install.sh /swg-main
   sh ./install.sh --check /swg-main
   ```

   The first command changes no files. Exit 1 with “parts to add” is expected on a clean
   checkout. If it reports a conflict or a different version of a file, resolve that before
   installing. The last check should report that the bridge is installed. Add `--with-src`
   to all three commands if you want in-game tells.
3. Run `ant compile_java compile_tab compile_tpf` from `/swg-main`. With `--with-src`,
   also run `ant compile_src compile_chat` to rebuild the C++ server.
   Keep `[GameServer] gmBridgeEval` unset. See step 7 for the chat server setting.
4. If you use upstream's Dockerfile, it clones a fresh tree inside the image. Put the unpacked
   archive in its `docker/` build context, and apply it inside the image after
   `ant git_update_submods` and before compilation:

   ```dockerfile
   COPY gm-bridge-10/ /tmp/gm-bridge/
   RUN cd /tmp/gm-bridge && sha256sum -c SHA256SUMS \
       && sh ./install.sh /swg-main
   ```

   Add `--with-src` here too if you want tells. The Dockerfile's compile steps then use those
   files. Rebuild the image and restart the test game with nobody online. A backup is not asked
   for; a reset of the store or of the game's database is an allowed step, said in the deploy note.

#### Option B — Build from the forks with the bridge included

Use this with a service that supports the bridge version on the fork. Clone the fork and
follow its [Docker README](https://github.com/magaoidh-swg/swgsource-main/tree/magaoidh/docker)
for the game address and database setup:

```sh
git clone --branch magaoidh https://github.com/magaoidh-swg/swgsource-main.git
cd swgsource-main/docker
cp .env.example .env
```

Set `SWG_PUBLIC_IP` in `.env` to the address your game client connects to, and add
`SWG_MAIN_REF=magaoidh`. Use a unique `COMPOSE_PROJECT_NAME` for this game if the Docker
host already has a stack. Build the image from the fork and start that image:

```sh
docker compose build --build-arg SWG_MAIN_REPO=https://github.com/magaoidh-swg/swgsource-main.git swg
docker compose up -d --no-build
```

The Dockerfile otherwise clones upstream. The fork's
[`build.properties`](https://github.com/magaoidh-swg/swgsource-main/blob/magaoidh/build.properties)
selects `magaoidh` for both `dsrc` (the game scripts) and `src` (the C++ server).
[`build.xml`](https://github.com/magaoidh-swg/swgsource-main/blob/magaoidh/build.xml) applies
those choices during `ant git_update_submods` in the Dockerfile. The image records the revisions
it compiled in `/swg-main/BUILD-REVISIONS.txt`. You can see them with
`docker compose exec swg cat /swg-main/BUILD-REVISIONS.txt` from the game's Compose directory.
Use the same build command for future rebuilds, adding `--no-cache` when you want the latest
commits from the branches.

#### Check the running game

After the cluster is ready, set `GAME_CONTAINER` in your shell to its container name from
`docker ps`, then ask the game for its protocol, bridge version and supported commands:

```sh
docker exec "$GAME_CONTAINER" sh -c 'cd /swg-main/exe/linux && printf "%s\n" "game any runScript gm.gm_bridge hello id=h1" | timeout 20 ./bin/ServerConsole -- -s ServerConsole serverAddress=127.0.0.1 serverPort=61000'
```

The reply starts with `OK h1 protocol=2 bridge=9` for the published archive. Bridge 10 reports
`bridge=10`, lease status, and `reserved=gm:1,support:1` when the game's name table has both
entries. Step 5 checks compatibility from the service.

### 2. Download the stack

From a directory outside the game checkout:

```sh
mkdir swg-gamemaster && cd swg-gamemaster
curl -fsSLO https://raw.githubusercontent.com/magaoidh-swg/swg-gamemaster/main/deploy/compose.yml
curl -fsSL -o .env https://raw.githubusercontent.com/magaoidh-swg/swg-gamemaster/main/deploy/.env.example
```

Check `docker compose ls` first. Add `COMPOSE_PROJECT_NAME` to `.env` with a name unique to
this installation. Compose uses it to name the containers, network, and volumes. Choose an
unused port. Set `GM_PORT=127.0.0.1:8080` to open it on the Docker host alone, and replace
`8080` in the commands below if you chose another port.

### 3. Set tokens and the game's containers

Edit `.env` and keep it private. Run each token command separately and copy its result into
the indicated variable. Each token is a secret used by one part of the service.

| Value | Set it to |
|---|---|
| `GM_TOKEN` | `openssl rand -hex 32`. The developer's key can run every tool. Keep it for yourself |
| `GM_TOKEN_AUTHOR` | A separate `openssl rand -hex 32`. The Studio service token also protects saved API keys. Keep the same value while using this database |
| `GM_RUNNER_KEY` | A separate `openssl rand -hex 32`. Studio uses this key when it claims and answers in-game turns |
| `GM_DB_PASSWORD` | `openssl rand -hex 24` for this stack's PostgreSQL |
| `GAME_SERVER_CONTAINER`, `GAME_DATABASE_CONTAINER` | The cluster and Oracle container names from `docker ps` |
| `GAME_DB_CONNECT` | The Oracle connect string as it works inside the Oracle container, in the form `<user>/<password>@localhost/FREEPDB1` |
| `GM_SERVER_NAME` | The name the Writer uses for your server |

For a preview, set `GAME_SERVER_CONTAINER` to an unused name, such as your Compose project name
with `-no-game` appended. Set `GAME_DATABASE_CONTAINER=` and `GAME_DB_CONNECT=`. Leave the other
tokens empty. You can add a Tester key in step 6.

For a preview, leave `GM_WEB=open` and `GM_WEB_ACTIONS=off`. To use the operator controls and
run tools from the web application, set `GM_WEB_ACTIONS=on` after setting up
[access to the web application](stack.md#sign-in).

### 4. Set up a model if you want to call one

For a preview, leave `GM_MODEL_API_KEY` empty. For a model call, use an API key for the provider
you choose. On an open deployment, set `GM_MODEL_API_KEY` in `.env`; on a private or
password-protected deployment, you can enter it on the Settings page, where it is stored
encrypted. Restart the affected service with `docker compose up -d` after editing `.env`.

| Provider | Initial configuration in `.env` |
|---|---|
| Anthropic | `GM_MODEL_PROVIDER=anthropic`. Leave `GM_MODEL_ID` empty to use the recommended model per job |
| xAI | `GM_MODEL_PROVIDER=xai`. Leave `GM_MODEL_ID` empty to use the recommended model per job |
| OpenAI or compatible server | `GM_MODEL_PROVIDER=openai`, `GM_MODEL_ID`, and `GM_MODEL_BASE_URL` for a compatible server |
| Ollama | `GM_MODEL_PROVIDER=ollama`, `GM_MODEL_BASE_URL` at the address reachable from the containers, and `GM_MODEL_ID` for a model with tool support |

### 5. Start it and check it

Run these commands from the directory containing this stack's `compose.yml` and `.env`.
The three service images are public and can be pulled without signing in.

```sh
docker compose pull
docker compose up -d
docker compose ps
curl -fsS http://localhost:8080/healthz
curl -fsS http://localhost:8080/studio/health
curl -fsS http://localhost:8080/
```

Wait for the containers to finish starting before retrying a health request. A first
`/studio/health` request can return HTTP 502 while Studio starts. The core service answers
`ok`. Studio reports `"ok":true` and `"database":true`; `"agent":false` is expected when you
have not configured a model. The last command returns the web application's HTML. Open the
same address in a browser to use it. A new installation opens **Set this server up**.

In **Set this server up**, choose the Rules profile for your test server. You can change it
later on **Rules**.

| Profile | What a player can ask the Game master to do |
|---|---|
| Official | Player requests do not authorize game changes; the team manages world changes and reward caps apply |
| Personal | Player requests can affect themselves, others or the world, with reward caps and budgets off |
| Testing | Anyone can ask for themselves. Requests affecting another player or the world are for the team |
| Custom | Choose the rules and enabled tools yourself |

If you started without a game, the setup page will report that the game is missing. You can
stop here, or configure Studio to try the Writer. For a running game, also run:

```sh
docker compose exec core bun /app/swg-source-mcp.mjs --bridge-check
```

Exit 0 means the game answers with the bridge capabilities this service checks. Exit 1 names
missing capabilities. Exit 2 means the game did not answer. Check the cluster container name and
whether the game is ready. For bridge 10, also confirm that the service supports its lease and
that each process listed by `game enumerate` reports an active lease. See
[checking the lease](design/gm-bridge-protocol.md#lease-the-services-lease-on-a-game-server-bridge-10).

Log in with your test character. Under **Connect a coding agent → Tools**, run `status` for
the containers and cluster, then `inspect` with your test character's first name. An answer with
the character's level, profession and location confirms that the request reached the game
through the bridge. With a model configured, the **Settings** page's **Try it** for **Writers' room
chat** checks the model connection.

### 6. Connect an external coding agent (optional)

On **Connect a coding agent**, make a Tester key and copy it. The page shows it once.
Put the test character on the test list on **Rules** to allow the Tester to act on it.
On an open deployment you can set `GM_TOKEN_QA` in `.env` instead with `openssl rand -hex 32`,
then run `docker compose up -d core`. Use your client's instructions for an MCP server over
**Streamable HTTP** at `http://localhost:8080/mcp` with an `Authorization: Bearer` header
using that key. See [client examples](mcp-server.md#connect-a-client).

### 7. Let players tell the Game master (optional)

1. Build the chat server from the forks or install the archive with `--with-src` and compile
   it. In the game's `exe/linux/localOptions.cfg`, set `[ChatServer] agentChatName=GM,Support`.
   This hands tells for those two names to the service. Bridge 10 reserves `gm` and `support`
   at character creation so players cannot take them.
2. In **Set this server up**, use the offered **GM** name for the Game master, or add it on
   **Names** and choose who can use it. **Support** is a separate agent and is optional.
3. In **Settings**, configure **Answering a player in game** and use **Try it**. The stack
   uses the `GM_RUNNER_KEY` you set in step 3.
4. From your test character, send `/tell gm hello`. Find the incoming tell and the reply
   under **Records**. What the Game master may do in a turn follows the server's Rules.

See [Tells and names](stack.md#tells-and-names).

### Stop the stack

`docker compose down` stops this project and keeps its data. For a disposable preview,
`docker compose down -v` also removes this project's database and state volumes. For bridge
removal on a game, [hand back the world and remove the files](../bridge/README.md#take-it-out).

## Part 2 — Give this to your coding agent

```text
Help me try swg-gamemaster on my own private test setup. Follow
https://github.com/magaoidh-swg/swg-gamemaster/blob/main/docs/getting-started.md.

1. Check Docker, Compose, curl, openssl and git. Ask whether I want a service-only
   preview or want to connect a test game. For a game, confirm the cluster and Oracle
   containers, and the /swg-main layout.
2. In a separate directory, download the stack. Pick a unique Compose project name
   and an unused local port. Before changing files or creating containers, show me
   the commands and get my approval. Keep tokens in the private .env file and never
   print secret values or ask me to paste a secret into chat.
3. For a preview, skip the game and model configuration. For a test game, follow the
   bridge path that matches my service image and show me the read-only checks. Get
   my approval before any compile, rebuild, or restart. Restart only with nobody
   online. Keep gmBridgeEval unset and never write directly to the game database.
4. Start the stack. Confirm the Compose service status, both health responses and the
   first page. For a game, show the bridge check and use inspect on my test character
   after I log in. If I configured a model, guide me through its Try it check.
5. Report the local address, checks and any steps that still need a game or model.
   Give me the stop command for this Compose project. Keep its volumes unless I
   explicitly ask to remove this disposable preview.
```

## Where to go next

- [Running the stack](stack.md)
- [MCP tools and settings](mcp-server.md)
- [The game master's design](design/game-master.md)
- [GM bridge protocol](design/gm-bridge-protocol.md)
