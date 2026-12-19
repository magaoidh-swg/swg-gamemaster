// An agent's tools in the data API (#427): shown to a signed-in person, switched off with one click, switched
// back on only with the password asked again, never switched back on by an open deployment, recorded, and held
// under the Custom profile only. The roles are the swg-source driver's own; there is no game.
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { agentToolsPlan, agentToolsView, narrowed, saveAgentTools, toolsHeldOff } from "../core/agent-tools-now.ts";
import { serveHttp, type McpOptions } from "../core/mcp.ts";
import { modesView } from "../core/modes.ts";
import { rulesetPlan, rulesetView, saveRuleset } from "../core/ruleset-now.ts";
import { CUSTOM_BASE } from "../core/ruleset.fixture.ts";
import { sharedStore } from "../core/store.ts";
import { BOOK } from "../../drivers/swg-source/roles.ts";
import { openToolsRefusal } from "./again.ts";
import { createWeb } from "./api.ts";

const TOKEN = "t".repeat(32);
const PASSWORD = "correct horse battery";
const OPTIONS: McpOptions = { name: "test", version: "0.0.0", instructions: "", tools: [] };
/** Every tool the agents of this driver name, as a server that has them all. */
const TOOLS = [...new Set(narrowed(BOOK).flatMap((r) => r.tools as readonly string[]))].map((name) => ({ name, description: `What ${name} does.\nAnd how.` }));
const json = (r: Response): Promise<any> => r.json();
const closers: Array<() => Promise<unknown> | unknown> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

async function start(o: { password?: string; declaredPrivate?: boolean; actions?: boolean; ruleset?: "official" | "personal" | "testing" | "custom" } = {}) {
  const ruleset = o.ruleset ?? "custom";
  const settings = { approvalPolicy: {}, testCharacters: [], protectedCharacters: [], ruleset, ...(ruleset === "custom" ? { rules: CUSTOM_BASE } : {}) };
  const store = await sharedStore({}, settings);
  let at = 0;
  const now = () => `2026-12-18T10:0${at++}:00.000Z`;
  const web = createWeb({
    ...(o.password ? { password: o.password } : {}),
    ...(o.declaredPrivate ? { declaredPrivate: true } : {}),
    store: async () => store,
    info: async () => ({}),
    modes: { list: () => modesView(BOOK, settings, {}, TOOLS.map((t) => t.name)) },
    ruleset: { view: () => rulesetView(settings), plan: (change) => rulesetPlan(settings, change), save: (change) => saveRuleset(settings, change, "operator", now()) },
    agentTools: {
      view: () => agentToolsView(BOOK, settings, TOOLS),
      plan: (mode, change) => agentToolsPlan(BOOK, settings, mode, change),
      heldOff: () => toolsHeldOff(BOOK, settings),
      ...(o.actions === false ? {} : { save: (mode, change) => saveAgentTools(BOOK, settings, mode, change, "operator", now(), TOOLS) }),
    },
  });
  const http = await serveHttp(OPTIONS, { port: 0, host: "127.0.0.1", token: TOKEN, web });
  closers.push(() => new Promise((r) => http.close(r)));
  closers.push(() => store.close());
  const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  let cookie = "";
  if (o.password) {
    const r = await fetch(`${base}/api/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: o.password }) });
    cookie = (r.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  }
  const get = async (path = "/api/agent-tools") => json(await fetch(base + path, { headers: { cookie } }));
  const post = (path: string, body: unknown) => fetch(base + path, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(body) });
  const tools = (mode: string, body: unknown) => post(`/api/agent-tools/${mode}`, body);
  const agent = async (mode: string) => (await get()).agents.find((a: { mode: string }) => a.mode === mode);
  const off = async (mode: string) => (await get("/api/modes")).modes.find((m: { name: string }) => m.name === mode).toolsOff;
  return { store, get, post, tools, agent, off, base };
}

const total = (mode: string) => (narrowed(BOOK).find((r) => r.name === mode)?.tools.length ?? 0) as number;

describe("an agent's tools in the data API", () => {
  it("shows each agent of this server with its tools under the service's headings, and what cannot be switched off with why", async () => {
    const { get, base } = await start({ password: PASSWORD });
    expect((await fetch(`${base}/api/agent-tools`)).status).toBe(401);
    const view = await get();
    expect(view).toMatchObject({ actions: true, open: false, access: "password", held: true, profile: "Custom", kept: 0 });
    expect(view.agents.map((a: { mode: string; title: string; total: number; off: number }) => [a.mode, a.title, a.total, a.off])).toEqual([
      ["qa", "Tester", total("qa"), 0],
      ["support", "Support", total("support"), 0],
      ["gamemaster", "Game master", total("gamemaster"), 0],
      ["author", "Writer", total("author"), 0],
    ]);
    const support = view.agents[1].tools;
    expect(support.find((t: { name: string }) => t.name === "grant")).toEqual({ name: "grant", about: "What grant does.", group: "gifts", on: true, only: { arg: "kind", values: ["static_item", "template"] } });
    expect(support.filter((t: { locked?: string }) => t.locked).map((t: { name: string; locked: string }) => [t.name, t.locked])).toEqual([
      ["ticket", "It changes the game only through a ticket: without this tool it can fix nothing."],
      ["tell", "Its own words to a player: without this tool it cannot write to the player it is helping."],
    ]);
    // every heading the page draws is one the service names, in its order
    const headings = view.groups.map((g: { id: string }) => g.id);
    for (const a of view.agents) for (const t of a.tools) expect(headings, `${a.mode}: ${t.name}`).toContain(t.group);
    expect(view.groups[0]).toEqual({ id: "reads", title: "Reads" });
  });

  it("switches a tool off with no password asked, holds it from then on, and records who and when", async () => {
    const { tools, store, agent, off } = await start({ password: PASSWORD });
    const r = await tools("support", { off: ["grant", "logs"] });
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body).toMatchObject({ actions: true, held: true, kept: 2, line: `Support: switched off logs, grant. It has ${total("support") - 2} of ${total("support")} tools` });
    expect(await agent("support")).toMatchObject({ off: 2, by: "operator", at: "2026-12-18T10:00:00.000Z" });
    expect((await store.settings())["agent.tools.off.support"]).toMatchObject({ value: '["logs","grant"]', by: "operator" });
    // the Agents page reads it with the agent's other settings
    expect(await off("support")).toEqual(["logs", "grant"]);
    expect(await off("gamemaster")).toEqual([]);
    const [call] = await store.calls({ tool: "agent_tools" });
    expect(call).toMatchObject({ role: "operator", client: "web", args: '{"agent":"support","off":["logs","grant"]}', result: body.line, isError: false });
  });

  it("switches a tool back on only with the password given again", async () => {
    const { tools, store, off } = await start({ password: PASSWORD });
    expect((await tools("support", { off: ["grant", "logs"] })).status).toBe(200);
    const asked = await tools("support", { on: ["grant"] });
    expect(asked.status).toBe(403);
    expect(await json(asked)).toEqual({ error: "Type the web application's password again to switch grant back on for Support.", again: true });
    expect((await tools("support", { on: ["grant"], password: "wrong horse battery" })).status).toBe(403);
    // one change that switches one off and another on gives a tool back: it asks too, and saves neither half
    expect((await tools("support", { on: ["grant"], off: ["journal"] })).status).toBe(403);
    expect(await off("support")).toEqual(["logs", "grant"]);
    const done = await tools("support", { on: ["grant"], password: PASSWORD });
    expect(done.status).toBe(200);
    expect((await json(done)).line).toBe(`Support: switched on grant. It has ${total("support") - 1} of ${total("support")} tools`);
    expect(await off("support")).toEqual(["logs"]);
    const [call] = await store.calls({ tool: "agent_tools" });
    expect(call).toMatchObject({ args: '{"agent":"support","on":["grant"]}' });
    expect(call?.args).not.toContain("password");
  });

  it("never gives a tool outside the role, never takes what must stay, and knows no agent without a choice", async () => {
    const { tools, store } = await start({ password: PASSWORD });
    const said = async (mode: string, body: unknown) => {
      const r = await tools(mode, body);
      return [r.status, (await json(r)).error];
    };
    expect(await said("support", { on: ["sql"], password: PASSWORD })).toEqual([400, expect.stringMatching(/^sql is not among the tools of Support: a tool outside an agent's role is never given here, and there is nothing of it to switch off\. Its tools are /)]);
    expect(await said("support", { off: ["eval"] })).toEqual([400, expect.stringMatching(/^eval is not among the tools of Support/)]);
    expect(await said("support", { off: ["ticket"] })).toEqual([400, "ticket cannot be switched off for Support. It changes the game only through a ticket: without this tool it can fix nothing."]);
    expect(await said("support", { off: ["tell"] })).toEqual([400, expect.stringMatching(/^tell cannot be switched off for Support\. Its own words to a player/)]);
    expect(await said("support", { off: "grant" })).toEqual([400, 'off is a list of tool names, such as ["grant"].']);
    expect(await said("support", {})).toEqual([400, "Nothing to change: name the tools to switch on or off."]);
    for (const mode of ["developer", "narrator", "reviewer", "nobody"]) expect(await said(mode, { off: ["guide"] })).toEqual([404, `This server has no agent ${mode} whose tools are chosen one by one.`]);
    expect(Object.keys(await store.settings()).filter((k) => k.startsWith("agent.tools"))).toEqual([]);
    expect(await store.calls({ tool: "agent_tools" })).toEqual([]);
  });

  it("on an open deployment switches off, and refuses to switch back on with what to set instead", async () => {
    const { tools, off, get } = await start({});
    expect(await get()).toMatchObject({ actions: true, open: true, access: "open" });
    expect((await tools("gamemaster", { off: ["grant"] })).status).toBe(200);
    const r = await tools("gamemaster", { on: ["grant"] });
    expect(r.status).toBe(403);
    expect(await json(r)).toEqual({ error: openToolsRefusal("gamemaster", ["grant"]), open: true });
    expect(openToolsRefusal("gamemaster", ["grant"])).toBe(
      'This web application has no password, so it never switches a tool back on for the Game Master (grant): it would give an agent back what a person took from it. The person who runs this application sets SWG_MCP_RULESET to a profile other than custom (every agent then has its whole list) and takes back what was saved here with "Use the configuration", or set SWG_MCP_WEB_PASSWORD in this application\'s configuration, and this page asks for it (or SWG_MCP_WEB=private, only when nobody but the owner can reach this page).',
    );
    expect(await off("gamemaster")).toEqual(["grant"]);
  });

  it("declared private switches a tool back on with no password", async () => {
    const { tools, off } = await start({ declaredPrivate: true });
    expect((await tools("gamemaster", { off: ["world", "scene"] })).status).toBe(200);
    expect((await tools("gamemaster", { on: ["world"] })).status).toBe(200);
    expect(await off("gamemaster")).toEqual(["scene"]);
  });

  it("with the operator's actions off, shows the choice and saves none", async () => {
    const { tools, get } = await start({ password: PASSWORD, actions: false });
    expect(await get()).toMatchObject({ actions: false, held: true });
    const r = await tools("support", { off: ["grant"] });
    expect([r.status, (await json(r)).error]).toEqual([403, "this server does not let the web application change an agent's tools (SWG_MCP_WEB_ACTIONS)"]);
  });

  it("under a profile other than Custom saves nothing, keeps the rows and reads none of them", async () => {
    const { tools, store, get, off } = await start({ password: PASSWORD, ruleset: "testing" });
    const r = await tools("support", { off: ["grant"] });
    expect([r.status, (await json(r)).error]).toEqual([400, "An agent's tools are chosen one by one under Custom only: Testing gives every agent its whole list. Choose Custom first."]);
    // rows from a time under Custom: kept, counted for the page, and not held
    await store.setSetting("agent.tools.off.support", '["grant"]', "operator", "2026-12-17T09:00:00.000Z");
    expect(await get()).toMatchObject({ held: false, profile: "Testing", kept: 1 });
    expect(await off("support")).toEqual([]);
  });

  it("leaving Custom while a tool is switched off gives it back, so it asks for the password; the rows are kept and come back with Custom", async () => {
    const { tools, post, store, get, off } = await start({ password: PASSWORD });
    expect((await tools("support", { off: ["grant"] })).status).toBe(200);
    expect((await tools("author", { off: ["draft"] })).status).toBe(200);
    // Official tightens every switch of this server, and gives two agents their whole list back
    const asked = await post("/api/ruleset", { ruleset: "official" });
    expect([asked.status, (await json(asked)).error]).toEqual([403, "Type the web application's password again to loosen this server's ruleset (the tools switched off for Support and Writer, back on)."]);
    expect((await store.settings()).ruleset).toBeUndefined();
    expect((await post("/api/ruleset", { ruleset: "official", password: PASSWORD })).status).toBe(200);
    expect(await get()).toMatchObject({ held: false, profile: "Official", kept: 2 });
    expect(await off("support")).toEqual([]);
    expect((await store.settings())["agent.tools.off.support"]?.value).toBe('["grant"]');
    // back to Custom, as Official's switches stand: nothing is loosened, and the choice holds again
    expect((await post("/api/ruleset", { ruleset: "custom" })).status).toBe(200);
    expect(await get()).toMatchObject({ held: true, kept: 2 });
    expect(await off("support")).toEqual(["grant"]);
    // with nothing switched off, leaving Custom for a stricter profile asks nothing
    expect((await tools("support", { on: ["grant"], password: PASSWORD })).status).toBe(200);
    expect((await tools("author", { on: ["draft"], password: PASSWORD })).status).toBe(200);
    expect((await post("/api/ruleset", { ruleset: "official" })).status).toBe(200);
  });

  it("on an open deployment, a profile that would give tools back is refused; the configuration's is taken back with no password", async () => {
    const { tools, post, off, get } = await start({ ruleset: "personal" });
    // An open deployment can carry Personal's switch values over to Custom.
    expect((await post("/api/ruleset", { ruleset: "custom" })).status).toBe(200);
    expect((await tools("support", { off: ["grant"] })).status).toBe(200);
    const r = await post("/api/ruleset", { ruleset: "official" });
    expect(r.status).toBe(403);
    expect((await json(r)).error).toMatch(/^This web application has no password, so it never loosens the server's ruleset \(the tools switched off for Support, back on\)/);
    expect(await off("support")).toEqual(["grant"]);
    // "Use the configuration" is what the person who runs the application set: never asked, as for the switches
    expect((await post("/api/ruleset", { ruleset: null })).status).toBe(200);
    expect(await get()).toMatchObject({ held: false, profile: "Personal", kept: 1 });
    expect(await off("support")).toEqual([]);
  });
});
