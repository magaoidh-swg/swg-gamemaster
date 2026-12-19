/**
 * The MCP server for one SWG Source game server (NGE, or the CU hybrid).
 *
 *   bun swg-source-mcp.mjs            Streamable HTTP on SWG_MCP_PORT, bearer token required
 *   bun swg-source-mcp.mjs --stdio    stdio, for a client on the same machine
 *
 * Settings: the JSON file named by SWG_MCP_CONFIG (the keys of resolveSettings
 * in tools.ts), with SWG_MCP_SERVER_CONTAINER, SWG_MCP_DATABASE_CONTAINER and
 * SWG_MCP_DB_CONNECT on top. SWG_MCP_STATE_DIR: a directory for the journal and the story store. Token: SWG_MCP_TOKEN, or the file SWG_MCP_TOKEN_FILE.
 * Store: SWG_MCP_DATABASE_URL (PostgreSQL), else stories.db in the state directory.
 *   bun swg-source-mcp.mjs --import-store <stories.db>   copy a SQLite store into the configured store, then exit
 * Data API for the web application, under /api: SWG_MCP_WEB_PASSWORD (or _FILE) switches it on behind a
 * sign-in; SWG_MCP_WEB=open switches it on with none, for a server on a trusted network only.
 * SWG_MCP_WEB_ACTIONS: whether the web application may run tools as the operator (on, off). Default: on behind
 * a password, off when open.
 * Approvals: approvalPolicy and approvalHours in the settings file (docs/mcp-server.md).
 * Support tickets (tickets.ts): kept in the store; a ticket's plan is one approval, decided like any other.
 * Agents (packages/core/agents.ts): one for each mode, made at the start. A person switches one on or off and
 * connects a program as one on the Agents page; the service keeps the key's hash. The tokens below are the keys of
 * their mode's agent: recorded under it, and refused while it is off.
 * Modes (roles.ts): SWG_MCP_TOKEN is the developer's token: every tool. SWG_MCP_TOKEN_<ROLE> or
 * SWG_MCP_TOKEN_<ROLE>_FILE gives another role (QA, SUPPORT, GAMEMASTER, AUTHOR, NARRATOR) its own.
 * SWG_MCP_RUNNER_KEY (or _FILE): the Studio's runner's key for /runner and the Studio's own routes; unset, the
 * author token does both, with a warning in the log (packages/core/runner-key.ts).
 * A token under a role's old name (DIRECTOR, STAGE, STORYTELLER, COMPANION) opens the role that
 * replaced it, for one release. testCharacters in the settings file: who the QA mode may change.
 */
import { reconcileSessionRuleset, rulesetNow, rulesetPlan, rulesetView, saveRuleset } from "../../packages/core/ruleset-now.js";
import { agentToolsPlan, agentToolsView, saveAgentTools, toolsHeldOff } from "../../packages/core/agent-tools-now.js";
import { capsHeld, unknownRulesetNote, unknownSavedRulesetNote } from "../../packages/core/ruleset.js";
import { tellRules } from "../../packages/core/route.js";
import { createReviewDesk, REVIEWER, setReviewServer } from "../../packages/core/review.js";
import { readFileSync } from "node:fs";
import { runTool, serveHttp, serveStdio, type McpOptions } from "../../packages/core/mcp.js";
import { createAgents, externalAgents, offText } from "../../packages/core/agents.js";
import { clockArcs } from "../../packages/core/arc-clock.js";
import { endOver } from "../../packages/core/when-clock.js";
import { clockThemes } from "../../packages/core/themes.js";
import { isSlot, liveText } from "../../packages/core/prompts.js";
import { lessonsFor } from "../../packages/core/lessons.js";
import { openStore, sharedStore, waitForStore } from "../../packages/core/store.js";
import { createDockerClient } from "../../packages/docker-engine/docker.js";
import { CHRONICLE_PLANETS } from "./bridge.js";
import { NEWS_CLEAR_WAIT_MS } from "./gm.js";
import { gracefulStop } from "./stop.js";
import type { RunState } from "./storyrun.js";
import { bridgeCheck } from "./hello.js";
import { guidePrompts, guideResources } from "./guides.js";
import { instructions } from "./instructions.js";
import { createWeb, webEnv } from "../../packages/web/api.js";
import { BOOK, DEVELOPER, holds, INSIDE_MODES, MODES, OPERATOR_BLOCKED, OPERATOR_ROLE, roleNamed, roleOptions, ROLES, roleTokens, serviceDecision, tokenVariable, WORDS_ROLES } from "./roles.js";
import { onlyLooks } from "./changes.js";
import { waitsFor } from "./held.js";
import { loosens, modesView, roleContext, saveMode, testListChange } from "./modes.js";
import { hostKeyVariable } from "../../packages/core/roles.js";
import { parseStaffFlags, teamCheck } from "../../packages/core/tells.js";
import { accessOf, auditBlocked, webStartLines } from "../../packages/web/again.js";
import { createReach } from "../../packages/core/reach.js";
import { lookup } from "node:dns/promises";
import { REQUIRED_KEYS, type NgeServer } from "./server.js";
import { createTools, resolveSettings } from "./tools.js";
import { withApprovals } from "./approvals.js";
import { newsUrlOf, voiceCeilings } from "./voice.js";
import { callLog } from "../../packages/core/calllog.js";
import { createTellIntake } from "./tells.js";
import { createTurnDesk, RUNNER_PATH, runnerRoutes, type TurnDesk, studioJobs } from "../../packages/core/desk.js";
import { runnerKeyOf } from "../../packages/core/runner-key.js";
import { createPromptRuns } from "./scenarios/prompt-runs.js";
import { createWakeIntake, storeLookups, WAKES_MODE } from "./wake.js";

/** The repository's version (package.json); tests/version.test.ts holds them together. */
export const VERSION = "0.59.0";

/** A rehearsal as the Server lore page reads it (/api/rehearsals): running, or ended with how (#379). Its quest is counted from 1. */
const rehearsalView = (r: RunState & { log: string[] }) => ({ id: r.story, content: r.content, version: r.version, player: r.player, state: r.state, mode: r.rehearsal?.mode, by: r.rehearsal?.by, until: r.rehearsal?.until, quest: r.quest + 1, task: r.task, chronicle: r.chronicle, log: r.log });

function fail(message: string): never {
  console.error(`[swg-gamemaster] ${message}`);
  process.exit(2);
}

function readConfig(env: NodeJS.ProcessEnv): Record<string, unknown> {
  let config: Record<string, unknown> = {};
  if (env.SWG_MCP_CONFIG) {
    try {
      config = JSON.parse(readFileSync(env.SWG_MCP_CONFIG, "utf8")) as Record<string, unknown>;
    } catch (e) {
      fail(`cannot read SWG_MCP_CONFIG ${env.SWG_MCP_CONFIG}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (env.SWG_MCP_SERVER_CONTAINER) config.serverContainer = env.SWG_MCP_SERVER_CONTAINER;
  if (env.SWG_MCP_DATABASE_CONTAINER) config.databaseContainer = env.SWG_MCP_DATABASE_CONTAINER;
  if (env.SWG_MCP_DB_CONNECT) config.dbConnect = env.SWG_MCP_DB_CONNECT;
  // The journal survives a restart when a state directory is mounted.
  if (env.SWG_MCP_STATE_DIR && config.journalFile === undefined) config.journalFile = `${env.SWG_MCP_STATE_DIR.replace(/\/+$/, "")}/journal.jsonl`;
  if (env.SWG_MCP_DATABASE_URL) config.databaseUrl = env.SWG_MCP_DATABASE_URL;
  // the ruleset until a person saves one on the Rules page (packages/core/ruleset.ts)
  if (env.SWG_MCP_RULESET?.trim()) config.ruleset = env.SWG_MCP_RULESET.trim();
  // a value that names no profile is said in the log, and Official stands until a person chooses one (#511)
  const unknown = unknownRulesetNote(config.ruleset);
  if (unknown) console.error(`[swg-gamemaster] ${unknown}`);
  // A character that answers by itself asks the Studio service, with the key the two share: the runner's (#283).
  const shared = () => runnerKeyOf(env, readRoleToken(env, "author"), (file) => readFileSync(file, "utf8")).key;
  if (env.SWG_MCP_VOICE_URL) {
    config.voiceUrl = env.SWG_MCP_VOICE_URL;
    const token = env.SWG_MCP_VOICE_TOKEN?.trim() || shared();
    if (token) config.voiceToken = token;
  }
  // A model that writes the news again in a bulletin's voice (the News page's switch). Unset: the voice's address with /news.
  if (env.SWG_MCP_NEWS_URL) {
    config.newsUrl = env.SWG_MCP_NEWS_URL;
    const token = env.SWG_MCP_VOICE_TOKEN?.trim() || shared();
    if (token && config.voiceToken === undefined) config.voiceToken = token;
  }
  if (env.SWG_MCP_STATE_DIR && config.storyFile === undefined) config.storyFile = `${env.SWG_MCP_STATE_DIR.replace(/\/+$/, "")}/stories.db`;
  return config;
}

function readToken(env: NodeJS.ProcessEnv): string {
  if (env.SWG_MCP_TOKEN) return env.SWG_MCP_TOKEN.trim();
  if (env.SWG_MCP_TOKEN_FILE) {
    try {
      return readFileSync(env.SWG_MCP_TOKEN_FILE, "utf8").trim();
    } catch (e) {
      fail(`cannot read SWG_MCP_TOKEN_FILE: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return fail("set SWG_MCP_TOKEN or SWG_MCP_TOKEN_FILE (or run with --stdio)");
}

/** A role's token from SWG_MCP_TOKEN_<ROLE> or the file SWG_MCP_TOKEN_<ROLE>_FILE; undefined when the role is not switched on. */
function readRoleToken(env: NodeJS.ProcessEnv, role: string): string | undefined {
  const key = `SWG_MCP_TOKEN_${role.toUpperCase()}`;
  if (env[key]) return env[key]?.trim();
  const file = env[`${key}_FILE`];
  if (!file) return undefined;
  try {
    return readFileSync(file, "utf8").trim();
  } catch (e) {
    return fail(`cannot read ${key}_FILE: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function main(): Promise<void> {
  const env = process.env;
  const settings = resolveSettings(readConfig(env));
  const unset = Object.keys(REQUIRED_KEYS).filter((key) => settings[key as keyof typeof REQUIRED_KEYS] === undefined);
  const docker = createDockerClient({ socketPath: settings.socketPath, timeoutMs: settings.requestTimeoutMs });
  let game: NgeServer | undefined;
  // The turns of this application's runner (turns.ts); made below, once the agents are known.
  let turnDesk: TurnDesk | undefined;
  const logCall = callLog(settings);
  const plain: McpOptions = {
    name: "swg-gamemaster (swg-source)",
    version: VERSION,
    // The main token is the developer's: its calls are recorded under that role.
    role: DEVELOPER.name,
    instructions: instructions(settings),
    tools: createTools(settings, docker, undefined, { onServer: (s) => (game = s) }),
    resources: guideResources(),
    prompts: guidePrompts(),
    // The activity log: every call an agent makes, in the same store as the stories.
    onCall: (call) => {
      logCall(call);
      // The stop switch also ends every turn of the runner, and those that wait.
      if (call.tool === "stop" && !call.isError) void turnDesk?.stopAll(call.person ?? call.agent?.name ?? call.role, "the stop switch").catch(() => undefined);
    },
  };
  // A call that needs a person is parked in the store, and run when a person approves it.
  // What the roles' limits ask of this server: the test list as it stands, and the game's quest tables.
  // A support plan that runs without a person also asks the game where its places are and what an inventory holds.
  const context = roleContext(settings, (name, signal) => game?.gm.questItem(name, signal) ?? Promise.resolve(undefined), {
    mapPlaces: (signal) => game?.gm.mapPlaces(signal) ?? Promise.resolve(undefined),
    holds: (player, item, signal) => game?.gm.holds(player, item, signal) ?? Promise.resolve(undefined),
    templateClass: (template, signal) => game?.gm.templateClass(template, signal) ?? Promise.resolve({ class: "unread", why: "the game is not configured" }),
    objectFitRefusal: (name, use, signal) => game?.gm.objectFitRefusal(name, use, signal) ?? Promise.resolve(`${name}: not known: refused (name: the game is not configured)`),
    // who is on the team, for the Rules that decide by who a call touches (#510): the game's admin table, as inspect reads it
    team: teamCheck(async (player, signal) => (game ? parseStaffFlags(await game.gm.inspect({ player }, signal)).admin : undefined)),
    // what a story, an actor or a quest acts on, stages and pays, and the story a game's turn was woken for (#543): from the service's own records
    callFacts: (tool, args, signal) => game?.gm.callFacts(tool, args, signal),
    turnStory: (turn, signal) => game?.gm.turnStory(turn, signal),
  });
  const { options, approvals, tickets, refreshStoryCaller, whenDecided } = withApprovals(plain, settings, undefined, context);
  game?.gm.onStoryStartApproval(approvals.park, refreshStoryCaller);
  // A call the service makes by itself about one character (the countdown bar of a phase's last hour, #396) goes
  // through the Game master's per-call decision as a call of a turn the clock started about them: not a player's request.
  const gamemaster = roleNamed("gamemaster");
  // The role's view's limits, so a tool a person switched off for the Game master is not used by the service either.
  if (gamemaster) {
    const decision = serviceDecision(options, gamemaster, context);
    game?.gm.onServiceCheck(decision.check, decision.off);
  } else game?.gm.onServiceCheck(async () => "the Game master role is not defined");
  // --bridge-check: ask the running game what its GM bridge is (hello), say whether it is all this service uses, and
  // exit: 0 complete, 1 not complete, 2 the game cannot be asked. Nothing is changed (bridge/README.md).
  if (process.argv.includes("--bridge-check")) {
    const info = await game?.gm.bridgeInfo().catch(() => undefined);
    const report = bridgeCheck(info);
    for (const line of report.lines) console.log(line);
    process.exit(info ? (report.ok ? 0 : 1) : 2);
  }
  const importAt = process.argv.indexOf("--import-store");
  if (importAt >= 0) {
    const file = process.argv[importAt + 1];
    if (!file) fail("--import-store needs the path of a SQLite store file");
    const target = await sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings);
    if (target.kind === "sqlite" && target.where === file) fail("the file to import is the configured store itself");
    const source = await openStore({ file });
    const done = await target.importAll(await source.exportAll());
    console.error(`[swg-gamemaster] imported into ${target.kind} (${target.where}): ${done.stories} stories, ${done.notes} notes, ${done.calls} calls; ${done.skipped} stories were already there`);
    await source.close();
    await target.close();
    return;
  }
  // The store must be migrated before agents, inbox workers or clocks can use it.
  const startupStore = await waitForStore(() => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings));
  console.error(`[swg-gamemaster] store: ${startupStore.kind} (${startupStore.where})`);
  const unknownSaved = unknownSavedRulesetNote(await startupStore.settings(), settings);
  if (unknownSaved) console.error(`[swg-gamemaster] ${unknownSaved}`);
  await reconcileSessionRuleset(startupStore, settings);
  // A call a person approved that was still running when the service stopped: it is not run again.
  const interrupted = await approvals.recover();
  if (interrupted) console.error(`[swg-gamemaster] approvals: ${interrupted} approved call(s) were running when the service stopped; they are marked failed and are not run again`);
  // stdout belongs to the protocol in stdio mode: log to stderr only
  console.error(
    `[swg-gamemaster] swg-source ${VERSION}: ${options.tools.length} tools, server=${settings.serverContainer ?? "-"} database=${settings.databaseContainer ?? "-"}` +
      (unset.length ? `; not set: ${unset.join(", ")} (tools that need them refuse)` : ""),
  );
  if (process.argv.includes("--stdio")) {
    await serveStdio(options);
    return;
  }
  const port = Number(env.SWG_MCP_PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail("SWG_MCP_PORT must be a port number");
  // A role's token, under its name or one it had before: an old name still connects, as the new role.
  const tokens: Record<string, { as?: string }> = { [DEVELOPER.name]: {} };
  const found = roleTokens((name) => readRoleToken(env, name));
  for (const note of found.notes) console.error(`[swg-gamemaster] ${note}`);
  const roles = found.tokens.map(({ role, token, as }) => {
    tokens[role.name] = as ? (tokens[role.name] ?? { as }) : {};
    return { name: role.name, token, options: roleOptions(options, role, context) };
  });
  // An agent's own key (made on the Agents page) opens the view of the agent's role, and names the agent in every record.
  const views = new Map<string, McpOptions>([[DEVELOPER.name, options]]);
  const viewOf = (name: string): McpOptions | undefined => {
    const role = MODES.find((r) => r.name === name);
    if (role && !views.has(name)) views.set(name, roleOptions(options, role, context));
    return views.get(name);
  };
  const agents = createAgents({ store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings), role: (name) => MODES.some((r) => r.name === name) });
  const agentOf = async (token: string) => {
    const agent = await agents.find(token);
    if (agent?.off) return { refused: offText(agent.name) };
    const view = agent ? viewOf(agent.role) : undefined;
    return agent && view ? { agent: { id: agent.id, name: agent.name }, options: view } : undefined;
  };
  // A token of the configuration is its mode's own agent: recorded under it, and refused while it is off.
  const roleAgent = async (role: string) => {
    const agent = await agents.ofMode(role);
    if (!agent) return undefined;
    return agent.off ? { refused: offText(agent.name) } : { agent: { id: agent.id, name: agent.name } };
  };
  // The runner's turns: queued from tells, opened to /mcp by a token made for each, ended by the runner, a person or a limit.
  const desk = createTurnDesk({
    store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings),
    agentOf: (mode) => agents.ofMode(mode),
    view: (mode) => (INSIDE_MODES.includes(mode) ? viewOf(mode) : undefined),
    looks: onlyLooks,
    prompt: (mode) => roleNamed(mode)?.prompt ?? "",
    words: WORDS_ROLES,
    sendTell: (from, to, text) => (game ? game.gm.sendTell(to, text, undefined, from) : Promise.reject(new Error("no game"))),
    online: async (player) => (game ? (await game.onlineNames()).includes(player.toLowerCase()) : undefined),
    where: async (player) => (game ? game.gm.whereNow(player, AbortSignal.timeout(8000)) : undefined),
    aside: async (player, mode) => (game ? game.gm.rehearsalAside(player, mode) : undefined),
    // the mode whose changes go through tickets (Support) is given the player's open tickets every turn (#410)
    tickets: (mode) => roleNamed(mode)?.changes === "ticket",
    log: (message) => console.error(`[swg-gamemaster] turns: ${message}`),
  });
  turnDesk = desk;
  // Events start turns (issue #211): each read of the game's event file, once stored, may wake the game
  // master (a scene, a quest, a find) or the turn that opened a window; a person's
  // decision wakes the turn that asked for it. Only for a name answered here, while its agent is on.
  const wakes = createWakeIntake({
    // the story an actor serves, read as its moment is queued (#543): the game master keeps whom actors were placed for
    lookups: { ...storeLookups(() => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings)), actor: async (oid) => game?.gm.actorStory(oid) },
    wake: (w) => desk.wake(w),
    log: (message) => console.error(`[swg-gamemaster] turns: ${message}`),
  });
  game?.onEvents((events) => wakes(events));
  whenDecided((a) => desk.decided(a));
  const turns = await desk.recover().catch(() => 0);
  if (turns) console.error(`[swg-gamemaster] turns: ${turns} turn(s) were running when the service stopped; they are marked interrupted and are not run again`);
  // The review job's runs (#144, slice 7): asked for on the Feedback page, run by the Studio as the reviewer.
  const reviews = createReviewDesk({ store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings), view: () => viewOf(REVIEWER) });
  setReviewServer(settings, reviews.serverName);
  const cut = await reviews.recover().catch(() => 0);
  if (cut) console.error(`[swg-gamemaster] reviews: ${cut} review(s) were running when the service stopped; they are marked interrupted, and their drafts are kept`);
  // The Studio's runner, and the live prompt of each of its jobs, read at the start of each run.
  // Its own key (SWG_MCP_RUNNER_KEY), or the author token while none is set (#283).
  const runnerKey = runnerKeyOf(env, readRoleToken(env, "author"), (file) => readFileSync(file, "utf8"));
  if (runnerKey.warning) console.error(`[swg-gamemaster] ${runnerKey.warning}`);
  const runner = runnerRoutes(desk, runnerKey.key, {
    reviews,
    prompt: async (slot) => (isSlot(slot) ? liveText(await sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings), slot) : undefined),
    lessons: async (slot) => {
      if (!isSlot(slot)) return [];
      const store = await sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings);
      const given = await lessonsFor(store, slot);
      await store.countGiven(given.map((l) => l.n));
      return given.map((l) => ({ n: l.n, text: l.text }));
    },
    sessions: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings),
    jobs: studioJobs({ modes: MODES.map((m) => m.name), voice: settings.voiceUrl !== undefined, news: newsUrlOf(settings) !== undefined }),
  });
  // Switching an agent off also ends the turns it runs, and those that wait for it.
  const setAgentOn = async (id: string, on: boolean) => {
    const agent = await agents.setOn(id, on, OPERATOR_ROLE);
    if (!on && agent.defined) await desk.stopAll(OPERATOR_ROLE, `its agent ${agent.name} was switched off`, agent.role).catch(() => 0);
    return agent;
  };
  // Made at the start, so the Agents page and the log have them from the first request.
  await agents.define();
  // The web application: the same store, read by a signed-in operator.
  const { on: webOn, password: webPassword, declaredPrivate: webPrivate, actions: webActions, allow: webAllow, proxies: webProxies } = webEnv(env, (file) => readFileSync(file, "utf8"));
  let runs = 0;
  const web = webOn
    ? createWeb({
        driver: "swg-source",
        ...(settings.setting ? { setting: settings.setting } : {}),
        password: webPassword || undefined,
        declaredPrivate: webPrivate,
        ...(webAllow ? { allow: webAllow.entries } : {}),
        store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings),
        info: async () => ({
          version: VERSION,
          driver: "swg-source",
          tools: options.tools.length,
          roles: [...new Set(roles.map((r) => r.name))],
          setting: settings.setting,
          online: game ? await game.online().catch((e: unknown) => `unavailable: ${e instanceof Error ? e.message : String(e)}`) : undefined,
          // What the game's bridge said it is (hello), and what this service uses that it lacks. Null while the game or its
          // bridge does not answer: the setup page tells that from a driver with no bridge (#364).
          bridge: (await game?.gm.bridgeView().catch(() => undefined)) ?? null,
          // bridge 10: the lease on each game server process, and whether the game master is switched off in the game (#539)
          lease: (await game?.gm.leaseView().catch(() => undefined)) ?? null,
          // What the Now page warns about: a character that answers by itself and has said all it may this hour.
          voiceCeilings: await sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings)
            .then((store) => voiceCeilings(store, Date.now()))
            .catch(() => []),
        }),
        tools: () =>
          options.tools.map((t) => ({
            name: t.name,
            label: t.label,
            description: t.description,
            parameters: t.parameters,
            roles: ROLES.filter((r) => holds(r, t.name)).map((r) => r.name),
            blocked: t.name === "audit" ? auditBlocked(accessOf(webPassword || undefined, webPrivate)) : OPERATOR_BLOCKED[t.name],
          })),
        // The operator is a person: what would wait for one runs at once, recorded as approved by them.
        runTool: webActions ? (name, args, signal) => runTool(options, name, args, { id: `web-${++runs}`, client: "web", role: OPERATOR_ROLE, person: OPERATOR_ROLE, signal }) : undefined,
        approvals: webActions ? { approve: (id) => approvals.approve(id, OPERATOR_ROLE), refuse: (id, why) => approvals.refuse(id, OPERATOR_ROLE, why) } : undefined,
        reviews,
        // A person's note on a support ticket, and closing one: the same rules hold as for an agent.
        tickets: webActions ? { note: (id, text) => tickets.note(id, text, OPERATOR_ROLE), close: (id, as, summary) => tickets.close(id, as, summary, OPERATOR_ROLE) } : undefined,
        // The Agents page: each role with its tools, limits and policy. Saving is one of the operator's actions.
        modes: {
          list: async () => modesView(settings, tokens, options.tools.map((t) => t.name), await agents.list().catch(() => [])),
          save: webActions ? (role, change) => saveMode(settings, role, change, OPERATOR_ROLE, new Date().toISOString()) : undefined,
          loosens: (role, policy) => loosens(role, policy),
          testChange: (next) => testListChange(settings, next),
        },
        // The Rules page: the server's ruleset (#322). Saving it is one of the operator's actions; loosening it asks for the password again.
        ruleset: { view: () => rulesetView(settings), plan: (change) => rulesetPlan(settings, change), ...(webActions ? { save: (change) => saveRuleset(settings, change, OPERATOR_ROLE, new Date().toISOString()) } : {}) },
        // The Rules page under Custom: each agent's tools, switched off and on one by one (#427). Switching one back on asks for the password again.
        agentTools: {
          view: () => agentToolsView(BOOK, settings, options.tools),
          plan: (mode, change) => agentToolsPlan(BOOK, settings, mode, change),
          heldOff: () => toolsHeldOff(BOOK, settings),
          ...(webActions ? { save: (mode, change) => saveAgentTools(BOOK, settings, mode, change, OPERATOR_ROLE, new Date().toISOString(), options.tools) } : {}),
        },
        // The Agents page: the server's agents. Switching one, connecting one and withdrawing one are the operator's actions.
        agents: {
          list: agents.list,
          fixed: () => Object.entries(tokens).map(([role, t]) => ({ role, variable: t.as ?? tokenVariable(role) })),
          asksAgain: (role) => hostKeyVariable({ modes: MODES }, OPERATOR_BLOCKED, role),
          ...(webActions ? { connect: agents.connect, disconnect: agents.disconnect, setOn: setAgentOn, withdraw: agents.withdraw } : {}),
        },
        changes: () => game?.gm.journalEntries() ?? [],
        verifyStory: async (plan) => (await game?.gm.checkStoryAt(plan)) ?? [],
        verifyArc: async (phases) => (await game?.gm.checkArcAt(phases)) ?? [],
        // a loot reward's worth per roll (#392); with no game nothing is read, and it is counted unpriced
        lootWorth: async (tables) => (game ? game.gm.lootWorth(tables) : new Map()),
        verifyTheme: async (theme) => (await game?.gm.checkTheme(theme)) ?? [],
        verifyEvent: async (data) => (await game?.gm.checkEvent(data)) ?? [],
        // the check that saves nothing (#433) says which names the game could not be asked about; with no game, all of them
        confirmNames: async (refs) => (await game?.gm.checkNames(refs)) ?? refs.map(() => ({ state: "unchecked" as const, why: "this server has no game to ask" })),
        rehearsals: async () => (game ? (await game.gm.rehearsals()).map(rehearsalView) : []),
        endedRehearsals: async () => (game ? (await game.gm.endedRehearsals()).map(rehearsalView) : []),
        holidays: async () => (game ? game.gm.holidaysView() : { missing: "this server has no game to ask", holidays: [], events: [] }),
        // The owner's audit report (#333): behind the password, asked again; an open deployment never shows it.
        audit: game ? async (days) => (game ? game.gm.auditReport(days) : undefined) : undefined,
        // An event's attendance (#325): who came, by character, and what was paid. Closing one early is one of the operator's actions.
        attendance: game ? { view: async (id) => game?.gm.eventView(id), ...(webActions ? { close: async (id) => (game ? game.gm.closeEvent(id) : "this server has no game") } : {}) } : undefined,
        maps: async (refresh) => (await game?.gm.maps(refresh)) ?? [],
        budgets: () => ({ characterDay: settings.budgetCharacterDay, arc: settings.budgetArc, agentDay: settings.budgetAgentDay }),
        // What waits for a person and what does not, for the Approvals page: the declared lists, with this server's tools and numbers (#428).
        waits: (capped) => waitsFor(options.tools.map((t) => t.name), settings, capped),
        groundPlanets: CHRONICLE_PLANETS,
        checkPlace: async (planet, x, z) => (await game?.gm.checkPlace(planet, x, z)) ?? { state: "unchecked", x, z, why: "this server has no game to ask" },
        // A name's scenarios on a prompt version (issue #144, slice 9): each in a sandbox of this service, its turn run by the Studio.
        promptScenarios: createPromptRuns({
          store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings),
          entry: process.argv[1] ?? "",
          ...(settings.voiceUrl && settings.voiceToken ? { studio: { url: settings.voiceUrl.replace(/\/voice\/?$/, "/scenarios/turns"), token: settings.voiceToken } } : {}),
          // the Studio, another container, reaches a sandbox at this service's own host name
          host: "0.0.0.0",
          log: (line) => console.error(`[swg-gamemaster] ${line}`),
        }),
        newsNames: settings.newsNames,
        newsModel: newsUrlOf(settings) !== undefined,
        newsBridge: async () => game?.gm.bridgeView(),
        newsChanged: () => void game?.gm.syncNews(),
        // The login message on the News page: read from the game, set and cleared through the news tool as the operator, and its switch.
        login: {
          view: async () => (await game?.gm.loginView()) ?? { has: false, arc: false, missing: "This server has no game to ask." },
          ...(webActions
            ? {
                set: (text: string | undefined) => runTool(options, "news", text === undefined ? { action: "login_clear" } : { action: "login_set", text }, { id: `web-${++runs}`, client: "web", role: OPERATOR_ROLE, person: OPERATOR_ROLE }),
                arc: async (on: boolean) => void (await game?.gm.setLoginArc(on)),
              }
            : {}),
        },
        // The bridge's lease and its switch, and what the bridge left: the Setup page (#539, #540).
        ...(game
          ? {
              bridgeLease: {
                view: async () => (await game?.gm.leaseView()) ?? null,
                ...(webActions ? { set: async (on: boolean, why: string | undefined) => game?.gm.setLease(on, why, OPERATOR_ROLE) } : {}),
              },
              handback: async (player: string | undefined, from: number | undefined) => {
                if (!game) throw new Error("this server has no game to ask");
                const read = await game.gm.handbackView({ ...(player ? { player } : {}), ...(from !== undefined ? { from } : {}) });
                return player ? read : { ...read, cleans: game.gm.handbackCleans(), sweeps: game.gm.handbackSweeps() };
              },
              // the operator's acts (#566): only with SWG_MCP_WEB_ACTIONS, like the lease's switch; never an agent's tool
              ...(webActions
                ? {
                    handbackAct: async (action: "clean" | "resume", player: string | undefined) => {
                      if (!game) throw new Error("this server has no game to ask");
                      return game.gm.handbackAct({ action, ...(player ? { player } : {}) });
                    },
                  }
                : {}),
            }
          : {}),
        // The Resources page: the newest reading of the game's database, as aggregates. Hidden when there is none to show.
        resources: { on: async () => (await game?.resources.on()) ?? false, view: async () => ({ ...(await game?.resources.view()) }), classes: async () => (await game?.resources.classes()) ?? [] },
        // A theme that is out of force when a fact of the game is true reads the same reading the arcs' phases do (#486).
        resourceFacts: async () => game?.gm.arcFacts(),
        // The forms' selects of the game's names (#432): searched in the game's own tables, and one name checked with nothing saved.
        ...(game ? { catalog: { search: async (kind, text, limit) => (await game?.gm.lookup.search(kind, text, limit)) ?? { rows: [], more: false }, one: async (kind, id) => (await game?.gm.lookup.one(kind, id)) ?? { state: "unchecked" as const, why: "this server has no game to ask" } } } : {}),
        // The arc form's war regions: the rows of the game's own war score table.
        ...(game ? { warRegions: async () => (await game?.warRegions()) ?? [] } : {}),
        // Which zones are up; a game that is not configured answers that nothing is known.
        zones: async (fresh) => {
          if (!game) throw new Error("This server has no game to ask, so it is not known which zones are up. The switches are kept.");
          return game.gm.zones(fresh);
        },
        zonesChanged: () => void game?.gm.zonesChanged(),
        // The Names and Tells pages: there when this service reads the game's inbox itself.
        names:
          settings.tellIntake === "off"
            ? undefined
            : {
                intake: settings.tellIntake,
                chatName: settings.agentChatName,
                chatNames: settings.chatNames,
                actions: webActions,
                // A name's prompt starts as the mode its turns run as, and its tool lessons are for that mode's tools.
                modes: MODES.map((r) => ({ name: r.name, title: r.title, everyTool: r.tools === "all", inside: r.inside === true, forStaff: r.forStaff === true, ...(r.folded ? { folded: r.folded } : {}), prompt: r.prompt, tools: r.tools === "all" ? options.tools.map((t) => t.name) : [...r.tools], events: r.name === WAKES_MODE })),
                // A Game Master name may be set to start words only: its turns run as the narrator's role (#326).
                words: WORDS_ROLES,
              },
        // The Turns page: there with the Agents page. Stopping one is the operator's action.
        turns: settings.tellIntake === "off" ? undefined : { stop: webActions ? (n: number) => desk.stop(n, OPERATOR_ROLE) : undefined },
      })
    : undefined;
  // The runner's routes (/runner) come first; everything else is the web application's.
  const routes = async (req: Parameters<typeof runner>[0], res: Parameters<typeof runner>[1], path: string) => (await runner(req, res, path)) || (web ? web(req, res, path) : false);
  const http = await serveHttp(options, { port, host: env.SWG_MCP_HOST, token: readToken(env), roles, agent: agentOf, roleAgent, turn: (token) => desk.open(token), review: (token) => reviews.open(token), web: routes, keyed: [RUNNER_PATH], ...(web ? { reach: createReach({ allow: webAllow, proxies: webProxies, resolve: async (name) => (await lookup(name, { all: true })).map((a) => a.address), warn: (line) => console.error(`[swg-gamemaster] ${line}`) }) } : {}) });
  // Read the game's events into the store whether or not an agent is waiting for them.
  game?.startIntake(3000);
  // The tells players send to a name in game: kept and routed by the names table, whether or not an external host reads them too.
  createTellIntake({
    settings,
    store: () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings),
    exec: async (cmd, signal) => {
      if (!settings.serverContainer) throw new Error("serverContainer is not set");
      return docker.exec(settings.serverContainer, cmd, signal ? { signal } : undefined);
    },
    inspect: (name, signal) => (game ? game.gm.inspect({ player: name }, signal) : Promise.reject(new Error("no game"))),
    sendTell: (to, text, signal, from) => (game ? game.gm.sendTell(to, text, signal, from) : Promise.reject(new Error("no game"))),
    turns: desk,
    log: (message) => console.error(`[swg-gamemaster] ${message}`),
    // the ruleset as it stands, for every tell: what a player may ask for themselves, whether a name may be the team's
    // alone (#324), and the agents that are not told in game, answered with where they are (#510)
    rules: async () => tellRules(await rulesetNow(settings), MODES.filter((r) => r.forStaff).map((r) => r.name), externalAgents((mode) => MODES.some((r) => r.name === mode))),
  }).start(3000);
  // The clock of the arcs: a phase ends on time whether or not an agent is connected.
  let clockWarned = false;
  let resourcesWarned = false;
  let ticks = 0;
  // One minute's work at a time: a minute that comes while the last one still runs is skipped (a slow game or store
  // must not pile ticks up, each sending the same countdown bars and reads again).
  let ticking = false;
  const tick = () => {
    if (ticking) return;
    ticking = true;
    void minute().finally(() => {
      ticking = false;
    });
  };
  const minute = () =>
    sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings)
      .then(async (store) => {
        // An approval nobody decided in time is over, whether or not anyone looks.
        await approvals.sweep();
        // A ticket whose plan nobody decided in time goes back to verified: its agent reads that, and plans again or closes it.
        // It must not stop the arcs' clock: a ticket that cannot be moved now is looked at again in a minute, and whenever it is read.
        await tickets.sweep().catch((e: unknown) => console.error(`[swg-gamemaster] tickets: ${e instanceof Error ? e.message : String(e)}`));
        // Turns that waited or ran too long end; old ones are forgotten.
        await desk.sweep().catch((e: unknown) => console.error(`[swg-gamemaster] turns: ${e instanceof Error ? e.message : String(e)}`));
        // The arcs: what their schedules expire, the phases that end (a phase that ends on a fact of the game reads
        // the resource report's newest reading), what the schedules start and miss. Without a game nothing is
        // started by a schedule (nothing answers), and the rest runs as always.
        // Then the events: one whose time cannot come again (its end has passed, and it does not come back every
        // year) is ended, with a line in the activity (packages/core/when-clock.ts).
        if (game) return game.gm.clock();
        const arcs = await clockArcs(store, Date.now(), { budgetArc: capsHeld(await rulesetNow(settings)) ? settings.budgetArc : Number.POSITIVE_INFINITY, news: { names: settings.newsNames }, gameUp: async () => false });
        // the themes after the events they may be in force during: their turns, and their end (packages/core/themes.ts)
        return { ...arcs, lore: await endOver(store, Date.now()), themes: await clockThemes(store, Date.now()) };
      })
      .then(({ moves, schedule, lore, themes }) => {
        clockWarned = false;
        for (const m of moves) console.error(`[swg-gamemaster] arc: ${m.text}`);
        for (const m of schedule) console.error(`[swg-gamemaster] schedule: ${m.text}`);
        for (const m of lore) console.error(`[swg-gamemaster] lore: ${m.text}`);
        for (const m of themes) console.error(`[swg-gamemaster] theme: ${m.text}`);
        // A phase that just ended owes its rewards to whoever took part and is online now. Every ten
        // minutes the rest are looked at again: a login event that was missed must not cost a player.
        if (moves.length || ++ticks % 10 === 0) void game?.gm.payPending();
        // Which zones are up is asked every minute, whether or not anything waits: a zone that came up, went away or
        // was started again is told to the world changes, the news and the stories (packages/core/zones.ts).
        void game?.gm.zones(true);
        // What the world should hold is looked at every minute: a phase that just began or ended,
        // a game that came back up, a patrol's keeper that a planet's restart took.
        void game?.gm.syncWorld();
        // A holiday an approved event names runs while the event is in force, and is stopped when none is (holidays.ts).
        void game?.gm.syncHolidays().then((did) => did.forEach((line) => console.error(`[swg-gamemaster] holiday: ${line}`)));
        // An event that counts attendance opens while it is in force, and closes and pays when it ends (events.ts).
        void game?.gm.syncEvents().then((did) => did.forEach((line) => console.error(`[swg-gamemaster] event: ${line}`)));
        // The NewsNet terminals hold the edition in the game's memory: it is sent when it changed, and again after a restart.
        void game?.gm.syncNews();
        // bridge 10: the lease on each game server process, renewed every five minutes for fifteen; a planet that started
        // since is leased now, and while the game master is switched off in the game none is held (lease.ts, #539).
        void game?.lease.round();
        // While the News page's switch is on, a model writes each new rule-made headline again, for a person to publish.
        void game?.gm.rewriteNews();
        // A question nobody answered in its time is recorded as "no answer": the game says nothing when a player logs out.
        void game?.gm.sweepAsks();
        // A reward with a choice that nobody picked in its days lapses: nothing is paid, and its promise stops counting.
        void game?.gm.sweepChoices();
        void game?.gm.sweepEarned();
        // The login message follows the running arc's phase when the owner switched that on.
        void game?.gm.syncLogin();
      })
      .catch((e) => {
        if (!clockWarned) console.error(`[swg-gamemaster] the arcs' clock cannot run: ${e instanceof Error ? e.message : String(e)}`);
        clockWarned = true;
      })
      // The resource report: the game's database is read when the newest reading is older than resourceMinutes.
      // It never throws, and a database that cannot be read is said once, not every minute.
      .then(() => game?.resources.tick())
      // A rehearsal past its time is ended (#334).
      .then(() => game?.gm.rehearsalTick())
      // The weekly review, when a person switched it on: a run is queued for the Studio once a week.
      .then(() => reviews.weekly())
      .then(() => {
        const tried = game?.resources.lastTry();
        if (tried && !tried.ok && !resourcesWarned) console.error(`[swg-gamemaster] the resource report cannot be read (it is tried again every few minutes): ${tried.why}`);
        resourcesWarned = tried !== undefined && !tried.ok;
      })
      .catch(() => undefined);
  void tick();
  setInterval(() => void tick(), 60_000).unref();
  for (const line of webStartLines({ on: !!web, password: !!webPassword, declaredPrivate: webPrivate, actions: webActions, ...(webAllow ? { allow: webAllow.entries } : {}), proxies: webProxies })) console.error(`[swg-gamemaster] ${line}`);
  console.error(`[swg-gamemaster] listening on ${env.SWG_MCP_HOST ?? "0.0.0.0"}:${port}/mcp; developer (the main token, ${options.tools.length} tools)${roles.length ? `; other roles with a token: ${roles.map((r) => `${r.name} (${r.options.tools.length} tools)`).join(", ")}` : ""}`);
  // A graceful stop: one deadline from the signal. The news is cleared in the time it leaves, every
  // planet not cleared is logged, and the process exits by it whatever the game does (stop.ts).
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    // the lease's latch before any shutdown work: no renewal starts from now on (lease.ts)
    game?.lease.latch();
    const gm = game?.gm;
    const lease = game?.lease;
    void gracefulStop({
      waitMs: NEWS_CLEAR_WAIT_MS,
      ...(gm ? { clear: (signal: AbortSignal, deadline: number) => gm.clearNews(signal, deadline), bars: (signal: AbortSignal, deadline: number) => gm.closeBars(signal, deadline) } : {}),
      // bridge 10: the latch first, then the lease given up on every game server process and what it does not take back
      // given back (the weather, the war score, the login message), in the same deadline (#539)
      ...(lease ? { latch: () => lease.latch(), leaseOff: (signal: AbortSignal, deadline: number) => lease.offAll(signal, deadline) } : {}),
      ...(gm ? { giveBack: (signal: AbortSignal, deadline: number) => gm.giveBackAtStop(signal, deadline) } : {}),
      close: () => http.close(),
      log: (line) => console.error(`[swg-gamemaster] ${line}`),
      exit: (code) => process.exit(code),
    });
  };
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, stop);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
