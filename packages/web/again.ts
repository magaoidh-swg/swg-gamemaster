/**
 * The controls of the web application that ask for its password again (#277): what an open
 * deployment (no password, `SWG_MCP_WEB=open`) is told instead, and how the person who runs the
 * service does the same thing without a page.
 *
 * Each of these makes the service as open as a shell on the host, or lets something act with
 * nobody asked, or changes what every turn reads or which program answers it:
 *
 * - a connection key for a mode that holds every tool or one the web application never runs
 *   (`OPERATOR_BLOCKED`: code in the game, QA commands, a restart): the developer and QA modes;
 * - a mode's approval policy set to "nobody is asked" (`none`) or "acts alone" (`autonomous`);
 * - a prompt version made live;
 * - the server's ruleset loosened: a looser profile chosen (Personal, Testing), or a switch of Custom moved toward its loosest value (#322, #426, #511);
 * - a tool switched back on for an agent under Custom (#427), and a profile chosen that gives tools back;
 * - under a ruleset that holds them (#323): a test character added, and a grant by hand approved;
 * - a provider's key or address saved on the Settings page (the Studio asks through `/api/again`);
 * - the audit report shown (#333): it names the team's accounts and characters.
 *
 * With a password the request carries it again (`password` in its body), whatever the session.
 * Without one the request is refused with the sentence below, unless the person who runs the
 * service declared that only the owner can reach the web application (`SWG_MCP_WEB=private`,
 * #386): then it goes on, sent as JSON from the page (a browser sends JSON to another origin only
 * after a preflight the service never answers, so another web site cannot send it). No I/O here.
 */

import { agentNamed } from "../../apps/web/src/lib/team.js";

export { agentNamed };

/**
 * How the web application is reached (#386): behind a password; declared private (no password, and
 * the person who runs the service said only the owner can reach it); or open (no password, and
 * anyone who reaches it might be anyone). Set only in the service's environment.
 */
export type WebAccess = "password" | "private" | "open";

export const accessOf = (password: string | undefined, declaredPrivate: boolean): WebAccess => (password !== undefined ? "password" : declaredPrivate ? "private" : "open");

/** The answer to a control asked for under `private` by a request that is not JSON: another web site's, or not this page's. */
export const PRIVATE_NOT_JSON = "This web application is declared private, so this is done only from its own page: the request must be sent as JSON (content-type application/json). A request another web site makes in your browser cannot be.";

/** The answer's body when a control asks for the password again; `open`: the deployment has none, and the control is refused. */
export interface AgainRefusal {
  error: string;
  again?: true;
  open?: true;
}

const SET_PASSWORD = "or set SWG_MCP_WEB_PASSWORD in this application's configuration, and this page asks for it (or SWG_MCP_WEB=private, only when nobody but the owner can reach this page)";

/** The pages' word for a role in a refusal (as roleWord in apps/web/src/lib/team.ts): "the Game Master", "the Tester key". */
/** A connection key that opens the game to whoever holds it, on a deployment with no password. */
export const openKeyRefusal = (agent: string, variable: string): string =>
  `This web application has no password, so it never makes a key for ${agent}: whoever holds that key acts on the game through this application. The person who runs this application sets it in its configuration (${variable}), ${SET_PASSWORD}.`;

/** A mode's policy that lets it act with nobody asked, on a deployment with no password. */
export const openPolicyRefusal = (mode: string): string =>
  `This web application has no password, so it never lets ${agentNamed(mode)} act with nobody asked. The person who runs this application sets approvalPolicy for ${mode} in its settings file, ${SET_PASSWORD}.`;

/** The ruleset loosened, on a deployment with no password: what to set instead. */
export const openRulesetRefusal = (switches: readonly string[]): string =>
  `This web application has no password, so it never loosens the server's ruleset (${switches.join("; ")}): it could let any player ask an agent for things. The person who runs this application sets SWG_MCP_RULESET (official, personal, testing or custom) and, under custom, rules in the settings file, then takes back what was saved here with "Use the configuration", ${SET_PASSWORD}.`;

/**
 * A tool switched back on for an agent (#427), on a deployment with no password: what to set instead. Switching one
 * off is never asked; a profile other than Custom gives every agent its whole list again.
 */
export const openToolsRefusal = (mode: string, tools: readonly string[]): string =>
  `This web application has no password, so it never switches a tool back on for ${agentNamed(mode)} (${tools.join(", ")}): it would give an agent back what a person took from it. The person who runs this application sets SWG_MCP_RULESET to a profile other than custom (every agent then has its whole list) and takes back what was saved here with "Use the configuration", ${SET_PASSWORD}.`;

/** A test character added under a ruleset that holds the list, on a deployment with no password. */
export const openTestListRefusal = (names: readonly string[]): string =>
  `This web application has no password, and this server's ruleset holds the test list: a test character is exempt from every rule, so ${names.join(", ")} cannot be put on it from here. The person who runs this application sets testCharacters in the settings file and takes back the list saved here, ${SET_PASSWORD}.`;

/** A grant by hand the ruleset held, on a deployment with no password. */
export const OPEN_BY_HAND_REFUSAL = `This web application has no password, so it never approves a grant by hand that this server's ruleset held: a second click is not a check. Refuse it, or make the gift with the game's own commands, ${SET_PASSWORD}.`;

/** The audit report, on a deployment with no password (#333). */
export const OPEN_AUDIT_REFUSAL = `This web application has no password, so it never shows the audit report: it names the team's accounts and characters, and what was given to whom. The owner reads it with the Developer key (the tool audit), ${SET_PASSWORD}.`;

/** A prompt version made live, on a deployment with no password. */
export const OPEN_PROMPT_REFUSAL = `This web application has no password, so it never makes a prompt version live: every turn of that name or job would read it. Keep the version as a draft, ${SET_PASSWORD}.`;

/** A provider's key or address on the Settings page, on a deployment with no password. The Studio says it. */
export const OPEN_PROVIDER_REFUSAL = `This web application has no password, so it never saves a provider's key or address: the model of every turn could be changed to a program that reads players' tells. The person who runs the Studio sets STUDIO_MODEL_PROVIDER, STUDIO_MODEL_API_KEY (or STUDIO_MODEL_BASE_URL) in its configuration, ${SET_PASSWORD}.`;

/** The service's line at start when its web application is open with actions on: what a visitor can and cannot do. */
export const openWebLine =
  "the web application is OPEN with actions on: whoever reaches its port can run the tools the Tools page offers, approve what waits, and change names, modes, budgets and models' jobs. It cannot make a Developer or QA key, let a mode act with nobody asked, loosen the ruleset, switch an agent's tool back on, make a prompt version live, or save a provider's key or address: those need SWG_MCP_WEB_PASSWORD, or the configuration";

/** The service's line at start when its web application is declared private (#386): what that lets whoever reaches it do. */
export const privateWebLine =
  "the web application is declared PRIVATE (SWG_MCP_WEB=private): it has no password, and whoever reaches its port can do everything the owner can there, a Developer key, a looser ruleset, a prompt version made live and a provider's key included. Set it only when nobody but the owner can reach that port; otherwise set SWG_MCP_WEB_PASSWORD instead";

/** The warning at start when a private web application has no allow list (#419): the declaration is then held by nothing. */
export const privateNoAllowLine =
  "WARNING: the web application is declared PRIVATE with no SWG_MCP_WEB_ALLOW: every machine and container that can connect to its port is treated as the owner, a Developer key included. Set SWG_MCP_WEB_ALLOW to the addresses the owner uses (for example 192.168.1.0/24), with SWG_MCP_WEB_PROXIES naming this stack's web and studio containers";

/** The line at start when the web application is served to listed addresses only (#419). */
export const allowLine = (allow: readonly string[], proxies: readonly string[]): string =>
  `the web application (its pages, /api and /studio) is served only to SWG_MCP_WEB_ALLOW: ${allow.join(", ")}; the address forwarded is read from ${proxies.length ? proxies.join(", ") : "no proxy (SWG_MCP_WEB_PROXIES=none)"} and from nobody else. /mcp, /healthz and /runner are not covered`;

/** The service's lines at start about its web application, the same for every driver. */
export function webStartLines(web: { on: boolean; password: boolean; declaredPrivate: boolean; actions: boolean; allow?: readonly string[]; proxies?: readonly string[] }): string[] {
  const lines = webLines(web);
  if (!web.on) return lines;
  if (web.allow?.length) return [...lines, allowLine(web.allow, web.proxies ?? [])];
  return web.declaredPrivate && !web.password ? [...lines, privateNoAllowLine] : lines;
}

function webLines(web: { on: boolean; password: boolean; declaredPrivate: boolean; actions: boolean }): string[] {
  if (!web.on) return ["data API (/api): off (set SWG_MCP_WEB_PASSWORD; SWG_MCP_WEB=private when only the owner can reach it; or SWG_MCP_WEB=open on a trusted network)"];
  const how = web.password ? "on, behind the operator password" : web.declaredPrivate ? "on, declared PRIVATE: no sign-in, only the owner can reach it" : "on, OPEN: no sign-in";
  const first = `data API (/api): ${how}; the operator's actions (running tools from the web application): ${web.actions ? "on" : "off"}`;
  if (web.password) return [first];
  if (web.declaredPrivate) return [first, privateWebLine];
  return web.actions ? [first, openWebLine] : [first];
}

/** Why the Tools page does not run the tool audit, for how this web application is reached (#417). */
export function auditBlocked(access: WebAccess): string {
  const why = "it names every account and character of the team";
  if (access === "password") return `${why}; the Audit page shows it after the password is given again`;
  if (access === "private") return `${why}; the Audit page shows it, because this web application is declared private`;
  return `${why}; this web application has no password, so it never shows it: the owner reads it with the Developer key (the tool audit)`;
}

/** What a control asks when the password was not given with it. */
export const againAsk = (what: string): string => `Type the web application's password again to ${what}.`;

/**
 * Whether a request may go on: undefined when it may, or the answer to send. `password` is the
 * deployment's (undefined: none); `given` is what the request carried in its body. `declared`:
 * the deployment is declared private and the request came as JSON (`json`), so it goes on without
 * a password (#386); declared private and not JSON, it is refused.
 */
export function againCheck(password: string | undefined, given: unknown, what: string, openRefusal: string, same: (a: string, b: string) => boolean, declared?: { private: boolean; json: boolean }): AgainRefusal | undefined {
  if (password === undefined && declared?.private) return declared.json ? undefined : { error: PRIVATE_NOT_JSON };
  if (password === undefined) return { error: openRefusal, open: true };
  if (typeof given !== "string" || !given) return { error: againAsk(what), again: true };
  if (!same(given, password)) return { error: "That is not the web application's password.", again: true };
  return undefined;
}
