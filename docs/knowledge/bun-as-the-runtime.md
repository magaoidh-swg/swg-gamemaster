# Bun runs the service and the tests

**The fact.** Bun 1.4.5 runs the game master service, its build and its whole test suite with no
adapter. It has `node:sqlite` (`process.getBuiltinModule("node:sqlite")` in `openSqlite`,
`packages/core/store.ts`, answers `DatabaseSync`), `pg` works, the Docker engine client
(`packages/docker-engine/docker.ts`: `node:http` over a Unix socket, an upgraded connection and a
half-close for an exec's stdin) works, and `AsyncLocalStorage` carries who is calling. Under Bun,
`process.versions.node` says `26.3.0` and `process.versions.bun` says `1.4.5`.

What differs from Node, each found by a failure:

- **An upgraded socket in Bun's HTTP server carries no request body.** On Node, `server.on("upgrade")`
  fires before the body is read, so the `Content-Length` bytes of the request arrive first on the
  socket. In Bun 1.4.5 the server has read the body and the socket carries only what follows. The
  tests' fake Docker engine cut `Content-Length` bytes off every exec's stdin: 19 tests failed, each
  with 28 bytes missing at the start of what a container was sent (28 is the length of the start
  call's `{"Detach":false,"Tty":false}`). The client is not affected: run in Bun against the fake
  in Node, and against a real Docker engine, it sends and reads the same bytes.
- **`bun run <script>` obeys a `#!/usr/bin/env node` line.** With Node on the machine, `vitest run`
  as a script runs in Node. `bun --bun vitest run` (the `test` script) runs it in Bun.
- **`bun test` is not `bun run test`.** It is Bun's own runner, and it cannot run vitest's files.
- **In the `oven/bun` images `node` is Bun**: `/usr/local/bun-node-fallback-bin/node` is a link to
  `bun`, last on the PATH. `node /app/swg-source-mcp.mjs --bridge-check` in the service's container
  runs in Bun.
- **`bun.lock` does not carry the package's own version**, so a release changes no line in it
  (`scripts/bump-version.mjs` names no lockfile for the root).

**How it was found.** By running it, on 2026-12-18, with Bun 1.4.5 in containers of `oven/bun:1.4.5`
and `oven/bun:1.4.5-alpine`, and a PostgreSQL 17 beside the tests:

- `bun install` wrote `bun.lock` from `package-lock.json`: 208 packages, each at the version it had.
- The built file was started with a SQLite state folder and with a PostgreSQL, and answered
  `/healthz` and `/api/overview`; the 44 migrations ran on both.
- `bunx --bun vitest run`: 19 of 1,463 tests failed until the fake engine was changed, then all
  passed, four runs in a row on Debian and once more on Alpine. The same suite on Node 22.24.0 passes
  before and after.
- The fake engine and the client were run across the two runtimes, each in one and the other, with
  an exec with no stdin, with 3 bytes and with 200,000.
- The image was built and started as it ships, with the host's Docker socket and itself as the
  game's container: inspect, a missing container, an exec with an exit code and both streams, and
  an exec with 200,000 bytes of stdin answered as on Node. Its health check turned healthy.
- One scenario was run in Bun with a model that cannot be reached: the runner bundled itself,
  started the service and the made-up game, the tell became a turn, the Studio service claimed it and the
  report was written. **No model was asked**, so a whole scenario run in Bun is *unverified*.
- A real game was not available: the bridge, the tells and a turn against a running game in Bun are
  *unverified* until a test stack runs this image.

Measured on that machine, the Bun image against the Node 22 image of the same source: 179 MB
against 244 MB; 72 MB of memory against 96 MB when idle; `/healthz` after 210 to 280 ms against 170
to 250 ms on an existing SQLite store, and after about 3 s on both on an empty one.

**What it means for us.**

- The image, CI and the documents name one Bun version, and `tests/bun-version.test.ts` holds them
  together. A new Bun version is tried by running the whole suite in its Alpine image before the
  pin moves: Alpine is the musl build, and it is the one that ships.
- A fake that reads a hijacked socket decides by what the bytes are, not by `Content-Length`
  (`isStartBody` in `packages/docker-engine/fake-docker.ts`).
- The code keeps to `node:` modules and uses nothing of `Bun.*`, so the built file still starts on
  Node 22.13 or newer. Nothing checks that any more: say so before relying on it.
- The tests are still vitest's, run in Bun. They use `describe`, `it`, `expect`, the hooks and
  `skipIf` and no mock or fake timer of vitest's (`vi.` appears in no test), so moving them to
  `bun test` is mostly the import line of each file. It was not tried: `bun test` runs the files in
  one process where vitest gives each its own, and the files share one PostgreSQL. It would take
  vitest and its packages out of the lockfile.
