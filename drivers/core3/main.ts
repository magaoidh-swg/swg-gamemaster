/**
 * The MCP server for one Core3 (SWGEmu, Pre-CU) game server.
 *
 *   bun core3-mcp.mjs            Streamable HTTP on SWG_MCP_PORT, bearer token required
 *   bun core3-mcp.mjs --stdio    stdio, for a client on the same machine
 *
 * Settings: the JSON file named by SWG_MCP_CONFIG (the keys of resolveSettings
 * in tools.ts: container names, the console command, the script and backup
 * directories, protectedCharacters), with SWG_MCP_SERVER_CONTAINER and
 * SWG_MCP_DATABASE_CONTAINER on top. Token: SWG_MCP_TOKEN, or the file
 * SWG_MCP_TOKEN_FILE.
 *
 * The activity log and the web application's data API are the service's, as with every driver:
 * the store is SWG_MCP_DATABASE_URL (PostgreSQL), or stories.db under SWG_MCP_STATE_DIR, or kept
 * in memory; the data API is switched on with SWG_MCP_WEB or SWG_MCP_WEB_PASSWORD
 * (packages/web/api.ts). The web application shows what this driver's tools make possible.
 */
import { reconcileSessionRuleset, rulesetNow, rulesetPlan, rulesetView, saveRuleset } from "../../packages/core/ruleset-now.js";
import { agentToolsPlan, agentToolsView, saveAgentTools, toolsHeldOff } from "../../packages/core/agent-tools-now.js";
import { unknownRulesetNote, unknownSavedRulesetNote } from "../../packages/core/ruleset.js";
import { tellRules } from "../../packages/core/route.js";
import { readFileSync } from "node:fs";
import { createAgents, externalAgents, offText } from "../../packages/core/agents.js";
import { BUDGET_DEFAULTS } from "../../packages/core/budget.js";
import { callLog } from "../../packages/core/calllog.js";
import { withModeApprovals } from "../../packages/core/mode-approvals.js";
import { loosens, modesView, roleContext, saveMode, testListChange } from "../../packages/core/modes.js";
import { hostKeyVariable, type RoleContext } from "../../packages/core/roles.js";
import { teamCheck } from "../../packages/core/tells.js";
import { webStartLines } from "../../packages/web/again.js";
import { createReach } from "../../packages/core/reach.js";
import { lookup } from "node:dns/promises";
import { holds, insideModes, OPERATOR_ROLE, roleTokensIn, tokenVariable } from "../../packages/core/roles.js";
import { createTurnDesk, RUNNER_PATH, runnerRoutes, studioJobs } from "../../packages/core/desk.js";
import { runnerKeyOf } from "../../packages/core/runner-key.js";
import { createChatClient } from "./chat.js";
import { CORE3_EVENT_KINDS } from "./events.js";
import { waitsFor } from "./held.js";
import { createCore3Intake } from "./intake.js";
import { BOOK, CORE3_RULESET_NOTE, DEVELOPER, MODES, onlyLooks, roleOptions } from "./roles.js";
import { guidePrompts, guideResources, guideTool } from "../../packages/core/guides.js";
import { runTool, serveHttp, serveStdio, type McpOptions } from "../../packages/core/mcp.js";
import { sharedStore, waitForStore } from "../../packages/core/store.js";
import { createWeb, webEnv } from "../../packages/web/api.js";
import { createDockerClient } from "../../packages/docker-engine/docker.js";
import { GUIDES, SYSTEM_PROMPT } from "./guides.generated.js";
import { instructions } from "./instructions.js";
import { createServer, REQUIRED_KEYS } from "./server.js";
import { createTools, OPERATOR_BLOCKED, resolveSettings, withDocs } from "./tools.js";

/** The repository's version (package.json); tests/version.test.ts holds them together. */
export const VERSION = "0.59.0";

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
  return config;
}

/** A secret from a variable, or from the file named by <variable>_FILE. */
function readSecret(env: NodeJS.ProcessEnv, key: string): string | undefined {
  if (env[key]?.trim()) return env[key]?.trim();
  const file = env[`${key}_FILE`];
  if (!file) return undefined;
  try {
    return readFileSync(file, "utf8").trim();
  } catch (e) {
    return fail(`cannot read ${key}_FILE: ${e instanceof Error ? e.message : String(e)}`);
  }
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
  // Where the activity log, the approvals, the agents and the gifts are kept. Neither set: in memory, and gone with the process.
  const config = readConfig(env);
  if (env.SWG_MCP_DATABASE_URL?.trim()) config.databaseUrl = env.SWG_MCP_DATABASE_URL.trim();
  // the ruleset until a person saves one on the Rules page (packages/core/ruleset.ts)
  if (env.SWG_MCP_RULESET?.trim()) config.ruleset = env.SWG_MCP_RULESET.trim();
  // a value that names no profile is said in the log, and Official stands until a person chooses one (#511)
  const unknown = unknownRulesetNote(config.ruleset);
  if (unknown) console.error(`[swg-gamemaster] ${unknown}`);
  if (env.SWG_MCP_STATE_DIR) config.storyFile = `${env.SWG_MCP_STATE_DIR.replace(/\/+$/, "")}/stories.db`;
  const settings = resolveSettings(config);
  const unset = Object.keys(REQUIRED_KEYS).filter((key) => settings[key as keyof typeof REQUIRED_KEYS] === undefined);
  const docker = createDockerClient({ socketPath: settings.socketPath, timeoutMs: settings.requestTimeoutMs });
  // One store for everything this service keeps: the settings object is its key when it is kept in memory.
  const store = () => sharedStore({ databaseUrl: settings.databaseUrl, file: settings.storyFile }, settings);
  const plain: McpOptions = {
    name: "swg-gamemaster (core3)",
    version: VERSION,
    // The main token is the developer's, as with every driver: its calls are recorded under that role.
    role: DEVELOPER.name,
    instructions: instructions(settings),
    tools: [...createTools(settings, docker), withDocs(guideTool("guide", GUIDES))],
    resources: guideResources(GUIDES, SYSTEM_PROMPT),
    prompts: guidePrompts(SYSTEM_PROMPT, "Core3 (SWGEmu, Pre-CU)"),
    // The activity log: every call an agent or the operator makes.
    onCall: callLog(settings),
  };
  // A risky call is parked in the store and run when a person approves it (packages/core/mode-approvals.ts), in place of
  // an argument that said the owner agreed. The modes are this driver's (roles.ts): the developer and staff.
  // who is on the team, for the Rules that decide by who a call touches (#510): the admin level the game reports
  const context: RoleContext = { ...roleContext(settings), team: teamCheck(async (player, signal) => {
    const level = await game.adminLevel(player, signal);
    return level === undefined ? undefined : level > 0;
  }) };
  const { options, approvals, whenDecided } = withModeApprovals(BOOK, plain, settings, { context });
  const views = new Map<string, McpOptions>([[DEVELOPER.name, options]]);
  const viewOf = (name: string): McpOptions | undefined => {
    const role = MODES.find((r) => r.name === name);
    if (role && !views.has(name)) views.set(name, roleOptions(options, role, context));
    return views.get(name);
  };
  // A role's token of the configuration (SWG_MCP_TOKEN_STAFF): its mode's view. The staff mode acts only in a turn of the runner.
  const tokens: Record<string, { as?: string }> = { [DEVELOPER.name]: {} };
  const found = roleTokensIn(BOOK, (name) => readRoleToken(env, name));
  const roles = found.tokens.map(({ role, token }) => {
    tokens[role.name] = {};
    return { name: role.name, token, options: viewOf(role.name)! };
  });
  // An agent's own key (made on the Agents page) opens the view of the agent's mode, and names the agent in every record.
  const agents = createAgents({ store, role: (name) => MODES.some((r) => r.name === name) });
  const agentOf = async (token: string) => {
    const agent = await agents.find(token);
    if (agent?.off) return { refused: offText(agent.name) };
    const view = agent ? viewOf(agent.role) : undefined;
    return agent && view ? { agent: { id: agent.id, name: agent.name }, options: view } : undefined;
  };
  const roleAgent = async (role: string) => {
    const agent = await agents.ofMode(role);
    if (!agent) return undefined;
    return agent.off ? { refused: offText(agent.name) } : { agent: { id: agent.id, name: agent.name } };
  };
  const startupStore = await waitForStore(store);
  console.error(`[swg-gamemaster] store: ${startupStore.kind} (${startupStore.where})`);
  const unknownSaved = unknownSavedRulesetNote(await startupStore.settings(), settings);
  if (unknownSaved) console.error(`[swg-gamemaster] ${unknownSaved}`);
  await reconcileSessionRuleset(startupStore, settings);
  // A call a person approved that was still running when the service stopped: it is not run again.
  const interrupted = await approvals.recover();
  if (interrupted) console.error(`[swg-gamemaster] approvals: ${interrupted} approved call(s) were running when the service stopped; they are marked failed and are not run again`);
  await agents.define();
  // stdout belongs to the protocol in stdio mode: log to stderr only
  console.error(
    `[swg-gamemaster] core3 ${VERSION}: ${options.tools.length} tools, server=${settings.serverContainer ?? "-"} database=${settings.databaseContainer ?? "-"}` +
      (unset.length ? `; not set: ${unset.join(", ")} (tools that need them refuse)` : ""),
  );
  if (process.argv.includes("--stdio")) {
    await serveStdio(options);
    return;
  }
  const port = Number(env.SWG_MCP_PORT ?? 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail("SWG_MCP_PORT must be a port number");
  // The game's agent chat (chat.ts): the REST inbox the staff's tells and mail reach, and the reply that answers them.
  const chatToken = readSecret(env, "SWG_MCP_CHAT_TOKEN");
  const chat = settings.chatUrl && chatToken
    ? createChatClient({ baseUrl: settings.chatUrl, token: chatToken, ...(settings.chatCaFile ? { ca: readFileSync(settings.chatCaFile) } : {}), insecureSkipVerify: settings.chatInsecure })
    : undefined;
  // The runner's turns (packages/core/desk.ts), as for every driver: queued from staff's tells, opened to /mcp by a token made
  // for each, ended by the runner, a person or a limit. Only the staff mode may run inside (roles.ts).
  const desk = createTurnDesk({
    store,
    agentOf: (mode) => agents.ofMode(mode),
    view: (mode) => (insideModes(BOOK).includes(mode) ? viewOf(mode) : undefined),
    looks: onlyLooks,
    prompt: (mode) => MODES.find((r) => r.name === mode)?.prompt ?? "",
    // Core3 answers from its one agent name: the reply endpoint sends tells from it, and says when the player is offline.
    sendTell: (_from, to, text) => (chat ? chat.reply({ to, text }) : Promise.reject(new Error("the game's chat is not set (chatUrl and SWG_MCP_CHAT_TOKEN)"))),
    log: (message) => console.error(`[swg-gamemaster] turns: ${message}`),
  });
  // A person's decision on a call a turn asked for wakes that turn's lane, to tell the asker the outcome.
  whenDecided((a) => desk.decided(a));
  const interruptedTurns = await desk.recover().catch(() => 0);
  if (interruptedTurns) console.error(`[swg-gamemaster] turns: ${interruptedTurns} turn(s) were running when the service stopped; they are marked interrupted and are not run again`);
  // The Studio's runner signs in with its own key (SWG_MCP_RUNNER_KEY), or the author token while none is set, as on every driver.
  const runnerKey = runnerKeyOf(env, readRoleToken(env, "author"), (file) => readFileSync(file, "utf8"));
  if (runnerKey.warning) console.error(`[swg-gamemaster] ${runnerKey.warning}`);
  const runner = runnerRoutes(desk, runnerKey.key, { sessions: store, jobs: studioJobs({ modes: MODES.map((m) => m.name), voice: false, news: false }) });
  // Switching an agent off also ends the turns it runs, and those that wait for it.
  const setAgentOn = async (id: string, on: boolean) => {
    const agent = await agents.setOn(id, on, OPERATOR_ROLE);
    if (!on && agent.defined) await desk.stopAll(OPERATOR_ROLE, `its agent ${agent.name} was switched off`, agent.role).catch(() => 0);
    return agent;
  };
  // Every minute: an approval nobody decided in time is over; turns that waited or ran too long end.
  setInterval(() => {
    void approvals.sweep().catch(() => undefined);
    void desk.sweep().catch((e: unknown) => console.error(`[swg-gamemaster] turns: ${e instanceof Error ? e.message : String(e)}`));
  }, 60_000).unref();
  // The web application: the same data API as every driver. What it shows is what these tools make possible.
  const { on: webOn, password: webPassword, declaredPrivate: webPrivate, actions: webActions, allow: webAllow, proxies: webProxies } = webEnv(env, (file) => readFileSync(file, "utf8"));
  const game = createServer(settings, docker);
  let runs = 0;
  const web = webOn
    ? createWeb({
        driver: "core3",
        password: webPassword,
        declaredPrivate: webPrivate,
        ...(webAllow ? { allow: webAllow.entries } : {}),
        store,
        info: async () => ({
          version: VERSION,
          driver: "core3",
          tools: options.tools.length,
          roles: roles.map((r) => r.name),
          online: settings.serverContainer && settings.onlineFile ? await game.online().catch((e: unknown) => `unavailable: ${e instanceof Error ? e.message : String(e)}`) : undefined,
        }),
        tools: () => options.tools.map((t) => ({ name: t.name, label: t.label, description: t.description, parameters: t.parameters, roles: MODES.filter((r) => holds(r, t.name)).map((r) => r.name), blocked: OPERATOR_BLOCKED[t.name] })),
        // The operator is a person: what would wait for one runs at once, recorded as approved by them.
        runTool: webActions ? (name, args, signal) => runTool(options, name, args, { id: `web-${++runs}`, client: "web", role: OPERATOR_ROLE, person: OPERATOR_ROLE, signal }) : undefined,
        approvals: webActions ? { approve: (id) => approvals.approve(id, OPERATOR_ROLE), refuse: (id, why) => approvals.refuse(id, OPERATOR_ROLE, why) } : undefined,
        budgets: () => ({ characterDay: settings.budgetCharacterDay, agentDay: settings.budgetAgentDay, arc: BUDGET_DEFAULTS.arc }),
        // What waits for a person and what does not, for the Approvals page: the declared lists, with this server's tools and numbers (#428).
        waits: (capped) => waitsFor(options.tools.map((t) => t.name), settings, capped),
        // The Agents page: each mode with its tools, limits and policy. Saving is one of the operator's actions.
        modes: {
          list: async () => modesView(BOOK, settings, tokens, options.tools.map((t) => t.name), await agents.list().catch(() => [])),
          save: webActions ? (role, change) => saveMode(BOOK, settings, role, change, OPERATOR_ROLE, new Date().toISOString()) : undefined,
          loosens: (role, policy) => loosens(BOOK, role, policy),
          testChange: (next) => testListChange(settings, next),
        },
        // The Rules page: the server's ruleset (#322). Saving it is one of the operator's actions; loosening it asks for the password again.
        ruleset: { view: () => rulesetView(settings, [CORE3_RULESET_NOTE]), plan: (change) => rulesetPlan(settings, change), ...(webActions ? { save: (change) => saveRuleset(settings, change, OPERATOR_ROLE, new Date().toISOString(), [CORE3_RULESET_NOTE]) } : {}) },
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
          fixed: () => Object.keys(tokens).map((role) => ({ role, variable: tokenVariable(role) })),
          asksAgain: (role) => hostKeyVariable(BOOK, OPERATOR_BLOCKED, role),
          ...(webActions ? { connect: agents.connect, disconnect: agents.disconnect, setOn: setAgentOn, withdraw: agents.withdraw } : {}),
        },
        // The Names and Turns pages: there when this service reads the game's inbox itself.
        names:
          settings.tellIntake === "off"
            ? undefined
            : {
                intake: settings.tellIntake,
                chatName: settings.agentChatName,
                chatNames: [settings.agentChatName],
                actions: webActions,
                modes: MODES.map((r) => ({ name: r.name, title: r.title, everyTool: r.tools === "all", inside: r.inside === true, forStaff: r.forStaff === true, prompt: r.prompt, tools: r.tools === "all" ? options.tools.map((t) => t.name) : [...r.tools], events: r.inside === true })),
                // the game's events a name answered here may choose (issue #264)
                eventKinds: CORE3_EVENT_KINDS.map((k) => ({ kind: k.kind, label: k.label, means: k.means })),
              },
        turns: settings.tellIntake === "off" ? undefined : { stop: webActions ? (n: number) => desk.stop(n, OPERATOR_ROLE) : undefined },
      })
    : undefined;
  // The runner's routes (/runner) come first; everything else is the web application's.
  const routes = async (req: Parameters<typeof runner>[0], res: Parameters<typeof runner>[1], path: string) => (await runner(req, res, path)) || (web ? web(req, res, path) : false);
  const http = await serveHttp(options, { port, host: env.SWG_MCP_HOST, token: readToken(env), roles, agent: agentOf, roleAgent, turn: (token) => desk.open(token), web: routes, keyed: [RUNNER_PATH], ...(web ? { reach: createReach({ allow: webAllow, proxies: webProxies, resolve: async (name) => (await lookup(name, { all: true })).map((a) => a.address), warn: (line) => console.error(`[swg-gamemaster] ${line}`) }) } : {}) });
  // The staff's tells and mail to the agent's name: kept, routed by the names table, and answered here when the name is.
  if (settings.tellIntake !== "off") {
    if (!chat) console.error("[swg-gamemaster] tellIntake is on, but the game's chat is not set (chatUrl and SWG_MCP_CHAT_TOKEN): the inbox is not read");
    else {
      createCore3Intake({
        settings,
        store,
        chat,
        turns: desk,
        adminLevel: (name, signal) => game.adminLevel(name, signal),
        log: (message) => console.error(`[swg-gamemaster] ${message}`),
        // the ruleset as it stands, for every tell and event: what a player may ask for themselves, whether a name may be the
        // team's alone (#324), and the agents that are not told in game, answered with where they are (#510)
        rules: async () => tellRules(await rulesetNow(settings), MODES.filter((r) => r.forStaff).map((r) => r.name), externalAgents((mode) => MODES.some((r) => r.name === mode))),
      }).start();
      console.error(`[swg-gamemaster] reading the game's agent inbox (${settings.tellIntake}): another reader of the same inbox would lose messages`);
    }
  }
  for (const line of webStartLines({ on: !!web, password: !!webPassword, declaredPrivate: webPrivate, actions: webActions, ...(webAllow ? { allow: webAllow.entries } : {}), proxies: webProxies })) console.error(`[swg-gamemaster] ${line}`);
  console.error(`[swg-gamemaster] listening on ${env.SWG_MCP_HOST ?? "0.0.0.0"}:${port}/mcp`);
  for (const sig of ["SIGTERM", "SIGINT"] as const) process.on(sig, () => http.close(() => process.exit(0)));
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
